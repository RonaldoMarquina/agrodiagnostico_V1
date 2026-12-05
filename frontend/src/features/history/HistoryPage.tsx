import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  Leaf,
  RefreshCw,
  Search,
  ShieldAlert,
  Sprout,
  X,
  XCircle,
} from 'lucide-react';
import heroPotatoField from '../../assets/hero-potato-field.webp';
import { createDiagnosesApi } from '../../shared/api/endpoints/diagnoses';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { CropCode, DiagnosisStatus, DiagnosisSummary } from '../../shared/api/types';
import { formatDateTimeEs, formatShortDiagnosisRef } from '../../shared/lib/formatters';
import {
  CLASS_LABELS,
  CROP_LABELS,
  explainInconclusiveReason,
} from '../../shared/messages/diagnosisLabels';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';
import { StatusBadge } from '../../shared/ui/StatusBadge';

type StatusFilterValue = 'ALL' | 'IN_PROGRESS' | DiagnosisStatus;

const STATUS_OPTIONS: { value: StatusFilterValue; label: string }[] = [
  { value: 'ALL', label: 'Todos los estados' },
  { value: 'COMPLETADO', label: 'Completado' },
  { value: 'NO_CONCLUYENTE', label: 'No concluyente' },
  { value: 'IN_PROGRESS', label: 'En curso (pendiente / procesando)' },
  { value: 'PROCESANDO', label: 'Procesando' },
  { value: 'PENDIENTE', label: 'Pendiente' },
  { value: 'FALLIDO', label: 'Fallido' },
  { value: 'CANCELADO', label: 'Cancelado' },
];

const QUICK_STATUS_PILLS: { value: StatusFilterValue; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'COMPLETADO', label: 'Completado' },
  { value: 'NO_CONCLUYENTE', label: 'No concluyente' },
  { value: 'IN_PROGRESS', label: 'En curso' },
];

const CROP_OPTIONS: { value: 'ALL' | CropCode; label: string }[] = [
  { value: 'ALL', label: 'Todos los cultivos' },
  { value: 'POTATO', label: 'Papa (disponible)' },
  { value: 'MAIZE', label: 'Maíz (próximamente)' },
];

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

function getFallbackCropLabel(status: DiagnosisStatus): string {
  if (status === 'PENDIENTE' || status === 'PROCESANDO') return 'En análisis';
  if (status === 'NO_CONCLUYENTE') return 'Sin clasificar';
  return '—';
}

function describeHistoryItem(item: DiagnosisSummary): {
  title: string;
  confidenceLabel: string | null;
  tone: 'healthy' | 'disease' | 'warn' | 'info' | 'error' | 'muted';
} {
  if (item.status === 'COMPLETADO') {
    const classInfo = item.class_code ? CLASS_LABELS[item.class_code] : null;
    const confidenceLabel =
      typeof item.confidence === 'number' && Number.isFinite(item.confidence)
        ? `${Math.round(item.confidence * 100)}% confianza`
        : null;
    return {
      title: classInfo ? classInfo.title : 'Evaluación foliar completada',
      confidenceLabel,
      tone: classInfo?.isHealthy ? 'healthy' : 'disease',
    };
  }
  if (item.status === 'NO_CONCLUYENTE') {
    return {
      title: explainInconclusiveReason(item.reason_code).title,
      confidenceLabel: null,
      tone: 'warn',
    };
  }
  if (item.status === 'PENDIENTE' || item.status === 'PROCESANDO') {
    return {
      title: 'Evaluando fotografía de hoja',
      confidenceLabel: null,
      tone: 'info',
    };
  }
  if (item.status === 'FALLIDO') {
    return {
      title: 'No se pudo completar el análisis',
      confidenceLabel: null,
      tone: 'error',
    };
  }
  return {
    title: 'Solicitud cancelada',
    confidenceLabel: null,
    tone: 'muted',
  };
}

function HistoryRowIcon({ tone }: { tone: ReturnType<typeof describeHistoryItem>['tone'] }) {
  if (tone === 'healthy') {
    return (
      <span className="h-10 w-10 rounded-xl bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
        <Leaf className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }
  if (tone === 'disease') {
    return (
      <span className="h-10 w-10 rounded-xl bg-[#ECF6ED] border border-agro-primary/20 text-agro-primary-dark flex items-center justify-center shrink-0">
        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }
  if (tone === 'warn') {
    return (
      <span className="h-10 w-10 rounded-xl bg-agro-warn-bg text-agro-warn flex items-center justify-center shrink-0">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }
  if (tone === 'info') {
    return (
      <span className="h-10 w-10 rounded-xl bg-agro-info-bg text-agro-info flex items-center justify-center shrink-0">
        <Clock className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }
  if (tone === 'error') {
    return (
      <span className="h-10 w-10 rounded-xl bg-agro-error-bg text-agro-error flex items-center justify-center shrink-0">
        <XCircle className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="h-10 w-10 rounded-xl bg-agro-bg border border-agro-border text-agro-muted flex items-center justify-center shrink-0">
      <Clock className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

export function HistoryPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createDiagnosesApi(client), [client]);

  const [limit, setLimit] = useState<number>(20);
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);

  const [items, setItems] = useState<DiagnosisSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('ALL');
  const [cropFilter, setCropFilter] = useState<'ALL' | CropCode>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const activeCursor = cursorStack[pageIndex] ?? null;

  const loadPage = useCallback(
    async (cursorValue: string | null, pageLimit: number) => {
      setLoading(true);
      setError(null);
      try {
        const response = await api.listDiagnoses({
          limit: pageLimit,
          cursor: cursorValue,
        });
        setItems(response.items);
        setNextCursor(response.next_cursor);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError(
            resolveUserError(
              {
                status: err.status,
                code: err.code,
                correlationId: err.correlationId,
                retryAfterSeconds: err.retryAfterSeconds,
                isNetworkError: err.isNetworkError,
              },
              'diagnosis',
            ),
          );
        } else {
          setError(resolveUserError({ isNetworkError: true }, 'diagnosis'));
        }
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    void loadPage(activeCursor, limit);
  }, [loadPage, activeCursor, limit]);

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

  function handleLimitChange(newLimit: number) {
    setLimit(newLimit);
    setCursorStack([null]);
    setPageIndex(0);
  }

  function clearFilters() {
    setStatusFilter('ALL');
    setCropFilter('ALL');
    setSearchQuery('');
  }

  const hasCropMetadata = useMemo(() => items.some((item) => Boolean(item.crop_code)), [items]);

  const pageStats = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let inconclusive = 0;
    for (const item of items) {
      if (item.status === 'COMPLETADO') completed += 1;
      else if (item.status === 'PENDIENTE' || item.status === 'PROCESANDO') inProgress += 1;
      else if (item.status === 'NO_CONCLUYENTE') inconclusive += 1;
    }
    return {
      total: items.length,
      completed,
      inProgress,
      inconclusive,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'IN_PROGRESS') {
        if (item.status !== 'PENDIENTE' && item.status !== 'PROCESANDO') {
          return false;
        }
      } else if (statusFilter !== 'ALL' && item.status !== statusFilter) {
        return false;
      }
      if (cropFilter !== 'ALL' && item.crop_code !== cropFilter) {
        return false;
      }
      if (q) {
        const ref = formatShortDiagnosisRef(item.id).toLowerCase();
        const title = describeHistoryItem(item).title.toLowerCase();
        const cropLabel = item.crop_code ? (CROP_LABELS[item.crop_code] ?? '').toLowerCase() : '';
        if (
          !ref.includes(q) &&
          !item.id.toLowerCase().includes(q) &&
          !title.includes(q) &&
          !cropLabel.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, statusFilter, cropFilter, searchQuery]);

  const activeFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (cropFilter !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  return (
    <section aria-labelledby="history-heading" className="space-y-6">
      {/* Cabecera fotográfica de campo coherente con /inicio y /diagnosticos/nuevo */}
      <div className="relative overflow-hidden rounded-[24px] bg-[#13261A] text-white border border-[#2A4E36] shadow-md px-6 py-5 sm:px-7 sm:py-6">
        <img
          src={heroPotatoField}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-40 scale-[1.02]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F2216]/95 via-[#132B1C]/88 to-[#163320]/62"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -bottom-10 h-40 w-40 rounded-full bg-[#F2C96B]/15 blur-3xl"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9CE3AE]">
              <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Registro fitosanitario de tu cuenta</span>
            </p>
            <h1
              id="history-heading"
              className="text-2xl sm:text-[30px] font-bold tracking-tight text-white leading-tight"
            >
              Historial de diagnósticos
            </h1>
            <p className="text-sm text-white/80 max-w-xl">
              Consulta tus evaluaciones anteriores ordenadas de la más reciente a la más antigua.
            </p>
          </div>

          <Link
            to="/diagnosticos/nuevo"
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 rounded-full bg-white text-[#14291B] hover:bg-[#EAF5EC] text-sm font-bold shadow-md transition-colors shrink-0 self-start md:self-center"
          >
            <Camera className="h-4 w-4 text-[#2E7D32]" aria-hidden="true" />
            <span>Nuevo diagnóstico</span>
          </Link>
        </div>
      </div>

      {/* Tira compacta de resumen real de la página actual */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-agro-muted">En esta página</p>
            <p className="text-2xl font-extrabold text-agro-ink tabular-nums mt-0.5">
              {loading || error ? '—' : pageStats.total}
            </p>
          </div>
          <span className="h-10 w-10 rounded-xl bg-agro-bg text-agro-ink flex items-center justify-center shrink-0">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-agro-muted">Completados</p>
            <p className="text-2xl font-extrabold text-agro-primary-dark tabular-nums mt-0.5">
              {loading || error ? '—' : pageStats.completed}
            </p>
          </div>
          <span className="h-10 w-10 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-agro-muted">En curso</p>
            <p className="text-2xl font-extrabold text-agro-info tabular-nums mt-0.5">
              {loading || error ? '—' : pageStats.inProgress}
            </p>
          </div>
          <span className="h-10 w-10 rounded-xl bg-agro-info-bg text-agro-info flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-agro-muted">No concluyentes</p>
            <p className="text-2xl font-extrabold text-agro-warn tabular-nums mt-0.5">
              {loading || error ? '—' : pageStats.inconclusive}
            </p>
          </div>
          <span className="h-10 w-10 rounded-xl bg-agro-warn-bg text-agro-warn flex items-center justify-center shrink-0">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
      </div>

      {/* Superficie principal con filtros y resultados legibles */}
      <div className="rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        {/* Barra de filtros rápidos, búsqueda y opciones */}
        <div className="p-4 sm:px-6 border-b border-agro-border space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filtros rápidos por estado"
                className="flex flex-wrap items-center gap-1.5"
              >
                {QUICK_STATUS_PILLS.map((pill) => {
                  const selected = statusFilter === pill.value;
                  return (
                    <button
                      key={pill.value}
                      type="button"
                      onClick={() => setStatusFilter(pill.value)}
                      aria-pressed={selected}
                      className={`min-h-touch px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#16291D] text-white border-[#16291D] shadow-sm'
                          : 'bg-agro-bg/70 text-agro-ink border-agro-border hover:bg-agro-primary-soft/50'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setFiltersOpen((prev) => !prev)}
                aria-expanded={filtersOpen}
                className={`inline-flex items-center gap-2 min-h-touch px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors ${
                  filtersOpen || activeFilterCount > 0
                    ? 'border-agro-primary bg-agro-primary-soft/70 text-agro-primary-dark'
                    : 'border-agro-border bg-agro-surface text-agro-ink hover:bg-agro-bg'
                }`}
              >
                <Filter className="h-4 w-4" aria-hidden="true" />
                <span>Filtros</span>
                {activeFilterCount > 0 ? (
                  <span className="px-1.5 py-0.5 rounded-full bg-agro-primary text-white text-xs font-bold leading-none">
                    {activeFilterCount}
                  </span>
                ) : null}
              </button>

              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 min-h-touch px-2.5 text-xs sm:text-sm font-medium text-agro-primary-dark hover:underline"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Limpiar filtros</span>
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-64">
                <Search
                  className="h-4 w-4 text-agro-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <label htmlFor="history-search" className="sr-only">
                  Buscar por hallazgo, cultivo o referencia
                </label>
                <input
                  id="history-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar hallazgo o ref. (AG-...)"
                  className="w-full min-h-touch pl-9 pr-3 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
                />
              </div>

              <button
                type="button"
                onClick={() => void loadPage(activeCursor, limit)}
                disabled={loading}
                aria-label="Actualizar historial"
                className="agro-btn-secondary text-sm px-3.5 rounded-xl"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">Actualizar</span>
              </button>
            </div>
          </div>

          {/* Panel desplegable de filtros avanzados */}
          {filtersOpen ? (
            <div className="pt-3 border-t border-agro-border/70 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="filter-status" className="block text-xs font-semibold text-agro-muted">
                  Estado
                </label>
                <select
                  id="filter-status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilterValue)}
                  className="agro-input text-sm py-2"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="filter-crop" className="block text-xs font-semibold text-agro-muted">
                  Cultivo
                </label>
                <select
                  id="filter-crop"
                  value={cropFilter}
                  onChange={(e) => setCropFilter(e.target.value as 'ALL' | CropCode)}
                  className="agro-input text-sm py-2"
                >
                  {CROP_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="filter-limit" className="block text-xs font-semibold text-agro-muted">
                  Registros por página
                </label>
                <select
                  id="filter-limit"
                  value={limit}
                  onChange={(e) => handleLimitChange(Number(e.target.value))}
                  className="agro-input text-sm py-2"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} por página
                    </option>
                  ))}
                </select>
              </div>

              {cropFilter !== 'ALL' && !hasCropMetadata && items.length > 0 ? (
                <p className="sm:col-span-3 text-xs text-agro-muted">
                  El resumen del historial muestra identificador, estado y fecha; abre cada
                  diagnóstico para consultar el cultivo y la evaluación completa.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Contenido en los 4 estados obligatorios */}
        <div className="p-4 sm:p-5">
          {loading ? (
            <LoadingState label="Cargando historial de diagnósticos..." />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void loadPage(activeCursor, limit)} />
          ) : items.length === 0 ? (
            <EmptyState
              title="Todavía no tienes diagnósticos registrados"
              description="Cuando envíes fotografías de hojas de papa, aparecerán listadas aquí con su estado y fecha."
              action={
                <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Crear mi primer diagnóstico</span>
                </Link>
              }
            />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              title="Sin coincidencias en esta página"
              description="Ningún diagnóstico de esta página coincide con los filtros seleccionados."
              action={
                <button
                  type="button"
                  onClick={clearFilters}
                  className="agro-btn-secondary rounded-full"
                >
                  Limpiar filtros
                </button>
              }
            />
          ) : (
            <ul className="space-y-2.5">
              {filteredItems.map((item) => {
                const desc = describeHistoryItem(item);
                return (
                  <li key={item.id}>
                    <Link
                      to={`/diagnosticos/${encodeURIComponent(item.id)}`}
                      title={`ID completo: ${item.id}`}
                      className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-agro-border/80 bg-agro-surface hover:bg-agro-bg/60 hover:border-agro-primary/45 px-4 py-3.5 transition-all"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <HistoryRowIcon tone={desc.tone} />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm sm:text-[15px] font-bold text-agro-ink group-hover:text-agro-primary-dark transition-colors truncate">
                              {desc.title}
                            </p>
                            <span className="px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-[11px] font-semibold text-agro-muted">
                              {formatShortDiagnosisRef(item.id)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-agro-muted">
                            {item.crop_code ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-agro-primary-soft/75 text-agro-primary-dark font-semibold">
                                <Sprout className="h-3 w-3" aria-hidden="true" />
                                {CROP_LABELS[item.crop_code]}
                              </span>
                            ) : (
                              <span>{getFallbackCropLabel(item.status)}</span>
                            )}
                            {desc.confidenceLabel ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-agro-ink">
                                  {desc.confidenceLabel}
                                </span>
                              </>
                            ) : null}
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{formatDateTimeEs(item.created_at)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-[54px] sm:pl-0">
                        <StatusBadge status={item.status} />
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-agro-primary-dark group-hover:underline whitespace-nowrap">
                          <span>Ver detalle</span>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Paginación keyset por cursor */}
        {!loading && !error && items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex flex-wrap items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <p className="text-xs sm:text-sm text-agro-muted">
              Mostrando <strong className="text-agro-ink">{filteredItems.length}</strong> de{' '}
              <strong className="text-agro-ink">{items.length}</strong> registros · Página{' '}
              <strong className="text-agro-ink">{pageIndex + 1}</strong>
            </p>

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
    </section>
  );
}

export default HistoryPage;
