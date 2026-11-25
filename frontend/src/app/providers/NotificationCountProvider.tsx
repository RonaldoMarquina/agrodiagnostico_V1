import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createNotificationsApi } from '../../shared/api/endpoints/notifications';
import { httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import { useAuth } from './AuthProvider';

export interface NotificationCountContextValue {
  unreadCount: number | null;
  degraded: boolean;
  refreshUnreadCount: () => Promise<void>;
  setUnreadCount: (count: number) => void;
  decrementUnreadCount: () => void;
}

const DEFAULT_VALUE: NotificationCountContextValue = {
  unreadCount: null,
  degraded: false,
  refreshUnreadCount: async () => {},
  setUnreadCount: () => {},
  decrementUnreadCount: () => {},
};

const NotificationCountContext = createContext<NotificationCountContextValue>(DEFAULT_VALUE);

export function NotificationCountProvider({
  children,
  client = httpClient,
}: {
  children: ReactNode;
  client?: AgroHttpClient;
}) {
  const { isAuthenticated } = useAuth();
  const api = useMemo(() => createNotificationsApi(client), [client]);
  const [unreadCount, setUnreadCountState] = useState<number | null>(null);
  const [degraded, setDegraded] = useState(false);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadCountState(null);
      setDegraded(false);
      return;
    }
    try {
      const data = await api.getUnreadCount();
      setUnreadCountState(Math.max(0, data.unread_count));
      setDegraded(false);
    } catch {
      // Degradación limpia: nunca bloquear diagnósticos ni navegación si Notification falla
      setUnreadCountState(null);
      setDegraded(true);
    }
  }, [api, isAuthenticated]);

  useEffect(() => {
    void refreshUnreadCount();
  }, [refreshUnreadCount]);

  const setUnreadCount = useCallback((count: number) => {
    setUnreadCountState(Math.max(0, count));
    setDegraded(false);
  }, []);

  const decrementUnreadCount = useCallback(() => {
    setUnreadCountState((prev) => (prev === null ? null : Math.max(0, prev - 1)));
  }, []);

  const value = useMemo<NotificationCountContextValue>(
    () => ({
      unreadCount,
      degraded,
      refreshUnreadCount,
      setUnreadCount,
      decrementUnreadCount,
    }),
    [unreadCount, degraded, refreshUnreadCount, setUnreadCount, decrementUnreadCount],
  );

  return (
    <NotificationCountContext.Provider value={value}>
      {children}
    </NotificationCountContext.Provider>
  );
}

export function useNotificationCount(): NotificationCountContextValue {
  return useContext(NotificationCountContext);
}
