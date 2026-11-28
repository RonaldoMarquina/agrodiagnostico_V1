import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Leaf,
  Lock,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { CapabilitiesCarousel3D } from './CapabilitiesCarousel3D';
import { FloatingPhotoGuide } from './FloatingPhotoGuide';
import { HeroScene3D } from './HeroScene3D';
import { InteractiveFlowSection } from './InteractiveFlowSection';
import { Tilt3DCard } from './Tilt3DCard';

export function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const dashboardPath = user?.role === 'ADMIN' ? '/admin' : '/inicio';

  return (
    <div className="space-y-20 sm:space-y-24 pb-16">
      {/* HERO FULL-BLEED: impacto inmediato con Split + Escena 3D y flotantes */}
      <section
        aria-labelledby="landing-hero-heading"
        className="agro-hero-bg relative overflow-hidden pt-4 pb-14 sm:pt-8 sm:pb-20 border-b border-agro-border/70"
      >
        <div className="agro-grid-light pointer-events-none absolute inset-0" aria-hidden="true" />

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          {/* Banner contextual cuando ya existe sesión activa */}
          {isAuthenticated && user ? (
            <section
              aria-label="Sesión activa"
              className="rounded-3xl bg-[#16291D] text-white px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-md border border-[#9CE3AE]/20"
            >
              <div className="space-y-0.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9CE3AE]">
                  Sesión activa
                </p>
                <p className="text-base font-bold">
                  Hola, {user.display_name}. Ya tienes tu sesión iniciada.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  to={dashboardPath}
                  className="inline-flex items-center justify-center gap-2 min-h-touch px-5 py-2.5 rounded-full bg-white text-[#16291D] text-sm font-bold hover:bg-[#EAF4EA] transition-colors"
                >
                  <span>
                    {user.role === 'ADMIN' ? 'Ir al panel administrativo' : 'Ir a mi panel'}
                  </span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                {user.role === 'ADMIN' ? (
                  <Link
                    to="/inicio"
                    className="inline-flex items-center justify-center gap-2 min-h-touch px-4 py-2.5 rounded-full bg-white/15 text-white text-sm font-semibold hover:bg-white/25 transition-colors"
                  >
                    Vista agricultor
                  </Link>
                ) : (
                  <Link
                    to="/diagnosticos/nuevo"
                    className="inline-flex items-center justify-center gap-2 min-h-touch px-4 py-2.5 rounded-full bg-white/15 text-white text-sm font-semibold hover:bg-white/25 transition-colors"
                  >
                    Nuevo diagnóstico
                  </Link>
                )}
              </div>
            </section>
          ) : null}

          {/* Split 12 columnas aprovechando todo el viewport inicial */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-bold border border-agro-primary/20 shadow-sm">
                <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                <span>AgroDiagnóstico · Enfoque actual: cultivo de papa</span>
              </span>

              <h1
                id="landing-hero-heading"
                className="text-3xl sm:text-5xl font-extrabold tracking-tight text-agro-ink leading-[1.12]"
              >
                Apoyo orientativo para tu cultivo de{' '}
                <span className="inline-block rounded-2xl bg-[#D9ECD5] text-agro-primary-dark px-3.5 py-0.5 border border-agro-primary/20">
                  papa
                </span>{' '}
                con respaldo técnico
              </h1>

              <p className="text-base sm:text-lg text-agro-muted max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Carga una fotografía de una hoja de papa, sigue el estado del análisis y consulta
                recomendaciones revisadas con fuentes bibliográficas. Es una herramienta de apoyo y{' '}
                <strong className="font-semibold text-agro-ink">
                  no afirma certeza ni sustituye a un profesional agronómico
                </strong>
                .
              </p>

              {/* CTAs principales */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
                {isAuthenticated ? (
                  <>
                    <Link
                      to={dashboardPath}
                      className="agro-shimmer-btn inline-flex items-center justify-center gap-2.5 min-h-touch pl-6 pr-2.5 py-2 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-all shadow-md hover:-translate-y-0.5"
                    >
                      <span>{user?.role === 'ADMIN' ? 'Abrir panel admin' : 'Ir a mi inicio'}</span>
                      <span className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center">
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                    <Link
                      to="/diagnosticos/nuevo"
                      className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-agro-surface border border-agro-border text-agro-ink text-sm font-semibold hover:bg-agro-primary-soft/60 transition-colors shadow-sm"
                    >
                      <Camera className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                      <span>Nuevo diagnóstico</span>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to="/registro"
                      className="agro-shimmer-btn inline-flex items-center justify-center gap-2.5 min-h-touch pl-6 pr-2.5 py-2 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-all shadow-md hover:-translate-y-0.5"
                    >
                      <span>Crear cuenta</span>
                      <span className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center">
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-agro-surface border border-agro-border text-agro-ink text-sm font-semibold hover:bg-agro-primary-soft/60 transition-colors shadow-sm"
                    >
                      <span>Iniciar sesión</span>
                    </Link>
                  </>
                )}
              </div>

              {/* Cinta rápida de confianza real */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs font-medium text-agro-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                  Resultados con estado No concluyente
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                  Cola local sin señal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                  Historial privado
                </span>
              </div>
            </div>

            {/* Columna derecha: Escena 3D interactiva + tarjetas flotantes */}
            <div className="lg:col-span-6">
              <HeroScene3D />
            </div>
          </div>
        </div>
      </section>

      {/* 01 · CARRUSEL 3D DE CAPACIDADES REALES */}
      <section
        id="capacidades"
        aria-labelledby="capacidades-heading"
        className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12"
      >
        <CapabilitiesCarousel3D />

        {/* Banda editorial compacta de propósito */}
        <div
          aria-label="Propósito de AgroDiagnóstico"
          className="rounded-3xl bg-agro-surface border border-agro-border/80 px-5 py-6 sm:px-8 sm:py-7 text-center shadow-sm"
        >
          <p className="text-lg sm:text-2xl font-bold tracking-tight text-agro-ink leading-snug max-w-4xl mx-auto">
            CONSTRUIDO PARA ACOMPAÑAR HOY AL CULTIVO DE{' '}
            <span className="inline-flex items-center gap-1.5 align-middle px-3 py-1 rounded-full bg-[#1B5E20] text-white text-xs sm:text-sm font-semibold">
              <Sprout className="h-4 w-4" aria-hidden="true" />
              PAPA
            </span>{' '}
            CON ORIENTACIÓN REVISADA, TRANSPARENCIA ANTE LA INCERTIDUMBRE Y UNA BASE LISTA PARA
            CRECER HACIA{' '}
            <span className="inline-flex items-center gap-1.5 align-middle px-3 py-1 rounded-full bg-[#DDECD7] text-agro-primary-dark text-xs sm:text-sm font-semibold">
              <Leaf className="h-4 w-4" aria-hidden="true" />
              MAÍZ Y NUEVOS CULTIVOS
            </span>
            .
          </p>
        </div>
      </section>

      {/* 02 · CÓMO FUNCIONA (INTERACTIVO CON VISTA PREVIA 3D) */}
      <InteractiveFlowSection />

      {/* 03 · BANDA OSCURA FULL-BLEED: ALCANCE + PRIVACIDAD Y LÍMITES CON GLASSMORPHISM 3D */}
      <section
        id="alcance"
        aria-labelledby="alcance-heading"
        className="agro-band-dark relative overflow-hidden py-16 sm:py-20 text-white"
      >
        <div className="agro-grid-dark pointer-events-none absolute inset-0" aria-hidden="true" />

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#9CE3AE]">
              <span className="inline-grid place-items-center h-6 w-6 rounded-lg bg-[#9CE3AE]/15 border border-[#9CE3AE]/35 font-mono text-[11px] text-[#9CE3AE]">
                03
              </span>
              <span>Alcance honesto y privacidad</span>
            </span>
            <h2 id="alcance-heading" className="text-2xl sm:text-4xl font-extrabold tracking-tight">
              Hoy enfocados en papa, preparados para crecer
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Tilt3DCard maxTilt={5} className="agro-glass-dark rounded-3xl p-6 sm:p-7 space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#9CE3AE]">
                  Alcance por etapas
                </p>
                <p className="text-lg font-bold text-white">Cobertura validada paso a paso</p>
              </div>

              <div className="space-y-3.5">
                <div className="rounded-2xl border border-[#9CE3AE]/35 bg-[#1B3F28]/65 p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-white">Cultivo de papa</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#2E7D32] text-white border border-[#9CE3AE]/40">
                      Disponible hoy
                    </span>
                  </div>
                  <p className="text-sm text-white/85 leading-relaxed">
                    Disponible para cargar fotografías de hojas, consultar el estado del análisis,
                    revisar recomendaciones versionadas y llevar el historial por cuenta.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-white">Maíz y otros cultivos</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 border border-white/20 text-[#FBD98E]">
                      Expansión futura
                    </span>
                  </div>
                  <p className="text-sm text-white/75 leading-relaxed">
                    La arquitectura y el catálogo están diseñados para ampliar la plataforma hacia
                    maíz y otros cultivos agrícolas una vez superen su validación técnica y
                    documental.
                  </p>
                </div>
              </div>
            </Tilt3DCard>

            <Tilt3DCard maxTilt={5} className="agro-glass-dark rounded-3xl p-6 sm:p-7 space-y-5">
              <div id="privacidad" className="space-y-1 scroll-mt-24">
                <p className="text-xs font-bold uppercase tracking-wider text-[#9CE3AE]">
                  Límites claros y privacidad
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  Qué sí y qué no hace esta herramienta
                </h2>
              </div>

              <ul className="space-y-4 text-sm text-white/90">
                <li className="flex items-start gap-3">
                  <span className="h-8 w-8 rounded-xl bg-[#F6C86E]/15 text-[#F6C86E] flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <strong className="text-white">Apoyo orientativo, no certeza clínica:</strong>{' '}
                    los resultados orientan la observación en campo y nunca reemplazan el criterio
                    de un profesional agronómico.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="h-8 w-8 rounded-xl bg-[#9CE3AE]/15 text-[#9CE3AE] flex items-center justify-center shrink-0 mt-0.5">
                    <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <strong className="text-white">
                      Sin dosis ni tratamientos improvisados:
                    </strong>{' '}
                    las recomendaciones provienen exclusivamente del catálogo revisado con
                    referencias trazables.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="h-8 w-8 rounded-xl bg-[#9CE3AE]/15 text-[#9CE3AE] flex items-center justify-center shrink-0 mt-0.5">
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <strong className="text-white">Control de tus imágenes:</strong> tus fotos son
                    privadas por cuenta, no se publican y no se usan automáticamente para entrenar
                    modelos.
                  </span>
                </li>
              </ul>
            </Tilt3DCard>
          </div>
        </div>
      </section>

      {/* 04 · CIERRE CTA COMPACTO */}
      <section
        aria-label="Comenzar en AgroDiagnóstico"
        className="max-w-6xl mx-auto px-4 sm:px-6"
      >
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-r from-[#DDECD7] via-[#E5F2E0] to-[#D4E9CD] border border-agro-primary/25 px-6 py-8 sm:px-10 sm:py-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 shadow-sm">
          <div className="space-y-2 max-w-xl relative">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-agro-primary-dark">
              Empieza hoy
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-agro-primary-dark tracking-tight">
              {isAuthenticated
                ? 'Continúa donde lo dejaste'
                : 'Empieza a registrar tus consultas en cultivo de papa'}
            </h2>
            <p className="text-sm sm:text-base text-[#2F4636]">
              {isAuthenticated
                ? 'Accede a tu historial de diagnósticos, notificaciones y recomendaciones revisadas.'
                : 'Crea una cuenta gratuita en pocos segundos o inicia sesión para consultar tus diagnósticos anteriores.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 relative">
            {isAuthenticated ? (
              <Link
                to={dashboardPath}
                className="agro-shimmer-btn inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors shadow-sm"
              >
                <span>{user?.role === 'ADMIN' ? 'Ir al panel admin' : 'Ir a mi panel'}</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/registro"
                  className="agro-shimmer-btn inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors shadow-sm"
                >
                  <span>Registrarme</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2 min-h-touch px-5 py-2.5 rounded-full bg-white text-agro-ink text-sm font-semibold border border-agro-border hover:bg-agro-bg transition-colors"
                >
                  <span>Ya tengo cuenta</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Widget flotante limpio con guía de foto en campo */}
      <FloatingPhotoGuide />
    </div>
  );
}
