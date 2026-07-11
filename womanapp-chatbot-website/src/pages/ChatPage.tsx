import { useState, useEffect, useCallback, useRef } from 'react'
import { apiClient } from '../lib/api-client'
import { useAuth } from '../lib/auth-context'
import { useChatSocket } from '../hooks/useChatSocket'
import { Sidebar } from '../components/chat/Sidebar'
import { MessageBubble } from '../components/chat/MessageBubble'
import { MessageInput } from '../components/chat/MessageInput'
import { MedicalDisclaimerModal } from '../components/MedicalDisclaimerModal'
import { AITransparencyNotice } from '../components/AITransparencyNotice'
import { Spinner, Avatar } from '../components/ui'
import { Toast } from '../components/Toast'
import type {
  Conversation,
  ConfirmActionResponse,
  Message,
} from '../types/chat'

const MD_KEY = 'wc_medical_disclaimer_seen'
const AI_KEY = 'wc_ai_transparency'

function getNoticesState() {
  const md = sessionStorage.getItem(MD_KEY) === 'true'
  const ai = sessionStorage.getItem(AI_KEY)
  return {
    medicalSeen: md,
    aiAccepted: ai === 'accepted',
    aiDeclined: ai === 'declined',
  }
}

function SkeletonMessage() {
  return (
    <div className="flex gap-3 animate-pulse">
      <div className="h-8 w-8 shrink-0 rounded-full bg-brand-100" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-3/4 rounded bg-brand-100" />
        <div className="h-4 w-1/2 rounded bg-brand-100" />
      </div>
    </div>
  )
}

export function ChatPage() {
  const { accessToken } = useAuth()
  const { socketRef, connectionState } = useChatSocket(accessToken)

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resolvedActions, setResolvedActions] = useState<
    Record<string, ConfirmActionResponse>
  >({})
  const [flaggedMessages, setFlaggedMessages] = useState<Set<string>>(
    () => new Set(),
  )
  const [toast, setToast] = useState<string | null>(null)

  const [mode, setMode] = useState<'rest' | 'stream'>('stream')
  const [isStreaming, setIsStreaming] = useState(false)
  const [streamingContent, setStreamingContent] = useState('')
  const [socketError, setSocketError] = useState<{
    code: string
    message: string
  } | null>(null)

  const [showMedical, setShowMedical] = useState(false)
  const [showAI, setShowAI] = useState(false)
  const [aiDeclined, setAiDeclined] = useState(false)

  const streamingContentRef = useRef('')

  // Initialize notice states on mount
  useEffect(() => {
    const state = getNoticesState()
    if (!state.medicalSeen) {
      setShowMedical(true)
    } else if (!state.aiAccepted && !state.aiDeclined) {
      setShowAI(true)
    } else if (state.aiDeclined) {
      setAiDeclined(true)
    }
  }, [])

  // Refetch conversations
  const refetchConversations = useCallback(async () => {
    try {
      const list = await apiClient<Conversation[]>('/chatbot/conversations')
      setConversations(list)
      if (list.length > 0 && !activeId) {
        setActiveId(list[0].id)
      }
    } catch {
      // silent
    }
  }, [activeId])

  // Initial load
  useEffect(() => {
    refetchConversations().finally(() => setLoading(false))
  }, [refetchConversations])

  // Socket event handlers
  useEffect(() => {
    const socket = socketRef.current
    if (!socket) return

    const onToken = (data: { text: string }) => {
      streamingContentRef.current += data.text
      setStreamingContent(streamingContentRef.current)
    }

    const onDone = () => {
      setIsStreaming(false)
      streamingContentRef.current = ''
      setStreamingContent('')
      setSocketError(null)
      refetchConversations()
    }

    const onErrorEvent = (data: { code: string; message: string }) => {
      setSocketError(data)
      setIsStreaming(false)
    }

    socket.on('chatbot:token', onToken)
    socket.on('chatbot:done', onDone)
    socket.on('error', onErrorEvent)

    return () => {
      socket.off('chatbot:token', onToken)
      socket.off('chatbot:done', onDone)
      socket.off('error', onErrorEvent)
    }
  }, [socketRef.current, refetchConversations])

  const activeConversation =
    conversations.find((c) => c.id === activeId) ?? null

  const handleMedicalAck = useCallback(() => {
    sessionStorage.setItem(MD_KEY, 'true')
    setShowMedical(false)
    // Show AI notice next
    const state = getNoticesState()
    if (!state.aiAccepted && !state.aiDeclined) {
      setShowAI(true)
    }
  }, [])

  const handleAIAccept = useCallback(() => {
    sessionStorage.setItem(AI_KEY, 'accepted')
    setShowAI(false)
  }, [])

  const handleAIDecline = useCallback(() => {
    sessionStorage.setItem(AI_KEY, 'declined')
    setShowAI(false)
    setAiDeclined(true)
  }, [])

  const handleNew = useCallback(async () => {
    setError(null)
    try {
      const created = await apiClient<Conversation>('/chatbot/conversations', {
        method: 'POST',
        body: JSON.stringify({}),
      })
      setConversations((prev) => [...prev, created])
      setActiveId(created.id)
    } catch {
      setError('Failed to create conversation')
    }
  }, [])

  const handleSelect = useCallback((id: string) => {
    setActiveId(id)
    setError(null)
  }, [])

  const handleDelete = useCallback(
    async (id: string) => {
      setDeletingId(id)
      setError(null)
      try {
        await apiClient<void>(`/chatbot/conversations/${id}`, {
          method: 'DELETE',
        })
        setConversations((prev) => prev.filter((c) => c.id !== id))
        if (activeId === id) {
          setActiveId(null)
        }
      } catch {
        setError('Failed to delete conversation')
      } finally {
        setDeletingId(null)
      }
    },
    [activeId],
  )

  const handleSend = useCallback(
    async (content: string) => {
      setError(null)
      setSocketError(null)

      if (mode === 'stream') {
        let convId = activeId
        if (!convId) {
          try {
            const created = await apiClient<Conversation>(
              '/chatbot/conversations',
              { method: 'POST', body: JSON.stringify({}) },
            )
            setConversations((prev) => [...prev, created])
            setActiveId(created.id)
            convId = created.id
          } catch {
            setError('Failed to create conversation')
            return
          }
        }

        const socket = socketRef.current
        if (!socket || !socket.connected) {
          setError('Not connected to chat server')
          return
        }

        const optimisticUser: Message = {
          id: `user-${Date.now()}`,
          role: 'user',
          content,
          flagged: false,
          metadata: null,
          proposedAction: null,
          createdAt: new Date().toISOString(),
        }

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: [...c.messages, optimisticUser],
                  updatedAt: new Date().toISOString(),
                }
              : c,
          ),
        )

        streamingContentRef.current = ''
        setIsStreaming(true)
        setStreamingContent('')

        socket.emit('sendMessage', { conversationId: convId, content })
        return
      }

      if (!activeId) {
        try {
          const created = await apiClient<Conversation>(
            '/chatbot/conversations',
            {
              method: 'POST',
              body: JSON.stringify({ initialMessage: content }),
            },
          )
          setConversations((prev) =>
            prev
              .filter((c) => c.id !== created.id)
              .concat(created)
              .sort(
                (a, b) =>
                  new Date(b.updatedAt).getTime() -
                  new Date(a.updatedAt).getTime(),
              ),
          )
          setActiveId(created.id)
        } catch {
          setError('Failed to send message')
        }
        return
      }

      setSending(true)
      try {
        const updated = await apiClient<Conversation>(
          `/chatbot/conversations/${activeId}/messages`,
          {
            method: 'POST',
            body: JSON.stringify({ content }),
          },
        )
        setConversations((prev) =>
          prev
            .map((c) => (c.id === updated.id ? updated : c))
            .sort(
              (a, b) =>
                new Date(b.updatedAt).getTime() -
                new Date(a.updatedAt).getTime(),
            ),
        )
      } catch {
        setError('Failed to send message')
      } finally {
        setSending(false)
      }
    },
    [activeId, mode, socketRef],
  )

  const handleConfirmReject = useCallback(
    (messageId: string, res: ConfirmActionResponse) => {
      setResolvedActions((prev) => ({ ...prev, [messageId]: res }))
    },
    [],
  )

  const handleFlag = useCallback(
    async (messageId: string) => {
      if (flaggedMessages.has(messageId)) return
      try {
        await apiClient<void>(`/chatbot/messages/${messageId}/flag`, {
          method: 'PATCH',
        })
        setFlaggedMessages((prev) => {
          const next = new Set(prev)
          next.add(messageId)
          return next
        })
        setToast('Response reported')
      } catch {
        setError('Failed to flag message')
      }
    },
    [flaggedMessages],
  )

  // AI declined screen
  if (aiDeclined) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-alt p-4">
        <div className="max-w-sm text-center">
          <svg
            className="mx-auto mb-4 h-12 w-12 text-brand-300"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M4.293 4.293a1 1 0 0 1 1.414 0L10 8.586l4.293-4.293a1 1 0 1 1 1.414 1.414L11.414 10l4.293 4.293a1 1 0 0 1-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 0 1-1.414-1.414L8.586 10 4.293 5.707a1 1 0 0 1 0-1.414z"
              clipRule="evenodd"
            />
          </svg>
          <h2 className="mb-2 text-lg font-semibold text-text">
            Feature Declined
          </h2>
          <p className="text-sm text-text-muted">
            {document.referrer
              ? 'Redirecting\u2026'
              : 'You can close this tab.'}
          </p>
        </div>
      </div>
    )
  }

  const modalsBlocked = showMedical || showAI

  return (
    <div className="flex h-screen bg-surface-alt">
      <MedicalDisclaimerModal
        open={showMedical}
        onAcknowledge={handleMedicalAck}
      />

      <AITransparencyNotice
        open={showAI}
        onAccept={handleAIAccept}
        onDecline={handleAIDecline}
      />

      <Sidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={handleSelect}
        onNew={handleNew}
        onDelete={handleDelete}
        deletingId={deletingId}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        loading={loading}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-alt lg:hidden"
            aria-label="Open sidebar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>

          <h1 className="text-lg font-semibold text-text">Chat</h1>
        </header>

        {error && (
          <div className="mx-4 mt-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-1 flex-col gap-4 p-4">
            <SkeletonMessage />
            <SkeletonMessage />
            <SkeletonMessage />
          </div>
        ) : modalsBlocked ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-sm text-text-muted">
              Please review the notices above to continue
            </p>
          </div>
        ) : (
          <div className="flex flex-1 flex-col min-h-0">
            <div className="flex-1 overflow-y-auto space-y-4 px-4 py-4">
              {!activeConversation ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <svg
                    className="mb-4 h-14 w-14 text-brand-200"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 0 1-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zm-4 0H9v2h2V9z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <p className="text-lg font-semibold text-brand-800">
                    Select a conversation
                  </p>
                  <p className="mt-1 text-sm text-text-muted">
                    Choose from the sidebar or start a new one
                  </p>
                </div>
              ) : activeConversation.messages.length === 0 &&
                !isStreaming ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <svg
                    className="mb-4 h-14 w-14 text-brand-200"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path d="M17.924 2.617a.997.997 0 0 0-.215-.322l-.004-.004a.997.997 0 0 0-.322-.215c-.13-.054-.275-.076-.425-.076H3.042a1 1 0 0 0-1 1v12c0 .552.448 1 1 1h5.045l1.701 1.7a1 1 0 0 0 1.414 0l1.701-1.7h5.045a1 1 0 0 0 1-1v-12c0-.15-.022-.295-.076-.425a.997.997 0 0 0-.216-.324z" />
                  </svg>
                  <p className="text-lg font-semibold text-brand-800">
                    No messages yet
                  </p>
                  <p className="mt-1 text-sm text-text-muted">
                    Send a message to begin the conversation
                  </p>
                </div>
              ) : (
                activeConversation.messages.map((msg) => (
                  <div key={msg.id} className="group">
                    <MessageBubble
                      message={msg}
                      actionStatus={
                        msg.proposedAction
                          ? resolvedActions[msg.id] ?? null
                          : null
                      }
                      isFlagged={
                        msg.flagged || flaggedMessages.has(msg.id)
                      }
                      onConfirmReject={handleConfirmReject}
                      onFlag={handleFlag}
                      onError={setError}
                    />
                  </div>
                ))
              )}

              {isStreaming && (
                <div className="flex gap-3">
                  <Avatar size="sm" initials="AI" />
                  <div
                    className="max-w-[75%] min-w-0 rounded-2xl rounded-tl-md
                      border border-border bg-surface px-4 py-2.5 text-text"
                  >
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">
                      {streamingContent}
                      <span className="inline-block h-4 w-1.5 animate-pulse bg-primary ml-0.5 rounded-sm" />
                    </p>
                  </div>
                </div>
              )}

              {socketError && !isStreaming && (
                <div className="flex gap-3">
                  <Avatar size="sm" initials="AI" />
                  <div
                    className="max-w-[75%] min-w-0 rounded-2xl rounded-tl-md
                      border border-danger/30 bg-red-50 px-4 py-2.5"
                  >
                    <p className="text-sm font-medium text-danger">
                      {socketError.message}
                    </p>
                    <p className="mt-0.5 text-xs text-danger/60">
                      {socketError.code}
                    </p>
                  </div>
                </div>
              )}

              {sending && !isStreaming && (
                <div className="flex items-center gap-2 text-text-muted">
                  <Spinner size="sm" />
                  <span className="text-sm">
                    Assistant is typing\u2026
                  </span>
                </div>
              )}
            </div>

            <MessageInput
              onSend={handleSend}
              disabled={sending || isStreaming}
              connectionState={connectionState}
              mode={mode}
              onToggleMode={() =>
                setMode((m) => (m === 'rest' ? 'stream' : 'rest'))
              }
            />
          </div>
        )}
      </div>

      <Toast
        message={toast ?? ''}
        visible={toast !== null}
        onClose={() => setToast(null)}
      />
    </div>
  )
}
