import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Sprout } from 'lucide-react';
import heroPotatoField from '../../assets/hero-potato-field.webp';
import { AgroMascot, type AgroMascotMood } from './AgroMascot';

export interface AuthHighlightItem {
  title: string;
  description: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

function isSecretField(el: HTMLInputElement): boolean {
  if (el.type === 'password') return true;
  const name = (el.name ?? '').toLowerCase();
  const id = (el.id ?? '').toLowerCase();
  return name.includes('password') || id.includes('password');
}

/**
 * Devuelve mirada horizontal normalizada en [-1, 1] según el ancho real del texto escrito.
 */
function computeNormalizedGazeX(input: HTMLInputElement): number {
  const value = input.value ?? '';
  if (!value) return -0.55;
  try {
    const style = window.getComputedStyle(input);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const padL = parseFloat(style.paddingLeft) || 12;
    const padR = parseFloat(style.paddingRight) || 12;
    const innerWidth = Math.max(80, (input.clientWidth || 260) - padL - padR);
    if (ctx) {
      ctx.font = `${style.fontSize || '16px'} ${style.fontFamily || 'system-ui, sans-serif'}`;
      const textWidth = ctx.measureText(value).width - (input.scrollLeft || 0);
      const progress = Math.max(0, Math.min(1, textWidth / innerWidth));
      return progress * 2 - 1;
    }
  } catch {
    // Fallback determinista cuando jsdom o un navegador no expone canvas 2D
  }
  const approxProgress = Math.max(0, Math.min(1, value.length / 26));
  return approxProgress * 2 - 1;
}

/**
 * Contenedor split-screen fotográfico compartido por las pantallas de autenticación
 * (/login, /registro, /recuperar-contrasena, /restablecer-contrasena, /verificar-correo),
 * con mascota botánica interactiva que sigue la escritura y cubre sus ojos en contraseñas.
 */
export function AuthSplitShell({
  headingId,
  badgeLabel = 'Acceso seguro',
  heroTitle,
  heroDescription,
  highlights,
  formTitle,
  formSubtitle,
  showMascot = true,
  children,
}: {
  headingId: string;
  badgeLabel?: string;
  heroTitle: string;
  heroDescription: string;
  highlights: AuthHighlightItem[];
  formTitle: string;
  formSubtitle: string;
  showMascot?: boolean;
  children: ReactNode;
}) {
  const formPanelRef = useRef<HTMLDivElement | null>(null);
  const lastAlertTextRef = useRef<string>('');
  const lastStatusTextRef = useRef<string>('');
  const [mascotMood, setMascotMood] = useState<AgroMascotMood>('idle');
  const [gaze, setGaze] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Detecta alertas de error o confirmaciones exitosas dentro del formulario para reaccionar como en Rive
  useEffect(() => {
    const root = formPanelRef.current;
    if (!root || typeof MutationObserver === 'undefined') return undefined;

    let resetTimer: number | undefined;

    const inspectFeedback = () => {
      const alertEl = root.querySelector('[role="alert"]');
      const alertText = alertEl?.textContent?.trim() ?? '';
      if (alertText && alertText !== lastAlertTextRef.current) {
        lastAlertTextRef.current = alertText;
        setMascotMood('error');
        setGaze({ x: 0, y: 0.2 });
        if (resetTimer) window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          setMascotMood((curr) => (curr === 'error' ? 'idle' : curr));
        }, 2600);
        return;
      }
      if (!alertText) {
        lastAlertTextRef.current = '';
      }

      const statusEl = root.querySelector('[role="status"]');
      const statusText = statusEl?.textContent?.trim() ?? '';
      if (
        statusText &&
        statusText !== lastStatusTextRef.current &&
        /verific|enviamos|listo|actualiz|éxito|confirm/i.test(statusText)
      ) {
        lastStatusTextRef.current = statusText;
        setMascotMood('success');
        setGaze({ x: 0, y: -0.2 });
      }
    };

    const observer = new MutationObserver(inspectFeedback);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (resetTimer) window.clearTimeout(resetTimer);
    };
  }, []);

  const syncMascotWithElement = useCallback((target: EventTarget | null) => {
    const root = formPanelRef.current;
    if (!root || !(target instanceof HTMLElement) || !root.contains(target)) {
      setMascotMood((curr) => (curr === 'error' || curr === 'success' ? curr : 'idle'));
      setGaze({ x: 0, y: 0 });
      return;
    }

    // Si el foco está en el botón de mostrar/ocultar contraseña, inspecciona el input hermano
    let inputEl: HTMLInputElement | null = null;
    if (target instanceof HTMLInputElement) {
      inputEl = target;
    } else if (target instanceof HTMLButtonElement) {
      const siblingInput = target.closest('.relative')?.querySelector('input');
      if (siblingInput instanceof HTMLInputElement && isSecretField(siblingInput)) {
        inputEl = siblingInput;
      }
    }

    if (!inputEl || inputEl.type === 'checkbox' || inputEl.type === 'radio') {
      setMascotMood((curr) => (curr === 'error' || curr === 'success' ? curr : 'idle'));
      setGaze({ x: 0, y: 0 });
      return;
    }

    if (isSecretField(inputEl)) {
      if (inputEl.type === 'password') {
        setMascotMood('privacy');
        setGaze({ x: 0, y: 0.2 });
      } else {
        setMascotMood('peek');
        setGaze({ x: -0.18, y: 0.85 });
      }
      return;
    }

    setMascotMood('watching');
    setGaze({ x: computeNormalizedGazeX(inputEl), y: 0.82 });
  }, []);

  const handleFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    syncMascotWithElement(event.target);
  };

  const handleInputCapture = (event: FormEvent<HTMLDivElement>) => {
    syncMascotWithElement(event.target);
  };

  const handleBlurCapture = () => {
    window.requestAnimationFrame(() => {
      syncMascotWithElement(document.activeElement);
    });
  };

  const handleClickCapture = () => {
    window.requestAnimationFrame(() => {
      syncMascotWithElement(document.activeElement);
    });
  };

  return (
    <section aria-labelledby={headingId} className="relative w-full py-2 sm:py-6">
      {/* Atmósfera cálida sutil detrás de la tarjeta */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-6 bottom-0 mx-auto max-w-5xl rounded-[40px] bg-gradient-to-tr from-agro-primary/10 via-transparent to-[#F2C96B]/15 blur-3xl"
      />

      <div className="relative mx-auto max-w-5xl rounded-[28px] border border-agro-border/90 bg-agro-surface shadow-[0_28px_72px_-24px_rgba(20,42,28,0.28)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Panel izquierdo fotográfico de campo andino */}
        <div className="relative overflow-hidden lg:col-span-5 bg-[#122418] text-white p-6 sm:p-8 lg:p-9 flex flex-col justify-between gap-8">
          <img
            src={heroPotatoField}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-45 scale-[1.03]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0E2014]/92 via-[#132B1C]/84 to-[#0F2116]/94"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 h-60 w-60 rounded-full bg-[#F6D379]/18 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-[#66BB6A]/18 blur-3xl"
          />

          <div className="relative z-10 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2.5">
                <span className="h-10 w-10 rounded-full bg-gradient-to-br from-[#1B5E20] to-[#2E7D32] border border-white/20 flex items-center justify-center shadow-md">
                  <Sprout className="h-5 w-5 text-white" aria-hidden="true" />
                </span>
                <span className="text-lg font-bold tracking-tight">AgroDiagnóstico</span>
              </div>
              <span className="px-3 py-1 rounded-full bg-black/30 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-[#C8F3D2]">
                {badgeLabel}
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-2xl sm:text-[29px] font-extrabold leading-tight tracking-tight text-white">
                {heroTitle}
              </p>
              <p className="text-sm text-white/85 leading-relaxed">{heroDescription}</p>
            </div>
          </div>

          <ul className="relative z-10 space-y-3">
            {highlights.map(({ title, description, Icon }) => (
              <li
                key={title}
                className="flex items-start gap-3.5 rounded-2xl bg-white/[0.08] backdrop-blur-md border border-white/15 p-3.5 shadow-sm"
              >
                <span className="h-9 w-9 rounded-xl bg-[#2E7D32]/35 border border-[#9CE3AE]/25 text-[#AEE8BC] flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4" aria-hidden={true} />
                </span>
                <div className="space-y-0.5">
                  <p className="font-semibold text-sm text-white">{title}</p>
                  <p className="text-xs text-white/80 leading-relaxed">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Panel derecho con mascota interactiva + formulario */}
        <div
          ref={formPanelRef}
          onFocusCapture={handleFocusCapture}
          onInputCapture={handleInputCapture}
          onBlurCapture={handleBlurCapture}
          onClickCapture={handleClickCapture}
          className="relative lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center bg-gradient-to-b from-[#FAFDF8] via-agro-surface to-agro-surface"
        >
          <div className="max-w-md w-full mx-auto space-y-5">
            {showMascot ? (
              <AgroMascot mood={mascotMood} gazeX={gaze.x} gazeY={gaze.y} className="-mb-2" />
            ) : null}

            <div className="text-center space-y-1">
              <h1 id={headingId} className="text-2xl sm:text-[28px] font-bold text-agro-ink">
                {formTitle}
              </h1>
              <p className="text-sm text-agro-muted">{formSubtitle}</p>
            </div>
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
