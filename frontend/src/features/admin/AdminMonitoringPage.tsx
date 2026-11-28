import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  Pause,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type {
  AdminSystemServiceStatus,
  AdminSystemStatusResponse,
} from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { ErrorState, LoadingState } from '../../shared/ui/StateViews';

const MAX_SAMPLES = 24;
const POLL_INTERVAL_MS = 5000;

interface LatencySample {
  id: number;
  timeLabel: string;
  iso: string;
  avgLatencyMs: number | null;
  byService: Record<string, number | null>;
}

const SERVICE_DESCRIPTIONS: Record<string, string> = {
  identity: 'Autenticación, usuarios y sesiones',
  diagnosis: 'Flujo de diagnósticos y catálogo',
  ai_inference: 'Motor técnico de inferencia',
  notification: 'Avisos internos y correo',
  assistant: 'Asistente guiado opcional',
};

const SERVICE_COLORS: Record<string, string> = {
  ALL: '#4ADE80',
  identity: '#34D399',
  diagnosis: '#60A5FA',
  ai_inference: '#FBBF24',
  notification: '#C084FC',
  assistant: '#2DD4BF',
};

function getServiceColor(key: string): string {
  return SERVICE_COLORS[key] ?? '#4ADE80';
}

function formatClockLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function getServiceBadge(status: AdminSystemServiceStatus['status']) {
  if (status === 'OK') {
    return {
      label: 'Operativo (OK)',
      classes: 'bg-agro-primary-soft text-agro-primary-dark border-agro-primary/30',
      Icon: CheckCircle2,
    };
  }
  if (status === 'DEGRADED' || status === 'UNKNOWN') {
    return {
      label: status === 'DEGRADED' ? 'Degradado' : 'Sin respuesta',
      classes: 'bg-agro-warn-bg text-agro-warn border-agro-warn/30',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Caído (DOWN)',
    classes: 'bg-agro-error-bg text-agro-error border-agro-error/30',
    Icon: XCircle,
  };
}

function LiveLatencyTradingChart({
  samples,
  serviceNames,
  selectedSeries,
  onSelectSeries,
  isLive,
  onToggleLive,
  refreshing,
}: {
  samples: LatencySample[];
  serviceNames: string[];
  selectedSeries: string;
  onSelectSeries: (key: string) => void;
  isLive: boolean;
  onToggleLive: () => void;
  refreshing: boolean;
}) {
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeColor = getServiceColor(selectedSeries);

  const getValue = useCallback(
    (sample: LatencySample, key: string): number | null =>
      key === 'ALL' ? sample.avgLatencyMs : (sample.byService[key] ?? null),
    [],
  );

  const activeValues = useMemo(
    () =>
      samples
        .map((s) => getValue(s, selectedSeries))
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
    [samples, selectedSeries, getValue],
  );

  const allNumericValues = useMemo(() => {
    const vals: number[] = [];
    for (const s of samples) {
      if (selectedSeries === 'ALL') {
        if (s.avgLatencyMs !== null) vals.push(s.avgLatencyMs);
        for (const name of serviceNames) {
          const v = s.byService[name];
          if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
        }
      } else {
        const v = getValue(s, selectedSeries);
        if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
      }
    }
    return vals;
  }, [samples, selectedSeries, serviceNames, getValue]);

  const rawMax = allNumericValues.length > 0 ? Math.max(...allNumericValues) : 50;
  const yMax = Math.max(20, Math.ceil((rawMax * 1.25) / 10) * 10);
  const yTicks = [0, Math.round(yMax / 3), Math.round((yMax * 2) / 3), yMax];

  const width = 760;
  const height = 220;
  const padLeft = 18;
  const padRight = 64;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (idx: number, total: number) => {
    if (total <= 1) return padLeft + plotW;
    return padLeft + (idx / (total - 1)) * plotW;
  };
  const getY = (val: number) => padTop + plotH - (Math.min(Math.max(val, 0), yMax) / yMax) * plotH;

  const activePoints = samples
    .map((s, idx) => {
      const val = getValue(s, selectedSeries);
      if (val === null) return null;
      return { idx, x: getX(idx, samples.length), y: getY(val), val, timeLabel: s.timeLabel };
    })
    .filter((pt): pt is NonNullable<typeof pt> => pt !== null);

  const linePath =
    activePoints.length >= 2
      ? activePoints
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ')
      : '';

  const areaPath =
    activePoints.length >= 2
      ? `${linePath} L ${activePoints[activePoints.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${activePoints[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const latestPoint = activePoints[activePoints.length - 1] ?? null;
  const prevPoint = activePoints.length >= 2 ? activePoints[activePoints.length - 2] : null;
  const deltaMs = latestPoint && prevPoint ? Math.round(latestPoint.val - prevPoint.val) : null;

  const inspectedSample =
    hoveredIdx !== null && samples[hoveredIdx] ? samples[hoveredIdx] : samples[samples.length - 1];
  const inspectedVal = inspectedSample ? getValue(inspectedSample, selectedSeries) : null;

  const minVal = activeValues.length > 0 ? Math.min(...activeValues) : null;
  const maxVal = activeValues.length > 0 ? Math.max(...activeValues) : null;
  const avgVal =
    activeValues.length > 0
      ? Math.round(activeValues.reduce((acc, v) => acc + v, 0) / activeValues.length)
      : null;

  const hoveredPoint =
    hoveredIdx !== null ? (activePoints.find((pt) => pt.idx === hoveredIdx) ?? null) : null;
  const markerPoint = hoveredPoint ?? latestPoint;

  return (
    <article className="rounded-2xl bg-gradient-to-br from-[#0F2117] via-[#152B1E] to-[#0C1A12] border border-[#2D553B] text-white p-5 sm:p-6 shadow-md space-y-4">
      {/* Cabecera estilo terminal / monitor en vivo */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9CE3AE]">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Telemetría de latencia</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isLive
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-white/10 border-white/15 text-white/75'
              }`}
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {isLive ? (
                  <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                ) : null}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    isLive ? 'bg-emerald-400' : 'bg-white/50'
                  }`}
                />
              </span>
              <span>{isLive ? 'En vivo · 5s' : 'En pausa'}</span>
            </span>
            <span className="text-[11px] font-mono text-white/60 tabular-nums">
              {samples.length} {samples.length === 1 ? 'lectura' : 'lecturas'}
              {refreshing ? ' · midiendo…' : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <p className="text-2xl sm:text-3xl font-extrabold tracking-tight font-mono tabular-nums text-white">
              {inspectedVal !== null ? `${Math.round(inspectedVal)}ms` : '—'}
            </p>
            <span className="text-xs text-white/70">
              {selectedSeries === 'ALL' ? 'Promedio global' : `Servicio ${selectedSeries}`}
              {inspectedSample ? ` · ${inspectedSample.timeLabel}` : ''}
            </span>
            {deltaMs !== null && hoveredPoint === null ? (
              <span
                className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-full ${
                  deltaMs <= 0
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {deltaMs > 0 ? `+${deltaMs}ms` : `${deltaMs}ms`}
              </span>
            ) : null}
          </div>
        </div>

        {/* Estadísticas de la sesión + botón Pausar/Reanudar */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] border border-white/10 px-3.5 py-2 text-xs font-mono tabular-nums">
            <div>
              <span className="block text-[10px] uppercase text-white/50">Mín</span>
              <span className="font-semibold text-emerald-300">
                {minVal !== null ? `${Math.round(minVal)}ms` : '—'}
              </span>
            </div>
            <span className="h-5 w-px bg-white/10" aria-hidden="true" />
            <div>
              <span className="block text-[10px] uppercase text-white/50">Prom</span>
              <span className="font-semibold text-white">
                {avgVal !== null ? `${avgVal}ms` : '—'}
              </span>
            </div>
            <span className="h-5 w-px bg-white/10" aria-hidden="true" />
            <div>
              <span className="block text-[10px] uppercase text-white/50">Máx</span>
              <span className="font-semibold text-amber-300">
                {maxVal !== null ? `${Math.round(maxVal)}ms` : '—'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleLive}
            className="inline-flex items-center gap-1.5 min-h-touch px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
          >
            {isLive ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reanudar</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Selector de series */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Seleccionar serie de latencia">
        <button
          type="button"
          onClick={() => onSelectSeries('ALL')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
            selectedSeries === 'ALL'
              ? 'bg-white text-[#122217] shadow-sm'
              : 'bg-white/10 text-white/80 hover:bg-white/15 hover:text-white'
          }`}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: getServiceColor('ALL') }}
            aria-hidden="true"
          />
          <span>Promedio</span>
        </button>

        {serviceNames.map((name) => {
          const active = selectedSeries === name;
          return (
            <button
              key={name}
              type="button"
              onClick={() => onSelectSeries(name)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold transition-colors ${
                active
                  ? 'bg-white text-[#122217] shadow-sm'
                  : 'bg-white/10 text-white/80 hover:bg-white/15 hover:text-white'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getServiceColor(name) }}
                aria-hidden="true"
              />
              <span>{name}</span>
            </button>
          );
        })}
      </div>

      {/* Lienzo SVG estilo trading */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-2 sm:p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Gráfico de latencia en tiempo real para ${
            selectedSeries === 'ALL' ? 'el promedio de servicios' : selectedSeries
          }`}
          className="w-full h-[210px] sm:h-[235px] select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={activeColor} stopOpacity="0.34" />
              <stop offset="100%" stopColor={activeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Cuadrícula horizontal + eje derecho estilo mercado */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.09)"
                  strokeDasharray="3 4"
                />
                <text
                  x={width - padRight + 8}
                  y={y + 4}
                  fontSize="10"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                  fill="rgba(255,255,255,0.55)"
                >
                  {tick}ms
                </text>
              </g>
            );
          })}

          {/* Líneas secundarias tenues por servicio cuando se ve el promedio */}
          {selectedSeries === 'ALL' && samples.length >= 2
            ? serviceNames.map((name) => {
                const pts = samples
                  .map((s, idx) => {
                    const v = s.byService[name];
                    if (v === null || v === undefined) return null;
                    return { x: getX(idx, samples.length), y: getY(v) };
                  })
                  .filter((pt): pt is { x: number; y: number } => pt !== null);
                if (pts.length < 2) return null;
                const d = pts
                  .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                  .join(' ');
                return (
                  <path
                    key={name}
                    d={d}
                    fill="none"
                    stroke={getServiceColor(name)}
                    strokeOpacity="0.28"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                );
              })
            : null}

          {/* Línea de referencia horizontal del valor actual (estilo TradingView) */}
          {markerPoint ? (
            <g>
              <line
                x1={padLeft}
                y1={markerPoint.y}
                x2={width - padRight}
                y2={markerPoint.y}
                stroke={activeColor}
                strokeOpacity="0.38"
                strokeDasharray="4 4"
              />
              <rect
                x={width - padRight + 3}
                y={markerPoint.y - 9}
                width={56}
                height={18}
                rx={5}
                fill={activeColor}
              />
              <text
                x={width - padRight + 31}
                y={markerPoint.y + 3.5}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
                fill="#0C1A12"
              >
                {Math.round(markerPoint.val)}ms
              </text>
            </g>
          ) : null}

          {/* Área degradada y línea principal */}
          {areaPath ? <path d={areaPath} fill={`url(#${gradId})`} /> : null}
          {linePath ? (
            <path
              d={linePath}
              fill="none"
              stroke={activeColor}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Crosshair vertical en hover */}
          {hoveredPoint ? (
            <line
              x1={hoveredPoint.x}
              y1={padTop}
              x2={hoveredPoint.x}
              y2={padTop + plotH}
              stroke="rgba(255,255,255,0.28)"
              strokeDasharray="3 3"
            />
          ) : null}

          {/* Puntos interactivos */}
          {activePoints.map((pt, i) => {
            const isLast = i === activePoints.length - 1;
            const isHovered = hoveredIdx === pt.idx;
            return (
              <g key={pt.idx}>
                {isLast ? (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={9}
                    fill={activeColor}
                    fillOpacity="0.22"
                  />
                ) : null}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered || isLast ? 4.5 : 2.5}
                  fill={isHovered || isLast ? activeColor : '#0F2117'}
                  stroke={activeColor}
                  strokeWidth={isHovered || isLast ? 2 : 1.5}
                />
                {/* Zona invisible amplia para hover fluido */}
                <rect
                  x={Math.max(padLeft, pt.x - 16)}
                  y={padTop}
                  width={32}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoveredIdx(pt.idx)}
                />
              </g>
            );
          })}

          {/* Etiquetas de hora en eje X */}
          {samples.length > 0
            ? [0, Math.floor((samples.length - 1) / 2), samples.length - 1]
                .filter((idx, i, arr) => arr.indexOf(idx) === i)
                .map((idx) => (
                  <text
                    key={`x-${idx}`}
                    x={getX(idx, samples.length)}
                    y={height - 8}
                    textAnchor={
                      samples.length === 1 || idx === samples.length - 1
                        ? 'end'
                        : idx === 0
                          ? 'start'
                          : 'middle'
                    }
                    fontSize="10"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                    fill="rgba(255,255,255,0.5)"
                  >
                    {samples[idx].timeLabel}
                  </text>
                ))
            : null}
        </svg>

        {samples.length < 2 ? (
          <p className="text-[11px] text-white/65 text-center pt-1">
            Primera lectura real registrada. La curva continua se trazará automáticamente conforme
            lleguen las siguientes mediciones cada 5 s (o al pulsar <strong>Volver a verificar</strong>).
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function AdminMonitoringPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [statusData, setStatusData] = useState<AdminSystemStatusResponse | null>(null);
  const [samples, setSamples] = useState<LatencySample[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<string>('ALL');
  const [isLive, setIsLive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const sampleSeqRef = useRef(0);
  const inFlightRef = useRef(false);

  const loadStatus = useCallback(
    async (options?: { silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const silent = Boolean(options?.silent);
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      try {
        const data = await api.getSystemStatus();
        setStatusData(data);
        setError(null);

        const byService: Record<string, number | null> = {};
        const validLatencies: number[] = [];
        for (const svc of data.services) {
          byService[svc.name] = svc.latency_ms;
          if (typeof svc.latency_ms === 'number' && Number.isFinite(svc.latency_ms)) {
            validLatencies.push(svc.latency_ms);
          }
        }
        const avgLatencyMs =
          validLatencies.length > 0
            ? validLatencies.reduce((sum, v) => sum + v, 0) / validLatencies.length
            : null;

        sampleSeqRef.current += 1;
        const nextSample: LatencySample = {
          id: sampleSeqRef.current,
          timeLabel: formatClockLabel(data.checked_at),
          iso: data.checked_at,
          avgLatencyMs,
          byService,
        };
        setSamples((prev) => [...prev.slice(-(MAX_SAMPLES - 1)), nextSample]);
      } catch (err) {
        if (!silent) {
          if (err instanceof ApiClientError) {
            setError(
              resolveUserError(
                { status: err.status, code: err.code, correlationId: err.correlationId },
                'generic',
              ),
            );
          } else {
            setError(resolveUserError({ isNetworkError: true }, 'generic'));
          }
        }
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [api],
  );

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!isLive) return;
    const timer = window.setInterval(() => {
      void loadStatus({ silent: true });
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isLive, loadStatus]);

  const degradedServices = useMemo(
    () => (statusData?.services ?? []).filter((svc) => svc.status !== 'OK'),
    [statusData],
  );

  const serviceNames = useMemo(
    () => (statusData?.services ?? []).map((s) => s.name),
    [statusData],
  );

  const maxCurrentLatency = useMemo(() => {
    const vals = (statusData?.services ?? [])
      .map((s) => s.latency_ms)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    return Math.max(50, ...vals);
  }, [statusData]);

  const overallColorClass =
    statusData?.overall_status === 'OK'
      ? 'text-agro-primary'
      : statusData?.overall_status === 'DEGRADED'
        ? 'text-agro-warn'
        : 'text-agro-error';

  const overallIconBgClass =
    statusData?.overall_status === 'OK'
      ? 'bg-agro-primary-soft text-agro-primary'
      : statusData?.overall_status === 'DEGRADED'
        ? 'bg-agro-warn-bg text-agro-warn'
        : 'bg-agro-error-bg text-agro-error';

  return (
    <section aria-labelledby="admin-monitoring-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 id="admin-monitoring-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Monitoreo operativo
          </h1>
          <p className="text-sm text-agro-muted">
            Estado consolidado de disponibilidad de los servicios internos, latencia en tiempo real,
            outbox pendiente y mensajes en cuarentena (DLQ).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus({ silent: Boolean(statusData) })}
          disabled={loading || refreshing}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto shrink-0"
        >
          <RefreshCw
            className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Volver a verificar</span>
        </button>
      </div>

      {loading && !statusData ? (
        <LoadingState label="Verificando salud de los servicios..." />
      ) : error && !statusData ? (
        <ErrorState
          error={error ?? resolveUserError({ status: 500 }, 'generic')}
          onRetry={() => void loadStatus()}
        />
      ) : statusData ? (
        <>
          {/* Resumen global + contadores outbox / DLQ */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Estado global
                </span>
                <span
                  className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${overallIconBgClass}`}
                >
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p className={`text-3xl font-extrabold font-mono ${overallColorClass}`}>
                  {statusData.overall_status}
                </p>
                <p className="text-xs text-agro-muted flex items-center gap-1.5 mt-1">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Verificado: {formatDateTimeEs(statusData.checked_at)}</span>
                </p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Outbox pendiente
                </span>
                <span
                  className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                    statusData.outbox_pending_count > 0
                      ? 'bg-agro-warn-bg text-agro-warn'
                      : 'bg-agro-info-bg text-agro-info'
                  }`}
                >
                  <Inbox className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p
                  className={`text-3xl font-extrabold tabular-nums ${
                    statusData.outbox_pending_count > 0 ? 'text-agro-warn' : 'text-agro-ink'
                  }`}
                >
                  {statusData.outbox_pending_count}
                </p>
                <p className="text-xs text-agro-muted mt-1">Eventos pendientes de publicación</p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Cuarentena / DLQ
                </span>
                <span
                  className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                    statusData.quarantine_count > 0
                      ? 'bg-agro-error-bg text-agro-error'
                      : 'bg-agro-warn-bg text-agro-warn'
                  }`}
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p
                  className={`text-3xl font-extrabold tabular-nums ${
                    statusData.quarantine_count > 0 ? 'text-agro-error' : 'text-agro-ink'
                  }`}
                >
                  {statusData.quarantine_count}
                </p>
                <p className="text-xs text-agro-muted mt-1">
                  Mensajes en cuarentena de diagnósticos
                </p>
              </div>
            </article>
          </div>

          {/* Servicios degradados si existen */}
          {degradedServices.length > 0 ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg p-4 flex items-start gap-3 text-sm text-agro-warn"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">Servicios degradados o inactivos detectados</p>
                <p className="text-agro-ink">
                  {degradedServices
                    .map((s) => `${s.name} (${s.status}${s.optional ? ', opcional' : ''})`)
                    .join(' · ')}
                </p>
              </div>
            </div>
          ) : null}

          {/* Gráfico de latencia en tiempo real estilo trading */}
          <LiveLatencyTradingChart
            samples={samples}
            serviceNames={serviceNames}
            selectedSeries={selectedSeries}
            onSelectSeries={setSelectedSeries}
            isLive={isLive}
            onToggleLive={() => setIsLive((prev) => !prev)}
            refreshing={refreshing}
          />

          {/* Tarjetas individuales por servicio */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {statusData.services.map((svc) => {
              const badge = getServiceBadge(svc.status);
              const { Icon } = badge;
              const isSelected = selectedSeries === svc.name;
              const latencyPct =
                svc.latency_ms !== null
                  ? Math.max(8, Math.min(100, Math.round((svc.latency_ms / maxCurrentLatency) * 100)))
                  : 0;
              return (
                <article
                  key={svc.name}
                  onClick={() =>
                    setSelectedSeries((prev) => (prev === svc.name ? 'ALL' : svc.name))
                  }
                  className={`rounded-2xl bg-agro-surface border shadow-sm p-5 space-y-3 cursor-pointer transition-all ${
                    isSelected
                      ? 'border-agro-primary ring-2 ring-agro-primary/20'
                      : 'border-agro-border/90 hover:border-agro-primary/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="h-8 w-8 rounded-xl bg-agro-bg border border-agro-border/80 flex items-center justify-center shrink-0 mt-0.5"
                        style={
                          isSelected
                            ? {
                                borderColor: getServiceColor(svc.name),
                                backgroundColor: `${getServiceColor(svc.name)}1A`,
                              }
                            : undefined
                        }
                      >
                        <Server className="h-4 w-4 text-agro-ink" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="font-bold text-agro-ink font-mono text-sm truncate">
                          {svc.name}
                        </h2>
                        <p className="text-xs text-agro-muted truncate">
                          {SERVICE_DESCRIPTIONS[svc.name] ?? 'Servicio interno'}
                        </p>
                      </div>
                    </div>
                    {svc.optional ? (
                      <span className="px-2 py-0.5 rounded-full bg-agro-bg border border-agro-border text-[11px] font-semibold text-agro-muted shrink-0">
                        Opcional
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-agro-primary-soft text-[11px] font-semibold text-agro-primary-dark shrink-0">
                        Núcleo
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${badge.classes}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{badge.label}</span>
                    </span>
                    <span className="text-xs font-mono font-semibold text-agro-ink tabular-nums">
                      {svc.latency_ms !== null ? `${svc.latency_ms} ms` : '—'}
                    </span>
                  </div>

                  {/* Barra proporcional de latencia */}
                  <div className="h-1.5 w-full rounded-full bg-agro-bg overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${latencyPct}%`,
                        backgroundColor:
                          svc.status === 'OK'
                            ? getServiceColor(svc.name)
                            : svc.status === 'DEGRADED'
                              ? '#D97706'
                              : '#DC2626',
                      }}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}

export default AdminMonitoringPage;
