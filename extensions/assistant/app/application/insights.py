"""Read-only insight fetchers, zero-PII verified fact builders, and grounded reply synthesis (ADR-0019).

All operational/personal data is fetched strictly via authorized GET calls with the caller's Bearer JWT.
Zero user PII (emails, phones, UUIDs, photos) ever enters verified_facts or leaves to the LLM.
"""
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.domain.policy import clean_plain_reply, is_safe_natural_reply
from app.infrastructure.internal_read_client import InternalReadClient, InternalReadError

GroundedComposer = Callable[[str, Dict[str, Any]], Optional[str]]

_AUDIT_ACTION_LABELS: Dict[str, str] = {
    "LOGIN_SUCCESS": "inicios de sesión exitosos",
    "LOGIN_FAILED": "intentos de acceso fallidos",
    "REGISTER": "registros de cuenta",
    "USER_REGISTERED": "registros de cuenta",
    "INITIAL_ADMIN_PROVISIONED": "aprovisionamientos iniciales de admin",
    "LOGOUT": "cierres de sesión",
    "LOGOUT_ALL": "cierres globales de sesión",
    "PASSWORD_CHANGED": "cambios de contraseña",
    "PASSWORD_RECOVERY_REQUESTED": "solicitudes de recuperación",
    "PASSWORD_RECOVERY_CONFIRMED": "recuperaciones confirmadas",
    "USER_BLOCKED": "bloqueos de usuario",
    "USER_ACTIVATED": "reactivaciones de usuario",
    "USER_DELETED": "eliminaciones de cuenta",
    "ADMIN_LIST_DIAGNOSES": "consultas de listado de diagnósticos",
    "ADMIN_VIEW_DIAGNOSIS_IMAGE": "accesos administrativos a imágenes",
    "DIAGNOSIS_FINALIZED": "diagnósticos finalizados",
    "USER_DATA_PURGED": "purgas de datos tras borrado de cuenta",
    "ADMIN_CREATE_CROP": "altas de cultivos",
    "ADMIN_PATCH_CROP": "actualizaciones de cultivos",
    "ADMIN_CREATE_PROBLEM": "altas de condiciones",
    "ADMIN_PATCH_PROBLEM": "actualizaciones de condiciones",
    "ADMIN_CREATE_RECOMMENDATION": "nuevas recomendaciones",
    "ADMIN_PATCH_RECOMMENDATION": "actualizaciones de recomendaciones",
    "CROP_CREATED": "altas de cultivos",
    "CROP_UPDATED": "actualizaciones de cultivos",
    "PROBLEM_CREATED": "altas de condiciones",
    "PROBLEM_UPDATED": "actualizaciones de condiciones",
    "RECOMMENDATION_CREATED": "nuevas recomendaciones",
    "RECOMMENDATION_UPDATED": "actualizaciones de recomendaciones",
}

_SECURITY_ALERT_ACTIONS = (
    "LOGIN_FAILED",
    "USER_BLOCKED",
    "USER_DELETED",
    "LOGOUT_ALL",
    "ADMIN_VIEW_DIAGNOSIS_IMAGE",
)

_STATUS_SINGULAR_PLURAL: Dict[str, Tuple[str, str]] = {
    "PENDIENTE": ("pendiente", "pendientes"),
    "PROCESANDO": ("en proceso", "en proceso"),
    "COMPLETADO": ("completado", "completados"),
    "NO_CONCLUYENTE": ("no concluyente", "no concluyentes"),
    "FALLIDO": ("fallido", "fallidos"),
    "CANCELADO": ("cancelado", "cancelados"),
}

_SERVICE_LABELS: Dict[str, str] = {
    "identity": "Identidad",
    "diagnosis": "Diagnóstico",
    "ai_inference": "Inferencia IA",
    "notification": "Notificaciones",
    "assistant": "AgroBot",
}

_REASON_LABELS: Dict[str, str] = {
    "LOW_CONFIDENCE": "confianza insuficiente (LOW_CONFIDENCE)",
    "UNSUPPORTED_CROP": "cultivo fuera de alcance (UNSUPPORTED_CROP)",
    "BAD_IMAGE": "calidad de imagen deficiente (BAD_IMAGE)",
    "NO_ACTIVE_MODEL": "modelo real inactivo por gate (NO_ACTIVE_MODEL)",
    "POLICY_BLOCKED": "bloqueado por política de publicación (POLICY_BLOCKED)",
}


def _plural(count: int, singular: str, plural: str) -> str:
    return f"{count} {singular if count == 1 else plural}"


def _short_date(iso_ts: Any) -> str:
    if not isinstance(iso_ts, str) or len(iso_ts) < 10:
        return "reciente"
    return iso_ts[:10]


def _format_counter_top(counter: Counter, limit: int = 4) -> str:
    parts = []
    for action, count in counter.most_common(limit):
        label = _AUDIT_ACTION_LABELS.get(action, action)
        parts.append(f"{count} {label}")
    return ", ".join(parts)


def _summarize_my_activity(
    client: InternalReadClient,
    offline_pending_count: Optional[int] = None,
) -> Tuple[str, Optional[str], Dict[str, Any]]:
    diag_data: Optional[Dict[str, Any]] = None
    notif_data: Optional[Dict[str, Any]] = None
    diag_err = False
    notif_err = False

    try:
        diag_data = client.get_json("diagnosis", "/api/v1/diagnoses", params={"limit": 5})
    except InternalReadError:
        diag_err = True

    try:
        notif_data = client.get_json("notification", "/api/v1/notifications/unread-count")
    except InternalReadError:
        notif_err = True

    if diag_err and notif_err:
        return (
            "No pude consultar tu historial ni tus avisos en este momento. "
            "Puedes abrir tu historial manualmente mientras se restablece el servicio.",
            "HISTORY",
            {},
        )

    lines: List[str] = ["Resumen de tu actividad reciente:"]
    suggested = "HISTORY"
    facts: Dict[str, Any] = {}

    if offline_pending_count is not None:
        facts["offline_pending_count"] = offline_pending_count
        if offline_pending_count == 0:
            lines.append("• Cola en este dispositivo: 0 envíos pendientes.")
        else:
            lines.append(
                f"• Cola en este dispositivo: {_plural(offline_pending_count, 'envío pendiente', 'envíos pendientes')} por sincronizar."
            )

    if diag_data is not None:
        items = diag_data.get("items")
        if not isinstance(items, list) or len(items) == 0:
            facts["recent_diagnoses_count"] = 0
            lines.append("• Diagnósticos: aún no registras diagnósticos en tu cuenta.")
            suggested = "NEW_DIAGNOSIS"
        else:
            status_counts = Counter(
                str(item.get("status", "")).upper()
                for item in items
                if isinstance(item, dict) and item.get("status")
            )
            breakdown = ", ".join(
                _plural(cnt, *_STATUS_SINGULAR_PLURAL.get(st, (st, st)))
                for st, cnt in status_counts.most_common()
            )
            latest = items[0] if isinstance(items[0], dict) else {}
            latest_status = str(latest.get("status", "DESCONOCIDO"))
            latest_date = _short_date(latest.get("created_at"))
            facts["recent_diagnoses_count"] = len(items)
            facts["by_status"] = dict(status_counts)
            facts["latest_status"] = latest_status
            facts["latest_date"] = latest_date
            lines.append(
                f"• Últimos {_plural(len(items), 'diagnóstico', 'diagnósticos')}: {breakdown}."
            )
            lines.append(f"• Más reciente ({latest_date}): estado {latest_status}.")
    else:
        facts["diagnoses_available"] = False
        lines.append("• Diagnósticos: temporalmente no disponibles para consulta.")

    if notif_data is not None:
        unread = notif_data.get("unread_count", 0)
        unread_int = unread if isinstance(unread, int) else 0
        facts["unread_notifications"] = unread_int
        if unread_int > 0:
            lines.append(
                f"• Avisos sin leer: tienes {_plural(unread_int, 'notificación pendiente', 'notificaciones pendientes')}."
            )
            if suggested == "HISTORY":
                suggested = "NOTIFICATIONS"
        else:
            lines.append("• Avisos sin leer: estás al día (0 pendientes).")
    else:
        facts["notifications_available"] = False
        lines.append("• Avisos: no pude consultar el contador en este momento.")

    return "\n".join(lines), suggested, facts


def _analyze_audit(client: InternalReadClient) -> Tuple[str, Optional[str], Dict[str, Any]]:
    id_data: Optional[Dict[str, Any]] = None
    dx_data: Optional[Dict[str, Any]] = None
    id_err = False
    dx_err = False

    try:
        id_data = client.get_json("identity", "/api/v1/admin/audit/identity", params={"limit": 25})
    except InternalReadError:
        id_err = True

    try:
        dx_data = client.get_json("diagnosis", "/api/v1/admin/audit/diagnosis", params={"limit": 25})
    except InternalReadError:
        dx_err = True

    if id_err and dx_err:
        return (
            "No pude consultar las bitácoras de auditoría en este momento. "
            "Puedes abrir la vista de auditoría manualmente.",
            "AUDIT",
            {},
        )

    lines: List[str] = ["Interpretación de auditoría reciente (agregados sin datos personales):"]
    combined_counts: Counter = Counter()
    facts: Dict[str, Any] = {}

    if id_data is not None:
        id_items = [i for i in (id_data.get("items") or []) if isinstance(i, dict)]
        facts["identity_events_sample"] = len(id_items)
        if id_items:
            id_counts = Counter(str(i.get("action", "UNKNOWN")) for i in id_items)
            combined_counts.update(id_counts)
            facts["identity_by_action"] = {
                _AUDIT_ACTION_LABELS.get(k, k): v for k, v in id_counts.most_common(6)
            }
            lines.append(
                f"• Identidad ({_plural(len(id_items), 'evento reciente', 'eventos recientes')}): "
                f"{_format_counter_top(id_counts)}."
            )
        else:
            lines.append("• Identidad: sin eventos registrados en la ventana reciente.")
    else:
        facts["identity_audit_available"] = False
        lines.append("• Identidad: bitácora temporalmente no disponible.")

    if dx_data is not None:
        dx_items = [i for i in (dx_data.get("items") or []) if isinstance(i, dict)]
        facts["diagnosis_events_sample"] = len(dx_items)
        if dx_items:
            dx_counts = Counter(str(i.get("action", "UNKNOWN")) for i in dx_items)
            combined_counts.update(dx_counts)
            facts["diagnosis_by_action"] = {
                _AUDIT_ACTION_LABELS.get(k, k): v for k, v in dx_counts.most_common(6)
            }
            lines.append(
                f"• Diagnóstico y catálogo ({_plural(len(dx_items), 'evento reciente', 'eventos recientes')}): "
                f"{_format_counter_top(dx_counts)}."
            )
        else:
            lines.append("• Diagnóstico y catálogo: sin eventos administrativos recientes.")
    else:
        facts["diagnosis_audit_available"] = False
        lines.append("• Diagnóstico y catálogo: bitácora temporalmente no disponible.")

    alert_map = {
        _AUDIT_ACTION_LABELS.get(act, act): combined_counts[act]
        for act in _SECURITY_ALERT_ACTIONS
        if combined_counts.get(act, 0) > 0
    }
    facts["security_signals"] = alert_map
    if alert_map:
        alerts = [f"{cnt} {label}" for label, cnt in alert_map.items()]
        lines.append(f"• Señales a revisar: {', '.join(alerts)}.")
    else:
        lines.append(
            "• Señales a revisar: sin intentos fallidos, bloqueos, eliminaciones ni accesos a imágenes en la muestra reciente."
        )

    return "\n".join(lines), "AUDIT", facts


def _analyze_monitoring(client: InternalReadClient) -> Tuple[str, Optional[str], Dict[str, Any]]:
    try:
        data = client.get_json("diagnosis", "/api/v1/admin/system/status")
    except InternalReadError:
        return (
            "No pude consultar el estado operativo del sistema en este momento. "
            "Puedes abrir el panel de monitoreo manualmente.",
            "MONITORING",
            {},
        )

    overall = str(data.get("overall_status", "UNKNOWN"))
    services = [s for s in (data.get("services") or []) if isinstance(s, dict)]
    outbox_pending = int(data.get("outbox_pending_count") or 0)
    quarantine = int(data.get("quarantine_count") or 0)

    lines: List[str] = [f"Estado operativo del sistema: {overall}."]
    unhealthy = [s for s in services if s.get("status") != "OK"]
    if unhealthy:
        details = ", ".join(
            f"{_SERVICE_LABELS.get(str(s.get('name')), str(s.get('name')))} ({s.get('status')})"
            for s in unhealthy
        )
        lines.append(f"• Atención requerida: {details}.")
    elif services:
        lines.append(f"• Servicios verificados: {len(services)}/{len(services)} en estado OK.")

    latencies = [
        (str(s.get("name")), int(s["latency_ms"]))
        for s in services
        if isinstance(s.get("latency_ms"), int)
    ]
    avg_ms = None
    slowest_label = None
    slowest_ms = None
    if latencies:
        slowest_name, slowest_ms = max(latencies, key=lambda item: item[1])
        slowest_label = _SERVICE_LABELS.get(slowest_name, slowest_name)
        avg_ms = round(sum(ms for _, ms in latencies) / len(latencies))
        lines.append(
            f"• Latencia interna: promedio {avg_ms} ms; mayor respuesta en "
            f"{slowest_label} ({slowest_ms} ms)."
        )

    lines.append(
        f"• Colas y resguardo: {_plural(outbox_pending, 'evento pendiente', 'eventos pendientes')} en outbox; "
        f"{_plural(quarantine, 'archivo', 'archivos')} en cuarentena."
    )

    facts: Dict[str, Any] = {
        "overall_status": overall,
        "services": [
            {
                "name": _SERVICE_LABELS.get(str(s.get("name")), str(s.get("name"))),
                "status": s.get("status"),
                "latency_ms": s.get("latency_ms"),
            }
            for s in services
        ],
        "average_latency_ms": avg_ms,
        "slowest_service": slowest_label,
        "slowest_latency_ms": slowest_ms,
        "outbox_pending_count": outbox_pending,
        "quarantine_count": quarantine,
    }
    return "\n".join(lines), "MONITORING", facts


def _analyze_metrics(
    client: InternalReadClient,
    window_days: int = 30,
) -> Tuple[str, Optional[str], Dict[str, Any]]:
    now = datetime.now(timezone.utc)
    from_dt = now - timedelta(days=window_days)
    params = {
        "from": from_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "to": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    try:
        data = client.get_json("diagnosis", "/api/v1/admin/metrics/summary", params=params)
    except InternalReadError:
        return (
            "No pude consultar el resumen de métricas en este momento. "
            "Puedes abrir el panel principal de administración para revisarlas.",
            "ADMIN_DASHBOARD",
            {},
        )

    total = int(data.get("total") or 0)
    by_status = data.get("by_status") if isinstance(data.get("by_status"), dict) else {}
    by_reason = (
        data.get("by_inconclusive_reason")
        if isinstance(data.get("by_inconclusive_reason"), dict)
        else {}
    )
    avg_conf = data.get("average_confidence")

    lines: List[str] = [f"Resumen de métricas de diagnósticos (últimos {window_days} días):"]
    facts: Dict[str, Any] = {"window_days": window_days, "total_diagnoses": total}

    if total == 0:
        lines.append("• Volumen: 0 diagnósticos registrados en este periodo.")
        return "\n".join(lines), "ADMIN_DASHBOARD", facts

    completed = int(by_status.get("COMPLETADO") or 0)
    inconclusive = int(by_status.get("NO_CONCLUYENTE") or 0)
    failed = int(by_status.get("FALLIDO") or 0)
    in_flight = int(by_status.get("PENDIENTE") or 0) + int(by_status.get("PROCESANDO") or 0)

    pct_comp = round((completed / total) * 100)
    pct_inc = round((inconclusive / total) * 100)
    pct_fail = round((failed / total) * 100)

    facts.update(
        {
            "completed": completed,
            "completed_pct": pct_comp,
            "inconclusive": inconclusive,
            "inconclusive_pct": pct_inc,
            "failed": failed,
            "failed_pct": pct_fail,
            "in_flight": in_flight,
        }
    )

    lines.append(
        f"• Volumen total: {_plural(total, 'diagnóstico', 'diagnósticos')} "
        f"({completed} completados [{pct_comp}%], {inconclusive} no concluyentes [{pct_inc}%], "
        f"{failed} fallidos [{pct_fail}%])."
    )
    if in_flight > 0:
        lines.append(
            f"• En curso actualmente: {_plural(in_flight, 'solicitud', 'solicitudes')} pendiente o procesando."
        )
    if isinstance(avg_conf, (int, float)):
        facts["average_confidence_pct"] = round(avg_conf * 100, 1)
        lines.append(f"• Confianza promedio estimada (completados): {avg_conf * 100:.1f}%.")

    nonzero_reasons = [(str(k), int(v)) for k, v in by_reason.items() if isinstance(v, int) and v > 0]
    if nonzero_reasons:
        top_reason, top_count = max(nonzero_reasons, key=lambda item: item[1])
        facts["top_inconclusive_reason"] = _REASON_LABELS.get(top_reason, top_reason)
        facts["top_inconclusive_count"] = top_count
        lines.append(
            f"• Motivo principal de NO_CONCLUYENTE: {_REASON_LABELS.get(top_reason, top_reason)} ({top_count})."
        )

    return "\n".join(lines), "ADMIN_DASHBOARD", facts


def _analyze_users(client: InternalReadClient) -> Tuple[str, Optional[str], Dict[str, Any]]:
    try:
        data = client.get_json("identity", "/api/v1/admin/users/stats")
    except InternalReadError:
        return (
            "No pude consultar las estadísticas de usuarios en este momento. "
            "Puedes abrir Gestión de usuarios manualmente.",
            "USER_MANAGEMENT",
            {},
        )

    total = int(data.get("total") or 0)
    active = int(data.get("active") or 0)
    blocked = int(data.get("blocked") or 0)
    users = int(data.get("users") or 0)
    admins = int(data.get("admins") or 0)

    lines = [
        "Resumen de cuentas en la plataforma (agregados sin datos personales):",
        f"• Total de cuentas registradas: {total}.",
        f"• Estado: {_plural(active, 'activa', 'activas')} y {_plural(blocked, 'bloqueada', 'bloqueadas')}.",
        f"• Distribución por rol: {_plural(users, 'agricultor', 'agricultores')} y {_plural(admins, 'administrador', 'administradores')}.",
    ]
    if blocked > 0:
        lines.append(
            f"• Nota: hay {_plural(blocked, 'cuenta bloqueada', 'cuentas bloqueadas')} que puedes revisar en Gestión de usuarios."
        )
    facts = {
        "total_accounts": total,
        "active_accounts": active,
        "blocked_accounts": blocked,
        "farmer_accounts": users,
        "admin_accounts": admins,
    }
    return "\n".join(lines), "USER_MANAGEMENT", facts


def _analyze_models_and_catalog(
    client: InternalReadClient,
) -> Tuple[str, Optional[str], Dict[str, Any]]:
    models_data: Optional[Dict[str, Any]] = None
    problems_data: Optional[Dict[str, Any]] = None
    recs_data: Optional[Dict[str, Any]] = None

    try:
        models_data = client.get_json("diagnosis", "/api/v1/admin/models")
    except InternalReadError:
        pass
    try:
        problems_data = client.get_json("diagnosis", "/api/v1/admin/problems")
    except InternalReadError:
        pass
    try:
        recs_data = client.get_json("diagnosis", "/api/v1/admin/recommendations")
    except InternalReadError:
        pass

    if models_data is None and problems_data is None and recs_data is None:
        return (
            "No pude consultar el inventario de modelos ni el catálogo en este momento. "
            "Puedes abrir Modelos ML o Catálogo manualmente.",
            "ADMIN_MODELS",
            {},
        )

    lines: List[str] = ["Estado de modelos ML y cobertura del catálogo:"]
    suggested = "ADMIN_MODELS"
    facts: Dict[str, Any] = {}

    if models_data is not None:
        runtime_status = str(models_data.get("runtime_status", "UNKNOWN"))
        authorized = bool(models_data.get("real_inference_authorized"))
        active_model = models_data.get("active_model")
        policy_ver = models_data.get("active_policy_version")
        facts["runtime_status"] = runtime_status
        facts["real_inference_authorized"] = authorized
        if authorized and isinstance(active_model, dict):
            facts["active_model"] = f"{active_model.get('model_id')} v{active_model.get('model_version')}"
            facts["active_policy_version"] = policy_ver
            lines.append(
                f"• Inferencia real: AUTORIZADA ({active_model.get('model_id')} "
                f"v{active_model.get('model_version')}, política {policy_ver or 'activa'})."
            )
        else:
            lines.append(
                f"• Inferencia real: {runtime_status} (gate bloqueado; la publicación automática "
                f"permanece contenida hasta autorización explícita)."
            )
    else:
        facts["models_available"] = False
        lines.append("• Modelos ML: temporalmente no disponible.")

    if problems_data is not None:
        problems = [p for p in (problems_data.get("items") or []) if isinstance(p, dict)]
        active_problems = [p for p in problems if p.get("active")]
        supported = [p for p in active_problems if p.get("model_supported")]
        facts["total_problems"] = len(problems)
        facts["active_problems"] = len(active_problems)
        facts["model_supported_problems"] = len(supported)
        lines.append(
            f"• Catálogo de condiciones: {_plural(len(active_problems), 'activa', 'activas')} de {len(problems)} "
            f"registradas ({len(supported)} soportadas por modelo)."
        )

        if recs_data is not None:
            recs = [r for r in (recs_data.get("items") or []) if isinstance(r, dict)]
            active_rec_codes = {str(r.get("problem_code")) for r in recs if r.get("active")}
            missing = [
                str(p.get("name") or p.get("code"))
                for p in active_problems
                if str(p.get("code")) not in active_rec_codes
            ]
            facts["missing_recommendations_count"] = len(missing)
            facts["missing_recommendations_names"] = missing[:6]
            if missing:
                preview = ", ".join(missing[:4])
                suffix = f" y {len(missing) - 4} más" if len(missing) > 4 else ""
                lines.append(
                    f"• Cobertura de recomendaciones: faltan recomendaciones activas para "
                    f"{_plural(len(missing), 'condición', 'condiciones')} ({preview}{suffix})."
                )
                suggested = "RECOMMENDATIONS"
            else:
                lines.append(
                    "• Cobertura de recomendaciones: todas las condiciones activas cuentan con "
                    "al menos una recomendación vigente."
                )
    elif recs_data is not None:
        recs = [r for r in (recs_data.get("items") or []) if isinstance(r, dict)]
        active_recs = sum(1 for r in recs if r.get("active"))
        facts["active_recommendations"] = active_recs
        lines.append(f"• Recomendaciones: {_plural(active_recs, 'activa', 'activas')} de {len(recs)} registradas.")

    return "\n".join(lines), suggested, facts


def resolve_insight(
    *,
    intent: str,
    parameters: Dict[str, Any],
    client: Optional[InternalReadClient],
    default_suggested_target: Optional[str] = None,
    offline_pending_count: Optional[int] = None,
    composer: Optional[GroundedComposer] = None,
) -> Tuple[str, Optional[str]]:
    """Execute a read-only insight query for an already RBAC-authorized intent."""
    if client is None:
        return (
            "No pude consultar los datos en vivo en este momento. "
            "Puedes abrir la sección correspondiente manualmente.",
            default_suggested_target,
        )

    if intent == "SUMMARIZE_MY_ACTIVITY":
        fallback, suggested, facts = _summarize_my_activity(
            client, offline_pending_count=offline_pending_count
        )
    elif intent == "ANALYZE_AUDIT":
        fallback, suggested, facts = _analyze_audit(client)
    elif intent == "ANALYZE_MONITORING":
        fallback, suggested, facts = _analyze_monitoring(client)
    elif intent == "ANALYZE_METRICS":
        window_days = int(parameters.get("window_days") or 30)
        fallback, suggested, facts = _analyze_metrics(client, window_days=window_days)
    elif intent == "ANALYZE_USERS":
        fallback, suggested, facts = _analyze_users(client)
    elif intent == "ANALYZE_MODELS_AND_CATALOG":
        fallback, suggested, facts = _analyze_models_and_catalog(client)
    else:
        return (
            "No hay un resumen en vivo disponible para esa consulta. "
            "Puedes abrir la sección manualmente.",
            default_suggested_target,
        )

    if composer is not None and facts:
        try:
            composed = composer(intent, facts)
        except Exception:
            composed = None
        if is_safe_natural_reply(composed, min_len=20, max_len=1500):
            return clean_plain_reply(composed or fallback), suggested

    return fallback, suggested
