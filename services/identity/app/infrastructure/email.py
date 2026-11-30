"""Email delivery adapters for verification and password recovery (ADR-0020)."""
from email.message import EmailMessage
import html
import logging
import os
from pathlib import Path
import smtplib
from typing import List, Optional, Protocol
from urllib.parse import quote

logger = logging.getLogger("identity.email")


def mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) >= 2 else "*"
    return f"{prefix}***@{domain}"


def build_public_action_url(base_url: str, path: str, raw_token: str) -> str:
    normalized = (base_url or "http://localhost:8080").strip().rstrip("/")
    clean_path = path if path.startswith("/") else f"/{path}"
    return f"{normalized}{clean_path}?token={quote(raw_token, safe='')}"


class EmailSender(Protocol):
    """Decoupled interface for dispatching transactional identity emails."""

    def send_email_verification(
        self, to_email: str, raw_token: str, display_name: str = ""
    ) -> bool:
        """Send account email verification link containing the one-time token."""
        ...

    def send_password_recovery(self, to_email: str, raw_token: str) -> bool:
        """Send password recovery email containing the one-time token."""
        ...


class InMemoryEmailSender:
    """In-memory email sender for testing and local unit verification."""

    def __init__(self, fail_verification: bool = False, fail_recovery: bool = False):
        self.sent_messages: List[dict] = []
        self.fail_verification = fail_verification
        self.fail_recovery = fail_recovery

    def send_email_verification(
        self, to_email: str, raw_token: str, display_name: str = ""
    ) -> bool:
        if self.fail_verification:
            return False
        self.sent_messages.append(
            {
                "to": to_email,
                "type": "EMAIL_VERIFICATION",
                "token": raw_token,
                "display_name": display_name,
            }
        )
        return True

    def send_password_recovery(self, to_email: str, raw_token: str) -> bool:
        if self.fail_recovery:
            return False
        self.sent_messages.append(
            {
                "to": to_email,
                "type": "PASSWORD_RECOVERY",
                "token": raw_token,
            }
        )
        return True

    def clear(self) -> None:
        self.sent_messages.clear()


class LoggingEmailSender:
    """Local development email sender that logs masked delivery attempts safely."""

    def send_email_verification(
        self, to_email: str, raw_token: str, display_name: str = ""
    ) -> bool:
        logger.info("Email verification dispatched to %s", mask_email(to_email))
        return True

    def send_password_recovery(self, to_email: str, raw_token: str) -> bool:
        logger.info("Password recovery email dispatched to %s", mask_email(to_email))
        return True


class SmtpEmailSender:
    """Configurable STARTTLS SMTP sender (Brevo-compatible, stdlib smtplib)."""

    def __init__(
        self,
        host: str,
        port: int,
        sender: str,
        public_app_url: str = "http://localhost:8080",
        username: Optional[str] = None,
        password: Optional[str] = None,
        use_tls: bool = True,
        timeout_seconds: float = 10.0,
    ):
        self.host = host
        self.port = port
        self.sender = sender
        self.public_app_url = public_app_url
        self.username = username
        self.password = password
        self.use_tls = use_tls
        self.timeout_seconds = timeout_seconds

    @classmethod
    def from_environment(cls) -> "SmtpEmailSender":
        host = os.environ.get("SMTP_HOST", "").strip()
        port = int(os.environ.get("SMTP_PORT", "587"))
        sender = os.environ.get("SMTP_FROM", "no-reply@agrodiagnostico.local").strip()
        public_app_url = os.environ.get("PUBLIC_APP_URL", "http://localhost:8080").strip()
        username = os.environ.get("SMTP_USER") or None
        password = os.environ.get("SMTP_PASSWORD") or None
        pw_file = os.environ.get("SMTP_PASSWORD_FILE")
        if not password and pw_file and Path(pw_file).is_file():
            file_secret = Path(pw_file).read_text(encoding="utf-8").strip()
            password = file_secret or None
        use_tls = os.environ.get("SMTP_USE_TLS", "true").strip().lower() == "true"
        timeout = float(os.environ.get("SMTP_TIMEOUT_SECONDS", "10.0"))
        return cls(
            host=host,
            port=port,
            sender=sender,
            public_app_url=public_app_url,
            username=username,
            password=password,
            use_tls=use_tls,
            timeout_seconds=timeout,
        )

    def _send_message(self, msg: EmailMessage, recipient: str, purpose: str) -> bool:
        if not self.host:
            logger.warning(
                "SMTP not configured; skipping %s email for %s",
                purpose,
                mask_email(recipient),
            )
            return False

        try:
            with smtplib.SMTP(self.host, self.port, timeout=self.timeout_seconds) as smtp:
                if self.use_tls:
                    smtp.starttls()
                if self.username and self.password:
                    smtp.login(self.username, self.password)
                smtp.send_message(msg)
            logger.info("SMTP %s email sent to %s", purpose, mask_email(recipient))
            return True
        except smtplib.SMTPAuthenticationError:
            logger.error(
                "SMTP authentication failed while sending %s email to %s",
                purpose,
                mask_email(recipient),
            )
            return False
        except (OSError, smtplib.SMTPException):
            logger.error(
                "SMTP delivery failed while sending %s email to %s",
                purpose,
                mask_email(recipient),
            )
            return False

    def send_email_verification(
        self, to_email: str, raw_token: str, display_name: str = ""
    ) -> bool:
        verify_url = build_public_action_url(
            self.public_app_url, "/verificar-correo", raw_token
        )
        greeting = f"Hola {display_name.strip()}," if display_name.strip() else "Hola,"
        safe_greeting = html.escape(greeting)
        safe_url = html.escape(verify_url, quote=True)

        msg = EmailMessage()
        msg["Subject"] = "AgroDiagnóstico: verifica tu correo electrónico"
        msg["From"] = self.sender
        msg["To"] = to_email
        msg.set_content(
            f"{greeting}\n\n"
            "Gracias por registrarte en AgroDiagnóstico.\n"
            "Para activar tu cuenta y poder iniciar sesión, confirma tu correo electrónico en el siguiente enlace "
            "(válido por 24 horas):\n\n"
            f"{verify_url}\n\n"
            "Si no creaste esta cuenta, puedes ignorar este mensaje.\n"
        )
        msg.add_alternative(
            (
                "<!doctype html><html lang='es'><body style='font-family:system-ui,sans-serif;color:#1F2A24;background:#F6F8F5;padding:24px;'>"
                "<div style='max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #D5DDD3;border-radius:16px;padding:28px;'>"
                "<p style='margin:0 0 8px;font-size:12px;font-weight:700;color:#2E7D32;text-transform:uppercase;letter-spacing:0.06em;'>AgroDiagnóstico</p>"
                "<h1 style='margin:0 0 12px;font-size:22px;color:#1F2A24;'>Verifica tu correo electrónico</h1>"
                f"<p style='margin:0 0 12px;font-size:15px;line-height:1.5;'>{safe_greeting}</p>"
                "<p style='margin:0 0 20px;font-size:15px;line-height:1.5;color:#5B6B61;'>"
                "Confirma tu dirección de correo para activar tu cuenta e iniciar sesión. Este enlace caduca en 24 horas."
                "</p>"
                f"<p style='margin:0 0 20px;'><a href='{safe_url}' style='display:inline-block;background:#2E7D32;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:999px;'>Confirmar mi correo</a></p>"
                f"<p style='margin:0 0 12px;font-size:12px;color:#5B6B61;word-break:break-all;'>Si el botón no funciona, copia y pega este enlace:<br>{safe_url}</p>"
                "<p style='margin:16px 0 0;font-size:12px;color:#5B6B61;'>Si no solicitaste este registro, puedes ignorar este correo.</p>"
                "</div></body></html>"
            ),
            subtype="html",
        )
        return self._send_message(msg, to_email, "verification")

    def send_password_recovery(self, to_email: str, raw_token: str) -> bool:
        reset_url = build_public_action_url(
            self.public_app_url, "/restablecer-contrasena", raw_token
        )
        safe_url = html.escape(reset_url, quote=True)

        msg = EmailMessage()
        msg["Subject"] = "AgroDiagnóstico: restablece tu contraseña"
        msg["From"] = self.sender
        msg["To"] = to_email
        msg.set_content(
            "Hola,\n\n"
            "Recibimos una solicitud para restablecer la contraseña de tu cuenta en AgroDiagnóstico.\n"
            "Abre el siguiente enlace (válido por 30 minutos y de un solo uso) para definir una nueva contraseña:\n\n"
            f"{reset_url}\n\n"
            "Si no solicitaste este cambio, puedes ignorar este mensaje; tu contraseña actual seguirá vigente.\n"
        )
        msg.add_alternative(
            (
                "<!doctype html><html lang='es'><body style='font-family:system-ui,sans-serif;color:#1F2A24;background:#F6F8F5;padding:24px;'>"
                "<div style='max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #D5DDD3;border-radius:16px;padding:28px;'>"
                "<p style='margin:0 0 8px;font-size:12px;font-weight:700;color:#2E7D32;text-transform:uppercase;letter-spacing:0.06em;'>AgroDiagnóstico</p>"
                "<h1 style='margin:0 0 12px;font-size:22px;color:#1F2A24;'>Restablece tu contraseña</h1>"
                "<p style='margin:0 0 20px;font-size:15px;line-height:1.5;color:#5B6B61;'>"
                "Recibimos una solicitud para cambiar tu contraseña. Usa el botón de abajo dentro de los próximos 30 minutos."
                "</p>"
                f"<p style='margin:0 0 20px;'><a href='{safe_url}' style='display:inline-block;background:#2E7D32;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:999px;'>Definir nueva contraseña</a></p>"
                f"<p style='margin:0 0 12px;font-size:12px;color:#5B6B61;word-break:break-all;'>Si el botón no funciona, copia y pega este enlace:<br>{safe_url}</p>"
                "<p style='margin:16px 0 0;font-size:12px;color:#5B6B61;'>Si no solicitaste este cambio, ignora este correo.</p>"
                "</div></body></html>"
            ),
            subtype="html",
        )
        return self._send_message(msg, to_email, "password_recovery")


_GLOBAL_SENDER: Optional[EmailSender] = None


def get_email_sender() -> EmailSender:
    global _GLOBAL_SENDER
    if _GLOBAL_SENDER is None:
        mode = os.environ.get("EMAIL_SENDER_MODE", "memory").strip().lower()
        if mode == "smtp":
            _GLOBAL_SENDER = SmtpEmailSender.from_environment()
        elif mode == "logging":
            _GLOBAL_SENDER = LoggingEmailSender()
        else:
            _GLOBAL_SENDER = InMemoryEmailSender()
    return _GLOBAL_SENDER


def set_email_sender(sender: Optional[EmailSender]) -> None:
    global _GLOBAL_SENDER
    _GLOBAL_SENDER = sender
