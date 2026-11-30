// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { LoginPage } from '../src/features/auth/LoginPage';
import { RegisterPage } from '../src/features/auth/RegisterPage';
import { HomePage } from '../src/features/dashboard/HomePage';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FARMER_PROFILE: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'maria@agro.test',
  display_name: 'María Quispe',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

describe('Etapa 1 (2.1) — Registro (/registro)', () => {
  test('valida campos y consentimiento con Zod sin contactar al servidor', () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/v1/auth/providers') {
        return new Response(JSON.stringify({ google_enabled: false, google_client_id: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/registro']}>
        <AuthProvider client={client}>
          <RegisterPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/i }));

    expect(screen.getByText(/mínimo 2 caracteres/i)).toBeVisible();
    expect(screen.getByText('Ingresa tu correo electrónico.')).toBeVisible();
    expect(screen.getByText('La contraseña debe tener al menos 12 caracteres.')).toBeVisible();
    expect(screen.getByText(/Debes aceptar el aviso de privacidad/i)).toBeVisible();
    const registerCalls = fetchMock.mock.calls.filter(
      ([url]) => String(url) === '/api/v1/auth/register',
    );
    expect(registerCalls).toHaveLength(0);
  });

  test('registra cuenta nueva con payload exacto y redirige a /login con aviso de éxito', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/v1/auth/providers') {
        return new Response(JSON.stringify({ google_enabled: false, google_client_id: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      expect(String(input)).toBe('/api/v1/auth/register');
      expect(init?.method).toBe('POST');
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body).toEqual({
        display_name: 'María Quispe',
        email: 'maria@agro.test',
        password: 'CosechaSegura2026!',
      });
      return new Response(JSON.stringify(FARMER_PROFILE), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/registro']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/registro" element={<RegisterPage client={client} />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Nombre visible'), {
      target: { value: 'María Quispe' },
    });
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'maria@agro.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'CosechaSegura2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), {
      target: { value: 'CosechaSegura2026!' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    });
    expect(screen.getByText(/Tu cuenta fue creada correctamente/i)).toBeVisible();
    expect((screen.getByLabelText('Correo electrónico') as HTMLInputElement).value).toBe(
      'maria@agro.test',
    );
    const registerCalls = fetchMock.mock.calls.filter(
      ([url]) => String(url) === '/api/v1/auth/register',
    );
    expect(registerCalls).toHaveLength(1);
  });

  test('maneja explícitamente 409 ACCOUNT_UNAVAILABLE con enlace directo a /login', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/v1/auth/providers') {
        return new Response(JSON.stringify({ google_enabled: false, google_client_id: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          code: 'ACCOUNT_UNAVAILABLE',
          message: 'No se pudo registrar la cuenta.',
          correlation_id: '77777777-7777-4777-8777-777777777777',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/registro']}>
        <AuthProvider client={client}>
          <RegisterPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Nombre visible'), {
      target: { value: 'María Quispe' },
    });
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'maria@agro.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'CosechaSegura2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), {
      target: { value: 'CosechaSegura2026!' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/i }));

    await waitFor(() => {
      expect(
        screen.getByText('No pudimos completar el registro con los datos ingresados.'),
      ).toBeVisible();
    });
    expect(screen.getByRole('link', { name: /Ir a iniciar sesión/i })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.getByText('77777777-7777-4777-8777-777777777777')).toBeInTheDocument();
  });
});

describe('Etapa 1 (2.1) — Inicio del agricultor (/inicio)', () => {
  test('muestra estado de carga y luego contenido real con KPIs, tabla y aviso de pendientes locales', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'valid-token', csrfToken: 'csrf-token' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'aaaa1111-1111-4111-8111-111111111111',
              status: 'COMPLETADO',
              created_at: '2026-11-24T15:00:00Z',
            },
            {
              id: 'bbbb2222-2222-4222-8222-222222222222',
              status: 'NO_CONCLUYENTE',
              created_at: '2026-11-24T14:00:00Z',
            },
            {
              id: 'cccc3333-3333-4333-8333-333333333333',
              status: 'PROCESANDO',
              created_at: '2026-11-24T13:00:00Z',
            },
          ],
          next_cursor: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={FARMER_PROFILE}>
          <HomePage client={client} pendingUploadsCount={2} />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('Cargando tus últimos diagnósticos...')).toBeVisible();

    await waitFor(() => {
      expect(screen.getAllByText('AG-AAAA1111').length).toBeGreaterThan(0);
    });

    expect(screen.getByRole('heading', { name: /María Quispe/i })).toBeVisible();
    expect(screen.getByText(/Tienes 2 fotografías pendientes de envío/i)).toBeVisible();
    expect(screen.getAllByText('Completado').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No concluyente').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Procesando').length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: /Nuevo diagnóstico/i })[0],
    ).toHaveAttribute('href', '/diagnosticos/nuevo');
  });

  test('muestra estado vacío con llamada a la acción cuando el agricultor no tiene diagnósticos', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], next_cursor: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={FARMER_PROFILE}>
          <HomePage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Todavía no tienes diagnósticos registrados' }),
      ).toBeVisible();
    });
    expect(screen.getByRole('link', { name: /Crear mi primer diagnóstico/i })).toHaveAttribute(
      'href',
      '/diagnosticos/nuevo',
    );
  });

  test('muestra estado de error con código de soporte y permite reintentar', async () => {
    const client = new AgroHttpClient('');
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            code: 'INTERNAL_ERROR',
            message: 'Error inesperado',
            correlation_id: '88888888-8888-4888-8888-888888888888',
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ items: [], next_cursor: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={FARMER_PROFILE}>
          <HomePage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Tuvimos un problema. Inténtalo de nuevo en unos minutos.'),
      ).toBeVisible();
    });
    expect(screen.getByText('88888888-8888-4888-8888-888888888888')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Todavía no tienes diagnósticos registrados' }),
      ).toBeVisible();
    });
    expect(calls).toBe(2);
  });
});
