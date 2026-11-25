import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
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

const USER_NAV_ITEMS = [
  { to: '/inicio', label: 'Inicio', shortLabel: 'Inicio', Icon: Home },
  { to: '/diagnosticos/nuevo', label: 'Nuevo diagnóstico', shortLabel: 'Nuevo', Icon: Camera },
  { to: '/historial', label: 'Historial', shortLabel: 'Historial', Icon: History },
  { to: '/notificaciones', label: 'Notificaciones', shortLabel: 'Avisos', Icon: Bell },
  { to: '/cuenta', label: 'Mi cuenta', shortLabel: 'Cuenta', Icon: UserIcon },
  { to: '/ayuda', label: 'Ayuda', shortLabel: 'Ayuda', Icon: HelpCircle },
];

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
        className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-agro-surface border-r border-agro-border min-h-screen sticky top-0"
      >
        <div className="p-4 border-b border-agro-border">
          <Link
            to="/inicio"
            className="inline-flex items-center gap-2.5 font-bold text-agro-primary-dark text-lg"
          >
            <span className="h-9 w-9 rounded-agro bg-agro-primary-soft text-agro-primary flex items-center justify-center">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>AgroDiagnóstico</span>
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {USER_NAV_ITEMS.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-touch rounded-agro font-medium transition-colors ${
                  isActive
                    ? 'bg-agro-primary-soft text-agro-primary-dark font-semibold'
                    : 'text-agro-ink hover:bg-agro-bg'
                }`
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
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
            </NavLink>
          ))}

          {user?.role === 'ADMIN' ? (
            <div className="pt-3 mt-3 border-t border-agro-border">
              <NavLink
                to="/admin"
                className="flex items-center gap-3 px-3.5 py-2.5 min-h-touch rounded-agro font-medium text-agro-primary-dark hover:bg-agro-primary-soft/60"
              >
                <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Panel de administración</span>
              </NavLink>
            </div>
          ) : null}
        </nav>

        <div className="p-4 border-t border-agro-border space-y-3">
          <div className="text-sm">
            <p className="font-semibold text-agro-ink truncate">{user?.display_name}</p>
            <p className="text-xs text-agro-muted truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="agro-btn-secondary w-full text-sm justify-start"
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
          <span className="h-8 w-8 rounded-agro bg-agro-primary-soft text-agro-primary flex items-center justify-center">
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
        className="flex-1 w-full max-w-5xl mx-auto px-4 py-6 pb-24 md:pb-8"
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
