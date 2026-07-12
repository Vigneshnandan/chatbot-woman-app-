import { useState, useRef, useEffect, useMemo } from 'react'
import { Button } from '../ui'
import { relativeTime } from '../../lib/utils'
import {
  Search, MessageSquare, Pencil, Trash2,
  Plus, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react'
import type { Conversation } from '../../types/chat'

type GroupLabel = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Previous 30 days' | 'Older'

const GROUP_ORDER: GroupLabel[] = [
  'Today',
  'Yesterday',
  'Previous 7 days',
  'Previous 30 days',
  'Older',
]

interface SidebarProps {
  conversations: Conversation[]
  activeId: string | null
  collapsed: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => Promise<void>
  onToggleCollapsed: () => void
  deletingId: string | null
  mobileOpen: boolean
  onCloseMobile: () => void
  loading?: boolean
}

function preview(content: string): string {
  const clean = content.replace(/\s+/g, ' ').trim()
  return clean.length > 50 ? clean.slice(0, 50) + '\u2026' : clean
}

function conversationTitle(conversation: Conversation): string {
  if (conversation.title) return conversation.title
  const msgs = conversation.messages
  if (msgs.length === 0) return 'New chat'
  const last = msgs[msgs.length - 1]
  return preview(last.content)
}

function getGroup(updatedAt: string): GroupLabel {
  const now = new Date()
  const date = new Date(updatedAt)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffDays = Math.floor(
    (today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24),
  )
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays <= 7) return 'Previous 7 days'
  if (diffDays <= 30) return 'Previous 30 days'
  return 'Older'
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>
  const escaped = escapeRegex(query.trim())
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.trim().toLowerCase()
          ? <mark key={i} className="rounded-sm bg-brand-200 px-0.5">{part}</mark>
          : part,
      )}
    </>
  )
}

function SidebarSkeleton() {
  return (
    <nav className="flex-1 overflow-y-auto p-4 space-y-4 animate-pulse">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-start gap-3 px-4 py-3">
          <div className="h-8 w-8 shrink-0 rounded-full bg-brand-200" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-3/4 rounded bg-brand-100" />
            <div className="h-2.5 w-1/3 rounded bg-brand-100" />
          </div>
        </div>
      ))}
    </nav>
  )
}

export function Sidebar({
  conversations,
  activeId,
  collapsed,
  onSelect,
  onNew,
  onDelete,
  onRename,
  onToggleCollapsed,
  deletingId,
  mobileOpen,
  onCloseMobile,
  loading = false,
}: SidebarProps) {
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editingId])

  const filtered = useMemo(
    () =>
      search.trim()
        ? conversations.filter((c) =>
            conversationTitle(c)
              .toLowerCase()
              .includes(search.toLowerCase()),
          )
        : conversations,
    [conversations, search],
  )

  const grouped = useMemo(() => {
    const map: Record<GroupLabel, Conversation[]> = {
      Today: [],
      Yesterday: [],
      'Previous 7 days': [],
      'Previous 30 days': [],
      Older: [],
    }
    for (const c of filtered) {
      map[getGroup(c.updatedAt)].push(c)
    }
    return map
  }, [filtered])

  function handleDelete(e: React.MouseEvent, id: string) {
    e.stopPropagation()
    if (!window.confirm('Delete this conversation?')) return
    onDelete(id)
  }

  function startEdit(e: React.MouseEvent, c: Conversation) {
    e.stopPropagation()
    setEditingId(c.id)
    setEditValue(conversationTitle(c))
  }

  async function saveEdit() {
    const id = editingId
    if (!id) return
    const trimmed = editValue.trim()
    if (!trimmed) {
      setEditingId(null)
      return
    }
    setEditingId(null)
    await onRename(id, trimmed)
  }

  function cancelEdit() {
    setEditingId(null)
    setEditValue('')
  }

  function handleSelect(id: string) {
    if (editingId) return
    onSelect(id)
    onCloseMobile()
  }

  // Collapsed rail on desktop
  if (collapsed) {
    return (
      <>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/30 lg:hidden"
            onClick={onCloseMobile}
          />
        )}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-14 flex-col items-center gap-2 border-r border-border bg-surface
            pt-3 transition-transform duration-200 lg:static lg:translate-x-0
            ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <button
            onClick={onToggleCollapsed}
            className="rounded-lg p-2 text-text-muted hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-5 w-5" />
          </button>

          <button
            onClick={onNew}
            className="rounded-lg p-2 text-primary hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label="New conversation"
          >
            <Plus className="h-5 w-5" />
          </button>
        </aside>
      </>
    )
  }

  const hasResults = filtered.length > 0

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-border bg-surface
          transition-transform duration-200 lg:static lg:translate-x-0
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Header with collapse toggle */}
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <button
            onClick={onToggleCollapsed}
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>

          <span className="text-sm font-semibold text-text">Conversations</span>

          <Button
            variant="primary"
            size="sm"
            className="ml-auto"
            onClick={onNew}
            aria-label="New conversation"
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        {/* Search */}
        <div className="border-b border-border px-3 py-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations\u2026"
              className="w-full rounded-lg border border-border bg-surface-alt py-1.5 pl-8 pr-3 text-sm text-text
                placeholder-text-muted outline-none transition-colors
                focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
          </div>
        </div>

        {/* Conversation list */}
        {loading ? (
          <SidebarSkeleton />
        ) : !hasResults ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <MessageSquare className="mb-3 h-10 w-10 text-brand-300" />
            {search.trim() ? (
              <>
                <p className="text-sm font-medium text-text">
                  No conversations match
                </p>
                <p className="mt-1 max-w-full truncate text-xs text-text-muted">
                  &lsquo;{search.trim()}&rsquo;
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-text">
                  No conversations yet
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Start a new chat to begin
                </p>
              </>
            )}
          </div>
        ) : (
          <nav className="flex-1 overflow-y-auto">
            {GROUP_ORDER.map((label) => {
              const group = grouped[label]
              if (group.length === 0) return null
              return (
                <div key={label}>
                  <div className="px-4 pb-0.5 pt-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                      {label}
                    </span>
                  </div>
                  {group.map((c) => (
                    <button
                      key={c.id}
                      className={`group flex w-full items-start gap-2 border-l-2 px-4 py-2.5 text-left transition-colors
                        hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500
                        ${
                          c.id === activeId
                            ? 'border-brand-500 bg-brand-50'
                            : 'border-transparent'
                        }`}
                      onClick={() => handleSelect(c.id)}
                    >
                      <div className="flex-1 min-w-0">
                        {editingId === c.id ? (
                          <input
                            ref={inputRef}
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit()
                              if (e.key === 'Escape') cancelEdit()
                            }}
                            onBlur={saveEdit}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full rounded border border-brand-500 bg-surface px-1.5 py-0.5 text-sm
                              font-medium text-text outline-none ring-1 ring-brand-500"
                          />
                        ) : (
                          <p className="truncate text-sm font-medium text-text">
                            {search.trim() ? (
                              <HighlightedText
                                text={conversationTitle(c)}
                                query={search.trim()}
                              />
                            ) : (
                              conversationTitle(c)
                            )}
                          </p>
                        )}
                        <p className="mt-0.5 text-xs text-text-muted">
                          {relativeTime(c.updatedAt)}
                        </p>
                      </div>

                      <div className="mt-0.5 flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          onClick={(e) => startEdit(e, c)}
                          className="rounded p-1 text-text-muted hover:text-primary hover:bg-surface-alt
                            focus-visible:ring-2 focus-visible:ring-brand-500"
                          aria-label="Rename conversation"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={(e) => handleDelete(e, c.id)}
                          disabled={deletingId === c.id}
                          className="rounded p-1 text-text-muted hover:bg-red-100 hover:text-danger
                            disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand-500"
                          aria-label="Delete conversation"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </button>
                  ))}
                </div>
              )
            })}
          </nav>
        )}
      </aside>
    </>
  )
}
