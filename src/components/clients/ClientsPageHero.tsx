import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'

interface ClientsPageHeroProps {
  todayCommission: number
  isSuperAdminOrAdmin: boolean
  onOpenCommissionProfile: () => void
  onOpenNewClient: () => void
  onOpenClearAll: () => void
}

export default function ClientsPageHero({
  todayCommission,
  isSuperAdminOrAdmin,
  onOpenCommissionProfile,
  onOpenNewClient,
  onOpenClearAll,
}: ClientsPageHeroProps) {
  return (
    <div className="relative overflow-hidden rounded-[18px] bg-gradient-to-r from-[#5848F4] via-[#6B5CFA] to-[#8764F8] px-5 py-5 sm:px-7 sm:py-6 text-white shadow-[0_14px_34px_-12px_rgba(99,91,255,0.45)]">
      {/* Subtle decorative clouds & airplane vector background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute left-1/3 -bottom-16 h-44 w-72 rounded-full bg-indigo-300/15 blur-2xl" />
        <svg
          className="hidden md:block absolute right-72 top-1/2 -translate-y-1/2 w-56 h-32 opacity-20 text-white"
          viewBox="0 0 240 120"
          fill="none"
        >
          <path
            d="M22 92C58 84 95 68 128 52M128 52L112 24L126 22L152 46L186 35C194 32 202 35 203 40C204 45 198 51 190 54L154 68L142 98L130 98L134 71L102 74L92 84L84 82L90 69L78 60L87 58L102 64L128 52Z"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="currentColor"
            fillOpacity="0.22"
          />
        </svg>
      </div>

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold tracking-tight text-white leading-tight">
            Mijozlar & Arizalar
          </h1>
          <p className="text-xs sm:text-sm text-white/85 mt-1">
            Kunlik mijozlar arizalarini qabul qilish va xizmat ko'rsatish
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          <button
            type="button"
            onClick={onOpenCommissionProfile}
            className="inline-flex items-center gap-2.5 rounded-xl bg-white/95 hover:bg-white px-4 py-2.5 text-left text-[#151A35] shadow-sm transition-all cursor-pointer"
            title="Mening 40% ulushlarim va profilingiz"
          >
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-[#635BFF] flex items-center justify-center flex-shrink-0">
              <Sparkles size={15} />
            </div>
            <div className="leading-tight">
              <span className="block text-xs font-bold text-[#151A35]">Mening 40% Ulushim</span>
              <span className="block text-[11px] font-semibold text-[#635BFF] tabular-nums">
                ({formatUzbekCurrency(todayCommission)})
              </span>
            </div>
          </button>

          {isSuperAdminOrAdmin && (
            <button
              type="button"
              onClick={onOpenClearAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-200/35 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer"
              title="Barcha mijozlarni o'chirish va bazani 0 ga tenglashtirish"
            >
              <Trash2 size={15} />
              <span className="hidden sm:inline">Bazani tozalash</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenNewClient}
            className="inline-flex items-center gap-2 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-sm border border-white/35 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-all cursor-pointer"
          >
            <Plus size={17} />
            <span>Yangi ariza qo'shish</span>
          </button>
        </div>
      </div>
    </div>
  )
}
