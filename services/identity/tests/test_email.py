"""Unit tests for email sender adapters including Brevo-compatible STARTTLS SMTP (ADR-0020)."""
import logging
import os
import smtplib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.infrastructure.email import (
    InMemoryEmailSender,
    LoggingEmailSender,
    SmtpEmailSender,
    build_public_action_url,
)


class TestEmailSender(unittest.TestCase):
    def test_in_memory_sender_verification_and_recovery(self):
        sender = InMemoryEmailSender()
        self.assertEqual(len(sender.sent_messages), 0)

        self.assertTrue(
            sender.send_email_verification("farmer@example.com", "verify-tok-1", "Alberto")
        )
        self.assertTrue(sender.send_password_recovery("farmer@example.com", "recover-tok-2"))
        self.assertEqual(len(sender.sent_messages), 2)
        self.assertEqual(sender.sent_messages[0]["type"], "EMAIL_VERIFICATION")
        self.assertEqual(sender.sent_messages[0]["token"], "verify-tok-1")
        self.assertEqual(sender.sent_messages[1]["type"], "PASSWORD_RECOVERY")
        self.assertEqual(sender.sent_messages[1]["token"], "recover-tok-2")

        sender.clear()
        self.assertEqual(len(sender.sent_messages), 0)

    def test_logging_sender_never_logs_raw_token(self):
        sender = LoggingEmailSender()
        with self.assertLogs("identity.email", level=logging.INFO) as logs:
            self.assertTrue(
                sender.send_email_verification("farmer@example.com", "SUPER_SECRET_VERIFY_TOKEN")
            )
            self.assertTrue(
                sender.send_password_recovery("farmer@example.com", "SUPER_SECRET_RESET_TOKEN")
            )
        joined = "\n".join(logs.output)
        self.assertNotIn("SUPER_SECRET_VERIFY_TOKEN", joined)
        self.assertNotIn("SUPER_SECRET_RESET_TOKEN", joined)
        self.assertNotIn("farmer@example.com", joined)
        self.assertIn("fa***@example.com", joined)

    def test_build_public_action_url_normalizes_trailing_slash(self):
        url = build_public_action_url(
            "https://agro.example.pe/", "/verificar-correo", "abc+def/123"
        )
        self.assertEqual(
            url, "https://agro.example.pe/verificar-correo?token=abc%2Bdef%2F123"
        )

    def test_smtp_sender_sends_multipart_verification_and_recovery_links(self):
        mock_smtp = MagicMock()
        mock_smtp.__enter__.return_value = mock_smtp

        with tempfile.TemporaryDirectory() as tmp:
            secret_file = Path(tmp) / "smtp_password"
            secret_file.write_text("xsmtpsib-secret-key\n", encoding="utf-8")
            env = {
                "SMTP_HOST": "smtp-relay.brevo.com",
                "SMTP_PORT": "587",
                "SMTP_FROM": "AgroDiagnostico <no-reply@agro.example.pe>",
                "SMTP_USER": "user@smtp-brevo.com",
                "SMTP_PASSWORD_FILE": str(secret_file),
                "SMTP_USE_TLS": "true",
                "PUBLIC_APP_URL": "https://agro.example.pe/",
            }
            with patch.dict(os.environ, env, clear=False):
                sender = SmtpEmailSender.from_environment()

        with patch("app.infrastructure.email.smtplib.SMTP", return_value=mock_smtp) as smtp_cls:
            ok_verify = sender.send_email_verification(
                "agricultor@example.pe", "tok-verify-xyz", "Juan <script>"
            )
            ok_reset = sender.send_password_recovery("agricultor@example.pe", "tok-reset-xyz")

        self.assertTrue(ok_verify)
        self.assertTrue(ok_reset)
        self.assertEqual(smtp_cls.call_count, 2)
        mock_smtp.starttls.assert_called()
        mock_smtp.login.assert_called_with("user@smtp-brevo.com", "xsmtpsib-secret-key")
        self.assertEqual(mock_smtp.send_message.call_count, 2)

        verify_msg = mock_smtp.send_message.call_args_list[0].args[0]
        verify_plain = verify_msg.get_body(preferencelist=("plain",)).get_content()
        verify_html = verify_msg.get_body(preferencelist=("html",)).get_content()
        self.assertIn("https://agro.example.pe/verificar-correo?token=tok-verify-xyz", verify_plain)
        self.assertIn("https://agro.example.pe/verificar-correo?token=tok-verify-xyz", verify_html)
        self.assertNotIn("<script>", verify_html)

        reset_msg = mock_smtp.send_message.call_args_list[1].args[0]
        reset_plain = reset_msg.get_body(preferencelist=("plain",)).get_content()
        self.assertIn(
            "https://agro.example.pe/restablecer-contrasena?token=tok-reset-xyz",
            reset_plain,
        )

    def test_smtp_sender_handles_missing_host_auth_and_network_errors_safely(self):
        unconfigured = SmtpEmailSender(host="", port=587, sender="no-reply@example.test")
        self.assertFalse(unconfigured.send_email_verification("a@b.test", "tok-1"))

        configured = SmtpEmailSender(
            host="smtp-relay.brevo.com",
            port=587,
            sender="no-reply@example.test",
            username="u",
            password="p",
        )
        with patch(
            "app.infrastructure.email.smtplib.SMTP",
            side_effect=smtplib.SMTPAuthenticationError(535, b"auth failed"),
        ):
            with self.assertLogs("identity.email", level=logging.ERROR) as logs:
                self.assertFalse(
                    configured.send_password_recovery("user@example.test", "RAW_SECRET_TOK")
                )
            self.assertNotIn("RAW_SECRET_TOK", "\n".join(logs.output))

        with patch("app.infrastructure.email.smtplib.SMTP", side_effect=OSError("timed out")):
            self.assertFalse(configured.send_email_verification("user@example.test", "tok-2"))


if __name__ == "__main__":
    unittest.main()
