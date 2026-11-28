import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Mail,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useNotificationCount } from '../../app/providers/NotificationCountProvider';
import { createNotificationsApi } from '../../shared/api/endpoints/notifications';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { NotificationItem } from '../../shared/api/types';
import { formatDateTimeEs, formatShortDiagnosisRef } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

type NotificationTab = 'ALL' | 'UNREAD' | 'READ';

function getNotificationPresentation(item: NotificationItem) {
  const ref = formatShortDiagnosisRef(item.diagnosis_id);
  if (item.final_status === 'COMPLETADO') {
    return {
      title: `Diagnóstico finalizado · ${ref}`,
      description: 'Tu resultado orientativo y la orientación del catálogo ya están disponibles.',
      iconBg: 'bg-agro-primary-soft text-agro-primary-dark',
      Icon: CheckCircle2,
    };
  }
  if (item.final_status === 'NO_CONCLUYENTE') {
    return {
      title: `Resultado no concluyente · ${ref}`,
      description: 'Revisa los consejos para mejorar la fotografía y volver a intentarlo.',
      iconBg: 'bg-agro-warn-bg text-agro-warn',
      Icon: AlertTriangle,
    };
  }
  return {
    title: `Análisis no completado · ${ref}`,
    description: 'Ocurrió un inconveniente al procesar tu fotografía. Revisa el detalle.',
    iconBg: 'bg-agro-error-bg text-agro-error',
    Icon: XCircle,
  };
}

export function NotificationsPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createNotificationsApi(client), [client]);
  const { unreadCount, setUnreadCount, decrementUnreadCount, refreshUnreadCount } =
    useNotificationCount();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NotificationTab>('ALL');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);
  const [actionError, setActionError] = useState<ResolvedUserError | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const activeCursor = cursorStack[pageIndex] ?? null;

  const loadPage = useCallback(
    async (cursorValue: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const page = await api.listNotifications({ limit: 20, cursor: cursorValue });
        setItems(page.items);
        setNextCursor(page.next_cursor);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError(
            resolveUserError(
              {
                status: err.status,
                code: err.code,
                correlationId: err.correlationId,
                retryAfterSeconds: err.retryAfterSeconds,
                isNetworkError: err.isNetworkError,
              },
              'generic',
            ),
          );
        } else {
          setError(resolveUserError({ isNetworkError: true }, 'generic'));
        }
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    void loadPage(activeCursor);
  }, [loadPage, activeCursor]);

  async function handleMarkSingleRead(item: NotificationItem) {
    if (item.read_at || markingId) return;
    setMarkingId(item.id);
    setActionError(null);
    try {
      const updated = await api.markRead(item.id);
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, read_at: updated?.read_at ?? new Date().toISOString() }
            : row,
        ),
      );
      decrementUnreadCount();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'generic',
          ),
        );
      } else {
        setActionError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setMarkingId(null);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll) return;
    setMarkingAll(true);
    setActionError(null);
    try {
      const result = await api.markAllRead();
      const stamp = result?.read_at ?? new Date().toISOString();
      setItems((prev) => prev.map((row) => (row.read_at ? row : { ...row, read_at: stamp })));
      setUnreadCount(0);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'generic',
          ),
        );
      } else {
        setActionError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setMarkingAll(false);
    }
  }

  function handleNextPage() {
    if (!nextCursor || loading) return;
    const nextIdx = pageIndex + 1;
    setCursorStack((prev) => {
      const next = prev.slice(0, nextIdx);
      next.push(nextCursor);
      return next;
    });
    setPageIndex(nextIdx);
  }

  function handlePrevPage() {
    if (pageIndex === 0 || loading) return;
    setPageIndex((prev) => Math.max(0, prev - 1));
  }

  const unreadInPage = useMemo(() => items.filter((item) => item.read_at === null).length, [items]);
  const readInPage = items.length - unreadInPage;
  const effectiveUnreadCount = unreadCount !== null ? unreadCount : unreadInPage;

  const visibleItems = useMemo(() => {
    if (activeTab === 'UNREAD') return items.filter((item) => item.read_at === null);
    if (activeTab === 'READ') return items.filter((item) => item.read_at !== null);
    return items;
  }, [items, activeTab]);

  return (
    <section aria-labelledby="notifications-heading" className="space-y-5">
      {/* Cabecera banner verde bosque coherente con el sistema */}
      <div className="relative rounded-2xl bg-gradient-to-br from-[#16291D] via-[#1B3524] to-[#122217] border border-[#2D553B] text-white p-6 sm:p-7 overflow-hidden shadow-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-48 w-48 rounded-full bg-[#4CAF50]/15 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-24 -bottom-16 h-36 w-36 rounded-full border-[14px] border-white/[0.06]"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="space-y-1.5">
            <nav aria-label="Ruta de navegación" className="text-xs font-medium text-[#AEE8BC]">
              <Link to="/inicio" className="hover:text-white transition-colors">
                Inicio
              </Link>
              <span className="mx-1.5 opacity-60" aria-hidden="true">
                /
              </span>
              <span className="text-white/85">Notificaciones</span>
            </nav>
            <div className="flex flex-wrap items-center gap-3">
              <h1
                id="notifications-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight"
              >
                Notificaciones
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                  effectiveUnreadCount > 0
                    ? 'bg-[#2E7D32] text-white border-[#9CE3AE]/40'
                    : 'bg-white/10 text-[#C8F0D2] border-white/15'
                }`}
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{effectiveUnreadCount} sin leer</span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              disabled={markingAll || effectiveUnreadCount === 0 || loading}
              className={`inline-flex items-center justify-center gap-2 min-h-touch px-4 py-2 rounded-xl font-semibold text-sm transition-colors disabled:cursor-not-allowed ${
                effectiveUnreadCount > 0 && !loading
                  ? 'bg-white text-[#16291D] hover:bg-[#EAF4EA] shadow-sm'
                  : 'bg-white/10 text-white/65 border border-white/15'
              }`}
            >
              {markingAll ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Marcando...</span>
                </>
              ) : (
                <>
                  <CheckCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Marcar todas como leídas</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                void loadPage(activeCursor);
                void refreshUnreadCount();
              }}
              disabled={loading}
              aria-label="Actualizar notificaciones"
              className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {actionError ? (
        <AlertBanner
          variant="error"
          title={actionError.title}
          message={actionError.message}
          correlationId={actionError.correlationId}
        />
      ) : null}

      {/* Bandeja principal con pestañas estilo referencia */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div
          role="tablist"
          aria-label="Filtrar notificaciones"
          className="px-4 sm:px-6 border-b border-agro-border flex items-center gap-6 overflow-x-auto"
        >
          {(
            [
              { id: 'ALL', label: 'Todas', count: items.length },
              { id: 'UNREAD', label: 'No leídas', count: unreadInPage },
              { id: 'READ', label: 'Leídas', count: readInPage },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-3.5 min-h-touch text-sm font-semibold whitespace-nowrap transition-colors ${
                  active ? 'text-agro-primary-dark' : 'text-agro-muted hover:text-agro-ink'
                }`}
              >
                <span>
                  {tab.label} ({tab.count})
                </span>
                {active ? (
                  <span className="absolute bottom-0 inset-x-0 h-[3px] rounded-t-full bg-agro-primary" />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="p-4 sm:p-0">
          {loading ? (
            <div className="p-4 sm:p-6">
              <LoadingState label="Cargando notificaciones..." />
            </div>
          ) : error ? (
            <div className="p-4 sm:p-6">
              <ErrorState error={error} onRetry={() => void loadPage(activeCursor)} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title="No tienes notificaciones todavía"
                description="Cuando finalice el análisis de una fotografía de papa recibirás un aviso aquí."
                action={
                  <Link to="/diagnosticos/nuevo" className="agro-btn-primary rounded-full">
                    Nuevo diagnóstico
                  </Link>
                }
              />
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title={
                  activeTab === 'UNREAD'
                    ? 'Estás al día'
                    : 'No hay notificaciones leídas en esta página'
                }
                description={
                  activeTab === 'UNREAD'
                    ? 'No tienes notificaciones pendientes por revisar en esta página.'
                    : 'Las notificaciones que marques como leídas aparecerán en esta pestaña.'
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-agro-border/70">
              {visibleItems.map((item) => {
                const presentation = getNotificationPresentation(item);
                const { Icon } = presentation;
                const isUnread = item.read_at === null;
                const isBusy = markingId === item.id;

                return (
                  <li
                    key={item.id}
                    className={`p-4 sm:px-6 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-colors ${
                      isUnread
                        ? 'border-l-4 border-l-agro-primary bg-agro-primary-soft/20'
                        : 'hover:bg-agro-bg/50'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span
                        className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${presentation.iconBg}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-agro-ink text-sm sm:text-base">
                            {presentation.title}
                          </p>
                          {isUnread ? (
                            <span
                              aria-label="No leída"
                              className="inline-flex items-center px-2 py-0.5 rounded-full bg-agro-primary text-white text-[10px] font-bold uppercase tracking-wide"
                            >
                              Nueva
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs sm:text-sm text-agro-muted leading-relaxed">
                          {presentation.description}
                        </p>
                        <p className="inline-flex items-center gap-1.5 text-xs text-agro-muted/90 pt-0.5">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{formatDateTimeEs(item.created_at)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link
                        to={`/diagnosticos/${encodeURIComponent(item.diagnosis_id)}`}
                        className={
                          isUnread
                            ? 'agro-btn-primary text-xs sm:text-sm px-4 py-2 rounded-xl'
                            : 'inline-flex items-center justify-center gap-1.5 min-h-touch px-4 py-2 rounded-xl border border-agro-primary/35 bg-agro-primary-soft/40 hover:bg-agro-primary-soft text-agro-primary-dark font-semibold text-xs sm:text-sm transition-colors'
                        }
                      >
                        <span>Ver diagnóstico</span>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </Link>

                      {isUnread ? (
                        <button
                          type="button"
                          onClick={() => void handleMarkSingleRead(item)}
                          disabled={isBusy}
                          className="agro-btn-secondary text-xs sm:text-sm px-3.5 py-2 rounded-xl"
                        >
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span>Marcar como leída</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-agro-bg border border-agro-border/80 text-xs font-medium text-agro-muted">
                          <Check className="h-3.5 w-3.5 text-agro-primary" aria-hidden="true" />
                          <span>Leída</span>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Paginación keyset */}
        {!loading && !error && items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <span className="text-xs sm:text-sm text-agro-muted">Página {pageIndex + 1}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevPage}
                disabled={pageIndex === 0 || loading}
                className="agro-btn-secondary text-sm px-3 rounded-xl"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={handleNextPage}
                disabled={!nextCursor || loading}
                className="agro-btn-secondary text-sm px-3 rounded-xl"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Tarjeta compacta de preferencias de avisos */}
      <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="h-10 w-10 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <h2 className="text-sm sm:text-base font-bold text-agro-ink">
              Avisos automáticos y correo electrónico
            </h2>
            <p className="text-xs sm:text-sm text-agro-muted">
              Recibes un aviso interno cada vez que un diagnóstico finaliza (Completado, No
              concluyente o Fallido). Puedes activar o pausar los avisos por correo desde tu cuenta.
            </p>
          </div>
        </div>
        <Link
          to="/cuenta?tab=notifications"
          className="inline-flex items-center justify-center gap-1.5 min-h-touch px-4 py-2 rounded-full border border-agro-border bg-agro-bg hover:bg-agro-primary-soft/50 text-agro-primary-dark font-semibold text-xs sm:text-sm transition-colors shrink-0"
        >
          <span>Preferencias de correo</span>
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </article>
    </section>
  );
}
