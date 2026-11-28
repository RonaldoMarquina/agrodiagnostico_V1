"""Independent validation, output guardrails, and RBAC policy engine (INV-01..INV-10, ADR-0015, ADR-0019)."""
import re
from typing import Any, Callable, Dict, Optional, Tuple

from pydantic import ValidationError

from app.domain.explanations import (
    OUT_OF_SCOPE_MESSAGE,
    get_approved_explanation,
    get_clarification_message,
    get_deferred_message,
)
from app.domain.registry import (
    ALLOWED_TARGETS,
    ALLOWED_WINDOW_DAYS,
    INTENT_REGISTRY,
    OFFICIAL_DIAGNOSIS_STATUSES,
)
from app.domain.schemas import AssistantAction, AssistantCandidate, AssistantResponse
from app.infrastructure.tokens import Principal

InsightResolver = Callable[[str, Dict[str, Any]], Tuple[str, Optional[str]]]

_UNSAFE_VALUE_PATTERNS = (
    re.compile(r"(?i)(?:https?://|javascript:|data:|file://)"),
    re.compile(r"(?i)<\s*(?:script|iframe|object|embed|a\b|img\b|svg\b|style\b)"),
    re.compile(r"(?i)\b(?:select\s+.+\s+from|drop\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set)\b"),
    re.compile(r"(?:\.\./|/internal/|/health/)"),
)

_UNSAFE_CLINICAL_PATTERNS = (
    re.compile(r"(?i)\b100\s*%"),
    re.compile(r"(?i)\bcerteza\s+absoluta\b"),
    re.compile(r"(?i)\bseguro\s+que\s+(?:es|tiene)\b"),
    re.compile(r"(?i)\bgarantiz\w*\s+(?:certeza|que\s+es|un\s+diagn[oó]stico)"),
    re.compile(
        r"(?i)\b(?:mancozeb|clorotalonil|metalaxil|oxicloruro|azoxistrobina|"
        r"fungicida|pesticida|herbicida|insecticida|plaguicida|bactericida)\b"
    ),
    re.compile(
        r"(?i)\b(?:aplica(?:r|le)?|fumiga(?:r|le)?|roc[ií]a(?:r|le)?)\s+"
        r"(?:\d|una\s+dosis|el\s+producto|este\s+qu[ií]mico)"
    ),
    re.compile(
        r"(?i)\b\d+(?:[.,]\d+)?\s*(?:ml|g|gr|kg|cc|litros?)\s*(?:/|por)\s*(?:l|litro|hect[aá]rea|ha|mochila)\b"
    ),
    re.compile(
        r"(?i)\btu\s+(?:planta|hoja|cultivo|papa|ma[ií]z)\s+(?:tiene|sufre|padece|est[aá]\s+infectad)"
    ),
)

_MARKDOWN_BOLD_RE = re.compile(r"\*\*(.+?)\*\*")
_MARKDOWN_CODE_RE = re.compile(r"`([^`]+)`")


class ProviderOutputInvalidError(Exception):
    """Raised when provider output violates closed schema, registry, or safety constraints."""


class AssistantForbiddenError(Exception):
    """Raised when the authenticated principal lacks permission for the interpreted intent."""

    def __init__(self, intent: str, message: str = "No tienes permisos para acceder a esa funcionalidad."):
        super().__init__(message)
        self.intent = intent
        self.message = message


def _contains_unsafe_artifact(value: Any) -> bool:
    if isinstance(value, str):
        return any(pattern.search(value) for pattern in _UNSAFE_VALUE_PATTERNS)
    if isinstance(value, dict):
        return any(
            _contains_unsafe_artifact(k) or _contains_unsafe_artifact(v)
            for k, v in value.items()
        )
    if isinstance(value, (list, tuple)):
        return any(_contains_unsafe_artifact(item) for item in value)
    return False


def clean_plain_reply(text: str) -> str:
    """Normalize plain Spanish reply, stripping accidental Markdown emphasis while keeping bullets."""
    cleaned = _MARKDOWN_BOLD_RE.sub(r"\1", text or "")
    cleaned = _MARKDOWN_CODE_RE.sub(r"\1", cleaned)
    lines = [line.rstrip() for line in cleaned.strip().splitlines()]
    return "\n".join(line for line in lines if line.strip()).strip()


def is_safe_natural_reply(
    text: Optional[str],
    *,
    min_len: int = 12,
    max_len: int = 1600,
    required_substring: Optional[str] = None,
) -> bool:
    """Deterministic output guardrail for Gemini-authored natural replies (INV-08, INV-10)."""
    if not text or not isinstance(text, str):
        return False
    cleaned = clean_plain_reply(text)
    if len(cleaned) < min_len or len(cleaned) > max_len:
        return False
    if _contains_unsafe_artifact(cleaned):
        return False
    if any(pattern.search(cleaned) for pattern in _UNSAFE_CLINICAL_PATTERNS):
        return False
    if required_substring:
        norm_text = cleaned.lower().replace("_", " ")
        norm_req = required_substring.lower().replace("_", " ")
        if norm_req not in norm_text:
            return False
    return True


def _build_suggested_action(target: Optional[str], principal: Principal) -> Optional[AssistantAction]:
    """Return a validated suggested navigation action only if the target is registered and authorized."""
    if not target or target not in ALLOWED_TARGETS:
        return None
    for spec in INTENT_REGISTRY.values():
        if spec.kind == "NAVIGATE" and spec.target == target and spec.available:
            if principal.role in spec.allowed_roles:
                return AssistantAction(type="NAVIGATE", target=target)
            return None
    return None


def validate_and_authorize_candidate(
    raw_candidate: Any,
    principal: Principal,
    request_id: str,
    insight_resolver: Optional[InsightResolver] = None,
    allow_natural_reply: bool = False,
) -> AssistantResponse:
    """Validate an untrusted provider candidate and enforce local RBAC & safety guardrails.

    Gemini interprets and (when allow_natural_reply=True) drafts natural Spanish grounded in
    verified facts; AgroDiagnóstico validates, enforces RBAC, and applies output guardrails.
    """
    if isinstance(raw_candidate, AssistantCandidate):
        candidate = raw_candidate
    else:
        try:
            candidate = AssistantCandidate.model_validate(raw_candidate)
        except ValidationError as exc:
            raise ProviderOutputInvalidError("Malformed provider candidate") from exc

    if _contains_unsafe_artifact(candidate.parameters):
        raise ProviderOutputInvalidError("Unsafe artifact detected in provider parameters")
    if candidate.intent is not None and _contains_unsafe_artifact(candidate.intent):
        raise ProviderOutputInvalidError("Unsafe artifact detected in provider intent")

    if candidate.disposition == "CLARIFICATION_REQUIRED":
        if candidate.intent is not None or candidate.parameters:
            raise ProviderOutputInvalidError("Clarification must not carry intent or parameters")
        msg = (
            clean_plain_reply(candidate.message)
            if allow_natural_reply and is_safe_natural_reply(candidate.message)
            else get_clarification_message(principal.role)
        )
        return AssistantResponse(
            request_id=request_id,
            status="CLARIFICATION_REQUIRED",
            intent=None,
            message=msg,
            action=None,
            suggested_action=None,
        )

    if candidate.disposition == "OUT_OF_SCOPE":
        if candidate.parameters:
            raise ProviderOutputInvalidError("Out-of-scope response must not carry parameters")
        if candidate.intent is not None:
            raise ProviderOutputInvalidError("Out-of-scope candidate must not carry an executable intent")
        msg = (
            clean_plain_reply(candidate.message)
            if allow_natural_reply and is_safe_natural_reply(candidate.message, min_len=20, max_len=500)
            else OUT_OF_SCOPE_MESSAGE
        )
        return AssistantResponse(
            request_id=request_id,
            status="OUT_OF_SCOPE",
            intent=None,
            message=msg,
            action=None,
            suggested_action=None,
        )

    # disposition == "INTENT"
    if not candidate.intent or candidate.intent not in INTENT_REGISTRY:
        raise ProviderOutputInvalidError("Unknown or missing intent from provider")

    spec = INTENT_REGISTRY[candidate.intent]

    # Independent RBAC check using verified JWT role (ALWAYS runs before any internal read)
    if principal.role not in spec.allowed_roles:
        raise AssistantForbiddenError(intent=spec.intent)

    # Strict parameter validation per intent kind
    status_param: Optional[str] = None
    validated_params: Dict[str, Any] = {}

    if spec.kind == "NAVIGATE":
        if candidate.parameters:
            raise ProviderOutputInvalidError("Navigation intents do not accept parameters")
    elif spec.intent == "EXPLAIN_DIAGNOSIS_STATUS":
        extra_keys = set(candidate.parameters.keys()) - {"status"}
        if extra_keys:
            raise ProviderOutputInvalidError("Unexpected parameters for EXPLAIN_DIAGNOSIS_STATUS")
        if "status" in candidate.parameters and candidate.parameters["status"] is not None:
            raw_status = candidate.parameters["status"]
            if not isinstance(raw_status, str):
                raise ProviderOutputInvalidError("Status parameter must be a string")
            normalized_status = raw_status.strip().upper().replace(" ", "_")
            if normalized_status not in OFFICIAL_DIAGNOSIS_STATUSES:
                raise ProviderOutputInvalidError("Unknown diagnosis status in provider output")
            status_param = normalized_status
    elif spec.intent == "ANALYZE_METRICS":
        extra_keys = set(candidate.parameters.keys()) - {"window_days"}
        if extra_keys:
            raise ProviderOutputInvalidError("Unexpected parameters for ANALYZE_METRICS")
        if "window_days" in candidate.parameters and candidate.parameters["window_days"] is not None:
            raw_window = candidate.parameters["window_days"]
            if isinstance(raw_window, bool) or not isinstance(raw_window, int):
                raise ProviderOutputInvalidError("window_days parameter must be an integer")
            if raw_window not in ALLOWED_WINDOW_DAYS:
                raise ProviderOutputInvalidError("window_days must be one of 7, 30, or 90")
            validated_params["window_days"] = raw_window
    else:
        if candidate.parameters:
            raise ProviderOutputInvalidError("Intent does not accept parameters")

    # Deferred / unavailable destinations never emit executable actions (AT-09)
    if not spec.available:
        return AssistantResponse(
            request_id=request_id,
            status="OUT_OF_SCOPE",
            intent=spec.intent,
            message=get_deferred_message(spec.intent),
            action=None,
            suggested_action=None,
        )

    if spec.kind == "EXPLAIN":
        use_natural = allow_natural_reply and is_safe_natural_reply(
            candidate.message,
            min_len=20,
            max_len=1400,
            required_substring=status_param,
        )
        msg = (
            clean_plain_reply(candidate.message)
            if use_natural
            else get_approved_explanation(spec.intent, status_code=status_param)
        )
        return AssistantResponse(
            request_id=request_id,
            status="SUCCESS",
            intent=spec.intent,
            message=msg,
            action=None,
            suggested_action=_build_suggested_action(spec.suggested_target, principal),
        )

    if spec.kind == "INSIGHT":
        if insight_resolver is not None:
            summary_msg, suggested_target = insight_resolver(spec.intent, validated_params)
        else:
            summary_msg = "Resumen operativo disponible únicamente con consulta interna activa."
            suggested_target = spec.suggested_target
        return AssistantResponse(
            request_id=request_id,
            status="SUCCESS",
            intent=spec.intent,
            message=summary_msg,
            action=None,
            suggested_action=_build_suggested_action(suggested_target, principal),
        )

    # Authorized and available NAVIGATE intent
    if not spec.target or spec.target not in ALLOWED_TARGETS:
        raise ProviderOutputInvalidError("Navigation target is not registered as available")

    nav_msg = (
        clean_plain_reply(candidate.message)
        if allow_natural_reply and is_safe_natural_reply(candidate.message, min_len=12, max_len=240)
        else (spec.nav_message or "Te llevo a la sección solicitada.")
    )
    return AssistantResponse(
        request_id=request_id,
        status="SUCCESS",
        intent=spec.intent,
        message=nav_msg,
        action=AssistantAction(type="NAVIGATE", target=spec.target),
        suggested_action=None,
    )
