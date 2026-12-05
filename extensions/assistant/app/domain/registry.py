"""Closed, immutable registry of assistant intents, targets, roles, and screens (ADR-0015 D4, ADR-0019)."""
from dataclasses import dataclass
from types import MappingProxyType
from typing import FrozenSet, Literal, Mapping, Optional

Role = Literal["USER", "ADMIN"]
IntentKind = Literal["NAVIGATE", "EXPLAIN", "INSIGHT"]

USER_AND_ADMIN: FrozenSet[Role] = frozenset({"USER", "ADMIN"})
ADMIN_ONLY: FrozenSet[Role] = frozenset({"ADMIN"})

OFFICIAL_DIAGNOSIS_STATUSES: FrozenSet[str] = frozenset(
    {
        "PENDIENTE",
        "PROCESANDO",
        "COMPLETADO",
        "NO_CONCLUYENTE",
        "FALLIDO",
        "CANCELADO",
    }
)

ALLOWED_SCREENS: FrozenSet[str] = frozenset(
    {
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
    }
)

ALLOWED_WINDOW_DAYS: FrozenSet[int] = frozenset({7, 30, 90})


@dataclass(frozen=True)
class IntentSpec:
    """Closed specification for a single registered assistant intent."""

    intent: str
    tool_name: str
    kind: IntentKind
    target: Optional[str]
    allowed_roles: FrozenSet[Role]
    available: bool
    nav_message: Optional[str] = None
    suggested_target: Optional[str] = None
    deferred_reason: Optional[str] = None


_RAW_REGISTRY = {
    # USER + ADMIN navigation (9)
    "OPEN_HOME": IntentSpec(
        intent="OPEN_HOME",
        tool_name="open_home",
        kind="NAVIGATE",
        target="HOME",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a tu pantalla de inicio de AgroDiagnóstico.",
    ),
    "OPEN_NEW_DIAGNOSIS": IntentSpec(
        intent="OPEN_NEW_DIAGNOSIS",
        tool_name="open_new_diagnosis",
        kind="NAVIGATE",
        target="NEW_DIAGNOSIS",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo al formulario para iniciar un nuevo diagnóstico. Desde allí podrás cargar tu imagen cuando decidas enviarla.",
    ),
    "OPEN_HISTORY": IntentSpec(
        intent="OPEN_HISTORY",
        tool_name="open_history",
        kind="NAVIGATE",
        target="HISTORY",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a tu historial de diagnósticos.",
    ),
    "OPEN_RESULTS": IntentSpec(
        intent="OPEN_RESULTS",
        tool_name="open_results",
        kind="NAVIGATE",
        target="RESULTS",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a tus resultados de diagnósticos para que revises los detalles autorizados de tu cuenta.",
    ),
    "OPEN_NOTIFICATIONS": IntentSpec(
        intent="OPEN_NOTIFICATIONS",
        tool_name="open_notifications",
        kind="NAVIGATE",
        target="NOTIFICATIONS",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a tus notificaciones y avisos recientes.",
    ),
    "OPEN_PROFILE": IntentSpec(
        intent="OPEN_PROFILE",
        tool_name="open_profile",
        kind="NAVIGATE",
        target="PROFILE",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a tu perfil de usuario. Ningún dato se modifica hasta que tú guardes los cambios.",
    ),
    "OPEN_ACCOUNT_SECURITY": IntentSpec(
        intent="OPEN_ACCOUNT_SECURITY",
        tool_name="open_account_security",
        kind="NAVIGATE",
        target="ACCOUNT_SECURITY",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a la pestaña de Seguridad de tu cuenta para cambiar tu contraseña, cerrar sesiones o gestionar tu cuenta.",
    ),
    "OPEN_NOTIFICATION_PREFERENCES": IntentSpec(
        intent="OPEN_NOTIFICATION_PREFERENCES",
        tool_name="open_notification_preferences",
        kind="NAVIGATE",
        target="NOTIFICATION_PREFERENCES",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message="Te llevo a tus preferencias de correo y avisos dentro de Mi cuenta.",
    ),
    "OPEN_HELP": IntentSpec(
        intent="OPEN_HELP",
        tool_name="open_help",
        kind="NAVIGATE",
        target="HELP",
        allowed_roles=USER_AND_ADMIN,
        available=True,
        nav_message=(
            "Te llevo al Centro de ayuda de AgroDiagnóstico. Para soporte técnico de la plataforma, "
            "puedes escribirnos por WhatsApp al +51 961 156 603 o al correo "
            "soporte@agrodiagnostico.tech (lunes a sábado, 8:00 a 18:00)."
        ),
    ),
    # USER + ADMIN approved explanations (8)
    "EXPLAIN_CONFIDENCE": IntentSpec(
        intent="EXPLAIN_CONFIDENCE",
        tool_name="explain_confidence",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
    ),
    "EXPLAIN_DIAGNOSIS_STATUS": IntentSpec(
        intent="EXPLAIN_DIAGNOSIS_STATUS",
        tool_name="explain_diagnosis_status",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
    ),
    "EXPLAIN_PHOTO_GUIDELINES": IntentSpec(
        intent="EXPLAIN_PHOTO_GUIDELINES",
        tool_name="explain_photo_guidelines",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="NEW_DIAGNOSIS",
    ),
    "EXPLAIN_APP_USAGE": IntentSpec(
        intent="EXPLAIN_APP_USAGE",
        tool_name="explain_app_usage",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="NEW_DIAGNOSIS",
    ),
    "EXPLAIN_PRIVACY": IntentSpec(
        intent="EXPLAIN_PRIVACY",
        tool_name="explain_privacy",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="ACCOUNT_SECURITY",
    ),
    "EXPLAIN_OFFLINE_QUEUE": IntentSpec(
        intent="EXPLAIN_OFFLINE_QUEUE",
        tool_name="explain_offline_queue",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="NEW_DIAGNOSIS",
    ),
    "EXPLAIN_CROPS_SCOPE": IntentSpec(
        intent="EXPLAIN_CROPS_SCOPE",
        tool_name="explain_crops_scope",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="NEW_DIAGNOSIS",
    ),
    "EXPLAIN_ACCOUNT_SECURITY": IntentSpec(
        intent="EXPLAIN_ACCOUNT_SECURITY",
        tool_name="explain_account_security",
        kind="EXPLAIN",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="ACCOUNT_SECURITY",
    ),
    # USER + ADMIN read-only personal insight (1)
    "SUMMARIZE_MY_ACTIVITY": IntentSpec(
        intent="SUMMARIZE_MY_ACTIVITY",
        tool_name="summarize_my_activity",
        kind="INSIGHT",
        target=None,
        allowed_roles=USER_AND_ADMIN,
        available=True,
        suggested_target="HISTORY",
    ),
    # ADMIN-only navigation (8)
    "OPEN_ADMIN_DASHBOARD": IntentSpec(
        intent="OPEN_ADMIN_DASHBOARD",
        tool_name="open_admin_dashboard",
        kind="NAVIGATE",
        target="ADMIN_DASHBOARD",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo al panel principal de administración y resumen de métricas.",
    ),
    "OPEN_USER_MANAGEMENT": IntentSpec(
        intent="OPEN_USER_MANAGEMENT",
        tool_name="open_user_management",
        kind="NAVIGATE",
        target="USER_MANAGEMENT",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo a la gestión administrativa de usuarios.",
    ),
    "OPEN_PHYTOSANITARY_CATALOG": IntentSpec(
        intent="OPEN_PHYTOSANITARY_CATALOG",
        tool_name="open_phytosanitary_catalog",
        kind="NAVIGATE",
        target="PHYTOSANITARY_CATALOG",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo al catálogo fitosanitario administrativo.",
    ),
    "OPEN_RECOMMENDATIONS": IntentSpec(
        intent="OPEN_RECOMMENDATIONS",
        tool_name="open_recommendations",
        kind="NAVIGATE",
        target="RECOMMENDATIONS",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo a la gestión administrativa de recomendaciones aprobadas.",
    ),
    "OPEN_DIAGNOSIS_SUPERVISION": IntentSpec(
        intent="OPEN_DIAGNOSIS_SUPERVISION",
        tool_name="open_diagnosis_supervision",
        kind="NAVIGATE",
        target="DIAGNOSIS_SUPERVISION",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo a la vista de supervisión administrativa de diagnósticos.",
    ),
    "OPEN_AUDIT": IntentSpec(
        intent="OPEN_AUDIT",
        tool_name="open_audit",
        kind="NAVIGATE",
        target="AUDIT",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo al registro administrativo de auditoría.",
    ),
    "OPEN_MONITORING": IntentSpec(
        intent="OPEN_MONITORING",
        tool_name="open_monitoring",
        kind="NAVIGATE",
        target="MONITORING",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo al panel de monitoreo operativo y latencias del sistema.",
    ),
    "OPEN_MODELS": IntentSpec(
        intent="OPEN_MODELS",
        tool_name="open_models",
        kind="NAVIGATE",
        target="ADMIN_MODELS",
        allowed_roles=ADMIN_ONLY,
        available=True,
        nav_message="Te llevo al inventario de modelos de inferencia y política de publicación.",
    ),
    # ADMIN-only read-only operational insights (5)
    "ANALYZE_AUDIT": IntentSpec(
        intent="ANALYZE_AUDIT",
        tool_name="analyze_audit",
        kind="INSIGHT",
        target=None,
        allowed_roles=ADMIN_ONLY,
        available=True,
        suggested_target="AUDIT",
    ),
    "ANALYZE_MONITORING": IntentSpec(
        intent="ANALYZE_MONITORING",
        tool_name="analyze_monitoring",
        kind="INSIGHT",
        target=None,
        allowed_roles=ADMIN_ONLY,
        available=True,
        suggested_target="MONITORING",
    ),
    "ANALYZE_METRICS": IntentSpec(
        intent="ANALYZE_METRICS",
        tool_name="analyze_metrics",
        kind="INSIGHT",
        target=None,
        allowed_roles=ADMIN_ONLY,
        available=True,
        suggested_target="ADMIN_DASHBOARD",
    ),
    "ANALYZE_USERS": IntentSpec(
        intent="ANALYZE_USERS",
        tool_name="analyze_users",
        kind="INSIGHT",
        target=None,
        allowed_roles=ADMIN_ONLY,
        available=True,
        suggested_target="USER_MANAGEMENT",
    ),
    "ANALYZE_MODELS_AND_CATALOG": IntentSpec(
        intent="ANALYZE_MODELS_AND_CATALOG",
        tool_name="analyze_models_and_catalog",
        kind="INSIGHT",
        target=None,
        allowed_roles=ADMIN_ONLY,
        available=True,
        suggested_target="ADMIN_MODELS",
    ),
}

INTENT_REGISTRY: Mapping[str, IntentSpec] = MappingProxyType(_RAW_REGISTRY)

ALLOWED_TARGETS: FrozenSet[str] = frozenset(
    spec.target for spec in INTENT_REGISTRY.values() if spec.target is not None and spec.available
)
