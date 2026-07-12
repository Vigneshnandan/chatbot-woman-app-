import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import { apiClient } from '../lib/api-client'
import { useAuth } from '../lib/auth-context'
import { useChatSocket } from '../hooks/useChatSocket'
import { Sidebar } from '../components/chat/Sidebar'
import { MessageBubble } from '../components/chat/MessageBubble'
import { MessageInput } from '../components/chat/MessageInput'
import { MedicalDisclaimerModal } from '../components/MedicalDisclaimerModal'
import { AITransparencyNotice } from '../components/AITransparencyNotice'
import { CommandPalette } from '../components/CommandPalette'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { Avatar, Spinner } from '../components/ui'
import { X, Menu, Download, MessageSquare, Send, ChevronDown } from 'lucide-react'
import Markdown from 'react-markdown'
import type {
  Conversation,
  ConfirmActionResponse,
  Message,
} from '../types/chat'

const CLUSTER_GAP_MS = 120_000

const mdComponents = {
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

function getClusterInfo(messages: Message[]) {
  const firstInCluster = new Set<number>()
  for (let i = 0; i < messages.length; i++) {
    if (i === 0) {
      firstInCluster.add(i)
    } else {
      const prev = messages[i - 1]
      const curr = messages[i]
      const diff = new Date(curr.createdAt).getTime() - new Date(prev.createdAt).getTime()
      if (curr.role !== prev.role || diff > CLUSTER_GAP_MS) {
        firstInCluster.add(i)
      }
    }
  }
  return firstInCluster
}

function msgVariants(reduce: boolean) {
  if (reduce) {
    return { hidden: { opacity: 1, y: 0 }, visible: { opacity: 1, y: 0 } }
  }
  return { hidden: { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0 } }
}

function SkeletonMessage() {
  return (
    <div className="flex gap-3 animate-pulse">
      <div className="h-8 w-8 shrink-0 rounded-full bg-brand-200" />
      <div className="flex-1 space-y-2.5">
        <div className="h-4 w-3/4 rounded-lg bg-brand-100" />
        <div className="h-4 w-1/2 rounded-lg bg-brand-100" />
        <div className="h-4 w-5/6 rounded-lg bg-brand-100" />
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
  const [failedMessages, setFailedMessages] = useState<Set<string>>(
    () => new Set(),
  )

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
  const scrollRef = useRef<HTMLDivElement>(null)
  const isNearBottomRef = useRef(true)
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const tempContentRef = useRef<Map<string, string>>(new Map())
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => sessionStorage.getItem('wc_sidebar_collapsed') === 'true',
  )
  const [connectionBanner, setConnectionBanner] = useState(false)
  const reduceMotion = useReducedMotion()

  const activeConversation =
    conversations.find((c) => c.id === activeId) ?? null

  // Dynamic document title
  useEffect(() => {
    if (activeConversation?.title) {
      document.title = `${activeConversation.title} — WomanApp Assistant`
    } else {
      document.title = 'WomanApp Assistant'
    }
  }, [activeConversation?.title])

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

  // Connection state → banner visibility
  useEffect(() => {
    setConnectionBanner(connectionState === 'reconnecting' || connectionState === 'offline')
  }, [connectionState])

  // Scroll tracking
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const handleScroll = () => {
      const threshold = 100
      const near = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
      if (near !== isNearBottomRef.current) {
        isNearBottomRef.current = near
        setShowScrollBtn(!near)
      }
    }
    el.addEventListener('scroll', handleScroll, { passive: true })
    return () => el.removeEventListener('scroll', handleScroll)
  }, [])

  // Auto-scroll when user is near bottom
  useEffect(() => {
    if (isNearBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [activeConversation?.messages, streamingContent])

  function scrollToBottom() {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth',
      })
    }
  }

  const handleMedicalAck = useCallback(() => {
    sessionStorage.setItem(MD_KEY, 'true')
    setShowMedical(false)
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

  const handleToggleCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      sessionStorage.setItem('wc_sidebar_collapsed', String(next))
      return next
    })
  }, [])

  // Global keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === 'k') {
        e.preventDefault()
        setCommandPaletteOpen(true)
        return
      }
      if (mod && e.key === 'n') {
        e.preventDefault()
        handleNew()
        return
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleNew])

  const handleRename = useCallback(
    async (id: string, title: string) => {
      setError(null)
      try {
        const updated = await apiClient<Conversation>(
          `/chatbot/conversations/${id}`,
          { method: 'PATCH', body: JSON.stringify({ title }) },
        )
        setConversations((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c)),
        )
      } catch {
        setError('Failed to rename conversation')
      }
    },
    [],
  )

  const handleDownload = useCallback(
    (conversation: Conversation) => {
      const { format } = new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
      const lines: string[] = [
        `# ${conversation.title || 'Conversation'}`,
        '',
        `_Started: ${format(new Date(conversation.createdAt))}_`,
        `_Last updated: ${format(new Date(conversation.updatedAt))}_`,
        '',
        '---',
        '',
      ]
      for (const msg of conversation.messages) {
        const role = msg.role === 'user' ? 'User' : 'Assistant'
        const time = format(new Date(msg.createdAt))
        lines.push(`### ${role} — ${time}`, '', msg.content, '', '---', '')
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${conversation.title || 'conversation'}.md`
      a.click()
      URL.revokeObjectURL(url)
    },
    [],
  )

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

  const doSend = useCallback(
    async (content: string, conversationId: string) => {
      setSending(true)
      try {
        const updated = await apiClient<Conversation>(
          `/chatbot/conversations/${conversationId}/messages`,
          { method: 'POST', body: JSON.stringify({ content }) },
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
        throw new Error('Failed to send message')
      } finally {
        setSending(false)
      }
    },
    [],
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

      const tempId = `temp-${Date.now()}`
      tempContentRef.current.set(tempId, content)

      const optimisticMsg: Message = {
        id: tempId,
        role: 'user',
        content,
        flagged: false,
        metadata: null,
        proposedAction: null,
        createdAt: new Date().toISOString(),
      }

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, messages: [...c.messages, optimisticMsg], updatedAt: new Date().toISOString() }
            : c,
        ),
      )

      try {
        await doSend(content, activeId)
      } catch {
        setFailedMessages((prev) => new Set(prev).add(tempId))
        toast.error('Message failed to send')
      }
    },
    [activeId, mode, socketRef, doSend],
  )

  const handleRetry = useCallback(
    async (tempId: string) => {
      const content = tempContentRef.current.get(tempId)
      if (!content) return

      setFailedMessages((prev) => {
        const next = new Set(prev)
        next.delete(tempId)
        return next
      })

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, messages: c.messages.filter((m) => m.id !== tempId) }
            : c,
        ),
      )

      setError(null)
      setSocketError(null)

      if (activeId) {
        try {
          await doSend(content, activeId)
        } catch {
          const newTempId = `temp-${Date.now()}`
          tempContentRef.current.set(newTempId, content)
          setFailedMessages((prev) => new Set(prev).add(newTempId))

          const optimisticMsg: Message = {
            id: newTempId,
            role: 'user',
            content,
            flagged: false,
            metadata: null,
            proposedAction: null,
            createdAt: new Date().toISOString(),
          }
          setConversations((prev) =>
            prev.map((c) =>
              c.id === activeId
                ? { ...c, messages: [...c.messages, optimisticMsg] }
                : c,
            ),
          )
          toast.error('Message failed to send')
        }
      }
    },
    [activeId, doSend],
  )

  const handleConfirmReject = useCallback(
    (messageId: string, res: ConfirmActionResponse) => {
      setResolvedActions((prev) => ({ ...prev, [messageId]: res }))
    },
    [],
  )

  const handleRegenerate = useCallback(
    async (conversationId: string) => {
      setError(null)
      setSending(true)
      try {
        const updated = await apiClient<Conversation>(
          `/chatbot/conversations/${conversationId}/regenerate`,
          { method: 'POST' },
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
        setError('Failed to regenerate response')
      } finally {
        setSending(false)
      }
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
        toast('Response reported')
      } catch {
        toast.error('Failed to report response')
      }
    },
    [flaggedMessages],
  )

  // AI declined screen
  if (aiDeclined) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-alt p-4">
        <div className="max-w-sm text-center">
          <X className="mx-auto mb-4 h-12 w-12 text-brand-300" />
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

      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        conversations={conversations}
        onSelectConversation={(id) => {
          handleSelect(id)
          setCommandPaletteOpen(false)
        }}
        onNewConversation={() => {
          handleNew()
          setCommandPaletteOpen(false)
        }}
        onToggleSidebar={handleToggleCollapsed}
      />

       <Sidebar
        conversations={conversations}
        activeId={activeId}
        collapsed={sidebarCollapsed}
        onSelect={handleSelect}
        onNew={handleNew}
        onDelete={handleDelete}
        onRename={handleRename}
        onToggleCollapsed={handleToggleCollapsed}
        deletingId={deletingId}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        loading={loading}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-alt lg:hidden focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label="Open sidebar"
          >
            <Menu className="h-6 w-6" />
          </button>

          <h1 className="text-lg font-semibold text-text">Chat</h1>

          {activeConversation && activeConversation.messages.length > 0 && (
            <button
              onClick={() => handleDownload(activeConversation)}
              className="ml-auto rounded-lg p-1.5 text-text-muted hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label="Download conversation"
            >
              <Download className="h-5 w-5" />
            </button>
          )}
        </header>

        {/* Reconnection banner */}
        {connectionBanner && (
          <div role="alert" className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-800">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
            </span>
            Connection lost — reconnecting...
          </div>
        )}

        <div className="border-b border-border bg-surface-alt/50 px-4 py-1 text-center text-xs text-text-muted">
          AI-generated information, not medical advice
        </div>

        {error && (
          <div role="alert" className="mx-4 mt-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-1 flex-col gap-5 p-4">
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
          <div className="flex flex-1 flex-col min-h-0 relative">
            <div
              ref={scrollRef}
              role="log"
              aria-live="polite"
              aria-label="Chat messages"
              className="flex-1 overflow-y-auto px-4 py-4"
            >
              {!activeConversation ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <MessageSquare className="mb-4 h-14 w-14 text-brand-200" />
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
                  <Send className="mb-4 h-14 w-14 text-brand-200" />
                  <p className="text-lg font-semibold text-brand-800">
                    No messages yet
                  </p>
                  <p className="mt-1 text-sm text-text-muted">
                    Send a message to begin the conversation
                  </p>
                </div>
              ) : (() => {
                const msgs = activeConversation.messages
                const lastAssistantId = [...msgs]
                  .reverse()
                  .find((m) => m.role === 'assistant')?.id
                const firstInCluster = getClusterInfo(msgs)

                return (
                  <AnimatePresence initial={false}>
                    {msgs.map((msg, idx) => {
                      const isFirst = firstInCluster.has(idx)
                      return (
                        <motion.div
                          key={msg.id}
                          variants={msgVariants(reduceMotion)}
                          initial="hidden"
                          animate="visible"
                          transition={reduceMotion ? { duration: 0 } : { duration: 0.15, ease: 'easeOut' }}
                          className={idx > 0 ? (isFirst ? 'mt-4' : 'mt-1') : ''}
                        >
                          <MessageBubble
                            message={msg}
                            isFirstInCluster={isFirst}
                            actionStatus={
                              msg.proposedAction
                                ? resolvedActions[msg.id] ?? null
                                : null
                            }
                            isFlagged={flaggedMessages.has(msg.id)}
                            isFailed={failedMessages.has(msg.id)}
                            isLastAssistant={msg.id === lastAssistantId}
                            onConfirmReject={handleConfirmReject}
                            onFlag={handleFlag}
                            onRetry={handleRetry}
                            onRegenerate={
                              msg.role === 'assistant' && msg.id === lastAssistantId
                                ? () => handleRegenerate(activeId!)
                                : undefined
                            }
                            onError={(msg) => toast.error(msg)}
                          />
                        </motion.div>
                      )
                    })}

                    {isStreaming && (
                      <motion.div
                        key={`streaming-${activeId}`}
                        variants={msgVariants(reduceMotion)}
                        initial="hidden"
                        animate="visible"
                        transition={reduceMotion ? { duration: 0 } : { duration: 0.15, ease: 'easeOut' }}
                        className="mt-4"
                      >
                        <div className="flex gap-3">
                          <Avatar size="sm" initials="AI" alt="Assistant" />
                          <div
                            className="max-w-[75%] min-w-0 rounded-2xl rounded-tl-md
                              border border-border bg-surface px-4 py-2.5 text-text"
                          >
                            <div className="inline">
                              <Markdown components={mdComponents}>
                                {streamingContent}
                              </Markdown>
                              <span className="inline-block h-4 w-0.5 animate-blink bg-primary ml-0.5" />
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                )
              })()}

              {socketError && !isStreaming && (
                <div className="mt-4 flex gap-3" role="alert">
                  <Avatar size="sm" initials="AI" alt="Assistant" />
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
                <div className="mt-4 flex items-center gap-2 text-text-muted">
                  <Spinner size="sm" />
                  <span className="text-sm">
                    Assistant is typing\u2026
                  </span>
                </div>
              )}
            </div>

            {showScrollBtn && (
              <button
                onClick={scrollToBottom}
                className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full
                  border border-border bg-surface p-2 text-text-muted shadow-lg
                  transition-colors hover:text-text focus-visible:ring-2 focus-visible:ring-brand-500"
                aria-label="Scroll to bottom"
              >
                <ChevronDown className="h-5 w-5" />
              </button>
            )}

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
    </div>
  )
}
