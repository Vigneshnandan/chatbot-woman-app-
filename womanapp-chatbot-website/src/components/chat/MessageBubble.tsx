import type { Message, ConfirmActionResponse } from '../../types/chat'
import { Avatar } from '../ui'
import { ProposedActionCard } from './ProposedActionCard'

interface MessageBubbleProps {
  message: Message
  actionStatus: ConfirmActionResponse | null
  isFlagged: boolean
  onConfirmReject: (
    messageId: string,
    res: ConfirmActionResponse,
  ) => void
  onFlag: (messageId: string) => Promise<void>
  onError: (msg: string) => void
}

export function MessageBubble({
  message,
  actionStatus,
  isFlagged,
  onConfirmReject,
  onFlag,
  onError,
}: MessageBubbleProps) {
  const isUser = message.role === 'user'

  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <Avatar
        size="sm"
        initials={isUser ? 'U' : 'AI'}
        className={isUser ? 'bg-brand-500 text-white' : undefined}
      />

      <div className="max-w-[75%] min-w-0">
        <div
          className={`rounded-2xl px-4 py-2.5 ${
            isUser
              ? 'rounded-tr-md bg-brand-500 text-white'
              : 'rounded-tl-md border border-border bg-surface text-text'
          }`}
        >
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {message.content}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <p
              className={`text-[10px] opacity-0 transition-opacity group-hover:opacity-100 ${
                isUser ? 'text-white/60' : 'text-text-muted'
              }`}
            >
              {new Date(message.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>

            {!isUser && (
              <button
                onClick={() => onFlag(message.id)}
                className={`ml-auto opacity-0 transition-opacity group-hover:opacity-100
                  ${isFlagged ? 'text-danger opacity-100' : 'text-text-muted hover:text-warning'}`}
                aria-label={isFlagged ? 'Flagged' : 'Report this response'}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-4 w-4"
                  viewBox="0 0 20 20"
                  fill={isFlagged ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth={isFlagged ? 0 : 1.5}
                >
                  <path
                    fillRule="evenodd"
                    d="M3 6a3 3 0 0 1 3-3h10a1 1 0 0 1 .8 1.6L14.25 8l2.55 3.4A1 1 0 0 1 16 13H6a1 1 0 0 0-1 1v3a1 1 0 1 1-2 0V6z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            )}
          </div>
        </div>

        {!isUser && message.proposedAction && (
          <ProposedActionCard
            messageId={message.id}
            arguments_={message.proposedAction.arguments}
            summary={message.proposedAction.summary}
            resolved={actionStatus}
            onResolved={onConfirmReject}
            onError={onError}
          />
        )}
      </div>
    </div>
  )
}
