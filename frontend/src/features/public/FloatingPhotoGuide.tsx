import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Camera, Focus, Sun, X } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';

export function FloatingPhotoGuide() {
  const { isAuthenticated, user } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const ctaTarget = isAuthenticated
    ? user?.role === 'ADMIN'
      ? '/admin'
      : '/diagnosticos/nuevo'
    : '/registro';
  const ctaLabel = isAuthenticated
    ? user?.role === 'ADMIN'
      ? 'Ir al panel admin'
      : 'Subir foto ahora'
    : 'Crear cuenta gratis';

  return (
    <div
      ref={containerRef}
      className="fixed right-4 bottom-4 sm:right-6 sm:bottom-6 z-40 flex flex-col items-end gap-3 print-hide print:hidden"
    >
      {open ? (
        <div
          role="dialog"
          aria-labelledby="floating-guide-heading"
          className="w-[min(320px,calc(100vw-2rem))] rounded-3xl bg-[#16291D] text-white border border-[#9CE3AE]/35 p-5 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.6)] space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9CE3AE]">
                Consejos en campo
              </p>
              <h2 id="floating-guide-heading" className="text-base font-bold leading-snug">
                ¿Cómo tomar una buena foto?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar guía rápida de foto"
              className="min-h-touch min-w-touch -mr-2 -mt-2 rounded-full text-white/75 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <ul className="space-y-3 text-xs text-white/85">
            <li className="flex items-start gap-2.5">
              <Sun className="h-4 w-4 text-[#F6C86E] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-white">Luz natural pareja:</strong> evita sombras duras o
                contraluz directo sobre la hoja.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Focus className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-white">Hoja protagonista y enfocada:</strong> acércate lo
                suficiente para distinguir bordes y textura.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Camera className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-white">Una sola hoja de papa:</strong> fondo simple y foto
                nítida para reducir resultados no concluyentes.
              </span>
            </li>
          </ul>

          <Link
            to={ctaTarget}
            onClick={() => setOpen(false)}
            className="w-full min-h-touch px-4 py-2.5 rounded-full bg-[#2E7D32] hover:bg-[#388E3C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>{ctaLabel}</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Cerrar guía rápida de foto' : 'Abrir guía rápida de foto'}
        className="animate-agro-halo relative inline-flex items-center gap-2 min-h-touch pl-3 pr-4 py-2 rounded-full bg-[#16291D] hover:bg-agro-primary-dark text-white border border-[#9CE3AE]/40 shadow-[0_16px_36px_-10px_rgba(16,32,22,0.6)] text-xs sm:text-sm font-semibold transition-transform hover:-translate-y-0.5"
      >
        <span className="h-8 w-8 rounded-full bg-[#2E7D32] text-white flex items-center justify-center shrink-0">
          <Camera className="h-4 w-4" aria-hidden="true" />
        </span>
        <span>Guía de foto</span>
      </button>
    </div>
  );
}
