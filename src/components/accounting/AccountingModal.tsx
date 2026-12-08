import React, { useEffect } from 'react'
import { X, Wallet } from 'lucide-react'
import clsx from 'clsx'

interface AccountingModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  footer?: React.ReactNode
  children: React.ReactNode
}

export default function AccountingModal({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
}: AccountingModalProps) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="accounting-modal-root fixed inset-0 z-50 flex items-center justify-center sm:p-4 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="accounting-modal-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#10152D]/60 backdrop-blur-[3px] transition-opacity duration-200 print:hidden"
        onClick={onClose}
      />

      {/* Modal Container (~1180px max-w, 90vh max-h on desktop, full screen on mobile) */}
      <div
        id="printable-accounting"
        className={clsx(
          'relative z-10 w-full max-w-[1180px] h-[100dvh] sm:h-auto sm:max-h-[90vh]',
          'bg-[#F4F6FC] sm:rounded-[18px] shadow-[0_24px_60px_-15px_rgba(16,21,45,0.35)]',
          'border border-[#E7EAF3] flex flex-col overflow-hidden animate-modal-in'
        )}
      >
        {/* Clean White Modal Header */}
        <div className="bg-white border-b border-[#E7EAF3] px-5 sm:px-7 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] text-white flex items-center justify-center shadow-sm shadow-[#635BFF]/25 shrink-0">
              <Wallet size={19} />
            </div>
            <div className="min-w-0">
              <h2
                id="accounting-modal-title"
                className="text-base sm:text-lg font-extrabold text-[#151A35] tracking-tight truncate"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-[#78819B] truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Modalni yopish"
            className="w-9 h-9 rounded-xl border border-[#E7EAF3] bg-[#F4F6FC]/60 hover:bg-[#E7EAF3]/80 text-[#78819B] hover:text-[#151A35] flex items-center justify-center transition-colors shrink-0 focus:outline-none focus:ring-2 focus:ring-[#635BFF]/30"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5 sm:py-6 space-y-5">
          {children}
        </div>

        {/* Optional Modal Footer */}
        {footer && (
          <div className="bg-white border-t border-[#E7EAF3] px-5 sm:px-7 py-3.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
