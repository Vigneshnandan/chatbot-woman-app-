// ---- REST response shapes (mirrors backend DTOs) ----

export interface ChatMessageResponse {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  flagged: boolean;
  metadata?: Record<string, unknown>;
  proposedAction?: ProposedAction;
  createdAt: string;
}

export interface ProposedAction {
  actionId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  summary: string;
}

export interface ChatConversationResponse {
  id: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessageResponse[];
}

export interface ConfirmActionResponse {
  actionId: string;
  toolName: string;
  status: 'confirmed' | 'rejected';
  result?: unknown;
}

export interface FlagMessageResponse {
  flagged: boolean;
  messageId: string;
}

// ---- Request shapes ----

export interface SendMessageRequest {
  content: string;
}

export interface CreateConversationRequest {
  initialMessage?: string;
}

// ---- WS event payloads ----

export interface WsTokenPayload {
  text: string;
}

export interface WsDonePayload {
  conversationId: string;
}

export interface WsErrorPayload {
  code: string;
  message: string;
}

// ---- Disclosure / consent state ----

export interface DisclosureState {
  /** Medical disclaimer accepted (non-dismissible on first use). */
  medicalDisclaimerAccepted: boolean;
  /** Transparency notice accepted (opt-out allowed). */
  transparencyNoticeAccepted: boolean;
}
