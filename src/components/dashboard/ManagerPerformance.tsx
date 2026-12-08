import { useMemo } from 'react'
import { Award, Eye, ArrowRight, CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  isWithinInterval,
} from 'date-fns'
import clsx from 'clsx'
import type { Client, Profile } from '../../types'
import { computeManagerCommissions, type DailySettlement } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { toSafeDate } from '../../lib/dateUtils'
import { formatCompactCurrency, type DashboardPeriod } from './dashboardUtils'

interface ManagerPerformanceProps {
  profiles: Profile[]
  clients: Client[]
  settlements: Record<string, DailySettlement>
  period: DashboardPeriod
  isLoading: boolean
  onSelectManager: (managerId: string) => void
}

interface RankedManager {
  id: string
  name: string
  role: string
  avatarUrl: string | null
  phone: string | null
  applicationsCount: number
  revenue: number
  netProfit: number
  commission40: number
  efficiencyPct: number
  settledAllPeriod: boolean
}

export default function ManagerPerformance({
  profiles,
  clients,
  settlements,
  period,
  isLoading,
  onSelectManager,
}: ManagerPerformanceProps) {
  const rankedManagers = useMemo<RankedManager[]>(() => {
    const now = new Date()
    let interval: { start: Date; end: Date } | null = null
    if (period === 'today') interval = { start: startOfDay(now), end: endOfDay(now) }
    else if (period === 'week') interval = { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) }
    else if (period === 'month') interval = { start: startOfMonth(now), end: endOfMonth(now) }
    else if (period === 'year') interval = { start: startOfYear(now), end: endOfYear(now) }

    const staff = profiles.filter(
      (p) =>
        p.is_active !== false &&
        !p.deleted_at &&
        !p.is_deleted &&
        (p.role === 'manager' || p.role === 'admin' || p.role === 'super_admin' || p.role === 'cashier')
    )

    const list = staff.map((m) => {
      const stats = computeManagerCommissions(m.id, m.full_name, clients, settlements)

      const matchedClients = interval
        ? stats.clients.filter((c) => {
            const d = toSafeDate(c.created_at)
            return d ? isWithinInterval(d, interval) : false
          })
        : stats.clients

      const revenue = matchedClients.reduce(
        (s, c) => s + (Number(c.service_price ?? c.amount ?? 0) || 0),
        0
      )
      const netProfit = matchedClients.reduce((s, c) => s + (c.calculatedProfit || 0), 0)
      const commission40 = matchedClients.reduce((s, c) => s + (c.calculatedCommission || 0), 0)

      const settledDaysInPeriod = stats.dailyBreakdown.filter((d) => {
        if (!interval) return d.isSettled
        const parsed = toSafeDate(d.date)
        return parsed && isWithinInterval(parsed, interval) && d.isSettled
      })

      return {
        id: m.id,
        name: m.full_name || 'Menejer',
        role: m.role,
        avatarUrl: m.avatar_url || null,
        phone: m.phone || null,
        applicationsCount: matchedClients.length,
        revenue,
        netProfit,
        commission40,
        efficiencyPct: 0,
        settledAllPeriod:
          matchedClients.length > 0 && settledDaysInPeriod.length > 0,
      }
    })

    const maxRevenue = Math.max(...list.map((i) => i.revenue), 1)
    return list
      .map((item) => ({
        ...item,
        efficiencyPct: item.revenue > 0 ? Math.max(8, Math.round((item.revenue / maxRevenue) * 100)) : 0,
      }))
      .sort(
        (a, b) =>
          b.revenue - a.revenue ||
          b.commission40 - a.commission40 ||
          b.applicationsCount - a.applicationsCount
      )
      .slice(0, 7)
  }, [profiles, clients, settlements, period])

  const getPerformanceBadge = (pct: number, count: number) => {
    if (pct >= 80 && count > 0) {
      return { label: 'Top', classes: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' }
    }
    if (pct >= 45 && count > 0) {
      return { label: 'Yuqori', classes: 'bg-indigo-50 text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300' }
    }
    if (count > 0) {
      return { label: 'Barqaror', classes: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' }
    }
    return { label: 'Faol', classes: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' }
  }

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] overflow-hidden flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E7EAF3] dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
            <Award size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
              Menejerlar Samaradorligi
            </h3>
            <p className="text-[11px] text-[#78819B] dark:text-slate-400">
              Arizalar, tushum va 40% ulush bo&apos;yicha reyting
            </p>
          </div>
        </div>

        <Link
          to="/managers"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BFF] hover:text-[#5249F5] whitespace-nowrap shrink-0"
        >
          <span>Barchasi</span>
          <ArrowRight size={13} />
        </Link>
      </div>

      {isLoading ? (
        <div className="p-5 space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      ) : rankedManagers.length === 0 ? (
        <div className="p-10 text-center text-xs text-[#78819B] dark:text-slate-400 my-auto">
          Menejerlar ma&apos;lumotlari topilmadi
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7EAF3] dark:border-slate-800 bg-[#F8F9FD] dark:bg-slate-900/70 text-[11px] font-bold uppercase tracking-wider text-[#78819B] dark:text-slate-400">
                <th className="py-3 px-4 text-center w-12">Rank</th>
                <th className="py-3 px-3">Menejer</th>
                <th className="py-3 px-3 text-center">Arizalar soni</th>
                <th className="py-3 px-3 text-right">Jami tushum</th>
                <th className="py-3 px-3 text-right">Sof foyda</th>
                <th className="py-3 px-3 text-right">40% ulush</th>
                <th className="py-3 px-3 w-36">Samaradorlik</th>
                <th className="py-3 px-4 text-center w-24">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F9] dark:divide-slate-800/80 text-xs">
              {rankedManagers.map((m, index) => {
                const badge = getPerformanceBadge(m.efficiencyPct, m.applicationsCount)
                const initials = m.name
                  .split(' ')
                  .slice(0, 2)
                  .map((p) => p.charAt(0).toUpperCase())
                  .join('')

                return (
                  <tr
                    key={m.id}
                    onClick={() => onSelectManager(m.id)}
                    className="hover:bg-[#F8F9FD] dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 text-center">
                      {index === 0 && m.revenue > 0 ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-700 font-extrabold text-[11px]">
                          1
                        </span>
                      ) : index === 1 && m.revenue > 0 ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-extrabold text-[11px]">
                          2
                        </span>
                      ) : index === 2 && m.revenue > 0 ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-orange-100 text-orange-700 font-extrabold text-[11px]">
                          3
                        </span>
                      ) : (
                        <span className="font-mono text-[#78819B] dark:text-slate-400 tabular-nums">
                          #{index + 1}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2.5 min-w-[160px]">
                        {m.avatarUrl ? (
                          <img
                            src={m.avatarUrl}
                            alt={m.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#E7EAF3] dark:border-slate-700"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                            {initials || 'M'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-[#151A35] dark:text-white truncate">
                              {m.name}
                            </span>
                            {m.settledAllPeriod && (
                              <CheckCircle2 size={12} className="text-[#10B981] shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-[#78819B] dark:text-slate-400 truncate">
                            {m.role === 'super_admin'
                              ? 'Super Admin'
                              : m.role === 'admin'
                              ? 'Admin'
                              : m.role === 'cashier'
                              ? 'Kassir'
                              : 'Menejer'}
                            {m.phone ? ` · ${m.phone}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center font-bold text-[#151A35] dark:text-slate-200 tabular-nums whitespace-nowrap">
                      {m.applicationsCount} ta
                    </td>

                    <td
                      className="py-3.5 px-3 text-right font-bold text-[#151A35] dark:text-white tabular-nums whitespace-nowrap"
                      title={formatUzbekCurrency(m.revenue)}
                    >
                      {formatCompactCurrency(m.revenue)}
                    </td>

                    <td
                      className="py-3.5 px-3 text-right font-semibold text-[#5B647D] dark:text-slate-300 tabular-nums whitespace-nowrap"
                      title={formatUzbekCurrency(m.netProfit)}
                    >
                      {formatCompactCurrency(m.netProfit)}
                    </td>

                    <td
                      className="py-3.5 px-3 text-right font-extrabold text-[#10B981] tabular-nums whitespace-nowrap"
                      title={formatUzbekCurrency(m.commission40)}
                    >
                      {formatCompactCurrency(m.commission40)}
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="space-y-1 min-w-[110px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className={clsx('px-2 py-0.5 rounded-md text-[10px] font-bold', badge.classes)}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-bold text-[#78819B] dark:text-slate-400 tabular-nums">
                            {m.efficiencyPct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F1F3F9] dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] transition-all duration-500"
                            style={{ width: `${m.efficiencyPct}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td
                      className="py-3.5 px-4 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectManager(m.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#635BFF] bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Eye size={12} />
                        <span>Ko&apos;rish</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
