import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Database,
  Lock,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  TrendingUp,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type {
  AdminModelsInventory,
  AdminSystemServiceStatus,
} from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { ErrorState, LoadingState } from '../../shared/ui/StateViews';

const MAX_RUNTIME_SAMPLES = 24;
const RUNTIME_POLL_MS = 5000;

interface InferenceLatencySample {
  id: number;
  timeLabel: string;
  latencyMs: number | null;
  status: AdminSystemServiceStatus['status'];
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function InferencePulseChart({
  samples,
  isLive,
  onToggleLive,
  measuring,
  gateBlocked,
}: {
  samples: InferenceLatencySample[];
  isLive: boolean;
  onToggleLive: () => void;
  measuring: boolean;
  gateBlocked: boolean;
}) {
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const latest = samples[samples.length - 1] ?? null;
  if (!latest) return null;

  const lineColor =
    latest.status === 'OK' ? '#34D399' : latest.status === 'DEGRADED' ? '#FBBF24' : '#F87171';

  const numericValues = samples
    .map((s) => s.latencyMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const rawMax = numericValues.length > 0 ? Math.max(...numericValues) : 50;
  const yMax = Math.max(20, Math.ceil((rawMax * 1.25) / 10) * 10);
  const yTicks = [0, Math.round(yMax / 2), yMax];

  const width = 760;
  const height = 164;
  const padLeft = 16;
  const padRight = 60;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (idx: number, total: number) =>
    total <= 1 ? padLeft + plotW : padLeft + (idx / (total - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (Math.min(Math.max(val, 0), yMax) / yMax) * plotH;

  const points = samples
    .map((s, idx) =>
      s.latencyMs !== null
        ? { idx, x: getX(idx, samples.length), y: getY(s.latencyMs), val: s.latencyMs, timeLabel: s.timeLabel }
        : null,
    )
    .filter((pt): pt is NonNullable<typeof pt> => pt !== null);

  const linePath =
    points.length >= 2
      ? points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ')
      : '';
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const hoveredPoint = hoveredIdx !== null ? (points.find((p) => p.idx === hoveredIdx) ?? null) : null;
  const lastPoint = points[points.length - 1] ?? null;
  const prevPoint = points.length >= 2 ? points[points.length - 2] : null;
  const deltaMs = lastPoint && prevPoint ? Math.round(lastPoint.val - prevPoint.val) : null;
  const markerPoint = hoveredPoint ?? lastPoint;

  const minVal = numericValues.length > 0 ? Math.min(...numericValues) : null;
  const maxVal = numericValues.length > 0 ? Math.max(...numericValues) : null;
  const avgVal =
    numericValues.length > 0
      ? Math.round(numericValues.reduce((sum, v) => sum + v, 0) / numericValues.length)
      : null;

  const statusLabel =
    latest.status === 'OK'
      ? 'Servicio operativo'
      : latest.status === 'DEGRADED'
        ? 'Servicio degradado'
        : 'Sin respuesta';

  return (
    <article className="rounded-2xl bg-gradient-to-br from-[#0F2117] via-[#152B1E] to-[#0C1A12] border border-[#2D553B] text-white p-5 shadow-md space-y-3.5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9CE3AE]">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pulso del motor ai_inference</span>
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
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-medium text-white/80">
              {statusLabel}
            </span>
            <span className="text-[11px] font-mono text-white/55 tabular-nums">
              {samples.length} {samples.length === 1 ? 'lectura' : 'lecturas'}
              {measuring ? ' · midiendo…' : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-2.5">
            <p className="text-2xl font-extrabold font-mono tabular-nums text-white">
              {markerPoint ? `${Math.round(markerPoint.val)}ms` : '—'}
            </p>
            <span className="text-xs text-white/70">
              Latencia real del servicio de inferencia
              {markerPoint ? ` · ${markerPoint.timeLabel}` : ''}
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

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] border border-white/10 px-3 py-1.5 text-xs font-mono tabular-nums">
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
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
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

      <div className="rounded-xl bg-black/25 border border-white/10 p-2 sm:p-2.5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Gráfico de latencia en tiempo real del servicio ai_inference"
          className="w-full h-[155px] sm:h-[175px] select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.34" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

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

          {markerPoint ? (
            <g>
              <line
                x1={padLeft}
                y1={markerPoint.y}
                x2={width - padRight}
                y2={markerPoint.y}
                stroke={lineColor}
                strokeOpacity="0.38"
                strokeDasharray="4 4"
              />
              <rect
                x={width - padRight + 3}
                y={markerPoint.y - 9}
                width={52}
                height={18}
                rx={5}
                fill={lineColor}
              />
              <text
                x={width - padRight + 29}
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

          {areaPath ? <path d={areaPath} fill={`url(#${gradId})`} /> : null}
          {linePath ? (
            <path
              d={linePath}
              fill="none"
              stroke={lineColor}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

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

          {points.map((pt, i) => {
            const isLast = i === points.length - 1;
            const isHovered = hoveredIdx === pt.idx;
            return (
              <g key={pt.idx}>
                {isLast ? <circle cx={pt.x} cy={pt.y} r={8.5} fill={lineColor} fillOpacity="0.22" /> : null}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered || isLast ? 4.2 : 2.5}
                  fill={isHovered || isLast ? lineColor : '#0F2117'}
                  stroke={lineColor}
                  strokeWidth={isHovered || isLast ? 2 : 1.5}
                />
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

          {samples.length > 0
            ? [0, Math.floor((samples.length - 1) / 2), samples.length - 1]
                .filter((idx, i, arr) => arr.indexOf(idx) === i)
                .map((idx) => (
                  <text
                    key={`x-${idx}`}
                    x={getX(idx, samples.length)}
                    y={height - 6}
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

        <p className="text-[11px] text-white/65 text-center pt-1">
          {samples.length < 2
            ? 'Primera lectura real capturada; la curva del servicio ai_inference se trazará cada 5 s.'
            : gateBlocked
              ? 'El servicio técnico ai_inference responde normalmente mientras la compuerta de inferencia productiva permanece cerrada.'
              : 'Medición continua de latencia del servicio ai_inference en tiempo real.'}
        </p>
      </div>
    </article>
  );
}

/**
 * Vista estrictamente de solo lectura de modelos IA (/admin/modelos, pantalla 19).
 * Respeta el cierre ML v1.4.3 (REAL_INFERENCE_AUTHORIZED=false): nunca ofrece
 * botones de activación ni afirma un modelo productivo cuando active_model es null.
 */
export function AdminModelsPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [inventory, setInventory] = useState<AdminModelsInventory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [runtimeSamples, setRuntimeSamples] = useState<InferenceLatencySample[]>([]);
  const [isLive, setIsLive] = useState(true);
  const [measuring, setMeasuring] = useState(false);
  const seqRef = useRef(0);
  const pollInFlightRef = useRef(false);

  const pollInferenceRuntime = useCallback(async () => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    setMeasuring(true);
    try {
      const status = await api.getSystemStatus();
      if (!status || !Array.isArray(status.services)) return;
      const svc = status.services.find((s) => s.name === 'ai_inference');
      if (!svc) return;
      seqRef.current += 1;
      const sample: InferenceLatencySample = {
        id: seqRef.current,
        timeLabel: formatClock(status.checked_at),
        latencyMs: svc.latency_ms,
        status: svc.status,
      };
      setRuntimeSamples((prev) => [...prev.slice(-(MAX_RUNTIME_SAMPLES - 1)), sample]);
    } catch {
      // No interrumpir la vista de inventario si la telemetría opcional falla
    } finally {
      pollInFlightRef.current = false;
      setMeasuring(false);
    }
  }, [api]);

  const loadModels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getModelsInventory();
      setInventory(data);
    } catch (err) {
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
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  useEffect(() => {
    if (!inventory) return;
    void pollInferenceRuntime();
  }, [inventory, pollInferenceRuntime]);

  useEffect(() => {
    if (!inventory || !isLive) return;
    const timer = window.setInterval(() => {
      void pollInferenceRuntime();
    }, RUNTIME_POLL_MS);
    return () => window.clearInterval(timer);
  }, [inventory, isLive, pollInferenceRuntime]);

  const isAuthorized = Boolean(inventory?.real_inference_authorized && inventory?.active_model);

  return (
    <section aria-labelledby="admin-models-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 id="admin-models-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
              Modelos de inteligencia artificial
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-agro-bg border border-agro-border text-xs font-semibold text-agro-muted">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Solo lectura
            </span>
          </div>
          <p className="text-sm text-agro-muted">
            Estado real de autorización del runtime de inferencia y registro histórico de versiones
            utilizadas en diagnósticos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadModels()}
          disabled={loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      {loading ? (
        <LoadingState label="Consultando inventario de modelos..." />
      ) : error || !inventory ? (
        <ErrorState
          error={error ?? resolveUserError({ status: 500 }, 'generic')}
          onRetry={() => void loadModels()}
        />
      ) : (
        <>
          {/* Estado de compuerta ML */}
          {!isAuthorized ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg p-5 flex flex-col sm:flex-row sm:items-start gap-4 shadow-sm"
            >
              <span className="h-10 w-10 rounded-xl bg-white/80 border border-agro-warn/30 text-agro-warn flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-agro-warn">
                    Inferencia real no autorizada
                  </h2>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white/90 text-agro-warn border border-agro-warn/30 font-semibold">
                    {inventory.runtime_status}
                  </span>
                </div>
                <p className="text-sm text-agro-ink leading-relaxed">
                  La compuerta de autorización ML (
                  <code className="px-1.5 py-0.5 rounded bg-white/80 border border-agro-warn/20 font-mono text-xs font-semibold text-agro-ink">
                    REAL_INFERENCE_AUTHORIZED=false
                  </code>
                  ) se encuentra bloqueada y no existe ningún modelo productivo activo (
                  <code className="px-1.5 py-0.5 rounded bg-white/80 border border-agro-warn/20 font-mono text-xs font-semibold text-agro-ink">
                    active_model: null
                  </code>
                  ). Esta vista es estrictamente informativa y no permite cambios desde la interfaz.
                </p>
              </div>
            </div>
          ) : (
            <div
              role="status"
              className="rounded-2xl border border-agro-primary/30 bg-agro-primary-soft/50 p-5 flex flex-col sm:flex-row sm:items-start gap-4 shadow-sm"
            >
              <span className="h-10 w-10 rounded-xl bg-white border border-agro-primary/20 text-agro-primary-dark flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-agro-primary-dark">
                    Modelo activo autorizado
                  </h2>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white text-agro-primary-dark border border-agro-primary/20 font-semibold">
                    {inventory.runtime_status}
                  </span>
                </div>
                {inventory.active_model ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-primary/20 font-mono font-semibold text-agro-ink">
                      {inventory.active_model.model_id}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-primary/20 font-mono text-agro-muted">
                      v{inventory.active_model.model_version}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-primary/20 font-mono text-agro-muted">
                      dataset {inventory.active_model.dataset_version}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {/* Tarjetas resumen con íconos semánticos */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Estado del runtime
                </p>
                <span
                  className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isAuthorized
                      ? 'bg-agro-primary-soft text-agro-primary'
                      : 'bg-agro-warn-bg text-agro-warn'
                  }`}
                >
                  {isAuthorized ? (
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </div>
              <div>
                <p
                  className={`font-mono text-base font-bold ${
                    isAuthorized ? 'text-agro-primary-dark' : 'text-agro-warn'
                  }`}
                >
                  {inventory.runtime_status}
                </p>
                <p className="text-xs text-agro-muted mt-0.5">
                  {isAuthorized
                    ? 'Compuerta de inferencia habilitada'
                    : 'Compuerta de inferencia cerrada por seguridad'}
                </p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Modelo activo
                </p>
                <span className="h-8 w-8 rounded-xl bg-[#16291D]/10 text-[#16291D] flex items-center justify-center shrink-0">
                  <Cpu className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p className="font-mono text-base font-bold text-agro-ink">
                  {inventory.active_model ? inventory.active_model.model_id : 'Ninguno (null)'}
                </p>
                <p className="text-xs text-agro-muted mt-0.5">
                  {inventory.active_model
                    ? `Versión ${inventory.active_model.model_version} en servicio`
                    : 'Sin artefacto productivo cargado'}
                </p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Política de publicación activa
                </p>
                <span className="h-8 w-8 rounded-xl bg-agro-primary-soft/70 text-agro-primary-dark flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p
                  className={`font-mono text-base font-bold ${
                    inventory.active_policy_version ? 'text-agro-ink' : 'text-agro-muted'
                  }`}
                >
                  {inventory.active_policy_version ?? 'No configurada'}
                </p>
                <p className="text-xs text-agro-muted mt-0.5">
                  {inventory.active_policy_version
                    ? 'Umbrales y reglas de publicación vigentes'
                    : 'Se define junto con la autorización del modelo'}
                </p>
              </div>
            </article>
          </div>

          {/* Telemetría en tiempo real del servicio ai_inference (si está disponible) */}
          {runtimeSamples.length > 0 ? (
            <InferencePulseChart
              samples={runtimeSamples}
              isLive={isLive}
              onToggleLive={() => setIsLive((prev) => !prev)}
              measuring={measuring}
              gateBlocked={!isAuthorized}
            />
          ) : null}

          {/* Historial de versiones observadas en diagnósticos */}
          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-agro-border flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="h-8 w-8 rounded-xl bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
                  <Database className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-agro-ink">
                    Versiones históricas registradas en diagnósticos
                  </h2>
                  <p className="text-xs text-agro-muted">
                    Trazabilidad de versiones de modelo y dataset presentes en evaluaciones previas.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-agro-bg border border-agro-border text-xs font-semibold text-agro-muted tabular-nums">
                {inventory.historical_versions.length}{' '}
                {inventory.historical_versions.length === 1 ? 'versión' : 'versiones'}
              </span>
            </div>

            {inventory.historical_versions.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <span className="h-11 w-11 rounded-2xl bg-agro-bg border border-agro-border text-agro-muted flex items-center justify-center mx-auto">
                  <Cpu className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="text-sm font-bold text-agro-ink">
                  Sin versiones históricas registradas
                </h3>
                <p className="text-xs text-agro-muted max-w-md mx-auto leading-relaxed">
                  Todavía no existen diagnósticos completados asociados a una versión de modelo.
                  Cuando un modelo autorizado procese diagnósticos, aparecerá aquí con su conteo y
                  fecha de último uso.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6 whitespace-nowrap">Modelo</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Versión</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Dataset</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Diagnósticos</th>
                      <th className="py-3.5 px-6 text-right whitespace-nowrap">Último uso</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70">
                    {inventory.historical_versions.map((ver) => (
                      <tr
                        key={`${ver.model_id}-${ver.model_version}-${ver.dataset_version}`}
                        className="hover:bg-agro-bg/50 transition-colors"
                      >
                        <td className="py-3.5 px-6 font-mono font-semibold text-agro-ink whitespace-nowrap">
                          {ver.model_id}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-ink">
                            {ver.model_version}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-agro-muted whitespace-nowrap">
                          {ver.dataset_version}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-agro-ink whitespace-nowrap">
                          {ver.diagnoses_count}
                        </td>
                        <td className="py-3.5 px-6 text-right text-xs text-agro-muted whitespace-nowrap tabular-nums">
                          {formatDateTimeEs(ver.last_used_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          {/* Gobernanza y garantías del motor de IA */}
          <div className="rounded-2xl bg-gradient-to-br from-[#16291D] via-[#1B3524] to-[#122217] border border-[#2D553B] text-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9CE3AE]">
                  Gobernanza y control de inferencia
                </p>
                <h2 className="text-base font-bold text-white">
                  Garantías de seguridad del módulo de IA
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/admin/monitoreo"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
                >
                  <Activity className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
                  <span>Ver monitoreo</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/admin/diagnosticos"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
                >
                  <Stethoscope className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
                  <span>Ver diagnósticos</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#C8F3D2]">Resolución segura sin modelo</p>
                <p className="text-xs text-white/80 leading-relaxed">
                  Mientras la compuerta permanezca cerrada, el sistema nunca inventa resultados:
                  resuelve de forma controlada como <strong>No concluyente</strong>.
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#C8F3D2]">Gobierno fuera de la interfaz</p>
                <p className="text-xs text-white/80 leading-relaxed">
                  La validación de artefactos y autorización de inferencia real se ejecutan por
                  proceso técnico auditado de despliegue, nunca desde un control web.
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#C8F3D2]">Sin autoentrenamiento</p>
                <p className="text-xs text-white/80 leading-relaxed">
                  Las fotografías privadas enviadas por agricultores no reentrenan automáticamente
                  ningún modelo ni se mezclan sin autorización explícita.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default AdminModelsPage;
