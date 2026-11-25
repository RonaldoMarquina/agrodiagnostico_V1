import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Cpu,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Shield,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import { AssistantWidget } from '../../features/assistant/AssistantWidget';
import { httpClient, type AgroHttpClient } from '../../shared/api/httpClient';

const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Resumen', end: true, Icon: LayoutDashboard },
  { to: '/admin/usuarios', label: 'Usuarios', Icon: Users },
  { to: '/admin/diagnosticos', label: 'Diagnósticos', Icon: Stethoscope },
  { to: '/admin/catalogo', label: 'Catálogo', Icon: BookOpen },
  { to: '/admin/recomendaciones', label: 'Recomendaciones', Icon: FileSearch },
  { to: '/admin/auditoria', label: 'Auditoría', Icon: ScrollText },
  { to: '/admin/modelos', label: 'Modelos IA', Icon: Cpu },
  { to: '/admin/monitoreo', label: 'Monitoreo', Icon: Activity },
];

export function AdminLayout({ client = httpClient }: { client?: AgroHttpClient }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const navList = (
    <nav aria-label="Navegación administrativa" className="flex-1 p-3 space-y-1">
      {ADMIN_NAV_ITEMS.map(({ to, label, end, Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => setMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 min-h-touch rounded-agro font-medium transition-colors ${
              isActive
                ? 'bg-agro-primary-soft text-agro-primary-dark font-semibold'
                : 'text-agro-ink hover:bg-agro-bg'
            }`
          }
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-agro-bg text-agro-ink flex flex-col md:flex-row">
      <a
        href="#contenido-admin"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 agro-btn-primary"
      >
        Ir al contenido administrativo
      </a>

      {/* Barra lateral escritorio */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-agro-surface border-r border-agro-border min-h-screen sticky top-0">
        <div className="p-4 border-b border-agro-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-agro-primary-dark">
            <Shield className="h-5 w-5 text-agro-primary" aria-hidden="true" />
            <span>Administración</span>
          </div>
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-agro-primary-soft text-agro-primary-dark">
            ADMIN
          </span>
        </div>

        {navList}

        <div className="p-4 border-t border-agro-border space-y-2">
          <div className="text-xs text-agro-muted truncate">{user?.email}</div>
          <Link to="/inicio" className="agro-btn-secondary w-full text-sm justify-start">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Vista agricultor</span>
          </Link>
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

      {/* Cabecera móvil */}
      <header className="md:hidden sticky top-0 z-30 bg-agro-surface border-b border-agro-border px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-agro-primary-dark">
          <Shield className="h-5 w-5 text-agro-primary" aria-hidden="true" />
          <span>Administración</span>
        </div>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Cerrar menú administrativo' : 'Abrir menú administrativo'}
          className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-agro text-agro-ink hover:bg-agro-bg"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {menuOpen ? (
        <div className="md:hidden bg-agro-surface border-b border-agro-border">
          {navList}
          <div className="p-3 pt-0 flex flex-wrap gap-2">
            <Link to="/inicio" onClick={() => setMenuOpen(false)} className="agro-btn-secondary text-sm flex-1">
              Vista agricultor
            </Link>
            <button type="button" onClick={handleLogout} className="agro-btn-secondary text-sm flex-1">
              Cerrar sesión
            </button>
          </div>
        </div>
      ) : null}

      <main id="contenido-admin" className="flex-1 w-full max-w-6xl mx-auto px-4 py-6">
        <Outlet />
      </main>

      <AssistantWidget client={client} />
    </div>
  );
}
