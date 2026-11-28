import type {
  AssistantAction,
  AssistantScreen,
  AssistantTarget,
  UserRole,
} from '../../shared/api/types';

export interface AssistantRouteRule {
  path: string;
  label: string;
  allowedRoles: readonly UserRole[];
}

/**
 * Tabla cerrada target -> ruta SPA (ADR-0015 / ADR-0016 / ADR-0019, 17 destinos
 * de navegación autorizados). Los intents EXPLAIN e INSIGHT nunca emiten action
 * automática; opcionalmente ofrecen suggested_action validada por esta misma tabla.
 */
export const ASSISTANT_TARGET_ROUTES: Readonly<Record<AssistantTarget, AssistantRouteRule>> =
  Object.freeze({
    HOME: {
      path: '/inicio',
      label: 'Inicio',
      allowedRoles: ['USER', 'ADMIN'],
    },
    NEW_DIAGNOSIS: {
      path: '/diagnosticos/nuevo',
      label: 'Nuevo diagnóstico',
      allowedRoles: ['USER', 'ADMIN'],
    },
    HISTORY: {
      path: '/historial',
      label: 'Historial de diagnósticos',
      allowedRoles: ['USER', 'ADMIN'],
    },
    RESULTS: {
      path: '/historial',
      label: 'Resultados de diagnósticos',
      allowedRoles: ['USER', 'ADMIN'],
    },
    NOTIFICATIONS: {
      path: '/notificaciones',
      label: 'Notificaciones',
      allowedRoles: ['USER', 'ADMIN'],
    },
    PROFILE: {
      path: '/cuenta',
      label: 'Mi cuenta',
      allowedRoles: ['USER', 'ADMIN'],
    },
    ACCOUNT_SECURITY: {
      path: '/cuenta?tab=security',
      label: 'Seguridad de cuenta',
      allowedRoles: ['USER', 'ADMIN'],
    },
    NOTIFICATION_PREFERENCES: {
      path: '/cuenta?tab=notifications',
      label: 'Preferencias de correo',
      allowedRoles: ['USER', 'ADMIN'],
    },
    HELP: {
      path: '/ayuda',
      label: 'Centro de ayuda',
      allowedRoles: ['USER', 'ADMIN'],
    },
    ADMIN_DASHBOARD: {
      path: '/admin',
      label: 'Panel administrativo',
      allowedRoles: ['ADMIN'],
    },
    USER_MANAGEMENT: {
      path: '/admin/usuarios',
      label: 'Gestión de usuarios',
      allowedRoles: ['ADMIN'],
    },
    PHYTOSANITARY_CATALOG: {
      path: '/admin/catalogo',
      label: 'Catálogo agrícola',
      allowedRoles: ['ADMIN'],
    },
    RECOMMENDATIONS: {
      path: '/admin/recomendaciones',
      label: 'Recomendaciones aprobadas',
      allowedRoles: ['ADMIN'],
    },
    DIAGNOSIS_SUPERVISION: {
      path: '/admin/diagnosticos',
      label: 'Supervisión de diagnósticos',
      allowedRoles: ['ADMIN'],
    },
    AUDIT: {
      path: '/admin/auditoria',
      label: 'Auditoría administrativa',
      allowedRoles: ['ADMIN'],
    },
    MONITORING: {
      path: '/admin/monitoreo',
      label: 'Monitoreo operativo',
      allowedRoles: ['ADMIN'],
    },
    ADMIN_MODELS: {
      path: '/admin/modelos',
      label: 'Modelos ML',
      allowedRoles: ['ADMIN'],
    },
  });

export type ResolvedAssistantNavigation =
  | { kind: 'NONE' }
  | { kind: 'NAVIGATE'; path: string; label: string; target: AssistantTarget }
  | { kind: 'BLOCKED'; reason: 'ROLE_FORBIDDEN' | 'INVALID_TARGET' };

/**
 * Mapea la ruta actual de React Router al enum cerrado AssistantScreen (ADR-0019).
 */
export function resolveAssistantScreen(pathname: string): AssistantScreen | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/inicio') return 'HOME';
  if (clean === '/diagnosticos/nuevo') return 'NEW_DIAGNOSIS';
  if (clean.startsWith('/diagnosticos/')) return 'DIAGNOSIS_DETAIL';
  if (clean === '/historial') return 'HISTORY';
  if (clean === '/notificaciones') return 'NOTIFICATIONS';
  if (clean === '/cuenta') return 'ACCOUNT';
  if (clean === '/ayuda') return 'HELP';
  if (clean === '/admin') return 'ADMIN_DASHBOARD';
  if (clean === '/admin/usuarios') return 'ADMIN_USERS';
  if (clean === '/admin/diagnosticos') return 'ADMIN_DIAGNOSES';
  if (clean === '/admin/catalogo') return 'ADMIN_CATALOG';
  if (clean === '/admin/recomendaciones') return 'ADMIN_RECOMMENDATIONS';
  if (clean === '/admin/auditoria') return 'ADMIN_AUDIT';
  if (clean === '/admin/modelos') return 'ADMIN_MODELS';
  if (clean === '/admin/monitoreo') return 'ADMIN_MONITORING';
  return null;
}

/**
 * Devuelve chips contextuales según el rol efectivo y la pantalla actual.
 */
export function getContextualQuickPrompts(
  role: UserRole,
  screen: AssistantScreen | null,
): readonly string[] {
  if (role === 'ADMIN') {
    switch (screen) {
      case 'ADMIN_AUDIT':
        return ['Interpretar auditoría', '¿Hubo accesos fallidos?', 'Analizar monitoreo'];
      case 'ADMIN_MONITORING':
        return ['Analizar monitoreo', 'Interpretar auditoría', 'Estado del modelo y catálogo'];
      case 'ADMIN_DASHBOARD':
        return ['Resumen de métricas', 'Abrir auditoría', 'Analizar monitoreo'];
      case 'ADMIN_USERS':
        return ['¿Cuántos usuarios hay?', 'Interpretar auditoría', 'Analizar monitoreo'];
      case 'ADMIN_MODELS':
      case 'ADMIN_CATALOG':
      case 'ADMIN_RECOMMENDATIONS':
        return ['Estado del modelo y catálogo', 'Resumen de métricas', 'Abrir recomendaciones'];
      default:
        return ['Resumen de métricas', 'Abrir auditoría', 'Analizar monitoreo'];
    }
  }

  switch (screen) {
    case 'NEW_DIAGNOSIS':
      return ['¿Cómo tomo una buena foto?', '¿Qué cultivos soporta?', '¿Qué pasa sin internet?'];
    case 'HISTORY':
    case 'DIAGNOSIS_DETAIL':
      return [
        '¿Cómo van mis diagnósticos?',
        '¿Qué significa NO CONCLUYENTE?',
        '¿Qué significa la confianza?',
      ];
    case 'ACCOUNT':
      return ['Seguridad de mi cuenta', 'Preferencias de correo', '¿Entrenan con mis fotos?'];
    default:
      return [
        'Quiero subir una nueva foto',
        'Llévame a mi historial',
        '¿Cómo van mis diagnósticos?',
      ];
  }
}

/**
 * Valida en cliente que la acción NAVIGATE apunte únicamente a un target
 * presente en el mapa cerrado y autorizado para el rol efectivo del usuario.
 * Rechaza URLs externas, rutas arbitrarias o destinos ADMIN para rol USER.
 */
export function resolveAssistantNavigation(
  action: AssistantAction | null | undefined,
  role: UserRole | null | undefined,
): ResolvedAssistantNavigation {
  if (!action) {
    return { kind: 'NONE' };
  }
  if (action.type !== 'NAVIGATE' || typeof action.target !== 'string') {
    return { kind: 'BLOCKED', reason: 'INVALID_TARGET' };
  }
  const target = action.target.trim();
  if (!Object.prototype.hasOwnProperty.call(ASSISTANT_TARGET_ROUTES, target)) {
    return { kind: 'BLOCKED', reason: 'INVALID_TARGET' };
  }

  const rule = ASSISTANT_TARGET_ROUTES[target as AssistantTarget];
  if (!rule.path.startsWith('/') || rule.path.startsWith('//')) {
    return { kind: 'BLOCKED', reason: 'INVALID_TARGET' };
  }
  if (!role || !rule.allowedRoles.includes(role)) {
    return { kind: 'BLOCKED', reason: 'ROLE_FORBIDDEN' };
  }

  return {
    kind: 'NAVIGATE',
    path: rule.path,
    label: rule.label,
    target: target as AssistantTarget,
  };
}
