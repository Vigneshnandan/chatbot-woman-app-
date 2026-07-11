import { Button } from '../ui'
import { relativeTime } from '../../lib/utils'
import type { Conversation } from '../../types/chat'

interface SidebarProps {
  conversations: Conversation[]
  activeId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  deletingId: string | null
  mobileOpen: boolean
  onCloseMobile: () => void
  loading?: boolean
}

function preview(content: string): string {
  const clean = content.replace(/\s+/g, ' ').trim()
  return clean.length > 50 ? clean.slice(0, 50) + '\u2026' : clean
}

function lastMessage(conversation: Conversation): string {
  const msgs = conversation.messages
  if (msgs.length === 0) return 'No messages'
  const last = msgs[msgs.length - 1]
  return preview(last.content)
}

function SkeletonLine({ width }: { width: string }) {
  return (
    <div
      className={`h-3 animate-pulse rounded bg-brand-100`}
      style={{ width }}
    />
  )
}

function SidebarSkeleton() {
  return (
    <nav className="flex-1 overflow-y-auto p-4 space-y-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="space-y-2">
          <SkeletonLine width="85%" />
          <SkeletonLine width="40%" />
        </div>
      ))}
    </nav>
  )
}

export function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  deletingId,
  mobileOpen,
  onCloseMobile,
  loading = false,
}: SidebarProps) {
  function handleDelete(e: React.MouseEvent, id: string) {
    e.stopPropagation()
    if (!window.confirm('Delete this conversation?')) return
    onDelete(id)
  }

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
        <div className="border-b border-border p-3">
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            onClick={onNew}
          >
            + New conversation
          </Button>
        </div>

        {loading ? (
          <SidebarSkeleton />
        ) : (
          <nav className="flex-1 overflow-y-auto">
            {conversations.length === 0 && (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <svg
                  className="mb-3 h-10 w-10 text-brand-300"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 0 1-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zm-4 0H9v2h2V9z"
                    clipRule="evenodd"
                  />
                </svg>
                <p className="text-sm font-medium text-brand-800">
                  No conversations yet
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Start a new chat to begin
                </p>
              </div>
            )}

            {conversations.map((c) => (
              <button
                key={c.id}
                className={`group flex w-full items-start gap-2 border-b border-border px-4 py-3 text-left transition-colors
                  hover:bg-surface-alt
                  ${c.id === activeId ? 'bg-brand-50' : ''}`}
                onClick={() => {
                  onSelect(c.id)
                  onCloseMobile()
                }}
              >
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-medium text-text">
                    {lastMessage(c)}
                  </p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {relativeTime(c.updatedAt)}
                  </p>
                </div>

                <button
                  onClick={(e) => handleDelete(e, c.id)}
                  disabled={deletingId === c.id}
                  className="mt-0.5 shrink-0 rounded p-1 text-text-muted opacity-0 transition-opacity
                    hover:bg-red-100 hover:text-danger group-hover:opacity-100
                    disabled:opacity-50"
                  aria-label="Delete conversation"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-4 w-4"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M9 2a1 1 0 0 0-.894.553L7.382 4H4a1 1 0 0 0 0 2v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6a1 1 0 1 0 0-2h-3.382l-.724-1.447A1 1 0 0 0 11 2H9zM7 8a1 1 0 0 1 2 0v6a1 1 0 1 1-2 0V8zm5-1a1 1 0 0 0-1 1v6a1 1 0 1 0 2 0V8a1 1 0 0 0-1-1z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              </button>
            ))}
          </nav>
        )}
      </aside>
    </>
  )
}
