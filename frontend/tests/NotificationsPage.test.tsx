// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { UserLayout } from '../src/app/layouts/UserLayout';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { HomePage } from '../src/features/dashboard/HomePage';
import { NotificationsPage } from '../src/features/notifications/NotificationsPage';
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

const SAMPLE_NOTIFICATIONS = {
  items: [
    {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      diagnosis_id: 'dddd1111-1111-4111-8111-111111111111',
      final_status: 'COMPLETADO',
      created_at: '2026-11-24T16:00:00Z',
      read_at: null,
    },
    {
      id: 'bbbb2222-2222-4222-8222-222222222222',
      diagnosis_id: 'dddd2222-2222-4222-8222-222222222222',
      final_status: 'NO_CONCLUYENTE',
      created_at: '2026-11-24T15:00:00Z',
      read_at: null,
    },
  ],
  next_cursor: null,
};

describe('Etapa 2 (3.2) — Notificaciones y campana con contador', () => {
  test('muestra contador en campana, marca una y marca todas como leídas dejando contador en 0', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-notif', csrfToken: 'csrf-notif' });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/notifications/unread-count') {
        return new Response(JSON.stringify({ unread_count: 2 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('/api/v1/notifications?')) {
        return new Response(JSON.stringify(SAMPLE_NOTIFICATIONS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/notifications/aaaa1111-1111-4111-8111-111111111111/read') {
        expect(init?.method).toBe('PATCH');
        expect(init?.body).toBeUndefined();
        return new Response(
          JSON.stringify({
            ...SAMPLE_NOTIFICATIONS.items[0],
            read_at: '2026-11-24T16:05:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/notifications/read-all') {
        expect(init?.method).toBe('PATCH');
        expect(init?.body).toBeUndefined();
        return new Response(
          JSON.stringify({ updated_count: 1, read_at: '2026-11-24T16:06:00Z' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/notificaciones']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route element={<UserLayout client={client} />}>
              <Route path="/notificaciones" element={<NotificationsPage client={client} />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Diagnóstico finalizado · AG-DDDD1111/i)).toBeVisible();
    });
    expect(screen.getByLabelText('2 notificaciones sin leer')).toBeVisible();

    // Enlace al diagnóstico correspondiente
    expect(screen.getAllByRole('link', { name: /Ver diagnóstico/i })[0]).toHaveAttribute(
      'href',
      '/diagnosticos/dddd1111-1111-4111-8111-111111111111',
    );

    // Marcar una como leída -> baja a 1
    fireEvent.click(screen.getAllByRole('button', { name: /Marcar como leída/i })[0]);
    await waitFor(() => {
      expect(screen.getByLabelText('1 notificaciones sin leer')).toBeVisible();
    });

    // Marcar todas como leídas -> contador en 0 y desaparece el badge rojo/verde de sin leer
    fireEvent.click(screen.getByRole('button', { name: /Marcar todas como leídas/i }));
    await waitFor(() => {
      expect(screen.getByText('0 sin leer')).toBeVisible();
    });
    expect(screen.queryByLabelText(/notificaciones sin leer/i)).not.toBeInTheDocument();
  });

  test('degrada limpiamente cuando Notification falla (503) sin bloquear /inicio', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/notifications/unread-count') {
        return new Response(
          JSON.stringify({
            code: 'SERVICE_UNAVAILABLE',
            message: 'Unavailable',
            correlation_id: '55555555-5555-4555-8555-555555555555',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/v1/diagnoses')) {
        return new Response(JSON.stringify({ items: [], next_cursor: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route element={<UserLayout client={client} />}>
              <Route path="/inicio" element={<HomePage client={client} />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /María Quispe/i })).toBeVisible();
    });
    expect(
      screen.getByRole('heading', { name: 'Todavía no tienes diagnósticos registrados' }),
    ).toBeVisible();
  });
});
