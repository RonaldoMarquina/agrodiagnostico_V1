import { Link, Outlet, useLocation } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';

export function PublicLayout() {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const isLanding = location.pathname === '/';

  return (
    <div className="min-h-screen flex flex-col bg-agro-bg text-agro-ink">
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 agro-btn-primary"
      >
        Ir al contenido principal
      </a>

      <header className="bg-agro-surface/95 backdrop-blur border-b border-agro-border sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-bold text-agro-primary-dark text-lg min-h-touch"
          >
            <span className="h-9 w-9 rounded-agro bg-agro-primary-soft text-agro-primary flex items-center justify-center">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>AgroDiagnóstico</span>
          </Link>

          {isLanding ? (
            <nav
              aria-label="Secciones de la página"
              className="hidden md:flex items-center gap-1 rounded-full bg-agro-bg border border-agro-border/80 px-2 py-1"
            >
              <a
                href="#como-funciona"
                className="px-3.5 py-1.5 rounded-full text-sm font-medium text-agro-muted hover:text-agro-ink hover:bg-agro-surface transition-colors"
              >
                Cómo funciona
              </a>
              <a
                href="#alcance"
                className="px-3.5 py-1.5 rounded-full text-sm font-medium text-agro-muted hover:text-agro-ink hover:bg-agro-surface transition-colors"
              >
                Alcance
              </a>
              <a
                href="#privacidad"
                className="px-3.5 py-1.5 rounded-full text-sm font-medium text-agro-muted hover:text-agro-ink hover:bg-agro-surface transition-colors"
              >
                Privacidad
              </a>
            </nav>
          ) : null}

          <nav aria-label="Navegación pública" className="flex items-center gap-2">
            {isAuthenticated ? (
              <Link
                to={user?.role === 'ADMIN' ? '/admin' : '/inicio'}
                className="agro-btn-primary text-sm rounded-full"
              >
                Ir a mi panel
              </Link>
            ) : (
              <>
                <Link to="/login" className="agro-btn-secondary text-sm rounded-full">
                  Iniciar sesión
                </Link>
                <Link
                  to="/registro"
                  className="agro-btn-primary text-sm rounded-full hidden sm:inline-flex"
                >
                  Crear cuenta
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="contenido-principal" className="flex-1 w-full max-w-6xl mx-auto px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-agro-border bg-agro-surface">
        <div className="max-w-6xl mx-auto px-4 py-4 text-xs text-agro-muted flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            AgroDiagnóstico V1 · Apoyo orientativo para cultivo de papa (extensible a maíz y otros
            cultivos)
          </span>
          <span>No sustituye el criterio de un profesional agronómico</span>
        </div>
      </footer>
    </div>
  );
}
