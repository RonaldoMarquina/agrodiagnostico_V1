import { useEffect, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Lock,
  ScanLine,
  ShieldAlert,
  Sprout,
  WifiOff,
} from 'lucide-react';
import { Tilt3DCard } from './Tilt3DCard';

interface LiveStatusPreview {
  id: 'pending' | 'processing' | 'completed' | 'inconclusive';
  label: string;
  badgeClass: string;
  dotClass: string;
  headline: string;
  detail: string;
}

const LIVE_STATUSES: LiveStatusPreview[] = [
  {
    id: 'processing',
    label: 'Procesando',
    badgeClass: 'bg-[#1D3E5E] text-[#B8DCFF] border-[#4B8FD1]/40',
    dotClass: 'bg-[#60A5FA]',
    headline: 'Evaluando imagen de hoja de papa',
    detail: 'Validación técnica en curso con trazabilidad por versión y sin bloquear tu teléfono.',
  },
  {
    id: 'completed',
    label: 'Completado',
    badgeClass: 'bg-[#173A24] text-[#9CE3AE] border-[#4CAF50]/40',
    dotClass: 'bg-[#4ADE80]',
    headline: 'Orientación probable + catálogo revisado',
    detail: 'Muestra prácticas culturales y prevención con citas bibliográficas trazables.',
  },
  {
    id: 'inconclusive',
    label: 'No concluyente',
    badgeClass: 'bg-[#422D0C] text-[#FBD38D] border-[#F6C86E]/40',
    dotClass: 'bg-[#F6C86E]',
    headline: 'Transparencia antes que adivinar',
    detail: 'Si falta claridad o cobertura, explica el motivo y orienta cómo repetir la fotografía.',
  },
];

export function HeroScene3D() {
  const [statusIndex, setStatusIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setStatusIndex((prev) => (prev + 1) % LIVE_STATUSES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [paused]);

  const active = LIVE_STATUSES[statusIndex];

  return (
    <div
      className="relative mx-auto w-full max-w-[540px] py-2 sm:py-6 lg:py-8"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Halo orgánico de fondo detrás del visor 3D */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[40px] bg-gradient-to-tr from-[#2E7D32]/25 via-[#9CE3AE]/15 to-[#F6C86E]/20 blur-2xl"
      />

      {/* Tarjeta flotante superior izquierda (escritorio) */}
      <div
        aria-hidden="true"
        className="hidden sm:flex animate-agro-float absolute -left-5 top-0 z-20 items-center gap-2.5 rounded-2xl bg-agro-surface/95 backdrop-blur-md border border-agro-primary/20 px-3.5 py-2.5 shadow-[0_18px_36px_-14px_rgba(22,41,29,0.28)]"
      >
        <span className="h-9 w-9 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
          <WifiOff className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <p className="text-xs font-bold text-agro-ink">Cola local sin señal</p>
          <p className="text-[11px] text-agro-muted">Reenvío seguro en campo</p>
        </div>
      </div>

      {/* Tarjeta flotante superior derecha (escritorio) */}
      <div
        aria-hidden="true"
        className="hidden sm:flex animate-agro-float-alt absolute -right-4 top-12 z-20 items-center gap-2.5 rounded-2xl bg-[#16291D]/95 backdrop-blur-md border border-[#9CE3AE]/30 px-3.5 py-2.5 text-white shadow-[0_18px_36px_-14px_rgba(0,0,0,0.45)]"
      >
        <span className="h-9 w-9 rounded-xl bg-white/10 text-[#9CE3AE] flex items-center justify-center shrink-0">
          <BookOpenCheck className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <p className="text-xs font-bold">Catálogo revisado</p>
          <p className="text-[11px] text-white/75">Fuentes bibliográficas</p>
        </div>
      </div>

      {/* Tarjeta flotante inferior izquierda (escritorio) */}
      <div
        aria-hidden="true"
        className="hidden sm:flex animate-agro-float-slow absolute -left-4 -bottom-1 z-20 items-center gap-2.5 rounded-2xl bg-agro-surface/95 backdrop-blur-md border border-agro-border px-3.5 py-2.5 shadow-[0_18px_36px_-14px_rgba(22,41,29,0.26)]"
      >
        <span className="h-9 w-9 rounded-xl bg-[#DDECD7] text-agro-primary-dark flex items-center justify-center shrink-0">
          <Lock className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <p className="text-xs font-bold text-agro-ink">Privacidad por diseño</p>
          <p className="text-[11px] text-agro-muted">Sin entrenamiento automático</p>
        </div>
      </div>

      {/* Visor 3D central interactivo */}
      <Tilt3DCard
        maxTilt={7}
        className="relative z-10 rounded-[28px] bg-gradient-to-b from-[#173322] via-[#12261A] to-[#0D1C13] text-white border border-[#9CE3AE]/25 p-5 sm:p-6 shadow-[0_28px_64px_-20px_rgba(16,32,22,0.6)]"
      >
        {/* Barra superior del visor */}
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
          <div className="inline-flex items-center gap-2">
            <span className="h-7 w-7 rounded-lg bg-[#2E7D32]/40 border border-[#9CE3AE]/30 text-[#9CE3AE] flex items-center justify-center">
              <Sprout className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-bold tracking-tight">Inspección foliar · Papa</p>
              <p className="text-[11px] text-[#A9D6B5]">JPEG · PNG · WebP hasta 10 MiB</p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${active.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${active.dotClass}`} aria-hidden="true" />
            {active.label}
          </span>
        </div>

        {/* Escena ilustrada de hoja de papa con retícula y línea de escaneo */}
        <div className="relative mt-4 rounded-2xl bg-[#0A160F] border border-[#9CE3AE]/20 overflow-hidden h-48 sm:h-52 flex items-center justify-center">
          <div className="agro-grid-dark absolute inset-0 opacity-80" aria-hidden="true" />

          {/* Retículas en las 4 esquinas */}
          <span
            aria-hidden="true"
            className="absolute left-3.5 top-3.5 h-5 w-5 border-l-2 border-t-2 border-[#9CE3AE]/75 rounded-tl-md"
          />
          <span
            aria-hidden="true"
            className="absolute right-3.5 top-3.5 h-5 w-5 border-r-2 border-t-2 border-[#9CE3AE]/75 rounded-tr-md"
          />
          <span
            aria-hidden="true"
            className="absolute left-3.5 bottom-3.5 h-5 w-5 border-l-2 border-b-2 border-[#9CE3AE]/75 rounded-bl-md"
          />
          <span
            aria-hidden="true"
            className="absolute right-3.5 bottom-3.5 h-5 w-5 border-r-2 border-b-2 border-[#9CE3AE]/75 rounded-br-md"
          />

          {/* Ilustración botánica de hoja de papa */}
          <svg
            viewBox="0 0 220 150"
            aria-hidden="true"
            className="relative z-10 w-44 sm:w-48 h-auto drop-shadow-[0_14px_26px_rgba(46,125,50,0.45)]"
          >
            <defs>
              <linearGradient id="agroLeafGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#66BB6A" />
                <stop offset="55%" stopColor="#2E7D32" />
                <stop offset="100%" stopColor="#1B5E20" />
              </linearGradient>
              <radialGradient id="agroSpotGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#F6C86E" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#F6C86E" stopOpacity="0" />
              </radialGradient>
            </defs>
            {/* Hoja principal */}
            <path
              d="M110 18 C154 34 166 86 110 132 C54 86 66 34 110 18 Z"
              fill="url(#agroLeafGrad)"
              stroke="#9CE3AE"
              strokeOpacity="0.65"
              strokeWidth="1.5"
            />
            {/* Nervadura central y laterales */}
            <path
              d="M110 22 L110 138"
              stroke="#D9ECD5"
              strokeOpacity="0.8"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M110 48 L84 62 M110 68 L138 82 M110 86 L82 99 M110 104 L132 114"
              stroke="#D9ECD5"
              strokeOpacity="0.55"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            {/* Indicador visual sutil de punto de observación */}
            <circle cx="131" cy="70" r="14" fill="url(#agroSpotGlow)" />
            <circle
              cx="131"
              cy="70"
              r="7.5"
              fill="none"
              stroke="#F6C86E"
              strokeWidth="1.4"
              strokeDasharray="3 2"
            />
          </svg>

          {/* Línea de escaneo animada */}
          <div
            aria-hidden="true"
            className="animate-agro-scan pointer-events-none absolute inset-x-4 top-0 z-20 h-0.5 bg-gradient-to-r from-transparent via-[#9CE3AE] to-transparent shadow-[0_0_16px_2px_rgba(156,227,174,0.75)]"
          />

          {/* Etiqueta técnica inferior dentro del visor */}
          <div className="absolute bottom-2.5 inset-x-3 z-20 flex items-center justify-between text-[11px] text-[#B7DEC0]">
            <span className="inline-flex items-center gap-1 font-medium">
              <ScanLine className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
              Encuadre de hoja
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-white/70">
              Flujo real
            </span>
          </div>
        </div>

        {/* Estado en vivo + selector interactivo */}
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-1">
            <p className="text-sm font-bold text-white">{active.headline}</p>
            <p className="text-xs text-white/80 leading-relaxed">{active.detail}</p>
          </div>

          <div
            role="group"
            aria-label="Previsualizar estados del diagnóstico"
            className="grid grid-cols-3 gap-1.5"
          >
            {LIVE_STATUSES.map((item, idx) => {
              const selected = idx === statusIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setStatusIndex(idx);
                    setPaused(true);
                  }}
                  aria-pressed={selected}
                  className={`min-h-touch px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors ${
                    selected
                      ? 'bg-[#2E7D32] text-white border-[#9CE3AE]/60 shadow-sm'
                      : 'bg-white/[0.05] text-white/80 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {item.id === 'processing' ? (
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : item.id === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Tilt3DCard>

      {/* Resumen compacto de los 3 chips solo en móvil (< sm) para evitar recortes */}
      <div className="grid grid-cols-3 gap-2 mt-3 sm:hidden">
        <div className="rounded-xl bg-[#0B1C12]/80 backdrop-blur-md border border-white/15 p-2.5 text-center space-y-1">
          <WifiOff className="h-4 w-4 mx-auto text-[#9CE3AE]" aria-hidden="true" />
          <p className="text-[11px] font-semibold text-white leading-tight">Cola sin señal</p>
        </div>
        <div className="rounded-xl bg-[#0B1C12]/80 backdrop-blur-md border border-white/15 p-2.5 text-center space-y-1">
          <BookOpenCheck className="h-4 w-4 mx-auto text-[#9CE3AE]" aria-hidden="true" />
          <p className="text-[11px] font-semibold text-white leading-tight">Con citas</p>
        </div>
        <div className="rounded-xl bg-[#0B1C12]/80 backdrop-blur-md border border-white/15 p-2.5 text-center space-y-1">
          <Lock className="h-4 w-4 mx-auto text-[#9CE3AE]" aria-hidden="true" />
          <p className="text-[11px] font-semibold text-white leading-tight">Privacidad</p>
        </div>
      </div>
    </div>
  );
}
