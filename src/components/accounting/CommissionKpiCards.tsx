import React from 'react'
import { Calendar, Sparkles, DollarSign, TrendingUp, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import type { ManagerCommissionStats } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'

interface CommissionKpiCardsProps {
  stats: ManagerCommissionStats
}

export default function CommissionKpiCards({ stats }: CommissionKpiCardsProps) {
  // Compute real month-over-month commission growth from sorted monthlyBreakdown
  const growthInfo = React.useMemo(() => {
    const months = stats.monthlyBreakdown || []
    if (months.length < 2) {
      return { hasComparison: false, pct: 0 }
    }
    const latest = months[0]?.commission || 0
    const prev = months[1]?.commission || 0
    if (prev <= 0) {
      return { hasComparison: latest > 0, pct: latest > 0 ? 100 : 0 }
    }
    const pct = Math.round(((latest - prev) / prev) * 100)
    return { hasComparison: true, pct }
  }, [stats.monthlyBreakdown])

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* Card 1 — Joriy oy ulushi (Green soft background) */}
      <div className="group rounded-[16px] p-4 bg-gradient-to-br from-[#ECFDF5] via-[#F6FEF9] to-white border border-[#D1FAE5] shadow-[0_2px_10px_-3px_rgba(16,185,129,0.12)] hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#065F46] uppercase tracking-wider">
            Joriy oy ulushi
          </span>
          <div className="w-8 h-8 rounded-xl bg-[#10B981] text-white flex items-center justify-center shadow-sm shadow-[#10B981]/25 shrink-0">
            <Calendar size={15} />
          </div>
        </div>

        <div className="mt-2.5 flex items-baseline gap-2 flex-wrap">
          <span className="text-xl font-black text-[#064E3B] tabular-nums tracking-tight">
            +{formatUzbekCurrency(stats.currentMonthCommission)}
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#047857] font-semibold">
            Arizalar: <strong className="font-extrabold">{stats.currentMonthClientsCount} ta</strong>
          </span>

          {growthInfo.hasComparison ? (
            <span
              className={clsx(
                'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-bold tabular-nums',
                growthInfo.pct >= 0
                  ? 'bg-[#10B981]/15 text-[#047857]'
                  : 'bg-[#EF4444]/15 text-[#B91C1C]'
              )}
            >
              {growthInfo.pct >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
              {growthInfo.pct >= 0 ? `+${growthInfo.pct}%` : `${growthInfo.pct}%`}
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-[#059669] bg-[#10B981]/10 px-1.5 py-0.5 rounded-md">
              Joriy oy
            </span>
          )}
        </div>
      </div>

      {/* Card 2 — Bugungi ulush (Orange soft background) */}
      <div className="group rounded-[16px] p-4 bg-gradient-to-br from-[#FFFBEB] via-[#FFFDF5] to-white border border-[#FDE68A] shadow-[0_2px_10px_-3px_rgba(245,158,11,0.12)] hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#92400E] uppercase tracking-wider">
            Bugungi ulush
          </span>
          <div className="w-8 h-8 rounded-xl bg-[#F59E0B] text-white flex items-center justify-center shadow-sm shadow-[#F59E0B]/25 shrink-0">
            <Sparkles size={15} />
          </div>
        </div>

        <div className="mt-2.5">
          <span className="text-xl font-black text-[#78350F] tabular-nums tracking-tight">
            +{formatUzbekCurrency(stats.todayCommission)}
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#B45309] font-semibold">Bugungi arizalar:</span>
          <strong className="font-extrabold text-[#92400E] bg-[#F59E0B]/15 px-1.5 py-0.5 rounded-md tabular-nums">
            {stats.todayClientsCount} ta
          </strong>
        </div>
      </div>

      {/* Card 3 — Jami ishlangan ulush (Blue soft background) */}
      <div className="group rounded-[16px] p-4 bg-gradient-to-br from-[#EFF6FF] via-[#F8FAFF] to-white border border-[#DBEAFE] shadow-[0_2px_10px_-3px_rgba(59,130,246,0.12)] hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#1E3A8A] uppercase tracking-wider">
            Jami ishlangan ulush
          </span>
          <div className="w-8 h-8 rounded-xl bg-[#3B82F6] text-white flex items-center justify-center shadow-sm shadow-[#3B82F6]/25 shrink-0">
            <DollarSign size={15} />
          </div>
        </div>

        <div className="mt-2.5">
          <span className="text-xl font-black text-[#172554] tabular-nums tracking-tight">
            +{formatUzbekCurrency(stats.totalCommission)}
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#1D4ED8] font-semibold">Barcha arizalar:</span>
          <strong className="font-extrabold text-[#1E3A8A] bg-[#3B82F6]/[0.12] px-1.5 py-0.5 rounded-md tabular-nums">
            {stats.totalClientsCount} ta
          </strong>
        </div>
      </div>

      {/* Card 4 — O'rtacha oylik ulush (Purple soft background) */}
      <div className="group rounded-[16px] p-4 bg-gradient-to-br from-[#F5F3FF] via-[#FAF8FF] to-white border border-[#E9D5FF] shadow-[0_2px_10px_-3px_rgba(99,91,255,0.12)] hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#5B21B6] uppercase tracking-wider">
            O&apos;rtacha oylik ulush
          </span>
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] text-white flex items-center justify-center shadow-sm shadow-[#635BFF]/25 shrink-0">
            <TrendingUp size={15} />
          </div>
        </div>

        <div className="mt-2.5">
          <span className="text-xl font-black text-[#2E1065] tabular-nums tracking-tight">
            +{formatUzbekCurrency(stats.averageMonthlyCommission)}
          </span>
        </div>

        <div className="mt-2 text-[11px] text-[#6D28D9] font-semibold truncate">
          {stats.bestMonth
            ? `Eng yaxshi oy: ${stats.bestMonth.monthName}`
            : '1 oy hisobida'}
        </div>
      </div>
    </div>
  )
}
