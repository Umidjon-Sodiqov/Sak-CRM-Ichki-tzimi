import { DollarSign, Percent, TrendingDown, TrendingUp, BarChart3 } from 'lucide-react'
import { formatCurrencyUz } from './clientDetailUtils'

interface ClientFinancialKpisProps {
  revenue: number
  cost: number
  netProfit: number
  commission: number
}

export function ClientFinancialKpis({ revenue, cost, netProfit, commission }: ClientFinancialKpisProps) {
  const cards = [
    {
      label: "Kirim (Mijoz to'lovi)",
      value: formatCurrencyUz(revenue),
      icon: TrendingUp,
      cardClass:
        'bg-gradient-to-br from-[#EEFCF5] to-[#E3F9EE] border-[#C9F0DB] dark:from-emerald-950/40 dark:to-emerald-900/20 dark:border-emerald-800/40',
      iconClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      valueClass: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      label: 'Chiqim (Tannarx / Boj)',
      value: cost > 0 ? `-${formatCurrencyUz(cost)}` : formatCurrencyUz(0),
      icon: TrendingDown,
      cardClass:
        'bg-gradient-to-br from-[#FFF2F3] to-[#FFE7EA] border-[#FAD0D6] dark:from-rose-950/40 dark:to-rose-900/20 dark:border-rose-800/40',
      iconClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
      valueClass: 'text-rose-600 dark:text-rose-300',
    },
    {
      label: 'Sof foyda',
      value: formatCurrencyUz(netProfit),
      icon: DollarSign,
      cardClass:
        'bg-gradient-to-br from-[#EFF4FF] to-[#E4ECFF] border-[#CDDDFD] dark:from-indigo-950/40 dark:to-indigo-900/20 dark:border-indigo-800/40',
      iconClass: 'bg-[#635BFF]/15 text-[#4F46E5] dark:text-indigo-400',
      valueClass: 'text-[#2D38B8] dark:text-indigo-300',
    },
    {
      label: 'Menejer ulushi (40%)',
      value: formatCurrencyUz(commission),
      icon: Percent,
      cardClass:
        'bg-gradient-to-br from-[#FFF8EC] to-[#FFF1D8] border-[#FBE2B4] dark:from-amber-950/40 dark:to-amber-900/20 dark:border-amber-800/40',
      iconClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
      valueClass: 'text-amber-700 dark:text-amber-300',
    },
  ]

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <div
            key={card.label}
            className={`rounded-2xl border p-4 sm:p-5 transition-all hover:shadow-sm ${card.cardClass}`}
          >
            <div className="flex items-center gap-3.5">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${card.iconClass}`}>
                <Icon size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#616A85] dark:text-slate-300 truncate">{card.label}</p>
                <p className={`text-lg sm:text-xl font-extrabold tracking-tight mt-0.5 truncate tabular-nums ${card.valueClass}`}>
                  {card.value}
                </p>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ClientFinancialSummaryCard({ revenue, cost, netProfit, commission }: ClientFinancialKpisProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center">
            <BarChart3 size={16} />
          </div>
          <h3 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white">Moliyaviy ko'rsatkichlar</h3>
        </div>
        <span className="inline-flex items-center rounded-lg bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-[#5848F4] dark:text-indigo-300">
          Bu ariza bo'yicha
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
        <div>
          <p className="text-xs text-[#78819B] dark:text-slate-400">Kirim</p>
          <p className="text-sm sm:text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {formatCurrencyUz(revenue)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#78819B] dark:text-slate-400">Chiqim</p>
          <p className="text-sm sm:text-base font-bold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
            {cost > 0 ? `-${formatCurrencyUz(cost)}` : formatCurrencyUz(0)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#78819B] dark:text-slate-400">Sof foyda</p>
          <p className="text-sm sm:text-base font-bold text-[#2D38B8] dark:text-indigo-300 mt-1 tabular-nums">
            {formatCurrencyUz(netProfit)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#78819B] dark:text-slate-400">Ulush (40%)</p>
          <p className="text-sm sm:text-base font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
            {formatCurrencyUz(commission)}
          </p>
        </div>
      </div>
    </div>
  )
}
