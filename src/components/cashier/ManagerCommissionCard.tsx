import { Users, ArrowRight } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'

interface ManagerCommissionCardProps {
  commissionAmount: number
  onOpenPayouts?: () => void
}

export default function ManagerCommissionCard({
  commissionAmount,
  onOpenPayouts,
}: ManagerCommissionCardProps) {
  return (
    <div className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-[#F7F5FF] via-[#EFEAFF] to-[#E4DCFF] dark:from-[#1B1840] dark:via-[#171538] dark:to-[#131230] border border-[#DFD8FE] dark:border-[#635BFF]/30 p-5 shadow-[0_2px_12px_-4px_rgba(99,91,255,0.12)] flex flex-col justify-between h-full">
      {/* Decorative calculator illustration on right */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-3 bottom-1 opacity-75 select-none">
        <svg width="96" height="114" viewBox="0 0 96 114" fill="none" xmlns="http://www.w3.org/2000/svg">
          <g transform="rotate(9 48 57)">
            <rect x="14" y="10" width="68" height="92" rx="14" fill="#FFFFFF" fillOpacity="0.65" stroke="#DDD6FE" strokeWidth="1.5" />
            <rect x="23" y="20" width="50" height="18" rx="5" fill="#DDD6FE" fillOpacity="0.7" />
            <rect x="23" y="46" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="41" y="46" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="59" y="46" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="23" y="62" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="41" y="62" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="59" y="62" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="23" y="78" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="41" y="78" width="13" height="11" rx="3" fill="#DDD6FE" fillOpacity="0.85" />
            <rect x="59" y="78" width="13" height="11" rx="3" fill="#C4B5FD" fillOpacity="0.9" />
          </g>
        </svg>
      </div>

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#635BFF]/12 text-[#635BFF] flex items-center justify-center shrink-0">
            <Users size={15} />
          </div>
          <h3 className="text-[13.5px] font-bold text-[#151A35] dark:text-white truncate">
            Menejerlar ulushi (40%)
          </h3>
        </div>
        {onOpenPayouts && (
          <button
            type="button"
            onClick={onOpenPayouts}
            className="w-7 h-7 rounded-lg bg-white/80 dark:bg-white/10 text-[#635BFF] hover:bg-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Ulush to'lash bo'limiga o'tish"
          >
            <ArrowRight size={14} />
          </button>
        )}
      </div>

      {/* Main Financial Value */}
      <div className="relative z-10 my-3">
        <p className="text-2xl sm:text-[27px] font-extrabold text-[#151A35] dark:text-white tracking-tight tabular-nums leading-tight">
          {formatUzbekCurrency(commissionAmount)}
        </p>
        <p className="text-xs font-medium text-[#5B647D] dark:text-slate-300 mt-1">
          Sof foydaning 40% qismi
        </p>
      </div>

      {/* Formula Box */}
      <div className="relative z-10">
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/85 dark:bg-slate-900/70 border border-[#DDD6FE] dark:border-slate-700 text-[11px] font-semibold text-[#5B647D] dark:text-slate-200 shadow-2xs">
          <span>Ulush formulasi:</span>
          <strong className="text-[#151A35] dark:text-white font-bold">Sof foyda × 40%</strong>
        </div>
      </div>
    </div>
  )
}
