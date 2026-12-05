import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Eye,
  FileText,
  Info,
  Leaf,
  Loader2,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { createDiagnosesApi } from '../../shared/api/endpoints/diagnoses';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type {
  CatalogRecommendationItem,
  DiagnosisDetail,
} from '../../shared/api/types';
import { formatDateTimeEs, formatShortDiagnosisRef } from '../../shared/lib/formatters';
import {
  CLASS_LABELS,
  CROP_LABELS,
  FIELD_OBSERVATION_GUIDES,
  describeConfidenceBand,
  describeSourceRef,
  explainInconclusiveReason,
  isTerminalDiagnosisStatus,
  normalizeGuidanceItems,
} from '../../shared/messages/diagnosisLabels';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthenticatedImage } from '../../shared/ui/AuthenticatedImage';
import { ErrorState, LoadingState } from '../../shared/ui/StateViews';
import { StatusBadge } from '../../shared/ui/StatusBadge';

const DEFAULT_POLL_INTERVAL_MS = 3000;

function formatPercent(value: number): string {
  const clamped = Math.max(0, Math.min(1, value));
  return `${Math.round(clamped * 100)}%`;
}

export function DiagnosisDetailPage({
  client = httpClient,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
}: {
  client?: AgroHttpClient;
  pollIntervalMs?: number;
}) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const api = useMemo(() => createDiagnosesApi(client), [client]);

  const [detail, setDetail] = useState<DiagnosisDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [catalogRec, setCatalogRec] = useState<CatalogRecommendationItem | null>(null);
  const [catalogRecLoaded, setCatalogRecLoaded] = useState(false);

  // Acciones Etapa 2 (3.4): cancelación, borrado lógico y feedback
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [imageZoomOpen, setImageZoomOpen] = useState(false);
  const traceabilityRef = useRef<HTMLDetailsElement | null>(null);
  const wasTraceabilityOpenBeforePrint = useRef(false);

  useEffect(() => {
    function handleBeforePrint() {
      if (traceabilityRef.current) {
        wasTraceabilityOpenBeforePrint.current = traceabilityRef.current.open;
        traceabilityRef.current.open = true;
      }
    }
    function handleAfterPrint() {
      if (traceabilityRef.current) {
        traceabilityRef.current.open = wasTraceabilityOpenBeforePrint.current;
      }
    }
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);
  const [actionError, setActionError] = useState<ResolvedUserError | null>(null);

  const [feedbackUseful, setFeedbackUseful] = useState<boolean | null>(null);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [feedbackError, setFeedbackError] = useState<ResolvedUserError | null>(null);

  const fetchDetail = useCallback(
    async (mode: 'initial' | 'poll' | 'manual') => {
      if (!id) {
        setError(resolveUserError({ status: 404 }, 'diagnosis'));
        setLoading(false);
        return;
      }

      if (mode === 'initial') {
        setLoading(true);
        setError(null);
      } else if (mode === 'manual') {
        setRefreshing(true);
      }

      try {
        const data = await api.getDiagnosisDetail(id);
        setDetail(data);
        setError(null);
      } catch (err) {
        if (mode !== 'poll') {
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
        }
      } finally {
        if (mode === 'initial') setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    [api, id],
  );

  // Carga inicial
  useEffect(() => {
    setDetail(null);
    setCatalogRec(null);
    setCatalogRecLoaded(false);
    setImageZoomOpen(false);
    setActionError(null);
    setFeedbackUseful(null);
    setFeedbackComment('');
    setFeedbackSaved(false);
    setFeedbackError(null);
    void fetchDetail('initial');
  }, [fetchDetail]);

  async function handleConfirmCancel() {
    if (!detail || cancelling) return;
    setCancelling(true);
    setActionError(null);
    try {
      const updated = await api.cancelDiagnosis(detail.id);
      setDetail(updated);
      setCancelModalOpen(false);
    } catch (err) {
      setCancelModalOpen(false);
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'diagnosis_cancel',
          ),
        );
        if (err.status === 409) {
          void fetchDetail('manual');
        }
      } else {
        setActionError(resolveUserError({ isNetworkError: true }, 'diagnosis_cancel'));
      }
    } finally {
      setCancelling(false);
    }
  }

  async function handleConfirmDelete() {
    if (!detail || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await api.deleteDiagnosis(detail.id);
      setDeleteModalOpen(false);
      navigate('/historial', { replace: true });
    } catch (err) {
      setDeleteModalOpen(false);
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'diagnosis',
          ),
        );
      } else {
        setActionError(resolveUserError({ isNetworkError: true }, 'diagnosis'));
      }
    } finally {
      setDeleting(false);
    }
  }

  async function handleSubmitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || feedbackUseful === null || feedbackSubmitting) return;
    setFeedbackSubmitting(true);
    setFeedbackError(null);
    try {
      const trimmed = feedbackComment.trim();
      await api.submitFeedback(detail.id, {
        useful: feedbackUseful,
        comment: trimmed ? trimmed : null,
      });
      setFeedbackSaved(true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFeedbackError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'diagnosis',
          ),
        );
      } else {
        setFeedbackError(resolveUserError({ isNetworkError: true }, 'diagnosis'));
      }
    } finally {
      setFeedbackSubmitting(false);
    }
  }

  // Sondeo automático únicamente mientras está PENDIENTE o PROCESANDO
  const isPolling = Boolean(detail && !isTerminalDiagnosisStatus(detail.status));
  useEffect(() => {
    if (!isPolling) return;
    const timer = setInterval(() => {
      void fetchDetail('poll');
    }, pollIntervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [isPolling, pollIntervalMs, fetchDetail]);

  // Cargar recomendaciones estructuradas con citas cuando el diagnóstico está COMPLETADO
  const completedClassCode =
    detail?.status === 'COMPLETADO' ? detail.result?.class_code : undefined;

  useEffect(() => {
    if (!completedClassCode) return;
    let active = true;
    api
      .getProblemRecommendations(completedClassCode)
      .then((res) => {
        if (!active) return;
        setCatalogRec(res.items[0] ?? null);
        setCatalogRecLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setCatalogRec(null);
        setCatalogRecLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [api, completedClassCode]);

  if (loading) {
    return (
      <section className="max-w-3xl mx-auto space-y-4">
        <Link
          to="/historial"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-agro-muted hover:text-agro-primary-dark min-h-touch"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver al historial</span>
        </Link>
        <LoadingState label="Cargando detalle del diagnóstico..." />
      </section>
    );
  }

  if (error || !detail) {
    return (
      <section className="max-w-3xl mx-auto space-y-4">
        <Link
          to="/historial"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-agro-muted hover:text-agro-primary-dark min-h-touch"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver al historial</span>
        </Link>
        <ErrorState
          error={error ?? resolveUserError({ status: 404 }, 'diagnosis')}
          onRetry={() => void fetchDetail('initial')}
        />
      </section>
    );
  }

  const shortRef = formatShortDiagnosisRef(detail.id);
  const completedResult = detail.status === 'COMPLETADO' ? detail.result : undefined;
  const classMeta = completedResult ? CLASS_LABELS[completedResult.class_code] : null;
  const fieldGuide = completedResult ? FIELD_OBSERVATION_GUIDES[completedResult.class_code] : null;
  const culturalItems = normalizeGuidanceItems(catalogRec?.cultural_practices);
  const preventiveItems = normalizeGuidanceItems(catalogRec?.preventive_measures);
  const biologicalItems = normalizeGuidanceItems(catalogRec?.biological_control);
  const describedSources = (catalogRec?.source_refs ?? []).map(describeSourceRef);
  const confidenceValue =
    completedResult?.estimated_confidence !== undefined &&
    completedResult?.estimated_confidence !== null
      ? completedResult.estimated_confidence
      : completedResult?.raw_score;
  const isCalibrated =
    completedResult?.estimated_confidence !== undefined &&
    completedResult?.estimated_confidence !== null;
  const inconclusiveInfo =
    detail.status === 'NO_CONCLUYENTE' ? explainInconclusiveReason(detail.reason_code) : null;
  const imagePath = `/api/v1/diagnoses/${encodeURIComponent(detail.id)}/image`;
  const isCompletedReady = Boolean(detail.status === 'COMPLETADO' && completedResult && classMeta);

  const fieldGuideCard = fieldGuide ? (
    <div className="rounded-2xl border border-agro-border bg-agro-surface p-5 space-y-3 shadow-sm print-avoid-break">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-agro-primary-soft text-agro-primary shrink-0">
          <Eye className="h-4 w-4" aria-hidden="true" />
        </span>
        <h3 className="text-sm sm:text-base font-bold text-agro-ink">
          Qué verificar directamente en tu planta
        </h3>
      </div>
      <p className="text-xs sm:text-sm text-agro-muted leading-relaxed">{fieldGuide.urgencyNote}</p>
      <ul className="space-y-2 text-xs sm:text-sm text-agro-ink">
        {fieldGuide.visualChecks.map((check) => (
          <li key={check} className="flex items-start gap-2.5">
            <CheckCircle2
              className="h-4 w-4 text-agro-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{check}</span>
          </li>
        ))}
      </ul>
    </div>
  ) : null;

  const culturalCard =
    culturalItems.length > 0 ? (
      <div className="rounded-2xl border border-agro-border bg-agro-surface p-5 space-y-3 shadow-sm print-avoid-break">
        <h3 className="text-sm sm:text-base font-bold text-agro-ink flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-agro-primary-soft text-agro-primary shrink-0">
            <Sprout className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Prácticas culturales (Manejo Integrado)</span>
        </h3>
        <ul className="space-y-2.5 text-sm text-agro-muted leading-relaxed">
          {culturalItems.map((item, idx) => (
            <li key={`cultural-${idx}`} className="flex items-start gap-2.5">
              <CheckCircle2
                className="h-4 w-4 text-agro-primary shrink-0 mt-1"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const preventiveCard =
    preventiveItems.length > 0 ? (
      <div className="rounded-2xl border border-agro-border bg-agro-surface p-5 space-y-3 shadow-sm print-avoid-break">
        <h3 className="text-sm sm:text-base font-bold text-agro-ink flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-agro-info-bg text-agro-info shrink-0">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Medidas preventivas y alerta temprana</span>
        </h3>
        <ul className="space-y-2.5 text-sm text-agro-muted leading-relaxed">
          {preventiveItems.map((item, idx) => (
            <li key={`prev-${idx}`} className="flex items-start gap-2.5">
              <span
                className="h-1.5 w-1.5 rounded-full bg-agro-info shrink-0 mt-2"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const biologicalCard =
    biologicalItems.length > 0 ? (
      <div className="rounded-2xl border border-agro-primary/25 bg-agro-primary-soft/35 p-5 space-y-3 shadow-sm print-avoid-break">
        <h3 className="text-sm sm:text-base font-bold text-agro-primary-dark flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-agro-surface text-agro-primary border border-agro-primary/20 shrink-0">
            <Leaf className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Manejo biológico (enfoque MIP)</span>
        </h3>
        <ul className="space-y-2.5 text-sm text-agro-ink/85 leading-relaxed">
          {biologicalItems.map((item, idx) => (
            <li key={`bio-${idx}`} className="flex items-start gap-2.5">
              <span
                className="h-1.5 w-1.5 rounded-full bg-agro-primary shrink-0 mt-2"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const feedbackCard = (
    <div className="rounded-2xl border border-agro-border bg-agro-surface p-5 space-y-4 shadow-sm print-hide">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-agro-ink">¿Te sirvió esta orientación?</h2>
        <p className="text-xs sm:text-sm text-agro-muted">
          Tu valoración nos ayuda a mejorar la claridad de las guías y mensajes.
        </p>
      </div>

      {feedbackSaved ? (
        <AlertBanner
          variant="success"
          message="¡Gracias! Tu valoración se guardó correctamente."
        />
      ) : null}

      {feedbackError ? (
        <AlertBanner
          variant="error"
          title={feedbackError.title}
          message={feedbackError.message}
          correlationId={feedbackError.correlationId}
        />
      ) : null}

      <form onSubmit={handleSubmitFeedback} className="space-y-3">
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setFeedbackUseful(true);
              setFeedbackSaved(false);
            }}
            aria-pressed={feedbackUseful === true}
            className={`inline-flex items-center gap-2 min-h-touch px-4 py-2 rounded-full border text-sm font-semibold transition-colors ${
              feedbackUseful === true
                ? 'border-agro-primary bg-agro-primary text-white'
                : 'border-agro-border bg-agro-bg/60 text-agro-ink hover:bg-agro-bg'
            }`}
          >
            <ThumbsUp className="h-4 w-4" aria-hidden="true" />
            <span>Sí, me sirvió</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFeedbackUseful(false);
              setFeedbackSaved(false);
            }}
            aria-pressed={feedbackUseful === false}
            className={`inline-flex items-center gap-2 min-h-touch px-4 py-2 rounded-full border text-sm font-semibold transition-colors ${
              feedbackUseful === false
                ? 'border-agro-warn bg-agro-warn text-white'
                : 'border-agro-border bg-agro-bg/60 text-agro-ink hover:bg-agro-bg'
            }`}
          >
            <ThumbsDown className="h-4 w-4" aria-hidden="true" />
            <span>No me sirvió</span>
          </button>
        </div>

        {feedbackUseful !== null ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="feedback-comment"
                className="block text-xs font-semibold text-agro-ink"
              >
                Nota opcional (máximo 1000 caracteres)
              </label>
              <textarea
                id="feedback-comment"
                rows={2}
                maxLength={1000}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Cuéntanos qué resultó claro o qué podemos mejorar..."
                className="w-full px-3.5 py-2 rounded-xl border border-agro-border bg-agro-surface text-sm text-agro-ink placeholder:text-agro-muted"
              />
            </div>

            <button
              type="submit"
              disabled={feedbackSubmitting}
              className="agro-btn-primary rounded-full text-sm"
            >
              {feedbackSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Enviando...</span>
                </>
              ) : (
                <span>Enviar valoración</span>
              )}
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );

  const disclaimerCard = (
    <div className="rounded-2xl bg-agro-primary-soft/60 border border-agro-primary/20 p-4 flex items-start gap-3 print-avoid-break">
      <ShieldCheck
        className="h-5 w-5 shrink-0 text-agro-primary-dark mt-0.5"
        aria-hidden="true"
      />
      <div className="space-y-0.5 text-xs sm:text-sm text-agro-ink">
        <p className="font-semibold text-agro-primary-dark flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Aviso de alcance orientativo</span>
        </p>
        <p className="text-agro-muted leading-snug">
          AgroDiagnóstico ofrece apoyo orientativo para el cultivo de papa (extensible más adelante
          a maíz y otros cultivos). Este resultado no constituye certeza clínica ni sustituye la
          evaluación ni prescripción de un profesional agronómico.
        </p>
      </div>
    </div>
  );

  const hasBentoGuidance = Boolean(
    fieldGuideCard || culturalCard || preventiveCard || biologicalCard,
  );

  return (
    <section aria-labelledby="detail-heading" className="max-w-6xl mx-auto space-y-5 print:space-y-3.5">
      {/* Membrete oficial visible únicamente al imprimir / guardar PDF */}
      <div className="hidden print:flex items-center justify-between gap-4 pb-3 border-b-2 border-agro-primary">
        <div className="flex items-center gap-2.5">
          <span className="h-9 w-9 rounded-full bg-agro-primary-dark text-white flex items-center justify-center shrink-0">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <p className="text-base font-bold text-agro-primary-dark tracking-tight">
              AgroDiagnóstico
            </p>
            <p className="text-[11px] font-medium text-agro-muted">
              Reporte de apoyo fitosanitario · Cultivo de papa
            </p>
          </div>
        </div>
        <div className="text-right text-[11px] text-agro-muted leading-snug">
          <p className="font-mono font-semibold text-agro-ink">Ref. {shortRef}</p>
          <p>Emitido: {formatDateTimeEs(detail.updated_at)}</p>
        </div>
      </div>

      {/* Barra superior de navegación */}
      <div className="flex flex-wrap items-center justify-between gap-3 print-hide">
        <Link
          to="/historial"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-agro-muted hover:text-agro-primary-dark min-h-touch"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver al historial</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-agro-surface border border-agro-border text-agro-muted">
            {shortRef}
          </span>
          <button
            type="button"
            onClick={() => void fetchDetail('manual')}
            disabled={refreshing}
            className="agro-btn-secondary text-sm px-3"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            className="agro-btn-secondary text-sm px-3 text-agro-error border-agro-error/30 hover:bg-agro-error-bg/40"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Quitar del historial</span>
          </button>
        </div>
      </div>

      {actionError ? (
        <AlertBanner
          variant="error"
          title={actionError.title}
          message={actionError.message}
          correlationId={actionError.correlationId}
        />
      ) : null}

      {/* NIVEL 1: Hero Ejecutivo (Fotografía interactiva + Veredicto + Acciones principales) */}
      <article className="rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden print-avoid-break">
        <div className="grid grid-cols-1 lg:grid-cols-12 print-hero-grid">
          {/* Columna izquierda: Fotografía privada con Zoom + metadatos temporales */}
          <div className="lg:col-span-5 bg-agro-bg/65 p-5 sm:p-6 flex flex-col justify-between gap-4 border-b lg:border-b-0 lg:border-r border-agro-border print-hero-left">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge status={detail.status} />
                {completedResult ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-semibold">
                    <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{CROP_LABELS[completedResult.crop_code]}</span>
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setImageZoomOpen(true)}
                aria-label={`Ampliar fotografía del diagnóstico ${shortRef}`}
                className="group relative block w-full rounded-2xl overflow-hidden border border-agro-border bg-agro-surface text-left cursor-zoom-in"
              >
                <AuthenticatedImage
                  path={imagePath}
                  alt={`Fotografía del diagnóstico ${shortRef}`}
                  className="w-full aspect-[4/3] max-h-[300px] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  client={client}
                />
                <span className="print-hide absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm transition-colors group-hover:bg-black/80">
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ampliar</span>
                </span>
              </button>
            </div>

            <dl className="text-xs text-agro-muted space-y-1.5 pt-3 border-t border-agro-border/70">
              <div className="flex justify-between gap-2">
                <dt>Enviado:</dt>
                <dd className="font-medium text-agro-ink">{formatDateTimeEs(detail.created_at)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Última actualización:</dt>
                <dd className="font-medium text-agro-ink">{formatDateTimeEs(detail.updated_at)}</dd>
              </div>
            </dl>
          </div>

          {/* Columna derecha: Veredicto / Estado actual */}
          <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5 print-hero-right" aria-live="polite">
            {/* VARIANTE 1: PENDIENTE */}
            {detail.status === 'PENDIENTE' ? (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h1 id="detail-heading" className="text-2xl font-bold text-agro-ink">
                    Solicitud recibida y en cola
                  </h1>
                  <p className="text-sm text-agro-muted leading-relaxed">
                    Tu fotografía quedó almacenada de forma privada y espera turno para ser
                    analizada. Esta pantalla se actualiza automáticamente.
                  </p>
                </div>

                <ol className="space-y-3 text-sm">
                  <li className="flex items-center gap-3 text-agro-primary-dark font-medium">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-agro-primary" aria-hidden="true" />
                    <span>1. Fotografía validada y guardada</span>
                  </li>
                  <li className="flex items-center gap-3 text-agro-ink font-semibold">
                    <Clock className="h-5 w-5 shrink-0 text-agro-warn" aria-hidden="true" />
                    <span>2. En espera de procesamiento</span>
                  </li>
                  <li className="flex items-center gap-3 text-agro-muted">
                    <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>3. Publicación de resultado y orientación</span>
                  </li>
                </ol>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-agro-bg border border-agro-border text-xs font-medium text-agro-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-agro-primary" aria-hidden="true" />
                    <span>Consultando estado automáticamente...</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(true)}
                    className="agro-btn-secondary rounded-full text-sm text-agro-error border-agro-error/30 hover:bg-agro-error-bg/40"
                  >
                    <Ban className="h-4 w-4" aria-hidden="true" />
                    <span>Cancelar diagnóstico</span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* VARIANTE 2: PROCESANDO */}
            {detail.status === 'PROCESANDO' ? (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h1 id="detail-heading" className="text-2xl font-bold text-agro-info">
                    Analizando tu fotografía
                  </h1>
                  <p className="text-sm text-agro-muted leading-relaxed">
                    El motor de evaluación está procesando la imagen y aplicando la política de
                    publicación. No hace falta recargar la página.
                  </p>
                </div>

                <div className="rounded-2xl bg-agro-info-bg border border-agro-info/30 p-4 space-y-3">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-agro-info">
                    <Loader2 className="h-5 w-5 animate-spin shrink-0" aria-hidden="true" />
                    <span>Evaluación en curso...</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/80 overflow-hidden">
                    <div className="h-full w-2/3 rounded-full bg-agro-info animate-pulse" />
                  </div>
                </div>

                <ol className="space-y-2.5 text-sm">
                  <li className="flex items-center gap-3 text-agro-primary-dark font-medium">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-agro-primary" aria-hidden="true" />
                    <span>1. Fotografía recibida</span>
                  </li>
                  <li className="flex items-center gap-3 text-agro-info font-semibold">
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
                    <span>2. Evaluando imagen y confianza</span>
                  </li>
                  <li className="flex items-center gap-3 text-agro-muted">
                    <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>3. Resultado y recomendaciones</span>
                  </li>
                </ol>
              </div>
            ) : null}

            {/* VARIANTE 3: COMPLETADO (Resumen ejecutivo encima del pliegue) */}
            {isCompletedReady && completedResult && classMeta ? (
              <>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-agro-primary">
                        Resultado orientativo
                      </p>
                      {fieldGuide ? (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                            fieldGuide.urgencyLevel === 'high'
                              ? 'bg-agro-warn-bg text-agro-warn border-agro-warn/30'
                              : 'bg-agro-primary-soft/80 text-agro-primary-dark border-agro-primary/25'
                          }`}
                        >
                          {fieldGuide.urgencyLevel === 'healthy' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{fieldGuide.urgencyLabel}</span>
                        </span>
                      ) : null}
                    </div>
                    <h1
                      id="detail-heading"
                      className="text-2xl sm:text-[30px] font-bold text-agro-ink leading-tight"
                    >
                      {classMeta.title}
                    </h1>
                    <p className="text-sm text-agro-muted">
                      {classMeta.subtitle}
                      {fieldGuide ? (
                        <>
                          {' · '}
                          <span className="italic text-agro-ink/80">{fieldGuide.scientificName}</span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  {/* Barra de confianza / puntaje técnico */}
                  {confidenceValue !== undefined ? (
                    <div className="rounded-2xl border border-agro-border bg-agro-bg/60 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-agro-ink">
                            {isCalibrated ? 'Confianza estimada' : 'Puntaje técnico de referencia'}
                          </span>
                          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-agro-surface border border-agro-border text-agro-muted">
                            {describeConfidenceBand(confidenceValue)}
                          </span>
                        </div>
                        <span className="font-bold text-agro-primary-dark tabular-nums">
                          {formatPercent(confidenceValue)}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={isCalibrated ? 'Confianza estimada' : 'Puntaje técnico'}
                        aria-valuenow={Math.round(confidenceValue * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2.5 w-full rounded-full bg-agro-border/70 overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-agro-primary transition-all"
                          style={{ width: formatPercent(confidenceValue) }}
                        />
                      </div>
                      <p className="text-xs text-agro-muted">
                        Este indicador refleja la estimación del modelo, no certeza clínica definitiva.
                      </p>
                    </div>
                  ) : null}

                  {/* Resumen ejecutivo del catálogo revisado */}
                  {completedResult.recommendation?.text ? (
                    <div className="rounded-2xl border border-agro-border/80 bg-agro-bg/35 p-4 space-y-1">
                      {catalogRec?.title ? (
                        <p className="text-sm font-semibold text-agro-ink">{catalogRec.title}</p>
                      ) : null}
                      <p className="text-xs sm:text-sm text-agro-muted leading-relaxed whitespace-pre-line">
                        {completedResult.recommendation.text}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-agro-warn/30 bg-agro-warn-bg p-4 text-sm text-agro-warn">
                      Todavía no contamos con recomendaciones revisadas para este resultado.
                    </div>
                  )}
                </div>

                {/* Acciones rápidas visibles sin hacer scroll */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1 print-hide">
                  <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full text-sm">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Analizar otra foto</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="agro-btn-secondary rounded-full text-sm"
                  >
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    <span>Imprimir / Guardar PDF</span>
                  </button>
                </div>
              </>
            ) : null}

            {/* VARIANTE 4: NO_CONCLUYENTE */}
            {detail.status === 'NO_CONCLUYENTE' && inconclusiveInfo ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg p-5 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      className="h-6 w-6 shrink-0 text-agro-warn mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <h1 id="detail-heading" className="text-xl font-bold text-agro-warn">
                        {inconclusiveInfo.title}
                      </h1>
                      <p className="text-sm text-agro-ink leading-relaxed">
                        {inconclusiveInfo.description}
                      </p>
                      {detail.reason_code ? (
                        <p className="text-xs font-mono text-agro-warn pt-1">
                          Motivo registrado: {detail.reason_code}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h2 className="text-sm font-bold text-agro-ink">Cómo mejorar tu siguiente intento</h2>
                  <ul className="space-y-2 text-sm text-agro-muted">
                    {inconclusiveInfo.tips.map((tip) => (
                      <li key={tip} className="flex items-start gap-2">
                        <CheckCircle2
                          className="h-4 w-4 text-agro-primary shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap gap-3 pt-1 print-hide">
                  <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Subir otra foto</span>
                  </Link>
                  <Link to="/ayuda" className="agro-btn-secondary rounded-full">
                    Ver guía fotográfica
                  </Link>
                </div>
              </div>
            ) : null}

            {/* VARIANTE 5: FALLIDO */}
            {detail.status === 'FALLIDO' ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-agro-error/30 bg-agro-error-bg p-5 flex items-start gap-3">
                  <XCircle className="h-6 w-6 shrink-0 text-agro-error mt-0.5" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <h1 id="detail-heading" className="text-xl font-bold text-agro-error">
                      No pudimos completar este análisis
                    </h1>
                    <p className="text-sm text-agro-ink leading-relaxed">
                      Ocurrió un inconveniente técnico durante el procesamiento de tu fotografía. Tu
                      registro permanece guardado en el historial, pero no se generó diagnóstico.
                    </p>
                    {detail.reason_code ? (
                      <p className="text-xs font-mono text-agro-error">
                        Código de motivo: {detail.reason_code}
                      </p>
                    ) : null}
                  </div>
                </div>

                <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full print-hide">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Intentar con una nueva foto</span>
                </Link>
              </div>
            ) : null}

            {/* VARIANTE 6: CANCELADO */}
            {detail.status === 'CANCELADO' ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-agro-border bg-agro-bg p-5 flex items-start gap-3">
                  <Ban className="h-6 w-6 shrink-0 text-agro-muted mt-0.5" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <h1 id="detail-heading" className="text-xl font-bold text-agro-ink">
                      Diagnóstico cancelado
                    </h1>
                    <p className="text-sm text-agro-muted leading-relaxed">
                      Esta solicitud fue cancelada antes de iniciar el análisis. Puedes iniciar un
                      nuevo diagnóstico cuando lo necesites.
                    </p>
                  </div>
                </div>

                <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full print-hide">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Nuevo diagnóstico</span>
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </article>

      {/* NIVEL 2: Plan de Acción en Bento de 2 columnas (solo COMPLETADO) */}
      {isCompletedReady && completedResult ? (
        <div className="space-y-4 print:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 print-keep-with-next">
            <h2 className="text-lg font-bold text-agro-ink flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-agro-primary" aria-hidden="true" />
              <span>Orientación revisada</span>
            </h2>
            {catalogRec?.version ? (
              <span className="text-xs font-medium px-3 py-1 rounded-full bg-agro-surface border border-agro-border text-agro-muted">
                Catálogo v{catalogRec.version}
              </span>
            ) : completedResult.recommendation?.catalog_version ? (
              <span className="text-xs font-medium px-3 py-1 rounded-full bg-agro-surface border border-agro-border text-agro-muted">
                Catálogo {completedResult.recommendation.catalog_version}
              </span>
            ) : null}
          </div>

          {hasBentoGuidance ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start print-bento-grid">
              {biologicalCard ? (
                <>
                  <div className="space-y-5 print:space-y-3">
                    {fieldGuideCard}
                    {culturalCard}
                  </div>
                  <div className="space-y-5 print:space-y-3">
                    {preventiveCard}
                    {biologicalCard}
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-5 print:space-y-3">
                    {fieldGuideCard}
                    {preventiveCard}
                  </div>
                  <div className="space-y-5 print:space-y-3">{culturalCard}</div>
                </>
              )}
            </div>
          ) : catalogRecLoaded && !completedResult.recommendation?.text ? (
            <p className="text-xs text-agro-muted px-1">
              No se encontraron recomendaciones activas adicionales en el catálogo.
            </p>
          ) : null}

          {/* NIVEL 3: Fuentes, Trazabilidad, Valoración y Aviso orientativo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start print-footer-grid">
            <div className="lg:col-span-7 space-y-4 print:space-y-3">
              {catalogRec && describedSources.length > 0 ? (
                <div className="rounded-2xl bg-agro-surface border border-agro-border p-5 space-y-2.5 shadow-sm print-avoid-break">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-agro-muted">
                    Fuentes institucionales revisadas (v{catalogRec.version})
                  </h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-agro-ink">
                    {describedSources.map((source, idx) => (
                      <li key={`${idx}-${source.label}`} className="flex items-start gap-1.5">
                        {source.href ? (
                          <a
                            href={source.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-agro-primary-dark font-medium underline underline-offset-2 hover:text-agro-primary break-words"
                          >
                            <span>{source.label}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span>{source.label}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {catalogRec.reviewed_by || catalogRec.review_reference ? (
                    <p className="text-[11px] text-agro-muted pt-2 border-t border-agro-border/60">
                      {catalogRec.reviewed_by ? `Revisión: ${catalogRec.reviewed_by}` : null}
                      {catalogRec.reviewed_by && catalogRec.review_reference ? ' · ' : null}
                      {catalogRec.review_reference ? (
                        <span className="font-mono">{catalogRec.review_reference}</span>
                      ) : null}
                      {catalogRec.reviewed_at
                        ? ` · ${formatDateTimeEs(catalogRec.reviewed_at)}`
                        : null}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Trazabilidad técnica del modelo (RF-28) */}
              <details
                ref={traceabilityRef}
                className="rounded-2xl border border-agro-border bg-agro-surface p-4 text-xs text-agro-muted shadow-sm print-avoid-break"
              >
                <summary className="cursor-pointer font-semibold text-agro-ink flex items-center gap-2 select-none">
                  <Cpu className="h-4 w-4 text-agro-primary shrink-0" aria-hidden="true" />
                  <span>Trazabilidad técnica del análisis</span>
                </summary>
                <dl className="mt-3 pt-3 border-t border-agro-border/60 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <dt className="text-agro-muted">Referencia:</dt>
                    <dd className="font-mono text-agro-ink">{shortRef}</dd>
                  </div>
                  <div>
                    <dt className="text-agro-muted">Modelo:</dt>
                    <dd className="font-mono text-agro-ink">{completedResult.model.model_id}</dd>
                  </div>
                  <div>
                    <dt className="text-agro-muted">Versión del modelo:</dt>
                    <dd className="font-mono text-agro-ink">
                      {completedResult.model.model_version}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-agro-muted">Dataset:</dt>
                    <dd className="font-mono text-agro-ink">
                      {completedResult.model.dataset_version}
                    </dd>
                  </div>
                  {completedResult.policy_snapshot ? (
                    <div>
                      <dt className="text-agro-muted">Política de publicación:</dt>
                      <dd className="font-mono text-agro-ink">
                        {completedResult.policy_snapshot.policy_version}
                      </dd>
                    </div>
                  ) : null}
                  {catalogRec?.review_reference ? (
                    <div>
                      <dt className="text-agro-muted">Revisión de catálogo:</dt>
                      <dd className="font-mono text-agro-ink">{catalogRec.review_reference}</dd>
                    </div>
                  ) : null}
                </dl>
              </details>
            </div>

            <div className="lg:col-span-5 space-y-4">
              {feedbackCard}
              {disclaimerCard}
            </div>
          </div>
        </div>
      ) : detail.status === 'NO_CONCLUYENTE' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7">{feedbackCard}</div>
          <div className="lg:col-span-5">{disclaimerCard}</div>
        </div>
      ) : (
        disclaimerCard
      )}

      {/* Visor ampliado (Lightbox) de la fotografía privada */}
      <AccessibleModal
        open={imageZoomOpen}
        title={`Fotografía del diagnóstico ${shortRef}`}
        onClose={() => setImageZoomOpen(false)}
        maxWidthClassName="max-w-4xl"
      >
        <div className="space-y-3">
          <div className="rounded-2xl overflow-hidden border border-agro-border bg-agro-bg flex items-center justify-center">
            <AuthenticatedImage
              path={imagePath}
              alt={`Fotografía ampliada del diagnóstico ${shortRef}`}
              className="w-full max-h-[72vh] object-contain"
              client={client}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-agro-muted">
            <span>
              {classMeta ? `${classMeta.title} · ` : ''}
              Enviado el {formatDateTimeEs(detail.created_at)}
            </span>
            <span className="font-mono">{shortRef}</span>
          </div>
        </div>
      </AccessibleModal>

      {/* Diálogo de confirmación: Cancelar diagnóstico en PENDIENTE */}
      <AccessibleModal
        open={cancelModalOpen}
        title="¿Cancelar este diagnóstico?"
        onClose={() => setCancelModalOpen(false)}
      >
        <div className="space-y-4 text-sm text-agro-ink">
          <p>
            Si cancelas ahora, la solicitud pasará a estado <strong>Cancelado</strong> y no será
            procesada. Solo es posible cancelar antes de que comience el análisis.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleConfirmCancel()}
              disabled={cancelling}
              className="agro-btn-danger rounded-full flex-1"
            >
              {cancelling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Cancelando...</span>
                </>
              ) : (
                <span>Sí, cancelar diagnóstico</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setCancelModalOpen(false)}
              disabled={cancelling}
              className="agro-btn-secondary rounded-full"
            >
              Volver
            </button>
          </div>
        </div>
      </AccessibleModal>

      {/* Diálogo de confirmación: Quitar del historial (borrado lógico) */}
      <AccessibleModal
        open={deleteModalOpen}
        title="¿Quitar del historial?"
        onClose={() => setDeleteModalOpen(false)}
      >
        <div className="space-y-4 text-sm text-agro-ink">
          <p>
            Este diagnóstico dejará de mostrarse en tu historial y no podrás volver a abrirlo desde
            tu cuenta.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
              className="agro-btn-danger rounded-full flex-1"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Eliminando...</span>
                </>
              ) : (
                <span>Sí, quitar del historial</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              disabled={deleting}
              className="agro-btn-secondary rounded-full"
            >
              Cancelar
            </button>
          </div>
        </div>
      </AccessibleModal>
    </section>
  );
}
