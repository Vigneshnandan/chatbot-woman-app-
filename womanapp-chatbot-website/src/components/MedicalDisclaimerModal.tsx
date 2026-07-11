import { Button } from './ui'

interface MedicalDisclaimerModalProps {
  open: boolean
  onAcknowledge: () => void
}

export function MedicalDisclaimerModal({
  open,
  onAcknowledge,
}: MedicalDisclaimerModalProps) {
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
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0zM9 9a1 1 0 0 0 0 2v3a1 1 0 0 0 1 1h1a1 1 0 0 0 0-2v-3a1 1 0 0 0-1-1H9z"
              clipRule="evenodd"
            />
          </svg>
        </div>

        <h2 className="mb-2 text-lg font-semibold text-text">
          Medical Disclaimer
        </h2>

        <p className="mb-1 text-sm leading-relaxed text-text-muted">
          The information provided by this chatbot is for general informational
          purposes only. It is not a substitute for professional medical
          advice, diagnosis, or treatment.
        </p>

        <p className="mb-6 text-sm leading-relaxed text-text-muted">
          Always seek the advice of your physician or another qualified health
          provider with any questions you may have regarding a medical
          condition. Never disregard professional medical advice or delay in
          seeking it because of something you read here.
        </p>

        <Button
          variant="primary"
          size="md"
          className="w-full"
          onClick={onAcknowledge}
        >
          I Understand
        </Button>
      </div>
    </div>
  )
}
