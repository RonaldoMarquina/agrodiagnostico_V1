// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { LoginPage } from '../src/features/auth/LoginPage';
import { VerifyEmailPage } from '../src/features/auth/VerifyEmailPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Verificación obligatoria de correo (ADR-0020)', () => {
  test('/verificar-correo?token=... valida automáticamente y ofrece enlace a /login', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      expect(String(input)).toBe('/api/v1/auth/verify-email');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({ token: 'tok-valid-123' });
      return new Response(
        JSON.stringify({
          message: 'Correo electrónico verificado exitosamente. Ya puedes iniciar sesión.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/verificar-correo?token=tok-valid-123']}>
        <Routes>
          <Route path="/verificar-correo" element={<VerifyEmailPage client={client} />} />
          <Route path="/login" element={<h1>Iniciar sesión</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('¡Cuenta verificada!')).toBeVisible();
    });
    expect(screen.getByRole('link', { name: /Ir a iniciar sesión/i })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('/verificar-correo traduce 400 INVALID_TOKEN y permite solicitar reenvío de enlace', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/verify-email') {
        return new Response(
          JSON.stringify({
            code: 'INVALID_TOKEN',
            message: 'El enlace de verificación es inválido o ha expirado.',
            correlation_id: '11111111-1111-4111-8111-111111111111',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/resend-verification') {
        return new Response(
          JSON.stringify({
            message: 'Si la cuenta existe y requiere verificación, recibirá un enlace en su correo.',
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/verificar-correo?token=tok-expirado']}>
        <Routes>
          <Route path="/verificar-correo" element={<VerifyEmailPage client={client} />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Enlace de verificación no válido')).toBeVisible();
    });

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'maria@agro.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Reenviar correo de verificación/i }));

    await waitFor(() => {
      expect(screen.getByText(/recibirá un enlace en su correo/i)).toBeVisible();
    });
  });

  test('/login maneja 403 EMAIL_NOT_VERIFIED mostrando aviso y botón directo de reenvío', async () => {
    const client = new AgroHttpClient('');
    let resentEmail: string | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/auth/login') {
        return new Response(
          JSON.stringify({
            code: 'EMAIL_NOT_VERIFIED',
            message: 'Debes verificar tu correo electrónico antes de iniciar sesión.',
            correlation_id: '22222222-2222-4222-8222-222222222222',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/resend-verification') {
        const body = JSON.parse(String(init?.body)) as { email: string };
        resentEmail = body.email;
        return new Response(
          JSON.stringify({
            message: 'Si la cuenta existe y requiere verificación, recibirá un enlace en su correo.',
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/login" element={<LoginPage client={client} />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'pendiente@agro.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'CosechaSegura2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Ingresar/i }));

    await waitFor(() => {
      expect(screen.getByText('Verifica tu correo electrónico')).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: /Reenviar correo de verificación/i }));

    await waitFor(() => {
      expect(screen.getByText(/recibirá un enlace en su correo/i)).toBeVisible();
    });
    expect(resentEmail).toBe('pendiente@agro.test');
  });
});
