// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AccountPage } from '../src/features/account/AccountPage';
import { LoginPage } from '../src/features/auth/LoginPage';
import { HelpPage } from '../src/features/help/HelpPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FARMER: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'maria@agro.test',
  display_name: 'María Quispe',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

describe('Etapa 2 (3.3) — Mi cuenta (/cuenta)', () => {
  test('permite editar nombre, cambiar contraseña y actualizar preferencias de correo', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-acc', csrfToken: 'csrf-acc' });

    let currentProfile = { ...FARMER };
    let emailEnabled = false;
    let refreshCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') {
        refreshCalled = true;
        return new Response(null, { status: 401 });
      }
      if (url === '/api/v1/profile' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify(currentProfile), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/profile' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { display_name: string };
        currentProfile = { ...currentProfile, display_name: body.display_name };
        return new Response(JSON.stringify(currentProfile), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/profile/password' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          current_password: string;
          new_password: string;
        };
        if (body.current_password === 'clave-incorrecta') {
          return new Response(
            JSON.stringify({
              code: 'INVALID_CREDENTIALS',
              message: 'La contraseña actual no es correcta.',
              correlation_id: '33333333-3333-4333-8333-333333333333',
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ message: 'Contraseña actualizada exitosamente.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/notification-preferences' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ email_enabled: emailEnabled }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/notification-preferences' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { email_enabled: boolean };
        emailEnabled = body.email_enabled;
        return new Response(JSON.stringify({ email_enabled: emailEnabled }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/cuenta']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route path="/cuenta" element={<AccountPage client={client} />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    // 1. Editar nombre visible
    await waitFor(() => {
      expect((screen.getByLabelText('Nombre visible') as HTMLInputElement).value).toBe('María Quispe');
    });
    fireEvent.change(screen.getByLabelText('Nombre visible'), {
      target: { value: 'María Quispe Rojas' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));
    await waitFor(() => {
      expect(screen.getByText('Tu nombre visible se actualizó correctamente.')).toBeVisible();
    });

    // 2. Preferencias de correo
    fireEvent.click(screen.getByRole('tab', { name: /Notificaciones/i }));
    await waitFor(() => {
      expect(screen.getByText('Desactivado')).toBeVisible();
    });
    fireEvent.click(screen.getByLabelText(/Recibir avisos por correo electrónico/i));
    fireEvent.click(screen.getByRole('button', { name: /Guardar preferencias/i }));
    await waitFor(() => {
      expect(screen.getByText('Preferencias de notificación guardadas correctamente.')).toBeVisible();
    });
    expect(screen.getByText('Activado')).toBeVisible();

    // 3. Cambiar contraseña: error 401 INVALID_CREDENTIALS no dispara refresh; éxito cierra sesión y redirige a /login
    fireEvent.click(screen.getByRole('tab', { name: /Seguridad/i }));
    fireEvent.change(screen.getByLabelText('Contraseña actual'), {
      target: { value: 'clave-incorrecta' },
    });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'NuevaClaveSegura2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar nueva contraseña'), {
      target: { value: 'NuevaClaveSegura2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Actualizar contraseña/i }));

    await waitFor(() => {
      expect(screen.getByText('La contraseña actual no es correcta.')).toBeVisible();
    });
    expect(refreshCalled).toBe(false);

    fireEvent.change(screen.getByLabelText('Contraseña actual'), {
      target: { value: 'ClaveActualValida123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Actualizar contraseña/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
      expect(
        screen.getByText(/Contraseña actualizada correctamente\. Por seguridad, inicia sesión nuevamente/i),
      ).toBeVisible();
    });
    expect(client.getSessionTokens()).toBeNull();
  });

  test('permite cerrar sesión en todos los dispositivos y redirige a /login', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-all', csrfToken: 'csrf-all' });
    let logoutAllCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/profile') {
        return new Response(JSON.stringify(FARMER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/auth/logout-all' && init?.method === 'POST') {
        logoutAllCalled = true;
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/cuenta']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route path="/cuenta" element={<AccountPage client={client} />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Seguridad/i }));
    fireEvent.click(screen.getByRole('button', { name: /Cerrar sesión en todos los dispositivos/i }));
    fireEvent.click(screen.getByRole('button', { name: /Sí, cerrar todas las sesiones/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
      expect(screen.getByText('Se cerró tu sesión en todos los dispositivos.')).toBeVisible();
    });
    expect(logoutAllCalled).toBe(true);
    expect(client.getSessionTokens()).toBeNull();
  });

  test('zona de peligro exige contraseña + ELIMINAR, traduce 409 último admin y redirige a /login en 204', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-del', csrfToken: 'csrf-del' });
    let deleteAttempts = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/profile') {
        return new Response(JSON.stringify(FARMER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/profile/delete' && init?.method === 'POST') {
        deleteAttempts += 1;
        const body = JSON.parse(String(init.body)) as {
          current_password: string;
          confirmation: string;
        };
        expect(body.confirmation).toBe('ELIMINAR');
        if (deleteAttempts === 1) {
          return new Response(
            JSON.stringify({
              code: 'LAST_ADMIN_CANNOT_DELETE',
              message: 'No puedes eliminar la última cuenta de administrador activa.',
              correlation_id: '44444444-4444-4444-8444-444444444444',
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/cuenta']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route path="/cuenta" element={<AccountPage client={client} />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Seguridad/i }));
    fireEvent.click(screen.getByRole('button', { name: /Eliminar mi cuenta/i }));

    const confirmBtn = screen.getByRole('button', { name: /Confirmar eliminación/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(document.getElementById('delete-account-password') as HTMLInputElement, {
      target: { value: 'ClaveValida123!' },
    });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(document.getElementById('delete-account-confirmation') as HTMLInputElement, {
      target: { value: 'ELIMINAR' },
    });
    expect(confirmBtn).toBeEnabled();

    // Primer intento devuelve 409 LAST_ADMIN_CANNOT_DELETE
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(
        screen.getByText(/No puedes eliminar la última cuenta de administrador activa\./i),
      ).toBeVisible();
    });

    // Segundo intento devuelve 204 y redirige a /login
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
      expect(screen.getByText(/Tu cuenta fue eliminada/i)).toBeVisible();
    });
    expect(client.getSessionTokens()).toBeNull();
  });

  test('cuenta creada solo con Google muestra tarjeta informativa y elimina cuenta sin pedir contraseña actual', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-google', csrfToken: 'csrf-google' });
    const googleProfile: ProfileResponse = {
      ...FARMER,
      auth_provider: 'GOOGLE',
      has_password: false,
    };
    let sentDeleteBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/profile') {
        return new Response(JSON.stringify(googleProfile), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/profile/delete' && init?.method === 'POST') {
        sentDeleteBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/cuenta']}>
        <AuthProvider client={client} initialUser={googleProfile}>
          <Routes>
            <Route path="/cuenta" element={<AccountPage client={client} />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Seguridad/i }));
    expect(screen.getByText('Acceso con Google')).toBeVisible();
    expect(screen.getByRole('link', { name: /Crear contraseña local opcional/i })).toHaveAttribute(
      'href',
      '/recuperar-contrasena',
    );
    expect(screen.queryByLabelText('Contraseña actual')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Eliminar mi cuenta/i }));
    expect(document.getElementById('delete-account-password')).toBeNull();

    const confirmBtn = screen.getByRole('button', { name: /Confirmar eliminación/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(document.getElementById('delete-account-confirmation') as HTMLInputElement, {
      target: { value: 'ELIMINAR' },
    });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    });
    expect(sentDeleteBody).toEqual({ confirmation: 'ELIMINAR' });
  });
});

describe('Etapa 2 (3.3) — Ayuda (/ayuda)', () => {
  test('muestra guía fotográfica, estados oficiales, alcance no clínico y permite buscar preguntas', () => {
    render(
      <MemoryRouter initialEntries={['/ayuda']}>
        <HelpPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Centro de ayuda' })).toBeVisible();
    expect(screen.getByText(/Apoyo orientativo, no diagnóstico clínico/i)).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Soporte al cliente' })).toBeVisible();
    expect(screen.getByRole('link', { name: /WhatsApp/i })).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/51961156603'),
    );
    expect(screen.getByRole('link', { name: /Enviar correo/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:soporte@agrodiagnostico.tech'),
    );
    expect(screen.getByText(/Lunes a sábado, 8:00 a 18:00/i)).toBeVisible();

    // Abrir pregunta de estados oficiales
    fireEvent.click(
      screen.getByRole('button', { name: /¿Qué significa cada estado oficial del diagnóstico\?/i }),
    );
    expect(screen.getByText('No concluyente')).toBeVisible();
    expect(screen.getByText('Completado')).toBeVisible();

    // Filtrar con buscador
    fireEvent.change(screen.getByLabelText(/Buscar en preguntas frecuentes/i), {
      target: { value: 'indexeddb' },
    });
    expect(
      screen.getByRole('button', { name: /¿Qué ocurre si pierdo conexión al enviar una fotografía\?/i }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /¿Cómo tomo una buena fotografía/i }),
    ).not.toBeInTheDocument();
  });

  test('permite consultar a AgroBot en modo solo texto desde la barra de /ayuda', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-help', csrfToken: 'csrf-help' });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/v1/assistant/messages' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          message: string;
          context?: { current_screen?: string };
        };
        expect(body.message).toBe('¿Cuál es el WhatsApp de soporte?');
        expect(body.context?.current_screen).toBe('HELP');
        return new Response(
          JSON.stringify({
            disposition: 'INTENT',
            intent: 'OPEN_HELP',
            message:
              'Puedes escribirnos por WhatsApp al +51 961 156 603 o a soporte@agrodiagnostico.tech.',
            action: { type: 'NAVIGATE', target: 'NEW_DIAGNOSIS' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/ayuda']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <HelpPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Buscar en preguntas frecuentes/i), {
      target: { value: '¿Cuál es el WhatsApp de soporte?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Preguntar$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Respuesta de AgroBot \(texto\)/i)).toBeVisible();
      expect(
        screen.getByText(/WhatsApp al \+51 961 156 603 o a soporte@agrodiagnostico\.tech/i),
      ).toBeVisible();
    });
    expect(screen.getByRole('link', { name: /Ir a Nuevo diagnóstico/i })).toHaveAttribute(
      'href',
      '/diagnosticos/nuevo',
    );
  });
});
