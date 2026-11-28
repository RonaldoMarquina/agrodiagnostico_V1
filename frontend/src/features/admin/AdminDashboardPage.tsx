import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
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
  TrendingUp,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type {
  AdminMetricsDailyPoint,
  AdminMetricsSummary,
  AdminSystemStatusResponse,
} from '../../shared/api/types';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

const WINDOW_PRESETS = [
  { days: 7, label: '7 días' },
  { days: 30, label: '30 días' },
  { days: 90, label: '90 días' },
] as const;

const INCONCLUSIVE_REASON_LABELS: Record<string, string> = {
  LOW_CONFIDENCE: 'Confianza visual insuficiente',
  BAD_IMAGE: 'Calidad de imagen insuficiente',
  UNSUPPORTED_CROP: 'Cultivo fuera de alcance',
  UNSUPPORTED_CLASS: 'Clase fuera de alcance',
  INACTIVE_GATE_BLOCKED: 'Modelo real bloqueado por compuerta',
};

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

type TrendChartMode = 'bars' | 'area';

function DailyTrendSvgChart({
  series,
  mode,
}: {
  series: AdminMetricsDailyPoint[];
  mode: TrendChartMode;
}) {
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const displayPoints = series.slice(-14);
  const maxVal = Math.max(1, ...displayPoints.map((pt) => pt.total));
  const chartWidth = 560;
  const chartHeight = 208;
  const padLeft = 34;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 30;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const slotWidth = displayPoints.length > 0 ? plotWidth / displayPoints.length : plotWidth;
  const barWidth = Math.max(12, Math.min(34, slotWidth * 0.54));

  const gridTicks = [0, Math.ceil(maxVal / 2), maxVal];
  const showValueLabels = displayPoints.length <= 10;

  const getAreaX = (idx: number) => {
    if (displayPoints.length <= 1) return padLeft + plotWidth / 2;
    return padLeft + (idx / (displayPoints.length - 1)) * plotWidth;
  };
  const getY = (val: number) => padTop + plotHeight - (val / maxVal) * plotHeight;

  const totalLinePts = displayPoints.map((pt, idx) => ({
    idx,
    pt,
    x: getAreaX(idx),
    y: getY(pt.total),
  }));
  const totalLinePath =
    totalLinePts.length >= 2
      ? totalLinePts
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ')
      : '';
  const totalAreaPath =
    totalLinePts.length >= 2
      ? `${totalLinePath} L ${totalLinePts[totalLinePts.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${totalLinePts[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`
      : '';

  const hoveredPoint =
    hoveredIdx !== null && displayPoints[hoveredIdx] ? displayPoints[hoveredIdx] : null;

  return (
    <div className="space-y-2.5">
      {/* Barra interactiva al pasar el cursor */}
      <div className="min-h-[24px] flex flex-wrap items-center justify-between gap-2 text-xs">
        {hoveredPoint ? (
          <div className="inline-flex flex-wrap items-center gap-2.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 font-mono text-[11px] text-white">
            <span className="font-bold text-[#9CE3AE]">{formatShortDay(hoveredPoint.date)}</span>
            <span>Total: {hoveredPoint.total}</span>
            <span className="text-[#86EFAC]">Comp: {hoveredPoint.completed}</span>
            <span className="text-[#FDE68A]">No concl: {hoveredPoint.inconclusive}</span>
            <span className="text-[#FCA5A5]">Fall: {hoveredPoint.failed}</span>
          </div>
        ) : (
          <span className="text-[11px] text-white/60">
            Pasa el cursor sobre cualquier día para inspeccionar el desglose exacto.
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label={`Serie diaria de diagnósticos con ${displayPoints.length} días con actividad`}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4ADE80" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#4ADE80" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {gridTicks.map((tick) => {
          const y = getY(tick);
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

        {mode === 'bars' ? (
          displayPoints.map((pt, index) => {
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
            const topY = baseY - totalH;
            const isHovered = hoveredIdx === index;

            return (
              <g
                key={pt.date}
                onMouseEnter={() => setHoveredIdx(index)}
                className="cursor-pointer"
              >
                <title>
                  {`${pt.date}: ${pt.total} total (${pt.completed} completados, ${pt.inconclusive} no concluyentes, ${pt.failed} fallidos)`}
                </title>
                {isHovered ? (
                  <rect
                    x={padLeft + index * slotWidth + 2}
                    y={padTop}
                    width={Math.max(0, slotWidth - 4)}
                    height={plotHeight}
                    rx="8"
                    fill="rgba(255,255,255,0.06)"
                  />
                ) : null}
                {otherH > 0 ? (
                  <rect
                    x={x}
                    y={yOther}
                    width={barWidth}
                    height={otherH}
                    rx="4"
                    fill="rgba(255,255,255,0.35)"
                  />
                ) : null}
                {failH > 0 ? (
                  <rect x={x} y={yFail} width={barWidth} height={failH} rx="4" fill="#EF5350" />
                ) : null}
                {incH > 0 ? (
                  <rect x={x} y={yInc} width={barWidth} height={incH} rx="4" fill="#F6C86E" />
                ) : null}
                {compH > 0 ? (
                  <rect x={x} y={yComp} width={barWidth} height={compH} rx="4" fill="#66BB6A" />
                ) : null}
                {showValueLabels || isHovered ? (
                  <text
                    x={x + barWidth / 2}
                    y={topY - 6}
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.95)"
                    fontSize="11"
                    fontWeight="700"
                  >
                    {pt.total}
                  </text>
                ) : null}
                <text
                  x={x + barWidth / 2}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  fill={isHovered ? '#FFFFFF' : 'rgba(255,255,255,0.8)'}
                  fontSize="10"
                  fontWeight={isHovered ? '700' : '400'}
                >
                  {formatShortDay(pt.date)}
                </text>
              </g>
            );
          })
        ) : (
          <>
            {totalAreaPath ? <path d={totalAreaPath} fill={`url(#${gradId})`} /> : null}
            {totalLinePath ? (
              <path
                d={totalLinePath}
                fill="none"
                stroke="#4ADE80"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {totalLinePts.map((p) => {
              const isHovered = hoveredIdx === p.idx;
              return (
                <g
                  key={p.pt.date}
                  onMouseEnter={() => setHoveredIdx(p.idx)}
                  className="cursor-crosshair"
                >
                  <title>
                    {`${p.pt.date}: ${p.pt.total} total (${p.pt.completed} completados, ${p.pt.inconclusive} no concluyentes, ${p.pt.failed} fallidos)`}
                  </title>
                  {isHovered ? (
                    <line
                      x1={p.x}
                      y1={padTop}
                      x2={p.x}
                      y2={padTop + plotHeight}
                      stroke="rgba(255,255,255,0.28)"
                      strokeDasharray="3 3"
                    />
                  ) : null}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered || totalLinePts.length === 1 ? 10 : 0}
                    fill="#4ADE80"
                    fillOpacity="0.22"
                  />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered || totalLinePts.length === 1 ? 4.8 : 3.5}
                    fill="#4ADE80"
                    stroke="#122217"
                    strokeWidth="2"
                  />
                  {showValueLabels || isHovered ? (
                    <text
                      x={p.x}
                      y={p.y - 10}
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.95)"
                      fontSize="11"
                      fontWeight="700"
                    >
                      {p.pt.total}
                    </text>
                  ) : null}
                  <text
                    x={p.x}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    fill={isHovered ? '#FFFFFF' : 'rgba(255,255,255,0.8)'}
                    fontSize="10"
                    fontWeight={isHovered ? '700' : '400'}
                  >
                    {formatShortDay(p.pt.date)}
                  </text>
                  <rect
                    x={Math.max(padLeft, p.x - 18)}
                    y={padTop}
                    width={36}
                    height={plotHeight}
                    fill="transparent"
                  />
                </g>
              );
            })}
          </>
        )}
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

function LiveSystemPulseStrip({
  status,
  historyMs,
}: {
  status: AdminSystemStatusResponse;
  historyMs: number[];
}) {
  const okCount = status.services.filter((s) => s.status === 'OK').length;
  const totalCount = status.services.length;
  const latestMs = historyMs[historyMs.length - 1] ?? null;

  const sparkW = 148;
  const sparkH = 34;
  const maxMs = Math.max(20, ...historyMs, 1);
  const sparkPts = historyMs.map((val, idx) => {
    const x = historyMs.length <= 1 ? sparkW - 4 : 4 + (idx / (historyMs.length - 1)) * (sparkW - 8);
    const y = sparkH - 5 - (val / maxMs) * (sparkH - 10);
    return { x, y };
  });
  const sparkPath =
    sparkPts.length >= 2
      ? sparkPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ')
      : '';

  const strokeColor =
    status.overall_status === 'OK'
      ? '#2E7D32'
      : status.overall_status === 'DEGRADED'
        ? '#D97706'
        : '#DC2626';

  return (
    <Link
      to="/admin/monitoreo"
      className="group rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-agro-primary/60 hover:bg-agro-primary-soft/15 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="h-9 w-9 rounded-xl bg-[#16291D] text-[#9CE3AE] flex items-center justify-center shrink-0">
          <TrendingUp className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-agro-ink">Pulso del sistema en vivo</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-agro-primary-soft text-agro-primary-dark text-[10px] font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-agro-primary" aria-hidden="true" />
              {status.overall_status}
            </span>
          </div>
          <p className="text-xs text-agro-muted truncate">
            {okCount}/{totalCount} servicios operativos
            {latestMs !== null ? ` · Latencia prom. ${Math.round(latestMs)}ms` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <svg
          viewBox={`0 0 ${sparkW} ${sparkH}`}
          className="w-[132px] h-[30px]"
          aria-hidden="true"
        >
          {sparkPath ? (
            <path
              d={sparkPath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {sparkPts.length > 0 ? (
            <circle
              cx={sparkPts[sparkPts.length - 1].x}
              cy={sparkPts[sparkPts.length - 1].y}
              r="3"
              fill={strokeColor}
            />
          ) : null}
        </svg>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-agro-primary-dark group-hover:underline">
          <span>Monitor</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function AdminDashboardPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [windowDays, setWindowDays] = useState<number>(30);
  const [trendMode, setTrendMode] = useState<TrendChartMode>('bars');
  const [summary, setSummary] = useState<AdminMetricsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [liveStatus, setLiveStatus] = useState<AdminSystemStatusResponse | null>(null);
  const [pulseHistoryMs, setPulseHistoryMs] = useState<number[]>([]);
  const pulseInFlightRef = useRef(false);

  const pollSystemPulse = useCallback(async () => {
    if (pulseInFlightRef.current) return;
    pulseInFlightRef.current = true;
    try {
      const data = await api.getSystemStatus();
      if (!data || !Array.isArray(data.services)) return;
      setLiveStatus(data);
      const valid = data.services
        .map((s) => s.latency_ms)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (valid.length > 0) {
        const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
        setPulseHistoryMs((prev) => [...prev.slice(-15), avg]);
      }
    } catch {
      // Silencioso: el pulso es complementario y nunca bloquea las métricas
    } finally {
      pulseInFlightRef.current = false;
    }
  }, [api]);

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

  useEffect(() => {
    if (!summary || summary.total === 0) return;
    void pollSystemPulse();
    const timer = window.setInterval(() => {
      void pollSystemPulse();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [summary, pollSystemPulse]);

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
      {/* Encabezado con píldoras de ventana temporal */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1
            id="admin-dashboard-heading"
            className="text-2xl sm:text-[30px] font-bold tracking-tight text-agro-ink"
          >
            Resumen administrativo
          </h1>
          <p className="text-sm sm:text-base text-agro-muted">
            Indicadores agregados reales de diagnósticos, estados y tendencia diaria (ventana máxima
            de 90 días).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Ventana de tiempo"
            className="inline-flex items-center gap-1 p-1 rounded-full bg-agro-surface border border-agro-border shadow-sm"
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
                      ? 'bg-[#16291D] text-white shadow-sm'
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
          {/* Fila KPI superior con contenedores de ícono coherentes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Total en {windowDays} días
                </span>
                <span className="h-9 w-9 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="text-3xl font-extrabold text-agro-ink tabular-nums">{summary.total}</p>
              <p className="text-xs text-agro-muted">{inProgressCount} en curso actualmente</p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Completados
                </span>
                <span className="h-9 w-9 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="text-3xl font-extrabold text-agro-primary tabular-nums">
                {completedCount}
              </p>
              <p className="text-xs text-agro-muted">
                {Math.round((completedCount / summary.total) * 100)}% del total de la ventana
              </p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  No concluyentes
                </span>
                <span className="h-9 w-9 rounded-xl bg-agro-warn-bg text-agro-warn flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="text-3xl font-extrabold text-agro-warn tabular-nums">
                {inconclusiveCount}
              </p>
              <p className="text-xs text-agro-muted">
                {Math.round((inconclusiveCount / summary.total) * 100)}% · {failedCount} fallidos
              </p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Confianza promedio
                </span>
                <span className="h-9 w-9 rounded-xl bg-agro-info-bg text-agro-info flex items-center justify-center shrink-0">
                  <Gauge className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              {summary.average_confidence !== null ? (
                <p className="text-3xl font-extrabold text-agro-ink tabular-nums">
                  {Math.round(summary.average_confidence * 100)}%
                </p>
              ) : (
                <p className="text-2xl font-bold text-agro-muted pt-1">Sin datos</p>
              )}
              <p className="text-xs text-agro-muted">
                Calculada sobre diagnósticos con puntuación registrada
              </p>
            </article>
          </div>

          {/* Grilla principal */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Izquierda: Semicírculo de distribución + motivos no concluyentes */}
            <div className="lg:col-span-5 space-y-5">
              <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-agro-ink">Distribución por estado</h2>
                  <Link
                    to="/admin/diagnosticos"
                    aria-label="Ir a supervisión de diagnósticos"
                    className="h-9 w-9 rounded-full border border-agro-border flex items-center justify-center text-agro-muted hover:text-agro-primary hover:border-agro-primary transition-colors"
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
                      const readableLabel = INCONCLUSIVE_REASON_LABELS[code];
                      return (
                        <li key={code} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {readableLabel ? (
                                <span className="font-semibold text-agro-ink">{readableLabel}</span>
                              ) : null}
                              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border text-agro-muted">
                                {code}
                              </span>
                            </div>
                            <span className="text-agro-muted font-medium tabular-nums shrink-0">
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

            {/* Derecha: Panel verde bosque unificado con gráfica SVG diaria */}
            <div className="lg:col-span-7 space-y-5">
              <article className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#16291D] via-[#1B3524] to-[#122217] border border-[#2D553B] text-white p-6 shadow-md space-y-5">
                <div
                  aria-hidden="true"
                  className="agro-grid-dark pointer-events-none absolute inset-0 opacity-45"
                />
                <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold">Tendencia diaria</h2>
                    <p className="text-xs text-white/75">
                      Actividad diaria registrada en los últimos {windowDays} días (UTC)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      role="group"
                      aria-label="Tipo de gráfico"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-white/10 border border-white/15"
                    >
                      <button
                        type="button"
                        onClick={() => setTrendMode('bars')}
                        aria-pressed={trendMode === 'bars'}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                          trendMode === 'bars'
                            ? 'bg-white text-[#122217]'
                            : 'text-white/80 hover:text-white'
                        }`}
                      >
                        Barras
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrendMode('area')}
                        aria-pressed={trendMode === 'area'}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                          trendMode === 'area'
                            ? 'bg-white text-[#122217]'
                            : 'text-white/80 hover:text-white'
                        }`}
                      >
                        Área
                      </button>
                    </div>
                  </div>
                </div>

                <div className="relative z-10 flex flex-wrap items-center gap-3 text-xs text-white/85">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#66BB6A]" aria-hidden="true" />
                    Completados
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F6C86E]" aria-hidden="true" />
                    No concluyentes
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#EF5350]" aria-hidden="true" />
                    Fallidos
                  </span>
                </div>

                <div className="relative z-10">
                  {summary.daily_series.length === 0 ? (
                    <p className="text-sm text-white/80 py-8 text-center">
                      Sin puntos diarios para graficar en este rango.
                    </p>
                  ) : (
                    <DailyTrendSvgChart series={summary.daily_series} mode={trendMode} />
                  )}
                </div>
              </article>

              {/* Pulso del sistema en tiempo real con mini sparkline */}
              {liveStatus ? (
                <LiveSystemPulseStrip status={liveStatus} historyMs={pulseHistoryMs} />
              ) : null}

              {/* Accesos rápidos a las operaciones clave de administración */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    to: '/admin/diagnosticos',
                    title: 'Supervisión de diagnósticos',
                    subtitle: 'Metadatos y acceso auditado a fotografías',
                    Icon: Stethoscope,
                  },
                  {
                    to: '/admin/auditoria',
                    title: 'Auditoría unificada',
                    subtitle: 'Bitácoras de identidad y diagnósticos',
                    Icon: ScrollText,
                  },
                  {
                    to: '/admin/modelos',
                    title: 'Modelos IA (solo lectura)',
                    subtitle: 'Estado de compuerta y políticas activas',
                    Icon: Cpu,
                  },
                  {
                    to: '/admin/monitoreo',
                    title: 'Monitoreo operativo',
                    subtitle: 'Estado de servicios en tiempo real',
                    Icon: Activity,
                  },
                ].map(({ to, title, subtitle, Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    className="group rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 flex items-center justify-between gap-3 hover:border-agro-primary/60 hover:bg-agro-primary-soft/15 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-10 w-10 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0 group-hover:bg-agro-primary group-hover:text-white transition-colors">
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
