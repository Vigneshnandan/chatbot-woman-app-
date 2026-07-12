import { useState, useCallback } from 'react'
import { toast } from 'sonner'
import type { Message, ConfirmActionResponse } from '../../types/chat'
import { Avatar } from '../ui'
import { ProposedActionCard } from './ProposedActionCard'
import { Check, Copy, RefreshCw, Flag, RefreshCwOff, AlertCircle } from 'lucide-react'
import Markdown from 'react-markdown'

interface MessageBubbleProps {
  message: Message
  isFirstInCluster: boolean
  actionStatus: ConfirmActionResponse | null
  isFlagged: boolean
  isFailed?: boolean
  isLastAssistant?: boolean
  onConfirmReject: (
    messageId: string,
    res: ConfirmActionResponse,
  ) => void
  onFlag: (messageId: string) => Promise<void>
  onRetry?: (tempId: string) => void
  onRegenerate?: () => void
  onError: (msg: string) => void
}

const markdownComponents = {
  ul: (props: React.ComponentPropsWithoutRef<'ul'>) => (
    <ul className="list-disc space-y-1 pl-5" {...props} />
  ),
  ol: (props: React.ComponentPropsWithoutRef<'ol'>) => (
    <ol className="list-decimal space-y-1 pl-5" {...props} />
  ),
  li: (props: React.ComponentPropsWithoutRef<'li'>) => (
    <li className="text-sm leading-relaxed" {...props} />
  ),
  p: (props: React.ComponentPropsWithoutRef<'p'>) => (
    <p className="text-sm leading-relaxed [&:not(:first-child)]:mt-2" {...props} />
  ),
  strong: (props: React.ComponentPropsWithoutRef<'strong'>) => (
    <strong className="font-semibold" {...props} />
  ),
}

export function MessageBubble({
  message,
  isFirstInCluster,
  actionStatus,
  isFlagged,
  isFailed = false,
  isLastAssistant,
  onConfirmReject,
  onFlag,
  onRetry,
  onRegenerate,
  onError,
}: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const [copied, setCopied] = useState(false)

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      toast('Copied')
      setTimeout(() => setCopied(false), 1500)
    } catch {
      onError('Failed to copy')
    }
  }, [message.content, onError])

  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''} ${isFailed ? 'opacity-70' : ''}`}>
      <Avatar
        size="sm"
        initials={isUser ? 'U' : 'AI'}
        alt={isUser ? 'You' : 'Assistant'}
        className={`${isUser ? 'bg-brand-500 text-white' : ''} ${!isFirstInCluster ? 'invisible' : ''}`}
      />

      <div className="max-w-[75%] min-w-0">
        <div
          className={`rounded-2xl px-4 py-2.5 ${
            isUser
              ? 'rounded-tr-md bg-brand-500 text-white'
              : 'rounded-tl-md border border-border bg-surface text-text'
          } ${isFailed ? 'border-red-300 bg-red-50' : ''}`}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed">
              {message.content}
            </p>
          ) : (
            <Markdown components={markdownComponents}>
              {message.content}
            </Markdown>
          )}
          <div
            className={`mt-1 flex items-center gap-1 ${
              isUser ? 'flex-row-reverse' : ''
            }`}
          >
            {isFirstInCluster && (
              <p
                className={`text-xs ${
                  isUser ? 'text-white/60' : 'text-text-muted'
                }`}
              >
                {new Date(message.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}

            {isFailed && onRetry && (
              <button
                onClick={() => onRetry(message.id)}
                className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-danger
                  hover:bg-red-100 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500"
                aria-label="Retry sending message"
              >
                <RefreshCwOff className="h-3 w-3" />
                Retry
              </button>
            )}

            {!isUser && !isFailed && (
              <div className="ml-auto flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <button
                    onClick={handleCopy}
                    className="rounded p-1 text-text-muted hover:text-text hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-brand-500"
                    aria-label={copied ? 'Copied' : 'Copy message'}
                  >
                  {copied ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>

                {isLastAssistant && onRegenerate && (
                  <button
                      onClick={onRegenerate}
                      className="rounded p-1 text-text-muted hover:text-primary hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-brand-500"
                      aria-label="Regenerate response"
                    >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                )}

                  <button
                    onClick={() => onFlag(message.id)}
                    className={`rounded p-1 ${
                      isFlagged ? 'text-danger' : 'text-text-muted hover:text-warning hover:bg-surface-alt'
                    } focus-visible:ring-2 focus-visible:ring-brand-500`}
                    aria-label={isFlagged ? 'Flagged' : 'Report this response'}
                  >
                  <Flag
                    className="h-4 w-4"
                    fill={isFlagged ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            )}
          </div>

          {isFailed && (
            <div className="mt-1.5 flex items-center gap-1 text-xs text-danger">
              <AlertCircle className="h-3 w-3" />
              <span>Send failed</span>
            </div>
          )}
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
