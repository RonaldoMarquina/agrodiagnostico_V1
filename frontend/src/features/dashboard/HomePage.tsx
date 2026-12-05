import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Clock,
  CloudOff,
  HelpCircle,
  Leaf,
  RefreshCw,
  Sprout,
  Sun,
  XCircle,
} from 'lucide-react';
import heroPotatoField from '../../assets/hero-potato-field.webp';
import { useAuth } from '../../app/providers/AuthProvider';
import { createDiagnosesApi } from '../../shared/api/endpoints/diagnoses';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { DiagnosisSummary } from '../../shared/api/types';
import {
  formatDateTimeEs,
  formatShortDiagnosisRef,
  getTimeOfDayGreeting,
} from '../../shared/lib/formatters';
import { offlineDiagnosisQueue } from '../../shared/lib/offlineQueue';
import {
  CLASS_LABELS,
  CROP_LABELS,
  explainInconclusiveReason,
} from '../../shared/messages/diagnosisLabels';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';
import { StatusBadge } from '../../shared/ui/StatusBadge';

const RECENT_PREVIEW_LIMIT = 6;

function formatTodayLabel(): string {
  try {
    const raw = new Intl.DateTimeFormat('es-PE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date());
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return 'Hoy';
  }
}

function describeDiagnosis(item: DiagnosisSummary): {
  title: string;
  subtitle: string;
  tone: 'healthy' | 'disease' | 'warn' | 'info' | 'muted' | 'error';
} {
  if (item.status === 'COMPLETADO') {
    const classInfo = item.class_code ? CLASS_LABELS[item.class_code] : null;
    const cropLabel = item.crop_code ? CROP_LABELS[item.crop_code] : 'Papa';
    const confLabel =
      typeof item.confidence === 'number' && Number.isFinite(item.confidence)
        ? `${Math.round(item.confidence * 100)}% confianza`
        : null;

    if (classInfo) {
      return {
        title: classInfo.title,
        subtitle: [cropLabel, confLabel].filter(Boolean).join(' · '),
        tone: classInfo.isHealthy ? 'healthy' : 'disease',
      };
    }
    return {
      title: 'Orientación disponible',
      subtitle: [cropLabel, confLabel].filter(Boolean).join(' · '),
      tone: 'healthy',
    };
  }

  if (item.status === 'NO_CONCLUYENTE') {
    const explanation = explainInconclusiveReason(item.reason_code);
    return {
      title: explanation.title,
      subtitle: 'Revisa los consejos de toma para intentarlo de nuevo',
      tone: 'warn',
    };
  }

  if (item.status === 'PENDIENTE' || item.status === 'PROCESANDO') {
    return {
      title: 'Evaluando fotografía de hoja',
      subtitle: 'El resultado aparecerá automáticamente al concluir',
      tone: 'info',
    };
  }

  if (item.status === 'FALLIDO') {
    return {
      title: 'No se pudo completar el análisis',
      subtitle: 'Puedes subir nuevamente una fotografía clara de la hoja',
      tone: 'error',
    };
  }

  return {
    title: 'Solicitud cancelada',
    subtitle: 'Cancelada antes de iniciar el procesamiento',
    tone: 'muted',
  };
}

function DiagnosisRowIcon({ tone }: { tone: ReturnType<typeof describeDiagnosis>['tone'] }) {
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

function ActivityDonut({
  totalLabel,
  completed,
  inconclusive,
  inProgress,
  loading,
}: {
  totalLabel: string;
  completed: number;
  inconclusive: number;
  inProgress: number;
  loading: boolean;
}) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const total = completed + inconclusive + inProgress;

  const segments =
    !loading && total > 0
      ? [
          { key: 'completed', value: completed, color: '#2E7D32' },
          { key: 'inconclusive', value: inconclusive, color: '#D9820B' },
          { key: 'inProgress', value: inProgress, color: '#1565C0' },
        ].filter((s) => s.value > 0)
      : [];

  let cumulativeOffset = 0;

  return (
    <div className="relative h-[108px] w-[108px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#EAF0EB"
          strokeWidth="10"
        />
        {segments.map((seg) => {
          const arcLength = (seg.value / total) * circumference;
          const dashArray = `${Math.max(2, arcLength - 2)} ${circumference}`;
          const dashOffset = -cumulativeOffset;
          cumulativeOffset += arcLength;
          return (
            <circle
              key={seg.key}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={dashArray}
              strokeDashoffset={dashOffset}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-extrabold text-agro-ink tabular-nums leading-none">
          {loading ? '—' : totalLabel}
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-agro-muted mt-1">
          Envíos
        </span>
      </div>
    </div>
  );
}

export function HomePage({
  client = httpClient,
  pendingUploadsCount,
}: {
  client?: AgroHttpClient;
  pendingUploadsCount?: number;
}) {
  const { user } = useAuth();
  const api = useMemo(() => createDiagnosesApi(client), [client]);

  const [items, setItems] = useState<DiagnosisSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);
  const [livePendingCount, setLivePendingCount] = useState<number>(pendingUploadsCount ?? 0);

  useEffect(() => {
    if (pendingUploadsCount !== undefined) {
      setLivePendingCount(pendingUploadsCount);
      return;
    }
    if (!user?.id) {
      setLivePendingCount(0);
      return;
    }
    let cancelled = false;
    offlineDiagnosisQueue
      .listForOwner(user.id)
      .then((res) => {
        if (!cancelled) setLivePendingCount(res.items.length);
      })
      .catch(() => {
        if (!cancelled) setLivePendingCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [pendingUploadsCount, user?.id]);

  const loadRecent = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.listDiagnoses({ limit: 20 });
      setItems(page.items);
      setHasMore(Boolean(page.next_cursor));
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
  }, [api]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const stats = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let inconclusive = 0;
    for (const item of items) {
      if (item.status === 'COMPLETADO') completed += 1;
      else if (item.status === 'PENDIENTE' || item.status === 'PROCESANDO') inProgress += 1;
      else if (item.status === 'NO_CONCLUYENTE') inconclusive += 1;
    }
    const barTotal = completed + inProgress + inconclusive;
    return {
      totalCount: items.length,
      totalLabel: hasMore ? `${items.length}+` : String(items.length),
      completed,
      inProgress,
      inconclusive,
      completedPct: barTotal > 0 ? Math.round((completed / barTotal) * 100) : 0,
      inProgressPct: barTotal > 0 ? Math.round((inProgress / barTotal) * 100) : 0,
      inconclusivePct: barTotal > 0 ? Math.round((inconclusive / barTotal) * 100) : 0,
      latestItem: items[0] ?? null,
    };
  }, [items, hasMore]);

  const recentItems = items.slice(0, RECENT_PREVIEW_LIMIT);
  const greeting = getTimeOfDayGreeting();
  const todayLabel = useMemo(() => formatTodayLabel(), []);
  const latestDescription = stats.latestItem ? describeDiagnosis(stats.latestItem) : null;

  return (
    <section aria-labelledby="home-heading" className="space-y-6">
      {/* Encabezado cálido de bienvenida */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-agro-primary-dark">
            <span className="h-2 w-2 rounded-full bg-agro-primary" aria-hidden="true" />
            <span>{todayLabel} · Monitoreo de papa</span>
          </p>
          <h1
            id="home-heading"
            className="text-2xl sm:text-[32px] font-bold tracking-tight text-agro-ink leading-tight"
          >
            {greeting}, {user?.display_name ?? 'agricultor'}
          </h1>
          <p className="text-sm sm:text-base text-agro-muted">
            Revisa el estado de tus cultivos o sube una nueva fotografía de hoja para recibir
            orientación al instante.
          </p>
        </div>
      </div>

      {/* Aviso de solicitudes pendientes en cola local (conectado a IndexedDB) */}
      {livePendingCount > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-agro-warn/30 bg-agro-warn-bg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3 text-agro-warn">
            <CloudOff className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-sm sm:text-base">
                Tienes {livePendingCount}{' '}
                {livePendingCount === 1
                  ? 'fotografía pendiente de envío'
                  : 'fotografías pendientes de envío'}{' '}
                en este dispositivo
              </p>
              <p className="text-xs sm:text-sm">
                Abre «Nuevo diagnóstico» para reintentar el envío o descartar la foto guardada.
              </p>
            </div>
          </div>
          <Link
            to="/diagnosticos/nuevo"
            className="inline-flex items-center justify-center gap-1.5 min-h-touch px-4 py-2 rounded-full bg-agro-surface border border-agro-warn/40 text-agro-warn font-semibold text-sm hover:bg-agro-bg shrink-0"
          >
            <span>Revisar pendientes</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {/* Fila Bento superior — Hero fotográfico de campo (7 cols) + Anillo de actividad (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Tarjeta Hero fotográfica con aura cálida de campo */}
        <article className="lg:col-span-7 relative overflow-hidden rounded-[24px] bg-[#13261A] text-white border border-[#2A4E36] shadow-md p-6 sm:p-7 flex flex-col justify-between gap-6">
          <img
            src={heroPotatoField}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-45 scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F2216]/95 via-[#132B1C]/86 to-[#163320]/60"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -bottom-12 h-48 w-48 rounded-full bg-[#F2C96B]/15 blur-3xl"
          />

          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2E7D32]/90 backdrop-blur-sm text-white text-xs font-semibold border border-[#9CE3AE]/35 shadow-sm">
                <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cultivo de papa</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D6F5DF] bg-black/25 backdrop-blur-sm px-2.5 py-1 rounded-full border border-white/15">
                <Sun className="h-3.5 w-3.5 text-[#F6D379]" aria-hidden="true" />
                <span>Apoyo orientativo de campo</span>
              </span>
            </div>

            <div className="space-y-2 max-w-lg">
              <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-white leading-snug">
                Evalúa una hoja hoy en pocos segundos
              </h2>
              <p className="text-sm text-white/85 leading-relaxed">
                Captura una fotografía nítida de la hoja afectada con luz natural y recibe
                orientación fitosanitaria revisada paso a paso.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-white/90">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 backdrop-blur-sm border border-white/15">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
                <span>Luz natural sin sombras duras</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 backdrop-blur-sm border border-white/15">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
                <span>JPG, PNG o WebP hasta 10 MB</span>
              </span>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/diagnosticos/nuevo"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 rounded-full bg-white text-[#14291B] hover:bg-[#EAF5EC] font-bold text-sm transition-colors shadow-md flex-1 sm:flex-none"
            >
              <Camera className="h-4 w-4 text-[#2E7D32]" aria-hidden="true" />
              <span>Nuevo diagnóstico</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ayuda"
              className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-full text-sm font-semibold text-white/95 bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/20 transition-colors"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Guía fotográfica</span>
            </Link>
          </div>
        </article>

        {/* Tarjeta de actividad con anillo visual + acceso al último resultado */}
        <article className="lg:col-span-5 rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-agro-primary-dark">
              <span className="h-2 w-2 rounded-full bg-agro-primary" aria-hidden="true" />
              <span>Tu actividad</span>
            </span>
            {!loading && !error && stats.latestItem ? (
              <span className="text-[11px] font-medium text-agro-muted tabular-nums">
                Último: {formatDateTimeEs(stats.latestItem.created_at).split(',')[0]}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-5">
            <ActivityDonut
              totalLabel={stats.totalLabel}
              completed={stats.completed}
              inconclusive={stats.inconclusive}
              inProgress={stats.inProgress}
              loading={loading || Boolean(error)}
            />

            <ul className="flex-1 space-y-2.5 text-sm">
              <li className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-agro-ink font-medium">
                  <span className="h-2.5 w-2.5 rounded-full bg-agro-primary" aria-hidden="true" />
                  <span>Completados</span>
                </span>
                <span className="font-bold text-agro-primary-dark tabular-nums">
                  {loading || error ? '—' : stats.completed}
                  {!loading && !error && stats.totalCount > 0 ? (
                    <span className="text-xs font-normal text-agro-muted ml-1">
                      ({stats.completedPct}%)
                    </span>
                  ) : null}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-agro-ink font-medium">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D9820B]" aria-hidden="true" />
                  <span>No concluyentes</span>
                </span>
                <span className="font-bold text-agro-warn tabular-nums">
                  {loading || error ? '—' : stats.inconclusive}
                  {!loading && !error && stats.totalCount > 0 ? (
                    <span className="text-xs font-normal text-agro-muted ml-1">
                      ({stats.inconclusivePct}%)
                    </span>
                  ) : null}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-agro-ink font-medium">
                  <span className="h-2.5 w-2.5 rounded-full bg-agro-info" aria-hidden="true" />
                  <span>En curso</span>
                </span>
                <span className="font-bold text-agro-info tabular-nums">
                  {loading || error ? '—' : stats.inProgress}
                </span>
              </li>
            </ul>
          </div>

          {/* Acceso directo al último diagnóstico real */}
          <div className="pt-3 border-t border-agro-border/80">
            {!loading && !error && stats.latestItem && latestDescription ? (
              <Link
                to={`/diagnosticos/${encodeURIComponent(stats.latestItem.id)}`}
                className="group flex items-center justify-between gap-3 rounded-xl bg-agro-bg/75 hover:bg-agro-primary-soft/50 border border-agro-border/70 hover:border-agro-primary/35 px-3.5 py-2.5 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-agro-muted">
                    Último diagnóstico
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-agro-ink truncate">
                    {latestDescription.title}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-agro-primary-dark shrink-0">
                  <span>Abrir</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ) : (
              <p className="text-xs text-agro-muted text-center py-1">
                {loading
                  ? 'Consultando tu historial...'
                  : 'Tus últimos resultados aparecerán aquí en cuanto envíes tu primera foto.'}
              </p>
            )}
          </div>
        </article>
      </div>

      {/* Sección inferior: Lista viva de últimos diagnósticos con condición legible */}
      <article className="rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="p-5 sm:px-6 border-b border-agro-border/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-agro-ink">Últimos diagnósticos</h2>
            <p className="text-xs sm:text-sm text-agro-muted">
              Haz clic en cualquier registro para abrir su fotografía, confianza y recomendaciones.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadRecent()}
              disabled={loading}
              aria-label="Actualizar últimos diagnósticos"
              className="agro-btn-secondary text-sm px-3.5 rounded-xl"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Actualizar</span>
            </button>
            <Link
              to="/historial"
              className="inline-flex items-center gap-1 min-h-touch px-3.5 rounded-xl text-sm font-semibold text-agro-primary-dark hover:bg-agro-primary-soft transition-colors"
            >
              <span>Ver todos</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {loading ? (
            <LoadingState label="Cargando tus últimos diagnósticos..." />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void loadRecent()} />
          ) : recentItems.length === 0 ? (
            <EmptyState
              title="Todavía no tienes diagnósticos registrados"
              description="Sube una fotografía clara de una hoja de papa para recibir seguimiento por estado y orientación revisada."
              action={
                <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Crear mi primer diagnóstico</span>
                </Link>
              }
            />
          ) : (
            <ul className="space-y-2.5">
              {recentItems.map((item) => {
                const desc = describeDiagnosis(item);
                return (
                  <li key={item.id}>
                    <Link
                      to={`/diagnosticos/${encodeURIComponent(item.id)}`}
                      className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-agro-border/80 bg-agro-surface hover:bg-agro-bg/60 hover:border-agro-primary/45 px-4 py-3.5 transition-all"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <DiagnosisRowIcon tone={desc.tone} />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm sm:text-[15px] font-bold text-agro-ink group-hover:text-agro-primary-dark transition-colors truncate">
                              {desc.title}
                            </p>
                            <span className="px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-[11px] font-semibold text-agro-muted">
                              {formatShortDiagnosisRef(item.id)}
                            </span>
                          </div>
                          <p className="text-xs text-agro-muted truncate">
                            {desc.subtitle} ·{' '}
                            <span className="tabular-nums">{formatDateTimeEs(item.created_at)}</span>
                          </p>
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
      </article>

      <p className="text-xs text-agro-muted text-center">
        AgroDiagnóstico ofrece orientación técnica de apoyo para el cultivo de papa (extensible más
        adelante a maíz y otros cultivos); no emite certeza clínica ni sustituye el criterio de un
        profesional agronómico.
      </p>
    </section>
  );
}

export default HomePage;
