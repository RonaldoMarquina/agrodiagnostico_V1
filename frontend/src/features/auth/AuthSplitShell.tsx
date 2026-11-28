import type { ComponentType, ReactNode } from 'react';
import { Sprout } from 'lucide-react';

export interface AuthHighlightItem {
  title: string;
  description: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

/**
 * Contenedor split-screen compartido por las cuatro pantallas de autenticación
 * (/login, /registro, /recuperar-contrasena, /restablecer-contrasena).
 */
export function AuthSplitShell({
  headingId,
  badgeLabel = 'Acceso seguro',
  heroTitle,
  heroDescription,
  highlights,
  formTitle,
  formSubtitle,
  children,
}: {
  headingId: string;
  badgeLabel?: string;
  heroTitle: string;
  heroDescription: string;
  highlights: AuthHighlightItem[];
  formTitle: string;
  formSubtitle: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="w-full py-2 sm:py-6">
      <div className="mx-auto max-w-5xl rounded-[26px] border border-agro-border/90 bg-agro-surface shadow-[0_24px_64px_-24px_rgba(22,41,29,0.24)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Panel izquierdo verde bosque profundo unificado */}
        <div className="relative overflow-hidden lg:col-span-5 bg-gradient-to-br from-[#16291D] via-[#1B3524] to-[#122217] text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8">
          <div
            aria-hidden="true"
            className="agro-grid-dark pointer-events-none absolute inset-0 opacity-45"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[#4CAF50]/18 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-[#9CE3AE]/10 blur-3xl"
          />

          <div className="relative z-10 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2.5">
                <span className="h-10 w-10 rounded-full bg-gradient-to-br from-[#1B5E20] to-[#2E7D32] border border-white/15 flex items-center justify-center shadow-sm">
                  <Sprout className="h-5 w-5 text-white" aria-hidden="true" />
                </span>
                <span className="text-lg font-bold tracking-tight">AgroDiagnóstico</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-[#C8F3D2]">
                {badgeLabel}
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-2xl sm:text-[28px] font-extrabold leading-tight tracking-tight">
                {heroTitle}
              </p>
              <p className="text-sm text-white/80 leading-relaxed">{heroDescription}</p>
            </div>
          </div>

          <ul className="relative z-10 space-y-4">
            {highlights.map(({ title, description, Icon }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="h-10 w-10 rounded-xl bg-white/10 border border-white/15 text-[#9CE3AE] flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5" aria-hidden={true} />
                </span>
                <div className="space-y-0.5">
                  <p className="font-semibold text-sm text-white">{title}</p>
                  <p className="text-xs text-white/75 leading-relaxed">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Panel derecho de formulario */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto space-y-6">
            <div className="text-center space-y-1.5">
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
