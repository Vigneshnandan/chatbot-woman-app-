import { useState, useRef, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../ui'
import { Send, Wifi, Server } from 'lucide-react'
import type { ConnectionState } from '../../hooks/useChatSocket'

const MAX_CHARS = 2000
const WARN_AT = 1600
const MAX_COMPOSER_HEIGHT = 176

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
    <span className="flex items-center gap-1.5 text-xs font-medium text-text">
      <span className={`h-2 w-2 rounded-full ${colors[state]}`} />
      {labels[state]}
    </span>
  )
}

function ModeToggle({
  mode,
  onToggle,
  disabled,
}: {
  mode: 'rest' | 'stream'
  onToggle: () => void
  disabled: boolean
}) {
  return (
    <div className="flex rounded-full border border-border bg-surface-alt p-0.5" role="radiogroup" aria-label="Message mode">
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled}
        role="radio"
        aria-checked={mode === 'stream'}
        className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors
          ${
            mode === 'stream'
              ? 'bg-brand-500 text-white shadow-sm'
              : 'text-text-muted hover:text-text'
          }
          focus-visible:ring-2 focus-visible:ring-brand-500
          disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <Wifi className="h-3 w-3" />
        Stream
      </button>
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled}
        role="radio"
        aria-checked={mode === 'rest'}
        className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors
          ${
            mode === 'rest'
              ? 'bg-brand-500 text-white shadow-sm'
              : 'text-text-muted hover:text-text'
          }
          focus-visible:ring-2 focus-visible:ring-brand-500
          disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <Server className="h-3 w-3" />
        REST
      </button>
    </div>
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
        Math.min(textareaRef.current.scrollHeight, MAX_COMPOSER_HEIGHT) + 'px'
    }
  }

  const sendDisabled = disabled || !value.trim() || !canSend

  return (
    <div className="border-t border-border bg-surface shadow-lg">
      <div className="flex items-center justify-between px-4 pt-2">
        <ConnectionDot state={connectionState} />

        <div className="flex items-center gap-2">
          {mode === 'stream' && !disabled && (
            <span className="text-xs italic text-text-muted">
              quick-log actions require REST mode
            </span>
          )}
          <ModeToggle
            mode={mode}
            onToggle={onToggleMode}
            disabled={disabled}
          />
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-end gap-2 p-4 pt-2"
      >
        <div
          className="relative flex-1 rounded-xl border border-border bg-surface-alt
            transition-shadow
            focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30"
        >
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => handleInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              canSend ? 'Type a message\u2026' : 'Waiting for connection\u2026'
            }
            rows={1}
            disabled={disabled}
            className="w-full resize-none bg-transparent px-4 py-2.5 pr-12 text-sm text-text
              outline-none placeholder:text-text-muted
              disabled:cursor-not-allowed disabled:opacity-50"
          />

          {value.length > WARN_AT && (
            <span
              className={`pointer-events-none absolute bottom-2.5 right-3 text-xs
                ${charsLeft <= 20 ? 'font-semibold text-danger' : 'text-text-muted'}`}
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
          aria-label="Send message"
        >
          <Send className="h-5 w-5" />
        </Button>
      </form>
    </div>
  )
}
