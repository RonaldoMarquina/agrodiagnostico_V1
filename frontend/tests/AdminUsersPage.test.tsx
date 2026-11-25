// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AdminUsersPage } from '../src/features/admin/AdminUsersPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ADMIN_ME: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@agro.test',
  display_name: 'Carlos Admin',
  role: 'ADMIN',
  created_at: '2026-11-20T10:00:00Z',
};

const OTHER_USER = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'maria@agro.test',
  display_name: 'María Quispe',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  created_at: '2026-11-22T10:00:00Z',
};

describe('Etapa 3 (4.2) — Gestión de usuarios (/admin/usuarios)', () => {
  test('carga estadísticas, impide auto-bloqueo en UI, bloquea con motivo y reactiva usuarios', async () => {
    const client = new AgroHttpClient('');
    let blockPayload: unknown = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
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
            items: [{ ...ADMIN_ME, status: 'ACTIVE' }, OTHER_USER],
            next_cursor: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === `/api/v1/admin/users/${OTHER_USER.id}/block` && init?.method === 'PATCH') {
        blockPayload = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ ...OTHER_USER, status: 'BLOCKED' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === `/api/v1/admin/users/${OTHER_USER.id}/activate` && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...OTHER_USER, status: 'ACTIVE' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <AuthProvider client={client} initialUser={ADMIN_ME}>
          <AdminUsersPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('2 usuarios')).toBeVisible();
    });

    // Cuenta propia protegida contra auto-bloqueo
    expect(screen.getAllByText('Cuenta propia').length).toBeGreaterThan(0);

    // Bloquear al otro usuario con motivo
    fireEvent.click(screen.getAllByRole('button', { name: /Bloquear/i })[0]);
    expect(screen.getByRole('dialog', { name: 'Bloquear cuenta de usuario' })).toBeVisible();

    fireEvent.change(screen.getByLabelText(/Motivo del bloqueo/i), {
      target: { value: 'Actividad sospechosa detectada' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar bloqueo' }));

    await waitFor(() => {
      expect(screen.getByText(/La cuenta de María Quispe fue bloqueada/i)).toBeVisible();
    });
    expect(blockPayload).toEqual({ reason: 'Actividad sospechosa detectada' });

    // Reactivar usuario bloqueado
    fireEvent.click(screen.getAllByRole('button', { name: /Activar/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/La cuenta de María Quispe fue reactivada/i)).toBeVisible();
    });
  });

  test('traduce 409 SELF_BLOCK_NOT_ALLOWED si el servidor rechaza un auto-bloqueo', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/admin/users/stats') {
        return new Response(
          JSON.stringify({ total: 1, active: 1, blocked: 0, admins: 1, users: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/v1/admin/users?')) {
        return new Response(
          JSON.stringify({ items: [OTHER_USER], next_cursor: null }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/block') && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            code: 'SELF_BLOCK_NOT_ALLOWED',
            message: 'No puedes bloquear tu propia cuenta.',
            correlation_id: '34343434-3434-4343-8343-343434343434',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <AuthProvider client={client} initialUser={ADMIN_ME}>
          <AdminUsersPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('María Quispe').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Bloquear/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar bloqueo' }));

    await waitFor(() => {
      expect(
        screen.getByText('No puedes bloquear tu propia cuenta de administrador.'),
      ).toBeVisible();
    });
  });
});
