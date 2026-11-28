"""Strict closed Pydantic models for public HTTP contract and internal provider candidates (ADR-0015, ADR-0019)."""
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.registry import INTENT_REGISTRY

AssistantScreen = Literal[
    "HOME",
    "NEW_DIAGNOSIS",
    "HISTORY",
    "DIAGNOSIS_DETAIL",
    "NOTIFICATIONS",
    "ACCOUNT",
    "HELP",
    "ADMIN_DASHBOARD",
    "ADMIN_USERS",
    "ADMIN_DIAGNOSES",
    "ADMIN_CATALOG",
    "ADMIN_RECOMMENDATIONS",
    "ADMIN_AUDIT",
    "ADMIN_MODELS",
    "ADMIN_MONITORING",
]


class AssistantTurn(BaseModel):
    """Single ephemeral in-RAM conversation turn for short-term conversational continuity."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    text: str = Field(..., min_length=1, max_length=500)

    @field_validator("text")
    @classmethod
    def reject_blank_turn(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("Turn text must not be empty or whitespace")
        return value.strip()


class AssistantContext(BaseModel):
    """Optional closed non-sensitive UI context sent by the web client."""

    model_config = ConfigDict(extra="forbid")

    current_screen: Optional[AssistantScreen] = None
    last_intent: Optional[str] = None
    offline_pending_count: Optional[int] = Field(default=None, ge=0, le=1000)
    recent_turns: Optional[List[AssistantTurn]] = Field(default=None, max_length=6)

    @field_validator("last_intent")
    @classmethod
    def validate_last_intent(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        if value not in INTENT_REGISTRY:
            raise ValueError("Unknown last_intent value")
        return value


class AssistantMessageRequest(BaseModel):
    """Public closed request body for POST /api/v1/assistant/messages."""

    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=2000)
    context: Optional[AssistantContext] = None

    @field_validator("message")
    @classmethod
    def reject_blank_message(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("Message must not be empty or whitespace")
        return value


class AssistantAction(BaseModel):
    """Closed navigation action returned only for authorized, available navigation targets."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["NAVIGATE"] = "NAVIGATE"
    target: str = Field(..., min_length=1, max_length=64)


class AssistantResponse(BaseModel):
    """Normalized public 200 response for POST /api/v1/assistant/messages."""

    model_config = ConfigDict(extra="forbid")

    request_id: str
    status: Literal["SUCCESS", "CLARIFICATION_REQUIRED", "OUT_OF_SCOPE"]
    intent: Optional[str] = None
    message: str = Field(..., min_length=1, max_length=2500)
    action: Optional[AssistantAction] = None
    suggested_action: Optional[AssistantAction] = None


class AssistantCandidate(BaseModel):
    """Closed internal schema for untrusted provider interpretations before local policy checks."""

    model_config = ConfigDict(extra="forbid")

    disposition: Literal["INTENT", "CLARIFICATION_REQUIRED", "OUT_OF_SCOPE"]
    intent: Optional[str] = None
    parameters: Dict[str, Any] = Field(default_factory=dict)
    message: str = Field(default="", max_length=2000)
