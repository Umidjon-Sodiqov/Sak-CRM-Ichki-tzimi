import { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import { BarChart3, PieChart as PieChartIcon, Crown, ArrowRight } from 'lucide-react'
import {
  format,
  subDays,
  subWeeks,
  subMonths,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
} from 'date-fns'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import type { Client, Expense, Payment } from '../../types'
import { toSafeDate } from '../../lib/dateUtils'
import { formatUzbekCurrency } from '../../lib/services'
import { isClientPaidRecord } from '../../hooks/useMonthlyFinancials'
import {
  UZ_MONTHS_SHORT,
  formatCompactCurrency,
  formatShortAxisMoney,
} from './dashboardUtils'

export type ChartGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly'

interface FinancialAnalyticsProps {
  clients: Client[]
  payments: Payment[]
  expenses: Expense[]
  isLoading: boolean
  periodRevenue: number
  periodExpenses: number
  periodNetProfit: number
  isSuperAdminOrAdmin: boolean
}

interface DynamicsPoint {
  key: string
  label: string
  revenue: number
  expenses: number
  netProfit: number
}

const GRANULARITY_TABS: { id: ChartGranularity; label: string }[] = [
  { id: 'daily', label: 'Kunlik' },
  { id: 'weekly', label: 'Haftalik' },
  { id: 'monthly', label: 'Oylik' },
  { id: 'yearly', label: 'Yillik' },
]

const DynamicsTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl bg-[#151A35] text-white px-3.5 py-2.5 shadow-xl border border-white/10 text-xs space-y-1.5 min-w-[190px]">
      <p className="font-bold text-slate-200 border-b border-white/10 pb-1">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color }}
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-bold tabular-nums">
            {formatUzbekCurrency(Number(entry.value || 0))}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function FinancialAnalytics({
  clients,
  payments,
  expenses,
  isLoading,
  periodRevenue,
  periodExpenses,
  periodNetProfit,
  isSuperAdminOrAdmin,
}: FinancialAnalyticsProps) {
  const [granularity, setGranularity] = useState<ChartGranularity>('daily')

  const chartSeries = useMemo<DynamicsPoint[]>(() => {
    const now = new Date()
    const paidClients = clients.filter((c) => !c.deleted_at && isClientPaidRecord(c))
    const validPayments = payments.filter((p) => !p.deleted_at && p.payment_status === 'paid')

    if (granularity === 'daily') {
      const days: DynamicsPoint[] = []
      const map = new Map<string, { clientRev: number; paymentRev: number; cost: number; office: number }>()
      for (let i = 13; i >= 0; i--) {
        const d = subDays(now, i)
        const key = format(d, 'yyyy-MM-dd')
        map.set(key, { clientRev: 0, paymentRev: 0, cost: 0, office: 0 })
        days.push({
          key,
          label: `${d.getDate()} ${UZ_MONTHS_SHORT[d.getMonth()]}`,
          revenue: 0,
          expenses: 0,
          netProfit: 0,
        })
      }

      paidClients.forEach((c) => {
        const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
        if (!d) return
        const bucket = map.get(format(d, 'yyyy-MM-dd'))
        if (!bucket) return
        bucket.clientRev += Number(c.service_price ?? c.amount ?? 0) || 0
        bucket.cost += Number(c.service_cost ?? 0) || 0
      })

      validPayments.forEach((p) => {
        const d = toSafeDate(p.payment_date || p.created_at)
        if (!d) return
        const bucket = map.get(format(d, 'yyyy-MM-dd'))
        if (!bucket) return
        bucket.paymentRev += Number(p.amount) || 0
      })

      expenses.forEach((e) => {
        const d = toSafeDate(e.date || e.created_at)
        if (!d) return
        const bucket = map.get(format(d, 'yyyy-MM-dd'))
        if (!bucket) return
        bucket.office += Number(e.amount) || 0
      })

      return days.map((pt) => {
        const b = map.get(pt.key)!
        const rev = Math.max(b.clientRev, b.paymentRev)
        const exp = b.cost + b.office
        return { ...pt, revenue: rev, expenses: exp, netProfit: rev - exp }
      })
    }

    if (granularity === 'weekly') {
      const weeks: { key: string; label: string; start: Date; end: Date }[] = []
      for (let i = 7; i >= 0; i--) {
        const ref = subWeeks(now, i)
        const start = startOfWeek(ref, { weekStartsOn: 1 })
        const end = endOfWeek(ref, { weekStartsOn: 1 })
        weeks.push({
          key: format(start, 'yyyy-MM-dd'),
          label: `${format(start, 'dd.MM')}`,
          start,
          end,
        })
      }

      return weeks.map((w) => {
        const sMs = w.start.getTime()
        const eMs = w.end.getTime()
        let clientRev = 0
        let paymentRev = 0
        let cost = 0
        let office = 0

        paidClients.forEach((c) => {
          const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
          if (!d) return
          const t = d.getTime()
          if (t >= sMs && t <= eMs) {
            clientRev += Number(c.service_price ?? c.amount ?? 0) || 0
            cost += Number(c.service_cost ?? 0) || 0
          }
        })

        validPayments.forEach((p) => {
          const d = toSafeDate(p.payment_date || p.created_at)
          if (!d) return
          const t = d.getTime()
          if (t >= sMs && t <= eMs) {
            paymentRev += Number(p.amount) || 0
          }
        })

        expenses.forEach((e) => {
          const d = toSafeDate(e.date || e.created_at)
          if (!d) return
          const t = d.getTime()
          if (t >= sMs && t <= eMs) {
            office += Number(e.amount) || 0
          }
        })

        const rev = Math.max(clientRev, paymentRev)
        const exp = cost + office
        return { key: w.key, label: w.label, revenue: rev, expenses: exp, netProfit: rev - exp }
      })
    }

    if (granularity === 'monthly') {
      const months: { key: string; label: string; start: Date; end: Date }[] = []
      for (let i = 11; i >= 0; i--) {
        const ref = subMonths(now, i)
        const start = startOfMonth(ref)
        const end = endOfMonth(ref)
        months.push({
          key: format(start, 'yyyy-MM'),
          label: `${UZ_MONTHS_SHORT[start.getMonth()]} ${String(start.getFullYear()).slice(-2)}`,
          start,
          end,
        })
      }

      return months.map((m) => {
        const sMs = m.start.getTime()
        const eMs = m.end.getTime()
        let clientRev = 0
        let paymentRev = 0
        let cost = 0
        let office = 0

        paidClients.forEach((c) => {
          const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
          if (!d) return
          const t = d.getTime()
          if (t >= sMs && t <= eMs) {
            clientRev += Number(c.service_price ?? c.amount ?? 0) || 0
            cost += Number(c.service_cost ?? 0) || 0
          }
        })

        validPayments.forEach((p) => {
          const d = toSafeDate(p.payment_date || p.created_at)
          if (!d) return
          const t = d.getTime()
          if (t >= sMs && t <= eMs) {
            paymentRev += Number(p.amount) || 0
          }
        })

        expenses.forEach((e) => {
          const d = toSafeDate(e.date || e.created_at)
          if (!d) return
          const t = d.getTime()
          if (t >= sMs && t <= eMs) {
            office += Number(e.amount) || 0
          }
        })

        const rev = Math.max(clientRev, paymentRev)
        const exp = cost + office
        return { key: m.key, label: m.label, revenue: rev, expenses: exp, netProfit: rev - exp }
      })
    }

    // Yearly aggregation across all observed years (fallback to last 3 years if sparse)
    const yearMap = new Map<number, { clientRev: number; paymentRev: number; cost: number; office: number }>()
    const ensureYear = (y: number) => {
      if (!yearMap.has(y)) yearMap.set(y, { clientRev: 0, paymentRev: 0, cost: 0, office: 0 })
      return yearMap.get(y)!
    }

    const currentYear = now.getFullYear()
    ensureYear(currentYear - 1)
    ensureYear(currentYear)

    paidClients.forEach((c) => {
      const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
      if (!d) return
      const b = ensureYear(d.getFullYear())
      b.clientRev += Number(c.service_price ?? c.amount ?? 0) || 0
      b.cost += Number(c.service_cost ?? 0) || 0
    })

    validPayments.forEach((p) => {
      const d = toSafeDate(p.payment_date || p.created_at)
      if (!d) return
      const b = ensureYear(d.getFullYear())
      b.paymentRev += Number(p.amount) || 0
    })

    expenses.forEach((e) => {
      const d = toSafeDate(e.date || e.created_at)
      if (!d) return
      const b = ensureYear(d.getFullYear())
      b.office += Number(e.amount) || 0
    })

    return Array.from(yearMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([y, b]) => {
        const rev = Math.max(b.clientRev, b.paymentRev)
        const exp = b.cost + b.office
        return { key: String(y), label: String(y), revenue: rev, expenses: exp, netProfit: rev - exp }
      })
  }, [clients, payments, expenses, granularity])

  const hasChartData = chartSeries.some(
    (p) => p.revenue > 0 || p.expenses > 0 || p.netProfit !== 0
  )

  const safeIncome = Math.max(0, periodRevenue)
  const safeExpense = Math.max(0, periodExpenses)
  const safeProfit = Math.max(0, periodNetProfit)
  const donutTotal = safeIncome + safeExpense + safeProfit

  const donutData =
    donutTotal > 0
      ? [
          { name: 'Tushum', value: safeIncome, color: '#635BFF' },
          { name: 'Chiqim', value: safeExpense, color: '#EF4444' },
          { name: 'Sof foyda', value: safeProfit, color: '#10B981' },
        ]
      : [
          { name: 'Tushum', value: 1, color: '#635BFF' },
          { name: 'Chiqim', value: 1, color: '#EF4444' },
          { name: 'Sof foyda', value: 1, color: '#10B981' },
        ]

  const managerCommissionPool = Math.round(Math.max(0, periodNetProfit) * 0.4)

  if (isLoading) {
    return (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 h-[360px] rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 animate-pulse" />
        <div className="lg:col-span-4 h-[360px] rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 animate-pulse" />
      </section>
    )
  }

  return (
    <section aria-label="Moliyaviy tahlil" className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#151A35] dark:text-white tracking-tight">
            Moliyaviy Tahlil
          </h2>
          <p className="text-xs text-[#78819B] dark:text-slate-400">
            Daromad, xarajatlar va sof foyda dinamikasi real vaqt rejimida
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 8 columns: Composed Revenue, Expense, Net Profit Chart */}
        <div className="lg:col-span-8 rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <BarChart3 size={16} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
                  Daromad va Xarajatlar Dinamikasi
                </h3>
                <div className="flex items-center gap-3 text-[11px] font-semibold text-[#78819B] dark:text-slate-400 mt-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                    <span>Daromad</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                    <span>Xarajatlar</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#635BFF]" />
                    <span>Sof foyda</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Granularity Filter */}
            <div
              role="group"
              aria-label="Grafik davri"
              className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FC] dark:bg-slate-900 border border-[#E7EAF3] dark:border-slate-800 self-start sm:self-auto"
            >
              {GRANULARITY_TABS.map((tab) => {
                const active = granularity === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGranularity(tab.id)}
                    className={clsx(
                      'px-2.5 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer',
                      active
                        ? 'bg-white dark:bg-[#635BFF] text-[#151A35] dark:text-white shadow-xs'
                        : 'text-[#78819B] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white'
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>

          {!hasChartData ? (
            <div className="h-[250px] flex flex-col items-center justify-center text-center rounded-xl bg-[#F8F9FD] dark:bg-slate-900/50 border border-dashed border-[#E7EAF3] dark:border-slate-800 px-4">
              <BarChart3 size={28} className="text-[#CBD5E1] dark:text-slate-600 mb-2" />
              <p className="text-sm font-semibold text-[#151A35] dark:text-slate-200">
                Tanlangan davr bo&apos;yicha moliyaviy ma&apos;lumot topilmadi
              </p>
              <p className="text-xs text-[#78819B] dark:text-slate-400 mt-1">
                Kassa orqali to&apos;lovlar tasdiqlanganda dinamika bu yerda aks etadi.
              </p>
            </div>
          ) : (
            <div className="w-full h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartSeries}
                  margin={{ top: 10, right: 8, left: -8, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF1F8" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#78819B', fontSize: 11, fontWeight: 500 }}
                    dy={6}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#78819B', fontSize: 11 }}
                    tickFormatter={formatShortAxisMoney}
                    width={58}
                  />
                  <Tooltip
                    content={<DynamicsTooltip />}
                    cursor={{ fill: 'rgba(99, 91, 255, 0.05)' }}
                  />
                  <Bar
                    dataKey="revenue"
                    name="Daromad"
                    fill="#10B981"
                    radius={[5, 5, 0, 0]}
                    barSize={granularity === 'yearly' ? 28 : 14}
                    animationDuration={500}
                  />
                  <Bar
                    dataKey="expenses"
                    name="Xarajatlar"
                    fill="#EF4444"
                    radius={[5, 5, 0, 0]}
                    barSize={granularity === 'yearly' ? 24 : 11}
                    animationDuration={500}
                  />
                  <Line
                    type="monotone"
                    dataKey="netProfit"
                    name="Sof foyda"
                    stroke="#635BFF"
                    strokeWidth={2.75}
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#635BFF', strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: '#635BFF', stroke: '#FFFFFF', strokeWidth: 2 }}
                    animationDuration={600}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right 4 columns: Profit Distribution Donut + 40% Manager Commission Banner */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="flex-1 rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <PieChartIcon size={16} />
              </div>
              <h3 className="text-sm font-bold text-[#151A35] dark:text-white">
                Sof foyda taqsimoti
              </h3>
            </div>

            <div className="flex items-center gap-4 my-auto">
              <div className="relative w-[134px] h-[134px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={60}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                      startAngle={90}
                      endAngle={-270}
                    >
                      {donutData.map((entry, idx) => (
                        <Cell
                          key={`cell-${idx}`}
                          fill={entry.color}
                          fillOpacity={donutTotal > 0 ? 1 : 0.35}
                        />
                      ))}
                    </Pie>
                    {donutTotal > 0 && (
                      <Tooltip
                        formatter={(val: any) => formatUzbekCurrency(Number(val || 0))}
                        contentStyle={{
                          borderRadius: '10px',
                          border: 'none',
                          backgroundColor: '#151A35',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                    )}
                  </PieChart>
                </ResponsiveContainer>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                  <span className="text-[10.5px] font-medium text-[#78819B] dark:text-slate-400">
                    Sof foyda
                  </span>
                  <span className="text-[12.5px] font-extrabold text-[#151A35] dark:text-white tabular-nums leading-tight mt-0.5">
                    {formatCompactCurrency(periodNetProfit).replace(" so'm", '')}
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#5B647D] dark:text-slate-300 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#635BFF] shrink-0" />
                    <span>Tushum</span>
                  </span>
                  <span className="font-bold text-[#151A35] dark:text-white tabular-nums truncate">
                    {formatCompactCurrency(safeIncome)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#5B647D] dark:text-slate-300 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] shrink-0" />
                    <span>Chiqim</span>
                  </span>
                  <span className="font-bold text-[#151A35] dark:text-white tabular-nums truncate">
                    {formatCompactCurrency(safeExpense)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#5B647D] dark:text-slate-300 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] shrink-0" />
                    <span>Sof foyda</span>
                  </span>
                  <span className="font-bold text-[#10B981] tabular-nums truncate">
                    {formatCompactCurrency(periodNetProfit)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 40% Manager Commission Highlight Card */}
          <div className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-[#635BFF] via-[#715DF2] to-[#8B5CF6] p-4 sm:p-5 text-white shadow-[0_10px_24px_-8px_rgba(99,91,255,0.5)]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-100">
                  <Crown size={13} className="text-amber-300 shrink-0" />
                  <span>Menejerlar 40% ulushi</span>
                </div>
                <p className="mt-1.5 text-xl font-extrabold tabular-nums tracking-tight">
                  {formatUzbekCurrency(managerCommissionPool)}
                </p>
                <p className="mt-1 text-[11.5px] text-indigo-100/90">
                  Sof foydaning 40% qismi avtomatik hisoblanadi
                </p>
              </div>
            </div>

            {isSuperAdminOrAdmin && (
              <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between">
                <Link
                  to="/managers"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-white hover:text-indigo-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Batafsil ko&apos;rish</span>
                  <ArrowRight size={13} />
                </Link>
                <Link
                  to="/cashier"
                  className="text-[11px] font-semibold text-indigo-100 hover:text-white underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Kassa to&apos;lovlari
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
