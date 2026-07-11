import { useState, useRef, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../ui'
import type { ConnectionState } from '../../hooks/useChatSocket'

const MAX_CHARS = 2000
const WARN_CHARS = 1800

interface MessageInputProps {
  onSend: (content: string) => void
  disabled: boolean
  connectionState: ConnectionState
  mode: 'rest' | 'stream'
  onToggleMode: () => void
}

function ConnectionDot({ state }: { state: ConnectionState }) {
  const colors: Record<ConnectionState, string> = {
    connected: 'bg-green-500',
    reconnecting: 'bg-amber-500',
    offline: 'bg-danger',
  }
  const labels: Record<ConnectionState, string> = {
    connected: 'Connected',
    reconnecting: 'Reconnecting\u2026',
    offline: 'Offline',
  }

  return (
    <span className="flex items-center gap-1.5 text-xs text-text-muted">
      <span className={`h-2 w-2 rounded-full ${colors[state]}`} />
      {labels[state]}
    </span>
  )
}

export function MessageInput({
  onSend,
  disabled,
  connectionState,
  mode,
  onToggleMode,
}: MessageInputProps) {
  const [value, setValue] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const charsLeft = MAX_CHARS - value.length
  const canSend = connectionState === 'connected' || mode === 'rest'

  function handleSubmit(e?: FormEvent) {
    e?.preventDefault()
    const trimmed = value.trim()
    if (!trimmed || disabled || !canSend) return
    onSend(trimmed)
    setValue('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  function handleInput(val: string) {
    if (val.length > MAX_CHARS) return
    setValue(val)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height =
        Math.min(textareaRef.current.scrollHeight, 160) + 'px'
    }
  }

  const sendDisabled = disabled || !value.trim() || !canSend

  return (
    <div className="border-t border-border bg-surface">
      <div className="flex items-center justify-between px-4 pt-2">
        <ConnectionDot state={connectionState} />

        <div className="flex items-center gap-2 text-xs text-text-muted">
          {mode === 'stream' && (
            <span className="italic">
              quick-log actions require REST mode
            </span>
          )}

          <button
            type="button"
            onClick={onToggleMode}
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors
              ${
                mode === 'stream'
                  ? 'bg-brand-100 text-brand-700'
                  : 'border border-border text-text-muted hover:bg-surface-alt'
              }`}
          >
            {mode === 'stream' ? 'WS' : 'REST'}
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-end gap-2 p-4 pt-2"
      >
        <div className="relative flex-1">
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => handleInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              canSend ? "Type a message\u2026" : 'Waiting for connection\u2026'
            }
            rows={1}
            disabled={disabled}
            className="w-full resize-none rounded-xl border border-border bg-surface-alt px-4 py-2.5
              pr-16 text-sm text-text outline-none placeholder:text-text-muted
              focus:border-primary focus:ring-2 focus:ring-primary/20
              disabled:cursor-not-allowed disabled:opacity-50"
          />

          {value.length > WARN_CHARS && (
            <span
              className={`absolute bottom-2.5 right-3 text-xs ${
                charsLeft <= 20
                  ? 'font-semibold text-danger'
                  : 'text-text-muted'
              }`}
            >
              {charsLeft}
            </span>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={sendDisabled}
          className="shrink-0"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path d="M10.894 2.553a1 1 0 0 0-1.788 0l-7 14a1 1 0 0 0 1.169 1.409l5-1.429A1 1 0 0 0 9 15.571V11a1 1 0 0 1 1-1h.2a1 1 0 0 0 .947-.684l1.429-5a1 1 0 0 0-.682-1.237l-5-1.429a1 1 0 0 0-1.17 1.41l2.5 5A1 1 0 0 0 9 10h2a1 1 0 0 1 1 1v2a1 1 0 0 0 .724.971l5 1.428a1 1 0 0 0 1.17-1.41l-7-14z" />
          </svg>
        </Button>
      </form>
    </div>
  )
}
