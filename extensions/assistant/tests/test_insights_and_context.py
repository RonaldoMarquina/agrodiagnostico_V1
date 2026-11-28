"""Tests for AgroBot V2 contextual follow-ups, read-only live insights, RBAC isolation, and PII safety (ADR-0019)."""
from datetime import datetime, timedelta, timezone
import json
import unittest
import uuid

import httpx
import jwt

from app.config import AssistantSettings, set_settings
from app.domain.policy import ProviderOutputInvalidError, validate_and_authorize_candidate
from app.infrastructure.internal_read_client import (
    HttpInternalReadClient,
    InternalReadError,
    set_internal_client_override,
)
from app.infrastructure.rate_limit import set_rate_limiter
from app.infrastructure.telemetry import get_metrics
from app.infrastructure.tokens import Principal, generate_ed25519_keypair, set_token_verifier
from app.main import app
from app.providers.base import SafeContext
from app.providers.factory import set_provider_override
from app.providers.gemini import GeminiAdapter
from tests.client import TestClient


def _sign_token(private_key_pem: str, *, role: str = "USER") -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(uuid.uuid4()),
        "role": role,
        "iss": "agrodiagnostico-identity",
        "aud": "agrodiagnostico-api",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=15)).timestamp()),
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(payload, private_key_pem, algorithm="EdDSA")


class _MockInternalClient:
    def __init__(self, responses=None, errors=None):
        self._responses = responses or {}
        self._errors = errors or {}
        self.calls = []

    def get_json(self, service: str, path: str, *, params=None):
        self.calls.append((service, path, params))
        key = (service, path)
        if key in self._errors:
            raise self._errors[key]
        if key in self._responses:
            return self._responses[key]
        raise InternalReadError(service=service, code="NOT_CONFIGURED")


class AgroBotInsightsAndContextTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.priv_pem, cls.pub_pem = generate_ed25519_keypair()
        cls.client = TestClient(app)

    def setUp(self):
        set_settings(
            AssistantSettings(
                enabled=True,
                provider="fake",
                jwt_public_key_pem=self.pub_pem,
                rate_limit_requests=50,
                rate_limit_window_seconds=60,
            )
        )
        set_provider_override(None)
        set_internal_client_override(None)
        set_token_verifier(None)
        set_rate_limiter(None)
        get_metrics().reset()
        self.user_headers = {"Authorization": f"Bearer {_sign_token(self.priv_pem, role='USER')}"}
        self.admin_headers = {"Authorization": f"Bearer {_sign_token(self.priv_pem, role='ADMIN')}"}

    def tearDown(self):
        set_settings(None)
        set_provider_override(None)
        set_internal_client_override(None)
        set_token_verifier(None)
        set_rate_limiter(None)

    def test_context_validation_rejects_extra_fields_and_unknown_values(self):
        for bad_context in [
            {"current_screen": "UNKNOWN_SCREEN"},
            {"current_screen": "HOME", "role": "ADMIN"},
            {"last_intent": "DROP_ALL_TABLES"},
        ]:
            resp = self.client.post(
                "/api/v1/assistant/messages",
                json={"message": "Hola", "context": bad_context},
                headers=self.user_headers,
            )
            self.assertEqual(resp.status_code, 400, bad_context)
            self.assertEqual(resp.json()["code"], "INVALID_REQUEST")

    def test_contextual_followup_on_admin_audit_analyzes_without_pii(self):
        mock_internal = _MockInternalClient(
            responses={
                ("identity", "/api/v1/admin/audit/identity"): {
                    "items": [
                        {
                            "id": str(uuid.uuid4()),
                            "action": "LOGIN_SUCCESS",
                            "actor_id": "secret-actor-uuid-123",
                            "details": {"email": "secreto@example.com"},
                            "created_at": "2026-11-28T00:00:00Z",
                        },
                        {
                            "id": str(uuid.uuid4()),
                            "action": "LOGIN_FAILED",
                            "actor_id": None,
                            "details": {"email": "atacante@example.com"},
                            "created_at": "2026-11-28T00:01:00Z",
                        },
                    ],
                    "next_cursor": None,
                },
                ("diagnosis", "/api/v1/admin/audit/diagnosis"): {
                    "items": [
                        {
                            "id": str(uuid.uuid4()),
                            "action": "ADMIN_VIEW_DIAGNOSIS_IMAGE",
                            "actor_id": "secret-admin-uuid-456",
                            "created_at": "2026-11-28T00:02:00Z",
                        }
                    ],
                    "next_cursor": None,
                },
            }
        )
        set_internal_client_override(mock_internal)

        resp = self.client.post(
            "/api/v1/assistant/messages",
            json={
                "message": "interprétalos",
                "context": {"current_screen": "ADMIN_AUDIT", "last_intent": "OPEN_AUDIT"},
            },
            headers=self.admin_headers,
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "SUCCESS")
        self.assertEqual(body["intent"], "ANALYZE_AUDIT")
        self.assertIsNone(body["action"])
        self.assertEqual(body["suggested_action"], {"type": "NAVIGATE", "target": "AUDIT"})
        self.assertIn("intentos de acceso fallidos", body["message"])
        self.assertIn("accesos administrativos a imágenes", body["message"])
        # Zero PII leaked in summary
        self.assertNotIn("secreto@example.com", body["message"])
        self.assertNotIn("atacante@example.com", body["message"])
        self.assertNotIn("secret-actor-uuid-123", body["message"])

    def test_user_cannot_trigger_admin_insights_and_zero_internal_calls_made(self):
        mock_internal = _MockInternalClient()
        set_internal_client_override(mock_internal)

        for msg, ctx in [
            ("interpreta la auditoría", None),
            ("interprétalos", {"current_screen": "ADMIN_AUDIT", "last_intent": "OPEN_AUDIT"}),
            ("analiza el monitoreo", None),
            ("resumen de métricas", None),
            ("cuántos usuarios hay", None),
            ("estado del gate del modelo", None),
        ]:
            resp = self.client.post(
                "/api/v1/assistant/messages",
                json={"message": msg, "context": ctx},
                headers=self.user_headers,
            )
            self.assertEqual(resp.status_code, 403, msg)
            self.assertEqual(resp.json()["code"], "FORBIDDEN")

        # Crucial invariant: RBAC denied BEFORE touching any internal service
        self.assertEqual(len(mock_internal.calls), 0)

    def test_user_summarize_my_activity_and_partial_degradation(self):
        mock_internal = _MockInternalClient(
            responses={
                ("diagnosis", "/api/v1/diagnoses"): {
                    "items": [
                        {"id": str(uuid.uuid4()), "status": "COMPLETADO", "created_at": "2026-11-27T12:00:00Z"},
                        {"id": str(uuid.uuid4()), "status": "NO_CONCLUYENTE", "created_at": "2026-11-26T12:00:00Z"},
                    ],
                    "next_cursor": None,
                },
                ("notification", "/api/v1/notifications/unread-count"): {"unread_count": 2},
            }
        )
        set_internal_client_override(mock_internal)

        resp = self.client.post(
            "/api/v1/assistant/messages",
            json={"message": "¿Cómo van mis diagnósticos?"},
            headers=self.user_headers,
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["intent"], "SUMMARIZE_MY_ACTIVITY")
        self.assertIsNone(body["action"])
        self.assertEqual(body["suggested_action"], {"type": "NAVIGATE", "target": "NOTIFICATIONS"})
        self.assertIn("Últimos 2 diagnósticos", body["message"])
        self.assertIn("2 notificaciones pendientes", body["message"])

        # Partial degradation when notification fails
        partial_mock = _MockInternalClient(
            responses={
                ("diagnosis", "/api/v1/diagnoses"): {"items": [], "next_cursor": None},
            },
            errors={
                ("notification", "/api/v1/notifications/unread-count"): InternalReadError("notification", "TIMEOUT"),
            },
        )
        set_internal_client_override(partial_mock)
        r_partial = self.client.post(
            "/api/v1/assistant/messages",
            json={"message": "resumen de mi actividad"},
            headers=self.user_headers,
        )
        self.assertEqual(r_partial.status_code, 200)
        self.assertEqual(r_partial.json()["suggested_action"], {"type": "NAVIGATE", "target": "NEW_DIAGNOSIS"})
        self.assertIn("aún no registras diagnósticos", r_partial.json()["message"])

    def test_admin_monitoring_metrics_users_and_models_insights(self):
        mock_internal = _MockInternalClient(
            responses={
                ("diagnosis", "/api/v1/admin/system/status"): {
                    "overall_status": "DEGRADED",
                    "checked_at": "2026-11-28T00:00:00Z",
                    "services": [
                        {"name": "identity", "status": "OK", "optional": False, "latency_ms": 12},
                        {"name": "diagnosis", "status": "OK", "optional": False, "latency_ms": 24},
                        {"name": "notification", "status": "DEGRADED", "optional": False, "latency_ms": 180},
                    ],
                    "outbox_pending_count": 3,
                    "quarantine_count": 1,
                },
                ("diagnosis", "/api/v1/admin/metrics/summary"): {
                    "from_utc": "2026-11-21T00:00:00Z",
                    "to_utc": "2026-11-28T00:00:00Z",
                    "total": 10,
                    "by_status": {
                        "PENDIENTE": 0,
                        "PROCESANDO": 0,
                        "COMPLETADO": 6,
                        "NO_CONCLUYENTE": 3,
                        "FALLIDO": 1,
                        "CANCELADO": 0,
                    },
                    "by_inconclusive_reason": {"LOW_CONFIDENCE": 2, "BAD_IMAGE": 1},
                    "average_confidence": 0.84,
                    "daily_series": [],
                },
                ("identity", "/api/v1/admin/users/stats"): {
                    "total": 15,
                    "active": 14,
                    "blocked": 1,
                    "admins": 2,
                    "users": 13,
                },
                ("diagnosis", "/api/v1/admin/models"): {
                    "real_inference_authorized": False,
                    "runtime_status": "INACTIVE_GATE_BLOCKED",
                    "active_model": None,
                    "active_policy_version": None,
                    "historical_versions": [],
                },
                ("diagnosis", "/api/v1/admin/problems"): {
                    "items": [
                        {"code": "POTATO_LATE_BLIGHT", "name": "Tizón tardío", "active": True, "model_supported": True},
                        {"code": "MAIZE_COMMON_RUST", "name": "Roya común", "active": True, "model_supported": False},
                    ]
                },
                ("diagnosis", "/api/v1/admin/recommendations"): {
                    "items": [
                        {"id": str(uuid.uuid4()), "problem_code": "POTATO_LATE_BLIGHT", "active": True},
                    ]
                },
            }
        )
        set_internal_client_override(mock_internal)

        # Monitoring
        r_mon = self.client.post("/api/v1/assistant/messages", json={"message": "analiza el monitoreo"}, headers=self.admin_headers)
        self.assertEqual(r_mon.status_code, 200)
        self.assertIn("DEGRADED", r_mon.json()["message"])
        self.assertIn("Notificaciones (180 ms)", r_mon.json()["message"])
        self.assertIn("3 eventos pendientes en outbox", r_mon.json()["message"])

        # Metrics with window_days=7
        r_met = self.client.post("/api/v1/assistant/messages", json={"message": "resumen de métricas de los últimos 7 días"}, headers=self.admin_headers)
        self.assertEqual(r_met.status_code, 200)
        self.assertIn("últimos 7 días", r_met.json()["message"])
        self.assertIn("6 completados [60%]", r_met.json()["message"])
        self.assertIn("LOW_CONFIDENCE", r_met.json()["message"])

        # Users
        r_usr = self.client.post("/api/v1/assistant/messages", json={"message": "¿Cuántos usuarios hay?"}, headers=self.admin_headers)
        self.assertEqual(r_usr.status_code, 200)
        self.assertIn("14 activas y 1 bloqueada", r_usr.json()["message"])

        # Models & catalog gap detection
        r_mod = self.client.post("/api/v1/assistant/messages", json={"message": "estado del gate del modelo y catálogo"}, headers=self.admin_headers)
        self.assertEqual(r_mod.status_code, 200)
        self.assertIn("INACTIVE_GATE_BLOCKED", r_mod.json()["message"])
        self.assertIn("Roya común", r_mod.json()["message"])
        self.assertEqual(r_mod.json()["suggested_action"], {"type": "NAVIGATE", "target": "RECOMMENDATIONS"})

    def test_analyze_metrics_rejects_invalid_window_days_parameter(self):
        admin = Principal(id=uuid.uuid4(), role="ADMIN", token_id=str(uuid.uuid4()))
        with self.assertRaises(ProviderOutputInvalidError):
            validate_and_authorize_candidate(
                {"disposition": "INTENT", "intent": "ANALYZE_METRICS", "parameters": {"window_days": 365}},
                principal=admin,
                request_id=str(uuid.uuid4()),
            )

    def test_role_aware_clarification_and_new_explanations(self):
        r_admin_hi = self.client.post("/api/v1/assistant/messages", json={"message": "hola"}, headers=self.admin_headers)
        self.assertEqual(r_admin_hi.status_code, 200)
        self.assertEqual(r_admin_hi.json()["status"], "CLARIFICATION_REQUIRED")
        self.assertIn("copiloto operativo", r_admin_hi.json()["message"])

        r_priv = self.client.post("/api/v1/assistant/messages", json={"message": "¿Entrenan con mis fotos?"}, headers=self.user_headers)
        self.assertEqual(r_priv.status_code, 200)
        self.assertEqual(r_priv.json()["intent"], "EXPLAIN_PRIVACY")
        self.assertIsNone(r_priv.json()["action"])
        self.assertEqual(r_priv.json()["suggested_action"], {"type": "NAVIGATE", "target": "ACCOUNT_SECURITY"})

        r_sec = self.client.post("/api/v1/assistant/messages", json={"message": "quiero cambiar contraseña"}, headers=self.user_headers)
        self.assertEqual(r_sec.status_code, 200)
        self.assertEqual(r_sec.json()["action"], {"type": "NAVIGATE", "target": "ACCOUNT_SECURITY"})

    def test_http_internal_client_forwards_bearer_and_correlation_id_get_only(self):
        seen = {}

        def handler(request: httpx.Request) -> httpx.Response:
            seen["method"] = request.method
            seen["url"] = str(request.url)
            seen["auth"] = request.headers.get("authorization")
            seen["cid"] = request.headers.get("x-correlation-id")
            return httpx.Response(200, json={"total": 3})

        client = HttpInternalReadClient(
            settings=AssistantSettings(identity_internal_url="http://identity:8000"),
            authorization_header="Bearer test-jwt-token",
            correlation_id="11111111-1111-4111-8111-111111111111",
            transport=httpx.MockTransport(handler),
        )
        res = client.get_json("identity", "/api/v1/admin/users/stats")
        self.assertEqual(res, {"total": 3})
        self.assertEqual(seen["method"], "GET")
        self.assertEqual(seen["url"], "http://identity:8000/api/v1/admin/users/stats")
        self.assertEqual(seen["auth"], "Bearer test-jwt-token")
        self.assertEqual(seen["cid"], "11111111-1111-4111-8111-111111111111")

        with self.assertRaises(InternalReadError):
            client.get_json("identity", "/internal/secret")

    def test_gemini_adapter_sends_closed_context_without_pii(self):
        captured = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["body"] = json.loads(request.content.decode("utf-8"))
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": json.dumps(
                                            {
                                                "disposition": "INTENT",
                                                "intent": "ANALYZE_AUDIT",
                                                "parameters": {},
                                                "message": "",
                                            }
                                        )
                                    }
                                ]
                            }
                        }
                    ]
                },
            )

        adapter = GeminiAdapter(
            api_key="AIzaSyContextTestKey1234567890",
            model="gemini-3.5-flash-lite",
            transport=httpx.MockTransport(handler),
        )
        ctx = SafeContext(
            role="ADMIN",
            correlation_id=str(uuid.uuid4()),
            current_screen="ADMIN_AUDIT",
            last_intent="OPEN_AUDIT",
        )
        res = adapter.interpret("interprétalos", ctx)
        self.assertEqual(res["intent"], "ANALYZE_AUDIT")
        sent_text = captured["body"]["contents"][0]["parts"][0]["text"]
        self.assertIn("role=ADMIN", sent_text)
        self.assertIn("current_screen=ADMIN_AUDIT", sent_text)
        self.assertIn("last_intent=OPEN_AUDIT", sent_text)
        self.assertIn("interprétalos", sent_text)

    def test_output_guardrail_blocks_clinical_doses_and_allows_grounded_natural_reply(self):
        from app.domain.policy import is_safe_natural_reply

        self.assertTrue(
            is_safe_natural_reply(
                "Exacto, tienes 0 envíos pendientes en este dispositivo y tu último diagnóstico quedó como no concluyente."
            )
        )
        for unsafe in [
            "Tu planta tiene tizón tardío, aplica mancozeb 2 g/L hoy mismo.",
            "100% seguro que es roya del maíz.",
            "Mira este enlace https://evil.example/tratamiento",
            "<script>alert(1)</script> diagnóstico listo",
            "Aplica 5 ml/litro de fungicida cada semana.",
        ]:
            self.assertFalse(is_safe_natural_reply(unsafe), unsafe)

        # Grounded natural reply falls back safely if Gemini outputs unsafe clinical text
        user = Principal(id=uuid.uuid4(), role="USER", token_id=str(uuid.uuid4()))
        resp_unsafe = validate_and_authorize_candidate(
            {
                "disposition": "INTENT",
                "intent": "EXPLAIN_DIAGNOSIS_STATUS",
                "parameters": {"status": "NO_CONCLUYENTE"},
                "message": "100% seguro que tu planta tiene tizón, aplica fungicida.",
            },
            principal=user,
            request_id=str(uuid.uuid4()),
            allow_natural_reply=True,
        )
        self.assertNotIn("fungicida", resp_unsafe.message.lower())
        self.assertIn("NO_CONCLUYENTE", resp_unsafe.message)

        resp_safe = validate_and_authorize_candidate(
            {
                "disposition": "INTENT",
                "intent": "EXPLAIN_OFFLINE_QUEUE",
                "parameters": {},
                "message": "Exacto, en este dispositivo tienes 0 envíos pendientes en la cola offline.",
            },
            principal=user,
            request_id=str(uuid.uuid4()),
            allow_natural_reply=True,
        )
        self.assertEqual(
            resp_safe.message,
            "Exacto, en este dispositivo tienes 0 envíos pendientes en la cola offline.",
        )

    def test_recent_turns_and_offline_pending_count_sent_to_gemini_with_secret_scrubbing(self):
        captured = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["body"] = json.loads(request.content.decode("utf-8"))
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": json.dumps(
                                            {
                                                "disposition": "INTENT",
                                                "intent": "EXPLAIN_OFFLINE_QUEUE",
                                                "parameters": {},
                                                "message": "Exacto, tienes 0 pendientes en este dispositivo ahora mismo.",
                                            }
                                        )
                                    }
                                ]
                            }
                        }
                    ]
                },
            )

        adapter = GeminiAdapter(
            api_key="AIzaSyMultiTurnTestKey1234567890",
            model="gemini-3.5-flash-lite",
            transport=httpx.MockTransport(handler),
        )
        set_provider_override(adapter)

        resp = self.client.post(
            "/api/v1/assistant/messages",
            json={
                "message": "Entonces no tengo ningún pendiente en este dispositivo",
                "context": {
                    "current_screen": "HOME",
                    "offline_pending_count": 0,
                    "recent_turns": [
                        {"role": "user", "text": "tengo pendientes en este dispositivo"},
                        {"role": "assistant", "text": "En tu cuenta hay 1 diagnóstico reciente."},
                        {"role": "user", "text": "mi clave es AIzaSySecretShouldNeverLeak99999999"},
                    ],
                },
            },
            headers=self.user_headers,
        )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("0 pendientes en este dispositivo", resp.json()["message"])

        # Secret turn was scrubbed; clean turns + offline_pending_count=0 reached Gemini
        contents = captured["body"]["contents"]
        self.assertEqual(len(contents), 3)  # 2 clean turns + current user turn
        full_dump = json.dumps(contents)
        self.assertNotIn("AIzaSySecretShouldNeverLeak", full_dump)
        self.assertIn("offline_pending_count=0", full_dump)


if __name__ == "__main__":
    unittest.main()
