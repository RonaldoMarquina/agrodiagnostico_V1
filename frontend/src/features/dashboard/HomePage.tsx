import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  Camera,
  CheckCircle2,
  CloudOff,
  HelpCircle,
  History,
  RefreshCw,
  Sprout,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { createDiagnosesApi } from '../../shared/api/endpoints/diagnoses';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { CropCode, DiagnosisSummary } from '../../shared/api/types';
import {
  formatDateTimeEs,
  formatShortDiagnosisRef,
  getTimeOfDayGreeting,
} from '../../shared/lib/formatters';
import { offlineDiagnosisQueue } from '../../shared/lib/offlineQueue';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';
import { StatusBadge } from '../../shared/ui/StatusBadge';

const RECENT_PREVIEW_LIMIT = 6;

const QUICK_LINKS = [
  { to: '/historial', label: 'Historial', caption: 'Ver todos tus registros', Icon: History },
  { to: '/notificaciones', label: 'Notificaciones', caption: 'Avisos de resultados', Icon: Bell },
  { to: '/cuenta', label: 'Mi cuenta', caption: 'Perfil y seguridad', Icon: UserIcon },
  { to: '/ayuda', label: 'Ayuda y guía', caption: 'Consejos de foto y uso', Icon: HelpCircle },
];

const CROP_LABELS: Record<CropCode, string> = {
  POTATO: 'Papa',
  MAIZE: 'Maíz',
};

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
      latestAt: items[0]?.created_at ?? null,
    };
  }, [items, hasMore]);

  const recentItems = items.slice(0, RECENT_PREVIEW_LIMIT);
  const greeting = getTimeOfDayGreeting();

  return (
    <section aria-labelledby="home-heading" className="space-y-6">
      {/* Encabezado de bienvenida con CTA principal */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 id="home-heading" className="text-2xl sm:text-[30px] font-bold tracking-tight text-agro-ink">
            {greeting}, {user?.display_name ?? 'agricultor'}
          </h1>
          <p className="text-sm sm:text-base text-agro-muted">
            Consulta el estado de tus diagnósticos de papa o envía una nueva fotografía.
          </p>
        </div>

        <Link
          to="/diagnosticos/nuevo"
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-full bg-agro-primary hover:bg-agro-primary-dark text-white font-semibold shadow-sm transition-colors shrink-0"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          <span>Nuevo diagnóstico</span>
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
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
                Abre «Nuevo diagnóstico» para reintentar el envío con su clave idempotente o
                descartarla.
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

      {/* Fila Bento superior — jerarquía clara con ancla visual verde bosque */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Tarjeta Hero protagonista en verde bosque (5 cols) */}
        <article className="lg:col-span-5 relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#16291D] via-[#1B3524] to-[#122217] text-white border border-[#2D553B] shadow-md p-6 flex flex-col justify-between gap-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#4CAF50]/15 blur-2xl"
          />

          <div className="relative space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2E7D32] text-white text-xs font-semibold border border-[#9CE3AE]/30">
                <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cultivo de papa</span>
              </span>
              <span className="text-xs font-medium text-[#AEE8BC]">Apoyo orientativo</span>
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Evaluar una hoja hoy
              </h2>
              <p className="text-sm text-white/80 leading-relaxed">
                Toma una fotografía enfocada de la hoja afectada para iniciar un análisis y recibir
                orientación del catálogo revisado.
              </p>
            </div>

            <ul className="space-y-2 text-xs sm:text-sm text-white/90">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#9CE3AE] shrink-0" aria-hidden="true" />
                <span>Luz natural sin sombras fuertes sobre la hoja</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#9CE3AE] shrink-0" aria-hidden="true" />
                <span>Formatos admitidos: JPG, PNG o WebP hasta 10 MB</span>
              </li>
            </ul>
          </div>

          <div className="relative flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/diagnosticos/nuevo"
              className="inline-flex items-center justify-center gap-2 min-h-touch px-5 py-2.5 rounded-full bg-white text-[#16291D] hover:bg-[#EAF4EA] font-bold text-sm transition-colors shadow-sm flex-1 sm:flex-none"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Subir fotografía</span>
            </Link>
            <Link
              to="/ayuda"
              className="inline-flex items-center justify-center gap-1.5 min-h-touch px-3.5 rounded-full text-sm font-medium text-[#C8F0D2] hover:text-white hover:bg-white/10 transition-colors"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Guía fotográfica</span>
            </Link>
          </div>
        </article>

        {/* Tarjeta central de resumen real del historial con barra proporcional (4 cols) */}
        <article className="lg:col-span-4 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center px-3 py-1 rounded-full border border-agro-border bg-agro-bg text-agro-primary-dark text-xs font-semibold">
              Resumen de actividad
            </span>
            {!loading && !error && stats.latestAt ? (
              <span className="text-[11px] font-medium text-agro-muted truncate">
                Último: {formatDateTimeEs(stats.latestAt).split(',')[0]}
              </span>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="text-center space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-agro-muted">
                Diagnósticos recientes
              </p>
              <p className="text-5xl font-extrabold tracking-tight text-agro-ink tabular-nums leading-none">
                {loading || error ? '—' : stats.totalLabel}
              </p>
            </div>

            {/* Barra proporcional de distribución real */}
            <div className="space-y-1.5">
              <div
                aria-hidden="true"
                className="h-2.5 w-full rounded-full bg-agro-bg border border-agro-border/60 overflow-hidden flex"
              >
                {!loading && !error && stats.completedPct > 0 ? (
                  <span
                    className="h-full bg-agro-primary transition-all duration-300"
                    style={{ width: `${stats.completedPct}%` }}
                  />
                ) : null}
                {!loading && !error && stats.inProgressPct > 0 ? (
                  <span
                    className="h-full bg-agro-info transition-all duration-300"
                    style={{ width: `${stats.inProgressPct}%` }}
                  />
                ) : null}
                {!loading && !error && stats.inconclusivePct > 0 ? (
                  <span
                    className="h-full bg-[#D9820B] transition-all duration-300"
                    style={{ width: `${stats.inconclusivePct}%` }}
                  />
                ) : null}
              </div>
              <p className="text-[11px] text-center text-agro-muted">
                {loading || error
                  ? 'Consultando actividad...'
                  : stats.totalCount === 0
                    ? 'Aún no registras envíos en tu cuenta'
                    : 'Distribución por estado de tus envíos recientes'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-agro-border/80 text-center">
            <div className="rounded-xl bg-agro-primary-soft/60 px-2 py-2">
              <p className="text-lg font-bold text-agro-primary-dark tabular-nums leading-tight">
                {loading || error ? '—' : stats.completed}
              </p>
              <p className="text-[11px] font-medium text-agro-muted mt-0.5">Completados</p>
            </div>
            <div className="rounded-xl bg-agro-info-bg/70 px-2 py-2">
              <p className="text-lg font-bold text-agro-info tabular-nums leading-tight">
                {loading || error ? '—' : stats.inProgress}
              </p>
              <p className="text-[11px] font-medium text-agro-muted mt-0.5">En curso</p>
            </div>
            <div className="rounded-xl bg-agro-warn-bg/80 px-2 py-2">
              <p className="text-lg font-bold text-agro-warn tabular-nums leading-tight">
                {loading || error ? '—' : stats.inconclusive}
              </p>
              <p className="text-[11px] font-medium text-agro-muted mt-0.5 leading-tight">
                No concluyentes
              </p>
            </div>
          </div>
        </article>

        {/* Columna derecha de accesos rápidos sin redundancia ni cortes (3 cols) */}
        <div className="lg:col-span-3 flex flex-col justify-between gap-2.5">
          {QUICK_LINKS.map(({ to, label, caption, Icon }) => (
            <Link
              key={to}
              to={to}
              className="group flex-1 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-4 py-3 min-h-[62px] flex items-center justify-between gap-3 hover:border-agro-primary/60 hover:bg-agro-primary-soft/20 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-agro-bg text-agro-muted group-hover:bg-agro-primary-soft group-hover:text-agro-primary-dark flex items-center justify-center shrink-0 transition-colors">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-agro-ink leading-snug">{label}</p>
                  <p className="text-xs text-agro-muted leading-snug">{caption}</p>
                </div>
              </div>
              <span className="h-8 w-8 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0 group-hover:bg-agro-primary group-hover:text-white transition-colors">
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Sección inferior: Últimos diagnósticos con los 4 estados obligatorios */}
      <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-agro-ink">Últimos diagnósticos</h2>
            <p className="text-xs sm:text-sm text-agro-muted">
              Selecciona cualquier registro para ver la fotografía, estado y orientación disponible.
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
              className="inline-flex items-center gap-1 min-h-touch px-3 rounded-xl text-sm font-semibold text-agro-primary-dark hover:bg-agro-primary-soft transition-colors"
            >
              <span>Ver todos</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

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
          <>
            {/* Vista de tabla limpia en escritorio */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted">
                    <th className="py-3 px-3">N.º</th>
                    <th className="py-3 px-3">Referencia</th>
                    <th className="py-3 px-3">Cultivo</th>
                    <th className="py-3 px-3">Estado</th>
                    <th className="py-3 px-3">Fecha de envío</th>
                    <th className="py-3 px-3 text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border/70 text-sm">
                  {recentItems.map((item, index) => (
                    <tr
                      key={item.id}
                      className="hover:bg-agro-bg/70 transition-colors"
                    >
                      <td className="py-3.5 px-3 font-medium text-agro-muted tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3.5 px-3 font-semibold text-agro-ink font-mono text-xs sm:text-sm">
                        {formatShortDiagnosisRef(item.id)}
                      </td>
                      <td className="py-3.5 px-3 text-agro-ink font-medium">
                        {item.crop_code ? CROP_LABELS[item.crop_code] : '—'}
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="py-3.5 px-3 text-agro-muted">
                        {formatDateTimeEs(item.created_at)}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <Link
                          to={`/diagnosticos/${encodeURIComponent(item.id)}`}
                          className="inline-flex items-center gap-1 min-h-touch px-3 rounded-xl font-semibold text-agro-primary-dark hover:bg-agro-primary-soft transition-colors"
                        >
                          <span>Ver detalle</span>
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Vista en tarjetas apiladas para móvil (390 px, sin desbordamiento) */}
            <ul className="md:hidden space-y-3">
              {recentItems.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/diagnosticos/${encodeURIComponent(item.id)}`}
                    className="block rounded-xl border border-agro-border p-4 hover:border-agro-primary/60 transition-colors space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-sm font-semibold text-agro-ink">
                          {formatShortDiagnosisRef(item.id)}
                        </span>
                        {item.crop_code ? (
                          <span className="text-xs font-medium text-agro-muted">
                            · {CROP_LABELS[item.crop_code]}
                          </span>
                        ) : null}
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-agro-muted">
                      <span>{formatDateTimeEs(item.created_at)}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-agro-primary-dark">
                        Ver detalle
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </article>

      <p className="text-xs text-agro-muted text-center">
        AgroDiagnóstico ofrece orientación técnica de apoyo para el cultivo de papa (extensible más
        adelante a maíz y otros cultivos); no emite certeza clínica ni sustituye el criterio de un
        profesional agronómico.
      </p>
    </section>
  );
}
