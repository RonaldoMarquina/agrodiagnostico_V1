import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  History,
  Leaf,
  Lock,
  ShieldAlert,
  Sprout,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';

interface CapabilityCard {
  id: string;
  tag: string;
  title: string;
  description: string;
  footnote: string;
  accent: 'forest' | 'sage' | 'gold' | 'slate';
  Icon: LucideIcon;
}

const CAPABILITY_CARDS: CapabilityCard[] = [
  {
    id: 'papa-activo',
    tag: 'Alcance activo',
    title: 'Enfocado en hoja de papa',
    description:
      'Dedicado hoy al cultivo de papa para cuidar el rigor técnico antes de habilitar nuevos cultivos.',
    footnote: 'Disponible hoy',
    accent: 'forest',
    Icon: Sprout,
  },
  {
    id: 'cola-offline',
    tag: 'Pensado para campo',
    title: 'Cola local sin señal',
    description:
      'Valida fotos JPEG, PNG o WebP hasta 10 MiB y guarda tu solicitud localmente si pierdes conexión.',
    footnote: 'Reenvío idempotente seguro',
    accent: 'sage',
    Icon: WifiOff,
  },
  {
    id: 'no-concluyente',
    tag: 'Transparencia real',
    title: 'Estados honestos sin adivinar',
    description:
      'Si la imagen no es clara o falta evidencia, muestra No concluyente con motivo claro para repetirla.',
    footnote: 'Completado · No concluyente',
    accent: 'gold',
    Icon: ShieldAlert,
  },
  {
    id: 'catalogo-citas',
    tag: 'Respaldo técnico',
    title: 'Catálogo con fuentes',
    description:
      'Prácticas culturales, prevención y control biológico versionados con referencias bibliográficas.',
    footnote: 'Sin dosis improvisadas',
    accent: 'forest',
    Icon: BookOpenCheck,
  },
  {
    id: 'privacidad',
    tag: 'Protección de datos',
    title: 'Privacidad por diseño',
    description:
      'Almacenamiento privado por cuenta. Nunca entrenamos modelos automáticamente con tus fotos.',
    footnote: 'Control total de tus imágenes',
    accent: 'slate',
    Icon: Lock,
  },
  {
    id: 'historial',
    tag: 'Seguimiento continuo',
    title: 'Historial y avisos',
    description:
      'Filtra tus diagnósticos por estado o cultivo, recibe avisos al terminar y comparte notas con tu agrónomo.',
    footnote: 'Trazabilidad por cuenta',
    accent: 'sage',
    Icon: History,
  },
  {
    id: 'maiz-futuro',
    tag: 'Hoja de ruta',
    title: 'Listo para crecer a maíz',
    description:
      'La arquitectura y el catálogo están preparados para sumar maíz y otros cultivos tras su validación.',
    footnote: 'Expansión planificada',
    accent: 'gold',
    Icon: Leaf,
  },
];

function getAccentStyles(accent: CapabilityCard['accent']) {
  switch (accent) {
    case 'forest':
      return {
        card: 'bg-gradient-to-b from-[#1A3B27] via-[#142D1E] to-[#0E2015] text-white border-[#9CE3AE]/30',
        tag: 'bg-[#9CE3AE]/15 text-[#AEE8BC] border-[#9CE3AE]/30',
        icon: 'bg-white/10 text-[#9CE3AE]',
        desc: 'text-white/85',
        foot: 'text-[#AEE8BC] border-white/10',
      };
    case 'sage':
      return {
        card: 'bg-gradient-to-b from-[#E5F2E0] to-[#D4E8CE] text-agro-ink border-agro-primary/25',
        tag: 'bg-agro-primary/15 text-agro-primary-dark border-agro-primary/20',
        icon: 'bg-[#16291D] text-[#9CE3AE]',
        desc: 'text-[#2D4234]',
        foot: 'text-agro-primary-dark border-agro-primary/15',
      };
    case 'gold':
      return {
        card: 'bg-gradient-to-b from-[#2A2314] via-[#1F1A10] to-[#16120B] text-white border-[#F6C86E]/35',
        tag: 'bg-[#F6C86E]/15 text-[#FBD98E] border-[#F6C86E]/35',
        icon: 'bg-[#F6C86E]/15 text-[#F6C86E]',
        desc: 'text-white/85',
        foot: 'text-[#FBD98E] border-white/10',
      };
    case 'slate':
      return {
        card: 'bg-gradient-to-b from-[#1E2E24] to-[#131F18] text-white border-white/20',
        tag: 'bg-white/10 text-[#D9ECD5] border-white/15',
        icon: 'bg-[#2E7D32]/35 text-[#9CE3AE]',
        desc: 'text-white/85',
        foot: 'text-[#C8E6C9] border-white/10',
      };
  }
}

export function CapabilitiesCarousel3D() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragStartX = useRef<number | null>(null);
  const total = CAPABILITY_CARDS.length;

  useEffect(() => {
    if (paused || dragging) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const interval = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, 4400);
    return () => window.clearInterval(interval);
  }, [paused, dragging, total]);

  function stepBy(delta: number) {
    setActiveIndex((prev) => (prev + delta + total) % total);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    dragStartX.current = event.clientX;
    setDragging(true);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (dragStartX.current !== null) {
      const dx = event.clientX - dragStartX.current;
      if (dx <= -42) {
        stepBy(1);
      } else if (dx >= 42) {
        stepBy(-1);
      }
    }
    dragStartX.current = null;
    setDragging(false);
  }

  function handlePointerCancel() {
    dragStartX.current = null;
    setDragging(false);
  }

  function getCircularOffset(index: number): number {
    let diff = index - activeIndex;
    if (diff > total / 2) diff -= total;
    if (diff < -total / 2) diff += total;
    return diff;
  }

  return (
    <div
      className="space-y-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Cabecera de sección + controles */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-agro-primary">
            <span className="inline-grid place-items-center h-6 w-6 rounded-lg bg-agro-primary-soft border border-agro-primary/25 font-mono text-[11px] text-agro-primary-dark">
              01
            </span>
            <span>Capacidades disponibles</span>
          </span>
          <h2
            id="capacidades-heading"
            className="text-2xl sm:text-4xl font-extrabold tracking-tight text-agro-ink"
          >
            Diseñado para el trabajo real en campo
          </h2>
          <p className="text-sm sm:text-base text-agro-muted">
            Arrastra o selecciona cada tarjeta 3D para explorar lo que ya ofrece AgroDiagnóstico hoy,
            sin promesas infladas.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => stepBy(-1)}
            aria-label="Ver capacidad anterior"
            className="min-h-touch min-w-touch rounded-full bg-agro-surface border border-agro-border text-agro-ink hover:bg-agro-primary-soft hover:border-agro-primary/40 flex items-center justify-center transition-colors shadow-sm"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => stepBy(1)}
            aria-label="Ver siguiente capacidad"
            className="min-h-touch min-w-touch rounded-full bg-[#16291D] text-white hover:bg-agro-primary-dark flex items-center justify-center transition-colors shadow-sm"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Escenario 3D en arco giratorio */}
      <div
        role="region"
        aria-roledescription="carrusel"
        aria-label="Carrusel 3D de capacidades reales"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className={`agro-ring-perspective relative h-[330px] sm:h-[360px] w-full overflow-hidden select-none touch-pan-y ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {CAPABILITY_CARDS.map((card, index) => {
          const offset = getCircularOffset(index);
          const absOffset = Math.abs(offset);
          const isVisible = absOffset <= 2;
          const isCenter = offset === 0;
          const styles = getAccentStyles(card.accent);
          const Icon = card.Icon;

          // Geometría 3D en arco curvo (similar al anillo de perspectiva)
          const translateX = offset * 238;
          const translateZ = -absOffset * 115;
          const rotateY = -offset * 22;
          const scale = isCenter ? 1 : absOffset === 1 ? 0.9 : 0.78;
          const opacity = isCenter ? 1 : absOffset === 1 ? 0.88 : absOffset === 2 ? 0.52 : 0;
          const zIndex = 30 - absOffset * 8;

          return (
            <article
              key={card.id}
              aria-hidden={!isVisible}
              onClick={() => {
                if (!isCenter) setActiveIndex(index);
              }}
              style={{
                transform: `translate3d(calc(-50% + ${translateX}px), -50%, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                opacity,
                zIndex,
                pointerEvents: isVisible ? 'auto' : 'none',
              }}
              className={`absolute left-1/2 top-1/2 w-[264px] sm:w-[292px] h-[296px] sm:h-[314px] rounded-[26px] border p-5 sm:p-6 flex flex-col justify-between transition-all duration-500 ease-out shadow-[0_24px_48px_-22px_rgba(16,32,22,0.45)] ${
                styles.card
              } ${!isCenter ? 'cursor-pointer hover:brightness-110' : ''}`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide border ${styles.tag}`}
                  >
                    {card.tag}
                  </span>
                  <span
                    className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${styles.icon}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl font-extrabold leading-tight tracking-tight">
                    {card.title}
                  </h3>
                  <p className={`text-sm leading-relaxed ${styles.desc}`}>{card.description}</p>
                </div>
              </div>

              <div
                className={`pt-3 border-t flex items-center justify-between text-xs font-semibold ${styles.foot}`}
              >
                <span>{card.footnote}</span>
                <span className="font-mono opacity-75">0{index + 1}</span>
              </div>
            </article>
          );
        })}
      </div>

      {/* Indicadores táctiles del carrusel */}
      <div className="flex items-center justify-center gap-1.5" aria-label="Elegir tarjeta">
        {CAPABILITY_CARDS.map((card, index) => {
          const current = index === activeIndex;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-label={`Ver ${card.title}`}
              aria-current={current ? 'true' : 'false'}
              className="min-h-touch min-w-[28px] px-1 flex items-center justify-center"
            >
              <span
                className={`block h-2 rounded-full transition-all duration-300 ${
                  current ? 'w-7 bg-agro-primary' : 'w-2 bg-agro-border hover:bg-agro-primary/50'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
