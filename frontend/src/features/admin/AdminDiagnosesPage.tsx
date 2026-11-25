import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminDiagnosisItem, DiagnosisStatus } from '../../shared/api/types';
import { formatDateTimeEs, formatShortDiagnosisRef } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthenticatedImage } from '../../shared/ui/AuthenticatedImage';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';
import { StatusBadge } from '../../shared/ui/StatusBadge';

const STATUS_FILTERS: { value: 'ALL' | DiagnosisStatus; label: string }[] = [
  { value: 'ALL', label: 'Todos los estados' },
  { value: 'COMPLETADO', label: 'Completado' },
  { value: 'NO_CONCLUYENTE', label: 'No concluyente' },
  { value: 'PROCESANDO', label: 'Procesando' },
  { value: 'PENDIENTE', label: 'Pendiente' },
  { value: 'FALLIDO', label: 'Fallido' },
  { value: 'CANCELADO', label: 'Cancelado' },
];

export function AdminDiagnosesPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [items, setItems] = useState<AdminDiagnosisItem[]>([]);
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DiagnosisStatus>('ALL');

  // Visor explícito auditado (D-19): únicamente se monta tras clic explícito
  const [selectedForImage, setSelectedForImage] = useState<AdminDiagnosisItem | null>(null);

  const activeCursor = cursorStack[pageIndex] ?? null;

  const loadPage = useCallback(
    async (cursorValue: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const page = await api.listDiagnoses({ limit: 20, cursor: cursorValue });
        setItems(page.items);
        setNextCursor(page.next_cursor);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError(
            resolveUserError(
              {
                status: err.status,
                code: err.code,
                correlationId: err.correlationId,
                isNetworkError: err.isNetworkError,
              },
              'generic',
            ),
          );
        } else {
          setError(resolveUserError({ isNetworkError: true }, 'generic'));
        }
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    void loadPage(activeCursor);
  }, [loadPage, activeCursor]);

  function handleNextPage() {
    if (!nextCursor || loading) return;
    const nextIdx = pageIndex + 1;
    setCursorStack((prev) => {
      const updated = prev.slice(0, nextIdx);
      updated.push(nextCursor);
      return updated;
    });
    setPageIndex(nextIdx);
  }

  function handlePrevPage() {
    if (pageIndex === 0 || loading) return;
    setPageIndex((prev) => Math.max(0, prev - 1));
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const shortRef = formatShortDiagnosisRef(item.id).toLowerCase();
        if (
          !shortRef.includes(q) &&
          !item.id.toLowerCase().includes(q) &&
          !item.owner_id.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, searchQuery, statusFilter]);

  return (
    <section aria-labelledby="admin-diagnoses-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 id="admin-diagnoses-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Supervisión de diagnósticos
          </h1>
          <p className="text-sm text-agro-muted">
            Listado de solo metadatos por defecto. Las fotografías privadas solo se solicitan bajo
            acción explícita auditada.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadPage(activeCursor)}
          disabled={loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      <AlertBanner
        variant="info"
        title="Política de privacidad y auditoría (D-19)"
        message="Esta tabla no descarga fotografías automáticamente. Al abrir una fotografía se registra obligatoriamente un evento ADMIN_VIEW_DIAGNOSIS_IMAGE en auditoría."
      />

      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-agro-border flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="h-4 w-4 text-agro-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="admin-diag-search" className="sr-only">
              Buscar por referencia, ID o propietario
            </label>
            <input
              id="admin-diag-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar referencia, ID o propietario..."
              className="w-full min-h-touch pl-9 pr-3 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="admin-diag-status" className="sr-only">
              Filtrar por estado
            </label>
            <select
              id="admin-diag-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | DiagnosisStatus)}
              className="min-h-touch px-3 py-2 rounded-xl border border-agro-border bg-agro-surface text-sm text-agro-ink"
            >
              {STATUS_FILTERS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-4 sm:p-0">
          {loading ? (
            <div className="p-4 sm:p-6">
              <LoadingState label="Cargando metadatos de diagnósticos..." />
            </div>
          ) : error ? (
            <div className="p-4 sm:p-6">
              <ErrorState error={error} onRetry={() => void loadPage(activeCursor)} />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title="No hay diagnósticos para mostrar"
                description="No se encontraron registros con los criterios actuales en esta página."
              />
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6">Diagnóstico</th>
                      <th className="py-3.5 px-4">Propietario</th>
                      <th className="py-3.5 px-4">Estado</th>
                      <th className="py-3.5 px-4">Motivo</th>
                      <th className="py-3.5 px-4">Actualizado</th>
                      <th className="py-3.5 px-6 text-right">Fotografía (D-19)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70 text-sm">
                    {filteredItems.map((item) => (
                      <tr key={item.id} className="hover:bg-agro-bg/50 transition-colors">
                        <td className="py-3.5 px-6">
                          <span className="block font-semibold text-agro-ink">
                            {formatShortDiagnosisRef(item.id)}
                          </span>
                          <span className="block font-mono text-xs text-agro-muted truncate max-w-[220px]">
                            {item.id}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-agro-muted">
                          {item.owner_id.slice(0, 8)}…
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-agro-muted">
                          {item.reason_code ?? '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-agro-muted">
                          {formatDateTimeEs(item.updated_at)}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedForImage(item)}
                            className="agro-btn-secondary text-xs px-3.5 py-2 rounded-xl text-agro-primary-dark border-agro-primary/30 hover:bg-agro-primary-soft/50"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            <span>Ver fotografía (acción auditada)</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden space-y-3">
                {filteredItems.map((item) => (
                  <li key={item.id} className="rounded-xl border border-agro-border p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-agro-ink">
                          {formatShortDiagnosisRef(item.id)}
                        </p>
                        <p className="font-mono text-xs text-agro-muted truncate">
                          Propietario: {item.owner_id.slice(0, 8)}…
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-agro-muted">
                      <span>{formatDateTimeEs(item.updated_at)}</span>
                      <span>{item.reason_code ?? ''}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedForImage(item)}
                      className="agro-btn-secondary w-full text-xs rounded-xl text-agro-primary-dark border-agro-primary/30"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      <span>Ver fotografía (acción auditada)</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {!loading && !error && items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <span className="text-xs sm:text-sm text-agro-muted">Página {pageIndex + 1}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevPage}
                disabled={pageIndex === 0 || loading}
                className="agro-btn-secondary text-sm px-3 rounded-xl"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={handleNextPage}
                disabled={!nextCursor || loading}
                className="agro-btn-secondary text-sm px-3 rounded-xl"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Visor modal auditado D-19: se monta solo al abrir y revoca el Object URL al cerrarse */}
      <AccessibleModal
        open={Boolean(selectedForImage)}
        title={
          selectedForImage
            ? `Fotografía auditada · ${formatShortDiagnosisRef(selectedForImage.id)}`
            : 'Fotografía auditada'
        }
        onClose={() => setSelectedForImage(null)}
      >
        {selectedForImage ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-agro-warn/40 bg-agro-warn-bg p-3.5 flex items-start gap-2.5 text-xs text-agro-warn">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                <strong>Acceso auditado (D-19):</strong> la apertura de esta fotografía quedó
                registrada en auditoría (`ADMIN_VIEW_DIAGNOSIS_IMAGE`). El objeto temporal en
                memoria se revocará al cerrar esta ventana.
              </p>
            </div>

            <div className="rounded-xl overflow-hidden border border-agro-border bg-agro-bg">
              <AuthenticatedImage
                path={`/api/v1/admin/diagnoses/${encodeURIComponent(selectedForImage.id)}/image`}
                alt={`Fotografía auditada del diagnóstico ${formatShortDiagnosisRef(selectedForImage.id)}`}
                className="w-full max-h-[380px] object-contain"
                client={client}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-agro-muted pt-1">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                <span>ID: {selectedForImage.id}</span>
              </span>
              <StatusBadge status={selectedForImage.status} />
            </div>
          </div>
        ) : null}
      </AccessibleModal>
    </section>
  );
}

export default AdminDiagnosesPage;
