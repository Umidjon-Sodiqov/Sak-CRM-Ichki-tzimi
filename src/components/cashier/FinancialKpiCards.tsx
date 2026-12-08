import { Coins, CreditCard, Receipt, FileText, Hourglass, ArrowUp } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'

interface FinancialKpiCardsProps {
  todayIncome: number
  todayCompletedCount: number
  todayExpense: number
  todayOperatingExpenses: number
  todayOperatingExpensesCount: number
  pendingCount: number
  pendingTotal: number
  incomeGrowthPct?: number
}

export default function FinancialKpiCards({
  todayIncome,
  todayCompletedCount,
  todayExpense,
  todayOperatingExpenses,
  todayOperatingExpensesCount,
  pendingCount,
  pendingTotal,
  incomeGrowthPct = 0,
}: FinancialKpiCardsProps) {
  const expenseRatio = todayIncome > 0 ? Math.round((todayExpense / todayIncome) * 100) : 0
  const officeRatio = todayIncome > 0 ? Math.round((todayOperatingExpenses / todayIncome) * 100) : 0

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {/* CARD 1: BUGUNGI JAMI KIRIM */}
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] hover:shadow-md transition-all duration-200 flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-[#10B981] flex items-center justify-center shrink-0 border border-emerald-100 dark:border-emerald-500/20">
          <Coins size={20} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#78819B] truncate">
              BUGUNGI JAMI KIRIM
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 shrink-0 tabular-nums">
              <ArrowUp size={10} strokeWidth={2.5} />
              <span>{incomeGrowthPct}%</span>
            </span>
          </div>
          <p className="text-xl sm:text-[22px] font-extrabold text-[#151A35] dark:text-white mt-1 tabular-nums truncate">
            {formatUzbekCurrency(todayIncome)}
          </p>
          <p className="text-xs text-[#78819B] mt-0.5 truncate">
            {todayCompletedCount} ta bajarilgan to&apos;lov
          </p>
        </div>
      </div>

      {/* CARD 2: DAVLAT BOJLARI & CHIQIM */}
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] hover:shadow-md transition-all duration-200 flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0 border border-indigo-100 dark:border-indigo-500/20">
          <CreditCard size={20} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#78819B] truncate">
              DAVLAT BOJLARI &amp; CHIQIM
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-50 text-[#635BFF] dark:bg-indigo-500/15 shrink-0 tabular-nums">
              <ArrowUp size={10} strokeWidth={2.5} />
              <span>{expenseRatio}%</span>
            </span>
          </div>
          <p className="text-xl sm:text-[22px] font-extrabold text-[#151A35] dark:text-white mt-1 tabular-nums truncate">
            -{formatUzbekCurrency(todayExpense)}
          </p>
          <p className="text-xs text-[#78819B] mt-0.5 truncate">
            Xizmatlar (tannarx)
          </p>
        </div>
      </div>

      {/* CARD 3: BUGUNGI OFIS CHIQIMLARI */}
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] hover:shadow-md transition-all duration-200 flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-[#EF4444] flex items-center justify-center shrink-0 border border-rose-100 dark:border-rose-500/20">
          <Receipt size={20} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#78819B] truncate">
              BUGUNGI OFIS CHIQIMLARI
            </span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 text-[#EF4444] dark:bg-rose-500/15 shrink-0 tabular-nums">
              {todayOperatingExpensesCount > 0 ? `${todayOperatingExpensesCount} ta` : `${officeRatio}%`}
            </span>
          </div>
          <p className="text-xl sm:text-[22px] font-extrabold text-[#E11D48] dark:text-rose-400 mt-1 tabular-nums truncate">
            -{formatUzbekCurrency(todayOperatingExpenses)}
          </p>
          <p className="text-xs text-[#78819B] mt-0.5 truncate">
            Kassa chiqim orderlari
          </p>
        </div>
      </div>

      {/* CARD 4: KUTILAYOTGAN TO'LOVLAR */}
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] hover:shadow-md transition-all duration-200 flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-[#F59E0B] flex items-center justify-center shrink-0 border border-amber-100 dark:border-amber-500/20">
          <FileText size={20} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#78819B] truncate">
              KUTILAYOTGAN TO&apos;LOVLAR
            </span>
            <span className="w-7 h-7 rounded-full bg-amber-50 dark:bg-amber-500/15 text-[#F59E0B] flex items-center justify-center shrink-0">
              <Hourglass size={13} />
            </span>
          </div>
          <p className="text-xl sm:text-[22px] font-extrabold text-[#D97706] dark:text-amber-400 mt-1 tabular-nums truncate">
            {pendingCount} ta ariza
          </p>
          <p className="text-xs text-[#78819B] mt-0.5 truncate tabular-nums">
            {formatUzbekCurrency(pendingTotal)} lik summa
          </p>
        </div>
      </div>
    </div>
  )
}
