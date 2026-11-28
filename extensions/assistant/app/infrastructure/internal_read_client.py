"""Strictly read-only internal HTTP client forwarding caller's Bearer JWT (ADR-0019).

Security properties:
- Only exposes GET requests; never performs POST/PATCH/PUT/DELETE mutations.
- Forwards the caller's validated Authorization Bearer header so the target service
  enforces its own RBAC and ownership independently (double-locked authorization).
- Never logs Authorization headers or raw response bodies.
"""
from typing import Any, Dict, Literal, Optional, Protocol

import httpx

from app.config import AssistantSettings

InternalServiceName = Literal["identity", "diagnosis", "notification"]


class InternalReadError(Exception):
    """Typed non-sensitive error when an internal read-only service call fails."""

    def __init__(self, service: str, code: str, status_code: Optional[int] = None):
        super().__init__(f"Internal read failed for {service}: {code}")
        self.service = service
        self.code = code
        self.status_code = status_code


class InternalReadClient(Protocol):
    """Protocol for read-only internal JSON queries."""

    def get_json(
        self,
        service: InternalServiceName,
        path: str,
        *,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        ...


class HttpInternalReadClient:
    """HTTP GET-only client against AgroDiagnóstico internal application network services."""

    def __init__(
        self,
        *,
        settings: AssistantSettings,
        authorization_header: str,
        correlation_id: str,
        transport: Optional[httpx.BaseTransport] = None,
    ):
        self._base_urls: Dict[InternalServiceName, str] = {
            "identity": settings.identity_internal_url.rstrip("/"),
            "diagnosis": settings.diagnosis_internal_url.rstrip("/"),
            "notification": settings.notification_internal_url.rstrip("/"),
        }
        self._authorization_header = authorization_header
        self._correlation_id = correlation_id
        self._timeout_seconds = max(0.5, float(settings.internal_timeout_seconds))
        self._transport = transport

    def get_json(
        self,
        service: InternalServiceName,
        path: str,
        *,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if not path.startswith("/api/v1/"):
            raise InternalReadError(service=service, code="INVALID_PATH")
        url = f"{self._base_urls[service]}{path}"
        headers = {
            "Authorization": self._authorization_header,
            "X-Correlation-ID": self._correlation_id,
            "Accept": "application/json",
        }
        try:
            with httpx.Client(
                timeout=httpx.Timeout(self._timeout_seconds),
                transport=self._transport,
                trust_env=False,
            ) as client:
                response = client.get(url, headers=headers, params=params)
        except httpx.TimeoutException:
            raise InternalReadError(service=service, code="TIMEOUT") from None
        except httpx.HTTPError:
            raise InternalReadError(service=service, code="UNAVAILABLE") from None

        if response.status_code == 401:
            raise InternalReadError(service=service, code="UNAUTHORIZED", status_code=401)
        if response.status_code == 403:
            raise InternalReadError(service=service, code="FORBIDDEN", status_code=403)
        if response.status_code != 200:
            raise InternalReadError(
                service=service,
                code="UPSTREAM_ERROR",
                status_code=response.status_code,
            )

        try:
            data = response.json()
        except ValueError:
            raise InternalReadError(service=service, code="INVALID_JSON", status_code=200) from None

        if not isinstance(data, dict):
            raise InternalReadError(service=service, code="INVALID_JSON", status_code=200)
        return data


_INTERNAL_CLIENT_OVERRIDE: Optional[InternalReadClient] = None


def set_internal_client_override(client: Optional[InternalReadClient]) -> None:
    global _INTERNAL_CLIENT_OVERRIDE
    _INTERNAL_CLIENT_OVERRIDE = client


def build_internal_read_client(
    *,
    settings: AssistantSettings,
    authorization_header: Optional[str],
    correlation_id: str,
) -> Optional[InternalReadClient]:
    if _INTERNAL_CLIENT_OVERRIDE is not None:
        return _INTERNAL_CLIENT_OVERRIDE
    if not authorization_header or not authorization_header.strip():
        return None
    return HttpInternalReadClient(
        settings=settings,
        authorization_header=authorization_header.strip(),
        correlation_id=correlation_id,
    )
