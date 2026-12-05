import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpenCheck,
  Camera,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import heroPotatoField from '../../assets/hero-potato-field.webp';
import { CapabilitiesCarousel3D } from './CapabilitiesCarousel3D';
import { FloatingPhotoGuide } from './FloatingPhotoGuide';
import { HeroScene3D } from './HeroScene3D';
import { InteractiveFlowSection } from './InteractiveFlowSection';
import { Tilt3DCard } from './Tilt3DCard';

const HERO_PILLARS = [
  {
    title: 'Cultivo de papa',
    subtitle: 'Evaluación foliar en campo',
    Icon: Sprout,
  },
  {
    title: 'Catálogo revisado',
    subtitle: 'Citas bibliográficas trazables',
    Icon: BookOpenCheck,
  },
  {
    title: 'Estado No concluyente',
    subtitle: 'Transparencia ante dudas',
    Icon: ShieldCheck,
  },
  {
    title: 'Cola local sin señal',
    subtitle: 'Envío seguro cuando vuelve red',
    Icon: WifiOff,
  },
] as const;

export function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const dashboardPath = user?.role === 'ADMIN' ? '/admin' : '/inicio';

  return (
    <div className="space-y-20 sm:space-y-24 pb-16">
      {/* HERO FULL-BLEED FOTOGRÁFICO + FRANJA OSCURA DE CONFIANZA */}
      <div>
        <section
          aria-labelledby="landing-hero-heading"
          className="relative overflow-hidden bg-[#0E2015] pt-[98px] pb-14 sm:pt-[114px] sm:pb-20 text-white"
        >
          {/* Fotografía editorial de cultivo andino de papa al amanecer */}
          <img
            src={heroPotatoField}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center scale-[1.01]"
          />

          {/* Veladuras cinematográficas para alto contraste WCAG AA sin apagar la foto */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0A1A10]/88 via-[#0E2316]/68 to-[#0B1C12]/38"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A1810]/88 via-transparent to-[#0A1810]/45"
          />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            {/* Banner contextual cuando ya existe sesión activa */}
            {isAuthenticated && user ? (
              <section
                aria-label="Sesión activa"
                className="rounded-3xl bg-[#102418]/85 backdrop-blur-md text-white px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-lg border border-[#9CE3AE]/30"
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

            {/* Split 12 columnas: tarjeta glass oscura a la izquierda + visor 3D a la derecha */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
              <div className="lg:col-span-6">
                <div className="rounded-[28px] bg-[#0B1C12]/68 backdrop-blur-md border border-white/15 p-6 sm:p-8 shadow-[0_28px_60px_-24px_rgba(0,0,0,0.65)] space-y-6 text-center lg:text-left">
                  <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#9CE3AE]/15 text-[#CCF5D6] text-xs font-bold border border-[#9CE3AE]/35">
                    <Sprout className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
                    <span>AgroDiagnóstico · Enfoque actual: cultivo de papa</span>
                  </span>

                  <h1
                    id="landing-hero-heading"
                    className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12] drop-shadow-sm"
                  >
                    Apoyo orientativo para tu cultivo de{' '}
                    <span className="inline-block rounded-2xl bg-[#2E7D32]/90 text-white px-3.5 py-0.5 border border-[#9CE3AE]/45 shadow-sm">
                      papa
                    </span>{' '}
                    con respaldo técnico
                  </h1>

                  <p className="text-base sm:text-lg text-white/88 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                    Carga una fotografía de una hoja de papa, sigue el estado del análisis y
                    consulta recomendaciones revisadas con fuentes bibliográficas. Es una
                    herramienta de apoyo y{' '}
                    <strong className="font-semibold text-white">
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
                          className="agro-shimmer-btn inline-flex items-center justify-center gap-2.5 min-h-touch pl-6 pr-2.5 py-2 rounded-full bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#388E3C] transition-all shadow-[0_12px_28px_-8px_rgba(46,125,50,0.75)] hover:-translate-y-0.5"
                        >
                          <span>
                            {user?.role === 'ADMIN' ? 'Abrir panel admin' : 'Ir a mi inicio'}
                          </span>
                          <span className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center">
                            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </Link>
                        <Link
                          to="/diagnosticos/nuevo"
                          className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-white/12 border border-white/30 text-white text-sm font-semibold hover:bg-white/22 backdrop-blur-sm transition-colors"
                        >
                          <Camera className="h-4 w-4 text-[#9CE3AE]" aria-hidden="true" />
                          <span>Nuevo diagnóstico</span>
                        </Link>
                      </>
                    ) : (
                      <>
                        <Link
                          to="/registro"
                          className="agro-shimmer-btn inline-flex items-center justify-center gap-2.5 min-h-touch pl-6 pr-2.5 py-2 rounded-full bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#388E3C] transition-all shadow-[0_12px_28px_-8px_rgba(46,125,50,0.75)] hover:-translate-y-0.5"
                        >
                          <span>Crear cuenta</span>
                          <span className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center">
                            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </Link>
                        <Link
                          to="/login"
                          className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-white/12 border border-white/30 text-white text-sm font-semibold hover:bg-white/22 backdrop-blur-sm transition-colors"
                        >
                          <span>Iniciar sesión</span>
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Columna derecha: Escena 3D interactiva + tarjetas flotantes */}
              <div className="lg:col-span-6">
                <HeroScene3D />
              </div>
            </div>
          </div>
        </section>

        {/* Franja oscura de 4 pilares reales (transición limpia del campo a la sección editorial) */}
        <div className="bg-[#102117] border-t border-white/10 text-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {HERO_PILLARS.map(({ title, subtitle, Icon }) => (
              <div key={title} className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-[#F6C86E]/15 border border-[#F6C86E]/35 text-[#F6C86E] flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="text-xs sm:text-sm font-bold text-white truncate">{title}</p>
                  <p className="text-[11px] sm:text-xs text-white/70 leading-snug">{subtitle}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CAPACIDADES REALES (CARRUSEL 3D) */}
      <section
        id="capacidades"
        aria-labelledby="capacidades-heading"
        className="max-w-6xl mx-auto px-4 sm:px-6 scroll-mt-24"
      >
        <CapabilitiesCarousel3D />
      </section>

      {/* CÓMO FUNCIONA (INTERACTIVO CON VISTA PREVIA 3D) */}
      <InteractiveFlowSection />

      {/* BANDA OSCURA FULL-BLEED: ALCANCE + PRIVACIDAD Y LÍMITES CON GLASSMORPHISM 3D */}
      <section
        id="alcance"
        aria-labelledby="alcance-heading"
        className="agro-band-dark relative overflow-hidden py-16 sm:py-20 text-white scroll-mt-24"
      >
        <div className="agro-grid-dark pointer-events-none absolute inset-0" aria-hidden="true" />

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#9CE3AE]">
              <span className="h-2 w-2 rounded-full bg-[#9CE3AE]" aria-hidden="true" />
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

      {/* CIERRE CTA EDITORIAL */}
      <section
        aria-label="Comenzar en AgroDiagnóstico"
        className="max-w-6xl mx-auto px-4 sm:px-6"
      >
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#13291C] via-[#173322] to-[#0E1E14] text-white border border-[#9CE3AE]/25 px-6 py-9 sm:px-10 sm:py-11 flex flex-col md:flex-row md:items-center md:justify-between gap-6 shadow-[0_24px_56px_-24px_rgba(14,30,20,0.65)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#4CAF50]/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-16 -bottom-16 h-56 w-56 rounded-full bg-[#F6C86E]/12 blur-3xl"
          />

          <div className="space-y-2.5 max-w-xl relative">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#9CE3AE]">
              <span className="h-2 w-2 rounded-full bg-[#9CE3AE]" aria-hidden="true" />
              <span>Empieza hoy</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {isAuthenticated
                ? 'Continúa donde lo dejaste'
                : 'Empieza a registrar tus consultas en cultivo de papa'}
            </h2>
            <p className="text-sm sm:text-base text-white/80 leading-relaxed">
              {isAuthenticated
                ? 'Accede a tu historial de diagnósticos, notificaciones y recomendaciones revisadas.'
                : 'Crea una cuenta gratuita en pocos segundos o inicia sesión para consultar tus diagnósticos anteriores.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 relative">
            {isAuthenticated ? (
              <Link
                to={dashboardPath}
                className="agro-shimmer-btn inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#388E3C] transition-colors shadow-[0_12px_28px_-8px_rgba(46,125,50,0.75)]"
              >
                <span>{user?.role === 'ADMIN' ? 'Ir al panel admin' : 'Ir a mi panel'}</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/registro"
                  className="agro-shimmer-btn inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#388E3C] transition-colors shadow-[0_12px_28px_-8px_rgba(46,125,50,0.75)]"
                >
                  <span>Registrarme</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2 min-h-touch px-5 py-2.5 rounded-full bg-white/10 text-white text-sm font-semibold border border-white/25 hover:bg-white/20 backdrop-blur-sm transition-colors"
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
