"""Google Identity Services (OIDC ID Token) verification via PyJWT + Google JWKS (ADR-0021)."""
from dataclasses import dataclass
import os
from typing import Optional, Protocol

import jwt
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError, PyJWTError

GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_VALID_ISSUERS = ("https://accounts.google.com", "accounts.google.com")


class GoogleAuthUnavailableError(Exception):
    """Raised when Google Sign-In is disabled or JWKS cannot be reached."""


class InvalidGoogleTokenError(Exception):
    """Raised when a Google ID Token fails cryptographic or claim validation."""


@dataclass(frozen=True)
class GoogleIdentityClaims:
    sub: str
    email: str
    email_verified: bool
    name: Optional[str] = None


class GoogleTokenVerifier(Protocol):
    def verify_id_token(self, credential: str, client_id: str) -> GoogleIdentityClaims:
        ...


class PyJwtGoogleTokenVerifier:
    """Verifies Google RS256 ID Tokens against Google's official JWKS endpoint."""

    def __init__(
        self,
        jwks_url: str = GOOGLE_JWKS_URL,
        cache_lifespan_seconds: int = 3600,
        timeout_seconds: int = 10,
    ):
        self._jwk_client = PyJWKClient(
            jwks_url,
            cache_keys=True,
            lifespan=cache_lifespan_seconds,
            timeout=timeout_seconds,
        )

    def verify_id_token(self, credential: str, client_id: str) -> GoogleIdentityClaims:
        if not credential or not client_id:
            raise InvalidGoogleTokenError("Missing credential or client_id")
        try:
            signing_key = self._jwk_client.get_signing_key_from_jwt(credential)
        except (PyJWKClientConnectionError, OSError) as exc:
            raise GoogleAuthUnavailableError("Google JWKS unreachable") from exc
        except (PyJWKClientError, PyJWTError) as exc:
            raise InvalidGoogleTokenError("Invalid Google JWT header or key") from exc

        try:
            payload = jwt.decode(
                credential,
                signing_key.key,
                algorithms=["RS256"],
                audience=client_id,
                issuer=GOOGLE_VALID_ISSUERS,
                options={"require": ["exp", "iat", "iss", "aud", "sub"]},
            )
        except PyJWTError as exc:
            raise InvalidGoogleTokenError("Invalid or expired Google ID token") from exc

        sub = str(payload.get("sub") or "").strip()
        email = str(payload.get("email") or "").strip().lower()
        email_verified = payload.get("email_verified") is True
        raw_name = payload.get("name")
        name = str(raw_name).strip() if isinstance(raw_name, str) and raw_name.strip() else None

        if not sub or not email or "@" not in email or not email_verified:
            raise InvalidGoogleTokenError("Google token missing verified email or subject")

        return GoogleIdentityClaims(
            sub=sub,
            email=email,
            email_verified=True,
            name=name,
        )


def get_google_client_id() -> Optional[str]:
    raw = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    return raw or None


_GLOBAL_VERIFIER: Optional[GoogleTokenVerifier] = None


def get_google_token_verifier() -> GoogleTokenVerifier:
    global _GLOBAL_VERIFIER
    if _GLOBAL_VERIFIER is None:
        _GLOBAL_VERIFIER = PyJwtGoogleTokenVerifier()
    return _GLOBAL_VERIFIER


def set_google_token_verifier(verifier: Optional[GoogleTokenVerifier]) -> None:
    global _GLOBAL_VERIFIER
    _GLOBAL_VERIFIER = verifier
