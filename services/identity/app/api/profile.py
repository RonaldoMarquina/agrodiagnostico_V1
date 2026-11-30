"""User profile management endpoints: get, patch, password change, and account deletion."""
from app.infrastructure.audit import audit_entry
from datetime import datetime, timezone
import uuid
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.auth import _clear_auth_cookies
from app.api.deps import get_correlation_id, get_current_user, validate_origin
from app.api.schemas import (
    AccountDeleteRequest,
    MessageResponse,
    PasswordChangeRequest,
    ProfilePatchRequest,
    ProfileResponse,
)
from app.domain.models import (
    EmailVerificationToken,
    IdentityOutbox,
    PasswordRecoveryToken,
    RefreshSession,
    User,
)
from app.infrastructure.security import hash_password, verify_password
from app.persistence import get_db

router = APIRouter(prefix="/api/v1/profile", tags=["profile"])


@router.get(
    "",
    status_code=status.HTTP_200_OK,
    response_model=ProfileResponse,
    operation_id="identity_get_profile",
)
def get_profile(
    current_user: User = Depends(get_current_user),
    correlation_id: UUID = Depends(get_correlation_id),
):
    return ProfileResponse(
        id=current_user.id,
        email=current_user.email,
        email_verified=current_user.email_verified_at is not None,
        auth_provider=current_user.auth_provider,
        has_password=current_user.has_local_password,
        display_name=current_user.display_name,
        phone_number=current_user.phone_number,
        phone_verified=current_user.phone_verified_at is not None,
        role=current_user.role,
        created_at=current_user.created_at.isoformat(),
    )


@router.patch(
    "",
    status_code=status.HTTP_200_OK,
    response_model=ProfileResponse,
    operation_id="identity_patch_profile",
)
def patch_profile(
    payload: ProfilePatchRequest,
    current_user: User = Depends(get_current_user),
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
    if "display_name" in payload.model_fields_set and payload.display_name is not None:
        current_user.display_name = payload.display_name.strip()

    if "phone_number" in payload.model_fields_set:
        new_phone = payload.phone_number
        if new_phone != current_user.phone_number:
            if new_phone is not None:
                collision = (
                    db.query(User)
                    .filter(User.phone_number == new_phone, User.id != current_user.id)
                    .first()
                )
                if collision is not None:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail={
                            "code": "ACCOUNT_UNAVAILABLE",
                            "message": "No fue posible actualizar los datos con la información proporcionada.",
                            "correlation_id": str(correlation_id),
                        },
                    )
            current_user.phone_number = new_phone
            current_user.phone_verified_at = None

    current_user.updated_at = datetime.now(timezone.utc)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ACCOUNT_UNAVAILABLE",
                "message": "No fue posible actualizar los datos con la información proporcionada.",
                "correlation_id": str(correlation_id),
            },
        )
    db.refresh(current_user)

    return ProfileResponse(
        id=current_user.id,
        email=current_user.email,
        email_verified=current_user.email_verified_at is not None,
        auth_provider=current_user.auth_provider,
        has_password=current_user.has_local_password,
        display_name=current_user.display_name,
        phone_number=current_user.phone_number,
        phone_verified=current_user.phone_verified_at is not None,
        role=current_user.role,
        created_at=current_user.created_at.isoformat(),
    )


@router.put(
    "/password",
    status_code=status.HTTP_200_OK,
    response_model=MessageResponse,
    operation_id="identity_change_password",
)
def change_password(
    response: Response,
    payload: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
    if not current_user.has_local_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_REQUEST",
                "message": "Tu cuenta inicia sesión con Google y aún no tiene contraseña local.",
                "correlation_id": str(correlation_id),
            },
        )
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "La contraseña actual no es correcta.",
                "correlation_id": str(correlation_id),
            },
        )

    try:
        new_pw_hash = hash_password(payload.new_password)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_REQUEST",
                "message": str(e),
                "correlation_id": str(correlation_id),
            },
        )

    now = datetime.now(timezone.utc)

    # 1. Update password
    current_user.password_hash = new_pw_hash
    current_user.updated_at = now

    # 2. Mandatory revocation of all active refresh sessions in PostgreSQL
    db.query(RefreshSession).filter(
        RefreshSession.user_id == current_user.id,
        RefreshSession.revoked_at.is_(None),
    ).update({RefreshSession.revoked_at: now}, synchronize_session=False)

    # 3. Log audit event
    db.add(audit_entry(correlation_id=correlation_id,
        user_id=current_user.id,
        event_type="PASSWORD_CHANGED",
    ))
    db.commit()

    # 4. Expire browser auth cookies so F5 cannot attempt refresh on revoked session
    _clear_auth_cookies(response)

    return MessageResponse(message="Contraseña actualizada exitosamente.")


@router.post(
    "/delete",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="identity_delete_profile",
)
def delete_profile(
    request: Request,
    response: Response,
    payload: AccountDeleteRequest,
    current_user: User = Depends(get_current_user),
    correlation_id: UUID = Depends(get_correlation_id),
    origin: str = Depends(validate_origin),
    db: Session = Depends(get_db),
):
    if current_user.has_local_password:
        if not payload.current_password or not verify_password(
            payload.current_password, current_user.password_hash
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "La contraseña actual no es correcta.",
                    "correlation_id": str(correlation_id),
                },
            )

    # Guard: never allow deleting the last active administrator (ADR-0018 D2)
    if current_user.role == "ADMIN":
        admin_query = db.query(User.id).filter(User.role == "ADMIN", User.status == "ACTIVE")
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            admin_query = admin_query.with_for_update()
        active_admins = admin_query.all()
        if len(active_admins) <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "LAST_ADMIN_CANNOT_DELETE",
                    "message": "No puedes eliminar la última cuenta de administrador activa.",
                    "correlation_id": str(correlation_id),
                },
            )

    now = datetime.now(timezone.utc)
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", "")[:500]

    # 1. Anonymize PII in-place to preserve append-only audit_logs immutability trigger
    current_user.email = f"deleted-{current_user.id}@deleted.invalid"
    current_user.email_verified_at = None
    current_user.google_sub = None
    current_user.display_name = "Usuario eliminado"
    current_user.phone_number = None
    current_user.phone_verified_at = None
    current_user.password_hash = "!DELETED!"
    current_user.status = "DELETED"
    current_user.deleted_at = now
    current_user.updated_at = now

    # 2. Revoke all active refresh sessions, unused recovery tokens and verification tokens
    db.query(RefreshSession).filter(
        RefreshSession.user_id == current_user.id,
        RefreshSession.revoked_at.is_(None),
    ).update({RefreshSession.revoked_at: now}, synchronize_session=False)

    db.query(PasswordRecoveryToken).filter(
        PasswordRecoveryToken.user_id == current_user.id,
        PasswordRecoveryToken.used_at.is_(None),
    ).update({PasswordRecoveryToken.used_at: now}, synchronize_session=False)

    db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == current_user.id,
        EmailVerificationToken.used_at.is_(None),
    ).update({EmailVerificationToken.used_at: now}, synchronize_session=False)

    # 3. Record immutable audit entry without PII
    db.add(
        audit_entry(
            correlation_id=correlation_id,
            user_id=current_user.id,
            event_type="USER_DELETED",
            ip_address=client_ip,
            user_agent=user_agent,
            details={"self_deleted": True},
        )
    )

    # 4. Insert transactional outbox event UserAccountDeleted v1 (no PII/tokens)
    event_id = uuid.uuid4()
    envelope = {
        "event_id": str(event_id),
        "event_type": "UserAccountDeleted",
        "schema_version": 1,
        "occurred_at": now_iso,
        "correlation_id": str(correlation_id),
        "payload": {
            "user_id": str(current_user.id),
            "deleted_at": now_iso,
        },
    }
    db.add(
        IdentityOutbox(
            event_id=event_id,
            event_type="UserAccountDeleted",
            schema_version=1,
            routing_key="identity.user-deleted.v1",
            envelope=envelope,
            user_id=current_user.id,
            created_at=now,
            available_at=now,
        )
    )

    db.commit()

    _clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
