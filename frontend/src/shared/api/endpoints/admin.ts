import { httpClient, type AgroHttpClient } from '../httpClient';
import type {
  AdminCropCreatePayload,
  AdminCropPatchPayload,
  AdminDiagnosisItem,
  AdminMetricsSummary,
  AdminModelsInventory,
  AdminProblemCreatePayload,
  AdminProblemItem,
  AdminProblemPatchPayload,
  AdminRecommendationCreatePayload,
  AdminRecommendationPatchPayload,
  AdminSystemStatusResponse,
  AdminUserItem,
  AdminUsersStats,
  CatalogRecommendationItem,
  CropItem,
  CursorPage,
  DiagnosisAuditEntry,
  IdentityAuditEntry,
} from '../types';

export interface MetricsWindowParams {
  from?: string;
  to?: string;
}

export interface ListAdminUsersParams {
  limit?: number;
  cursor?: string | null;
}

export function createAdminApi(client: AgroHttpClient = httpClient) {
  return {
    getMetricsSummary(params: MetricsWindowParams = {}): Promise<AdminMetricsSummary> {
      const search = new URLSearchParams();
      if (params.from) search.set('from', params.from);
      if (params.to) search.set('to', params.to);
      const query = search.toString();
      const path = query
        ? `/api/v1/admin/metrics/summary?${query}`
        : '/api/v1/admin/metrics/summary';
      return client.request<AdminMetricsSummary>(path, { method: 'GET' });
    },

    listUsers(params: ListAdminUsersParams = {}): Promise<CursorPage<AdminUserItem>> {
      const search = new URLSearchParams();
      if (params.limit !== undefined) search.set('limit', String(params.limit));
      if (params.cursor) search.set('cursor', params.cursor);
      const query = search.toString();
      const path = query ? `/api/v1/admin/users?${query}` : '/api/v1/admin/users';
      return client.request<CursorPage<AdminUserItem>>(path, { method: 'GET' });
    },

    getUserStats(): Promise<AdminUsersStats> {
      return client.request<AdminUsersStats>('/api/v1/admin/users/stats', { method: 'GET' });
    },

    blockUser(id: string, reason?: string): Promise<AdminUserItem> {
      const trimmed = reason?.trim();
      return client.request<AdminUserItem>(
        `/api/v1/admin/users/${encodeURIComponent(id)}/block`,
        {
          method: 'PATCH',
          body: trimmed ? { reason: trimmed } : undefined,
        },
      );
    },

    activateUser(id: string): Promise<AdminUserItem> {
      return client.request<AdminUserItem>(
        `/api/v1/admin/users/${encodeURIComponent(id)}/activate`,
        {
          method: 'PATCH',
        },
      );
    },

    listDiagnoses(params: ListAdminUsersParams = {}): Promise<CursorPage<AdminDiagnosisItem>> {
      const search = new URLSearchParams();
      if (params.limit !== undefined) search.set('limit', String(params.limit));
      if (params.cursor) search.set('cursor', params.cursor);
      const query = search.toString();
      const path = query ? `/api/v1/admin/diagnoses?${query}` : '/api/v1/admin/diagnoses';
      return client.request<CursorPage<AdminDiagnosisItem>>(path, { method: 'GET' });
    },

    listAdminCrops(): Promise<{ items: CropItem[] }> {
      return client.request<{ items: CropItem[] }>('/api/v1/admin/crops', { method: 'GET' });
    },

    createAdminCrop(payload: AdminCropCreatePayload): Promise<CropItem> {
      return client.request<CropItem>('/api/v1/admin/crops', { method: 'POST', body: payload });
    },

    patchAdminCrop(code: string, payload: AdminCropPatchPayload): Promise<CropItem> {
      return client.request<CropItem>(`/api/v1/admin/crops/${encodeURIComponent(code)}`, {
        method: 'PATCH',
        body: payload,
      });
    },

    listAdminProblems(): Promise<{ items: AdminProblemItem[] }> {
      return client.request<{ items: AdminProblemItem[] }>('/api/v1/admin/problems', {
        method: 'GET',
      });
    },

    createAdminProblem(payload: AdminProblemCreatePayload): Promise<AdminProblemItem> {
      return client.request<AdminProblemItem>('/api/v1/admin/problems', {
        method: 'POST',
        body: payload,
      });
    },

    patchAdminProblem(code: string, payload: AdminProblemPatchPayload): Promise<AdminProblemItem> {
      return client.request<AdminProblemItem>(`/api/v1/admin/problems/${encodeURIComponent(code)}`, {
        method: 'PATCH',
        body: payload,
      });
    },

    listAdminRecommendations(
      problemCode?: string,
    ): Promise<{ items: CatalogRecommendationItem[] }> {
      const query = problemCode ? `?problem_code=${encodeURIComponent(problemCode)}` : '';
      return client.request<{ items: CatalogRecommendationItem[] }>(
        `/api/v1/admin/recommendations${query}`,
        { method: 'GET' },
      );
    },

    createAdminRecommendation(
      payload: AdminRecommendationCreatePayload,
    ): Promise<CatalogRecommendationItem> {
      return client.request<CatalogRecommendationItem>('/api/v1/admin/recommendations', {
        method: 'POST',
        body: payload,
      });
    },

    patchAdminRecommendation(
      id: string,
      payload: AdminRecommendationPatchPayload,
    ): Promise<CatalogRecommendationItem> {
      return client.request<CatalogRecommendationItem>(
        `/api/v1/admin/recommendations/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: payload,
        },
      );
    },

    listIdentityAudit(params: {
      limit?: number;
      cursor?: string | null;
      action?: string;
    } = {}): Promise<CursorPage<IdentityAuditEntry>> {
      const search = new URLSearchParams();
      if (params.limit !== undefined) search.set('limit', String(params.limit));
      if (params.cursor) search.set('cursor', params.cursor);
      if (params.action?.trim()) search.set('action', params.action.trim());
      const query = search.toString();
      const path = query ? `/api/v1/admin/audit/identity?${query}` : '/api/v1/admin/audit/identity';
      return client.request<CursorPage<IdentityAuditEntry>>(path, { method: 'GET' });
    },

    listDiagnosisAudit(params: {
      limit?: number;
      cursor?: string | null;
      action?: string;
    } = {}): Promise<CursorPage<DiagnosisAuditEntry>> {
      const search = new URLSearchParams();
      if (params.limit !== undefined) search.set('limit', String(params.limit));
      if (params.cursor) search.set('cursor', params.cursor);
      if (params.action?.trim()) search.set('action', params.action.trim());
      const query = search.toString();
      const path = query
        ? `/api/v1/admin/audit/diagnosis?${query}`
        : '/api/v1/admin/audit/diagnosis';
      return client.request<CursorPage<DiagnosisAuditEntry>>(path, { method: 'GET' });
    },

    getModelsInventory(): Promise<AdminModelsInventory> {
      return client.request<AdminModelsInventory>('/api/v1/admin/models', { method: 'GET' });
    },

    pauseModelPublication(reason: string): Promise<AdminModelsInventory> {
      return client.request<AdminModelsInventory>('/api/v1/admin/models/pause', {
        method: 'POST',
        body: { reason: reason.trim() },
      });
    },

    resumeModelPublication(reason: string): Promise<AdminModelsInventory> {
      return client.request<AdminModelsInventory>('/api/v1/admin/models/resume', {
        method: 'POST',
        body: { reason: reason.trim() },
      });
    },

    getSystemStatus(): Promise<AdminSystemStatusResponse> {
      return client.request<AdminSystemStatusResponse>('/api/v1/admin/system/status', {
        method: 'GET',
      });
    },
  };
}

export const adminApi = createAdminApi(httpClient);
