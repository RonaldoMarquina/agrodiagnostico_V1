import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Sprout } from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';

export function PublicLayout() {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const isLogin = location.pathname === '/login';
  const isRegister = location.pathname === '/registro';
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!isLanding) {
      setScrolled(false);
      return;
    }

    function onScroll() {
      setScrolled(window.scrollY > 24);
    }

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isLanding]);

  return (
    <div className="min-h-screen flex flex-col bg-agro-bg text-agro-ink">
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 agro-btn-primary"
      >
        Ir al contenido principal
      </a>

      <header
        className={
          isLanding
            ? 'sticky top-0 z-40 px-3 sm:px-6 pt-3 pb-1 pointer-events-none transition-all duration-300'
            : 'bg-agro-surface/95 backdrop-blur border-b border-agro-border sticky top-0 z-20'
        }
      >
        <div
          className={
            isLanding
              ? `pointer-events-auto max-w-6xl mx-auto px-3 sm:px-5 py-2 flex items-center justify-between gap-3 rounded-full border transition-all duration-300 ${
                  scrolled
                    ? 'bg-agro-surface/92 backdrop-blur-md border-agro-primary/20 shadow-[0_12px_32px_-12px_rgba(22,41,29,0.22)]'
                    : 'bg-agro-surface/80 backdrop-blur-sm border-agro-border/80 shadow-sm'
                }`
              : 'max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3'
          }
        >
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-bold text-agro-primary-dark text-base sm:text-lg min-h-touch shrink-0"
          >
            <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[#1B5E20] to-[#2E7D32] text-white flex items-center justify-center shadow-sm">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="tracking-tight">AgroDiagnóstico</span>
          </Link>

          {isLanding ? (
            <nav
              aria-label="Secciones de la página"
              className="hidden lg:flex items-center gap-1 rounded-full bg-agro-bg/90 border border-agro-border/70 px-1.5 py-1"
            >
              <a
                href="#capacidades"
                className="px-3.5 py-1.5 rounded-full text-sm font-medium text-agro-muted hover:text-agro-ink hover:bg-agro-surface transition-colors"
              >
                Capacidades
              </a>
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

          <nav aria-label="Navegación pública" className="flex items-center gap-2 shrink-0">
            {!isLanding ? (
              <Link
                to="/"
                className="hidden md:inline-flex items-center gap-1.5 min-h-touch px-3 py-2 rounded-full text-sm font-medium text-agro-muted hover:text-agro-ink hover:bg-agro-bg transition-colors"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Portada</span>
              </Link>
            ) : null}

            {isAuthenticated ? (
              <Link
                to={user?.role === 'ADMIN' ? '/admin' : '/inicio'}
                className="inline-flex items-center justify-center gap-1.5 min-h-touch px-4 sm:px-5 py-2 rounded-full bg-[#16291D] text-white text-sm font-semibold hover:bg-agro-primary-dark transition-colors shadow-sm"
              >
                <span>Ir a mi panel</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  aria-current={isLogin ? 'page' : undefined}
                  className={`inline-flex items-center justify-center min-h-touch px-3.5 sm:px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                    isLogin
                      ? 'bg-agro-primary-soft text-agro-primary-dark border border-agro-primary/25 font-semibold'
                      : 'bg-agro-surface text-agro-ink border border-agro-border hover:bg-agro-bg'
                  }`}
                >
                  Iniciar sesión
                </Link>
                <Link
                  to="/registro"
                  aria-current={isRegister ? 'page' : undefined}
                  className={`hidden sm:inline-flex items-center justify-center gap-1.5 min-h-touch px-5 py-2 rounded-full text-sm font-semibold transition-colors shadow-sm ${
                    isRegister
                      ? 'bg-agro-primary-soft text-agro-primary-dark border border-agro-primary/25 shadow-none'
                      : 'bg-[#16291D] text-white hover:bg-agro-primary-dark'
                  }`}
                >
                  <span>Crear cuenta</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main
        id="contenido-principal"
        className={
          isLanding
            ? 'flex-1 w-full'
            : 'flex-1 w-full max-w-6xl mx-auto px-4 py-8 flex flex-col justify-center'
        }
      >
        <Outlet />
      </main>

      <footer className="border-t border-agro-border bg-agro-surface">
        <div className="max-w-6xl mx-auto px-4 py-5 text-xs text-agro-muted flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            AgroDiagnóstico · Apoyo orientativo para cultivo de papa (extensible a maíz y otros
            cultivos)
          </span>
          <span>No sustituye el criterio de un profesional agronómico</span>
        </div>
      </footer>
    </div>
  );
}
