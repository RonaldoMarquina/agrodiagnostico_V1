import { httpClient, type AgroHttpClient } from '../httpClient';
import type { AssistantMessageResponse } from '../types';

export function createAssistantApi(client: AgroHttpClient = httpClient) {
  return {
    sendMessage(message: string): Promise<AssistantMessageResponse> {
      return client.request<AssistantMessageResponse>('/api/v1/assistant/messages', {
        method: 'POST',
        body: { message },
      });
    },
  };
}
