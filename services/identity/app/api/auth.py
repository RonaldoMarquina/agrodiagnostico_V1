"""Authentication API endpoints: register, verify-email, login, refresh, logout, password-recovery."""
from app.infrastructure.audit import audit_entry
from datetime import datetime, timedelta, timezone
import logging
from typing import Callable, Optional
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_correlation_id, get_current_user, validate_csrf, validate_origin
from app.api.schemas import (
    AuthProvidersResponse,
    GoogleLoginRequest,
    LoginRequest,
    MessageResponse,
    ProfileResponse,
    RecoveryConfirmRequest,
    RecoveryRequest,
    RegisterRequest,
    ResendVerificationRequest,
    SessionResponse,
    VerifyEmailRequest,
)
from app.domain.models import (
    EmailVerificationToken,
    PasswordRecoveryToken,
    RefreshSession,
    User,
)
from app.infrastructure.email import get_email_sender, mask_email
from app.infrastructure.google_auth import (
    GoogleAuthUnavailableError,
    InvalidGoogleTokenError,
    get_google_client_id,
    get_google_token_verifier,
)
from app.infrastructure.security import (
    generate_secure_token,
    csrf_for_refresh,
    hash_password,
    hash_token,
    verify_password,
)
from app.infrastructure.tokens import get_token_manager
from app.persistence import get_db

logger = logging.getLogger("identity.auth")

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

REFRESH_COOKIE_NAME = "__Secure-agro_refresh"
CSRF_COOKIE_NAME = "csrf_token"
REFRESH_TOKEN_EXPIRE_DAYS = 7
EMAIL_VERIFICATION_EXPIRE_HOURS = 24
EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60


def _dispatch_email_safely(send_fn: Callable[[], bool], recipient: str, purpose: str) -> None:
    try:
        send_fn()
    except Exception:
        logger.error(
            "Unexpected error while dispatching %s email to %s",
            purpose,
            mask_email(recipient),
        )


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _set_auth_cookies(response: Response, raw_refresh_token: str, csrf_token: str) -> None:
    # Set-Cookie: __Secure-agro_refresh (HttpOnly strictly scoped to /api/v1/auth)
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/api/v1/auth",
        max_age=REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )
    # Expire any legacy csrf_token cookie previously scoped to /api/v1/auth
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value="",
        httponly=False,
        secure=True,
        samesite="lax",
        path="/api/v1/auth",
        max_age=0,
    )
    # Set-Cookie: csrf_token at Path=/ so the SPA can read it after F5 reload (Double-Submit Cookie)
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=True,
        samesite="lax",
        path="/",
        max_age=REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )


def _clear_auth_cookies(response: Response) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value="",
        httponly=True,
        secure=True,
        samesite="lax",
        path="/api/v1/auth",
        max_age=0,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value="",
        httponly=False,
        secure=True,
        samesite="lax",
        path="/api/v1/auth",
        max_age=0,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value="",
        httponly=False,
        secure=True,
        samesite="lax",
        path="/",
        max_age=0,
    )


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=ProfileResponse,
    operation_id="identity_register",
)
def register(
    payload: RegisterRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    phone_clean = payload.phone_number

    collision_cond = (
        or_(User.email == email_clean, User.phone_number == phone_clean)
        if phone_clean is not None
        else (User.email == email_clean)
    )
    existing = db.query(User).filter(collision_cond).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ACCOUNT_UNAVAILABLE",
                "message": "No se pudo registrar la cuenta con los datos proporcionados.",
                "correlation_id": str(correlation_id),
            },
        )

    try:
        pw_hash = hash_password(payload.password)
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
    raw_verify_token = generate_secure_token(32)
    verify_token_hash = hash_token(raw_verify_token)

    user = User(
        email=email_clean,
        email_verified_at=None,
        password_hash=pw_hash,
        display_name=payload.display_name.strip(),
        phone_number=phone_clean,
        phone_verified_at=None,
        role="USER",
        status="ACTIVE",
    )
    try:
        db.add(user)
        db.flush()
        db.add(
            EmailVerificationToken(
                user_id=user.id,
                token_hash=verify_token_hash,
                created_at=now,
                expires_at=now + timedelta(hours=EMAIL_VERIFICATION_EXPIRE_HOURS),
            )
        )
        db.add(audit_entry(user_id=user.id, event_type="USER_REGISTERED", correlation_id=correlation_id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ACCOUNT_UNAVAILABLE",
                "message": "No se pudo registrar la cuenta con los datos proporcionados.",
                "correlation_id": str(correlation_id),
            },
        )
    db.refresh(user)

    email_sender = get_email_sender()
    _dispatch_email_safely(
        lambda: email_sender.send_email_verification(
            user.email, raw_verify_token, user.display_name
        ),
        user.email,
        "verification",
    )

    return ProfileResponse(
        id=user.id,
        email=user.email,
        email_verified=user.email_verified_at is not None,
        auth_provider=user.auth_provider,
        has_password=user.has_local_password,
        display_name=user.display_name,
        phone_number=user.phone_number,
        phone_verified=user.phone_verified_at is not None,
        role=user.role,
        created_at=user.created_at.isoformat(),
    )


def _issue_user_session(
    db: Session,
    response: Response,
    user: User,
    correlation_id: UUID,
    client_ip: Optional[str],
    user_agent: str,
    audit_event_type: str = "LOGIN_SUCCESS",
) -> SessionResponse:
    import uuid as _uuid

    token_mgr = get_token_manager()
    access_token = token_mgr.create_access_token(user_id=user.id, role=user.role)

    raw_refresh = generate_secure_token(32)
    refresh_hash = hash_token(raw_refresh)
    csrf_token = csrf_for_refresh(raw_refresh)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)

    session = RefreshSession(
        user_id=user.id,
        family_id=_uuid.uuid4(),
        token_hash=refresh_hash,
        expires_at=expires_at,
        created_ip=client_ip,
        user_agent=user_agent,
    )
    db.add(session)
    db.add(
        audit_entry(
            correlation_id=correlation_id,
            user_id=user.id,
            event_type=audit_event_type,
            ip_address=client_ip,
            user_agent=user_agent,
        )
    )
    db.commit()

    _set_auth_cookies(response, raw_refresh, csrf_token)

    return SessionResponse(
        access_token=access_token,
        token_type="Bearer",
        expires_in=900,
        csrf_token=csrf_token,
    )


@router.get(
    "/providers",
    status_code=status.HTTP_200_OK,
    response_model=AuthProvidersResponse,
    operation_id="identity_auth_providers",
)
def get_auth_providers():
    client_id = get_google_client_id()
    return AuthProvidersResponse(
        google_enabled=bool(client_id),
        google_client_id=client_id,
    )


@router.post(
    "/google",
    status_code=status.HTTP_200_OK,
    response_model=SessionResponse,
    operation_id="identity_google_login",
)
def google_login(
    request: Request,
    response: Response,
    payload: GoogleLoginRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    origin: str = Depends(validate_origin),
    db: Session = Depends(get_db),
):
    client_id = get_google_client_id()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "GOOGLE_AUTH_UNAVAILABLE",
                "message": "El inicio de sesión con Google no está disponible en este momento.",
                "correlation_id": str(correlation_id),
            },
        )

    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", "")[:500]
    verifier = get_google_token_verifier()

    try:
        claims = verifier.verify_id_token(payload.credential, client_id)
    except GoogleAuthUnavailableError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "GOOGLE_AUTH_UNAVAILABLE",
                "message": "El inicio de sesión con Google no está disponible en este momento.",
                "correlation_id": str(correlation_id),
            },
        )
    except InvalidGoogleTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_GOOGLE_TOKEN",
                "message": "No fue posible validar tu inicio de sesión con Google.",
                "correlation_id": str(correlation_id),
            },
        )

    now = datetime.now(timezone.utc)
    user = db.query(User).filter(User.google_sub == claims.sub).first()

    if user is not None:
        if user.status != "ACTIVE":
            db.add(
                audit_entry(
                    correlation_id=correlation_id,
                    user_id=user.id,
                    event_type="GOOGLE_LOGIN_FAILED",
                    ip_address=client_ip,
                    user_agent=user_agent,
                )
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "Credenciales inválidas.",
                    "correlation_id": str(correlation_id),
                },
            )
        return _issue_user_session(
            db=db,
            response=response,
            user=user,
            correlation_id=correlation_id,
            client_ip=client_ip,
            user_agent=user_agent,
            audit_event_type="GOOGLE_LOGIN_SUCCESS",
        )

    existing_by_email = db.query(User).filter(User.email == claims.email).first()
    if existing_by_email is not None:
        if existing_by_email.status != "ACTIVE":
            db.add(
                audit_entry(
                    correlation_id=correlation_id,
                    user_id=existing_by_email.id,
                    event_type="GOOGLE_LOGIN_FAILED",
                    ip_address=client_ip,
                    user_agent=user_agent,
                )
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "Credenciales inválidas.",
                    "correlation_id": str(correlation_id),
                },
            )
        if existing_by_email.role == "ADMIN":
            db.add(
                audit_entry(
                    correlation_id=correlation_id,
                    user_id=existing_by_email.id,
                    event_type="GOOGLE_LOGIN_FAILED",
                    ip_address=client_ip,
                    user_agent=user_agent,
                    details={"reason": "ADMIN_LOCAL_LOGIN_REQUIRED"},
                )
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "ADMIN_LOCAL_LOGIN_REQUIRED",
                    "message": "Las cuentas administrativas deben iniciar sesión con correo y contraseña.",
                    "correlation_id": str(correlation_id),
                },
            )
        if existing_by_email.google_sub is not None and existing_by_email.google_sub != claims.sub:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "ACCOUNT_UNAVAILABLE",
                    "message": "No fue posible vincular esta cuenta con Google.",
                    "correlation_id": str(correlation_id),
                },
            )

        existing_by_email.google_sub = claims.sub
        if existing_by_email.email_verified_at is None:
            existing_by_email.email_verified_at = now
        existing_by_email.auth_provider = (
            "BOTH" if existing_by_email.has_local_password else "GOOGLE"
        )
        existing_by_email.updated_at = now
        db.add(
            audit_entry(
                correlation_id=correlation_id,
                user_id=existing_by_email.id,
                event_type="GOOGLE_ACCOUNT_LINKED",
                ip_address=client_ip,
                user_agent=user_agent,
            )
        )
        return _issue_user_session(
            db=db,
            response=response,
            user=existing_by_email,
            correlation_id=correlation_id,
            client_ip=client_ip,
            user_agent=user_agent,
            audit_event_type="GOOGLE_LOGIN_SUCCESS",
        )

    fallback_name = claims.email.split("@", 1)[0][:100] or "Usuario"
    display_name = (claims.name or fallback_name)[:100]
    new_user = User(
        email=claims.email,
        email_verified_at=now,
        google_sub=claims.sub,
        auth_provider="GOOGLE",
        password_hash="!GOOGLE_ONLY!",
        display_name=display_name,
        phone_number=None,
        phone_verified_at=None,
        role="USER",
        status="ACTIVE",
    )
    try:
        db.add(new_user)
        db.flush()
        db.add(
            audit_entry(
                correlation_id=correlation_id,
                user_id=new_user.id,
                event_type="USER_REGISTERED_GOOGLE",
                ip_address=client_ip,
                user_agent=user_agent,
            )
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ACCOUNT_UNAVAILABLE",
                "message": "No fue posible completar el registro con Google.",
                "correlation_id": str(correlation_id),
            },
        )

    return _issue_user_session(
        db=db,
        response=response,
        user=new_user,
        correlation_id=correlation_id,
        client_ip=client_ip,
        user_agent=user_agent,
        audit_event_type="GOOGLE_LOGIN_SUCCESS",
    )


@router.post(
    "/verify-email",
    status_code=status.HTTP_200_OK,
    response_model=MessageResponse,
    operation_id="identity_verify_email",
)
def verify_email(
    payload: VerifyEmailRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
    token_h = hash_token(payload.token)
    now = datetime.now(timezone.utc)

    token_query = db.query(EmailVerificationToken).filter(
        EmailVerificationToken.token_hash == token_h
    )
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        token_query = token_query.with_for_update()
    ver_token = token_query.first()

    if (
        not ver_token
        or ver_token.used_at is not None
        or ensure_utc(ver_token.expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_TOKEN",
                "message": "El enlace de verificación es inválido o ha expirado.",
                "correlation_id": str(correlation_id),
            },
        )

    user = db.query(User).filter(User.id == ver_token.user_id).first()
    if not user or user.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_TOKEN",
                "message": "El enlace de verificación es inválido o ha expirado.",
                "correlation_id": str(correlation_id),
            },
        )

    ver_token.used_at = now
    db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.used_at.is_(None),
    ).update({EmailVerificationToken.used_at: now}, synchronize_session=False)

    if user.email_verified_at is None:
        user.email_verified_at = now
    user.updated_at = now

    db.add(
        audit_entry(
            correlation_id=correlation_id,
            user_id=user.id,
            event_type="EMAIL_VERIFIED",
        )
    )
    db.commit()

    return MessageResponse(
        message="Correo electrónico verificado exitosamente. Ya puedes iniciar sesión."
    )


@router.post(
    "/resend-verification",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=MessageResponse,
    operation_id="identity_resend_verification",
)
def resend_verification(
    payload: ResendVerificationRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    generic_message = (
        "Si la cuenta existe y requiere verificación, recibirá un enlace en su correo."
    )

    user = db.query(User).filter(User.email == email_clean).first()
    if user and user.status == "ACTIVE" and user.email_verified_at is None:
        now = datetime.now(timezone.utc)
        latest = (
            db.query(EmailVerificationToken)
            .filter(EmailVerificationToken.user_id == user.id)
            .order_by(EmailVerificationToken.created_at.desc())
            .first()
        )
        cooldown_elapsed = (
            latest is None
            or (now - ensure_utc(latest.created_at)).total_seconds()
            >= EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS
        )
        if cooldown_elapsed:
            db.query(EmailVerificationToken).filter(
                EmailVerificationToken.user_id == user.id,
                EmailVerificationToken.used_at.is_(None),
            ).update({EmailVerificationToken.used_at: now}, synchronize_session=False)

            raw_token = generate_secure_token(32)
            db.add(
                EmailVerificationToken(
                    user_id=user.id,
                    token_hash=hash_token(raw_token),
                    created_at=now,
                    expires_at=now + timedelta(hours=EMAIL_VERIFICATION_EXPIRE_HOURS),
                )
            )
            db.add(
                audit_entry(
                    correlation_id=correlation_id,
                    user_id=user.id,
                    event_type="EMAIL_VERIFICATION_RESENT",
                )
            )
            db.commit()

            email_sender = get_email_sender()
            _dispatch_email_safely(
                lambda: email_sender.send_email_verification(
                    user.email, raw_token, user.display_name
                ),
                user.email,
                "verification_resend",
            )

    return MessageResponse(message=generic_message)


@router.post(
    "/login",
    status_code=status.HTTP_200_OK,
    response_model=SessionResponse,
    operation_id="identity_login",
)
def login(
    request: Request,
    response: Response,
    payload: LoginRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    origin: str = Depends(validate_origin),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_clean).first()

    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", "")[:500]

    if not user or user.status != "ACTIVE" or not verify_password(payload.password, user.password_hash):
        # Audit failed login attempt
        failed_log = audit_entry(correlation_id=correlation_id,
            user_id=user.id if user else None,
            event_type="LOGIN_FAILED",
            ip_address=client_ip,
            user_agent=user_agent,
            details={"email": email_clean},
        )
        db.add(failed_log)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Credenciales inválidas.",
                "correlation_id": str(correlation_id),
            },
        )

    if user.email_verified_at is None:
        db.add(
            audit_entry(
                correlation_id=correlation_id,
                user_id=user.id,
                event_type="LOGIN_UNVERIFIED_BLOCKED",
                ip_address=client_ip,
                user_agent=user_agent,
            )
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_NOT_VERIFIED",
                "message": "Debes verificar tu correo electrónico antes de iniciar sesión.",
                "correlation_id": str(correlation_id),
            },
        )

    # Generate Ed25519 access token
    token_mgr = get_token_manager()
    access_token = token_mgr.create_access_token(user_id=user.id, role=user.role)

    # Generate refresh session and CSRF token
    raw_refresh = generate_secure_token(32)
    refresh_hash = hash_token(raw_refresh)
    csrf_token = csrf_for_refresh(raw_refresh)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)

    session = RefreshSession(
        user_id=user.id,
        family_id=None,  # Assigned below before insertion
        token_hash=refresh_hash,
        expires_at=expires_at,
        created_ip=client_ip,
        user_agent=user_agent,
    )
    import uuid as _uuid
    session.family_id = _uuid.uuid4()
    db.add(session)

    # Audit successful login
    db.add(audit_entry(correlation_id=correlation_id,
        user_id=user.id,
        event_type="LOGIN_SUCCESS",
        ip_address=client_ip,
        user_agent=user_agent,
    ))
    db.commit()

    _set_auth_cookies(response, raw_refresh, csrf_token)

    return SessionResponse(
        access_token=access_token,
        token_type="Bearer",
        expires_in=900,
        csrf_token=csrf_token,
    )


@router.post(
    "/refresh",
    status_code=status.HTTP_200_OK,
    response_model=SessionResponse,
    operation_id="identity_refresh",
)
def refresh(
    request: Request,
    response: Response,
    correlation_id: UUID = Depends(get_correlation_id),
    origin: str = Depends(validate_origin),
    csrf: str = Depends(validate_csrf),
    refresh_cookie: Optional[str] = Cookie(None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
):
    if not refresh_cookie:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED",
                "message": "Cookie de sesión ausente o expirada.",
                "correlation_id": str(correlation_id),
            },
        )

    token_h = hash_token(refresh_cookie)
    now = datetime.now(timezone.utc)
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", "")[:500]

    # Atomic pessimistic lock using SELECT ... FOR UPDATE
    session = (
        db.query(RefreshSession)
        .filter(RefreshSession.token_hash == token_h)
        .with_for_update()
        .first()
    )

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED",
                "message": "Sesión inválida.",
                "correlation_id": str(correlation_id),
            },
        )

    # 1. Reuse detection: if already rotated, revoke the ENTIRE token family!
    if session.rotated_at is not None:
        db.query(RefreshSession).filter(
            RefreshSession.family_id == session.family_id
        ).update({RefreshSession.revoked_at: now}, synchronize_session=False)

        db.add(audit_entry(correlation_id=correlation_id,
            user_id=session.user_id,
            event_type="REFRESH_TOKEN_REUSE_DETECTED",
            ip_address=client_ip,
            user_agent=user_agent,
            details={"family_id": str(session.family_id), "session_id": str(session.id)},
        ))
        db.commit()

        _clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "SESSION_REUSE_DETECTED",
                "message": "Reutilización de token detectada. Todas las sesiones de la familia han sido revocadas.",
                "correlation_id": str(correlation_id),
            },
        )

    # 2. Check if already revoked or expired
    if session.revoked_at is not None or ensure_utc(session.expires_at) <= now:
        _clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "SESSION_EXPIRED",
                "message": "Sesión expirada o revocada.",
                "correlation_id": str(correlation_id),
            },
        )

    # 3. Check user status
    user = db.query(User).filter(User.id == session.user_id).first()
    if not user or user.status != "ACTIVE":
        _clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "ACCOUNT_INACTIVE",
                "message": "Cuenta no disponible.",
                "correlation_id": str(correlation_id),
            },
        )

    # 4. Atomic rotation: create new session and mark old as rotated
    new_raw_token = generate_secure_token(32)
    new_hash = hash_token(new_raw_token)
    new_csrf = csrf_for_refresh(new_raw_token)
    new_expires_at = now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)

    new_session = RefreshSession(
        user_id=user.id,
        family_id=session.family_id,
        token_hash=new_hash,
        expires_at=new_expires_at,
        created_ip=client_ip,
        user_agent=user_agent,
    )
    db.add(new_session)
    db.flush()  # populate new_session.id

    session.rotated_at = now
    session.replaced_by_session_id = new_session.id
    db.commit()

    token_mgr = get_token_manager()
    access_token = token_mgr.create_access_token(user_id=user.id, role=user.role)

    _set_auth_cookies(response, new_raw_token, new_csrf)

    return SessionResponse(
        access_token=access_token,
        token_type="Bearer",
        expires_in=900,
        csrf_token=new_csrf,
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="identity_logout",
)
def logout(
    request: Request,
    response: Response,
    correlation_id: UUID = Depends(get_correlation_id),
    origin: str = Depends(validate_origin),
    csrf: str = Depends(validate_csrf),
    refresh_cookie: Optional[str] = Cookie(None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
):
    if not refresh_cookie:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED",
                "message": "Cookie de sesión requerida.",
                "correlation_id": str(correlation_id),
            },
        )

    token_h = hash_token(refresh_cookie)
    now = datetime.now(timezone.utc)
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", "")[:500]

    session = (
        db.query(RefreshSession)
        .filter(RefreshSession.token_hash == token_h)
        .with_for_update()
        .first()
    )

    if not session or session.revoked_at is not None or ensure_utc(session.expires_at) <= now:
        raise HTTPException(status_code=401, detail={"code": "UNAUTHORIZED", "message": "Sesión inválida."})

    if session.revoked_at is None:
        db.query(RefreshSession).filter(RefreshSession.family_id == session.family_id).update(
            {RefreshSession.revoked_at: now}, synchronize_session=False)
        db.add(audit_entry(correlation_id=correlation_id,
            user_id=session.user_id,
            event_type="LOGOUT",
            ip_address=client_ip,
            user_agent=user_agent,
        ))
        db.commit()

    _clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post(
    "/logout-all",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="identity_logout_all",
)
def logout_all(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    correlation_id: UUID = Depends(get_correlation_id),
    origin: str = Depends(validate_origin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", "")[:500]

    revoked_count = (
        db.query(RefreshSession)
        .filter(
            RefreshSession.user_id == current_user.id,
            RefreshSession.revoked_at.is_(None),
        )
        .update({RefreshSession.revoked_at: now}, synchronize_session=False)
    )
    db.add(
        audit_entry(
            correlation_id=correlation_id,
            user_id=current_user.id,
            event_type="LOGOUT_ALL",
            ip_address=client_ip,
            user_agent=user_agent,
            details={"revoked_sessions": int(revoked_count or 0)},
        )
    )
    db.commit()

    _clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post(
    "/password-recovery",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=MessageResponse,
    operation_id="identity_start_recovery",
)
def password_recovery(
    payload: RecoveryRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_clean).first()

    # Generic 202 response to prevent account enumeration
    generic_message = (
        "Si la cuenta existe, recibirá instrucciones de recuperación."
    )

    if user and user.status == "ACTIVE":
        raw_token = generate_secure_token(32)
        token_h = hash_token(raw_token)
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(minutes=30)

        recovery_entry = PasswordRecoveryToken(
            user_id=user.id,
            token_hash=token_h,
            expires_at=expires_at,
        )
        db.add(recovery_entry)
        db.add(audit_entry(correlation_id=correlation_id,
            user_id=user.id,
            event_type="PASSWORD_RECOVERY_REQUESTED",
        ))
        db.commit()

        email_sender = get_email_sender()
        _dispatch_email_safely(
            lambda: email_sender.send_password_recovery(user.email, raw_token),
            user.email,
            "password_recovery",
        )

    return MessageResponse(message=generic_message)


@router.post(
    "/password-recovery/confirm",
    status_code=status.HTTP_200_OK,
    response_model=MessageResponse,
    operation_id="identity_confirm_recovery",
)
def confirm_password_recovery(
    payload: RecoveryConfirmRequest,
    correlation_id: UUID = Depends(get_correlation_id),
    db: Session = Depends(get_db),
):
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

    token_h = hash_token(payload.token)
    now = datetime.now(timezone.utc)

    rec_token = (
        db.query(PasswordRecoveryToken)
        .filter(PasswordRecoveryToken.token_hash == token_h)
        .with_for_update()
        .first()
    )

    if not rec_token or rec_token.used_at is not None or ensure_utc(rec_token.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_TOKEN",
                "message": "Token de recuperación inválido, expirado o ya consumido.",
                "correlation_id": str(correlation_id),
            },
        )

    user = db.query(User).filter(User.id == rec_token.user_id).first()
    if not user or user.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_TOKEN",
                "message": "Usuario no disponible.",
                "correlation_id": str(correlation_id),
            },
        )

    # 1. Consume token
    rec_token.used_at = now

    # 2. Update password, confirm email ownership, and upgrade GOOGLE -> BOTH
    user.password_hash = new_pw_hash
    if user.email_verified_at is None:
        user.email_verified_at = now
    if user.auth_provider == "GOOGLE":
        user.auth_provider = "BOTH"
    user.updated_at = now

    # 3. Mandatory revocation of all active refresh sessions and pending verification tokens
    db.query(RefreshSession).filter(
        RefreshSession.user_id == user.id,
        RefreshSession.revoked_at.is_(None),
    ).update({RefreshSession.revoked_at: now}, synchronize_session=False)

    db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.used_at.is_(None),
    ).update({EmailVerificationToken.used_at: now}, synchronize_session=False)

    # 4. Insert audit log
    db.add(audit_entry(correlation_id=correlation_id,
        user_id=user.id,
        event_type="PASSWORD_RECOVERY_CONFIRMED",
    ))
    db.commit()

    return MessageResponse(message="Contraseña restablecida exitosamente.")
