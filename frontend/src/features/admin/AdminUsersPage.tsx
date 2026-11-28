import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type {
  AdminUserItem,
  AdminUsersStats,
  UserRole,
  UserStatus,
} from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function isAnonymizedEmail(item: AdminUserItem): boolean {
  return item.status === 'DELETED' || item.email.toLowerCase().endsWith('@deleted.invalid');
}

function getAvatarStyle(item: AdminUserItem): string {
  if (item.status === 'DELETED') {
    return 'bg-agro-bg border border-agro-border text-agro-muted';
  }
  if (item.status === 'BLOCKED') {
    return 'bg-agro-error-bg text-agro-error';
  }
  if (item.role === 'ADMIN') {
    return 'bg-[#16291D] text-white';
  }
  return 'bg-agro-primary-soft text-agro-primary-dark';
}

export function AdminUsersPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const { user: currentAdmin } = useAuth();
  const api = useMemo(() => createAdminApi(client), [client]);

  const [stats, setStats] = useState<AdminUsersStats | null>(null);
  const [items, setItems] = useState<AdminUserItem[]>([]);
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);
  const [actionError, setActionError] = useState<ResolvedUserError | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | UserStatus>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  const [blockTarget, setBlockTarget] = useState<AdminUserItem | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const activeCursor = cursorStack[pageIndex] ?? null;

  const loadData = useCallback(
    async (cursorValue: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const [page, statsData] = await Promise.all([
          api.listUsers({ limit: 20, cursor: cursorValue }),
          api.getUserStats().catch(() => null),
        ]);
        setItems(page.items);
        setNextCursor(page.next_cursor);
        if (statsData) setStats(statsData);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError(
            resolveUserError(
              {
                status: err.status,
                code: err.code,
                correlationId: err.correlationId,
                isNetworkError: err.isNetworkError,
              },
              'admin_users',
            ),
          );
        } else {
          setError(resolveUserError({ isNetworkError: true }, 'admin_users'));
        }
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    void loadData(activeCursor);
  }, [loadData, activeCursor]);

  async function refreshStats() {
    try {
      const fresh = await api.getUserStats();
      setStats(fresh);
    } catch {
      // No interrumpir si stats falla tras una mutación exitosa
    }
  }

  async function handleConfirmBlock() {
    if (!blockTarget || mutatingId) return;
    setMutatingId(blockTarget.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await api.blockUser(blockTarget.id, blockReason);
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setActionSuccess(
        `La cuenta de ${updated.display_name} fue bloqueada y sus sesiones activas fueron revocadas.`,
      );
      setBlockTarget(null);
      setBlockReason('');
      await refreshStats();
    } catch (err) {
      setBlockTarget(null);
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'admin_users',
          ),
        );
      } else {
        setActionError(resolveUserError({ isNetworkError: true }, 'admin_users'));
      }
    } finally {
      setMutatingId(null);
    }
  }

  async function handleActivate(target: AdminUserItem) {
    if (mutatingId) return;
    setMutatingId(target.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await api.activateUser(target.id);
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setActionSuccess(`La cuenta de ${updated.display_name} fue reactivada.`);
      await refreshStats();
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
            'admin_users',
          ),
        );
      } else {
        setActionError(resolveUserError({ isNetworkError: true }, 'admin_users'));
      }
    } finally {
      setMutatingId(null);
    }
  }

  function handleNextPage() {
    if (!nextCursor || loading) return;
    const nextIdx = pageIndex + 1;
    setCursorStack((prev) => {
      const updated = prev.slice(0, nextIdx);
      updated.push(nextCursor);
      return updated;
    });
    setPageIndex(nextIdx);
  }

  function handlePrevPage() {
    if (pageIndex === 0 || loading) return;
    setPageIndex((prev) => Math.max(0, prev - 1));
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (roleFilter !== 'ALL' && item.role !== roleFilter) return false;
      if (
        q &&
        !item.display_name.toLowerCase().includes(q) &&
        !item.email.toLowerCase().includes(q) &&
        !(item.phone_number ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, searchQuery, statusFilter, roleFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== 'ALL' || roleFilter !== 'ALL';

  const deletedCount = stats ? Math.max(0, stats.total - stats.active - stats.blocked) : 0;

  function handleResetFilters() {
    setSearchQuery('');
    setStatusFilter('ALL');
    setRoleFilter('ALL');
  }

  return (
    <section aria-labelledby="admin-users-heading" className="space-y-5">
      {/* Encabezado operativo + píldora total */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 id="admin-users-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
              Gestión de usuarios
            </h1>
            {stats ? (
              <span className="px-3 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark text-xs font-bold tabular-nums">
                {stats.total} {stats.total === 1 ? 'usuario' : 'usuarios'}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-agro-muted">
            Directorio de cuentas registradas, estado de acceso y revocación inmediata de sesiones.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData(activeCursor)}
          disabled={loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Tarjetas de estadísticas reales (/api/v1/admin/users/stats) */}
      {stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Activos
              </p>
              <span className="h-8 w-8 rounded-xl bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-primary tabular-nums">
                {stats.active}
              </p>
              <p className="text-xs text-agro-muted mt-0.5">
                {deletedCount > 0
                  ? `${deletedCount} ${deletedCount === 1 ? 'cuenta eliminada' : 'cuentas eliminadas'}`
                  : 'Con acceso habilitado'}
              </p>
            </div>
          </article>

          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Bloqueados
              </p>
              <span className="h-8 w-8 rounded-xl bg-agro-error-bg text-agro-error flex items-center justify-center shrink-0">
                <Ban className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-error tabular-nums">
                {stats.blocked}
              </p>
              <p className="text-xs text-agro-muted mt-0.5">
                {stats.blocked === 0 ? 'Sin cuentas bloqueadas' : 'Con sesiones revocadas'}
              </p>
            </div>
          </article>

          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Agricultores
              </p>
              <span className="h-8 w-8 rounded-xl bg-agro-bg text-agro-ink flex items-center justify-center shrink-0">
                <Users className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-ink tabular-nums">{stats.users}</p>
              <p className="text-xs text-agro-muted mt-0.5">Cuentas de diagnóstico</p>
            </div>
          </article>

          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Administradores
              </p>
              <span className="h-8 w-8 rounded-xl bg-[#16291D]/10 text-[#16291D] flex items-center justify-center shrink-0">
                <Shield className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-primary-dark tabular-nums">
                {stats.admins}
              </p>
              <p className="text-xs text-agro-muted mt-0.5">Acceso al panel de gestión</p>
            </div>
          </article>
        </div>
      ) : null}

      {actionSuccess ? <AlertBanner variant="success" message={actionSuccess} /> : null}
      {actionError ? (
        <AlertBanner
          variant="error"
          title={actionError.title}
          message={actionError.message}
          correlationId={actionError.correlationId}
        />
      ) : null}

      {/* Tabla principal estilo Members */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-agro-border flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="h-4 w-4 text-agro-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="admin-users-search" className="sr-only">
              Buscar usuario por nombre, correo o teléfono
            </label>
            <input
              id="admin-users-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, correo o teléfono..."
              className="w-full min-h-touch pl-9 pr-9 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="h-7 w-7 rounded-lg text-agro-muted hover:text-agro-ink hover:bg-agro-bg flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 transition-colors"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="admin-users-status-filter" className="sr-only">
              Filtrar por estado
            </label>
            <select
              id="admin-users-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | UserStatus)}
              className="min-h-touch px-3 py-2 rounded-xl border border-agro-border bg-agro-surface text-sm text-agro-ink"
            >
              <option value="ALL">Todos los estados</option>
              <option value="ACTIVE">Activos</option>
              <option value="BLOCKED">Bloqueados</option>
              <option value="DELETED">Eliminados</option>
            </select>

            <label htmlFor="admin-users-role-filter" className="sr-only">
              Filtrar por rol
            </label>
            <select
              id="admin-users-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
              className="min-h-touch px-3 py-2 rounded-xl border border-agro-border bg-agro-surface text-sm text-agro-ink"
            >
              <option value="ALL">Todos los roles</option>
              <option value="USER">Agricultor</option>
              <option value="ADMIN">Administrador</option>
            </select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-touch px-3 py-2 rounded-xl text-xs font-semibold text-agro-primary-dark hover:bg-agro-primary-soft/60 transition-colors"
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>
        </div>

        <div className="p-4 sm:p-0">
          {loading ? (
            <div className="p-4 sm:p-6">
              <LoadingState label="Cargando directorio de usuarios..." />
            </div>
          ) : error ? (
            <div className="p-4 sm:p-6">
              <ErrorState error={error} onRetry={() => void loadData(activeCursor)} />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title="No se encontraron usuarios"
                description="Ajusta la búsqueda o los filtros para ver otros registros."
                action={
                  hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="agro-btn-secondary rounded-xl text-sm"
                    >
                      Limpiar filtros
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              {/* Tabla escritorio */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6">Usuario</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Estado</th>
                      <th className="py-3.5 px-4">Correo electrónico</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Teléfono</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Rol</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Registro</th>
                      <th className="py-3.5 px-6 text-right whitespace-nowrap">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70 text-sm">
                    {filteredItems.map((item) => {
                      const isSelf = currentAdmin?.id === item.id;
                      const isBusy = mutatingId === item.id;
                      const isDeleted = item.status === 'DELETED';
                      const anonymized = isAnonymizedEmail(item);
                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isDeleted
                              ? 'bg-agro-bg/35 hover:bg-agro-bg/55 text-agro-muted'
                              : 'hover:bg-agro-bg/50'
                          }`}
                        >
                          <td className="py-3.5 px-6">
                            <div className="flex items-center gap-3">
                              <span
                                className={`h-9 w-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${getAvatarStyle(item)}`}
                              >
                                {getInitials(item.display_name)}
                              </span>
                              <div className="min-w-0">
                                <p
                                  className={`font-semibold flex items-center gap-1.5 ${
                                    isDeleted ? 'text-agro-muted' : 'text-agro-ink'
                                  }`}
                                >
                                  <span className="truncate">{item.display_name}</span>
                                  {isSelf ? (
                                    <span className="px-2 py-0.5 rounded-full bg-agro-primary-soft text-agro-primary-dark text-[11px] font-semibold shrink-0">
                                      Tú
                                    </span>
                                  ) : null}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {item.status === 'ACTIVE' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-agro-primary-soft text-agro-primary-dark">
                                <span
                                  className="h-2 w-2 rounded-full bg-agro-primary"
                                  aria-hidden="true"
                                />
                                Activo
                              </span>
                            ) : isDeleted ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-agro-bg border border-agro-border text-agro-muted">
                                <span
                                  className="h-2 w-2 rounded-full bg-agro-muted"
                                  aria-hidden="true"
                                />
                                Eliminado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-agro-error-bg text-agro-error">
                                <span
                                  className="h-2 w-2 rounded-full bg-agro-error"
                                  aria-hidden="true"
                                />
                                Bloqueado
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-agro-muted">
                            {anonymized ? (
                              <span
                                className="italic text-agro-muted/85 text-xs"
                                title={item.email}
                              >
                                Correo anonimizado
                              </span>
                            ) : (
                              <span
                                className="block max-w-[260px] truncate"
                                title={item.email}
                              >
                                {item.email}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-agro-muted whitespace-nowrap">
                            {item.phone_number ?? '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {item.role === 'ADMIN' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#16291D]/10 text-[#16291D] border border-[#16291D]/15">
                                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                                Administrador
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-agro-ink">
                                <Users className="h-3.5 w-3.5 text-agro-muted" aria-hidden="true" />
                                Agricultor
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-agro-muted whitespace-nowrap tabular-nums">
                            {formatDateTimeEs(item.created_at)}
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            {isSelf ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-agro-muted px-3 py-2">
                                <CheckCircle2
                                  className="h-4 w-4 text-agro-primary shrink-0"
                                  aria-hidden="true"
                                />
                                Cuenta propia
                              </span>
                            ) : isDeleted ? (
                              <span className="inline-flex items-center text-xs font-medium text-agro-muted px-3 py-2">
                                Cuenta eliminada
                              </span>
                            ) : item.status === 'ACTIVE' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setBlockTarget(item);
                                  setBlockReason('');
                                }}
                                disabled={isBusy}
                                className="agro-btn-secondary text-xs px-3.5 py-2 rounded-xl text-agro-error border-agro-error/30 hover:bg-agro-error-bg/40"
                              >
                                <Ban className="h-4 w-4" aria-hidden="true" />
                                <span>Bloquear</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleActivate(item)}
                                disabled={isBusy}
                                className="agro-btn-primary text-xs px-3.5 py-2 rounded-xl"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                                )}
                                <span>Activar</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Tarjetas móvil (390 px) */}
              <ul className="md:hidden space-y-3">
                {filteredItems.map((item) => {
                  const isSelf = currentAdmin?.id === item.id;
                  const isBusy = mutatingId === item.id;
                  const isDeleted = item.status === 'DELETED';
                  const anonymized = isAnonymizedEmail(item);
                  return (
                    <li
                      key={item.id}
                      className={`rounded-xl border border-agro-border p-4 space-y-3 ${
                        isDeleted ? 'bg-agro-bg/35' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`h-9 w-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${getAvatarStyle(item)}`}
                          >
                            {getInitials(item.display_name)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-agro-ink truncate">
                              {item.display_name} {isSelf ? '(Tú)' : ''}
                            </p>
                            <p className="text-xs text-agro-muted truncate" title={item.email}>
                              {anonymized ? 'Correo anonimizado' : item.email}
                            </p>
                            <p className="text-xs font-mono text-agro-muted truncate">
                              Tel: {item.phone_number ?? '—'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                            item.status === 'ACTIVE'
                              ? 'bg-agro-primary-soft text-agro-primary-dark'
                              : isDeleted
                                ? 'bg-agro-bg border border-agro-border text-agro-muted'
                                : 'bg-agro-error-bg text-agro-error'
                          }`}
                        >
                          {item.status === 'ACTIVE'
                            ? 'Activo'
                            : isDeleted
                              ? 'Eliminado'
                              : 'Bloqueado'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-agro-muted">
                        <span>{item.role === 'ADMIN' ? 'Administrador' : 'Agricultor'}</span>
                        {isSelf ? (
                          <span>Cuenta propia</span>
                        ) : isDeleted ? (
                          <span>Cuenta eliminada</span>
                        ) : item.status === 'ACTIVE' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setBlockTarget(item);
                              setBlockReason('');
                            }}
                            disabled={isBusy}
                            className="agro-btn-secondary text-xs px-3 py-1.5 rounded-xl text-agro-error border-agro-error/30"
                          >
                            Bloquear
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleActivate(item)}
                            disabled={isBusy}
                            className="agro-btn-primary text-xs px-3 py-1.5 rounded-xl"
                          >
                            Activar
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {/* Paginación */}
        {!loading && !error && items.length > 0 ? (
          <div className="px-4 sm:px-6 py-3.5 border-t border-agro-border flex flex-wrap items-center justify-between gap-3 bg-agro-bg/30 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-agro-muted">
              <span className="font-medium text-agro-ink">Página {pageIndex + 1}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {hasActiveFilters
                  ? `Mostrando ${filteredItems.length} de ${items.length} en esta página`
                  : `${items.length} ${items.length === 1 ? 'registro' : 'registros'} en esta página`}
              </span>
            </div>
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

      {/* Modal de bloqueo con motivo opcional */}
      <AccessibleModal
        open={Boolean(blockTarget)}
        title="Bloquear cuenta de usuario"
        onClose={() => setBlockTarget(null)}
      >
        {blockTarget ? (
          <div className="space-y-4 text-sm text-agro-ink">
            <p>
              Al bloquear a <strong>{blockTarget.display_name}</strong> ({blockTarget.email}), sus
              sesiones activas se revocarán de inmediato y no podrá iniciar sesión hasta ser
              reactivada.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="block-reason" className="block text-xs font-semibold text-agro-ink">
                Motivo del bloqueo (opcional; si se indica, entre 5 y 300 caracteres para auditoría)
              </label>
              <textarea
                id="block-reason"
                rows={3}
                maxLength={300}
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Ej. Solicitud de soporte o actividad anómala..."
                className="w-full px-3.5 py-2 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink"
              />
              {blockReason.trim().length > 0 && blockReason.trim().length < 5 ? (
                <p role="alert" className="text-xs text-agro-error">
                  Si indicas un motivo, escribe al menos 5 caracteres (o déjalo vacío).
                </p>
              ) : null}
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleConfirmBlock()}
                disabled={
                  mutatingId === blockTarget.id ||
                  (blockReason.trim().length > 0 && blockReason.trim().length < 5)
                }
                className="agro-btn-danger rounded-full flex-1"
              >
                {mutatingId === blockTarget.id ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Bloqueando...</span>
                  </>
                ) : (
                  <span>Confirmar bloqueo</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setBlockTarget(null)}
                disabled={mutatingId === blockTarget.id}
                className="agro-btn-secondary rounded-full"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : null}
      </AccessibleModal>
    </section>
  );
}

export default AdminUsersPage;
