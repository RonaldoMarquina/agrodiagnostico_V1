import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Cpu,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  ShieldCheck,
  Sprout,
  Stethoscope,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import { AssistantWidget } from '../../features/assistant/AssistantWidget';
import { httpClient, type AgroHttpClient } from '../../shared/api/httpClient';

interface AdminNavItem {
  to: string;
  label: string;
  end?: boolean;
  Icon: LucideIcon;
}

const ADMIN_NAV_GROUPS: { title: string; items: AdminNavItem[] }[] = [
  {
    title: 'Operación',
    items: [
      { to: '/admin', label: 'Resumen', end: true, Icon: LayoutDashboard },
      { to: '/admin/usuarios', label: 'Usuarios', Icon: Users },
      { to: '/admin/diagnosticos', label: 'Diagnósticos', Icon: Stethoscope },
    ],
  },
  {
    title: 'Contenido',
    items: [
      { to: '/admin/catalogo', label: 'Catálogo', Icon: BookOpen },
      { to: '/admin/recomendaciones', label: 'Recomendaciones', Icon: FileSearch },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { to: '/admin/auditoria', label: 'Auditoría', Icon: ScrollText },
      { to: '/admin/modelos', label: 'Modelos IA', Icon: Cpu },
      { to: '/admin/monitoreo', label: 'Monitoreo', Icon: Activity },
    ],
  },
];

export function AdminLayout({ client = httpClient }: { client?: AgroHttpClient }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const initial = (user?.display_name?.trim().charAt(0) || user?.email?.charAt(0) || 'A').toUpperCase();

  const navList = (
    <nav aria-label="Navegación administrativa" className="flex-1 px-3 py-3 space-y-3.5">
      {ADMIN_NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-0.5">
          <p className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-agro-muted/80">
            {group.title}
          </p>
          {group.items.map(({ to, label, end, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `relative flex items-center gap-3 px-3.5 py-2 min-h-[40px] rounded-xl text-sm transition-colors ${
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
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-agro-primary' : 'text-agro-muted'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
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

      {/* Barra lateral escritorio fija a la altura del viewport */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-agro-surface border-r border-agro-border h-screen sticky top-0 overflow-y-auto">
        <div className="px-4 py-4 border-b border-agro-border/80 flex items-center justify-between gap-2">
          <Link to="/admin" className="inline-flex items-center gap-2.5 group min-w-0">
            <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[#16291D] to-[#2E7D32] text-white flex items-center justify-center shadow-sm shrink-0">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="leading-tight min-w-0">
              <span className="block font-bold text-agro-primary-dark text-sm tracking-tight group-hover:text-agro-primary transition-colors truncate">
                AgroDiagnóstico
              </span>
              <span className="block text-[11px] font-medium text-agro-muted truncate">
                Panel de control
              </span>
            </span>
          </Link>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-agro-primary-soft text-agro-primary-dark border border-agro-primary/20 shrink-0">
            ADMIN
          </span>
        </div>

        {navList}

        {/* Tarjeta compacta de cambio de vista */}
        <div className="px-3 pb-3">
          <div className="rounded-2xl bg-gradient-to-br from-[#16291D] to-[#1D3927] text-white p-3.5 space-y-2.5 border border-[#2D553B] shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9CE3AE]">
                <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                Modo gestión
              </span>
              <Link
                to="/"
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-white/70 hover:text-white transition-colors"
              >
                <span>Portada</span>
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
            <p className="text-[11px] leading-relaxed text-white/75">
              Cambia a la experiencia de campo para probar o consultar diagnósticos.
            </p>
            <Link
              to="/inicio"
              className="inline-flex items-center justify-between w-full px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vista agricultor</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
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
              className="h-9 w-9 rounded-full bg-[#16291D] text-[#9CE3AE] font-bold text-sm flex items-center justify-center shrink-0"
            >
              {initial}
            </span>
            <div className="text-sm min-w-0">
              <p className="font-semibold text-agro-ink truncate leading-tight">
                {user?.display_name ?? 'Administrador'}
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

      {/* Cabecera móvil */}
      <header className="md:hidden sticky top-0 z-30 bg-agro-surface border-b border-agro-border px-4 py-2.5 flex items-center justify-between gap-2">
        <Link to="/admin" className="inline-flex items-center gap-2 font-bold text-agro-primary-dark">
          <span className="h-8 w-8 rounded-full bg-gradient-to-br from-[#16291D] to-[#2E7D32] text-white flex items-center justify-center shadow-sm">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>AgroDiagnóstico</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-agro-primary-soft text-agro-primary-dark">
            ADMIN
          </span>
        </Link>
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
            <Link
              to="/inicio"
              onClick={() => setMenuOpen(false)}
              className="agro-btn-secondary text-sm flex-1"
            >
              Vista agricultor
            </Link>
            <button type="button" onClick={handleLogout} className="agro-btn-secondary text-sm flex-1">
              Cerrar sesión
            </button>
          </div>
        </div>
      ) : null}

      <main
        id="contenido-admin"
        className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8"
      >
        <Outlet />
      </main>

      <AssistantWidget client={client} />
    </div>
  );
}
