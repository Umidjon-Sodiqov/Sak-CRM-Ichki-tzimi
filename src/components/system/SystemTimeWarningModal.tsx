import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Info,
  Laptop,
  Lock,
  RefreshCw,
  Send,
  Settings,
  WifiOff,
} from 'lucide-react'
import {
  formatDriftSummaryUz,
  type SystemTimeValidationResult,
} from '../../lib/systemTimeValidation'

interface SystemTimeWarningModalProps {
  validation: SystemTimeValidationResult
  checking: boolean
  onRecheck: () => Promise<SystemTimeValidationResult>
}

function detectPlatform(): 'windows' | 'macos' | 'other' {
  if (typeof navigator === 'undefined') return 'other'
  const ua = `${navigator.userAgent || ''} ${navigator.platform || ''}`.toLowerCase()
  if (ua.includes('win')) return 'windows'
  if (ua.includes('mac')) return 'macos'
  return 'other'
}

/**
 * Non-dismissible full-screen warning modal displayed whenever the workstation
 * clock or time zone diverges from trusted server time (or a separate, non-accusatory
 * server connection warning when server time cannot be fetched).
 *
 * Security & UX guarantees:
 *  - ZERO close button (no X, no Cancel, no hidden dismiss callback).
 *  - Clicking outside the modal does NOT close it.
 *  - Pressing Escape is intercepted and does NOT close it.
 *  - Mounted via portal at maximum z-index above the entire CRM layout.
 */
export default function SystemTimeWarningModal({
  validation,
  checking,
  onRecheck,
}: SystemTimeWarningModalProps) {
  const [imgFailed, setImgFailed] = useState(false)
  const [settingsHint, setSettingsHint] = useState<string | null>(null)
  const [recheckMessage, setRecheckMessage] = useState<string | null>(null)

  const isClockInvalid = validation.status === 'invalid'
  const isNetworkError = validation.status === 'network_error'
  const isOpen = isClockInvalid || isNetworkError

  // Block Escape key and prevent background scrolling while modal is active
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    window.addEventListener('keydown', handleKeyDown, { capture: true })
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
    }
  }, [isOpen])

  // Clear stale inline status messages when validation transitions
  useEffect(() => {
    if (validation.status === 'valid') {
      setRecheckMessage(null)
      setSettingsHint(null)
    }
  }, [validation.status])

  if (!isOpen) return null

  const handleOpenDateTimeSettings = () => {
    const platform = detectPlatform()

    if (platform === 'windows') {
      let blurred = false
      const onBlur = () => {
        blurred = true
      }
      window.addEventListener('blur', onBlur, { once: true })

      // Safe URI trigger via hidden iframe (avoids window.open / popup blockers / page unload)
      try {
        const iframe = document.createElement('iframe')
        iframe.style.display = 'none'
        iframe.setAttribute('aria-hidden', 'true')
        iframe.src = 'ms-settings:dateandtime'
        document.body.appendChild(iframe)
        window.setTimeout(() => {
          try {
            iframe.remove()
          } catch {}
        }, 1200)
      } catch {
        // Handled by graceful fallback hint below
      }

      window.setTimeout(() => {
        window.removeEventListener('blur', onBlur)
        if (!blurred) {
          setSettingsHint(
            "Brauzer Windows sozlamalarini avtomatik ochishni cheklagan bo'lishi mumkin. Qo'lda ochish: Settings → Time & language → Date & time (vaqt mintaqasi: UTC+05:00 Tashkent)."
          )
        } else {
          setSettingsHint(
            "Agar sozlamalar oynasi ochilmagan bo'lsa, qo'lda oching: Settings → Time & language → Date & time."
          )
        }
      }, 750)
      return
    }

    if (platform === 'macos') {
      setSettingsHint(
        "macOS tizimida qo'lda oching: System Settings → General → Date & Time (vaqt mintaqasi: Asia/Tashkent — UTC+05:00)."
      )
      return
    }

    setSettingsHint(
      "Qurilmangiz sozlamalarini qo'lda oching: Settings → Time & language → Date & time (vaqt mintaqasi: Asia/Tashkent — UTC+05:00)."
    )
  }

  const handleRecheckClick = async () => {
    setRecheckMessage(null)
    const next = await onRecheck()
    if (next.status === 'invalid') {
      if (next.isTimeZoneMismatch && !next.hasClockDrift) {
        setRecheckMessage(
          `Vaqt mintaqasi hali ham mos emas (${next.clientZoneDisplay}). Iltimos, Asia/Tashkent (UTC+05:00) ga sozlab qayta tekshiring.`
        )
      } else {
        setRecheckMessage(
          "Kompyuter sanasi yoki vaqti hali ham to'g'rilanmagan. Sozlamalarni saqlab qayta urinib ko'ring."
        )
      }
    } else if (next.status === 'network_error') {
      setRecheckMessage(
        "Vaqt serveriga ulanib bo'lmadi. Internet ulanishini tekshirib, birozdan so'ng qayta urinib ko'ring."
      )
    }
  }

  const driftText =
    validation.hasClockDrift && typeof validation.driftMs === 'number'
      ? formatDriftSummaryUz(validation.driftMs)
      : null

  const modalContent = (
    <div
      data-testid="system-time-blocking-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="system-time-modal-title"
      aria-describedby="system-time-modal-desc"
      className="system-time-modal-root fixed inset-0 z-[2147483647] flex items-center justify-center p-3 sm:p-5 md:p-6 bg-[#0B0F26]/75 backdrop-blur-md overflow-y-auto"
    >
      {isNetworkError ? (
        /* Separate connection warning — NEVER falsely accuses the workstation clock */
        <div
          data-testid="system-time-network-modal"
          className="relative w-full max-w-[560px] rounded-[28px] bg-gradient-to-b from-white via-[#FAF8FF] to-[#F5F3FF] border border-amber-200/90 shadow-[0_32px_90px_-20px_rgba(15,23,42,0.55)] px-6 py-7 sm:px-8 sm:py-8 text-center animate-system-time-enter"
        >
          <div className="inline-flex items-center gap-2.5 mb-5">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#635BFF] to-[#7C3AED] text-white flex items-center justify-center shadow-md shadow-indigo-500/25">
              <Send size={15} className="-rotate-12" />
            </div>
            <span className="text-sm sm:text-[15px] font-extrabold tracking-tight text-[#151A35]">
              SAK PRIME TRAVEL CRM
            </span>
          </div>

          <div className="mx-auto mb-5 w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm">
            <WifiOff size={32} />
          </div>

          <h2
            id="system-time-modal-title"
            className="text-xl sm:text-2xl font-extrabold text-[#151A35] tracking-tight"
          >
            Vaqt serveri bilan aloqa uzildi
          </h2>

          <p
            id="system-time-modal-desc"
            className="mt-2.5 text-sm text-slate-600 leading-relaxed max-w-md mx-auto"
          >
            Ishonchli server vaqtini tekshirib bo&apos;lmadi. Bu kompyuter sanasi noto&apos;g&apos;ri
            ekanligini anglatmaydi — internet ulanishi yoki server vaqtincha mavjud emas.
          </p>

          {recheckMessage && (
            <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900">
              {recheckMessage}
            </div>
          )}

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => void handleRecheckClick()}
              disabled={checking}
              data-testid="system-time-recheck-btn"
              className="w-full sm:w-auto min-w-[220px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#635BFF] to-[#7C3AED] hover:from-[#544CF0] hover:to-[#6D28D9] disabled:opacity-65 text-white text-sm font-bold shadow-lg shadow-indigo-500/25 transition-all cursor-pointer"
            >
              <RefreshCw size={16} className={checking ? 'animate-spin' : ''} />
              <span>{checking ? 'Tekshirilmoqda...' : 'Qayta tekshirish'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Primary non-dismissible Computer Date & Time Mismatch Modal */
        <div
          data-testid="system-time-warning-modal"
          className="relative w-full max-w-[660px] rounded-[28px] bg-gradient-to-b from-[#FFFFFF] via-[#FBF9FF] to-[#F6F3FF] border border-rose-200/80 shadow-[0_36px_100px_-20px_rgba(15,23,42,0.6)] ring-1 ring-white/80 overflow-hidden animate-system-time-enter"
        >
          {/* Subtle top red warning accent line */}
          <div className="h-1.5 w-full bg-gradient-to-r from-rose-500 via-rose-400 to-indigo-500" />

          <div className="px-5 py-6 sm:px-8 sm:py-7">
            {/* Brand Header */}
            <div className="flex items-center justify-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#635BFF] to-[#7C3AED] text-white flex items-center justify-center shadow-md shadow-indigo-500/30">
                <Send size={15} className="-rotate-12" />
              </div>
              <span className="text-sm sm:text-[15px] font-extrabold tracking-tight text-[#151A35]">
                SAK PRIME TRAVEL CRM
              </span>
            </div>

            {/* Custom Laptop + Calendar + Clock Illustration */}
            <div className="flex items-center justify-center my-1">
              {!imgFailed ? (
                <img
                  src="/images/system-time-warning.svg"
                  alt="Kompyuter sanasi va vaqti noto'g'ri"
                  className="w-[235px] sm:w-[270px] h-auto select-none pointer-events-none"
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <div className="my-3 flex items-center justify-center gap-4 p-5 rounded-3xl bg-gradient-to-br from-rose-50 to-indigo-50 border border-rose-100">
                  <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/30">
                    <Laptop size={34} />
                    <AlertTriangle
                      size={18}
                      className="absolute -top-2 -right-2 text-rose-600 fill-rose-100"
                    />
                  </div>
                  <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-600 text-white shadow-lg shadow-rose-500/30">
                    <Clock size={28} />
                  </div>
                </div>
              )}
            </div>

            {/* Main Heading */}
            <div className="text-center max-w-lg mx-auto">
              <h2
                id="system-time-modal-title"
                className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#151A35] leading-tight"
              >
                Kompyuter sanasi vaqti{' '}
                <span className="text-rose-600">noto&apos;g&apos;ri</span>
              </h2>
              <p
                id="system-time-modal-desc"
                className="mt-2 text-xs sm:text-[13.5px] text-slate-600 leading-relaxed"
              >
                CRM tizimidan to&apos;g&apos;ri foydalanish uchun kompyuteringizdagi sana va vaqt
                haqiqiy vaqt bilan mos bo&apos;lishi kerak.
              </p>
            </div>

            {/* Dynamic Comparison Panels: Computer Time vs Trusted Server Time */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5 sm:gap-3">
              {/* LEFT — Computer time (red warning) */}
              <div
                data-testid="system-time-client-panel"
                className="flex items-start gap-3 p-3.5 rounded-2xl bg-rose-50/90 border border-rose-200/90 text-left"
              >
                <div className="mt-0.5 w-9 h-9 rounded-xl bg-white border border-rose-200 text-rose-600 flex items-center justify-center shrink-0 shadow-xs">
                  <CalendarClock size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-rose-900/75">
                    Sizning kompyuteringizda:
                  </p>
                  <p
                    data-testid="system-time-client-value"
                    className="mt-0.5 text-[14px] sm:text-[15px] font-extrabold text-rose-700 tabular-nums leading-snug"
                  >
                    {validation.clientFormattedDateTime}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-rose-700/80 truncate">
                    {validation.clientZoneDisplay}
                  </p>
                </div>
              </div>

              {/* Center Arrow */}
              <div className="hidden sm:flex items-center justify-center text-slate-400">
                <ArrowRight size={18} />
              </div>

              {/* RIGHT — Trusted server time (green success) */}
              <div
                data-testid="system-time-server-panel"
                className="flex items-start gap-3 p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200/90 text-left"
              >
                <div className="mt-0.5 w-9 h-9 rounded-xl bg-white border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 shadow-xs">
                  <CheckCircle2 size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-emerald-900/75">
                    To&apos;g&apos;ri (joriy) sana va vaqt:
                  </p>
                  <p
                    data-testid="system-time-server-value"
                    className="mt-0.5 text-[14px] sm:text-[15px] font-extrabold text-emerald-700 tabular-nums leading-snug"
                  >
                    {validation.serverFormattedDateTime || '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-emerald-700/80 truncate">
                    {validation.serverZoneDisplay}
                  </p>
                </div>
              </div>
            </div>

            {/* Exact detected discrepancy summary */}
            {(driftText || validation.isTimeZoneMismatch) && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11.5px] font-semibold">
                {driftText && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100/80 text-rose-800 border border-rose-200">
                    <Clock size={13} />
                    <span>Vaqt farqi: {driftText}</span>
                  </span>
                )}
                {validation.isTimeZoneMismatch && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100/80 text-amber-900 border border-amber-200">
                    <AlertTriangle size={13} />
                    <span>Vaqt mintaqasi Asia/Tashkent (UTC+05:00) bo&apos;lishi shart</span>
                  </span>
                )}
              </div>
            )}

            {/* Instruction Panel */}
            <div className="mt-4 p-4 rounded-2xl bg-[#F4F1FF] border border-[#E5DFFF] text-left">
              <div className="flex items-center gap-2 mb-2.5">
                <Info size={17} className="text-[#635BFF] shrink-0" />
                <h3 className="text-[13.5px] font-extrabold text-[#151A35]">
                  Nima qilish kerak?
                </h3>
              </div>
              <ol className="space-y-2 text-xs sm:text-[13px] text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#635BFF] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>Kompyuteringizning sana va vaqt sozlamalarini oching.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#635BFF] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Sana, vaqt va vaqt mintaqasini (time zone) to&apos;g&apos;rilang.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#635BFF] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>So&apos;ng sahifani qayta yuklang.</span>
                </li>
              </ol>
            </div>

            {/* Graceful OS settings fallback instructions */}
            {settingsHint && (
              <div
                data-testid="system-time-settings-hint"
                className="mt-3 px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 text-left leading-relaxed"
              >
                {settingsHint}
              </div>
            )}

            {/* Live recheck feedback if mismatch still persists */}
            {recheckMessage && (
              <div
                data-testid="system-time-recheck-feedback"
                className="mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 text-left leading-relaxed"
              >
                {recheckMessage}
              </div>
            )}

            {/* Action Buttons */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleOpenDateTimeSettings}
                data-testid="system-time-settings-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-[#151A35] text-xs sm:text-[13.5px] font-bold shadow-xs transition-all cursor-pointer"
              >
                <Settings size={16} className="text-slate-600 shrink-0" />
                <span>Sana va vaqt sozlamalarini ochish</span>
              </button>

              <button
                type="button"
                onClick={() => void handleRecheckClick()}
                disabled={checking}
                data-testid="system-time-reload-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-[#635BFF] to-[#7C3AED] hover:from-[#544CF0] hover:to-[#6D28D9] disabled:opacity-70 text-white text-xs sm:text-[13.5px] font-bold shadow-lg shadow-indigo-500/30 transition-all cursor-pointer"
              >
                <RefreshCw size={16} className={checking ? 'animate-spin shrink-0' : 'shrink-0'} />
                <span>{checking ? 'Tekshirilmoqda...' : 'Sahifani qayta yuklash'}</span>
              </button>
            </div>

            {/* Bottom Blocking Warning Strip */}
            <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-rose-50/90 border border-rose-200/80 flex items-center justify-center gap-2 text-[11.5px] sm:text-xs font-semibold text-rose-700 text-center">
              <Lock size={14} className="text-rose-600 shrink-0" />
              <span>
                Sana va vaqt to&apos;g&apos;rilanmaguncha CRM tizimining barcha funksiyalari bloklangan.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  if (typeof document === 'undefined' || !document.body) {
    return modalContent
  }

  return createPortal(modalContent, document.body)
}
