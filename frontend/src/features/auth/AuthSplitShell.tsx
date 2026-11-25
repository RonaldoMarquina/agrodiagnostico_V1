import type { ComponentType, ReactNode } from 'react';
import { Sprout } from 'lucide-react';

export interface AuthHighlightItem {
  title: string;
  description: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

/**
 * Contenedor split-screen compartido por las cuatro pantallas de autenticación
 * (/login, /registro, /recuperar-contrasena, /restablecer-contrasena)
 * siguiendo la referencia visual aprobada y los tokens §14.4.
 */
export function AuthSplitShell({
  headingId,
  heroTitle,
  heroDescription,
  highlights,
  formTitle,
  formSubtitle,
  children,
}: {
  headingId: string;
  heroTitle: string;
  heroDescription: string;
  highlights: AuthHighlightItem[];
  formTitle: string;
  formSubtitle: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="py-2 sm:py-6">
      <div className="mx-auto max-w-5xl rounded-[24px] border border-agro-border bg-agro-surface shadow-[0_20px_60px_-24px_rgba(27,94,32,0.22)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Panel izquierdo verde bosque */}
        <div className="lg:col-span-5 bg-gradient-to-br from-agro-primary via-agro-primary-dark to-[#0F3315] text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2.5">
              <span className="h-10 w-10 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center">
                <Sprout className="h-5 w-5 text-white" aria-hidden="true" />
              </span>
              <span className="text-lg font-bold tracking-tight">AgroDiagnóstico</span>
            </div>

            <div className="space-y-3">
              <p className="text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight uppercase">
                {heroTitle}
              </p>
              <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                {heroDescription}
              </p>
            </div>
          </div>

          <ul className="space-y-4">
            {highlights.map(({ title, description, Icon }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="h-11 w-11 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0 shadow-sm">
                  <Icon className="h-5 w-5" aria-hidden={true} />
                </span>
                <div className="space-y-0.5">
                  <p className="font-semibold text-sm sm:text-base text-white">{title}</p>
                  <p className="text-xs sm:text-sm text-white/80 leading-snug">{description}</p>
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
