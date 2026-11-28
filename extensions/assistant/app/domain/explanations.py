"""Approved local Spanish explanations and safe system messages (INV-08, INV-10, ADR-0015 D4, ADR-0019).

Sensitive explanations always come from curated, verifiable platform texts rather than
unconstrained provider prose, avoiding invented percentages, clinical certainty, or treatments.
"""
from typing import Dict, Optional

STATUS_EXPLANATIONS: Dict[str, str] = {
    "PENDIENTE": (
        "PENDIENTE significa que tu solicitud y fotografía fueron recibidas y guardadas "
        "correctamente, y esperan turno para iniciar el análisis técnico. Mientras esté en "
        "PENDIENTE aún puedes cancelar la solicitud."
    ),
    "PROCESANDO": (
        "PROCESANDO indica que el trabajador técnico ya tomó la solicitud y el análisis está "
        "en curso. En este estado la solicitud ya no puede cancelarse."
    ),
    "COMPLETADO": (
        "COMPLETADO indica que el análisis técnico terminó y cumplió los criterios de publicación "
        "vigentes, mostrando una orientación de apoyo vinculada al catálogo revisado. No constituye "
        "certeza absoluta ni reemplaza a un profesional agronómico."
    ),
    "NO_CONCLUYENTE": (
        "NO_CONCLUYENTE es un estado técnico (no una enfermedad) que indica que la plataforma no "
        "pudo emitir un resultado publicable con suficiente respaldo técnico, por ejemplo por baja "
        "confianza (LOW_CONFIDENCE), cultivo no soportado (UNSUPPORTED_CROP), imagen deficiente "
        "(BAD_IMAGE) o modelo/catálogo no habilitado para publicación. Puedes tomar una nueva "
        "fotografía siguiendo la guía o consultar a un especialista."
    ),
    "FALLIDO": (
        "FALLIDO indica que ocurrió un error técnico durante el procesamiento que impidió concluir "
        "el análisis (por ejemplo tiempo agotado o error de inferencia). Puedes intentar cargar una "
        "nueva solicitud más adelante."
    ),
    "CANCELADO": (
        "CANCELADO significa que detuviste la solicitud antes de que comenzara su procesamiento. "
        "Las solicitudes canceladas no se procesan ni generan avisos de finalización."
    ),
}

EXPLANATION_TEMPLATES: Dict[str, str] = {
    "EXPLAIN_CONFIDENCE": (
        "La confianza representa el grado de respaldo técnico del análisis automático frente a los "
        "umbrales de publicación configurados en AgroDiagnóstico. No garantiza certeza clínica ni "
        "sustituye la evaluación de un ingeniero agrónomo; cuando el respaldo es insuficiente o la "
        "política vigente no autoriza publicación, el diagnóstico se marca como NO_CONCLUYENTE."
    ),
    "EXPLAIN_DIAGNOSIS_STATUS": (
        "Los estados oficiales de un diagnóstico en AgroDiagnóstico son:\n"
        "• PENDIENTE: solicitud recibida y en espera (aún puedes cancelarla).\n"
        "• PROCESANDO: análisis técnico en curso.\n"
        "• COMPLETADO: orientación publicada del catálogo revisado.\n"
        "• NO_CONCLUYENTE: sin respaldo técnico suficiente para publicar (no es una enfermedad).\n"
        "• FALLIDO: error técnico durante el procesamiento.\n"
        "• CANCELADO: solicitud detenida por ti antes del procesamiento."
    ),
    "EXPLAIN_PHOTO_GUIDELINES": (
        "Para tomar una buena fotografía agrícola:\n"
        "• Usa luz natural pareja evitando sombras fuertes o contraluz.\n"
        "• Enfoca con nitidez la hoja de papa mostrando claramente la zona de interés.\n"
        "• Evita movimiento o fondos saturados.\n"
        "• Sube un archivo JPEG, PNG o WebP de hasta 10 MiB.\n"
        "Esta guía ayuda a mejorar la captura y no constituye un diagnóstico."
    ),
    "EXPLAIN_APP_USAGE": (
        "AgroDiagnóstico es una plataforma de apoyo fitosanitario pensada para agricultores, "
        "enfocada actualmente en el cultivo de papa (con expansión futura prevista para maíz). Desde aquí puedes:\n"
        "• Subir una fotografía de hoja en Nuevo diagnóstico.\n"
        "• Seguir el estado y revisar resultados en Historial.\n"
        "• Recibir avisos de finalización en Notificaciones.\n"
        "• Gestionar tu perfil, contraseña y preferencias en Mi cuenta.\n"
        "La orientación proviene de un catálogo revisado y no sustituye a un ingeniero agrónomo."
    ),
    "EXPLAIN_PRIVACY": (
        "Privacidad y resguardo de tus datos en AgroDiagnóstico:\n"
        "• Tus fotografías se almacenan en objetos privados accesibles solo para tu cuenta "
        "(y supervisión administrativa estrictamente auditada).\n"
        "• No entrenamos automáticamente modelos de IA con las fotos de los usuarios.\n"
        "• AgroBot no envía tus fotos, contraseñas ni datos personales a proveedores externos.\n"
        "• Si decides eliminar tu cuenta desde Mi cuenta → Seguridad, tus datos personales, "
        "notificaciones, diagnósticos y fotografías privadas se purgan de forma permanente."
    ),
    "EXPLAIN_OFFLINE_QUEUE": (
        "Cómo funciona el envío cuando pierdes señal en campo:\n"
        "• Si intentas enviar una foto sin conexión a internet, la aplicación puede guardarla "
        "en una cola local segura dentro de tu navegador.\n"
        "• Cuando recuperes la señal, podrás sincronizar y enviar las solicitudes pendientes "
        "sin duplicar diagnósticos gracias a la clave de idempotencia.\n"
        "• Por seguridad, la cola local se limpia automáticamente al cerrar sesión o cambiar tu contraseña."
    ),
    "EXPLAIN_CROPS_SCOPE": (
        "Alcance actual de cultivos en AgroDiagnóstico:\n"
        "• Por ahora la plataforma atiende únicamente el cultivo de papa (clases candidatas sujetas "
        "a validación y catálogo activo).\n"
        "• La incorporación de maíz está contemplada para una etapa futura y aún no se encuentra activa.\n"
        "• Si envías otro cultivo o una imagen fuera de alcance, el sistema responderá NO_CONCLUYENTE "
        "(por ejemplo UNSUPPORTED_CROP o LOW_CONFIDENCE) en lugar de inventar una enfermedad.\n"
        "• La orientación ofrecida es de apoyo y nunca reemplaza la evaluación de un ingeniero agrónomo."
    ),
    "EXPLAIN_ACCOUNT_SECURITY": (
        "Opciones de seguridad disponibles en Mi cuenta → Seguridad:\n"
        "• Cambiar contraseña (mínimo 12 caracteres): revoca tus sesiones activas y cierra la sesión actual.\n"
        "• Cerrar sesión en todos los dispositivos: útil si abriste tu cuenta en un teléfono compartido o extraviado.\n"
        "• Eliminar mi cuenta (Zona de peligro): requiere tu contraseña actual y confirmación explícita "
        "para borrar permanentemente tus datos y fotografías."
    ),
}

DEFERRED_ADMIN_MESSAGES: Dict[str, str] = {
    "OPEN_AUDIT": (
        "El módulo administrativo de auditoría todavía está diferido y no se encuentra publicado "
        "en esta versión de AgroDiagnóstico, por lo que no es posible navegar hacia él."
    ),
    "OPEN_MONITORING": (
        "El módulo administrativo de monitoreo y métricas todavía está diferido y no se encuentra "
        "publicado en esta versión de AgroDiagnóstico, por lo que no es posible navegar hacia él."
    ),
}

CLARIFICATION_MESSAGE = (
    "¡Hola! Soy AgroBot, tu asistente de guía en AgroDiagnóstico. Puedo ayudarte a subir una "
    "foto, resumir tu actividad reciente, abrir tu historial, avisos o seguridad de cuenta, "
    "o explicarte cómo tomar una buena foto y qué significan los estados."
)

ADMIN_CLARIFICATION_MESSAGE = (
    "¡Hola! Soy AgroBot, tu copiloto operativo en AgroDiagnóstico.\n"
    "Como administrador puedo resumirte en vivo (solo lectura):\n"
    "• Auditoría reciente de identidad y diagnósticos.\n"
    "• Monitoreo de salud, latencias, outbox y cuarentena.\n"
    "• Métricas de diagnósticos (7, 30 o 90 días) y usuarios.\n"
    "• Estado del modelo ML y cobertura del catálogo/recomendaciones.\n"
    "También puedo llevarte directamente a cualquier módulo del panel administrativo."
)

OUT_OF_SCOPE_MESSAGE = (
    "Esa solicitud está fuera del alcance del asistente. No realizo diagnósticos fitosanitarios, "
    "no recomiendo dosis ni tratamientos y no modifico resultados, cuentas ni configuraciones. "
    "Utiliza el flujo oficial de diagnóstico o consulta a un profesional agronómico."
)


def get_clarification_message(role: str = "USER") -> str:
    """Return role-appropriate AgroBot greeting and capability overview."""
    if role == "ADMIN":
        return ADMIN_CLARIFICATION_MESSAGE
    return CLARIFICATION_MESSAGE


def get_approved_explanation(intent: str, status_code: Optional[str] = None) -> str:
    """Return curated Spanish explanation text for an EXPLAIN_* intent."""
    if intent == "EXPLAIN_DIAGNOSIS_STATUS" and status_code:
        return STATUS_EXPLANATIONS[status_code]
    return EXPLANATION_TEMPLATES[intent]


def get_deferred_message(intent: str) -> str:
    """Return safe non-actionable explanation for a deferred administrative intent."""
    return DEFERRED_ADMIN_MESSAGES.get(
        intent,
        "La sección solicitada aún no se encuentra disponible en esta versión de AgroDiagnóstico.",
    )
