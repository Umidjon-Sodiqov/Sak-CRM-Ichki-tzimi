import { Users, UserCheck, Layers, PieChart } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import type { ManagersSummaryMetrics } from './managerTypes'
import clsx from 'clsx'

interface ManagersKpiCardsProps {
  summary: ManagersSummaryMetrics
  isLoading?: boolean
}

export default function ManagersKpiCards({ summary, isLoading }: ManagersKpiCardsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 p-4 animate-pulse flex items-center gap-3.5"
          >
            <div className="w-11 h-11 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  const revenueIsPositive = summary.revenueGrowthPercentage >= 0

  const cards = [
    {
      title: 'Jami menejerlar',
      value: `${summary.totalManagers} nafar`,
      badgeText:
        summary.newThisMonthCount > 0
          ? `↑ +${summary.newThisMonthCount}`
          : `${summary.managerRoleCount} ta`,
      badgeTone: 'success' as const,
      icon: Users,
      iconBg: 'bg-[#EEF0FF] dark:bg-[#635BFF]/15 text-[#635BFF] dark:text-indigo-300',
    },
    {
      title: 'Faol menejerlar',
      value: `${summary.activeCount} nafar`,
      badgeText: `${summary.activePercentage}%`,
      badgeTone: 'primary' as const,
      icon: UserCheck,
      iconBg: 'bg-emerald-50 dark:bg-emerald-500/15 text-[#10B981]',
    },
    {
      title: 'Bugungi tushum',
      value: formatUzbekCurrency(summary.todayRevenue),
      badgeText: `${revenueIsPositive ? '↑' : '↓'} ${Math.abs(summary.revenueGrowthPercentage)}%`,
      badgeTone: revenueIsPositive ? ('success' as const) : ('danger' as const),
      icon: Layers,
      iconBg: 'bg-violet-50 dark:bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-violet-300',
    },
    {
      title: 'Jami ulush (40%)',
      value: formatUzbekCurrency(summary.totalCommission),
      badgeText: null,
      badgeTone: 'primary' as const,
      icon: PieChart,
      iconBg: 'bg-[#EEF0FF] dark:bg-[#635BFF]/15 text-[#635BFF] dark:text-indigo-300',
    },
  ]

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      {cards.map((card) => (
        <div
          key={card.title}
          className="group bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 px-4 py-3.5 shadow-[0_2px_14px_-4px_rgba(21,26,53,0.06)] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-6px_rgba(99,91,255,0.14)] hover:border-[#635BFF]/30 transition-all duration-200 flex items-center gap-3.5 min-w-0"
        >
          <div
            className={clsx(
              'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105',
              card.iconBg
            )}
          >
            <card.icon size={20} strokeWidth={1.9} />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-medium text-[#78819B] dark:text-slate-400 truncate">
              {card.title}
            </p>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="text-[16px] font-extrabold text-[#151A35] dark:text-white tracking-tight tabular-nums leading-tight">
                {card.value}
              </span>
              {card.badgeText && (
                <span
                  className={clsx(
                    'inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums shrink-0',
                    card.badgeTone === 'success' &&
                      'bg-emerald-50 dark:bg-emerald-500/15 text-[#10B981]',
                    card.badgeTone === 'danger' &&
                      'bg-rose-50 dark:bg-rose-500/15 text-[#F43F5E]',
                    card.badgeTone === 'primary' &&
                      'bg-[#EEF0FF] dark:bg-[#635BFF]/20 text-[#635BFF] dark:text-indigo-300'
                  )}
                >
                  {card.badgeText}
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
