import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  Camera,
  HelpCircle,
  History,
  Home,
  LogOut,
  Shield,
  Sprout,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import {
  NotificationCountProvider,
  useNotificationCount,
} from '../providers/NotificationCountProvider';
import { AssistantWidget } from '../../features/assistant/AssistantWidget';
import { httpClient, type AgroHttpClient } from '../../shared/api/httpClient';

const PRIMARY_NAV_ITEMS = [
  { to: '/inicio', label: 'Inicio', shortLabel: 'Inicio', Icon: Home },
  { to: '/diagnosticos/nuevo', label: 'Nuevo diagnóstico', shortLabel: 'Nuevo', Icon: Camera },
  { to: '/historial', label: 'Historial', shortLabel: 'Historial', Icon: History },
  { to: '/notificaciones', label: 'Notificaciones', shortLabel: 'Avisos', Icon: Bell },
];

const ACCOUNT_NAV_ITEMS = [
  { to: '/cuenta', label: 'Mi cuenta', shortLabel: 'Cuenta', Icon: UserIcon },
  { to: '/ayuda', label: 'Ayuda', shortLabel: 'Ayuda', Icon: HelpCircle },
];

const USER_NAV_ITEMS = [...PRIMARY_NAV_ITEMS, ...ACCOUNT_NAV_ITEMS];

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function UserLayoutShell({ client }: { client: AgroHttpClient }) {
  const { user, logout } = useAuth();
  const { unreadCount } = useNotificationCount();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const hasUnread = unreadCount !== null && unreadCount > 0;

  return (
    <div className="min-h-screen bg-agro-bg text-agro-ink flex flex-col md:flex-row">
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 agro-btn-primary"
      >
        Ir al contenido principal
      </a>

      {/* Barra lateral escritorio (>= 768 px) */}
      <aside
        aria-label="Navegación principal"
        className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-agro-surface border-r border-agro-border h-screen sticky top-0 overflow-y-auto"
      >
        <div className="px-4 py-4 border-b border-agro-border/80">
          <Link to="/inicio" className="inline-flex items-center gap-2.5 group">
            <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[#1B5E20] to-[#2E7D32] text-white flex items-center justify-center shadow-sm shrink-0">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block font-bold text-agro-primary-dark text-base tracking-tight group-hover:text-agro-primary transition-colors">
                AgroDiagnóstico
              </span>
              <span className="block text-[11px] font-medium text-agro-muted">Apoyo agrícola</span>
            </span>
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-5">
          <div className="space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-agro-muted/80">
              Principal
            </p>
            {PRIMARY_NAV_ITEMS.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-touch rounded-xl text-sm transition-colors ${
                    isActive
                      ? 'bg-agro-primary-soft text-agro-primary-dark font-semibold'
                      : 'text-agro-ink font-medium hover:bg-agro-bg'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-agro-primary"
                      />
                    ) : null}
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${
                          isActive ? 'text-agro-primary' : 'text-agro-muted'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    {to === '/notificaciones' && hasUnread ? (
                      <span
                        aria-label={`${unreadCount} notificaciones sin leer`}
                        className="px-2 py-0.5 rounded-full bg-agro-primary text-white text-xs font-bold leading-none tabular-nums"
                      >
                        {formatBadgeCount(unreadCount)}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            ))}
          </div>

          <div className="space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-agro-muted/80">
              Cuenta
            </p>
            {ACCOUNT_NAV_ITEMS.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-touch rounded-xl text-sm transition-colors ${
                    isActive
                      ? 'bg-agro-primary-soft text-agro-primary-dark font-semibold'
                      : 'text-agro-ink font-medium hover:bg-agro-bg'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-agro-primary"
                      />
                    ) : null}
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${
                          isActive ? 'text-agro-primary' : 'text-agro-muted'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </div>

          {user?.role === 'ADMIN' ? (
            <div className="pt-3 border-t border-agro-border/80 space-y-1">
              <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-agro-muted/80">
                Administración
              </p>
              <NavLink
                to="/admin"
                className="flex items-center gap-3 px-3.5 py-2.5 min-h-touch rounded-xl text-sm font-semibold text-agro-primary-dark bg-agro-primary-soft/45 hover:bg-agro-primary-soft transition-colors"
              >
                <Shield className="h-[18px] w-[18px] shrink-0 text-agro-primary" aria-hidden="true" />
                <span>Panel de administración</span>
              </NavLink>
            </div>
          ) : null}
        </nav>

        {/* Tarjeta compacta de enfoque activo antes del perfil */}
        <div className="px-3 pb-3">
          <div className="rounded-2xl bg-gradient-to-br from-[#16291D] to-[#1D3927] text-white p-3.5 space-y-2.5 border border-[#2D553B] shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9CE3AE]">
                <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                Cultivo activo: Papa
              </span>
              <Link
                to="/"
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-white/70 hover:text-white transition-colors shrink-0"
              >
                <span>Portada</span>
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
            <p className="text-[11px] leading-relaxed text-white/75">
              Toma una foto enfocada de una hoja para recibir orientación revisada.
            </p>
            <Link
              to="/diagnosticos/nuevo"
              className="inline-flex items-center justify-between w-full px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
            >
              <span>Evaluar hoja</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="p-3 border-t border-agro-border/80 space-y-2">
          <Link
            to="/cuenta"
            className="flex items-center gap-3 min-w-0 p-2 rounded-xl hover:bg-agro-bg transition-colors"
          >
            <span
              aria-hidden="true"
              className="h-9 w-9 rounded-full bg-agro-primary-soft border border-agro-primary/25 text-agro-primary-dark font-bold text-sm flex items-center justify-center shrink-0"
            >
              {(user?.display_name?.trim().charAt(0) || user?.email?.charAt(0) || 'U').toUpperCase()}
            </span>
            <div className="text-sm min-w-0">
              <p className="font-semibold text-agro-ink truncate leading-tight">
                {user?.display_name}
              </p>
              <p className="text-xs text-agro-muted truncate mt-0.5">{user?.email}</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-touch px-3 py-2 rounded-xl border border-agro-border/80 bg-agro-surface text-agro-muted hover:text-agro-error hover:border-agro-error/35 hover:bg-agro-error-bg/40 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Cabecera móvil (< 768 px) */}
      <header className="md:hidden sticky top-0 z-30 bg-agro-surface border-b border-agro-border px-4 py-2.5 flex items-center justify-between gap-2">
        <Link
          to="/inicio"
          className="inline-flex items-center gap-2 font-bold text-agro-primary-dark min-h-touch"
        >
          <span className="h-8 w-8 rounded-full bg-gradient-to-br from-[#1B5E20] to-[#2E7D32] text-white flex items-center justify-center shadow-sm">
            <Sprout className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>AgroDiagnóstico</span>
        </Link>

        <div className="flex items-center gap-1">
          <Link
            to="/notificaciones"
            aria-label={
              hasUnread
                ? `Notificaciones (${unreadCount} sin leer)`
                : 'Notificaciones'
            }
            className="relative inline-flex items-center justify-center min-h-touch min-w-touch rounded-agro text-agro-ink hover:bg-agro-bg"
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
            {hasUnread ? (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-agro-primary text-white text-[10px] font-bold flex items-center justify-center leading-none">
                {formatBadgeCount(unreadCount)}
              </span>
            ) : null}
          </Link>
          {user?.role === 'ADMIN' ? (
            <Link
              to="/admin"
              aria-label="Ir al panel de administración"
              className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-agro text-agro-primary-dark hover:bg-agro-bg"
            >
              <Shield className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : null}
          <Link
            to="/ayuda"
            aria-label="Ayuda"
            className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-agro text-agro-muted hover:bg-agro-bg"
          >
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Cerrar sesión"
            className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-agro text-agro-muted hover:bg-agro-bg"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <main
        id="contenido-principal"
        className="flex-1 w-full max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-24 md:pb-10"
      >
        <Outlet />
      </main>

      {/* Barra inferior fija móvil (390 px) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-agro-surface border-t border-agro-border grid grid-cols-5"
      >
        {USER_NAV_ITEMS.slice(0, 5).map(({ to, shortLabel, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-xs font-medium ${
                isActive ? 'text-agro-primary font-semibold' : 'text-agro-muted'
              }`
            }
          >
            <span className="relative">
              <Icon className="h-5 w-5" aria-hidden="true" />
              {to === '/notificaciones' && hasUnread ? (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-agro-primary text-white text-[10px] font-bold flex items-center justify-center leading-none">
                  {formatBadgeCount(unreadCount)}
                </span>
              ) : null}
            </span>
            <span>{shortLabel}</span>
          </NavLink>
        ))}
      </nav>

      <AssistantWidget client={client} />
    </div>
  );
}

export function UserLayout({ client = httpClient }: { client?: AgroHttpClient }) {
  return (
    <NotificationCountProvider client={client}>
      <UserLayoutShell client={client} />
    </NotificationCountProvider>
  );
}
