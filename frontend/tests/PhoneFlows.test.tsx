// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AccountPage } from '../src/features/account/AccountPage';
import { AdminUsersPage } from '../src/features/admin/AdminUsersPage';
import { RegisterPage } from '../src/features/auth/RegisterPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';
import { composePhoneE164, splitPhoneE164 } from '../src/shared/lib/phone';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Teléfono opcional E.164 — utilidades y flujos UI (add-user-phone-number)', () => {
  test('composePhoneE164 y splitPhoneE164 normalizan y validan formato E.164', () => {
    expect(composePhoneE164('+51', '')).toEqual({ value: null });
    expect(composePhoneE164('+51', '987 654 321')).toEqual({ value: '+51987654321' });
    expect(composePhoneE164('+51', '+57 300-123-4567')).toEqual({ value: '+573001234567' });
    expect(composePhoneE164('+51', 'abc123').error).toBeTruthy();
    expect(composePhoneE164('+51', '123').error).toBeTruthy();

    expect(splitPhoneE164('+51987654321')).toEqual({ prefix: '+51', localNumber: '987654321' });
    expect(splitPhoneE164('+593991234567')).toEqual({ prefix: '+593', localNumber: '991234567' });
    expect(splitPhoneE164(null)).toEqual({ prefix: '+51', localNumber: '' });
  });

  test('RegisterPage valida formato E.164 antes de red y envía phone_number normalizado', async () => {
    const client = new AgroHttpClient('');
    let sentBody: Record<string, unknown> | null = null;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          id: '11111111-1111-4111-8111-111111111111',
          email: 'papa@agro.test',
          display_name: 'Rosa Quispe',
          phone_number: '+51987654321',
          phone_verified: false,
          role: 'USER',
          created_at: '2026-11-25T12:00:00Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/registro']}>
        <RegisterPage client={client} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Nombre visible'), { target: { value: 'Rosa Quispe' } });
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'papa@agro.test' },
    });
    fireEvent.change(screen.getByLabelText(/Teléfono móvil/i), { target: { value: 'abc' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'ClaveSegura2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), {
      target: { value: 'ClaveSegura2026!' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/i }));

    expect(screen.getByText(/formato internacional/i)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Teléfono móvil/i), {
      target: { value: '987 654 321' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/i }));

    await waitFor(() => {
      expect(sentBody).toEqual({
        display_name: 'Rosa Quispe',
        email: 'papa@agro.test',
        password: 'ClaveSegura2026!',
        phone_number: '+51987654321',
      });
    });
  });

  test('AccountPage muestra, actualiza y limpia teléfono y traduce 409 sin enumeración', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok', csrfToken: 'csrf' });

    const initialUser: ProfileResponse = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'rosa@agro.test',
      display_name: 'Rosa Quispe',
      phone_number: null,
      phone_verified: false,
      role: 'USER',
      created_at: '2026-11-25T12:00:00Z',
    };
    let current = { ...initialUser };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/profile' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify(current), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/profile' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as {
          display_name?: string;
          phone_number?: string | null;
        };
        if (body.phone_number === '+51900000000') {
          return new Response(
            JSON.stringify({
              code: 'ACCOUNT_UNAVAILABLE',
              message: 'No fue posible actualizar los datos.',
              correlation_id: '44444444-4444-4444-8444-444444444444',
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
        current = {
          ...current,
          display_name: body.display_name ?? current.display_name,
          phone_number: 'phone_number' in body ? (body.phone_number ?? null) : current.phone_number,
          phone_verified: false,
        };
        return new Response(JSON.stringify(current), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/cuenta']}>
        <AuthProvider client={client} initialUser={initialUser}>
          <AccountPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('No registrado')).toBeVisible();
    });

    // Colisión 409 neutra
    fireEvent.change(screen.getByLabelText(/Teléfono móvil/i), { target: { value: '900000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));
    await waitFor(() => {
      expect(screen.getByText(/No se pudo actualizar el perfil/i)).toBeVisible();
    });

    // Guardado exitoso de teléfono
    fireEvent.change(screen.getByLabelText(/Teléfono móvil/i), { target: { value: '987654321' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));
    await waitFor(() => {
      expect(screen.getByText('+51987654321')).toBeVisible();
    });
    expect(screen.getByText('Sin verificar · WhatsApp próximamente')).toBeVisible();

    // Limpiar teléfono con campo vacío -> null
    fireEvent.change(screen.getByLabelText(/Teléfono móvil/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));
    await waitFor(() => {
      expect(screen.getByText('No registrado')).toBeVisible();
    });
  });

  test('AdminUsersPage muestra phone_number en modo solo lectura para soporte', async () => {
    const client = new AgroHttpClient('');
    const adminMe: ProfileResponse = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@agro.test',
      display_name: 'Admin',
      phone_number: null,
      phone_verified: false,
      role: 'ADMIN',
      created_at: '2026-11-20T10:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/admin/users/stats') {
        return new Response(
          JSON.stringify({ total: 2, active: 2, blocked: 0, admins: 1, users: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/v1/admin/users?')) {
        return new Response(
          JSON.stringify({
            items: [
              { ...adminMe, status: 'ACTIVE' },
              {
                id: '22222222-2222-4222-8222-222222222222',
                email: 'maria@agro.test',
                display_name: 'María Quispe',
                phone_number: '+51987654321',
                phone_verified: false,
                role: 'USER',
                status: 'ACTIVE',
                created_at: '2026-11-22T10:00:00Z',
              },
            ],
            next_cursor: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <AuthProvider client={client} initialUser={adminMe}>
          <AdminUsersPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/\+51987654321/).length).toBeGreaterThan(0);
    });
  });
});
