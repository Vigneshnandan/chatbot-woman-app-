import { Button } from './ui'

interface AITransparencyNoticeProps {
  open: boolean
  onAccept: () => void
  onDecline: () => void
}

export function AITransparencyNotice({
  open,
  onAccept,
  onDecline,
}: AITransparencyNoticeProps) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-brand-100">
          <svg
            className="h-5 w-5 text-brand-800"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path d="M10 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />
            <path
              fillRule="evenodd"
              d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0z"
              clipRule="evenodd"
            />
          </svg>
        </div>

        <h2 className="mb-2 text-lg font-semibold text-text">
          AI Transparency Notice
        </h2>

        <p className="mb-1 text-sm leading-relaxed text-text-muted">
          Conversations in this chat are processed by a third-party artificial
          intelligence provider to generate responses. Your messages may be
          transmitted to and processed by that provider solely for the purpose
          of delivering a reply.
        </p>

        <p className="mb-6 text-sm leading-relaxed text-text-muted">
          If you are not comfortable with this, you may decline to use the
          feature. No health or personal data is stored by the AI provider.
        </p>

        <div className="flex flex-col gap-2">
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={onAccept}
          >
            I Accept
          </Button>
          <Button
            variant="ghost"
            size="md"
            className="w-full text-text-muted"
            onClick={onDecline}
          >
            Decline and go back
          </Button>
        </div>
      </div>
    </div>
  )
}
