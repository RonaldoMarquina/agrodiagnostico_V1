// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AssistantWidget } from '../src/features/assistant/AssistantWidget';
import { resolveAssistantNavigation } from '../src/features/assistant/assistantTargets';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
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

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="current-path">{loc.pathname}</div>;
}

describe('Etapa 4 (5.2) — Widget conversacional del asistente (AT-20)', () => {
  test('tabla cerrada bloquea targets desconocidos, URLs externas y destinos ADMIN para USER', () => {
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'HISTORY' }, 'USER')).toEqual({
      kind: 'NAVIGATE',
      path: '/historial',
      label: 'Historial de diagnósticos',
      target: 'HISTORY',
    });
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'AUDIT' }, 'ADMIN')).toEqual({
      kind: 'NAVIGATE',
      path: '/admin/auditoria',
      label: 'Auditoría administrativa',
      target: 'AUDIT',
    });
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'AUDIT' }, 'USER')).toEqual({
      kind: 'BLOCKED',
      reason: 'ROLE_FORBIDDEN',
    });
    expect(
      resolveAssistantNavigation({ type: 'NAVIGATE', target: 'https://evil.example' }, 'ADMIN'),
    ).toEqual({
      kind: 'BLOCKED',
      reason: 'INVALID_TARGET',
    });
    expect(
      resolveAssistantNavigation({ type: 'NAVIGATE', target: '__proto__' }, 'ADMIN'),
    ).toEqual({
      kind: 'BLOCKED',
      reason: 'INVALID_TARGET',
    });
  });

  test('usuario USER navega a /historial cuando recibe target HISTORY sin persistir en storage', async () => {
    const client = new AgroHttpClient('');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-1',
          status: 'SUCCESS',
          intent: 'OPEN_HISTORY',
          message: 'Te llevo a tu historial de diagnósticos.',
          action: { type: 'NAVIGATE', target: 'HISTORY' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.change(screen.getByLabelText('Escribe tu consulta para el asistente'), {
      target: { value: 'Llévame a mi historial' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/historial');
    });
    expect(screen.getByText('Te llevo a tu historial de diagnósticos.')).toBeVisible();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/assistant/messages',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ message: 'Llévame a mi historial' }),
      }),
    );
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  test('usuario ADMIN navega a /admin/auditoria cuando recibe target AUDIT', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-2',
          status: 'SUCCESS',
          intent: 'OPEN_AUDIT',
          message: 'Te llevo al registro administrativo de auditoría.',
          action: { type: 'NAVIGATE', target: 'AUDIT' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider client={client} initialUser={ADMIN_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir auditoría' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/admin/auditoria');
    });
  });

  test('guarda RBAC en cliente bloquea navegación a destino ADMIN si usuario es USER', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-3',
          status: 'SUCCESS',
          intent: 'OPEN_AUDIT',
          message: 'Intento de acceso a auditoría.',
          action: { type: 'NAVIGATE', target: 'AUDIT' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.change(screen.getByLabelText('Escribe tu consulta para el asistente'), {
      target: { value: 'Abre auditoría' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    await waitFor(() => {
      expect(
        screen.getByText(/No tienes permiso para abrir esa sección administrativa/i),
      ).toBeVisible();
    });
    expect(screen.getByTestId('current-path')).toHaveTextContent('/inicio');
  });

  test('degrada limpiamente ante 503 ASSISTANT_UNAVAILABLE y 429, y cierra con Escape', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'ASSISTANT_UNAVAILABLE',
            message: 'Asistente no disponible',
            correlation_id: '99999999-9999-4999-8999-999999999999',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'RATE_LIMITED',
            message: 'Demasiadas solicitudes',
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Llévame a mi historial' }));

    await waitFor(() => {
      expect(
        screen.getByText(/El asistente no está disponible en este momento/i),
      ).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Quiero subir una nueva foto' }));
    await waitFor(() => {
      expect(screen.getByText(/límite temporal de consultas al asistente/i)).toBeVisible();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Escape cierra el diálogo
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('no se renderiza cuando el usuario no está autenticado', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider client={client}>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Abrir asistente de navegación' })).toBeNull();
  });
});
