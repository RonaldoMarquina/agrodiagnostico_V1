import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  ScrollText,
  Shield,
  Stethoscope,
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

  function handleApplyFilter() {
    const clean = draftAction.trim().toUpperCase();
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

  return (
    <section aria-labelledby="admin-audit-heading" className="space-y-5">
      {/* Cabecera ejecutiva oscura verde bosque inspirada en Audit Log Overview */}
      <div className="rounded-[24px] bg-gradient-to-br from-[#132A1C] via-agro-primary-dark to-[#0F2417] text-white p-6 sm:p-7 shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wider text-white/70 font-semibold flex items-center gap-1.5">
              <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bitácoras independientes por dominio</span>
            </p>
            <h1 id="admin-audit-heading" className="text-2xl sm:text-3xl font-bold tracking-tight">
              Auditoría de seguridad y diagnósticos
            </h1>
            <p className="text-sm text-white/80">
              Cada pestaña consulta exclusivamente su servicio propietario con cursores HMAC
              independientes y detalles sanitizados sin credenciales.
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
            className="inline-flex items-center justify-center gap-2 min-h-touch px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold self-start sm:self-auto"
          >
            <RefreshCw className={`h-4 w-4 ${current.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Pestañas independientes Identity vs Diagnosis */}
        <div role="tablist" aria-label="Origen de auditoría" className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'identity'}
            onClick={() => handleTabSwitch('identity')}
            className={`inline-flex items-center gap-2 min-h-touch px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
              activeTab === 'identity'
                ? 'bg-white text-agro-primary-dark shadow-sm'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <Shield className="h-4 w-4" aria-hidden="true" />
            <span>Auditoría Identity</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'diagnosis'}
            onClick={() => handleTabSwitch('diagnosis')}
            className={`inline-flex items-center gap-2 min-h-touch px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
              activeTab === 'diagnosis'
                ? 'bg-white text-agro-primary-dark shadow-sm'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <Stethoscope className="h-4 w-4" aria-hidden="true" />
            <span>Auditoría Diagnosis</span>
          </button>
        </div>
      </div>

      {/* Tabla cronológica con filtro por acción */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-agro-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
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
                  ? 'Ej. USER_BLOCKED, LOGIN_SUCCESS...'
                  : 'Ej. ADMIN_VIEW_DIAGNOSIS_IMAGE...'
              }
              className="flex-1 min-w-[200px] max-w-sm min-h-touch px-3.5 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink"
            />
            <button
              type="button"
              onClick={handleApplyFilter}
              className="agro-btn-primary text-sm rounded-xl px-4"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              <span>Aplicar filtro</span>
            </button>
            {current.actionFilter ? (
              <button
                type="button"
                onClick={() => {
                  setDraftAction('');
                  if (activeTab === 'identity') {
                    setIdentityState((prev) => ({
                      ...prev,
                      actionFilter: '',
                      cursorStack: [null],
                      pageIndex: 0,
                    }));
                  } else {
                    setDiagnosisState((prev) => ({
                      ...prev,
                      actionFilter: '',
                      cursorStack: [null],
                      pageIndex: 0,
                    }));
                  }
                }}
                className="agro-btn-secondary text-sm rounded-xl px-3"
              >
                Limpiar
              </button>
            ) : null}
          </div>

          <span className="text-xs font-mono text-agro-muted">
            Página {current.pageIndex + 1} · {current.items.length} eventos
          </span>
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
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                    <th className="py-3.5 px-6">Acción</th>
                    <th className="py-3.5 px-4">Actor</th>
                    <th className="py-3.5 px-4">Recurso / Detalle</th>
                    <th className="py-3.5 px-4">Correlación</th>
                    <th className="py-3.5 px-6 text-right">Fecha UTC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border/70 text-xs sm:text-sm">
                  {activeTab === 'identity'
                    ? identityState.items.map((row) => (
                        <tr key={row.id} className="hover:bg-agro-bg/50">
                          <td className="py-3.5 px-6 font-mono font-semibold text-agro-ink">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full bg-agro-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span>{row.action}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-agro-muted">
                            {row.actor_id ? `${row.actor_id.slice(0, 8)}…` : 'Sistema'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-agro-muted max-w-xs truncate">
                            {formatDetailsSummary(row.details)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-agro-muted">
                            {row.correlation_id ? `${row.correlation_id.slice(0, 8)}…` : '—'}
                          </td>
                          <td className="py-3.5 px-6 text-right text-xs text-agro-muted whitespace-nowrap">
                            {formatDateTimeEs(row.created_at)}
                          </td>
                        </tr>
                      ))
                    : diagnosisState.items.map((row) => (
                        <tr key={row.id} className="hover:bg-agro-bg/50">
                          <td className="py-3.5 px-6 font-mono font-semibold text-agro-ink">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full bg-agro-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span>{row.action}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-agro-muted">
                            {row.actor_id.slice(0, 8)}…
                          </td>
                          <td className="py-3.5 px-4 text-xs text-agro-muted max-w-xs truncate">
                            <span className="font-semibold text-agro-ink">{row.target_type}</span>
                            {row.target_id ? ` (${row.target_id.slice(0, 8)}…)` : ''} ·{' '}
                            {formatDetailsSummary(row.details)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-agro-muted">
                            {row.correlation_id.slice(0, 8)}…
                          </td>
                          <td className="py-3.5 px-6 text-right text-xs text-agro-muted whitespace-nowrap">
                            {formatDateTimeEs(row.created_at)}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!current.loading && !current.error && current.items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <span className="text-xs sm:text-sm text-agro-muted">
              Cursor independiente ({activeTab}) · Página {current.pageIndex + 1}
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
