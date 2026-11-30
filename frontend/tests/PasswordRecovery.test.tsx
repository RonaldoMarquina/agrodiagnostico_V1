// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { LoginPage } from '../src/features/auth/LoginPage';
import { PasswordRecoveryPage } from '../src/features/auth/PasswordRecoveryPage';
import { PasswordResetPage } from '../src/features/auth/PasswordResetPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Etapa 2 (3.1) — Recuperar y restablecer contraseña', () => {
  test('recuperar contraseña valida correo antes de red y responde con mensaje genérico sin enumeración', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      expect(String(input)).toBe('/api/v1/auth/password-recovery');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({ email: 'agricultor@agro.test' });
      return new Response(
        JSON.stringify({
          message: 'Si la cuenta existe, recibirá instrucciones de recuperación.',
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/recuperar-contrasena']}>
        <PasswordRecoveryPage client={client} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Enviar instrucciones/i }));
    expect(screen.getByText('Ingresa tu correo electrónico.')).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'agricultor@agro.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enviar instrucciones/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Si la cuenta existe, recibirás instrucciones de recuperación/i),
      ).toBeVisible();
    });
    expect(
      screen.getByRole('link', { name: /Ya tengo mi código de recuperación/i }),
    ).toHaveAttribute('href', '/restablecer-contrasena');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('restablecer contraseña lee ?token= de la URL, confirma el cambio y redirige a /login', async () => {
    const client = new AgroHttpClient('');
    const recoveryToken = 'token-recuperacion-valido-1234567890';

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/v1/auth/providers') {
        return new Response(JSON.stringify({ google_enabled: false, google_client_id: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      expect(String(input)).toBe('/api/v1/auth/password-recovery/confirm');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({
        token: recoveryToken,
        new_password: 'NuevaClaveSegura2026!',
      });
      return new Response(
        JSON.stringify({ message: 'Contraseña restablecida exitosamente.' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={[`/restablecer-contrasena?token=${recoveryToken}`]}>
        <AuthProvider client={client}>
          <Routes>
            <Route
              path="/restablecer-contrasena"
              element={<PasswordResetPage client={client} />}
            />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect((screen.getByLabelText('Código de recuperación') as HTMLInputElement).value).toBe(
      recoveryToken,
    );

    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'NuevaClaveSegura2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar nueva contraseña'), {
      target: { value: 'NuevaClaveSegura2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nueva contraseña/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    });
    expect(screen.getByText(/Tu contraseña se restableció correctamente/i)).toBeVisible();
    const confirmCalls = fetchMock.mock.calls.filter(
      ([url]) => String(url) === '/api/v1/auth/password-recovery/confirm',
    );
    expect(confirmCalls).toHaveLength(1);
  });

  test('restablecer contraseña traduce 400 INVALID_TOKEN y ofrece solicitar nuevo código', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'INVALID_TOKEN',
          message: 'Token expirado.',
          correlation_id: '66666666-6666-4666-8666-666666666666',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/restablecer-contrasena']}>
        <PasswordResetPage client={client} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Código de recuperación'), {
      target: { value: 'codigo-expirado-1234567890' },
    });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'NuevaClaveSegura2026!' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar nueva contraseña'), {
      target: { value: 'NuevaClaveSegura2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nueva contraseña/i }));

    await waitFor(() => {
      expect(
        screen.getByText('El código de recuperación es inválido, expiró o ya fue utilizado.'),
      ).toBeVisible();
    });
    expect(screen.getByRole('link', { name: /Solicitar un nuevo código/i })).toHaveAttribute(
      'href',
      '/recuperar-contrasena',
    );
    expect(screen.getByText('66666666-6666-4666-8666-666666666666')).toBeInTheDocument();
  });
});
