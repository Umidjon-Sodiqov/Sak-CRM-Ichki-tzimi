import { Coins, Clock, Wallet, PieChart } from 'lucide-react'
import clsx from 'clsx'

export type KassaMode = 'clients' | 'expenses' | 'payouts' | 'pl'

interface FinancialNavigationTabsProps {
  activeMode: KassaMode
  onChangeMode: (mode: KassaMode) => void
  pendingCount: number
  expensesCount: number
  hasUnpaidCommissions: boolean
}

export default function FinancialNavigationTabs({
  activeMode,
  onChangeMode,
  pendingCount,
  expensesCount,
  hasUnpaidCommissions,
}: FinancialNavigationTabsProps) {
  return (
    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
      {/* 1. Mijozlar To'lovlari */}
      <button
        type="button"
        onClick={() => onChangeMode('clients')}
        className={clsx(
          'px-4 py-2.5 rounded-[14px] text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer border whitespace-nowrap',
          activeMode === 'clients'
            ? 'bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-white border-[#635BFF]/45 shadow-[0_6px_18px_-6px_rgba(99,91,255,0.28)] ring-1 ring-[#635BFF]/15'
            : 'bg-white/80 dark:bg-[#0D1527]/70 text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-white hover:text-[#151A35]'
        )}
      >
        <Coins size={15} className={activeMode === 'clients' ? 'text-[#635BFF]' : 'text-[#78819B]'} />
        <span>Mijozlar To&apos;lovlari</span>
        {pendingCount > 0 && (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold bg-[#F59E0B] text-white flex items-center justify-center tabular-nums">
            {pendingCount}
          </span>
        )}
      </button>

      {/* 2. Ofis Chiqimlari (Kassa Orderi) */}
      <button
        type="button"
        onClick={() => onChangeMode('expenses')}
        className={clsx(
          'px-4 py-2.5 rounded-[14px] text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer border whitespace-nowrap',
          activeMode === 'expenses'
            ? 'bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-white border-[#635BFF]/45 shadow-[0_6px_18px_-6px_rgba(99,91,255,0.28)] ring-1 ring-[#635BFF]/15'
            : 'bg-white/80 dark:bg-[#0D1527]/70 text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-white hover:text-[#151A35]'
        )}
      >
        <Clock size={15} className={activeMode === 'expenses' ? 'text-[#EF4444]' : 'text-[#78819B]'} />
        <span>Ofis Chiqimlari (Kassa Orderi)</span>
        <span className="min-w-[22px] h-5 px-1.5 rounded-md text-[11px] font-bold bg-[#EEF1F8] dark:bg-slate-800 text-[#151A35] dark:text-slate-200 flex items-center justify-center tabular-nums">
          {expensesCount}
        </span>
      </button>

      {/* 3. Menejerlar Ulushini To'lash (Payouts) */}
      <button
        type="button"
        onClick={() => onChangeMode('payouts')}
        className={clsx(
          'px-4 py-2.5 rounded-[14px] text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer border whitespace-nowrap',
          activeMode === 'payouts'
            ? 'bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-white border-[#635BFF]/45 shadow-[0_6px_18px_-6px_rgba(99,91,255,0.28)] ring-1 ring-[#635BFF]/15'
            : 'bg-white/80 dark:bg-[#0D1527]/70 text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-white hover:text-[#151A35]'
        )}
      >
        <Wallet size={15} className={activeMode === 'payouts' ? 'text-[#F59E0B]' : 'text-[#F59E0B]'} />
        <span>Menejerlar Ulushini To&apos;lash (Payouts)</span>
        {hasUnpaidCommissions && (
          <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]">
            Qoldiq bor
          </span>
        )}
      </button>

      {/* 4. Real-time P&L (Xarajatlar Sof Foydasi) */}
      <button
        type="button"
        onClick={() => onChangeMode('pl')}
        className={clsx(
          'px-4 py-2.5 rounded-[14px] text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer border whitespace-nowrap',
          activeMode === 'pl'
            ? 'bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-white border-[#635BFF]/45 shadow-[0_6px_18px_-6px_rgba(99,91,255,0.28)] ring-1 ring-[#635BFF]/15'
            : 'bg-white/80 dark:bg-[#0D1527]/70 text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-white hover:text-[#151A35]'
        )}
      >
        <PieChart size={15} className="text-[#635BFF]" />
        <span>Real-time P&amp;L (Xarajatlar Sof Foydasi)</span>
        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-[#EDE9FE] text-[#5B21B6] border border-[#DDD6FE]">
          Joriy hisob
        </span>
      </button>
    </div>
  )
}
