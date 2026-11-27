import { createUuid } from '../lib/correlation';
import type { ErrorEnvelope, ErrorFieldDetail, SessionResponse } from './types';

export interface InMemorySessionTokens {
  accessToken: string;
  csrfToken: string;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly correlationId?: string;
  readonly retryAfterSeconds?: number;
  readonly details?: ErrorFieldDetail[];
  readonly isNetworkError: boolean;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    correlationId?: string;
    retryAfterSeconds?: number;
    details?: ErrorFieldDetail[];
    isNetworkError?: boolean;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.correlationId = params.correlationId;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.details = params.details;
    this.isNetworkError = Boolean(params.isNetworkError);
  }
}

export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  skipAuth?: boolean;
  skipAutoRefresh?: boolean;
  correlationId?: string;
}

const NON_REFRESHABLE_PATHS = [
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/auth/password-recovery',
];

function isRefreshablePath(path: string): boolean {
  return !NON_REFRESHABLE_PATHS.some((prefix) => path.startsWith(prefix));
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const parsed = Number.parseInt(headerValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

async function parseErrorEnvelope(response: Response, fallbackCorrelationId: string): Promise<ApiClientError> {
  const headerCorrelation = response.headers.get('X-Correlation-ID') ?? undefined;
  const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'));

  let envelope: Partial<ErrorEnvelope> | null = null;
  try {
    const contentType = response.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const parsed = (await response.json()) as Partial<ErrorEnvelope> | { detail?: Partial<ErrorEnvelope> };
      if (parsed && typeof parsed === 'object' && 'detail' in parsed && parsed.detail && typeof parsed.detail === 'object') {
        envelope = parsed.detail;
      } else {
        envelope = parsed as Partial<ErrorEnvelope>;
      }
    }
  } catch {
    envelope = null;
  }

  return new ApiClientError({
    status: response.status,
    code: envelope?.code ?? `HTTP_${response.status}`,
    message: envelope?.message ?? `Error HTTP ${response.status}`,
    correlationId: envelope?.correlation_id ?? headerCorrelation ?? fallbackCorrelationId,
    retryAfterSeconds,
    details: envelope?.details,
    isNetworkError: false,
  });
}

/**
 * Cliente HTTP centralizado:
 * - Tokens exclusivamente en memoria (prohibido localStorage / sessionStorage).
 * - Propaga X-Correlation-ID en cada llamada.
 * - Ejecuta un único refresh silencioso concurrente (single-flight) ante HTTP 401.
 */
export class AgroHttpClient {
  private readonly baseUrl: string;
  private tokens: InMemorySessionTokens | null = null;
  private refreshPromise: Promise<boolean> | null = null;
  private onSessionExpired?: () => void;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  setSessionTokens(tokens: InMemorySessionTokens | null): void {
    this.tokens = tokens ? { ...tokens } : null;
  }

  getSessionTokens(): InMemorySessionTokens | null {
    return this.tokens ? { ...this.tokens } : null;
  }

  clearSessionTokens(): void {
    this.tokens = null;
  }

  setOnSessionExpired(handler?: () => void): void {
    this.onSessionExpired = handler;
  }

  private buildHeaders(options: HttpRequestOptions, correlationId: string): Headers {
    const headers = new Headers(options.headers ?? {});
    headers.set('X-Correlation-ID', correlationId);
    if (!options.skipAuth && this.tokens?.accessToken) {
      headers.set('Authorization', `Bearer ${this.tokens.accessToken}`);
    }
    if (options.body !== undefined && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return headers;
  }

  private async executeFetch(path: string, options: HttpRequestOptions, correlationId: string): Promise<Response> {
    const headers = this.buildHeaders(options, correlationId);
    const body =
      options.body === undefined
        ? undefined
        : options.body instanceof FormData
          ? options.body
          : JSON.stringify(options.body);

    try {
      return await fetch(`${this.baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body,
        credentials: options.credentials ?? 'same-origin',
        signal: options.signal,
      });
    } catch {
      throw new ApiClientError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Error de red',
        correlationId,
        isNetworkError: true,
      });
    }
  }

  async refreshSession(): Promise<boolean> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    const csrfToken = this.tokens?.csrfToken;
    if (!csrfToken) {
      this.clearSessionTokens();
      this.onSessionExpired?.();
      return false;
    }

    const promise = (async () => {
      const correlationId = createUuid();
      try {
        const response = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'X-Correlation-ID': correlationId,
            'X-CSRF-Token': csrfToken,
          },
        });
        if (!response.ok) {
          this.clearSessionTokens();
          this.onSessionExpired?.();
          return false;
        }
        const data = (await response.json()) as SessionResponse;
        this.setSessionTokens({
          accessToken: data.access_token,
          csrfToken: data.csrf_token,
        });
        return true;
      } catch {
        this.clearSessionTokens();
        this.onSessionExpired?.();
        return false;
      }
    })().finally(() => {
      this.refreshPromise = null;
    });

    this.refreshPromise = promise;
    return promise;
  }

  /**
   * Restaura sesión silenciosamente tras recarga completa (F5) usando la cookie
   * HttpOnly __Secure-agro_refresh + X-CSRF-Token leído de document.cookie.
   * Comparte el candado single-flight (refreshPromise) para evitar rotaciones
   * duplicadas en React StrictMode y no dispara avisos de sesión vencida si falla.
   */
  async bootstrapSession(csrfTokenFromCookie: string): Promise<boolean> {
    if (this.tokens?.accessToken) {
      return true;
    }
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    const cleanCsrf = csrfTokenFromCookie.trim();
    if (!cleanCsrf) {
      return false;
    }

    const promise = (async () => {
      const correlationId = createUuid();
      try {
        const response = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'X-Correlation-ID': correlationId,
            'X-CSRF-Token': cleanCsrf,
          },
        });
        if (!response.ok) {
          this.clearSessionTokens();
          return false;
        }
        const data = (await response.json()) as SessionResponse;
        this.setSessionTokens({
          accessToken: data.access_token,
          csrfToken: data.csrf_token,
        });
        return true;
      } catch {
        this.clearSessionTokens();
        return false;
      }
    })().finally(() => {
      this.refreshPromise = null;
    });

    this.refreshPromise = promise;
    return promise;
  }

  async request<T>(path: string, options: HttpRequestOptions = {}): Promise<T> {
    const correlationId = options.correlationId ?? createUuid();
    const requestOptions: HttpRequestOptions = {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.headers ?? {}),
      },
    };

    let response = await this.executeFetch(path, requestOptions, correlationId);

    if (
      response.status === 401 &&
      !options.skipAutoRefresh &&
      !options.skipAuth &&
      isRefreshablePath(path) &&
      this.tokens?.csrfToken
    ) {
      let errorCode: string | undefined;
      try {
        const cloned = response.clone();
        const parsed = (await cloned.json()) as { code?: string; detail?: { code?: string } };
        errorCode = parsed?.detail?.code ?? parsed?.code;
      } catch {
        errorCode = undefined;
      }
      if (errorCode !== 'INVALID_CREDENTIALS') {
        const refreshed = await this.refreshSession();
        if (refreshed) {
          response = await this.executeFetch(path, requestOptions, createUuid());
        }
      }
    }

    if (!response.ok) {
      throw await parseErrorEnvelope(response, correlationId);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('Content-Type') ?? '';
    if (!contentType.includes('application/json')) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  async fetchBlob(path: string, options: Omit<HttpRequestOptions, 'body'> = {}): Promise<Blob> {
    const correlationId = options.correlationId ?? createUuid();
    let response = await this.executeFetch(path, options, correlationId);

    if (
      response.status === 401 &&
      !options.skipAutoRefresh &&
      !options.skipAuth &&
      isRefreshablePath(path) &&
      this.tokens?.csrfToken
    ) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        response = await this.executeFetch(path, options, createUuid());
      }
    }

    if (!response.ok) {
      throw await parseErrorEnvelope(response, correlationId);
    }

    return response.blob();
  }
}

export const httpClient = new AgroHttpClient('');
