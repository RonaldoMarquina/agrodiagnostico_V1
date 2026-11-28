import { httpClient, type AgroHttpClient } from '../httpClient';
import type { AssistantContextPayload, AssistantMessageResponse } from '../types';

export function createAssistantApi(client: AgroHttpClient = httpClient) {
  return {
    sendMessage(
      message: string,
      context?: AssistantContextPayload,
    ): Promise<AssistantMessageResponse> {
      const body: { message: string; context?: AssistantContextPayload } = { message };
      if (context && (context.current_screen !== undefined || context.last_intent !== undefined)) {
        body.context = context;
      }
      return client.request<AssistantMessageResponse>('/api/v1/assistant/messages', {
        method: 'POST',
        body,
      });
    },
  };
}
