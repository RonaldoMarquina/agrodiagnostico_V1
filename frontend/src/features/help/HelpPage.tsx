import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Headphones,
  Loader2,
  Mail,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useOptionalAuth } from '../../app/providers/AuthProvider';
import { resolveAssistantNavigation } from '../assistant/assistantTargets';
import { createAssistantApi } from '../../shared/api/endpoints/assistant';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { DiagnosisStatus } from '../../shared/api/types';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { StatusBadge } from '../../shared/ui/StatusBadge';

const SUPPORT_WHATSAPP_DISPLAY = '+51 961 156 603';
const SUPPORT_WHATSAPP_URL =
  'https://wa.me/51961156603?text=Hola%2C%20necesito%20ayuda%20t%C3%A9cnica%20con%20AgroDiagn%C3%B3stico.';
const SUPPORT_EMAIL = 'soporte@agrodiagnostico.tech';
const SUPPORT_EMAIL_URL =
  'mailto:soporte@agrodiagnostico.tech?subject=Soporte%20t%C3%A9cnico%20%C2%B7%20AgroDiagn%C3%B3stico';
const SUPPORT_HOURS = 'Lunes a sábado, 8:00 a 18:00';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  keywords: string;
  showStatuses?: boolean;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'photo-guide',
    question: '¿Cómo tomo una buena fotografía de una hoja de papa?',
    answer:
      'Enfoca una sola hoja de papa afectada con luz natural uniforme, evitando sombras fuertes, contraluz o movimiento. Usa formatos JPG, PNG o WebP de hasta 10 MB. El formato HEIC/HEIF aún no está habilitado en el servidor.',
    keywords: 'foto fotografia fotografias camara luz enfoque jpg png webp heic tamano 10 mb papa',
  },
  {
    id: 'official-statuses',
    question: '¿Qué significa cada estado oficial del diagnóstico?',
    answer:
      'Cada solicitud recorre estados verificados para que sepas en qué punto está tu análisis sin resultados ambiguos.',
    keywords: 'estados pendiente procesando completado no concluyente fallido cancelado',
    showStatuses: true,
  },
  {
    id: 'inconclusive',
    question: '¿Qué significa un resultado NO CONCLUYENTE?',
    answer:
      'Significa que el sistema prefirió no forzar una enfermedad porque la confianza visual fue insuficiente, la imagen no tuvo calidad o nitidez adecuada, o la foto no corresponde a una hoja de papa evaluable. Te sugerimos tomar otra fotografía con mejor foco y consultar a un profesional agronómico.',
    keywords: 'no concluyente low_confidence bad_image unsupported_crop confianza estados',
  },
  {
    id: 'clinical-scope',
    question: '¿Qué cultivos cubre hoy y reemplaza a un ingeniero agrónomo?',
    answer:
      'Actualmente el enfoque activo está dedicado al cultivo de papa; maíz y otros cultivos podrán incorporarse más adelante una vez validados. AgroDiagnóstico es una herramienta de apoyo orientativo basada en un catálogo revisado y nunca sustituye la inspección en campo ni las dosis prescritas por un profesional agronómico.',
    keywords: 'agronomo profesional medico certeza tratamiento dosis alcance papa maiz cultivos',
  },
  {
    id: 'offline-queue',
    question: '¿Qué ocurre si pierdo conexión al enviar una fotografía?',
    answer:
      'Si falla el envío por falta de conectividad, te preguntaremos antes de guardar una copia temporal en este dispositivo (sin contraseñas ni tokens). Podrás reintentar cuando abras nuevamente la aplicación reutilizando la misma clave idempotente para no duplicar diagnósticos. Los archivos locales se purgan al enviarse, al cerrar sesión o tras 24 horas.',
    keywords: 'conexion sin conexion offline internet cola indexeddb idempotente 24 horas',
  },
  {
    id: 'privacy',
    question: '¿Cómo se protegen mis fotografías y mi cuenta?',
    answer:
      'Tus fotografías se almacenan de forma privada y solo pueden consultarse con tu sesión autenticada (o por un administrador mediante acceso auditado). Puedes quitar registros de tu historial cuando desees y tus imágenes no se usan automáticamente para entrenar modelos.',
    keywords: 'privacidad seguridad fotos entrenar historial eliminar auditoria',
  },
  {
    id: 'google-account',
    question: '¿Puedo entrar con Google y también usar contraseña?',
    answer:
      'Sí. Puedes crear o acceder a tu cuenta directamente con el botón «Continuar con Google». Si además deseas iniciar sesión con correo y contraseña, entra a Mi cuenta → Seguridad y utiliza el enlace «Crear contraseña local opcional» para definir una contraseña manteniendo tu mismo historial.',
    keywords: 'google cuenta contrasena acceso login registro seguridad vincular',
  },
  {
    id: 'customer-support',
    question: '¿Cómo contacto con soporte al cliente?',
    answer:
      'Para dudas técnicas sobre tu cuenta, inicio de sesión o errores en la plataforma, escríbenos por WhatsApp al +51 961 156 603 o al correo soporte@agrodiagnostico.tech. Atendemos de lunes a sábado, de 8:00 a 18:00. Para emergencias de campo o recetas químicas, acude siempre a un profesional agronómico o SENASA.',
    keywords: 'soporte contacto whatsapp telefono correo email ayuda atencion cliente horario',
  },
];

const QUICK_TOPICS = [
  { label: 'Fotografías', term: 'foto' },
  { label: 'Estados', term: 'estados' },
  { label: 'Sin conexión', term: 'conexión' },
  { label: 'Privacidad', term: 'privacidad' },
  { label: 'Soporte', term: 'soporte' },
] as const;

const STATUS_DESCRIPTIONS: { status: DiagnosisStatus; text: string }[] = [
  { status: 'PENDIENTE', text: 'Fotografía recibida y en espera de turno.' },
  { status: 'PROCESANDO', text: 'Análisis en curso sobre la fotografía.' },
  { status: 'COMPLETADO', text: 'Resultado orientativo publicado con guía del catálogo.' },
  { status: 'NO_CONCLUYENTE', text: 'Sin clasificación forzada; se muestra motivo y consejos.' },
  { status: 'FALLIDO', text: 'No se pudo completar el procesamiento técnico.' },
  { status: 'CANCELADO', text: 'Solicitud cancelada antes de comenzar el análisis.' },
];

interface HelpBotAnswer {
  question: string;
  reply: string;
  navLink?: { path: string; label: string };
}

export function HelpPage({ client = httpClient }: { client?: AgroHttpClient } = {}) {
  const auth = useOptionalAuth();
  const assistantApi = useMemo(() => createAssistantApi(client), [client]);

  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string>('photo-guide');
  const [botLoading, setBotLoading] = useState(false);
  const [botAnswer, setBotAnswer] = useState<HelpBotAnswer | null>(null);
  const [botError, setBotError] = useState<ResolvedUserError | null>(null);
  const [lastIntent, setLastIntent] = useState<string | null>(null);

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.keywords.includes(q),
    );
  }, [query]);

  async function askAgroBot(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || botLoading) return;
    setBotLoading(true);
    setBotError(null);
    try {
      const response = await assistantApi.sendMessage(trimmed, {
        current_screen: 'HELP',
        last_intent: lastIntent,
      });
      if (response.intent) {
        setLastIntent(response.intent);
      }
      const userRole = auth?.user?.role ?? 'USER';
      const resolved = resolveAssistantNavigation(
        response.action ?? response.suggested_action,
        userRole,
      );
      const navLink =
        resolved.kind === 'NAVIGATE' && resolved.path !== '/ayuda'
          ? { path: resolved.path, label: resolved.label }
          : undefined;
      setBotAnswer({
        question: trimmed,
        reply: response.message,
        navLink,
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setBotError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              retryAfterSeconds: err.retryAfterSeconds,
              isNetworkError: err.isNetworkError,
            },
            'assistant',
          ),
        );
      } else {
        setBotError(resolveUserError({ isNetworkError: true }, 'assistant'));
      }
    } finally {
      setBotLoading(false);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void askAgroBot(query);
  }

  function handleSelectTopic(term: string) {
    const next = query.trim().toLowerCase() === term.toLowerCase() ? '' : term;
    setQuery(next);
    if (next) {
      const firstMatch = FAQ_ITEMS.find(
        (item) =>
          item.question.toLowerCase().includes(next) ||
          item.answer.toLowerCase().includes(next) ||
          item.keywords.includes(next),
      );
      if (firstMatch) setOpenId(firstMatch.id);
    }
  }

  return (
    <section aria-labelledby="help-heading" className="space-y-6">
      {/* Encabezado banner verde bosque con buscador y temas rápidos */}
      <div className="relative rounded-2xl bg-gradient-to-br from-[#16291D] via-[#1B3524] to-[#122217] border border-[#2D553B] text-white p-6 sm:p-7 overflow-hidden shadow-md space-y-5">
        <div
          aria-hidden="true"
          className="agro-grid-dark pointer-events-none absolute inset-0 opacity-50"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-48 w-48 rounded-full bg-[#4CAF50]/15 blur-2xl"
        />

        <div className="relative z-10 space-y-1.5 max-w-2xl">
          <nav aria-label="Ruta de navegación" className="text-xs font-medium text-[#AEE8BC]">
            <Link to="/inicio" className="hover:text-white transition-colors">
              Inicio
            </Link>
            <span className="mx-1.5 opacity-60" aria-hidden="true">
              /
            </span>
            <span className="text-white/85">Centro de ayuda</span>
          </nav>
          <h1 id="help-heading" className="text-2xl sm:text-3xl font-bold tracking-tight">
            Centro de ayuda
          </h1>
          <p className="text-sm sm:text-base text-white/80">
            Guía fotográfica para campo, explicación de estados oficiales, privacidad y alcance de
            AgroDiagnóstico.
          </p>
        </div>

        <div className="relative z-10 max-w-2xl space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search
                className="h-5 w-5 text-agro-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="help-search" className="sr-only">
                Buscar en preguntas frecuentes y guía o preguntar a AgroBot
              </label>
              <input
                id="help-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Busca en la guía o escribe tu consulta para AgroBot..."
                className="w-full min-h-[46px] pl-11 pr-10 py-2.5 rounded-xl border border-white/20 bg-white text-sm text-agro-ink placeholder:text-agro-muted shadow-sm focus:border-[#9CE3AE]"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setBotError(null);
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg text-agro-muted hover:text-agro-ink hover:bg-agro-bg flex items-center justify-center transition-colors"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={!query.trim() || botLoading}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#2E7D32] hover:bg-[#388E3C] text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-55 disabled:cursor-not-allowed shrink-0"
            >
              {botLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Consultando...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Preguntar</span>
                </>
              )}
            </button>
          </form>

          {/* Respuesta de AgroBot en solo texto (sin voz ni audio) */}
          {botAnswer ? (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-white/10 backdrop-blur-md border border-[#9CE3AE]/35 p-4 space-y-2.5 text-sm text-white"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#9CE3AE]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Respuesta de AgroBot (texto)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBotAnswer(null)}
                  aria-label="Cerrar respuesta de AgroBot"
                  className="h-7 w-7 -mr-1 -mt-1 rounded-lg text-white/75 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="text-xs text-white/70">Consulta: «{botAnswer.question}»</p>
              <div className="text-sm text-white/95 leading-relaxed whitespace-pre-line">
                {botAnswer.reply}
              </div>
              {botAnswer.navLink ? (
                <div className="pt-1">
                  <Link
                    to={botAnswer.navLink.path}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#16291D] hover:bg-[#EAF4EA] text-xs font-bold transition-colors"
                  >
                    <span>Ir a {botAnswer.navLink.label}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}

          {botError ? (
            <div
              role="alert"
              className="rounded-xl bg-[#3D2A0D]/85 border border-[#F6C86E]/40 px-4 py-3 text-xs sm:text-sm text-[#FBD98E] flex items-start justify-between gap-2"
            >
              <p>
                <strong className="text-white">{botError.title}:</strong> {botError.message}
              </p>
              <button
                type="button"
                onClick={() => setBotError(null)}
                aria-label="Cerrar aviso"
                className="text-white/70 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-white/70">Temas rápidos:</span>
            {QUICK_TOPICS.map((topic) => {
              const active = query.trim().toLowerCase() === topic.term.toLowerCase();
              return (
                <button
                  key={topic.label}
                  type="button"
                  onClick={() => handleSelectTopic(topic.term)}
                  aria-pressed={active}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#2E7D32] text-white border-[#9CE3AE]/60'
                      : 'bg-white/10 text-white/90 border-white/15 hover:bg-white/20'
                  }`}
                >
                  {topic.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dos columnas perfectamente alineadas en cabecera */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2 min-h-[28px]">
            <h2 className="text-lg font-bold text-agro-ink">Preguntas frecuentes</h2>
            <span className="text-xs font-medium text-agro-muted">
              {filteredFaqs.length} {filteredFaqs.length === 1 ? 'tema' : 'temas'}
            </span>
          </div>

          {filteredFaqs.length === 0 ? (
            <div className="rounded-2xl bg-agro-surface border border-agro-border p-6 text-center space-y-3">
              <p className="font-semibold text-agro-ink">No encontramos temas para «{query}»</p>
              <p className="text-sm text-agro-muted">
                Prueba buscando palabras como «foto», «estados», «no concluyente» o «privacidad».
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void askAgroBot(query)}
                  disabled={botLoading}
                  className="agro-btn-primary rounded-full text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Preguntar a AgroBot</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="agro-btn-secondary rounded-full text-xs"
                >
                  Ver todas las preguntas
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredFaqs.map((item) => {
                const isOpen = openId === item.id;
                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl bg-agro-surface border shadow-sm overflow-hidden transition-colors ${
                      isOpen
                        ? 'border-agro-primary/50 ring-1 ring-agro-primary/15'
                        : 'border-agro-border/90 hover:border-agro-primary/30'
                    }`}
                  >
                    <h3>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`faq-panel-${item.id}`}
                        onClick={() => setOpenId(isOpen ? '' : item.id)}
                        className={`w-full px-5 py-4 min-h-[56px] text-left flex items-center justify-between gap-3 font-semibold text-sm sm:text-base transition-colors ${
                          isOpen
                            ? 'text-agro-primary-dark bg-agro-primary-soft/25'
                            : 'text-agro-ink hover:bg-agro-bg/50'
                        }`}
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`h-5 w-5 shrink-0 transition-transform ${
                            isOpen ? 'rotate-180 text-agro-primary' : 'text-agro-muted'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </h3>
                    {isOpen ? (
                      <div
                        id={`faq-panel-${item.id}`}
                        className="px-5 pb-5 pt-3 text-sm text-agro-muted leading-relaxed space-y-3 border-t border-agro-border/60"
                      >
                        <p>{item.answer}</p>
                        {item.showStatuses ? (
                          <ul className="space-y-2 pt-1">
                            {STATUS_DESCRIPTIONS.map(({ status, text }) => (
                              <li
                                key={status}
                                className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs sm:text-sm"
                              >
                                <StatusBadge status={status} />
                                <span className="text-agro-ink">{text}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Columna derecha alineada con Preguntas frecuentes */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2 min-h-[28px]">
            <h2 className="text-lg font-bold text-agro-ink">Guía rápida</h2>
          </div>

          <div className="space-y-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
              <h3 className="text-base font-bold text-agro-ink">Lista rápida antes de fotografiar</h3>
              <ul className="space-y-2.5 text-sm text-agro-muted">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="h-4 w-4 text-agro-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>Limpia el lente y enfoca una sola hoja de papa.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="h-4 w-4 text-agro-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>Usa luz natural pareja; evita flash directo y sombras duras.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="h-4 w-4 text-agro-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>Guarda la foto en JPG, PNG o WebP (hasta 10 MB).</span>
                </li>
              </ul>

              <div className="pt-2 flex flex-wrap gap-2.5">
                <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full text-sm">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Nuevo diagnóstico</span>
                </Link>
                <Link to="/cuenta" className="agro-btn-secondary rounded-full text-sm">
                  <span>Ir a Mi cuenta</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              <div className="pt-3 border-t border-agro-border/70">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-agro-primary-dark hover:text-agro-primary transition-colors"
                >
                  <span>Ver portada pública</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className="h-10 w-10 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
                  <Headphones className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <h3 className="text-base font-bold text-agro-ink">Soporte al cliente</h3>
                  <p className="text-xs sm:text-sm text-agro-muted leading-snug">
                    ¿Tienes algún inconveniente con tu cuenta o el uso de la plataforma? Escríbenos
                    directamente.
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-agro-bg border border-agro-border text-xs font-medium text-agro-ink">
                <Clock className="h-3.5 w-3.5 text-agro-primary" aria-hidden="true" />
                <span>{SUPPORT_HOURS}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                <a
                  href={SUPPORT_WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1F7A3E] hover:bg-[#186332] text-white text-sm font-semibold shadow-sm transition-colors"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={SUPPORT_EMAIL_URL}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-agro-bg hover:bg-agro-primary-soft/50 text-agro-ink border border-agro-border text-sm font-semibold transition-colors"
                >
                  <Mail className="h-4 w-4 shrink-0 text-agro-primary" aria-hidden="true" />
                  <span>Enviar correo</span>
                </a>
              </div>

              <div className="pt-2 border-t border-agro-border/70 text-xs text-agro-muted space-y-1">
                <p>
                  WhatsApp: <strong className="text-agro-ink">{SUPPORT_WHATSAPP_DISPLAY}</strong>
                </p>
                <p className="break-all">
                  Correo: <strong className="text-agro-ink">{SUPPORT_EMAIL}</strong>
                </p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-primary-soft/65 border border-agro-primary/25 border-l-4 border-l-agro-primary p-5 flex items-start gap-3">
              <span className="h-9 w-9 rounded-xl bg-agro-surface text-agro-primary-dark flex items-center justify-center shrink-0 shadow-sm">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-agro-primary-dark">
                  Apoyo orientativo, no diagnóstico clínico
                </p>
                <p className="text-agro-muted text-xs sm:text-sm leading-relaxed">
                  Ante pérdida rápida del cultivo o antes de aplicar agroquímicos, confirma siempre
                  en campo con un profesional agronómico autorizado.
                </p>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
