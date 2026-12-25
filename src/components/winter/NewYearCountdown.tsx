import { useEffect, useState } from 'react'
import { Calendar, Sparkles } from 'lucide-react'
import {
  computeNewYearCountdown,
  NEW_YEAR_2027_TARGET_MS,
  type NewYearCountdownSnapshot,
} from '../../lib/winterSeason'

interface NewYearCountdownProps {
  /** Optional override timestamp in ms for deterministic testing */
  overrideNowMs?: number
  /** Target epoch ms; defaults to Jan 1, 2027 00:00:00 Asia/Tashkent */
  targetMs?: number
}

export default function NewYearCountdown({
  overrideNowMs,
  targetMs = NEW_YEAR_2027_TARGET_MS,
}: NewYearCountdownProps) {
  const [countdown, setCountdown] = useState<NewYearCountdownSnapshot>(() =>
    computeNewYearCountdown(overrideNowMs ?? Date.now(), targetMs)
  )

  useEffect(() => {
    if (typeof overrideNowMs === 'number') {
      setCountdown(computeNewYearCountdown(overrideNowMs, targetMs))
      return
    }

    const update = () => {
      setCountdown(computeNewYearCountdown(Date.now(), targetMs))
    }

    update()
    const intervalId = window.setInterval(update, 1000)

    const onVisible = () => {
      if (!document.hidden) update()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [overrideNowMs, targetMs])

  if (countdown.isCompleted) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="new-year-countdown-completed"
        className="relative rounded-2xl border border-amber-300/35 bg-[#162763]/70 backdrop-blur-md px-5 py-4 shadow-[0_12px_32px_-8px_rgba(7,15,43,0.65)] text-center min-w-[260px] sm:min-w-[295px]"
      >
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-200/90 mb-1.5">
          <Sparkles size={13} className="text-amber-300 animate-pulse shrink-0" />
          <span>2027-yil kirib keldi</span>
          <Sparkles size={13} className="text-amber-300 animate-pulse shrink-0" />
        </div>
        <p className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-[#FFF7C2] via-[#FFD86B] to-[#FFF2B2] bg-clip-text text-transparent font-display">
          Yangi yil muborak! 🎉
        </p>
        <p className="mt-1 text-[11.5px] font-medium text-blue-100/85">
          Yangi yilda ulkan muvaffaqiyatlar tilaymiz!
        </p>
      </div>
    )
  }

  const units = [
    { key: 'days', value: countdown.daysText, label: 'kun' },
    { key: 'hours', value: countdown.hoursText, label: 'soat' },
    { key: 'minutes', value: countdown.minutesText, label: 'daqiqa' },
    { key: 'seconds', value: countdown.secondsText, label: 'soniya' },
  ]

  return (
    <div
      data-testid="new-year-countdown"
      aria-label="Yangi yilgacha qolgan vaqt"
      className="relative rounded-2xl border border-white/20 bg-[#14255C]/65 backdrop-blur-md px-4 py-3.5 shadow-[0_12px_32px_-10px_rgba(6,13,38,0.65)]"
    >
      {/* Subtle top glass sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
      />

      <div className="flex items-center justify-center gap-2 mb-2.5 text-white/95">
        <Calendar size={14} className="text-blue-200 shrink-0" />
        <span className="text-[12.5px] font-semibold tracking-tight whitespace-nowrap">
          Yangi yilgacha qolgan vaqt
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
        {units.map((unit) => (
          <div
            key={unit.key}
            className="flex flex-col items-center justify-center rounded-xl border border-white/15 bg-gradient-to-b from-[#3A4D9C]/85 to-[#28377B]/90 px-2.5 py-2 min-w-[54px] sm:min-w-[60px] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_10px_-3px_rgba(7,12,34,0.45)]"
          >
            <span
              data-testid={`countdown-${unit.key}`}
              className="text-[20px] sm:text-[23px] font-extrabold leading-none text-white tabular-nums font-display tracking-tight"
            >
              {unit.value}
            </span>
            <span className="mt-1 text-[10.5px] font-medium text-blue-100/80 leading-none">
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
