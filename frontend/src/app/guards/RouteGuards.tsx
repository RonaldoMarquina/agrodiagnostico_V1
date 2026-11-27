import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import { LoadingState } from '../../shared/ui/StateViews';

export function sanitizeInternalNextPath(nextParam: string | null): string | null {
  if (!nextParam) return null;
  if (!nextParam.startsWith('/') || nextParam.startsWith('//') || nextParam.startsWith('/\\')) {
    return null;
  }
  if (nextParam === '/login' || nextParam.startsWith('/login?')) {
    return null;
  }
  return nextParam;
}

export function RequireAuth() {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return (
      <main className="min-h-screen bg-agro-bg flex items-center justify-center p-4">
        <LoadingState label="Restaurando tu sesión..." />
      </main>
    );
  }

  if (!isAuthenticated) {
    const target = `${location.pathname}${location.search}`;
    const safeNext = sanitizeInternalNextPath(target);
    const loginUrl = safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login';
    return <Navigate to={loginUrl} replace />;
  }

  return <Outlet />;
}

export function RequireAdmin() {
  const { isAuthenticated, isBootstrapping, user } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return (
      <main className="min-h-screen bg-agro-bg flex items-center justify-center p-4">
        <LoadingState label="Restaurando tu sesión..." />
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    const target = `${location.pathname}${location.search}`;
    const safeNext = sanitizeInternalNextPath(target);
    const loginUrl = safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login';
    return <Navigate to={loginUrl} replace />;
  }

  if (user.role !== 'ADMIN') {
    return (
      <main className="min-h-screen bg-agro-bg flex items-center justify-center p-4">
        <section
          role="alert"
          aria-labelledby="forbidden-heading"
          className="agro-card max-w-md w-full p-6 text-center space-y-4"
        >
          <div className="mx-auto h-12 w-12 rounded-full bg-agro-error-bg text-agro-error flex items-center justify-center">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 id="forbidden-heading" className="text-xl font-bold text-agro-ink">
            No tienes permiso para esta sección.
          </h1>
          <p className="text-agro-muted text-sm">
            El panel administrativo está reservado para cuentas con rol de administrador.
          </p>
          <div className="pt-1">
            <Link to="/inicio" className="agro-btn-primary w-full">
              Volver al inicio
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return <Outlet />;
}
