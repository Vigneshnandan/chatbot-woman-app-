import { Command } from 'cmdk'
import { Plus, Search, PanelLeftClose, MessageSquare } from 'lucide-react'
import { relativeTime } from '../lib/utils'
import type { Conversation } from '../types/chat'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  conversations: Conversation[]
  onSelectConversation: (id: string) => void
  onNewConversation: () => void
  onToggleSidebar: () => void
}

function conversationTitle(c: Conversation): string {
  if (c.title) return c.title
  const msgs = c.messages
  if (msgs.length === 0) return 'New chat'
  const last = msgs[msgs.length - 1]
  const clean = last.content.replace(/\s+/g, ' ').trim()
  return clean.length > 60 ? clean.slice(0, 60) + '\u2026' : clean
}

export function CommandPalette({
  open,
  onOpenChange,
  conversations,
  onSelectConversation,
  onNewConversation,
  onToggleSidebar,
}: CommandPaletteProps) {
  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
    >
      <div className="fixed inset-0 z-50">
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm"
          onClick={() => onOpenChange(false)}
        />
        <div className="fixed left-1/2 top-[15%] w-full max-w-lg -translate-x-1/2">
          <div
            className="overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center border-b border-border px-3">
              <Search className="mr-2 h-4 w-4 shrink-0 text-text-muted" />
              <Command.Input
                placeholder="Search conversations or run a command\u2026"
                className="w-full bg-transparent py-3 text-sm text-text outline-none
                  placeholder:text-text-muted"
              />
            </div>

            <Command.List className="max-h-72 overflow-y-auto p-1.5">
              <Command.Empty className="py-8 text-center text-sm text-text-muted">
                No results found.
              </Command.Empty>

              <Command.Group heading="Quick actions">
                <Command.Item
                  onSelect={onNewConversation}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-text
                    data-[selected=true]:bg-brand-50 data-[selected=true]:text-brand-800"
                >
                  <Plus className="h-4 w-4 text-text-muted" />
                  New conversation
                  <span className="ml-auto text-xs text-text-muted">⌘N</span>
                </Command.Item>

                <Command.Item
                  onSelect={() => {
                    onToggleSidebar()
                    onOpenChange(false)
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-text
                    data-[selected=true]:bg-brand-50 data-[selected=true]:text-brand-800"
                >
                  <PanelLeftClose className="h-4 w-4 text-text-muted" />
                  Toggle sidebar
                  <span className="ml-auto text-xs text-text-muted">⌘B</span>
                </Command.Item>
              </Command.Group>

              {conversations.length > 0 && (
                <Command.Group heading="Conversations">
                  {conversations.map((c) => (
                    <Command.Item
                      key={c.id}
                      onSelect={() => onSelectConversation(c.id)}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-text
                        data-[selected=true]:bg-brand-50 data-[selected=true]:text-brand-800"
                    >
                      <MessageSquare className="h-4 w-4 shrink-0 text-text-muted" />
                      <div className="flex-1 min-w-0">
                        <p className="truncate font-medium">
                          {conversationTitle(c)}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-text-muted">
                        {relativeTime(c.updatedAt)}
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </div>
        </div>
      </div>
    </Command.Dialog>
  )
}
