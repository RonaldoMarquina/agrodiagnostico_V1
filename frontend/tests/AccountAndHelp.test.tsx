// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AccountPage } from '../src/features/account/AccountPage';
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
          <AccountPage client={client} />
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

    // 2. Cambiar contraseña: error 401 INVALID_CREDENTIALS no dispara refresh, luego éxito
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
      expect(screen.getByText(/Contraseña actualizada correctamente/i)).toBeVisible();
    });

    // 3. Preferencias de correo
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
});
