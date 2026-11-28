"""Application orchestrator for POST /api/v1/assistant/messages (ADR-0015, ADR-0019)."""
import logging
import time
from typing import Any, Dict, List, Optional, Tuple
import uuid

from fastapi import HTTPException, status

from app.application.insights import resolve_insight
from app.config import AssistantSettings
from app.domain.policy import (
    AssistantForbiddenError,
    ProviderOutputInvalidError,
    validate_and_authorize_candidate,
)
from app.domain.registry import INTENT_REGISTRY
from app.domain.schemas import AssistantMessageRequest, AssistantResponse
from app.infrastructure.internal_read_client import build_internal_read_client
from app.infrastructure.rate_limit import get_rate_limiter
from app.infrastructure.secrets_guard import detect_sensitive_secret
from app.infrastructure.telemetry import get_metrics, log_assistant_event
from app.infrastructure.tokens import Principal
from app.providers.base import (
    ProviderConfigurationError,
    ProviderError,
    ProviderTimeoutError,
    ProviderUnavailableError,
    SafeContext,
)
from app.providers.factory import build_provider


def process_assistant_message(
    *,
    payload: AssistantMessageRequest,
    principal: Principal,
    correlation_id: str,
    settings: AssistantSettings,
    authorization_header: Optional[str] = None,
) -> AssistantResponse:
    """Run full trust-boundary pipeline: enabled -> rate limit -> input/secret check -> provider -> RBAC -> insights."""
    start = time.monotonic()
    metrics = get_metrics()

    if not settings.enabled:
        metrics.increment("assistant_requests_total", status="503", decision="DISABLED")
        log_assistant_event(
            level=logging.INFO,
            event="assistant_request",
            correlation_id=correlation_id,
            role=principal.role,
            decision="UNAVAILABLE",
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=settings.provider,
            reason_code="DISABLED",
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "ASSISTANT_UNAVAILABLE",
                "message": "El asistente no está disponible en este momento. Puedes continuar usando la navegación manual.",
                "correlation_id": correlation_id,
            },
        )

    # Length guard against runtime-configured ASSISTANT_MAX_INPUT_CHARS (can be stricter than 2000)
    message_text = payload.message.strip()
    if len(message_text) > settings.max_input_chars:
        metrics.increment("assistant_requests_total", status="400", decision="INVALID_INPUT")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_request",
            correlation_id=correlation_id,
            role=principal.role,
            decision="REJECTED",
            http_status=status.HTTP_400_BAD_REQUEST,
            latency_ms=(time.monotonic() - start) * 1000.0,
            reason_code="MAX_INPUT_CHARS_EXCEEDED",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_REQUEST",
                "message": f"El mensaje excede el límite de {settings.max_input_chars} caracteres.",
                "correlation_id": correlation_id,
                "details": [{"field": "message", "code": "MAX_LENGTH_EXCEEDED"}],
            },
        )

    # Secret detection on message BEFORE invoking any provider (AT-19, INV-05)
    secret_category = detect_sensitive_secret(message_text)
    if secret_category is not None:
        metrics.increment("assistant_sensitive_rejected_total", category=secret_category)
        metrics.increment("assistant_requests_total", status="400", decision="SENSITIVE_REJECTED")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_sensitive_input_rejected",
            correlation_id=correlation_id,
            role=principal.role,
            decision="REJECTED",
            http_status=status.HTTP_400_BAD_REQUEST,
            latency_ms=(time.monotonic() - start) * 1000.0,
            reason_code=secret_category,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "SENSITIVE_INPUT_REJECTED",
                "message": "Por seguridad, no incluyas tokens, contraseñas ni claves privadas en tu mensaje.",
                "correlation_id": correlation_id,
            },
        )

    # Sanitize ephemeral recent_turns against accidental secrets before passing to provider
    safe_turns: List[Tuple[str, str]] = []
    if payload.context and payload.context.recent_turns:
        for turn in payload.context.recent_turns:
            if detect_sensitive_secret(turn.text) is None:
                safe_turns.append((turn.role, turn.text))

    # Per-identity rate limit BEFORE invoking provider (AT-16)
    limiter = get_rate_limiter(settings.rate_limit_requests, settings.rate_limit_window_seconds)
    allowed, retry_after = limiter.check_and_record(str(principal.id))
    if not allowed:
        metrics.increment("assistant_rate_limited_total", role=principal.role)
        metrics.increment("assistant_requests_total", status="429", decision="RATE_LIMITED")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_rate_limited",
            correlation_id=correlation_id,
            role=principal.role,
            decision="RATE_LIMITED",
            http_status=status.HTTP_429_TOO_MANY_REQUESTS,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=settings.provider,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "RATE_LIMITED",
                "message": "Has superado el límite de solicitudes al asistente. Intenta nuevamente en unos momentos.",
                "correlation_id": correlation_id,
            },
            headers={"Retry-After": str(retry_after)},
        )

    # Build provider (fail closed; no silent fallback from gemini to fake)
    try:
        provider = build_provider(settings)
    except (ProviderConfigurationError, ProviderUnavailableError) as exc:
        metrics.increment("assistant_provider_errors_total", error_class=type(exc).__name__)
        metrics.increment("assistant_requests_total", status="503", decision="UNAVAILABLE")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_provider_unavailable",
            correlation_id=correlation_id,
            role=principal.role,
            decision="UNAVAILABLE",
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=settings.provider,
            error_class=type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "ASSISTANT_UNAVAILABLE",
                "message": "El asistente no está disponible en este momento. Puedes continuar usando la navegación manual.",
                "correlation_id": correlation_id,
            },
        ) from None

    # Interpret via provider (untrusted output, closed non-sensitive context + sanitized ephemeral turns)
    offline_pending = payload.context.offline_pending_count if payload.context else None
    safe_ctx = SafeContext(
        role=principal.role,
        correlation_id=correlation_id,
        current_screen=payload.context.current_screen if payload.context else None,
        last_intent=payload.context.last_intent if payload.context else None,
        offline_pending_count=offline_pending,
        recent_turns=tuple(safe_turns),
    )
    try:
        raw_candidate = provider.interpret(message_text, safe_ctx)
    except ProviderTimeoutError as exc:
        metrics.increment("assistant_provider_errors_total", error_class=type(exc).__name__)
        metrics.increment("assistant_requests_total", status="504", decision="TIMEOUT")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_provider_timeout",
            correlation_id=correlation_id,
            role=principal.role,
            decision="TIMEOUT",
            http_status=status.HTTP_504_GATEWAY_TIMEOUT,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=provider.provider_name,
            error_class=type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail={
                "code": "ASSISTANT_TIMEOUT",
                "message": "El asistente tardó demasiado en responder. Puedes continuar usando la navegación manual.",
                "correlation_id": correlation_id,
            },
        ) from None
    except (ProviderError, ProviderOutputInvalidError) as exc:
        metrics.increment("assistant_provider_errors_total", error_class=type(exc).__name__)
        metrics.increment("assistant_requests_total", status="503", decision="PROVIDER_ERROR")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_provider_error",
            correlation_id=correlation_id,
            role=principal.role,
            decision="UNAVAILABLE",
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=provider.provider_name,
            error_class=type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "ASSISTANT_UNAVAILABLE",
                "message": "El asistente no está disponible en este momento. Puedes continuar usando la navegación manual.",
                "correlation_id": correlation_id,
            },
        ) from None

    use_natural = provider.provider_name == "gemini"
    compose_fn = getattr(provider, "compose_grounded_reply", None)

    def _run_authorized_insight(intent: str, params: Dict[str, Any]) -> Tuple[str, Optional[str]]:
        internal_client = build_internal_read_client(
            settings=settings,
            authorization_header=authorization_header,
            correlation_id=correlation_id,
        )
        spec = INTENT_REGISTRY.get(intent)
        composer = None
        if use_natural and callable(compose_fn):
            composer = lambda target_intent, facts: compose_fn(
                message=message_text,
                safe_context=safe_ctx,
                intent=target_intent,
                verified_facts=facts,
            )
        return resolve_insight(
            intent=intent,
            parameters=params,
            client=internal_client,
            default_suggested_target=spec.suggested_target if spec else None,
            offline_pending_count=offline_pending,
            composer=composer,
        )

    # Local validation + independent RBAC authorization + output guardrails
    request_id = str(uuid.uuid4())
    try:
        response = validate_and_authorize_candidate(
            raw_candidate,
            principal,
            request_id,
            insight_resolver=_run_authorized_insight,
            allow_natural_reply=use_natural,
        )
    except AssistantForbiddenError as exc:
        metrics.increment("assistant_rbac_denials_total", role=principal.role)
        metrics.increment("assistant_requests_total", status="403", decision="FORBIDDEN")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_rbac_denied",
            correlation_id=correlation_id,
            role=principal.role,
            intent=exc.intent,
            decision="FORBIDDEN",
            http_status=status.HTTP_403_FORBIDDEN,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=provider.provider_name,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": exc.message,
                "correlation_id": correlation_id,
            },
        ) from None
    except ProviderOutputInvalidError as exc:
        metrics.increment("assistant_provider_errors_total", error_class=type(exc).__name__)
        metrics.increment("assistant_requests_total", status="503", decision="INVALID_OUTPUT")
        log_assistant_event(
            level=logging.WARNING,
            event="assistant_invalid_provider_output",
            correlation_id=correlation_id,
            role=principal.role,
            decision="UNAVAILABLE",
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            latency_ms=(time.monotonic() - start) * 1000.0,
            provider=provider.provider_name,
            error_class=type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "ASSISTANT_UNAVAILABLE",
                "message": "El asistente no está disponible en este momento. Puedes continuar usando la navegación manual.",
                "correlation_id": correlation_id,
            },
        ) from None

    metrics.increment("assistant_requests_total", status="200", decision=response.status)
    log_assistant_event(
        level=logging.INFO,
        event="assistant_request",
        correlation_id=correlation_id,
        role=principal.role,
        intent=response.intent,
        decision=response.status,
        http_status=status.HTTP_200_OK,
        latency_ms=(time.monotonic() - start) * 1000.0,
        provider=provider.provider_name,
    )
    return response
