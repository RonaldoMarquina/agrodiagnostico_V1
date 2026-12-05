import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { z } from 'zod';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { CatalogRecommendationItem, ClassCode } from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { CLASS_LABELS } from '../../shared/messages/diagnosisLabels';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

const PROBLEM_CODES: ClassCode[] = [
  'POTATO_HEALTHY',
  'POTATO_EARLY_BLIGHT',
  'POTATO_LATE_BLIGHT',
  'MAIZE_HEALTHY',
  'MAIZE_COMMON_RUST',
  'MAIZE_LEAF_BLIGHT',
  'MAIZE_GRAY_LEAF_SPOT',
];

function getConditionLabel(code: ClassCode): string {
  return CLASS_LABELS[code]?.title ?? code;
}

function splitNonEmptyLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

const recommendationSchema = z.object({
  problem_code: z.enum([
    'POTATO_HEALTHY',
    'POTATO_EARLY_BLIGHT',
    'POTATO_LATE_BLIGHT',
    'MAIZE_HEALTHY',
    'MAIZE_COMMON_RUST',
    'MAIZE_LEAF_BLIGHT',
    'MAIZE_GRAY_LEAF_SPOT',
  ]),
  title: z.string().trim().min(3, 'Ingresa un título (mínimo 3 caracteres).').max(200),
  summary: z.string().trim().min(5, 'Ingresa un resumen técnico claro.').max(1000),
  cultural_practices: z.array(z.string().min(1).max(500)).max(20),
  biological_control: z.array(z.string().min(1).max(500)).max(20),
  preventive_measures: z.array(z.string().min(1).max(500)).max(20),
  source_refs: z
    .array(z.string().min(1).max(300))
    .min(1, 'Debes ingresar al menos una fuente o cita bibliográfica verificada.')
    .max(20),
  review_reference: z
    .string()
    .trim()
    .min(2, 'Ingresa la referencia del acta o revisión técnica.')
    .max(200),
  reviewed_by: z
    .string()
    .trim()
    .min(2, 'Ingresa el nombre del profesional o comité revisor.')
    .max(100),
  reviewed_at: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/,
      'Usa una fecha UTC válida (ejemplo: 2026-11-24T12:00:00Z).',
    ),
  active: z.boolean(),
});

function formatListValue(value: string | string[]): string[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  return value ? [value] : [];
}

export function AdminRecommendationsPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [problemFilter, setProblemFilter] = useState<'ALL' | ClassCode>('ALL');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [items, setItems] = useState<CatalogRecommendationItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ResolvedUserError | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Modal Nueva versión
  const [createOpen, setCreateOpen] = useState(false);
  const [problemCode, setProblemCode] = useState<ClassCode>('POTATO_EARLY_BLIGHT');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [culturalText, setCulturalText] = useState('');
  const [bioText, setBioText] = useState('');
  const [preventiveText, setPreventiveText] = useState('');
  const [sourcesText, setSourcesText] = useState('');
  const [reviewRef, setReviewRef] = useState('');
  const [reviewedBy, setReviewedBy] = useState('');
  const [reviewedAt, setReviewedAt] = useState(() =>
    new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  );
  const [activeFlag, setActiveFlag] = useState(true);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const loadRecommendations = useCallback(
    async (filterValue: 'ALL' | ClassCode) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.listAdminRecommendations(
          filterValue === 'ALL' ? undefined : filterValue,
        );
        setItems(res.items);
        setSelectedId((prev) =>
          prev && res.items.some((r) => r.id === prev) ? prev : (res.items[0]?.id ?? null),
        );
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
    void loadRecommendations(problemFilter);
  }, [loadRecommendations, problemFilter]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormErrors({});
    setActionError(null);
    setActionSuccess(null);

    const parsed = recommendationSchema.safeParse({
      problem_code: problemCode,
      title,
      summary,
      cultural_practices: splitNonEmptyLines(culturalText),
      biological_control: splitNonEmptyLines(bioText),
      preventive_measures: splitNonEmptyLines(preventiveText),
      source_refs: splitNonEmptyLines(sourcesText),
      review_reference: reviewRef,
      reviewed_by: reviewedBy,
      reviewed_at: reviewedAt.trim(),
      active: activeFlag,
    });

    if (!parsed.success) {
      const nextErrs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'general');
        if (!nextErrs[key]) nextErrs[key] = issue.message;
      }
      setFormErrors(nextErrs);
      return;
    }

    setSaving(true);
    try {
      const created = await api.createAdminRecommendation(parsed.data);
      setItems((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setCreateOpen(false);
      setTitle('');
      setSummary('');
      setCulturalText('');
      setBioText('');
      setPreventiveText('');
      setSourcesText('');
      setReviewRef('');
      setReviewedBy('');
      setActionSuccess(
        `Recomendación v${created.version} para ${created.problem_code} publicada con citas verificadas.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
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
        setActionError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(item: CatalogRecommendationItem) {
    setTogglingId(item.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await api.patchAdminRecommendation(item.id, { active: !item.active });
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setActionSuccess(
        `Recomendación v${updated.version} actualizada a ${updated.active ? 'Activa' : 'Inactiva'}.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            { status: err.status, code: err.code, correlationId: err.correlationId },
            'generic',
          ),
        );
      }
    } finally {
      setTogglingId(null);
    }
  }

  const visibleItems = useMemo(() => {
    if (activeFilter === 'ALL') return items;
    return items.filter((item) => (activeFilter === 'ACTIVE' ? item.active : !item.active));
  }, [items, activeFilter]);

  const activeByCode = useMemo(() => {
    const map = new Map<ClassCode, CatalogRecommendationItem>();
    for (const item of items) {
      if (item.active && !map.has(item.problem_code)) {
        map.set(item.problem_code, item);
      }
    }
    return map;
  }, [items]);

  const missingActiveCodes = useMemo(
    () => PROBLEM_CODES.filter((code) => !activeByCode.has(code)),
    [activeByCode],
  );

  const selected =
    visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0] ?? null;

  function openCreateForCondition(code?: ClassCode) {
    setFormErrors({});
    if (code) {
      setProblemCode(code);
    } else if (problemFilter !== 'ALL') {
      setProblemCode(problemFilter);
    }
    setReviewedAt(new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
    setCreateOpen(true);
  }

  return (
    <section aria-labelledby="admin-recs-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-3">
            <h1 id="admin-recs-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
              Recomendaciones versionadas
            </h1>
            {!loading && !error ? (
              <>
                <span className="px-3 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-bold tabular-nums">
                  {items.length} {items.length === 1 ? 'versión' : 'versiones'}
                </span>
                {problemFilter === 'ALL' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-agro-surface border border-agro-border text-xs font-semibold text-agro-ink tabular-nums">
                    <CheckCircle2 className="h-3.5 w-3.5 text-agro-primary" aria-hidden="true" />
                    Cobertura: {activeByCode.size}/{PROBLEM_CODES.length} activas
                  </span>
                ) : null}
              </>
            ) : null}
          </div>
          <p className="text-sm text-agro-muted">
            Publicación controlada de guías agronómicas con trazabilidad de fuentes y revisión
            humana.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void loadRecommendations(problemFilter)}
            disabled={loading}
            className="agro-btn-secondary rounded-xl text-sm px-3.5 whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateForCondition()}
            className="agro-btn-primary rounded-full text-sm whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nueva recomendación</span>
          </button>
        </div>
      </div>

      {/* Aviso compacto de condiciones aún sin guía activa */}
      {!loading && !error && problemFilter === 'ALL' && visibleItems.length > 0 && missingActiveCodes.length > 0 ? (
        <div className="rounded-xl bg-agro-surface border border-agro-border px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <span className="font-semibold text-agro-ink">
            Sin guía activa ({missingActiveCodes.length}):
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {missingActiveCodes.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => openCreateForCondition(code)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-agro-primary/30 bg-agro-primary-soft/35 text-agro-primary-dark hover:bg-agro-primary-soft font-semibold transition-colors"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>{getConditionLabel(code)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {actionSuccess ? <AlertBanner variant="success" message={actionSuccess} /> : null}
      {actionError ? (
        <AlertBanner
          variant="error"
          title={actionError.title}
          message={actionError.message}
          correlationId={actionError.correlationId}
        />
      ) : null}

      {/* Barra de filtros unificada */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-4 py-3.5 sm:px-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="rec-problem-filter" className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
            Condición
          </label>
          <select
            id="rec-problem-filter"
            value={problemFilter}
            onChange={(e) => setProblemFilter(e.target.value as 'ALL' | ClassCode)}
            className="min-h-touch px-3.5 py-2 rounded-xl border border-agro-border bg-agro-bg/50 text-sm text-agro-ink focus:bg-agro-surface focus:border-agro-primary"
          >
            <option value="ALL">Todas las condiciones</option>
            {PROBLEM_CODES.map((code) => (
              <option key={code} value={code}>
                {getConditionLabel(code)} ({code})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1 rounded-xl bg-agro-bg p-1 border border-agro-border/70"
            role="group"
            aria-label="Filtrar recomendaciones por estado"
          >
            {(
              [
                { value: 'ALL', label: 'Todas' },
                { value: 'ACTIVE', label: 'Activas' },
                { value: 'INACTIVE', label: 'Inactivas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setActiveFilter(opt.value)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  activeFilter === opt.value
                    ? 'bg-agro-surface text-agro-primary-dark shadow-sm'
                    : 'text-agro-muted hover:text-agro-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {problemFilter !== 'ALL' || activeFilter !== 'ALL' ? (
            <button
              type="button"
              onClick={() => {
                setProblemFilter('ALL');
                setActiveFilter('ALL');
              }}
              className="min-h-touch px-2.5 py-1.5 rounded-xl text-xs font-semibold text-agro-primary-dark hover:bg-agro-primary-soft/60 transition-colors"
            >
              Limpiar
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Cargando recomendaciones del catálogo..." />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void loadRecommendations(problemFilter)} />
      ) : visibleItems.length === 0 ? (
        <div className="space-y-5">
          <EmptyState
            title="Sin recomendaciones registradas"
            description="Crea la primera versión revisada con citas bibliográficas válidas para publicarla en los diagnósticos."
            action={
              <button
                type="button"
                onClick={() => openCreateForCondition()}
                className="agro-btn-primary rounded-full"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Nueva recomendación</span>
              </button>
            }
          />

          {/* Panel de cobertura por condición del catálogo */}
          {problemFilter === 'ALL' && activeFilter === 'ALL' ? (
            <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-agro-ink">
                    Cobertura editorial del catálogo ({activeByCode.size} de {PROBLEM_CODES.length})
                  </h2>
                  <p className="text-xs text-agro-muted">
                    Selecciona cualquier condición pendiente para redactar y publicar su primera guía
                    revisada.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {PROBLEM_CODES.map((code) => {
                  const activeRec = activeByCode.get(code);
                  return (
                    <div
                      key={code}
                      className="rounded-xl border border-agro-border/80 bg-agro-bg/35 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-agro-ink truncate" title={getConditionLabel(code)}>
                          {getConditionLabel(code)}
                        </p>
                        <p className="font-mono text-[11px] text-agro-muted truncate">{code}</p>
                      </div>
                      {activeRec ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-agro-primary-soft text-agro-primary-dark text-[11px] font-semibold shrink-0">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          v{activeRec.version}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCreateForCondition(code)}
                          className="px-2.5 py-1.5 rounded-lg border border-agro-primary/30 bg-agro-surface text-agro-primary-dark hover:bg-agro-primary-soft/60 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                        >
                          Crear guía
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Lista de versiones (izquierda) */}
          <div className="lg:col-span-5 space-y-2.5">
            {visibleItems.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <article
                  key={item.id}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isSelected
                      ? 'border-agro-primary bg-agro-primary-soft/30 shadow-sm'
                      : 'border-agro-border bg-agro-surface hover:bg-agro-bg/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="w-full text-left space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-agro-primary-dark truncate">
                        {getConditionLabel(item.problem_code)} · v{item.version}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          item.active
                            ? 'bg-agro-primary-soft text-agro-primary-dark'
                            : 'bg-agro-bg text-agro-muted border border-agro-border'
                        }`}
                      >
                        {item.active ? 'Activa' : 'Inactiva'}
                      </span>
                    </div>
                    <p className="font-semibold text-agro-ink text-sm">{item.title}</p>
                    <p className="text-xs text-agro-muted line-clamp-2">{item.summary}</p>
                    <p className="font-mono text-[11px] text-agro-muted/85">{item.problem_code}</p>
                  </button>
                </article>
              );
            })}
          </div>

          {/* Vista previa editorial en texto plano (derecha, estilo CMS) */}
          <article className="lg:col-span-7 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
            {selected ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agro-border pb-4">
                  <div className="space-y-1">
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-agro-primary-dark">
                      <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {getConditionLabel(selected.problem_code)} · v{selected.version}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-agro-bg border border-agro-border font-mono text-[11px] text-agro-muted">
                        {selected.problem_code}
                      </span>
                    </span>
                    <h2 className="text-xl font-bold text-agro-ink">{selected.title}</h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleToggleActive(selected)}
                    disabled={togglingId === selected.id}
                    className="agro-btn-secondary text-xs px-3.5 py-2 rounded-xl whitespace-nowrap"
                  >
                    {togglingId === selected.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : selected.active ? (
                      'Desactivar versión'
                    ) : (
                      'Activar versión'
                    )}
                  </button>
                </div>

                <p className="text-sm text-agro-ink leading-relaxed">{selected.summary}</p>

                {[
                  { label: 'Prácticas culturales', values: formatListValue(selected.cultural_practices) },
                  { label: 'Control biológico', values: formatListValue(selected.biological_control) },
                  { label: 'Medidas preventivas', values: formatListValue(selected.preventive_measures) },
                ].map((section) =>
                  section.values.length > 0 ? (
                    <div key={section.label} className="space-y-1.5">
                      <h3 className="text-sm font-bold text-agro-ink">{section.label}</h3>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-agro-muted">
                        {section.values.map((entry, idx) => (
                          <li key={`${section.label}-${idx}`}>{entry}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null,
                )}

                <div className="rounded-xl bg-agro-bg/70 border border-agro-border p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-agro-muted flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                    <span>Evidencia de revisión y citas</span>
                  </h3>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-agro-ink">
                    {selected.source_refs.map((src, idx) => (
                      <li key={`${idx}-${src}`}>{src}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-agro-muted pt-1">
                    Revisado por <strong className="text-agro-ink">{selected.reviewed_by}</strong> ·
                    Ref. <span className="font-mono">{selected.review_reference}</span> ·{' '}
                    {formatDateTimeEs(selected.reviewed_at)}
                  </p>
                </div>
              </>
            ) : null}
          </article>
        </div>
      )}

      {/* Modal Nueva recomendación con validación obligatoria de citas */}
      <AccessibleModal
        open={createOpen}
        title="Nueva versión de recomendación"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} noValidate className="space-y-3.5 text-sm">
          <div className="rounded-xl bg-agro-primary-soft/45 border border-agro-primary/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-agro-ink">
            <ShieldCheck className="h-4 w-4 text-agro-primary shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Toda versión exige <strong>fuentes bibliográficas verificables</strong> y{' '}
              <strong>revisión humana</strong>. No incluyas dosis ni tratamientos químicos sin
              respaldo aprobado.
            </p>
          </div>
          <div className="space-y-1">
            <label htmlFor="rec-problem-code" className="block font-semibold text-agro-ink">
              Condición agrícola
            </label>
            <select
              id="rec-problem-code"
              value={problemCode}
              onChange={(e) => setProblemCode(e.target.value as ClassCode)}
              className="agro-input text-sm"
            >
              {PROBLEM_CODES.map((code) => (
                <option key={code} value={code}>
                  {getConditionLabel(code)} ({code})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="rec-title" className="block font-semibold text-agro-ink">
              Título
            </label>
            <input
              id="rec-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Manejo cultural del tizón temprano"
              className="agro-input text-sm"
              required
            />
            {formErrors.title ? (
              <p role="alert" className="text-xs text-agro-error">
                {formErrors.title}
              </p>
            ) : null}
          </div>

          <div className="space-y-1">
            <label htmlFor="rec-summary" className="block font-semibold text-agro-ink">
              Resumen orientativo
            </label>
            <textarea
              id="rec-summary"
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Resumen en lenguaje claro sin prescribir dosis no validadas..."
              className="w-full px-3 py-2 rounded-xl border border-agro-border bg-agro-surface"
              required
            />
            {formErrors.summary ? (
              <p role="alert" className="text-xs text-agro-error">
                {formErrors.summary}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="rec-cultural" className="block text-xs font-semibold text-agro-ink">
                Prácticas culturales (1 por línea)
              </label>
              <textarea
                id="rec-cultural"
                rows={2}
                value={culturalText}
                onChange={(e) => setCulturalText(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-agro-border text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rec-bio" className="block text-xs font-semibold text-agro-ink">
                Control biológico (1 por línea)
              </label>
              <textarea
                id="rec-bio"
                rows={2}
                value={bioText}
                onChange={(e) => setBioText(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-agro-border text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rec-preventive" className="block text-xs font-semibold text-agro-ink">
                Preventivas (1 por línea)
              </label>
              <textarea
                id="rec-preventive"
                rows={2}
                value={preventiveText}
                onChange={(e) => setPreventiveText(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-agro-border text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="rec-sources" className="block font-semibold text-agro-ink">
              Fuentes bibliográficas obligatorias (una cita por línea)
            </label>
            <textarea
              id="rec-sources"
              rows={2}
              value={sourcesText}
              onChange={(e) => setSourcesText(e.target.value)}
              placeholder="Ej. CIP - Manual técnico de cultivo de papa (2024)"
              className="w-full px-3 py-2 rounded-xl border border-agro-border bg-agro-surface"
              required
            />
            {formErrors.source_refs ? (
              <p role="alert" className="text-xs text-agro-error">
                {formErrors.source_refs}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="rec-review-ref" className="block text-xs font-semibold text-agro-ink">
                Referencia de revisión
              </label>
              <input
                id="rec-review-ref"
                type="text"
                value={reviewRef}
                onChange={(e) => setReviewRef(e.target.value)}
                placeholder="ACTA-2026-01"
                className="agro-input text-xs"
                required
              />
              {formErrors.review_reference ? (
                <p role="alert" className="text-xs text-agro-error">
                  {formErrors.review_reference}
                </p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label htmlFor="rec-reviewed-by" className="block text-xs font-semibold text-agro-ink">
                Revisado por
              </label>
              <input
                id="rec-reviewed-by"
                type="text"
                value={reviewedBy}
                onChange={(e) => setReviewedBy(e.target.value)}
                placeholder="Ing. Ana Torres"
                className="agro-input text-xs"
                required
              />
              {formErrors.reviewed_by ? (
                <p role="alert" className="text-xs text-agro-error">
                  {formErrors.reviewed_by}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="rec-reviewed-at" className="block text-xs font-semibold text-agro-ink">
              Fecha de revisión UTC (ISO 8601)
            </label>
            <input
              id="rec-reviewed-at"
              type="text"
              value={reviewedAt}
              onChange={(e) => setReviewedAt(e.target.value)}
              className="agro-input text-xs font-mono"
              required
            />
            {formErrors.reviewed_at ? (
              <p role="alert" className="text-xs text-agro-error">
                {formErrors.reviewed_at}
              </p>
            ) : null}
          </div>

          <label className="flex items-center gap-2 text-xs text-agro-ink cursor-pointer">
            <input
              type="checkbox"
              checked={activeFlag}
              onChange={(e) => setActiveFlag(e.target.checked)}
              className="h-4 w-4 rounded border-agro-border text-agro-primary"
            />
            <span>Publicar como versión activa</span>
          </label>

          <div className="flex gap-2.5 pt-2">
            <button type="submit" disabled={saving} className="agro-btn-primary rounded-full flex-1">
              {saving ? 'Publicando...' : 'Publicar recomendación'}
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="agro-btn-secondary rounded-full"
            >
              Cancelar
            </button>
          </div>
        </form>
      </AccessibleModal>
    </section>
  );
}

export default AdminRecommendationsPage;
