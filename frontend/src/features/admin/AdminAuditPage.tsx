import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  Shield,
  Stethoscope,
  X,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { DiagnosisAuditEntry, IdentityAuditEntry } from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

type AuditTab = 'identity' | 'diagnosis';

interface AuditTabState<T> {
  items: T[];
  cursorStack: (string | null)[];
  pageIndex: number;
  nextCursor: string | null;
  actionFilter: string;
  loading: boolean;
  error: ResolvedUserError | null;
}

const QUICK_IDENTITY_FILTERS: { label: string; value: string }[] = [
  { label: 'Todos', value: '' },
  { label: 'Accesos fallidos', value: 'LOGIN_FAILED' },
  { label: 'Inicios de sesión', value: 'LOGIN_SUCCESS' },
  { label: 'Google', value: 'GOOGLE_LOGIN_SUCCESS' },
  { label: 'Correo verificado', value: 'EMAIL_VERIFIED' },
  { label: 'Bloqueos', value: 'USER_BLOCKED' },
  { label: 'Eliminaciones', value: 'USER_DELETED' },
];

const QUICK_DIAGNOSIS_FILTERS: { label: string; value: string }[] = [
  { label: 'Todos', value: '' },
  { label: 'Apertura de fotos', value: 'ADMIN_VIEW_DIAGNOSIS_IMAGE' },
  { label: 'Modelo pausado', value: 'POLICY_RETIRED' },
  { label: 'Modelo reanudado', value: 'POLICY_ACTIVATED' },
  { label: 'Recomendaciones', value: 'RECOMMENDATION_CREATED' },
  { label: 'Catálogo', value: 'CROP_UPDATED' },
];

const ACTION_DESCRIPTIONS: Record<string, string> = {
  LOGIN_SUCCESS: 'Inicio de sesión',
  LOGIN_FAILED: 'Intento fallido',
  LOGIN_UNVERIFIED_BLOCKED: 'Acceso sin verificar correo',
  GOOGLE_LOGIN_SUCCESS: 'Inicio con Google',
  GOOGLE_LOGIN_FAILED: 'Fallo al iniciar con Google',
  GOOGLE_ACCOUNT_LINKED: 'Cuenta vinculada con Google',
  USER_REGISTERED_GOOGLE: 'Registro con Google',
  EMAIL_VERIFIED: 'Correo verificado',
  EMAIL_VERIFICATION_RESENT: 'Reenvío de verificación',
  REFRESH_TOKEN_REUSE_DETECTED: 'Reuso de token detectado',
  LOGOUT: 'Cierre de sesión',
  LOGOUT_ALL: 'Cierre en todos los dispositivos',
  USER_REGISTERED: 'Registro de cuenta',
  USER_BLOCKED: 'Cuenta bloqueada',
  USER_ACTIVATED: 'Cuenta reactivada',
  USER_DELETED: 'Cuenta eliminada',
  ACCOUNT_DELETED: 'Cuenta eliminada',
  INITIAL_ADMIN_PROVISIONED: 'Administrador inicial creado',
  PASSWORD_CHANGED: 'Cambio de contraseña',
  PASSWORD_RECOVERY_REQUESTED: 'Solicitud de recuperación',
  PASSWORD_RECOVERY_CONFIRMED: 'Contraseña restablecida',
  PASSWORD_RESET_REQUESTED: 'Solicitud de recuperación',
  PASSWORD_RESET_COMPLETED: 'Contraseña restablecida',
  PROFILE_UPDATED: 'Perfil actualizado',
  ADMIN_VIEW_DIAGNOSIS_IMAGE: 'Apertura de foto auditada',
  POLICY_RETIRED: 'Publicación de modelo pausada',
  POLICY_ACTIVATED: 'Publicación de modelo activada',
  CROP_CREATED: 'Cultivo creado',
  CROP_UPDATED: 'Cultivo actualizado',
  PROBLEM_CREATED: 'Condición creada',
  PROBLEM_UPDATED: 'Condición actualizada',
  RECOMMENDATION_CREATED: 'Recomendación creada',
  RECOMMENDATION_UPDATED: 'Recomendación actualizada',
};

function getActionDotStyle(action: string): string {
  const upper = action.toUpperCase();
  if (
    upper.includes('FAILED') ||
    upper.includes('BLOCKED') ||
    upper.includes('DELETED') ||
    upper.includes('REVOKED') ||
    upper.includes('DENIED')
  ) {
    return 'bg-agro-error';
  }
  if (
    upper.includes('VIEW_DIAGNOSIS_IMAGE') ||
    upper.includes('PASSWORD') ||
    upper.includes('RESET')
  ) {
    return 'bg-agro-warn';
  }
  if (upper === 'LOGOUT') {
    return 'bg-agro-muted';
  }
  return 'bg-agro-primary';
}

function getActionLabel(action: string): string | null {
  return ACTION_DESCRIPTIONS[action.toUpperCase()] ?? null;
}

function initialTabState<T>(): AuditTabState<T> {
  return {
    items: [],
    cursorStack: [null],
    pageIndex: 0,
    nextCursor: null,
    actionFilter: '',
    loading: true,
    error: null,
  };
}

function formatDetailsSummary(details: Record<string, unknown> | null): string {
  if (!details) return '—';
  const entries = Object.entries(details);
  if (entries.length === 0) return '—';
  return entries
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export function AdminAuditPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [activeTab, setActiveTab] = useState<AuditTab>('identity');
  const [identityState, setIdentityState] = useState<AuditTabState<IdentityAuditEntry>>(
    initialTabState,
  );
  const [diagnosisState, setDiagnosisState] = useState<AuditTabState<DiagnosisAuditEntry>>(
    initialTabState,
  );
  const [draftAction, setDraftAction] = useState('');

  const loadIdentity = useCallback(
    async (cursor: string | null, action: string) => {
      setIdentityState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const res = await api.listIdentityAudit({ limit: 20, cursor, action });
        setIdentityState((prev) => ({
          ...prev,
          items: res.items,
          nextCursor: res.next_cursor,
          loading: false,
        }));
      } catch (err) {
        const resolved =
          err instanceof ApiClientError
            ? resolveUserError(
                { status: err.status, code: err.code, correlationId: err.correlationId },
                'generic',
              )
            : resolveUserError({ isNetworkError: true }, 'generic');
        setIdentityState((prev) => ({ ...prev, loading: false, error: resolved }));
      }
    },
    [api],
  );

  const loadDiagnosis = useCallback(
    async (cursor: string | null, action: string) => {
      setDiagnosisState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const res = await api.listDiagnosisAudit({ limit: 20, cursor, action });
        setDiagnosisState((prev) => ({
          ...prev,
          items: res.items,
          nextCursor: res.next_cursor,
          loading: false,
        }));
      } catch (err) {
        const resolved =
          err instanceof ApiClientError
            ? resolveUserError(
                { status: err.status, code: err.code, correlationId: err.correlationId },
                'generic',
              )
            : resolveUserError({ isNetworkError: true }, 'generic');
        setDiagnosisState((prev) => ({ ...prev, loading: false, error: resolved }));
      }
    },
    [api],
  );

  const identityCursor = identityState.cursorStack[identityState.pageIndex] ?? null;
  const diagnosisCursor = diagnosisState.cursorStack[diagnosisState.pageIndex] ?? null;

  useEffect(() => {
    if (activeTab === 'identity') {
      void loadIdentity(identityCursor, identityState.actionFilter);
    }
  }, [activeTab, identityCursor, identityState.actionFilter, loadIdentity]);

  useEffect(() => {
    if (activeTab === 'diagnosis') {
      void loadDiagnosis(diagnosisCursor, diagnosisState.actionFilter);
    }
  }, [activeTab, diagnosisCursor, diagnosisState.actionFilter, loadDiagnosis]);

  function handleTabSwitch(tab: AuditTab) {
    setActiveTab(tab);
    setDraftAction(tab === 'identity' ? identityState.actionFilter : diagnosisState.actionFilter);
  }

  function applyActionFilter(rawValue: string) {
    const clean = rawValue.trim().toUpperCase();
    setDraftAction(clean);
    if (activeTab === 'identity') {
      setIdentityState((prev) => ({
        ...prev,
        actionFilter: clean,
        cursorStack: [null],
        pageIndex: 0,
      }));
    } else {
      setDiagnosisState((prev) => ({
        ...prev,
        actionFilter: clean,
        cursorStack: [null],
        pageIndex: 0,
      }));
    }
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyActionFilter(draftAction);
  }

  function handleNextPage() {
    if (activeTab === 'identity') {
      if (!identityState.nextCursor || identityState.loading) return;
      const nextIdx = identityState.pageIndex + 1;
      setIdentityState((prev) => {
        const stack = prev.cursorStack.slice(0, nextIdx);
        stack.push(prev.nextCursor);
        return { ...prev, cursorStack: stack, pageIndex: nextIdx };
      });
    } else {
      if (!diagnosisState.nextCursor || diagnosisState.loading) return;
      const nextIdx = diagnosisState.pageIndex + 1;
      setDiagnosisState((prev) => {
        const stack = prev.cursorStack.slice(0, nextIdx);
        stack.push(prev.nextCursor);
        return { ...prev, cursorStack: stack, pageIndex: nextIdx };
      });
    }
  }

  function handlePrevPage() {
    if (activeTab === 'identity') {
      if (identityState.pageIndex === 0) return;
      setIdentityState((prev) => ({ ...prev, pageIndex: Math.max(0, prev.pageIndex - 1) }));
    } else {
      if (diagnosisState.pageIndex === 0) return;
      setDiagnosisState((prev) => ({ ...prev, pageIndex: Math.max(0, prev.pageIndex - 1) }));
    }
  }

  const current = activeTab === 'identity' ? identityState : diagnosisState;
  const quickFilters =
    activeTab === 'identity' ? QUICK_IDENTITY_FILTERS : QUICK_DIAGNOSIS_FILTERS;

  return (
    <section aria-labelledby="admin-audit-heading" className="space-y-5">
      {/* Cabecera unificada con el resto del panel administrativo */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 id="admin-audit-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Auditoría de seguridad y diagnósticos
          </h1>
          <p className="text-sm text-agro-muted">
            Bitácoras independientes por dominio con registros sanitizados sin credenciales ni
            contraseñas.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            activeTab === 'identity'
              ? void loadIdentity(identityCursor, identityState.actionFilter)
              : void loadDiagnosis(diagnosisCursor, diagnosisState.actionFilter)
          }
          disabled={current.loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${current.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Tabla cronológica con pestañas por dominio y filtro por acción */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 border-b border-agro-border flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Origen de auditoría" className="flex items-center gap-6">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'identity'}
              onClick={() => handleTabSwitch('identity')}
              className={`relative py-3.5 min-h-touch inline-flex items-center gap-2 text-sm font-semibold transition-colors ${
                activeTab === 'identity'
                  ? 'text-agro-primary-dark'
                  : 'text-agro-muted hover:text-agro-ink'
              }`}
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              <span>Auditoría Identity</span>
              {activeTab === 'identity' ? (
                <span className="absolute bottom-0 inset-x-0 h-[3px] rounded-t-full bg-agro-primary" />
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'diagnosis'}
              onClick={() => handleTabSwitch('diagnosis')}
              className={`relative py-3.5 min-h-touch inline-flex items-center gap-2 text-sm font-semibold transition-colors ${
                activeTab === 'diagnosis'
                  ? 'text-agro-primary-dark'
                  : 'text-agro-muted hover:text-agro-ink'
              }`}
            >
              <Stethoscope className="h-4 w-4" aria-hidden="true" />
              <span>Auditoría Diagnosis</span>
              {activeTab === 'diagnosis' ? (
                <span className="absolute bottom-0 inset-x-0 h-[3px] rounded-t-full bg-agro-primary" />
              ) : null}
            </button>
          </div>

          <span className="text-xs font-mono text-agro-muted tabular-nums py-2">
            Página {current.pageIndex + 1} · {current.items.length}{' '}
            {current.items.length === 1 ? 'evento' : 'eventos'}
          </span>
        </div>

        <div className="p-4 sm:px-6 border-b border-agro-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <form onSubmit={handleFilterSubmit} className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <label htmlFor="audit-action-filter" className="sr-only">
                  Filtrar por acción
                </label>
                <input
                  id="audit-action-filter"
                  type="text"
                  value={draftAction}
                  onChange={(e) => setDraftAction(e.target.value)}
                  placeholder={
                    activeTab === 'identity'
                      ? 'Ej. USER_BLOCKED, GOOGLE_LOGIN_SUCCESS...'
                      : 'Ej. ADMIN_VIEW_DIAGNOSIS_IMAGE...'
                  }
                  className="w-full min-h-touch pl-3.5 pr-9 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
                />
                {draftAction ? (
                  <button
                    type="button"
                    onClick={() => applyActionFilter('')}
                    aria-label="Limpiar filtro de acción"
                    className="h-7 w-7 rounded-lg text-agro-muted hover:text-agro-ink hover:bg-agro-bg flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <button type="submit" className="agro-btn-primary text-sm rounded-xl px-4">
                <Filter className="h-4 w-4" aria-hidden="true" />
                <span>Aplicar filtro</span>
              </button>
              {current.actionFilter ? (
                <button
                  type="button"
                  onClick={() => applyActionFilter('')}
                  className="agro-btn-secondary text-sm rounded-xl px-3"
                >
                  Limpiar
                </button>
              ) : null}
            </form>
          </div>

          {/* Atajos rápidos por tipo de evento */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtros rápidos de auditoría">
            {quickFilters.map((chip) => {
              const active = current.actionFilter === chip.value;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => applyActionFilter(chip.value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-agro-primary text-white shadow-sm'
                      : 'bg-agro-bg text-agro-muted hover:bg-agro-primary-soft/60 hover:text-agro-primary-dark'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 sm:p-0">
          {current.loading ? (
            <div className="p-4 sm:p-6">
              <LoadingState label="Consultando registros de auditoría..." />
            </div>
          ) : current.error ? (
            <div className="p-4 sm:p-6">
              <ErrorState
                error={current.error}
                onRetry={() =>
                  activeTab === 'identity'
                    ? void loadIdentity(identityCursor, identityState.actionFilter)
                    : void loadDiagnosis(diagnosisCursor, diagnosisState.actionFilter)
                }
              />
            </div>
          ) : current.items.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title="Sin eventos de auditoría"
                description="No se encontraron registros para el origen y filtro seleccionados."
                action={
                  current.actionFilter ? (
                    <button
                      type="button"
                      onClick={() => applyActionFilter('')}
                      className="agro-btn-secondary rounded-xl text-sm"
                    >
                      Mostrar todos los eventos
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                    <th className="py-3.5 px-6 whitespace-nowrap">Acción</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Actor</th>
                    <th className="py-3.5 px-4">Recurso / Detalle</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Correlación</th>
                    <th className="py-3.5 px-6 text-right whitespace-nowrap">Fecha y hora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border/70 text-xs sm:text-sm">
                  {activeTab === 'identity'
                    ? identityState.items.map((row) => {
                        const actionLabel = getActionLabel(row.action);
                        const summary = formatDetailsSummary(row.details);
                        return (
                          <tr key={row.id} className="hover:bg-agro-bg/50 transition-colors">
                            <td className="py-3.5 px-6 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${getActionDotStyle(row.action)}`}
                                  aria-hidden="true"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-semibold text-agro-ink">
                                    {row.action}
                                  </span>
                                  {actionLabel ? (
                                    <span className="text-xs text-agro-muted font-normal">
                                      {actionLabel}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {row.actor_id ? (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-muted"
                                  title={`Actor ID: ${row.actor_id}`}
                                >
                                  {row.actor_id.slice(0, 8)}…
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg/70 text-xs font-medium text-agro-muted">
                                  Sistema
                                </span>
                              )}
                            </td>
                            <td
                              className="py-3.5 px-4 text-xs text-agro-muted max-w-xs truncate"
                              title={summary !== '—' ? summary : undefined}
                            >
                              {summary}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {row.correlation_id ? (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-muted"
                                  title={`Correlación: ${row.correlation_id}`}
                                >
                                  {row.correlation_id.slice(0, 8)}…
                                </span>
                              ) : (
                                <span className="text-xs text-agro-muted">—</span>
                              )}
                            </td>
                            <td
                              className="py-3.5 px-6 text-right text-xs text-agro-muted whitespace-nowrap tabular-nums"
                              title={`UTC: ${row.created_at}`}
                            >
                              {formatDateTimeEs(row.created_at)}
                            </td>
                          </tr>
                        );
                      })
                    : diagnosisState.items.map((row) => {
                        const actionLabel = getActionLabel(row.action);
                        const summary = formatDetailsSummary(row.details);
                        const fullDetail = `${row.target_type}${row.target_id ? ` (${row.target_id})` : ''} · ${summary}`;
                        return (
                          <tr key={row.id} className="hover:bg-agro-bg/50 transition-colors">
                            <td className="py-3.5 px-6 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${getActionDotStyle(row.action)}`}
                                  aria-hidden="true"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-semibold text-agro-ink">
                                    {row.action}
                                  </span>
                                  {actionLabel ? (
                                    <span className="text-xs text-agro-muted font-normal">
                                      {actionLabel}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-muted"
                                title={`Actor ID: ${row.actor_id}`}
                              >
                                {row.actor_id.slice(0, 8)}…
                              </span>
                            </td>
                            <td
                              className="py-3.5 px-4 text-xs text-agro-muted max-w-xs truncate"
                              title={fullDetail}
                            >
                              <span className="font-semibold text-agro-ink">{row.target_type}</span>
                              {row.target_id ? ` (${row.target_id.slice(0, 8)}…)` : ''} · {summary}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-muted"
                                title={`Correlación: ${row.correlation_id}`}
                              >
                                {row.correlation_id.slice(0, 8)}…
                              </span>
                            </td>
                            <td
                              className="py-3.5 px-6 text-right text-xs text-agro-muted whitespace-nowrap tabular-nums"
                              title={`UTC: ${row.created_at}`}
                            >
                              {formatDateTimeEs(row.created_at)}
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!current.loading && !current.error && current.items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex flex-wrap items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <span className="text-xs sm:text-sm text-agro-muted">
              {activeTab === 'identity' ? 'Bitácora de identidad' : 'Bitácora de diagnósticos'} ·
              Página {current.pageIndex + 1}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevPage}
                disabled={current.pageIndex === 0 || current.loading}
                className="agro-btn-secondary text-sm px-3 rounded-xl"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={handleNextPage}
                disabled={!current.nextCursor || current.loading}
                className="agro-btn-secondary text-sm px-3 rounded-xl"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default AdminAuditPage;
