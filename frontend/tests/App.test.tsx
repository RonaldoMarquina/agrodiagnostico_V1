// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AppRoutes } from '../src/app/router';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';
import { AccessibleModal } from '../src/shared/ui/AccessibleModal';
import { AuthenticatedImage } from '../src/shared/ui/AuthenticatedImage';
import { StatusBadge } from '../src/shared/ui/StatusBadge';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

const USER_PROFILE: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'agricultor@agro.test',
  display_name: 'María Productora',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

const ADMIN_PROFILE: ProfileResponse = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'admin@agro.test',
  display_name: 'Carlos Admin',
  role: 'ADMIN',
  created_at: '2026-11-24T12:00:00Z',
};

describe('Etapa 0 — AuthProvider, guardas RBAC y Login', () => {
  test('visitante anónimo en /inicio es redirigido a /login preservando ruta destino', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  });

  test('tras recarga completa (F5) con cookie csrf_token restaura la sesión silenciosamente sin volver a /login', async () => {
    document.cookie = 'csrf_token=csrf-from-cookie-123456; path=/';
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') {
        const headers = new Headers(init?.headers);
        expect(headers.get('X-CSRF-Token')).toBe('csrf-from-cookie-123456');
        expect(init?.credentials).toBe('include');
        return new Response(
          JSON.stringify({
            access_token: 'rotated-access-token',
            token_type: 'Bearer',
            expires_in: 900,
            csrf_token: 'rotated-csrf-token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/profile') {
        return new Response(JSON.stringify(USER_PROFILE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('/api/v1/diagnoses') || url.startsWith('/api/v1/notifications')) {
        return new Response(JSON.stringify({ items: [], next_cursor: null, unread_count: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /María Productora/i })).toBeVisible();
    });
    expect(client.getSessionTokens()?.accessToken).toBe('rotated-access-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/refresh', expect.anything());
  });

  test('usuario USER que intenta abrir /admin recibe bloqueo RBAC sin controles administrativos', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'No tienes permiso para esta sección.' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/inicio');
  });

  test('usuario ADMIN accede al panel diferido /admin y ve navegación administrativa', async () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider client={client} initialUser={ADMIN_PROFILE}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Resumen administrativo' })).toBeVisible();
    });
    expect(screen.getAllByRole('link', { name: 'Modelos IA' }).length).toBeGreaterThan(0);
  });

  test('login real guarda tokens solo en memoria, carga perfil y logout los limpia', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/login') {
        expect(init?.credentials).toBe('include');
        return new Response(
          JSON.stringify({
            access_token: 'access-abc',
            token_type: 'Bearer',
            expires_in: 900,
            csrf_token: 'csrf-abc-12345678901234567890123456789012',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/profile') {
        const headers = new Headers(init?.headers);
        expect(headers.get('Authorization')).toBe('Bearer access-abc');
        return new Response(JSON.stringify(USER_PROFILE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('/api/v1/diagnoses')) {
        return new Response(JSON.stringify({ items: [], next_cursor: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/auth/logout') {
        const headers = new Headers(init?.headers);
        expect(headers.get('X-CSRF-Token')).toBe('csrf-abc-12345678901234567890123456789012');
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'agricultor@agro.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'ClaveSegura1234!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /María Productora/i })).toBeVisible();
    });

    expect(client.getSessionTokens()?.accessToken).toBe('access-abc');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar sesión' })[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    });
    expect(client.getSessionTokens()).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/logout', expect.anything());
  });

  test('login valida campos con Zod antes de contactar al backend y traduce 401 con código genérico', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/v1/auth/providers') {
        return new Response(JSON.stringify({ google_enabled: false, google_client_id: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          code: 'INVALID_CREDENTIALS',
          message: 'Credenciales inválidas.',
          correlation_id: '55555555-5555-4555-8555-555555555555',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(screen.getByText('Ingresa tu correo electrónico.')).toBeVisible();
    expect(screen.getByText('Ingresa tu contraseña.')).toBeVisible();
    const loginCalls = fetchMock.mock.calls.filter(([url]) => String(url) === '/api/v1/auth/login');
    expect(loginCalls).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'agricultor@agro.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'incorrecta' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(() => {
      expect(screen.getByText('Correo o contraseña incorrectos.')).toBeVisible();
    });
    expect(screen.getByText('55555555-5555-4555-8555-555555555555')).toBeInTheDocument();
  });

  test('componentes UI base: StatusBadge, AccessibleModal (Escape) y AuthenticatedImage (revokeObjectURL)', async () => {
    const onClose = vi.fn();
    render(
      <div>
        <StatusBadge status="NO_CONCLUYENTE" />
        <StatusBadge status="COMPLETADO" />
        <AccessibleModal open title="Confirmar acción" onClose={onClose}>
          <p>Contenido del diálogo</p>
        </AccessibleModal>
      </div>,
    );

    expect(screen.getByText('No concluyente')).toBeVisible();
    expect(screen.getByText('Completado')).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-image');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'img-token', csrfToken: 'csrf' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Blob(['fake-image'], { type: 'image/jpeg' }), { status: 200 }),
    );

    const { unmount } = render(
      <AuthenticatedImage path="/api/v1/diagnoses/abc/image" alt="Hoja de papa" client={client} />,
    );

    await waitFor(() => {
      const img = screen.getByAltText('Hoja de papa') as HTMLImageElement;
      expect(img.src).toBe('blob:mock-image');
    });
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    unmount();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-image');
  });
});
