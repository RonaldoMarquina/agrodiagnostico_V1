// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { LoginPage } from '../src/features/auth/LoginPage';
import { RegisterPage } from '../src/features/auth/RegisterPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

const GOOGLE_USER: ProfileResponse = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'google.farmer@agro.test',
  email_verified: true,
  auth_provider: 'GOOGLE',
  has_password: false,
  display_name: 'Pedro Google',
  role: 'USER',
  created_at: '2026-11-30T12:00:00Z',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.google;
  localStorage.clear();
  sessionStorage.clear();
});

describe('Google OIDC Sign-In — LoginPage y RegisterPage', () => {
  test('oculta el botón de Google cuando /api/v1/auth/providers devuelve google_enabled=false', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/v1/auth/providers') {
        return new Response(
          JSON.stringify({ google_enabled: false, google_client_id: null }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <LoginPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    });
    expect(screen.queryByTestId('google-signin-section')).not.toBeInTheDocument();
  });

  test('inicia sesión con Google en memoria sin localStorage ni sessionStorage y navega a /inicio', async () => {
    const client = new AgroHttpClient('');
    let capturedCallback: ((resp: { credential?: string }) => void) | null = null;

    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((cfg) => {
            capturedCallback = cfg.callback;
          }),
          renderButton: vi.fn((parent) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = 'Continuar con Google';
            parent.appendChild(btn);
          }),
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/providers') {
        return new Response(
          JSON.stringify({
            google_enabled: true,
            google_client_id: 'test-client.apps.googleusercontent.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/google' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { credential: string };
        expect(body.credential).toBe('mock-google-id-token-12345');
        return new Response(
          JSON.stringify({
            access_token: 'access-google-mem',
            token_type: 'Bearer',
            expires_in: 900,
            csrf_token: 'csrf-google-mem',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/profile') {
        return new Response(JSON.stringify(GOOGLE_USER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/login" element={<LoginPage client={client} />} />
            <Route path="/inicio" element={<h1>Inicio agricultor</h1>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('google-signin-section')).toBeVisible();
      expect(capturedCallback).not.toBeNull();
    });

    capturedCallback?.({ credential: 'mock-google-id-token-12345' });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Inicio agricultor' })).toBeVisible();
    });

    expect(client.getSessionTokens()?.accessToken).toBe('access-google-mem');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  test('muestra error claro cuando el servidor bloquea acceso Google para ADMIN (403)', async () => {
    const client = new AgroHttpClient('');
    let capturedCallback: ((resp: { credential?: string }) => void) | null = null;

    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((cfg) => {
            capturedCallback = cfg.callback;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/providers') {
        return new Response(
          JSON.stringify({
            google_enabled: true,
            google_client_id: 'test-client.apps.googleusercontent.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/google' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            code: 'ADMIN_LOCAL_LOGIN_REQUIRED',
            message: 'Las cuentas de administrador deben iniciar sesión con correo y contraseña.',
            correlation_id: '55555555-5555-4555-8555-555555555555',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <LoginPage client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(capturedCallback).not.toBeNull();
    });

    capturedCallback?.({ credential: 'admin-google-token' });

    await waitFor(() => {
      expect(screen.getByText('Acceso de administrador con contraseña')).toBeVisible();
      expect(
        screen.getByText(/Las cuentas de administrador deben iniciar sesión con su correo y contraseña local/i),
      ).toBeVisible();
    });
    expect(client.getSessionTokens()).toBeNull();
  });

  test('RegisterPage permite continuar directamente con Google hacia /inicio', async () => {
    const client = new AgroHttpClient('');
    let capturedCallback: ((resp: { credential?: string }) => void) | null = null;

    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((cfg) => {
            capturedCallback = cfg.callback;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/providers') {
        return new Response(
          JSON.stringify({
            google_enabled: true,
            google_client_id: 'test-client.apps.googleusercontent.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/google' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            access_token: 'access-google-reg',
            token_type: 'Bearer',
            expires_in: 900,
            csrf_token: 'csrf-google-reg',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/profile') {
        return new Response(JSON.stringify(GOOGLE_USER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/registro']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/registro" element={<RegisterPage client={client} />} />
            <Route path="/inicio" element={<h1>Inicio agricultor</h1>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(capturedCallback).not.toBeNull();
    });

    capturedCallback?.({ credential: 'google-signup-token' });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Inicio agricultor' })).toBeVisible();
    });
  });
});
