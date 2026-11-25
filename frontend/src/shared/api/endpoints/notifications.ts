import { httpClient, type AgroHttpClient } from '../httpClient';
import type {
  CursorPage,
  NotificationItem,
  NotificationPreferences,
  NotificationUnreadCount,
} from '../types';

export interface ListNotificationsParams {
  limit?: number;
  cursor?: string | null;
}

export interface MarkAllNotificationsReadResponse {
  updated_count: number;
  read_at?: string | null;
}

export function createNotificationsApi(client: AgroHttpClient = httpClient) {
  return {
    listNotifications(
      params: ListNotificationsParams = {},
    ): Promise<CursorPage<NotificationItem>> {
      const search = new URLSearchParams();
      if (params.limit !== undefined) {
        search.set('limit', String(params.limit));
      }
      if (params.cursor) {
        search.set('cursor', params.cursor);
      }
      const query = search.toString();
      const path = query ? `/api/v1/notifications?${query}` : '/api/v1/notifications';
      return client.request<CursorPage<NotificationItem>>(path, {
        method: 'GET',
      });
    },

    getUnreadCount(): Promise<NotificationUnreadCount> {
      return client.request<NotificationUnreadCount>('/api/v1/notifications/unread-count', {
        method: 'GET',
      });
    },

    markRead(id: string): Promise<NotificationItem> {
      // El backend rechaza explícitamente cualquier cuerpo en esta operación PATCH
      return client.request<NotificationItem>(
        `/api/v1/notifications/${encodeURIComponent(id)}/read`,
        {
          method: 'PATCH',
        },
      );
    },

    markAllRead(): Promise<MarkAllNotificationsReadResponse> {
      // El backend rechaza explícitamente cualquier cuerpo en esta operación PATCH
      return client.request<MarkAllNotificationsReadResponse>('/api/v1/notifications/read-all', {
        method: 'PATCH',
      });
    },

    getPreferences(): Promise<NotificationPreferences> {
      return client.request<NotificationPreferences>('/api/v1/notification-preferences', {
        method: 'GET',
      });
    },

    updatePreferences(payload: NotificationPreferences): Promise<NotificationPreferences> {
      return client.request<NotificationPreferences>('/api/v1/notification-preferences', {
        method: 'PATCH',
        body: payload,
      });
    },
  };
}

export const notificationsApi = createNotificationsApi(httpClient);
