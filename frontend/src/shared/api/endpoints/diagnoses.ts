import { httpClient, type AgroHttpClient } from '../httpClient';
import type {
  CatalogRecommendationsResponse,
  ClassCode,
  CropsListResponse,
  CursorPage,
  DiagnosisAccepted,
  DiagnosisDetail,
  DiagnosisFeedbackPayload,
  DiagnosisFeedbackResponse,
  DiagnosisSummary,
} from '../types';

export interface ListDiagnosesParams {
  limit?: number;
  cursor?: string | null;
}

export interface CreateDiagnosisParams {
  file: Blob;
  fileName: string;
  idempotencyKey: string;
  identifiedCrop?: 'POTATO' | null;
}

export function createDiagnosesApi(client: AgroHttpClient = httpClient) {
  return {
    listDiagnoses(params: ListDiagnosesParams = {}): Promise<CursorPage<DiagnosisSummary>> {
      const search = new URLSearchParams();
      if (params.limit !== undefined) {
        search.set('limit', String(params.limit));
      }
      if (params.cursor) {
        search.set('cursor', params.cursor);
      }
      const query = search.toString();
      const path = query ? `/api/v1/diagnoses?${query}` : '/api/v1/diagnoses';
      return client.request<CursorPage<DiagnosisSummary>>(path, {
        method: 'GET',
      });
    },

    listCrops(): Promise<CropsListResponse> {
      return client.request<CropsListResponse>('/api/v1/crops', {
        method: 'GET',
      });
    },

    createDiagnosis(params: CreateDiagnosisParams): Promise<DiagnosisAccepted> {
      const formData = new FormData();
      formData.append('image', params.file, params.fileName);
      if (params.identifiedCrop === 'POTATO') {
        formData.append('identified_crop', 'POTATO');
      }
      return client.request<DiagnosisAccepted>('/api/v1/diagnoses', {
        method: 'POST',
        body: formData,
        headers: {
          'Idempotency-Key': params.idempotencyKey,
        },
      });
    },

    getDiagnosisDetail(id: string): Promise<DiagnosisDetail> {
      return client.request<DiagnosisDetail>(`/api/v1/diagnoses/${encodeURIComponent(id)}`, {
        method: 'GET',
      });
    },

    getProblemRecommendations(problemCode: ClassCode): Promise<CatalogRecommendationsResponse> {
      return client.request<CatalogRecommendationsResponse>(
        `/api/v1/problems/${encodeURIComponent(problemCode)}/recommendations`,
        {
          method: 'GET',
        },
      );
    },

    cancelDiagnosis(id: string): Promise<DiagnosisDetail> {
      return client.request<DiagnosisDetail>(
        `/api/v1/diagnoses/${encodeURIComponent(id)}/cancel`,
        {
          method: 'POST',
        },
      );
    },

    deleteDiagnosis(id: string): Promise<void> {
      return client.request<void>(`/api/v1/diagnoses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    },

    submitFeedback(
      id: string,
      payload: DiagnosisFeedbackPayload,
    ): Promise<DiagnosisFeedbackResponse> {
      return client.request<DiagnosisFeedbackResponse>(
        `/api/v1/diagnoses/${encodeURIComponent(id)}/feedback`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },
  };
}

export const diagnosesApi = createDiagnosesApi(httpClient);
