import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileSearch,
  Leaf,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';

export function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const dashboardPath = user?.role === 'ADMIN' ? '/admin' : '/inicio';

  return (
    <div className="space-y-16 sm:space-y-20 pb-8">
      {/* Banner contextual cuando ya existe sesión activa */}
      {isAuthenticated && user ? (
        <section
          aria-label="Sesión activa"
          className="rounded-3xl bg-[#16291D] text-white px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-sm"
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
              <span>{user.role === 'ADMIN' ? 'Ir al panel administrativo' : 'Ir a mi panel'}</span>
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

      {/* Hero editorial inspirado en estética orgánica limpia */}
      <section aria-labelledby="landing-hero-heading" className="space-y-10">
        <div className="max-w-3xl mx-auto text-center space-y-5">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-semibold border border-agro-primary/20">
            <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
            <span>AgroDiagnóstico V1 · Enfoque actual: cultivo de papa</span>
          </span>

          <h1
            id="landing-hero-heading"
            className="text-3xl sm:text-5xl font-extrabold tracking-tight text-agro-ink leading-[1.15]"
          >
            Apoyo orientativo para tu cultivo de{' '}
            <span className="inline-block rounded-2xl bg-[#D9ECD5] text-agro-primary-dark px-3.5 py-0.5">
              papa
            </span>{' '}
            con respaldo técnico
          </h1>

          <p className="text-base sm:text-lg text-agro-muted max-w-2xl mx-auto leading-relaxed">
            Carga una fotografía de una hoja de papa, sigue el estado del análisis y consulta
            recomendaciones revisadas con fuentes bibliográficas. Es una herramienta de apoyo y{' '}
            <strong className="font-semibold text-agro-ink">
              no afirma certeza ni sustituye a un profesional agronómico
            </strong>
            .
          </p>

          {/* CTAs principales */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isAuthenticated ? (
              <>
                <Link
                  to={dashboardPath}
                  className="inline-flex items-center justify-center gap-2.5 min-h-touch pl-6 pr-2.5 py-2 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors shadow-sm"
                >
                  <span>{user?.role === 'ADMIN' ? 'Abrir panel admin' : 'Ir a mi inicio'}</span>
                  <span className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center">
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
                <Link
                  to="/diagnosticos/nuevo"
                  className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-agro-surface border border-agro-border text-agro-ink text-sm font-semibold hover:bg-agro-bg transition-colors"
                >
                  <Camera className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                  <span>Nuevo diagnóstico</span>
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/registro"
                  className="inline-flex items-center justify-center gap-2.5 min-h-touch pl-6 pr-2.5 py-2 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors shadow-sm"
                >
                  <span>Crear cuenta</span>
                  <span className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center">
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-agro-surface border border-agro-border text-agro-ink text-sm font-semibold hover:bg-agro-bg transition-colors"
                >
                  <span>Iniciar sesión</span>
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Mosaico Bento orgánico de 5 columnas (capacidades reales de V1, sin métricas inventadas) */}
        <div
          aria-label="Resumen visual de capacidades"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
        >
          {/* Columna 1: Cultivo activo Papa + chip de expansión futura */}
          <div className="flex flex-col gap-3">
            <article className="rounded-[24px] bg-[#DDECD7] p-5 space-y-4 text-agro-ink min-h-[215px] flex flex-col justify-between">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-agro-primary-dark">
                  <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                  Alcance activo V1
                </span>
                <p className="text-3xl font-extrabold text-agro-primary-dark tracking-tight">
                  Papa
                </p>
                <p className="text-xs leading-relaxed text-[#2F4636]">
                  Dedicado hoy al cultivo de papa para cuidar la calidad técnica antes de sumar
                  nuevos cultivos.
                </p>
              </div>
              <a
                href="#alcance"
                className="inline-flex items-center justify-between gap-2 min-h-touch pl-3.5 pr-1.5 py-1 rounded-full bg-agro-primary-dark/15 text-agro-primary-dark text-xs font-semibold hover:bg-agro-primary-dark/25 transition-colors"
              >
                <span>Ver hoja de ruta</span>
                <span className="h-7 w-7 rounded-full bg-[#16291D] text-white flex items-center justify-center">
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </a>
            </article>

            <div className="rounded-[20px] bg-[#16291D] text-white px-4 py-3.5 flex items-center gap-2.5 text-xs">
              <Sprout className="h-4 w-4 text-[#9CE3AE] shrink-0" aria-hidden="true" />
              <span>Próxima ampliación: maíz y otros cultivos</span>
            </div>
          </div>

          {/* Columna 2: Captura fotográfica y respaldo offline */}
          <article className="rounded-[24px] bg-gradient-to-b from-[#1D4029] via-[#183322] to-[#122419] text-white p-5 min-h-[260px] flex flex-col justify-between relative overflow-hidden">
            <svg
              viewBox="0 0 180 120"
              aria-hidden="true"
              className="w-full h-24 text-[#9CE3AE]/25"
            >
              <rect
                x="14"
                y="12"
                width="152"
                height="96"
                rx="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="6 6"
              />
              <path
                d="M90 92 C68 78 60 54 90 26 C120 54 112 78 90 92 Z"
                fill="currentColor"
                fillOpacity="0.45"
              />
              <path d="M90 26 L90 92" stroke="#D9ECD5" strokeWidth="1.5" strokeOpacity="0.7" />
              <path
                d="M90 52 L76 42 M90 66 L105 56"
                stroke="#D9ECD5"
                strokeWidth="1.2"
                strokeOpacity="0.55"
              />
            </svg>
            <div className="space-y-2 relative">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A9E5B8]">
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Pensado para campo
              </span>
              <p className="text-sm font-semibold leading-snug">
                Sube fotos JPEG, PNG o WebP hasta 10 MiB y guarda un pendiente local si pierdes
                señal.
              </p>
            </div>
          </article>

          {/* Columna 3: Estados claros y honestos */}
          <article className="rounded-[24px] bg-agro-surface border border-agro-border/90 p-5 min-h-[210px] flex flex-col justify-between shadow-sm">
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Transparencia real
              </span>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-agro-primary-soft text-agro-primary-dark">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Completado
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-agro-warn-bg text-agro-warn">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  No concluyente
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-agro-info-bg text-agro-info">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  En análisis
                </span>
              </div>
            </div>
            <p className="text-xs text-agro-muted leading-relaxed">
              Si la foto no es clara o la evidencia no alcanza, mostramos{' '}
              <strong className="text-agro-ink">No concluyente</strong> con motivo claro en lugar de
              adivinar.
            </p>
          </article>

          {/* Columna 4: Catálogo revisado con citas */}
          <article className="rounded-[24px] bg-[#E3F0DF] p-5 min-h-[250px] flex flex-col justify-between relative overflow-hidden">
            <svg
              viewBox="0 0 180 100"
              aria-hidden="true"
              className="w-full h-20 text-agro-primary/20"
            >
              <path
                d="M10 85 Q60 15 170 25"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path
                d="M15 95 Q85 35 175 55"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
              <circle cx="92" cy="46" r="14" fill="currentColor" fillOpacity="0.35" />
            </svg>
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-agro-primary-dark">
                <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                <span>Catálogo con fuentes</span>
              </div>
              <p className="text-xs leading-relaxed text-[#2F4636]">
                Prácticas culturales, prevención y control biológico versionados y revisados, sin
                dosis ni recetas improvisadas.
              </p>
              <a
                href="#como-funciona"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-agro-primary-dark hover:underline min-h-touch"
              >
                <span>Cómo funciona</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </article>

          {/* Columna 5: Privacidad estricta + chip de control */}
          <div className="flex flex-col gap-3">
            <article className="rounded-[24px] bg-gradient-to-b from-[#2A3B2F] to-[#17241B] text-white p-5 min-h-[215px] flex flex-col justify-between">
              <div className="h-10 w-10 rounded-2xl bg-white/10 flex items-center justify-center text-[#9CE3AE]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-bold">Privacidad por diseño</p>
                <p className="text-xs text-white/80 leading-relaxed">
                  Tus fotografías se almacenan de forma privada y no entrenamos modelos
                  automáticamente con tus imágenes.
                </p>
              </div>
            </article>

            <div className="rounded-[20px] bg-[#16291D] text-white px-4 py-3.5 flex items-center gap-2.5 text-xs">
              <ShieldCheck className="h-4 w-4 text-[#9CE3AE] shrink-0" aria-hidden="true" />
              <span>Historial privado bajo tu control</span>
            </div>
          </div>
        </div>
      </section>

      {/* Banda editorial de propósito */}
      <section
        aria-label="Propósito de AgroDiagnóstico"
        className="max-w-4xl mx-auto text-center py-4 px-2"
      >
        <p className="text-xl sm:text-3xl font-bold tracking-tight text-agro-ink leading-snug">
          CONSTRUIDO PARA ACOMPAÑAR HOY AL CULTIVO DE{' '}
          <span className="inline-flex items-center gap-1.5 align-middle px-3 py-1 rounded-full bg-[#1B5E20] text-white text-sm sm:text-base font-semibold">
            <Sprout className="h-4 w-4" aria-hidden="true" />
            PAPA
          </span>{' '}
          CON ORIENTACIÓN REVISADA, TRANSPARENCIA ANTE LA INCERTIDUMBRE Y UNA BASE LISTA PARA
          CRECER HACIA{' '}
          <span className="inline-flex items-center gap-1.5 align-middle px-3 py-1 rounded-full bg-[#DDECD7] text-agro-primary-dark text-sm sm:text-base font-semibold">
            <Leaf className="h-4 w-4" aria-hidden="true" />
            MAÍZ Y NUEVOS CULTIVOS
          </span>
          .
        </p>
      </section>

      {/* Cómo funciona (3 pasos claros) */}
      <section id="como-funciona" aria-labelledby="como-funciona-heading" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-agro-primary">
              Flujo simple en campo
            </p>
            <h2
              id="como-funciona-heading"
              className="text-2xl sm:text-3xl font-bold text-agro-ink"
            >
              Cómo funciona AgroDiagnóstico
            </h2>
          </div>
          <p className="text-sm text-agro-muted max-w-md">
            Diseñado para usarse desde el teléfono en campo o desde el escritorio, con trazabilidad
            en cada paso.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <article className="rounded-3xl bg-agro-surface border border-agro-border/90 p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="h-11 w-11 rounded-2xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-mono font-bold text-agro-muted">PASO 01</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-agro-ink">Fotografía la hoja de papa</h3>
              <p className="text-sm text-agro-muted leading-relaxed">
                Toma una foto enfocada con buena luz natural. Validamos formato y tamaño antes de
                enviar y, si falla la señal, puedes guardarla en cola local con tu permiso.
              </p>
            </div>
          </article>

          <article className="rounded-3xl bg-agro-surface border border-agro-border/90 p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="h-11 w-11 rounded-2xl bg-agro-info-bg text-agro-info flex items-center justify-center">
                <FileSearch className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-mono font-bold text-agro-muted">PASO 02</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-agro-ink">Sigue el estado con honestidad</h3>
              <p className="text-sm text-agro-muted leading-relaxed">
                El análisis avanza de forma asíncrona desde Pendiente y Procesando hasta Completado
                o No concluyente, explicando siempre si faltó claridad o cobertura.
              </p>
            </div>
          </article>

          <article className="rounded-3xl bg-agro-surface border border-agro-border/90 p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="h-11 w-11 rounded-2xl bg-[#DDECD7] text-agro-primary-dark flex items-center justify-center">
                <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-mono font-bold text-agro-muted">PASO 03</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-agro-ink">Consulta orientación con citas</h3>
              <p className="text-sm text-agro-muted leading-relaxed">
                Revisa prácticas culturales, control biológico y prevención de nuestro catálogo
                revisado, conserva tu historial y comparte dudas con un agrónomo.
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* Alcance real y Privacidad / Límites honestos */}
      <section
        id="alcance"
        aria-labelledby="alcance-heading"
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        <article className="rounded-3xl bg-agro-surface border border-agro-border/90 p-6 sm:p-7 space-y-5 shadow-sm">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-agro-primary">
              Alcance por etapas
            </p>
            <h2 id="alcance-heading" className="text-2xl font-bold text-agro-ink">
              Hoy enfocados en papa, preparados para crecer
            </h2>
          </div>

          <div className="space-y-3">
            <div className="rounded-2xl border border-agro-primary/25 bg-agro-primary-soft/50 p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-agro-primary-dark">Cultivo de papa</h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-agro-primary text-white">
                  Activo en V1
                </span>
              </div>
              <p className="text-sm text-agro-ink">
                Disponible para cargar fotografías de hojas, consultar el estado del análisis,
                revisar recomendaciones versionadas y llevar el historial por cuenta.
              </p>
            </div>

            <div className="rounded-2xl border border-agro-border bg-agro-bg p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-agro-ink">Maíz y otros cultivos</h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-agro-surface border border-agro-border text-agro-muted">
                  Expansión futura
                </span>
              </div>
              <p className="text-sm text-agro-muted">
                La arquitectura y el catálogo están diseñados para ampliar la plataforma hacia maíz
                y otros cultivos agrícolas una vez superen su validación técnica y documental.
              </p>
            </div>
          </div>
        </article>

        <article
          id="privacidad"
          className="rounded-3xl bg-[#16291D] text-white p-6 sm:p-7 space-y-5 shadow-sm"
        >
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#9CE3AE]">
              Límites claros y privacidad
            </p>
            <h2 className="text-2xl font-bold">Qué sí y qué no hace esta herramienta</h2>
          </div>

          <ul className="space-y-3.5 text-sm text-white/90">
            <li className="flex items-start gap-3">
              <ShieldAlert className="h-5 w-5 text-[#F6C86E] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-white">Apoyo orientativo, no certeza clínica:</strong> los
                resultados orientan la observación en campo y nunca reemplazan el criterio de un
                profesional agronómico.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <BookOpenCheck
                className="h-5 w-5 text-[#9CE3AE] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                <strong className="text-white">Sin dosis ni tratamientos improvisados:</strong> las
                recomendaciones provienen exclusivamente del catálogo revisado con referencias
                trazables.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Lock className="h-5 w-5 text-[#9CE3AE] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-white">Control de tus imágenes:</strong> tus fotos son
                privadas por cuenta, no se publican y no se usan automáticamente para entrenar
                modelos.
              </span>
            </li>
          </ul>
        </article>
      </section>

      {/* Cierre con llamado a la acción */}
      <section
        aria-label="Comenzar en AgroDiagnóstico"
        className="rounded-3xl bg-[#DDECD7] border border-agro-primary/20 px-6 py-8 sm:px-10 sm:py-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6"
      >
        <div className="space-y-2 max-w-xl">
          <h2 className="text-2xl font-bold text-agro-primary-dark">
            {isAuthenticated
              ? 'Continúa donde lo dejaste'
              : 'Empieza a registrar tus consultas en cultivo de papa'}
          </h2>
          <p className="text-sm text-[#2F4636]">
            {isAuthenticated
              ? 'Accede a tu historial de diagnósticos, notificaciones y recomendaciones revisadas.'
              : 'Crea una cuenta gratuita en pocos segundos o inicia sesión para consultar tus diagnósticos anteriores.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <Link
              to={dashboardPath}
              className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors"
            >
              <span>{user?.role === 'ADMIN' ? 'Ir al panel admin' : 'Ir a mi panel'}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <>
              <Link
                to="/registro"
                className="inline-flex items-center justify-center gap-2 min-h-touch px-6 py-2.5 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors"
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
      </section>
    </div>
  );
}
