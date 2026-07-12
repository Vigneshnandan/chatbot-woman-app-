export interface ProposedAction {
  actionId: string
  toolName: string
  arguments: Record<string, unknown>
  summary: string
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  flagged: boolean
  metadata: Record<string, unknown> | null
  proposedAction: ProposedAction | null
  createdAt: string
}

export interface Conversation {
  id: string
  title?: string | null
  createdAt: string
  updatedAt: string
  messages: Message[]
}

export interface ConfirmActionResponse {
  actionId: string
  toolName: string
  status: string
  result: Record<string, unknown> | null
}
