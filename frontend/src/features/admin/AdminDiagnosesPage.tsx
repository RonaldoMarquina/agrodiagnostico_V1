import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminDiagnosisItem, DiagnosisStatus } from '../../shared/api/types';
import { formatDateTimeEs, formatShortDiagnosisRef } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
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

const QUICK_STATUS_PILLS: { value: 'ALL' | DiagnosisStatus; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'COMPLETADO', label: 'Completado' },
  { value: 'NO_CONCLUYENTE', label: 'No concluyente' },
  { value: 'PROCESANDO', label: 'Procesando' },
  { value: 'FALLIDO', label: 'Fallido' },
];

const REASON_LABELS: Record<string, string> = {
  LOW_CONFIDENCE: 'Baja confianza',
  UNSUPPORTED_CROP: 'Cultivo no soportado',
  UNSUPPORTED_CLASS: 'Clase no soportada',
  BAD_IMAGE: 'Imagen no válida',
  OUT_OF_DOMAIN: 'Fuera de dominio',
  INACTIVE_MODEL: 'Modelo inactivo',
  MODEL_UNAVAILABLE: 'Modelo no disponible',
};

function getReasonLabel(code: string): string | null {
  return REASON_LABELS[code] ?? null;
}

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
        const reasonCode = (item.reason_code ?? '').toLowerCase();
        const reasonLabel = item.reason_code
          ? (getReasonLabel(item.reason_code) ?? '').toLowerCase()
          : '';
        if (
          !shortRef.includes(q) &&
          !item.id.toLowerCase().includes(q) &&
          !item.owner_id.toLowerCase().includes(q) &&
          !reasonCode.includes(q) &&
          !reasonLabel.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, searchQuery, statusFilter]);

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== 'ALL';

  function handleResetFilters() {
    setSearchQuery('');
    setStatusFilter('ALL');
  }

  return (
    <section aria-labelledby="admin-diagnoses-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 id="admin-diagnoses-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
              Supervisión de diagnósticos
            </h1>
            {!loading && !error ? (
              <span className="px-3 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-bold tabular-nums">
                {items.length} {items.length === 1 ? 'registro' : 'registros'} en página
              </span>
            ) : null}
          </div>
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

      {/* Franja compacta de política de privacidad y auditoría */}
      <div className="rounded-2xl bg-gradient-to-r from-[#16291D] via-[#1B3524] to-[#122217] border border-[#2D553B] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-white shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <span className="h-9 w-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <Lock className="h-4 w-4 text-[#9CE3AE]" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-white">
              Política de privacidad y auditoría de fotografías
            </p>
            <p className="text-xs text-white/80 leading-relaxed">
              Esta tabla no descarga imágenes automáticamente. Al abrir una fotografía se registra
              un evento <code className="px-1.5 py-0.5 rounded bg-white/10 text-[#C8F3D2] font-mono text-[11px]">ADMIN_VIEW_DIAGNOSIS_IMAGE</code> en auditoría.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-[#C8F3D2] whitespace-nowrap self-start sm:self-center">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Solo metadatos
        </span>
      </div>

      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-agro-border space-y-3">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search
                className="h-4 w-4 text-agro-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="admin-diag-search" className="sr-only">
                Buscar por referencia, ID, propietario o motivo
              </label>
              <input
                id="admin-diag-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar referencia, propietario o motivo..."
                className="w-full min-h-touch pl-9 pr-9 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="h-7 w-7 rounded-lg text-agro-muted hover:text-agro-ink hover:bg-agro-bg flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 transition-colors"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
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

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="min-h-touch px-3 py-2 rounded-xl text-xs font-semibold text-agro-primary-dark hover:bg-agro-primary-soft/60 transition-colors"
                >
                  Limpiar filtros
                </button>
              ) : null}
            </div>
          </div>

          {/* Píldoras rápidas de estado */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtro rápido por estado">
            {QUICK_STATUS_PILLS.map((pill) => {
              const active = statusFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setStatusFilter(pill.value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-agro-primary text-white shadow-sm'
                      : 'bg-agro-bg text-agro-muted hover:bg-agro-primary-soft/60 hover:text-agro-primary-dark'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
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
                action={
                  hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="agro-btn-secondary rounded-xl text-sm"
                    >
                      Limpiar filtros
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6 whitespace-nowrap">Diagnóstico</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Propietario</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Estado</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Motivo</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Actualizado</th>
                      <th className="py-3.5 px-6 text-right whitespace-nowrap">Fotografía</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70 text-sm">
                    {filteredItems.map((item) => {
                      const reasonLabel = item.reason_code ? getReasonLabel(item.reason_code) : null;
                      return (
                        <tr key={item.id} className="hover:bg-agro-bg/50 transition-colors">
                          <td className="py-3.5 px-6 whitespace-nowrap">
                            <span
                              className="font-semibold text-agro-ink font-mono text-[13px]"
                              title={`ID completo: ${item.id}`}
                            >
                              {formatShortDiagnosisRef(item.id)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-muted"
                              title={`ID propietario: ${item.owner_id}`}
                            >
                              {item.owner_id.slice(0, 8)}…
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="py-3.5 px-4">
                            {item.reason_code ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {reasonLabel ? (
                                  <span className="text-xs font-medium text-agro-ink whitespace-nowrap">
                                    {reasonLabel}
                                  </span>
                                ) : null}
                                <span className="px-1.5 py-0.5 rounded bg-agro-bg border border-agro-border/80 font-mono text-[11px] text-agro-muted whitespace-nowrap">
                                  {item.reason_code}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-agro-muted">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-agro-muted whitespace-nowrap tabular-nums">
                            {formatDateTimeEs(item.updated_at)}
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedForImage(item)}
                              className="agro-btn-secondary text-xs px-3.5 py-2 rounded-xl text-agro-primary-dark border-agro-primary/30 hover:bg-agro-primary-soft/50 whitespace-nowrap"
                            >
                              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>Ver fotografía (acción auditada)</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden space-y-3">
                {filteredItems.map((item) => {
                  const reasonLabel = item.reason_code ? getReasonLabel(item.reason_code) : null;
                  return (
                    <li key={item.id} className="rounded-xl border border-agro-border p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-agro-ink font-mono text-sm">
                            {formatShortDiagnosisRef(item.id)}
                          </p>
                          <p
                            className="font-mono text-xs text-agro-muted truncate"
                            title={item.owner_id}
                          >
                            Propietario: {item.owner_id.slice(0, 8)}…
                          </p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-agro-muted">
                        <span className="tabular-nums">{formatDateTimeEs(item.updated_at)}</span>
                        {item.reason_code ? (
                          <span className="font-medium text-agro-ink">
                            {reasonLabel ? `${reasonLabel} · ` : ''}
                            <span className="font-mono text-[11px] text-agro-muted">
                              {item.reason_code}
                            </span>
                          </span>
                        ) : null}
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
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {!loading && !error && items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex flex-wrap items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-agro-muted">
              <span className="font-medium text-agro-ink">Página {pageIndex + 1}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {hasActiveFilters
                  ? `Mostrando ${filteredItems.length} de ${items.length} en esta página`
                  : `${items.length} ${items.length === 1 ? 'registro' : 'registros'} en esta página`}
              </span>
            </div>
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

      {/* Visor modal auditado: se monta solo al abrir y revoca el Object URL al cerrarse */}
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
              <p className="leading-relaxed">
                <strong>Acceso auditado:</strong> la apertura de esta fotografía quedó registrada en
                auditoría bajo el evento{' '}
                <code className="px-1.5 py-0.5 rounded bg-white/70 font-mono text-[11px] font-semibold">
                  ADMIN_VIEW_DIAGNOSIS_IMAGE
                </code>
                . El objeto temporal en memoria se revocará automáticamente al cerrar esta ventana.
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

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-agro-muted pt-1">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <ShieldCheck className="h-4 w-4 text-agro-primary shrink-0" aria-hidden="true" />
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
