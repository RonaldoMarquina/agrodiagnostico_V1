import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authApi, createAuthApi } from '../../shared/api/endpoints/auth';
import { httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { ProfileResponse } from '../../shared/api/types';

type LogoutCleaner = () => Promise<void> | void;
const logoutCleaners = new Set<LogoutCleaner>();

/**
 * Permite registrar limpiadores locales (por ejemplo, purga de cola IndexedDB en Etapa 1)
 * que se ejecutan automáticamente al cerrar sesión o expirar la sesión.
 */
export function registerLogoutCleaner(cleaner: LogoutCleaner): () => void {
  logoutCleaners.add(cleaner);
  return () => {
    logoutCleaners.delete(cleaner);
  };
}

async function runLogoutCleaners(): Promise<void> {
  for (const cleaner of logoutCleaners) {
    try {
      await cleaner();
    } catch {
      // No bloquear el cierre de sesión si un limpiador falla
    }
  }
}

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined' || !document.cookie) {
    return null;
  }
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith('csrf_token=')) {
      const rawValue = trimmed.slice('csrf_token='.length).trim();
      if (!rawValue) return null;
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return null;
}

export interface AuthContextValue {
  user: ProfileResponse | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (email: string, password: string) => Promise<ProfileResponse>;
  loginWithGoogle: (credential: string) => Promise<ProfileResponse>;
  logout: () => Promise<void>;
  clearLocalSession: () => Promise<void>;
  refreshProfile: () => Promise<ProfileResponse | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  client = httpClient,
  initialUser = null,
}: {
  children: ReactNode;
  client?: AgroHttpClient;
  initialUser?: ProfileResponse | null;
}) {
  const api = useMemo(() => (client === httpClient ? authApi : createAuthApi(client)), [client]);
  const [user, setUser] = useState<ProfileResponse | null>(initialUser);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(
    () => !initialUser && Boolean(readCsrfCookie()),
  );
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    client.setOnSessionExpired(() => {
      setUser(null);
      setSessionNotice('Tu sesión venció. Inicia sesión de nuevo.');
      void runLogoutCleaners();
    });
    return () => {
      client.setOnSessionExpired(undefined);
    };
  }, [client]);

  // Restauración silenciosa de sesión tras F5 cuando existe cookie csrf_token (Double-Submit Cookie)
  useEffect(() => {
    if (initialUser) {
      setIsBootstrapping(false);
      return;
    }
    const csrfCookie = readCsrfCookie();
    if (!csrfCookie) {
      setIsBootstrapping(false);
      return;
    }

    let cancelled = false;
    setIsBootstrapping(true);

    void (async () => {
      try {
        const restored = await client.bootstrapSession(csrfCookie);
        if (!restored || cancelled) {
          return;
        }
        const profile = await api.getProfile();
        if (!cancelled) {
          setUser(profile);
        }
      } catch {
        if (!cancelled) {
          client.clearSessionTokens();
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [api, client, initialUser]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<ProfileResponse> => {
      setSessionNotice(null);
      const session = await api.login({ email: email.trim(), password });
      client.setSessionTokens({
        accessToken: session.access_token,
        csrfToken: session.csrf_token,
      });
      try {
        const profile = await api.getProfile();
        setUser(profile);
        return profile;
      } catch (error) {
        client.clearSessionTokens();
        setUser(null);
        throw error;
      }
    },
    [api, client],
  );

  const loginWithGoogle = useCallback(
    async (credential: string): Promise<ProfileResponse> => {
      setSessionNotice(null);
      const session = await api.loginWithGoogle({ credential });
      client.setSessionTokens({
        accessToken: session.access_token,
        csrfToken: session.csrf_token,
      });
      try {
        const profile = await api.getProfile();
        setUser(profile);
        return profile;
      } catch (error) {
        client.clearSessionTokens();
        setUser(null);
        throw error;
      }
    },
    [api, client],
  );

  const clearLocalSession = useCallback(async () => {
    client.clearSessionTokens();
    setUser(null);
    setSessionNotice(null);
    await runLogoutCleaners();
  }, [client]);

  const logout = useCallback(async () => {
    const tokens = client.getSessionTokens();
    await clearLocalSession();
    if (tokens?.csrfToken) {
      try {
        await api.logout(tokens.csrfToken);
      } catch {
        // La sesión en memoria ya quedó revocada localmente
      }
    }
  }, [api, clearLocalSession, client]);

  const refreshProfile = useCallback(async (): Promise<ProfileResponse | null> => {
    if (!client.getSessionTokens()) {
      setUser(null);
      return null;
    }
    const profile = await api.getProfile();
    setUser(profile);
    return profile;
  }, [api, client]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isBootstrapping,
      sessionNotice,
      clearSessionNotice,
      login,
      loginWithGoogle,
      logout,
      clearLocalSession,
      refreshProfile,
    }),
    [
      user,
      isBootstrapping,
      sessionNotice,
      clearSessionNotice,
      login,
      loginWithGoogle,
      logout,
      clearLocalSession,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
