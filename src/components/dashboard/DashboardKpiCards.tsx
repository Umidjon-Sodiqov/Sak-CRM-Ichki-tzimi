import { Wallet, Receipt, TrendingUp, Users, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import clsx from 'clsx'
import { computeGrowthPct, formatCompactCurrency, type DashboardPeriod } from './dashboardUtils'
import { formatUzbekCurrency } from '../../lib/services'

export interface DashboardKpiData {
  revenue: number
  prevRevenue: number
  expenses: number
  prevExpenses: number
  netProfit: number
  prevNetProfit: number
  totalCustomers: number
  newCustomers: number
  activeCustomers: number
  prevNewCustomers: number
  paidCount: number
}

interface DashboardKpiCardsProps {
  data: DashboardKpiData
  period: DashboardPeriod
  isLoading: boolean
  onOpenMonthlyHistory?: () => void
  onNavigate?: (path: string) => void
}

const PERIOD_COMPARE_LABEL: Record<DashboardPeriod, string> = {
  today: 'kechagi kunga nisbatan',
  week: "o'tgan haftaga nisbatan",
  month: "o'tgan oyga nisbatan",
  year: "o'tgan yilga nisbatan",
  all: 'umumiy davr natijasi',
}

function KpiSkeleton() {
  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 animate-pulse">
      <div className="flex items-start justify-between mb-4">
        <div className="space-y-2">
          <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-7 w-36 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-11 w-11 rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="h-3.5 w-44 rounded bg-slate-100 dark:bg-slate-800/70" />
    </div>
  )
}

function GrowthIndicator({
  pct,
  invertPolarity = false,
  compareText,
}: {
  pct: number | null
  invertPolarity?: boolean
  compareText: string
}) {
  if (pct === null) {
    return (
      <span className="text-xs font-medium text-[#78819B] dark:text-slate-400">
        {compareText}
      </span>
    )
  }

  const isUp = pct >= 0
  const isGood = invertPolarity ? !isUp : isUp
  const Icon = isUp ? ArrowUpRight : ArrowDownRight

  return (
    <div className="flex items-center gap-1.5 text-xs flex-wrap">
      <span
        className={clsx(
          'inline-flex items-center gap-0.5 font-bold tabular-nums',
          pct === 0
            ? 'text-[#78819B] dark:text-slate-400'
            : isGood
            ? 'text-[#10B981]'
            : 'text-[#EF4444]'
        )}
      >
        <Icon size={13} strokeWidth={2.5} />
        <span>
          {pct > 0 ? `+${pct}%` : `${pct}%`}
        </span>
      </span>
      <span className="text-[#78819B] dark:text-slate-400 font-medium truncate">
        {compareText}
      </span>
    </div>
  )
}

export default function DashboardKpiCards({
  data,
  period,
  isLoading,
  onOpenMonthlyHistory,
  onNavigate,
}: DashboardKpiCardsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <KpiSkeleton key={i} />
        ))}
      </div>
    )
  }

  const revGrowth = period === 'all' ? null : computeGrowthPct(data.revenue, data.prevRevenue)
  const expGrowth = period === 'all' ? null : computeGrowthPct(data.expenses, data.prevExpenses)
  const profitGrowth = period === 'all' ? null : computeGrowthPct(data.netProfit, data.prevNetProfit)
  const custGrowth = period === 'all' ? null : computeGrowthPct(data.newCustomers, data.prevNewCustomers)

  const compareLabel = PERIOD_COMPARE_LABEL[period]

  const cards = [
    {
      id: 'revenue',
      title: 'JAMI DAROMAD',
      value: formatCompactCurrency(data.revenue),
      exactTitle: formatUzbekCurrency(data.revenue),
      icon: Wallet,
      gradientBg: 'from-emerald-500/10 via-emerald-500/[0.03] to-transparent',
      iconBox: 'bg-emerald-50 dark:bg-emerald-500/15 text-[#10B981]',
      accentText: 'text-[#10B981]',
      growth: revGrowth,
      invertPolarity: false,
      compareText:
        period === 'all'
          ? `${data.paidCount} ta tasdiqlangan to'lov`
          : `${compareLabel} (${formatCompactCurrency(data.prevRevenue)})`,
      description: `${data.paidCount} ta to'langan ariza asosida`,
      onClick: onOpenMonthlyHistory,
    },
    {
      id: 'expenses',
      title: 'JAMI XARAJATLAR',
      value: formatCompactCurrency(data.expenses),
      exactTitle: formatUzbekCurrency(data.expenses),
      icon: Receipt,
      gradientBg: 'from-rose-500/10 via-rose-500/[0.03] to-transparent',
      iconBox: 'bg-rose-50 dark:bg-rose-500/15 text-[#EF4444]',
      accentText: 'text-[#EF4444]',
      growth: expGrowth,
      invertPolarity: true,
      compareText:
        period === 'all'
          ? 'Bojlar va ofis xarajatlari'
          : `${compareLabel} (${formatCompactCurrency(data.prevExpenses)})`,
      description: 'Xizmat tannarxi va kassa chiqimlari',
      onClick: onNavigate ? () => onNavigate('/cashier') : undefined,
    },
    {
      id: 'profit',
      title: 'SOF FOYDA',
      value: formatCompactCurrency(data.netProfit),
      exactTitle: formatUzbekCurrency(data.netProfit),
      icon: TrendingUp,
      gradientBg: 'from-[#635BFF]/12 via-[#8B5CF6]/[0.04] to-transparent',
      iconBox: 'bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF]',
      accentText: 'text-[#635BFF]',
      growth: profitGrowth,
      invertPolarity: false,
      compareText:
        period === 'all'
          ? 'Daromad minus xarajatlar'
          : `${compareLabel} (${formatCompactCurrency(data.prevNetProfit)})`,
      description: 'Daromad − xarajatlar sof natijasi',
      onClick: onNavigate ? () => onNavigate('/reports') : undefined,
    },
    {
      id: 'customers',
      title: 'JAMI MIJOZLAR',
      value: `${new Intl.NumberFormat('uz-UZ').format(data.totalCustomers)} ta`,
      exactTitle: `${data.totalCustomers} nafar mijoz`,
      icon: Users,
      gradientBg: 'from-blue-500/10 via-blue-500/[0.03] to-transparent',
      iconBox: 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400',
      accentText: 'text-blue-600 dark:text-blue-400',
      growth: custGrowth,
      invertPolarity: false,
      compareText:
        period === 'all'
          ? `${data.activeCustomers} ta faol mijoz`
          : `+${data.newCustomers} ta yangi (${compareLabel})`,
      description: `Faol: ${data.activeCustomers} ta · Yangi: ${data.newCustomers} ta`,
      onClick: onNavigate ? () => onNavigate('/clients') : undefined,
    },
  ]

  return (
    <section aria-label="Asosiy KPI ko'rsatkichlari" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.icon
        const interactive = Boolean(card.onClick)
        return (
          <div
            key={card.id}
            role={interactive ? 'button' : undefined}
            tabIndex={interactive ? 0 : undefined}
            onClick={card.onClick}
            onKeyDown={
              interactive
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      card.onClick?.()
                    }
                  }
                : undefined
            }
            title={card.exactTitle}
            className={clsx(
              'group relative overflow-hidden rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5',
              'shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] transition-all duration-200',
              'hover:-translate-y-0.5 hover:shadow-[0_10px_25px_-8px_rgba(99,91,255,0.16)]',
              interactive && 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]'
            )}
          >
            {/* Subtle corner gradient */}
            <div
              aria-hidden="true"
              className={clsx(
                'pointer-events-none absolute inset-0 bg-gradient-to-br opacity-80 transition-opacity group-hover:opacity-100',
                card.gradientBg
              )}
            />

            <div className="relative z-10 flex flex-col justify-between h-full gap-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11.5px] font-bold tracking-[0.06em] text-[#78819B] dark:text-slate-400">
                    {card.title}
                  </p>
                  <p className="mt-2 text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#151A35] dark:text-white tabular-nums leading-none">
                    {card.value}
                  </p>
                </div>

                <div
                  className={clsx(
                    'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105',
                    card.iconBox
                  )}
                >
                  <Icon size={20} strokeWidth={2} />
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-[#F1F3F9] dark:border-slate-800/80">
                <GrowthIndicator
                  pct={card.growth}
                  invertPolarity={card.invertPolarity}
                  compareText={card.compareText}
                />
                <p className="text-[11.5px] text-[#78819B] dark:text-slate-500 truncate">
                  {card.description}
                </p>
              </div>
            </div>
          </div>
        )
      })}
    </section>
  )
}
