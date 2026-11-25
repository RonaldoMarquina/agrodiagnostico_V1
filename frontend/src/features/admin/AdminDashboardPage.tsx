import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  Gauge,
  RefreshCw,
  ScrollText,
  Stethoscope,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminMetricsDailyPoint, AdminMetricsSummary } from '../../shared/api/types';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

const WINDOW_PRESETS = [
  { days: 7, label: '7 días' },
  { days: 30, label: '30 días' },
  { days: 90, label: '90 días' },
] as const;

function buildWindowRange(days: number): { from: string; to: string } {
  const now = new Date();
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    to: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
}

function formatShortDay(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function StatusDistributionGauge({
  total,
  segments,
}: {
  total: number;
  segments: { label: string; count: number; color: string }[];
}) {
  const radius = 84;
  const cx = 110;
  const cy = 102;
  const semiCircumference = Math.PI * radius;

  let accumulatedFraction = 0;
  const arcs =
    total > 0
      ? segments
          .filter((seg) => seg.count > 0)
          .map((seg) => {
            const fraction = seg.count / total;
            const dashLength = fraction * semiCircumference;
            const dashOffset = -accumulatedFraction * semiCircumference;
            accumulatedFraction += fraction;
            return { ...seg, dashLength, dashOffset };
          })
      : [];

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 220 120"
        className="w-full max-w-[240px] h-auto"
        role="img"
        aria-label={`Distribución de ${total} diagnósticos por estado`}
      >
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#E5EBE3"
          strokeWidth="18"
          strokeLinecap="round"
        />
        {arcs.map((arc) => (
          <path
            key={arc.label}
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={arc.color}
            strokeWidth="18"
            strokeDasharray={`${arc.dashLength} ${semiCircumference * 2}`}
            strokeDashoffset={arc.dashOffset}
          />
        ))}
        <text
          x={cx}
          y={cy - 22}
          textAnchor="middle"
          className="fill-[#1F2A24] text-3xl font-extrabold"
        >
          {total}
        </text>
        <text x={cx} y={cy - 2} textAnchor="middle" className="fill-[#5B6B61] text-xs font-medium">
          Diagnósticos
        </text>
      </svg>
    </div>
  );
}

function DailyTrendSvgChart({ series }: { series: AdminMetricsDailyPoint[] }) {
  const displayPoints = series.slice(-14);
  const maxVal = Math.max(1, ...displayPoints.map((pt) => pt.total));
  const chartWidth = 560;
  const chartHeight = 200;
  const padLeft = 34;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const slotWidth = displayPoints.length > 0 ? plotWidth / displayPoints.length : plotWidth;
  const barWidth = Math.max(10, Math.min(28, slotWidth * 0.56));

  const gridTicks = [0, Math.ceil(maxVal / 2), maxVal];

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Serie diaria de diagnósticos con ${displayPoints.length} días con actividad`}
      >
        {gridTicks.map((tick) => {
          const y = padTop + plotHeight - (tick / maxVal) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={chartWidth - padRight}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.14)"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="rgba(255,255,255,0.72)"
                fontSize="10"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {displayPoints.map((pt, index) => {
          const x = padLeft + index * slotWidth + (slotWidth - barWidth) / 2;
          const totalH = (pt.total / maxVal) * plotHeight;
          const compH = (pt.completed / maxVal) * plotHeight;
          const incH = (pt.inconclusive / maxVal) * plotHeight;
          const failH = (pt.failed / maxVal) * plotHeight;
          const otherH = Math.max(0, totalH - compH - incH - failH);

          const baseY = padTop + plotHeight;
          const yComp = baseY - compH;
          const yInc = yComp - incH;
          const yFail = yInc - failH;
          const yOther = yFail - otherH;

          return (
            <g key={pt.date}>
              <title>
                {`${pt.date}: ${pt.total} total (${pt.completed} completados, ${pt.inconclusive} no concluyentes, ${pt.failed} fallidos)`}
              </title>
              {otherH > 0 ? (
                <rect
                  x={x}
                  y={yOther}
                  width={barWidth}
                  height={otherH}
                  rx="3"
                  fill="rgba(255,255,255,0.35)"
                />
              ) : null}
              {failH > 0 ? (
                <rect x={x} y={yFail} width={barWidth} height={failH} rx="3" fill="#EF5350" />
              ) : null}
              {incH > 0 ? (
                <rect x={x} y={yInc} width={barWidth} height={incH} rx="3" fill="#FFD54F" />
              ) : null}
              {compH > 0 ? (
                <rect x={x} y={yComp} width={barWidth} height={compH} rx="3" fill="#66BB6A" />
              ) : null}
              <text
                x={x + barWidth / 2}
                y={chartHeight - 10}
                textAnchor="middle"
                fill="rgba(255,255,255,0.8)"
                fontSize="10"
              >
                {formatShortDay(pt.date)}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Tabla resumen accesible para lectores de pantalla */}
      <table className="sr-only">
        <caption>Serie diaria de diagnósticos</caption>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Total</th>
            <th>Completados</th>
            <th>No concluyentes</th>
            <th>Fallidos</th>
          </tr>
        </thead>
        <tbody>
          {displayPoints.map((pt) => (
            <tr key={pt.date}>
              <td>{pt.date}</td>
              <td>{pt.total}</td>
              <td>{pt.completed}</td>
              <td>{pt.inconclusive}</td>
              <td>{pt.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminDashboardPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [windowDays, setWindowDays] = useState<number>(30);
  const [summary, setSummary] = useState<AdminMetricsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const loadMetrics = useCallback(
    async (days: number) => {
      setLoading(true);
      setError(null);
      try {
        const range = buildWindowRange(days);
        const data = await api.getMetricsSummary(range);
        setSummary(data);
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
    void loadMetrics(windowDays);
  }, [loadMetrics, windowDays]);

  const inProgressCount =
    (summary?.by_status.PENDIENTE ?? 0) + (summary?.by_status.PROCESANDO ?? 0);
  const completedCount = summary?.by_status.COMPLETADO ?? 0;
  const inconclusiveCount = summary?.by_status.NO_CONCLUYENTE ?? 0;
  const failedCount = summary?.by_status.FALLIDO ?? 0;
  const cancelledCount = summary?.by_status.CANCELADO ?? 0;

  const gaugeSegments = [
    { label: 'Completados', count: completedCount, color: '#2E7D32' },
    { label: 'No concluyentes', count: inconclusiveCount, color: '#D9822B' },
    { label: 'En curso', count: inProgressCount, color: '#1565C0' },
    { label: 'Fallidos', count: failedCount, color: '#C62828' },
    { label: 'Cancelados', count: cancelledCount, color: '#5B6B61' },
  ];

  const reasonEntries = Object.entries(summary?.by_inconclusive_reason ?? {}).sort(
    (a, b) => b[1] - a[1],
  );

  return (
    <section aria-labelledby="admin-dashboard-heading" className="space-y-6">
      {/* Encabezado con píldoras de ventana temporal estilo Agrova */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 id="admin-dashboard-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Resumen administrativo
          </h1>
          <p className="text-sm text-agro-muted">
            Indicadores agregados reales de diagnósticos, estados y tendencia diaria (ventana máxima
            de 90 días).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Ventana de tiempo"
            className="inline-flex items-center gap-1 p-1 rounded-full bg-agro-surface border border-agro-border"
          >
            {WINDOW_PRESETS.map((preset) => {
              const active = windowDays === preset.days;
              return (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => setWindowDays(preset.days)}
                  aria-pressed={active}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs sm:text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-agro-primary text-white shadow-sm'
                      : 'text-agro-muted hover:text-agro-ink'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void loadMetrics(windowDays)}
            disabled={loading}
            aria-label="Actualizar resumen administrativo"
            className="agro-btn-secondary rounded-full text-sm px-3.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Calculando métricas operativas..." />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void loadMetrics(windowDays)} />
      ) : !summary || summary.total === 0 ? (
        <EmptyState
          title="Sin diagnósticos en la ventana seleccionada"
          description={`No se registraron diagnósticos en los últimos ${windowDays} días. Cambia el rango temporal o revisa la supervisión de diagnósticos.`}
          action={
            <Link to="/admin/diagnosticos" className="agro-btn-primary rounded-full">
              Ir a supervisión de diagnósticos
            </Link>
          }
        />
      ) : (
        <>
          {/* Fila KPI superior */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Total en {windowDays} días
                </span>
                <BarChart3 className="h-4 w-4 text-agro-primary" aria-hidden="true" />
              </div>
              <p className="text-3xl font-extrabold text-agro-ink tabular-nums">{summary.total}</p>
              <p className="text-xs text-agro-muted">{inProgressCount} en curso actualmente</p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">Completados</span>
                <CheckCircle2 className="h-4 w-4 text-agro-primary" aria-hidden="true" />
              </div>
              <p className="text-3xl font-extrabold text-agro-primary tabular-nums">
                {completedCount}
              </p>
              <p className="text-xs text-agro-muted">
                {Math.round((completedCount / summary.total) * 100)}% del total de la ventana
              </p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  No concluyentes
                </span>
                <AlertTriangle className="h-4 w-4 text-agro-warn" aria-hidden="true" />
              </div>
              <p className="text-3xl font-extrabold text-agro-warn tabular-nums">
                {inconclusiveCount}
              </p>
              <p className="text-xs text-agro-muted">
                {Math.round((inconclusiveCount / summary.total) * 100)}% · {failedCount} fallidos
              </p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Confianza promedio
                </span>
                <Gauge className="h-4 w-4 text-agro-info" aria-hidden="true" />
              </div>
              <p className="text-3xl font-extrabold text-agro-ink tabular-nums">
                {summary.average_confidence !== null
                  ? `${Math.round(summary.average_confidence * 100)}%`
                  : 'Sin datos'}
              </p>
              <p className="text-xs text-agro-muted">
                Calculada sobre diagnósticos con score registrado
              </p>
            </article>
          </div>

          {/* Grilla Bento inspirada en Agrova */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Izquierda: Semicírculo de distribución + motivos no concluyentes */}
            <div className="lg:col-span-5 space-y-5">
              <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-agro-ink">Distribución por estado</h2>
                  <Link
                    to="/admin/diagnosticos"
                    aria-label="Ir a supervisión de diagnósticos"
                    className="h-9 w-9 rounded-full border border-agro-border flex items-center justify-center text-agro-muted hover:text-agro-primary hover:border-agro-primary"
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                <StatusDistributionGauge total={summary.total} segments={gaugeSegments} />

                <ul className="space-y-2.5 pt-2 border-t border-agro-border/70 text-sm">
                  {gaugeSegments.map((seg) => {
                    const pct = summary.total > 0 ? Math.round((seg.count / summary.total) * 100) : 0;
                    return (
                      <li key={seg.label} className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-agro-ink font-medium">
                          <span
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: seg.color }}
                            aria-hidden="true"
                          />
                          <span>{seg.label}</span>
                        </span>
                        <span className="flex items-center gap-3 tabular-nums">
                          <span className="text-xs text-agro-muted">{pct}%</span>
                          <strong className="text-agro-ink min-w-[28px] text-right">
                            {seg.count}
                          </strong>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </article>

              <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-3.5">
                <h2 className="text-base font-bold text-agro-ink">Motivos de No concluyente</h2>
                {reasonEntries.length === 0 ? (
                  <p className="text-sm text-agro-muted">
                    No se registraron motivos de resultados no concluyentes en este periodo.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {reasonEntries.map(([code, count]) => {
                      const pct =
                        inconclusiveCount > 0 ? Math.round((count / inconclusiveCount) * 100) : 0;
                      return (
                        <li key={code} className="space-y-1">
                          <div className="flex items-center justify-between text-xs sm:text-sm">
                            <span className="font-mono font-semibold text-agro-ink">{code}</span>
                            <span className="text-agro-muted tabular-nums">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-agro-warn-bg overflow-hidden">
                            <div
                              className="h-full rounded-full bg-agro-warn"
                              style={{ width: `${Math.max(6, pct)}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            </div>

            {/* Derecha: Panel verde bosque con gráfica SVG diaria ligera */}
            <div className="lg:col-span-7 space-y-5">
              <article className="rounded-[24px] bg-gradient-to-br from-[#1B4332] via-agro-primary-dark to-[#0F2F16] text-white p-6 shadow-md space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold">Tendencia diaria</h2>
                    <p className="text-xs text-white/75">
                      Actividad diaria registrada en los últimos {windowDays} días (UTC)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-white/85">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#66BB6A]" aria-hidden="true" />
                      Completados
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#FFD54F]" aria-hidden="true" />
                      No concl.
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#EF5350]" aria-hidden="true" />
                      Fallidos
                    </span>
                  </div>
                </div>

                {summary.daily_series.length === 0 ? (
                  <p className="text-sm text-white/80 py-8 text-center">
                    Sin puntos diarios para graficar en este rango.
                  </p>
                ) : (
                  <DailyTrendSvgChart series={summary.daily_series} />
                )}
              </article>

              {/* Accesos rápidos a las operaciones clave de administración */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    to: '/admin/diagnosticos',
                    title: 'Supervisión de diagnósticos',
                    subtitle: 'Metadatos y foto auditada D-19',
                    Icon: Stethoscope,
                  },
                  {
                    to: '/admin/auditoria',
                    title: 'Auditoría unificada',
                    subtitle: 'Bitácoras Identity y Diagnosis',
                    Icon: ScrollText,
                  },
                  {
                    to: '/admin/modelos',
                    title: 'Modelos IA (solo lectura)',
                    subtitle: 'Estado de compuerta y políticas',
                    Icon: Cpu,
                  },
                  {
                    to: '/admin/monitoreo',
                    title: 'Monitoreo operativo',
                    subtitle: 'Readiness en tiempo real',
                    Icon: Activity,
                  },
                ].map(({ to, title, subtitle, Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    className="group rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 flex items-center justify-between gap-3 hover:border-agro-primary/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-10 w-10 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-agro-ink truncate">{title}</p>
                        <p className="text-xs text-agro-muted truncate">{subtitle}</p>
                      </div>
                    </div>
                    <ArrowUpRight
                      className="h-4 w-4 text-agro-muted group-hover:text-agro-primary shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default AdminDashboardPage;
