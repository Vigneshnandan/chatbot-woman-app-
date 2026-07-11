import { useState } from 'react'
import { apiClient } from '../../lib/api-client'
import { Button } from '../ui'
import type { ConfirmActionResponse } from '../../types/chat'

interface ProposedActionCardProps {
  messageId: string
  arguments_: Record<string, unknown>
  summary: string
  resolved: ConfirmActionResponse | null
  onResolved: (messageId: string, response: ConfirmActionResponse) => void
  onError: (msg: string) => void
}

function formatKey(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim()
}

function formatValue(val: unknown): string {
  if (val === null || val === undefined) return '\u2014'
  if (typeof val === 'boolean') return val ? 'Yes' : 'No'
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val)
    } catch {
      return String(val)
    }
  }
  return String(val)
}

export function ProposedActionCard({
  messageId,
  arguments_,
  summary,
  resolved,
  onResolved,
  onError,
}: ProposedActionCardProps) {
  const [acting, setActing] = useState(false)

  async function handleConfirm() {
    setActing(true)
    try {
      const res = await apiClient<ConfirmActionResponse>(
        `/chatbot/messages/${messageId}/confirm-action`,
        { method: 'POST' },
      )
      onResolved(messageId, res)
    } catch {
      onError('Failed to confirm action')
    } finally {
      setActing(false)
    }
  }

  async function handleReject() {
    setActing(true)
    try {
      const res = await apiClient<ConfirmActionResponse>(
        `/chatbot/messages/${messageId}/reject-action`,
        { method: 'POST' },
      )
      onResolved(messageId, res)
    } catch {
      onError('Failed to reject action')
    } finally {
      setActing(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/50 p-4">
      <p className="mb-2 text-sm font-semibold text-text">{summary}</p>

      <div className="mb-3 space-y-1 text-xs text-text-muted">
        {Object.entries(arguments_).map(([key, val]) => (
          <div key={key} className="flex gap-2">
            <span className="shrink-0 font-medium">{formatKey(key)}:</span>
            <span>{formatValue(val)}</span>
          </div>
        ))}
      </div>

      {resolved ? (
        <div className="flex items-center gap-1.5 text-sm font-medium">
          {resolved.status === 'confirmed' ? (
            <>
              <svg
                className="h-4 w-4 text-green-600"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 0 1 0 1.414l-8 8a1 1 0 0 1-1.414 0l-4-4a1 1 0 0 1 1.414-1.414L8 12.586l7.293-7.293a1 1 0 0 1 1.414 0z"
                  clipRule="evenodd"
                />
              </svg>
              <span className="text-green-700">Logged</span>
            </>
          ) : (
            <span className="text-text-muted">Dismissed</span>
          )}
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={handleConfirm}
            loading={acting}
          >
            Confirm
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleReject}
            disabled={acting}
          >
            Reject
          </Button>
        </div>
      )}
    </div>
  )
}
