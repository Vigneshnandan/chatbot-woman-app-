import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { apiClient } from '../../lib/api-client'
import { Button } from '../ui'
import { Check } from 'lucide-react'
import { useReducedMotion } from '../../hooks/useReducedMotion'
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
  const reduceMotion = useReducedMotion()
  const mInit = reduceMotion ? false : { opacity: 0, scale: 0.95 }
  const mAnim = reduceMotion ? {} : { opacity: 1, scale: 1 }
  const mTrans = reduceMotion
    ? { duration: 0 }
    : { duration: 0.15, ease: 'easeOut' as const }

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
    <div className="mt-1.5 rounded-xl border border-brand-200 bg-brand-50/50 p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-text">{summary}</p>

      <div className="mb-3 space-y-1 text-xs text-text-muted">
        {Object.entries(arguments_).map(([key, val]) => (
          <div key={key} className="flex gap-2">
            <span className="shrink-0 font-medium">{formatKey(key)}:</span>
            <span>{formatValue(val)}</span>
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {resolved ? (
          <motion.div
            key="resolved"
            initial={mInit}
            animate={mAnim}
            transition={mTrans}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.95 }}
          >
            <div className="flex items-center gap-1.5 text-sm font-medium">
              {resolved.status === 'confirmed' ? (
                <>
                  <Check className="h-4 w-4 text-green-600" />
                  <span className="text-green-700">Logged</span>
                </>
              ) : (
                <span className="text-text-muted">Dismissed</span>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="pending"
            initial={mInit}
            animate={mAnim}
            transition={mTrans}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.95 }}
          >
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
