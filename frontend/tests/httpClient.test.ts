// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AgroHttpClient, ApiClientError } from '../src/shared/api/httpClient';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('AgroHttpClient', () => {
  test('ejecuta un único refresh silencioso (single-flight) ante múltiples 401 concurrentes', async () => {
    const client = new AgroHttpClient('');
    client.setSessionTokens({
      accessToken: 'expired-token',
      csrfToken: 'csrf-initial-12345678901234567890123456789012',
    });

    let refreshCalls = 0;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);

      if (url === '/api/v1/auth/refresh') {
        refreshCalls += 1;
        expect(init?.credentials).toBe('include');
        expect(headers.get('X-CSRF-Token')).toBe('csrf-initial-12345678901234567890123456789012');
        return new Response(
          JSON.stringify({
            access_token: 'fresh-token',
            token_type: 'Bearer',
            expires_in: 900,
            csrf_token: 'csrf-rotated-12345678901234567890123456789012',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      expect(headers.get('X-Correlation-ID')).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );

      if (headers.get('Authorization') === 'Bearer expired-token') {
        return new Response(
          JSON.stringify({
            code: 'TOKEN_EXPIRED',
            message: 'Access token has expired',
            correlation_id: '11111111-1111-4111-8111-111111111111',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }

      expect(headers.get('Authorization')).toBe('Bearer fresh-token');
      return new Response(JSON.stringify({ ok: url }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const [r1, r2] = await Promise.all([
      client.request<{ ok: string }>('/api/v1/profile'),
      client.request<{ ok: string }>('/api/v1/diagnoses'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(r1.ok).toBe('/api/v1/profile');
    expect(r2.ok).toBe('/api/v1/diagnoses');
    expect(client.getSessionTokens()).toEqual({
      accessToken: 'fresh-token',
      csrfToken: 'csrf-rotated-12345678901234567890123456789012',
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  test('limpia la sesión en memoria y notifica expiración cuando el refresh falla', async () => {
    const client = new AgroHttpClient('');
    const onExpired = vi.fn();
    client.setOnSessionExpired(onExpired);
    client.setSessionTokens({
      accessToken: 'expired-token',
      csrfToken: 'csrf-initial-12345678901234567890123456789012',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') {
        return new Response(
          JSON.stringify({
            code: 'SESSION_EXPIRED',
            message: 'Sesión expirada',
            correlation_id: '22222222-2222-4222-8222-222222222222',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          code: 'TOKEN_EXPIRED',
          message: 'Expired',
          correlation_id: '33333333-3333-4333-8333-333333333333',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    await expect(client.request('/api/v1/profile')).rejects.toBeInstanceOf(ApiClientError);
    expect(client.getSessionTokens()).toBeNull();
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  test('parsea Retry-After y correlation_id en errores 429', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'RATE_LIMITED',
          message: 'Too many requests',
          correlation_id: '44444444-4444-4444-8444-444444444444',
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '45',
          },
        },
      ),
    );

    try {
      await client.request('/api/v1/auth/login', { method: 'POST', skipAuth: true });
      expect.unreachable('Debe lanzar ApiClientError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(429);
      expect(apiErr.retryAfterSeconds).toBe(45);
      expect(apiErr.correlationId).toBe('44444444-4444-4444-8444-444444444444');
    }
  });
});
