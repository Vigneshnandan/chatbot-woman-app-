import type {
  ChatConversationResponse,
  ConfirmActionResponse,
  CreateConversationRequest,
  FlagMessageResponse,
  SendMessageRequest,
} from './types';

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken: () => string | null;
}

export function createApiClient(config: ApiClientConfig) {
  const headers = (): Record<string, string> => {
    const token = config.getAccessToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const res = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: headers(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message ?? `HTTP ${res.status}`);
    }
    if (res.status === 204) return undefined as unknown as T;
    return res.json() as Promise<T>;
  }

  return {
    /** Create a new conversation, optionally with an initial message. */
    createConversation: (dto?: CreateConversationRequest) =>
      request<ChatConversationResponse>('POST', '/chatbot/conversations', dto ?? {}),

    /** List non-deleted conversations for the current user. */
    listConversations: () =>
      request<ChatConversationResponse[]>('GET', '/chatbot/conversations'),

    /** Send a message and get the assistant's response. */
    sendMessage: (conversationId: string, dto: SendMessageRequest) =>
      request<ChatConversationResponse>(
        'POST',
        `/chatbot/conversations/${conversationId}/messages`,
        dto,
      ),

    /** Soft-delete a conversation. */
    deleteConversation: (conversationId: string) =>
      request<void>('DELETE', `/chatbot/conversations/${conversationId}`),

    /** Flag a message as inappropriate / incorrect. */
    flagMessage: (messageId: string) =>
      request<FlagMessageResponse>('PATCH', `/chatbot/messages/${messageId}/flag`),

    /** Confirm and execute a proposed action. */
    confirmAction: (messageId: string) =>
      request<ConfirmActionResponse>('POST', `/chatbot/messages/${messageId}/confirm-action`),

    /** Reject a proposed action without executing. */
    rejectAction: (messageId: string) =>
      request<ConfirmActionResponse>('POST', `/chatbot/messages/${messageId}/reject-action`),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
