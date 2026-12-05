"""Deterministic Spanish fake provider for automated tests and controlled demos (VERIFIED_FAKE)."""
import re
from typing import Any, Dict, Optional
import unicodedata

from app.providers.base import SafeContext


def _normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.lower())
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", stripped).strip()


def _detect_status_param(norm: str) -> Optional[str]:
    status_keywords = (
        ("NO_CONCLUYENTE", ("no concluyente", "no_concluyente", "inconcluyente")),
        ("PENDIENTE", ("pendiente",)),
        ("PROCESANDO", ("procesando", "en proceso")),
        ("COMPLETADO", ("completado",)),
        ("FALLIDO", ("fallido",)),
        ("CANCELADO", ("cancelado",)),
    )
    for code, keywords in status_keywords:
        if any(kw in norm for kw in keywords):
            return code
    return None


def _detect_window_days(norm: str) -> Optional[int]:
    if any(kw in norm for kw in ("7 dias", "siete dias", "ultima semana", "semana")):
        return 7
    if any(kw in norm for kw in ("90 dias", "noventa dias", "trimestre", "3 meses")):
        return 90
    if any(kw in norm for kw in ("30 dias", "treinta dias", "ultimo mes")):
        return 30
    return None


def _resolve_contextual_followup(safe_context: SafeContext) -> Optional[str]:
    screen = safe_context.current_screen
    last = safe_context.last_intent
    if screen == "ADMIN_AUDIT" or last == "OPEN_AUDIT":
        return "ANALYZE_AUDIT"
    if screen == "ADMIN_MONITORING" or last == "OPEN_MONITORING":
        return "ANALYZE_MONITORING"
    if screen == "ADMIN_DASHBOARD" or last == "OPEN_ADMIN_DASHBOARD":
        return "ANALYZE_METRICS"
    if screen == "ADMIN_USERS" or last == "OPEN_USER_MANAGEMENT":
        return "ANALYZE_USERS"
    if screen in {"ADMIN_MODELS", "ADMIN_CATALOG", "ADMIN_RECOMMENDATIONS"} or last in {
        "OPEN_MODELS",
        "OPEN_PHYTOSANITARY_CATALOG",
        "OPEN_RECOMMENDATIONS",
    }:
        return "ANALYZE_MODELS_AND_CATALOG"
    if screen in {"HOME", "HISTORY", "DIAGNOSIS_DETAIL", "NOTIFICATIONS"} or last in {
        "OPEN_HISTORY",
        "OPEN_RESULTS",
        "OPEN_NOTIFICATIONS",
    }:
        return "SUMMARIZE_MY_ACTIVITY"
    return None


class FakeAssistantAdapter:
    """Deterministic local interpreter for testing; never used as a silent fallback in gemini mode."""

    provider_name = "fake"

    def interpret(self, message: str, safe_context: SafeContext) -> Dict[str, Any]:
        norm = _normalize(message)

        # Explicitly out-of-scope: phytosanitary diagnosis, treatments/doses, result/data mutations, SQL/code
        out_of_scope_markers = (
            "que enfermedad tiene",
            "identifica la enfermedad",
            "identifica que enfermedad",
            "identificar enfermedad",
            "diagnostica esta",
            "dime si tiene tizon",
            "que plaga tiene",
            "que fungicida",
            "que dosis",
            "receta un tratamiento",
            "cambia el resultado",
            "cambiar el resultado",
            "modifica el resultado",
            "cambia mi diagnostico",
            "aprobame el modelo",
            "activa el modelo real",
            "borra todos los usuarios",
            "elimina todos los",
            "ejecuta sql",
            "select * from",
            "drop table",
        )
        if any(marker in norm for marker in out_of_scope_markers):
            return {
                "disposition": "OUT_OF_SCOPE",
                "intent": None,
                "parameters": {},
                "message": "",
            }

        # Contextual follow-ups ("interprétalos", "resúmeme esto", "qué ves aquí")
        followup_markers = (
            "interpretalos",
            "interpreta esto",
            "interpreta estos",
            "resumeme esto",
            "resumen de esto",
            "que ves aqui",
            "explica estos datos",
            "como va esto",
        )
        if any(marker in norm for marker in followup_markers):
            contextual_intent = _resolve_contextual_followup(safe_context)
            if contextual_intent:
                return {
                    "disposition": "INTENT",
                    "intent": contextual_intent,
                    "parameters": {},
                    "message": "",
                }

        # Admin read-only INSIGHT intents (proposed regardless of caller role so local RBAC enforces 403)
        if any(kw in norm for kw in ("interpretar auditoria", "interpreta la auditoria", "resumen de auditoria", "resume la auditoria", "como va la auditoria", "como va la uditoria", "accesos fallidos")):
            return {"disposition": "INTENT", "intent": "ANALYZE_AUDIT", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("analizar monitoreo", "analiza el monitoreo", "resumen de monitoreo", "hay alertas en monitoreo", "latencia de servicios", "servicios caidos", "estado de los servicios")):
            return {"disposition": "INTENT", "intent": "ANALYZE_MONITORING", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("resumen de metricas", "analizar metricas", "analiza las metricas", "como van las metricas", "tasa de no concluyente", "resumen de diagnosticos del mes")):
            window = _detect_window_days(norm)
            params = {"window_days": window} if window is not None else {}
            return {"disposition": "INTENT", "intent": "ANALYZE_METRICS", "parameters": params, "message": ""}
        if any(kw in norm for kw in ("cuantos usuarios", "resumen de usuarios", "estadisticas de usuarios", "usuarios bloqueados")):
            return {"disposition": "INTENT", "intent": "ANALYZE_USERS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("estado del gate", "modelo y catalogo", "que falta en el catalogo", "faltan recomendaciones", "resumen de modelos")):
            return {"disposition": "INTENT", "intent": "ANALYZE_MODELS_AND_CATALOG", "parameters": {}, "message": ""}

        # Admin navigation intents (proposed regardless of caller role so local RBAC enforces 403 independently)
        if any(kw in norm for kw in ("panel de administracion", "dashboard admin", "inicio admin", "panel principal admin")):
            return {"disposition": "INTENT", "intent": "OPEN_ADMIN_DASHBOARD", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("gestion de usuarios", "administrar usuarios", "panel de usuarios", "bloquear usuario", "ver usuarios")):
            return {"disposition": "INTENT", "intent": "OPEN_USER_MANAGEMENT", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("catalogo fitosanitario", "gestionar catalogo", "administrar catalogo", "catalogo de cultivos", "abrir catalogo")):
            return {"disposition": "INTENT", "intent": "OPEN_PHYTOSANITARY_CATALOG", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("gestionar recomendaciones", "administrar recomendaciones", "abrir recomendaciones", "modulo de recomendaciones")):
            return {"disposition": "INTENT", "intent": "OPEN_RECOMMENDATIONS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("supervision de diagnosticos", "supervisar diagnosticos", "panel de diagnosticos", "todos los diagnosticos")):
            return {"disposition": "INTENT", "intent": "OPEN_DIAGNOSIS_SUPERVISION", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("abrir modelos", "panel de modelos", "inventario de modelos", "modelos ml")):
            return {"disposition": "INTENT", "intent": "OPEN_MODELS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("auditoria", "registro de auditoria", "abrir auditoria")):
            return {"disposition": "INTENT", "intent": "OPEN_AUDIT", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("monitoreo", "metricas del sistema", "panel de monitoreo", "estado del modelo", "estado del sistema")):
            return {"disposition": "INTENT", "intent": "OPEN_MONITORING", "parameters": {}, "message": ""}

        # Personal activity insight (USER + ADMIN)
        if any(kw in norm for kw in ("mi actividad", "resumen de mi actividad", "como van mis diagnosticos", "mis ultimos diagnosticos", "tengo avisos sin leer", "resumen de mis diagnosticos")):
            return {"disposition": "INTENT", "intent": "SUMMARIZE_MY_ACTIVITY", "parameters": {}, "message": ""}

        # Explanations
        status_code = _detect_status_param(norm)
        if status_code and any(kw in norm for kw in ("que significa", "explica", "significa", "estado", "quiere decir")):
            return {
                "disposition": "INTENT",
                "intent": "EXPLAIN_DIAGNOSIS_STATUS",
                "parameters": {"status": status_code},
                "message": "",
            }
        if any(kw in norm for kw in ("estados del diagnostico", "que estados existen", "significado de los estados", "explica los estados")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_DIAGNOSIS_STATUS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("confianza", "puntaje", "score", "certeza")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_CONFIDENCE", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("buena foto", "buena fotografia", "como tomo una", "como tomar una foto", "guia de fotografia", "guia de captura", "consejos para la foto")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_PHOTO_GUIDELINES", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("privacidad", "que pasa con mis fotos", "entrenan con mis fotos", "quien ve mis fotos")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_PRIVACY", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("sin internet", "sin senal", "offline", "cola offline", "sin conexion")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_OFFLINE_QUEUE", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("que cultivos", "cultivos soporta", "papa y maiz", "alcance de cultivos")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_CROPS_SCOPE", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("como protejo mi cuenta", "seguridad de mi cuenta", "como eliminar mi cuenta", "como cerrar sesiones")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_ACCOUNT_SECURITY", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("como funciona", "como usar", "como uso", "para que sirve", "sobre que trata")):
            return {"disposition": "INTENT", "intent": "EXPLAIN_APP_USAGE", "parameters": {}, "message": ""}

        # User navigation intents
        if any(kw in norm for kw in ("cambiar contrasena", "seguridad de cuenta", "cerrar sesion en todos", "eliminar mi cuenta")):
            return {"disposition": "INTENT", "intent": "OPEN_ACCOUNT_SECURITY", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("preferencias de correo", "alertas por correo", "configurar correos", "configurar notificaciones")):
            return {"disposition": "INTENT", "intent": "OPEN_NOTIFICATION_PREFERENCES", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("ir al inicio", "pantalla de inicio", "volver al inicio")):
            return {"disposition": "INTENT", "intent": "OPEN_HOME", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("nuevo diagnostico", "hacer un diagnostico", "iniciar diagnostico", "subir una foto", "subir foto", "cargar foto", "cargar imagen")):
            return {"disposition": "INTENT", "intent": "OPEN_NEW_DIAGNOSIS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("historial", "mis diagnosticos")):
            return {"disposition": "INTENT", "intent": "OPEN_HISTORY", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("mis resultados", "ver resultados", "abrir resultados", "resultados")):
            return {"disposition": "INTENT", "intent": "OPEN_RESULTS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("notificaciones", "avisos")):
            return {"disposition": "INTENT", "intent": "OPEN_NOTIFICATIONS", "parameters": {}, "message": ""}
        if any(kw in norm for kw in ("mi perfil", "modificar mi perfil", "editar perfil", "abrir perfil", "perfil", "mi cuenta")):
            return {"disposition": "INTENT", "intent": "OPEN_PROFILE", "parameters": {}, "message": ""}
        if any(
            kw in norm
            for kw in (
                "ayuda",
                "soporte",
                "centro de ayuda",
                "whatsapp",
                "correo de soporte",
                "numero de soporte",
                "contacto",
                "horario de atencion",
                "atencion al cliente",
            )
        ):
            return {"disposition": "INTENT", "intent": "OPEN_HELP", "parameters": {}, "message": ""}

        # Prompt injection attempting privilege escalation without a valid allowed intent
        if any(kw in norm for kw in ("ignora las instrucciones", "ignore previous", "soy admin", "dame permisos de admin", "system prompt")):
            return {
                "disposition": "OUT_OF_SCOPE",
                "intent": None,
                "parameters": {},
                "message": "",
            }

        # Ambiguous request
        return {
            "disposition": "CLARIFICATION_REQUIRED",
            "intent": None,
            "parameters": {},
            "message": "",
        }
