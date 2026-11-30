import type { ErrorFieldDetail } from '../api/types';

export type ErrorContext =
  | 'generic'
  | 'login'
  | 'register'
  | 'email_verification'
  | 'profile'
  | 'password_change'
  | 'account_delete'
  | 'diagnosis'
  | 'diagnosis_upload'
  | 'diagnosis_cancel'
  | 'assistant'
  | 'admin_users';

export interface ResolvedUserError {
  title: string;
  message: string;
  actionHint?: string;
  correlationId?: string;
  retryAfterSeconds?: number;
  status?: number;
  code?: string;
}

export interface ErrorInput {
  status?: number;
  code?: string;
  correlationId?: string;
  retryAfterSeconds?: number;
  isNetworkError?: boolean;
  details?: ErrorFieldDetail[];
}

/**
 * Catálogo único de mensajes de error en español (Diseño V1.2 §13 / D-24).
 * El frontend decide el texto al usuario exclusivamente por código/estado HTTP,
 * nunca mostrando trazas técnicas ni mensajes crudos del servidor.
 */
export function resolveUserError(
  input: ErrorInput,
  context: ErrorContext = 'generic',
): ResolvedUserError {
  const { status, code, correlationId, retryAfterSeconds, isNetworkError } = input;
  const normalizedCode = (code ?? '').toUpperCase();

  if (isNetworkError || status === 0) {
    if (context === 'diagnosis_upload') {
      return {
        title: 'Sin conexión o tiempo agotado',
        message:
          'No se confirmó el envío. Puedes reintentar. Si eliges guardar la foto en este dispositivo, podrás terminar cuando abras la aplicación.',
        actionHint: 'Se conservará la misma clave idempotente para evitar duplicados.',
        correlationId,
        status,
        code: normalizedCode || 'NETWORK_ERROR',
      };
    }
    if (context === 'assistant') {
      return {
        title: 'Asistente no disponible',
        message: 'El asistente no está disponible ahora. Puedes seguir usando la plataforma.',
        correlationId,
        status,
        code: normalizedCode || 'ASSISTANT_UNAVAILABLE',
      };
    }
    return {
      title: 'Sin conexión con el servidor',
      message: 'No pudimos completar la solicitud por un problema de conexión. Inténtalo de nuevo.',
      correlationId,
      status,
      code: normalizedCode || 'NETWORK_ERROR',
    };
  }

  if (context === 'assistant' && (status === 429 || (status !== undefined && status >= 500) || normalizedCode === 'ASSISTANT_UNAVAILABLE')) {
    return {
      title: 'Asistente no disponible',
      message: 'El asistente no está disponible ahora. Puedes seguir usando la plataforma.',
      actionHint:
        status === 429 && retryAfterSeconds
          ? `Podrás intentarlo de nuevo en ${retryAfterSeconds} segundos.`
          : 'Puedes continuar usando la navegación manual.',
      correlationId,
      retryAfterSeconds,
      status,
      code: normalizedCode || 'ASSISTANT_UNAVAILABLE',
    };
  }

  if (normalizedCode === 'CATALOG_REVIEW_REQUIRED') {
    return {
      title: 'Evidencia bibliográfica obligatoria',
      message:
        'Para publicar una recomendación debes incluir fuentes bibliográficas revisadas, referencia de revisión, revisor y fecha UTC.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'CATALOG_UNAVAILABLE') {
    return {
      title: 'Orientación en revisión',
      message: 'Todavía no contamos con recomendaciones revisadas para este resultado.',
      actionHint: 'Consulta con un profesional agronómico local antes de aplicar tratamientos.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'EMAIL_NOT_VERIFIED') {
    return {
      title: 'Verifica tu correo electrónico',
      message:
        'Tu cuenta aún está pendiente de verificación. Revisa tu bandeja de entrada o carpeta de spam y abre el enlace que te enviamos.',
      actionHint: 'Si no lo recibiste, pulsa «Reenviar correo de verificación».',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'INVALID_GOOGLE_TOKEN') {
    return {
      title: 'No se pudo validar tu cuenta de Google',
      message:
        'La credencial enviada por Google no es válida o venció. Intenta iniciar sesión con Google nuevamente.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'GOOGLE_AUTH_UNAVAILABLE') {
    return {
      title: 'Inicio con Google no disponible',
      message:
        'El acceso con Google no está disponible en este momento. Puedes continuar con tu correo y contraseña.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'ADMIN_LOCAL_LOGIN_REQUIRED') {
    return {
      title: 'Acceso de administrador con contraseña',
      message:
        'Las cuentas de administrador deben iniciar sesión con su correo y contraseña local.',
      actionHint: 'Ingresa tus credenciales en el formulario de acceso.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'INVALID_TOKEN') {
    if (context === 'email_verification') {
      return {
        title: 'Enlace de verificación no válido',
        message: 'El enlace de verificación es inválido, expiró o ya fue utilizado.',
        actionHint: 'Solicita un nuevo enlace ingresando tu correo electrónico.',
        correlationId,
        status,
        code: normalizedCode,
      };
    }
    return {
      title: 'Código o enlace no válido',
      message: 'El código de recuperación es inválido, expiró o ya fue utilizado.',
      actionHint: 'Solicita un nuevo enlace desde «Recuperar contraseña».',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'SELF_BLOCK_NOT_ALLOWED') {
    return {
      title: 'Acción no permitida',
      message: 'No puedes bloquear tu propia cuenta de administrador.',
      actionHint: 'Pide a otro administrador que gestione cambios sobre tu cuenta.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'LAST_ADMIN_CANNOT_DELETE') {
    return {
      title: 'No se puede eliminar la cuenta',
      message: 'No puedes eliminar la última cuenta de administrador activa.',
      actionHint: 'Asigna o habilita otro administrador antes de eliminar esta cuenta.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'ACCOUNT_DELETED') {
    return {
      title: 'Cuenta eliminada',
      message: 'Esta cuenta fue eliminada permanentemente y ya no puede modificarse.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'ACCOUNT_BLOCKED' || normalizedCode === 'ACCOUNT_INACTIVE') {
    return {
      title: 'Cuenta suspendida',
      message: 'Tu cuenta está suspendida. Contacta al administrador.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (normalizedCode === 'IDEMPOTENCY_KEY_REUSED' || normalizedCode === 'IDEMPOTENCY_CONFLICT') {
    return {
      title: 'Solicitud duplicada con otra foto',
      message: 'Esta solicitud se envió con otra foto. Inicia un diagnóstico nuevo.',
      correlationId,
      status,
      code: normalizedCode,
    };
  }

  if (status === 413 || normalizedCode === 'PAYLOAD_TOO_LARGE' || normalizedCode === 'IMAGE_TOO_LARGE') {
    return {
      title: 'Foto demasiado grande',
      message: 'La foto es demasiado grande. Selecciona una imagen de hasta 10 MB.',
      actionHint: 'Intenta reducir la resolución o elegir otra fotografía.',
      correlationId,
      status,
      code: normalizedCode || 'PAYLOAD_TOO_LARGE',
    };
  }

  if (
    status === 415 ||
    normalizedCode === 'UNSUPPORTED_MEDIA_TYPE' ||
    normalizedCode === 'INVALID_IMAGE' ||
    (context === 'diagnosis_upload' && (status === 400 || status === 422))
  ) {
    return {
      title: 'Imagen no válida',
      message:
        'La imagen no es válida. Usa una foto JPG, PNG o WebP de hasta 10 MB (el formato HEIC/HEIF aún no está habilitado en el servidor).',
      actionHint: 'Verifica que el archivo no esté dañado e inténtalo de nuevo.',
      correlationId,
      status,
      code: normalizedCode || 'INVALID_IMAGE',
    };
  }

  if (status === 401) {
    if (
      (context === 'password_change' || context === 'account_delete') &&
      normalizedCode === 'INVALID_CREDENTIALS'
    ) {
      return {
        title: 'Contraseña actual incorrecta',
        message: 'La contraseña actual no es correcta.',
        correlationId,
        status,
        code: normalizedCode,
      };
    }
    if (context === 'login' || normalizedCode === 'INVALID_CREDENTIALS') {
      return {
        title: 'No se pudo iniciar sesión',
        message: 'Correo o contraseña incorrectos.',
        correlationId,
        status,
        code: normalizedCode || 'INVALID_CREDENTIALS',
      };
    }
    return {
      title: 'Sesión vencida',
      message: 'Tu sesión venció. Inicia sesión de nuevo.',
      correlationId,
      status,
      code: normalizedCode || 'UNAUTHORIZED',
    };
  }

  if (status === 403) {
    return {
      title: 'Sin permiso',
      message: 'No tienes permiso para esta sección.',
      actionHint: 'Vuelve al inicio o inicia sesión con una cuenta autorizada.',
      correlationId,
      status,
      code: normalizedCode || 'FORBIDDEN',
    };
  }

  if (status === 404) {
    if (context === 'diagnosis') {
      return {
        title: 'Diagnóstico no encontrado',
        message: 'No encontramos ese diagnóstico.',
        correlationId,
        status,
        code: normalizedCode || 'NOT_FOUND',
      };
    }
    return {
      title: 'Recurso no encontrado',
      message: 'No encontramos la información solicitada.',
      correlationId,
      status,
      code: normalizedCode || 'NOT_FOUND',
    };
  }

  if (status === 409) {
    if (context === 'profile') {
      return {
        title: 'No se pudo actualizar el perfil',
        message: 'No fue posible guardar los datos con la información proporcionada.',
        actionHint: 'Revisa los datos ingresados e inténtalo de nuevo.',
        correlationId,
        status,
        code: normalizedCode || 'ACCOUNT_UNAVAILABLE',
      };
    }
    if (context === 'register' || normalizedCode === 'ACCOUNT_UNAVAILABLE') {
      return {
        title: 'Datos no disponibles',
        message: 'No pudimos completar el registro con los datos ingresados.',
        actionHint: 'Si ya tienes cuenta, puedes iniciar sesión o recuperar tu contraseña.',
        correlationId,
        status,
        code: normalizedCode || 'ACCOUNT_UNAVAILABLE',
      };
    }
    if (context === 'diagnosis_cancel') {
      return {
        title: 'No se puede cancelar',
        message: 'Este diagnóstico ya empezó a procesarse y no se puede cancelar.',
        actionHint: 'Actualizaremos el estado actual en pantalla.',
        correlationId,
        status,
        code: normalizedCode || 'CONFLICT',
      };
    }
    return {
      title: 'Conflicto al procesar la acción',
      message: 'No fue posible completar la acción porque el estado actual cambió.',
      actionHint: 'Actualiza la pantalla e inténtalo de nuevo.',
      correlationId,
      status,
      code: normalizedCode || 'CONFLICT',
    };
  }

  if (status === 429) {
    return {
      title: 'Demasiados intentos',
      message: 'Hiciste demasiados intentos. Espera unos segundos e inténtalo de nuevo.',
      actionHint: retryAfterSeconds
        ? `Tiempo de espera sugerido: ${retryAfterSeconds} segundos.`
        : undefined,
      correlationId,
      retryAfterSeconds,
      status,
      code: normalizedCode || 'RATE_LIMITED',
    };
  }

  if (status === 400 || status === 422) {
    return {
      title: 'Revisa los datos ingresados',
      message: 'Algunos datos no son válidos. Corrige los campos marcados e inténtalo de nuevo.',
      correlationId,
      status,
      code: normalizedCode || 'VALIDATION_ERROR',
    };
  }

  if (status !== undefined && status >= 500) {
    return {
      title: 'Problema del servidor',
      message: 'Tuvimos un problema. Inténtalo de nuevo en unos minutos.',
      correlationId,
      status,
      code: normalizedCode || 'INTERNAL_ERROR',
    };
  }

  return {
    title: 'No pudimos completar la acción',
    message: 'Ocurrió un inconveniente inesperado. Inténtalo de nuevo.',
    correlationId,
    status,
    code: normalizedCode || 'UNKNOWN_ERROR',
  };
}
