import type { AssistantAction, AssistantTarget, UserRole } from '../../shared/api/types';

export interface AssistantRouteRule {
  path: string;
  label: string;
  allowedRoles: readonly UserRole[];
}

/**
 * Tabla cerrada target -> ruta SPA (ADR-0015 / ADR-0016, 12 destinos de navegación
 * de los 16 intents registrados; los 4 intents EXPLAIN no emiten action).
 */
export const ASSISTANT_TARGET_ROUTES: Readonly<Record<AssistantTarget, AssistantRouteRule>> =
  Object.freeze({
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
    HELP: {
      path: '/ayuda',
      label: 'Centro de ayuda',
      allowedRoles: ['USER', 'ADMIN'],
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
  });

export type ResolvedAssistantNavigation =
  | { kind: 'NONE' }
  | { kind: 'NAVIGATE'; path: string; label: string; target: AssistantTarget }
  | { kind: 'BLOCKED'; reason: 'ROLE_FORBIDDEN' | 'INVALID_TARGET' };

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
