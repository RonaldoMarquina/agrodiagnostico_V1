import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { createAssistantApi } from '../../shared/api/endpoints/assistant';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AssistantTurnPayload, UserRole } from '../../shared/api/types';
import { offlineDiagnosisQueue } from '../../shared/lib/offlineQueue';
import { resolveUserError } from '../../shared/messages/errorCatalog';
import {
  getContextualQuickPrompts,
  resolveAssistantNavigation,
  resolveAssistantScreen,
} from './assistantTargets';

interface SpeechRecognitionResultItem {
  readonly isFinal: boolean;
  readonly 0?: { readonly transcript: string };
}

interface SpeechRecognitionEventLike {
  readonly results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionErrorEventLike {
  readonly error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function isSpeechSynthesisSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'speechSynthesis' in window &&
    typeof window.speechSynthesis?.speak === 'function' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\bNO_CONCLUYENTE\b/g, 'no concluyente')
    .replace(/\bLOW_CONFIDENCE\b/g, 'baja confianza')
    .replace(/\bBAD_IMAGE\b/g, 'imagen deficiente')
    .replace(/\bUNSUPPORTED_CROP\b/g, 'cultivo no soportado')
    .replace(/\bINACTIVE_GATE_BLOCKED\b/g, 'inactivo por compuerta de seguridad')
    .replace(/\bNO_ACTIVE_MODEL\b/g, 'sin modelo activo')
    .replace(/\bPOLICY_BLOCKED\b/g, 'bloqueado por política')
    .replace(/[•▪◦]/g, '')
    .replace(/\n+/g, '. ')
    .replace(/\s+/g, ' ')
    .replace(/\.{2,}/g, '.')
    .trim();
}

function pickSpanishVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  try {
    const voices = synth.getVoices();
    if (!voices || voices.length === 0) return null;
    const preferredOrder = ['es-pe', 'es-419', 'es-mx', 'es-co', 'es-es'];
    for (const code of preferredOrder) {
      const found = voices.find((v) => v.lang.toLowerCase() === code);
      if (found) return found;
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith('es')) ?? null;
  } catch {
    return null;
  }
}

function AgroBotAvatar({
  size = 32,
  variant = 'full',
}: {
  size?: number;
  variant?: 'full' | 'head';
}) {
  const uid = useId().replace(/:/g, '');
  const shellGrad = `agrobot-shell-${uid}`;
  const bodyGrad = `agrobot-body-${uid}`;
  const visorGrad = `agrobot-visor-${uid}`;
  const ledGlow = `agrobot-glow-${uid}`;
  const scanMask = `agrobot-scan-${uid}`;

  const viewBox = variant === 'full' ? '0 0 64 70' : '0 4 64 40';

  return (
    <svg
      width={size}
      height={variant === 'full' ? Math.round(size * 1.09) : size}
      viewBox={viewBox}
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_3px_6px_rgba(6,44,24,0.35)]"
    >
      <defs>
        {/* Sombreado 3D blanco brillante con reflejo verde suave */}
        <radialGradient id={shellGrad} cx="36%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#EFF7F2" />
          <stop offset="100%" stopColor="#B8D8C3" />
        </radialGradient>
        <radialGradient id={bodyGrad} cx="38%" cy="25%" r="74%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#E9F5EE" />
          <stop offset="100%" stopColor="#A9CEB7" />
        </radialGradient>
        {/* Visor oscuro brillante con halo esmeralda interno */}
        <radialGradient id={visorGrad} cx="50%" cy="46%" r="58%">
          <stop offset="0%" stopColor="#134E32" />
          <stop offset="55%" stopColor="#0A281A" />
          <stop offset="100%" stopColor="#04110B" />
        </radialGradient>
        {/* Resplandor verde LED */}
        <filter id={ledGlow} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.35" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        {/* Patrón de líneas horizontales tipo LED en ojos y sonrisa */}
        <pattern
          id={scanMask}
          width="6"
          height="2.1"
          patternUnits="userSpaceOnUse"
        >
          <rect x="0" y="0" width="6" height="1.25" fill="#FFFFFF" />
        </pattern>
        <mask id={`${scanMask}-m`}>
          <rect x="0" y="0" width="64" height="70" fill={`url(#${scanMask})`} />
        </mask>
      </defs>

      {/* Antena vertical lateral derecha estilo robot 3D */}
      <rect x="52.2" y="5.5" width="2.4" height="19" rx="1.2" fill={`url(#${shellGrad})`} />
      <circle cx="53.4" cy="5.5" r="2.1" fill="#4ADE80" filter={`url(#${ledGlow})`} />

      {/* Orejeras laterales 3D */}
      <rect x="8.2" y="20" width="4.4" height="10.5" rx="2.2" fill={`url(#${bodyGrad})`} />
      <rect x="51.4" y="20" width="4.4" height="10.5" rx="2.2" fill={`url(#${bodyGrad})`} />
      <rect x="11.2" y="21.8" width="1.6" height="7" rx="0.8" fill="#86EFAC" opacity="0.7" />
      <rect x="51.2" y="21.8" width="1.6" height="7" rx="0.8" fill="#86EFAC" opacity="0.7" />

      {/* Cabeza redondeada 3D blanca */}
      <rect
        x="12"
        y="9.5"
        width="40"
        height="31.5"
        rx="15.5"
        fill={`url(#${shellGrad})`}
        stroke="#A7C9B3"
        strokeWidth="0.9"
      />
      {/* Brillo especular superior en el casco */}
      <ellipse cx="26" cy="14" rx="10" ry="2.4" fill="#FFFFFF" opacity="0.8" />

      {/* Marco interior verde suave alrededor del visor */}
      <rect
        x="16.2"
        y="13.8"
        width="31.6"
        height="22.8"
        rx="10.5"
        fill={`url(#${visorGrad})`}
        stroke="#22C55E"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      {/* Reflejo curvo del cristal del visor */}
      <path
        d="M21 16.5C25 14.8 39 14.8 43 16.5"
        stroke="#A7F3D0"
        strokeOpacity="0.32"
        strokeWidth="1.3"
        strokeLinecap="round"
      />

      {/* Ojos y sonrisa LED verde esmeralda con líneas horizontales */}
      <g filter={`url(#${ledGlow})`} mask={`url(#${scanMask}-m)`}>
        <circle cx="25.6" cy="23.2" r="4.1" fill="#4ADE80" />
        <circle cx="38.4" cy="23.2" r="4.1" fill="#4ADE80" />
        <path
          d="M27.6 30.2C29.2 33.4 34.8 33.4 36.4 30.2"
          stroke="#6EE7B7"
          strokeWidth="2.7"
          strokeLinecap="round"
        />
      </g>

      {/* Cuerpo flotante y bracitos (solo en variant='full') */}
      {variant === 'full' ? (
        <g>
          {/* Brazos flotantes estilo cápsula */}
          <ellipse
            cx="14.5"
            cy="52.5"
            rx="4.2"
            ry="7.8"
            transform="rotate(14 14.5 52.5)"
            fill={`url(#${bodyGrad})`}
          />
          <ellipse
            cx="49.5"
            cy="52.5"
            rx="4.2"
            ry="7.8"
            transform="rotate(-14 49.5 52.5)"
            fill={`url(#${bodyGrad})`}
          />
          {/* Torso ovalado flotante */}
          <path
            d="M20.5 47.2C20.5 42.5 25.6 41 32 41C38.4 41 43.5 42.5 43.5 47.2C43.5 56.5 38.6 64.5 32 66.2C25.4 64.5 20.5 56.5 20.5 47.2Z"
            fill={`url(#${bodyGrad})`}
          />
          {/* Línea sutil de cintura */}
          <path
            d="M23.5 57.5C26.5 59.3 37.5 59.3 40.5 57.5"
            stroke="#9FC8AE"
            strokeWidth="1"
            strokeLinecap="round"
          />
          {/* Aro luminoso verde en el pecho */}
          <circle
            cx="32"
            cy="51.2"
            r="2.4"
            fill="#ECFDF5"
            stroke="#22C55E"
            strokeWidth="1.5"
            filter={`url(#${ledGlow})`}
          />
          {/* Sombra flotante en la base */}
          <ellipse cx="32" cy="68.5" rx="9" ry="1.4" fill="#14532D" opacity="0.28" />
        </g>
      ) : null}
    </svg>
  );
}

interface SuggestedNavigationLink {
  path: string;
  label: string;
}

interface ChatEntry {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  text: string;
  navigatedLabel?: string;
  suggestedNav?: SuggestedNavigationLink;
  variant?: 'default' | 'warning';
  correlationId?: string;
}

const MAX_MESSAGE_LENGTH = 2000;

function buildWelcomeEntry(role: UserRole): ChatEntry {
  if (role === 'ADMIN') {
    return {
      id: 'welcome-admin',
      sender: 'assistant',
      text:
        '¡Hola! Soy AgroBot, tu copiloto operativo en AgroDiagnóstico. ' +
        'Puedo resumirte en vivo auditoría, monitoreo, métricas, usuarios o el estado del modelo/catálogo (solo lectura), y llevarte a cualquier módulo.',
    };
  }
  return {
    id: 'welcome-user',
    sender: 'assistant',
    text:
      '¡Hola! Soy AgroBot, tu asistente en AgroDiagnóstico. ' +
      'Puedo resumir tu actividad reciente, llevarte a cualquier sección de tu cuenta o explicarte cómo tomar una buena foto y qué significan los estados.',
  };
}

function createLocalEntryId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Renderiza texto plano escapado con soporte seguro de saltos de línea y viñetas (INV-10).
 * Nunca interpreta HTML ni enlaces externos.
 */
function FormattedPlainText({ text }: { text: string }) {
  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length <= 1) {
    return <p className="leading-snug">{text}</p>;
  }

  return (
    <div className="space-y-1.5 leading-snug">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('•') || trimmed.startsWith('- ')) {
          const content = trimmed.replace(/^[•-]\s*/, '');
          return (
            <div key={`${idx}-${content.slice(0, 16)}`} className="flex items-start gap-1.5">
              <span className="text-agro-primary font-bold select-none" aria-hidden="true">
                •
              </span>
              <span>{content}</span>
            </div>
          );
        }
        return (
          <p key={`${idx}-${trimmed.slice(0, 16)}`} className={idx === 0 ? 'font-medium' : ''}>
            {trimmed}
          </p>
        );
      })}
    </div>
  );
}

/**
 * Widget conversacional flotante de AgroBot (AT-20, ADR-0015, ADR-0019).
 * - Visible exclusivamente para usuarios autenticados (montado en UserLayout y AdminLayout).
 * - Estrictamente en memoria: cero persistencia en almacenamiento del navegador.
 * - Envía contexto cerrado (current_screen, last_intent) sin PII.
 * - Dictado por voz con envío automático + lectura en voz nativa (Web Speech API, sin subir audio).
 */
export function AssistantWidget({ client = httpClient }: { client?: AgroHttpClient }) {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const api = useMemo(() => createAssistantApi(client), [client]);

  const role: UserRole = user?.role ?? 'USER';
  const currentScreen = useMemo(
    () => resolveAssistantScreen(location.pathname),
    [location.pathname],
  );
  const voiceSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const ttsSupported = useMemo(() => isSpeechSynthesisSupported(), []);

  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);
  const [lastIntent, setLastIntent] = useState<string | null>(null);
  const [entries, setEntries] = useState<ChatEntry[]>(() => [buildWelcomeEntry(role)]);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [alwaysSpeak, setAlwaysSpeak] = useState(false);
  const [speakingEntryId, setSpeakingEntryId] = useState<string | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState<number | null>(null);

  const toggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voicePrefixRef = useRef<string>('');
  const latestSpokenRef = useRef<string>('');
  const voiceAbortedRef = useRef<boolean>(false);
  const prevRoleRef = useRef<UserRole>(role);
  const sendTextRef = useRef<(rawText: string, options?: { fromVoice?: boolean }) => Promise<void>>(
    async () => {},
  );

  function stopSpeaking() {
    if (isSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignorar estado interno del sintetizador
      }
    }
    setSpeakingEntryId(null);
  }

  function speakText(text: string, entryId: string) {
    if (!isSpeechSynthesisSupported()) return;
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new window.SpeechSynthesisUtterance(cleaned);
      utterance.lang = 'es-PE';
      utterance.rate = 1.02;
      const spanishVoice = pickSpanishVoice(synth);
      if (spanishVoice) {
        utterance.voice = spanishVoice;
        utterance.lang = spanishVoice.lang;
      }
      utterance.onstart = () => {
        setSpeakingEntryId(entryId);
      };
      utterance.onend = () => {
        setSpeakingEntryId((curr) => (curr === entryId ? null : curr));
      };
      utterance.onerror = () => {
        setSpeakingEntryId((curr) => (curr === entryId ? null : curr));
      };
      setSpeakingEntryId(entryId);
      synth.speak(utterance);
    } catch {
      setSpeakingEntryId(null);
    }
  }

  // Actualizar contador local de cola offline al abrir el chat o cambiar de pantalla
  useEffect(() => {
    if (!open || !user?.id) return;
    let cancelled = false;
    offlineDiagnosisQueue
      .listForOwner(user.id)
      .then((res) => {
        if (!cancelled) {
          setOfflinePendingCount(res.items.length);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOfflinePendingCount(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, user?.id, location.pathname]);

  // Reiniciar bienvenida en memoria si cambia el rol autenticado
  useEffect(() => {
    if (prevRoleRef.current !== role) {
      prevRoleRef.current = role;
      setEntries([buildWelcomeEntry(role)]);
      setLastIntent(null);
      stopSpeaking();
    }
  }, [role]);

  // Detener dictado y audio al cerrar o desmontar
  useEffect(() => {
    if (!open) {
      if (recognitionRef.current) {
        voiceAbortedRef.current = true;
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignorar estado interno del navegador
        }
        recognitionRef.current = null;
        setListening(false);
      }
      stopSpeaking();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        voiceAbortedRef.current = true;
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignorar al desmontar
        }
        recognitionRef.current = null;
      }
      if (isSpeechSynthesisSupported()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignorar al desmontar
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        toggleButtonRef.current?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [entries, open]);

  useEffect(() => {
    if (open && !sending) {
      inputRef.current?.focus();
    }
  }, [open, sending]);

  if (!isAuthenticated || !user) {
    return null;
  }

  const quickPrompts = getContextualQuickPrompts(user.role, currentScreen);

  function stopVoiceRecognition({ abort = false }: { abort?: boolean } = {}) {
    if (abort) {
      voiceAbortedRef.current = true;
      latestSpokenRef.current = '';
    }
    if (recognitionRef.current) {
      try {
        if (abort) {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {
        // Ignorar si ya terminó
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }

  function handleToggleVoice() {
    setVoiceNotice(null);
    stopSpeaking();

    if (listening) {
      stopVoiceRecognition({ abort: false });
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNotice('Tu navegador no soporta dictado por voz. Puedes escribir tu consulta.');
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'es-PE';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      voicePrefixRef.current = inputValue.trim();
      latestSpokenRef.current = '';
      voiceAbortedRef.current = false;

      recognition.onstart = () => {
        setListening(true);
        setVoiceNotice(null);
      };

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const transcript = event.results[i]?.[0]?.transcript;
          if (transcript) {
            parts.push(transcript.trim());
          }
        }
        const spoken = parts.join(' ').trim();
        if (spoken) {
          const combined = voicePrefixRef.current
            ? `${voicePrefixRef.current} ${spoken}`
            : spoken;
          const clipped = combined.slice(0, MAX_MESSAGE_LENGTH);
          latestSpokenRef.current = clipped;
          setInputValue(clipped);
        }
      };

      recognition.onerror = (event) => {
        const errCode = event.error ?? '';
        voiceAbortedRef.current = true;
        latestSpokenRef.current = '';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setVoiceNotice('Permiso de micrófono denegado. Habilítalo en tu navegador para dictar.');
        } else if (errCode === 'no-speech') {
          setVoiceNotice('No se escuchó voz. Intenta acercarte al micrófono y volver a dictar.');
        } else if (errCode !== 'aborted') {
          setVoiceNotice('No fue posible usar el micrófono en este momento.');
        }
        setListening(false);
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        const spokenToSend = latestSpokenRef.current.trim();
        const wasAborted = voiceAbortedRef.current;
        latestSpokenRef.current = '';
        voiceAbortedRef.current = false;

        if (!wasAborted && spokenToSend) {
          void sendTextRef.current(spokenToSend, { fromVoice: true });
        } else {
          inputRef.current?.focus();
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      setVoiceNotice('No fue posible iniciar el dictado por voz.');
    }
  }

  async function sendText(rawText: string, options: { fromVoice?: boolean } = {}) {
    const trimmed = rawText.trim();
    if (!trimmed || sending || !user) return;
    if (listening) {
      stopVoiceRecognition({ abort: true });
    }
    stopSpeaking();
    setVoiceNotice(null);

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setEntries((prev) => [
        ...prev,
        {
          id: createLocalEntryId(),
          sender: 'system',
          variant: 'warning',
          text: `El mensaje supera el límite de ${MAX_MESSAGE_LENGTH} caracteres.`,
        },
      ]);
      return;
    }

    const shouldAutoSpeak = Boolean(options.fromVoice) || alwaysSpeak;
    const recentTurns: AssistantTurnPayload[] = entries
      .filter(
        (entry) =>
          (entry.sender === 'user' || entry.sender === 'assistant') &&
          !entry.id.startsWith('welcome-'),
      )
      .slice(-6)
      .map(
        (entry): AssistantTurnPayload => ({
          role: entry.sender === 'user' ? 'user' : 'assistant',
          text: entry.text.trim().slice(0, 500),
        }),
      )
      .filter((turn) => turn.text.length > 0);

    setInputValue('');
    setEntries((prev) => [
      ...prev,
      { id: createLocalEntryId(), sender: 'user', text: trimmed },
    ]);
    setSending(true);

    try {
      let currentOfflineCount = offlinePendingCount;
      try {
        const queueRes = await offlineDiagnosisQueue.listForOwner(user.id);
        currentOfflineCount = queueRes.items.length;
        setOfflinePendingCount(currentOfflineCount);
      } catch {
        // Sin IndexedDB (ej. pruebas o modo privado restringido)
      }

      const response = await api.sendMessage(trimmed, {
        current_screen: currentScreen,
        last_intent: lastIntent,
        ...(currentOfflineCount !== null ? { offline_pending_count: currentOfflineCount } : {}),
        ...(recentTurns.length > 0 ? { recent_turns: recentTurns } : {}),
      });

      if (response.intent) {
        setLastIntent(response.intent);
      }

      let navigatedLabel: string | undefined;
      let suggestedNav: SuggestedNavigationLink | undefined;
      let blockedNotice: string | null = null;

      if (response.status === 'SUCCESS' && response.action) {
        const resolved = resolveAssistantNavigation(response.action, user.role);
        if (resolved.kind === 'NAVIGATE') {
          navigatedLabel = resolved.label;
          navigate(resolved.path);
        } else if (resolved.kind === 'BLOCKED') {
          blockedNotice =
            resolved.reason === 'ROLE_FORBIDDEN'
              ? 'No tienes permiso para abrir esa sección administrativa con tu rol actual.'
              : 'La ruta sugerida no pertenece a la lista autorizada de navegación interna.';
        }
      }

      if (response.status === 'SUCCESS' && response.suggested_action) {
        const resolvedSuggested = resolveAssistantNavigation(response.suggested_action, user.role);
        if (resolvedSuggested.kind === 'NAVIGATE') {
          suggestedNav = {
            path: resolvedSuggested.path,
            label: resolvedSuggested.label,
          };
        }
      }

      const assistantEntryId = createLocalEntryId();
      setEntries((prev) => {
        const next: ChatEntry[] = [
          ...prev,
          {
            id: assistantEntryId,
            sender: 'assistant',
            text: response.message,
            navigatedLabel,
            suggestedNav,
          },
        ];
        if (blockedNotice) {
          next.push({
            id: createLocalEntryId(),
            sender: 'system',
            variant: 'warning',
            text: blockedNotice,
          });
        }
        return next;
      });

      if (shouldAutoSpeak) {
        speakText(blockedNotice ?? response.message, assistantEntryId);
      }
    } catch (err) {
      let noticeText =
        'El asistente no está disponible temporalmente. Puedes seguir usando la navegación manual con normalidad.';
      let correlationId: string | undefined;

      if (err instanceof ApiClientError) {
        correlationId = err.correlationId;
        if (err.status === 503 || err.code === 'ASSISTANT_UNAVAILABLE') {
          noticeText =
            'El asistente no está disponible en este momento. Puedes continuar navegando manualmente por toda la aplicación.';
        } else if (err.status === 429) {
          noticeText =
            'Se alcanzó el límite temporal de consultas al asistente. Espera unos segundos o utiliza el menú manual.';
        } else if (err.status === 504) {
          noticeText =
            'El asistente tardó demasiado en responder. Inténtalo de nuevo o usa la navegación manual.';
        } else if (err.status === 403) {
          noticeText = 'No tienes permiso para acceder a esa sección desde tu cuenta.';
        } else {
          noticeText = resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'generic',
          ).message;
        }
      }

      const errorEntryId = createLocalEntryId();
      setEntries((prev) => [
        ...prev,
        {
          id: errorEntryId,
          sender: 'system',
          variant: 'warning',
          text: noticeText,
          correlationId,
        },
      ]);

      if (shouldAutoSpeak) {
        speakText(noticeText, errorEntryId);
      }
    } finally {
      setSending(false);
    }
  }

  sendTextRef.current = sendText;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendText(inputValue, { fromVoice: false });
  }

  function handleClose() {
    stopVoiceRecognition({ abort: true });
    stopSpeaking();
    setOpen(false);
    toggleButtonRef.current?.focus();
  }

  function handleResetConversation() {
    stopVoiceRecognition({ abort: true });
    stopSpeaking();
    setEntries([buildWelcomeEntry(role)]);
    setLastIntent(null);
    setInputValue('');
    setVoiceNotice(null);
    inputRef.current?.focus();
  }

  function handleToggleAlwaysSpeak() {
    if (alwaysSpeak) {
      stopSpeaking();
      setAlwaysSpeak(false);
    } else {
      setAlwaysSpeak(true);
    }
  }

  function handleToggleEntryAudio(entry: ChatEntry) {
    if (speakingEntryId === entry.id) {
      stopSpeaking();
    } else {
      speakText(entry.text, entry.id);
    }
  }

  return (
    <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 print-hide print:hidden">
      {open ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="assistant-widget-title"
          className="w-[min(calc(100vw-2rem),396px)] rounded-3xl bg-agro-surface border border-agro-border shadow-[0_20px_50px_-15px_rgba(22,41,29,0.35)] overflow-hidden flex flex-col max-h-[min(78vh,580px)]"
        >
          {/* Cabecera */}
          <div className="bg-gradient-to-r from-[#16291D] to-[#1D3927] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="h-11 w-11 rounded-2xl bg-emerald-500/15 border border-emerald-300/25 flex items-center justify-center shrink-0">
                <AgroBotAvatar size={34} variant="full" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 id="assistant-widget-title" className="text-sm font-bold truncate">
                    AgroBot
                  </h2>
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                </div>
                <p className="text-[11px] text-white/80 truncate">
                  {user.role === 'ADMIN'
                    ? 'Copiloto operativo · Solo lectura'
                    : 'Guía y navegación asistida'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {ttsSupported ? (
                <button
                  type="button"
                  onClick={handleToggleAlwaysSpeak}
                  aria-label={
                    alwaysSpeak ? 'Silenciar respuestas en voz' : 'Activar respuestas en voz'
                  }
                  aria-pressed={alwaysSpeak}
                  title={
                    alwaysSpeak
                      ? 'Lectura automática activada (clic para silenciar)'
                      : 'Activar lectura automática en voz (por micrófono responde en voz)'
                  }
                  className={`inline-flex items-center justify-center h-9 w-9 rounded-xl transition-colors ${
                    alwaysSpeak
                      ? 'bg-white/15 text-emerald-300 hover:bg-white/20'
                      : 'text-white/75 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {alwaysSpeak ? (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              ) : null}
              {entries.length > 1 ? (
                <button
                  type="button"
                  onClick={handleResetConversation}
                  aria-label="Reiniciar conversación"
                  title="Nueva conversación"
                  className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleClose}
                aria-label="Cerrar asistente"
                className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Conversación en memoria */}
          <div
            ref={listRef}
            aria-live="polite"
            className="flex-1 overflow-y-auto p-4 space-y-3 bg-agro-bg/60"
          >
            {entries.map((entry) => {
              if (entry.sender === 'user') {
                return (
                  <div key={entry.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-agro-primary text-white px-3.5 py-2.5 text-sm leading-snug">
                      {entry.text}
                    </div>
                  </div>
                );
              }
              if (entry.sender === 'system') {
                return (
                  <div
                    key={entry.id}
                    role="status"
                    className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg px-3.5 py-2.5 text-xs text-agro-warn space-y-1"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-agro-ink leading-snug">{entry.text}</p>
                    </div>
                    {entry.correlationId ? (
                      <p className="font-mono text-[11px] text-agro-muted pl-6">
                        Soporte: {entry.correlationId}
                      </p>
                    ) : null}
                  </div>
                );
              }
              const isSpeakingThis = speakingEntryId === entry.id;
              return (
                <div key={entry.id} className="flex items-end gap-2 justify-start">
                  <span className="flex items-center justify-center shrink-0 mb-0.5">
                    <AgroBotAvatar size={34} variant="full" />
                  </span>
                  <div className="max-w-[84%] rounded-2xl rounded-bl-md bg-agro-surface border border-agro-border px-3.5 py-2.5 text-sm text-agro-ink space-y-2 shadow-xs">
                    <FormattedPlainText text={entry.text} />
                    {entry.navigatedLabel ? (
                      <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-semibold">
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Abriendo: {entry.navigatedLabel}</span>
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.suggestedNav ? (
                        <button
                          type="button"
                          onClick={() => navigate(entry.suggestedNav!.path)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-agro-primary/35 bg-agro-primary-soft/70 hover:bg-agro-primary-soft text-agro-primary-dark text-xs font-semibold transition-colors"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ir a: {entry.suggestedNav.label}</span>
                        </button>
                      ) : null}
                      {ttsSupported ? (
                        <button
                          type="button"
                          onClick={() => handleToggleEntryAudio(entry)}
                          aria-label={isSpeakingThis ? 'Detener audio' : 'Escuchar respuesta'}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            isSpeakingThis
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'text-agro-muted hover:text-agro-ink hover:bg-agro-bg'
                          }`}
                        >
                          {isSpeakingThis ? (
                            <>
                              <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              <span>Detener</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3 w-3" aria-hidden="true" />
                              <span>Escuchar</span>
                            </>
                          )}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {sending ? (
              <div className="flex items-center gap-2 text-xs text-agro-muted px-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-agro-primary" aria-hidden="true" />
                <span>AgroBot está respondiendo...</span>
              </div>
            ) : null}
          </div>

          {/* Sugerencias rápidas contextuales */}
          <div className="px-3 py-2 border-t border-agro-border/70 bg-agro-surface flex flex-wrap gap-1.5">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void sendText(prompt, { fromVoice: false })}
                className="px-2.5 py-1 rounded-full border border-agro-border bg-agro-bg hover:bg-agro-primary-soft hover:border-agro-primary/40 text-xs font-medium text-agro-ink transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Aviso de dictado por voz */}
          {listening || voiceNotice ? (
            <div
              role="status"
              className={`px-3.5 py-1.5 text-xs flex items-center gap-2 border-t ${
                listening
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-agro-warn-bg border-agro-warn/30 text-agro-ink'
              }`}
            >
              {listening ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0" aria-hidden="true" />
                  <span>Escuchando… al terminar de hablar se enviará automáticamente.</span>
                </>
              ) : (
                <span>{voiceNotice}</span>
              )}
            </div>
          ) : null}

          {/* Formulario */}
          <form
            onSubmit={handleSubmit}
            autoComplete="off"
            className="p-3 border-t border-agro-border bg-agro-surface flex items-center gap-2"
          >
            <label htmlFor="assistant-message-input" className="sr-only">
              Escribe tu consulta para el asistente
            </label>
            <input
              ref={inputRef}
              id="assistant-message-input"
              type="text"
              autoComplete="off"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={
                listening
                  ? 'Escuchando tu voz...'
                  : voiceSupported
                    ? 'Escríbele o háblale a AgroBot...'
                    : 'Escríbele a AgroBot...'
              }
              aria-busy={sending}
              className="flex-1 min-h-touch px-3.5 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary focus:outline-none focus:ring-2 focus:ring-agro-primary/25 transition-colors"
            />
            {voiceSupported ? (
              <button
                type="button"
                onClick={handleToggleVoice}
                aria-label={listening ? 'Detener dictado por voz' : 'Dictar consulta por voz'}
                aria-pressed={listening}
                title={listening ? 'Detener y enviar' : 'Hablar con AgroBot (envío automático)'}
                className={`inline-flex items-center justify-center min-h-touch min-w-touch rounded-xl border transition-colors ${
                  listening
                    ? 'bg-red-50 border-red-300 text-red-600 hover:bg-red-100'
                    : 'bg-agro-bg/70 border-agro-border text-agro-ink hover:bg-agro-primary-soft hover:border-agro-primary/40 hover:text-agro-primary-dark'
                }`}
              >
                {listening ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            ) : null}
            <button
              type="submit"
              disabled={sending || !inputValue.trim()}
              aria-label="Enviar mensaje al asistente"
              className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-xl bg-agro-primary hover:bg-agro-primary-dark text-white disabled:opacity-50 transition-colors"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <div className="px-3.5 py-2 bg-agro-bg/70 border-t border-agro-border/60 flex items-center gap-1.5 text-[11px] text-agro-muted">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-agro-primary" aria-hidden="true" />
            <span>No guarda historial local ni emite diagnósticos agronómicos.</span>
          </div>
        </div>
      ) : (
        <button
          ref={toggleButtonRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-label="Abrir asistente de navegación"
          className="group inline-flex items-center gap-2.5 min-h-[58px] pl-3 pr-4.5 py-2 rounded-full bg-gradient-to-r from-[#143522] via-[#1B4B2F] to-[#1E5635] hover:from-[#184029] hover:to-[#246840] border border-emerald-400/35 text-white text-sm font-semibold shadow-[0_12px_30px_-8px_rgba(16,64,38,0.55)] hover:-translate-y-0.5 transition-all"
        >
          <span className="transition-transform duration-300 group-hover:scale-105">
            <AgroBotAvatar size={36} variant="full" />
          </span>
          <span className="hidden sm:inline tracking-tight">AgroBot</span>
        </button>
      )}
    </div>
  );
}
