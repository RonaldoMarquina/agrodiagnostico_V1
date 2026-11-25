import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { createAssistantApi } from '../../shared/api/endpoints/assistant';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import { resolveUserError } from '../../shared/messages/errorCatalog';
import { resolveAssistantNavigation } from './assistantTargets';

interface ChatEntry {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  text: string;
  navigatedLabel?: string;
  variant?: 'default' | 'warning';
  correlationId?: string;
}

const MAX_MESSAGE_LENGTH = 2000;

const USER_QUICK_PROMPTS = [
  'Quiero subir una nueva foto',
  'Llévame a mi historial',
  '¿Qué significa NO CONCLUYENTE?',
];

const ADMIN_QUICK_PROMPTS = [
  'Abrir auditoría',
  'Ver monitoreo del sistema',
  'Abrir gestión de usuarios',
];

function createLocalEntryId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Widget conversacional flotante del asistente (AT-20).
 * - Visible exclusivamente para usuarios autenticados (montado en UserLayout y AdminLayout).
 * - Estrictamente en memoria: cero persistencia en almacenamiento del navegador.
 * - Solo navegación asistida en tabla cerrada con guarda RBAC cliente; cero mutaciones.
 */
export function AssistantWidget({ client = httpClient }: { client?: AgroHttpClient }) {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const api = useMemo(() => createAssistantApi(client), [client]);

  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Hola. Puedo llevarte a las secciones permitidas de tu cuenta o explicar cómo funciona AgroDiagnóstico.',
    },
  ]);

  const toggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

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

  if (!isAuthenticated || !user) {
    return null;
  }

  const quickPrompts = user.role === 'ADMIN' ? ADMIN_QUICK_PROMPTS : USER_QUICK_PROMPTS;

  async function sendText(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || sending || !user) return;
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

    setInputValue('');
    setEntries((prev) => [
      ...prev,
      { id: createLocalEntryId(), sender: 'user', text: trimmed },
    ]);
    setSending(true);

    try {
      const response = await api.sendMessage(trimmed);
      let navigatedLabel: string | undefined;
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

      setEntries((prev) => {
        const next: ChatEntry[] = [
          ...prev,
          {
            id: createLocalEntryId(),
            sender: 'assistant',
            text: response.message,
            navigatedLabel,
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

      setEntries((prev) => [
        ...prev,
        {
          id: createLocalEntryId(),
          sender: 'system',
          variant: 'warning',
          text: noticeText,
          correlationId,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendText(inputValue);
  }

  function handleClose() {
    setOpen(false);
    toggleButtonRef.current?.focus();
  }

  return (
    <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40">
      {open ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="assistant-widget-title"
          className="w-[min(calc(100vw-2rem),380px)] rounded-3xl bg-agro-surface border border-agro-border shadow-[0_20px_50px_-15px_rgba(22,41,29,0.35)] overflow-hidden flex flex-col max-h-[min(75vh,540px)]"
        >
          {/* Cabecera */}
          <div className="bg-[#16291D] text-white px-4 py-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="h-9 w-9 rounded-2xl bg-white/15 flex items-center justify-center text-[#9CE3AE] shrink-0">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="assistant-widget-title" className="text-sm font-bold truncate">
                  Asistente de navegación
                </h2>
                <p className="text-[11px] text-white/75 truncate">
                  Solo guía y navegación · Sin cambios automáticos
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Cerrar asistente"
              className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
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
              return (
                <div key={entry.id} className="flex justify-start">
                  <div className="max-w-[88%] rounded-2xl rounded-bl-md bg-agro-surface border border-agro-border px-3.5 py-2.5 text-sm text-agro-ink space-y-2 shadow-xs">
                    <p className="leading-snug">{entry.text}</p>
                    {entry.navigatedLabel ? (
                      <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-semibold">
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Abriendo: {entry.navigatedLabel}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {sending ? (
              <div className="flex items-center gap-2 text-xs text-agro-muted px-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-agro-primary" aria-hidden="true" />
                <span>Consultando al asistente...</span>
              </div>
            ) : null}
          </div>

          {/* Sugerencias rápidas según rol */}
          <div className="px-3 py-2 border-t border-agro-border/70 bg-agro-surface flex flex-wrap gap-1.5">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void sendText(prompt)}
                className="px-2.5 py-1 rounded-full border border-agro-border bg-agro-bg hover:bg-agro-primary-soft hover:border-agro-primary/40 text-xs font-medium text-agro-ink transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Formulario */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-agro-border bg-agro-surface flex items-center gap-2"
          >
            <label htmlFor="assistant-message-input" className="sr-only">
              Escribe tu consulta para el asistente
            </label>
            <input
              ref={inputRef}
              id="assistant-message-input"
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder="Ej. Llévame a mi historial..."
              disabled={sending}
              className="flex-1 min-h-touch px-3.5 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
            />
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
          className="inline-flex items-center gap-2 min-h-[52px] px-4 py-3 rounded-full bg-[#16291D] hover:bg-agro-primary-dark text-white text-sm font-semibold shadow-lg transition-colors"
        >
          <MessageCircle className="h-5 w-5 text-[#9CE3AE]" aria-hidden="true" />
          <span className="hidden sm:inline">Asistente</span>
        </button>
      )}
    </div>
  );
}
