"""Pydantic schemas matching contracts/schemas/common.schema.json exactly."""
from datetime import datetime
import re
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PHONE_E164_RE = re.compile(r"^\+[1-9]\d{7,14}$")


def _validate_phone_e164(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("phone_number must be a string in E.164 format or null")
    stripped = value.strip()
    if not PHONE_E164_RE.fullmatch(stripped):
        raise ValueError("phone_number must match E.164 format (e.g. +51987654321)")
    return stripped


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(..., max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=12, max_length=128)
    display_name: str = Field(..., min_length=1, max_length=100)
    phone_number: Optional[str] = None

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: Optional[str]) -> Optional[str]:
        return _validate_phone_e164(value)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(..., max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=1, max_length=128)


class ProfileResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    email: str
    email_verified: bool = False
    auth_provider: Literal["LOCAL", "GOOGLE", "BOTH"] = "LOCAL"
    has_password: bool = True
    display_name: str
    phone_number: Optional[str] = None
    phone_verified: bool = False
    role: str
    created_at: str


class SessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    access_token: str
    token_type: str = "Bearer"
    expires_in: int = 900
    csrf_token: str


class ProfilePatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    phone_number: Optional[str] = None

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: Optional[str]) -> Optional[str]:
        return _validate_phone_e164(value)

    @model_validator(mode="after")
    def validate_at_least_one_field(self) -> "ProfilePatchRequest":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")
        if "display_name" in self.model_fields_set:
            if self.display_name is None or not self.display_name.strip():
                raise ValueError("display_name must not be null or blank")
        return self


class PasswordChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=12, max_length=128)


class AccountDeleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: Optional[str] = Field(default=None, min_length=1, max_length=128)
    confirmation: Literal["ELIMINAR"]


class AuthProvidersResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    google_enabled: bool
    google_client_id: Optional[str] = None


class GoogleLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: str = Field(..., min_length=10, max_length=4096)


class RecoveryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(..., max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RecoveryConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(..., min_length=1, max_length=255)
    new_password: str = Field(..., min_length=12, max_length=128)


class VerifyEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(..., min_length=1, max_length=256)


class ResendVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(..., max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class MessageResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str


class AdminUserResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    email: str
    display_name: str
    phone_number: Optional[str] = None
    phone_verified: bool = False
    role: str
    status: str
    created_at: str


class AdminUserPageResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: List[AdminUserResponse]
    next_cursor: Optional[str] = None


class ErrorDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    field: str
    code: str


class ErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str
    message: str
    correlation_id: UUID
    details: Optional[List[ErrorDetail]] = None


class InternalUserContactResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: UUID
    email: str
    active: bool


class AdminBlockUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(..., min_length=5, max_length=300)

    @field_validator("reason")
    @classmethod
    def strip_and_validate_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 5 or len(stripped) > 300:
            raise ValueError("reason must contain between 5 and 300 non-whitespace characters")
        return stripped


class AdminUserStatsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    total: int
    active: int
    blocked: int
    admins: int
    users: int


class IdentityAuditEntryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    action: str
    actor_id: Optional[UUID]
    target_id: Optional[UUID]
    correlation_id: Optional[UUID]
    legacy: bool
    details: Optional[Dict[str, Any]]
    created_at: str


class IdentityAuditPageResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: List[IdentityAuditEntryResponse]
    next_cursor: Optional[str] = None
