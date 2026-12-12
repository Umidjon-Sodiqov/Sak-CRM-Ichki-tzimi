import { RefreshCw, Volume2, VolumeX, ChevronDown, Landmark } from 'lucide-react'
import { SoundPreset } from '../../lib/sound'
import clsx from 'clsx'

interface CashRegisterHeaderProps {
  sectionLabel?: string
  soundPreset: SoundPreset
  onChangeSoundPreset: (preset: SoundPreset) => void
  soundEnabled: boolean
  onToggleSound: () => void
  onRefresh: () => void
  isRefreshing?: boolean
}

const SOUND_OPTIONS: { value: SoundPreset; label: string }[] = [
  { value: 'cash_register', label: 'Kassa & Tanga' },
  { value: 'luxury_chime', label: "Premial Qo'ng'iroq" },
  { value: 'crystal_bell', label: 'Kristal Bell' },
  { value: 'marimba', label: 'Marimba Melodiya' },
  { value: 'modern_ding', label: 'Ding-Dong' },
]

export default function CashRegisterHeader({
  sectionLabel,
  soundPreset,
  onChangeSoundPreset,
  soundEnabled,
  onToggleSound,
  onRefresh,
  isRefreshing = false,
}: CashRegisterHeaderProps) {
  return (
    <section className="relative overflow-hidden rounded-[18px] bg-gradient-to-r from-[#635BFF] via-[#7E5BEF] to-[#A78BFA] px-5 py-5 sm:px-7 sm:py-6 text-white shadow-[0_14px_34px_-10px_rgba(99,91,255,0.45)]">
      {/* Subtle ambient depth glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 right-40 w-64 h-64 rounded-full bg-white/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 left-1/3 w-72 h-52 rounded-full bg-indigo-900/20 blur-3xl"
      />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        {/* Left Title & Description */}
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white/20 backdrop-blur-sm font-semibold text-white border border-white/15">
              {sectionLabel || 'Kassa & Moliyaviy Markaz'}
            </span>
            <span className="text-white/80 font-medium flex items-center gap-1.5">
              <span aria-hidden="true" className="text-[10px]">▶</span>
              <span>Real-Time Moliya &amp; P&amp;L</span>
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-white leading-tight">
            Kassa, Xarajatlar &amp; Ulushlar
          </h1>

          <p className="text-xs sm:text-[13.5px] text-white/90 font-medium leading-relaxed">
            Arizalar to&apos;lovi, ofis operatsion chiqimlari, menejerlar 40% ulushini to&apos;lash va real-vaqt P&amp;L balansi.
          </p>
        </div>

        {/* Center-Right Isometric Cash Register Illustration + Controls */}
        <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0">
          {/* Isometric Cash Register Vector Illustration */}
          <div aria-hidden="true" className="hidden xl:flex items-center justify-center mr-2 select-none">
            <svg width="152" height="94" viewBox="0 0 152 94" fill="none" xmlns="http://www.w3.org/2000/svg">
              {/* Soft ground shadow */}
              <ellipse cx="76" cy="84" rx="58" ry="8" fill="#312E81" fillOpacity="0.24" />
              {/* Receipt paper popping up */}
              <path d="M54 14L96 8V40L54 46V14Z" fill="#EEF2FF" fillOpacity="0.95" />
              <path d="M54 14L60 11L66 13L72 9L78 12L84 8L90 11L96 8V15L54 21V14Z" fill="#FFFFFF" />
              <rect x="61" y="21" width="26" height="2.8" rx="1.4" transform="rotate(-7 61 21)" fill="#A5B4FC" />
              <rect x="61" y="28" width="18" height="2.8" rx="1.4" transform="rotate(-7 61 28)" fill="#C7D2FE" />
              {/* Cash register upper housing */}
              <path d="M26 52L76 34L126 52L76 70L26 52Z" fill="#C4B5FD" fillOpacity="0.9" />
              {/* Cash register keypad deck */}
              <path d="M26 52L76 70V82L26 64V52Z" fill="#7C3AED" fillOpacity="0.82" />
              <path d="M76 70L126 52V64L76 82V70Z" fill="#5B21B6" fillOpacity="0.88" />
              {/* Keypad buttons grid */}
              <circle cx="52" cy="52" r="2.2" fill="#FFFFFF" fillOpacity="0.9" />
              <circle cx="60" cy="49" r="2.2" fill="#FFFFFF" fillOpacity="0.9" />
              <circle cx="68" cy="46" r="2.2" fill="#FFFFFF" fillOpacity="0.9" />
              <circle cx="60" cy="55" r="2.2" fill="#FFFFFF" fillOpacity="0.8" />
              <circle cx="68" cy="52" r="2.2" fill="#FFFFFF" fillOpacity="0.8" />
              <circle cx="76" cy="49" r="2.2" fill="#FFFFFF" fillOpacity="0.8" />
              <circle cx="68" cy="58" r="2.2" fill="#FFFFFF" fillOpacity="0.7" />
              <circle cx="76" cy="55" r="2.2" fill="#FFFFFF" fillOpacity="0.7" />
              <circle cx="84" cy="52" r="2.2" fill="#FFFFFF" fillOpacity="0.7" />
              {/* Green Checkmark Badge */}
              <circle cx="110" cy="56" r="13" fill="#10B981" />
              <circle cx="110" cy="56" r="13" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="2" />
              <path d="M104.5 56.5L108.2 60.2L115.8 52.2" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          {/* Interactive Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Sound Preset Dropdown */}
            <div className="relative flex items-center bg-white text-[#151A35] rounded-xl shadow-sm border border-white/80 h-10">
              <Landmark size={15} className="ml-3 text-[#635BFF] shrink-0 pointer-events-none" />
              <select
                value={soundPreset}
                onChange={(e) => onChangeSoundPreset(e.target.value as SoundPreset)}
                aria-label="Kassa tovushini tanlash"
                className="appearance-none bg-transparent text-[#151A35] text-xs font-bold pl-2 pr-8 py-2 focus:outline-none cursor-pointer"
              >
                {SOUND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="text-[#151A35] bg-white">
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 text-[#78819B] pointer-events-none" />
            </div>

            {/* Voice/Sound Toggle */}
            <button
              type="button"
              onClick={onToggleSound}
              className={clsx(
                'h-10 px-3.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0 border',
                soundEnabled
                  ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] hover:bg-[#BBF7D0]'
                  : 'bg-white/20 text-white border-white/25 hover:bg-white/30'
              )}
              title={soundEnabled ? "Ovozli bildirishnoma yoqilgan" : "Ovozli bildirishnoma o'chirilgan"}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              <span>{soundEnabled ? 'Ovoz: Yoqilgan' : "Ovoz: O'chiq"}</span>
            </button>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={onRefresh}
              className="w-10 h-10 rounded-xl bg-white text-[#151A35] hover:bg-[#F4F6FC] flex items-center justify-center shadow-sm transition-all cursor-pointer shrink-0 active:scale-95"
              title="Ma'lumotlarni yangilash"
              aria-label="Ma'lumotlarni yangilash"
            >
              <RefreshCw size={16} className={clsx(isRefreshing && 'animate-spin text-[#635BFF]')} />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
