import { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import { Users, Power, Wallet } from 'lucide-react'
import type { Client } from '../../types'
import {
  buildDailyRevenueSeries,
  type ManagersSummaryMetrics,
} from './managerTypes'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'

interface ManagersAnalyticsProps {
  clients: Client[]
  summary: ManagersSummaryMetrics
  isLoading?: boolean
}

type RangeDays = 7 | 14 | 30

function formatAxisMln(value: number): string {
  if (value === 0) return '0'
  if (value >= 1_000_000) {
    const mln = value / 1_000_000
    return `${Number.isInteger(mln) ? mln : mln.toFixed(1)} mln`
  }
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`
  return String(value)
}

export default function ManagersAnalytics({
  clients,
  summary,
  isLoading,
}: ManagersAnalyticsProps) {
  const [rangeDays, setRangeDays] = useState<RangeDays>(30)

  const dailyData = useMemo(
    () => buildDailyRevenueSeries(clients, rangeDays),
    [clients, rangeDays]
  )

  const donutData = useMemo(() => {
    const hasProfit = summary.totalNetProfit > 0
    return [
      {
        name: 'Menejer ulushi',
        value: hasProfit ? summary.totalCommission : 40,
        actualAmount: summary.totalCommission,
        pct: 40,
        color: '#635BFF',
      },
      {
        name: 'Tashkilot ulushi',
        value: hasProfit ? summary.companyShare : 60,
        actualAmount: summary.companyShare,
        pct: 60,
        color: '#E6E9F8',
      },
    ]
  }, [summary.totalNetProfit, summary.totalCommission, summary.companyShare])

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 p-5 h-[310px] animate-pulse">
          <div className="h-5 w-52 rounded bg-slate-200 dark:bg-slate-800 mb-5" />
          <div className="h-[220px] rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
        <div className="lg:col-span-5 bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 p-5 h-[310px] animate-pulse">
          <div className="h-5 w-40 rounded bg-slate-200 dark:bg-slate-800 mb-5" />
          <div className="h-[180px] rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Panel A — Menejerlar tushumi (so'nggi 30 kun) */}
      <div className="lg:col-span-7 bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_14px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between">
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EEF0FF] dark:bg-[#635BFF]/15 text-[#635BFF] dark:text-indigo-300 flex items-center justify-center shrink-0">
              <Users size={16} />
            </div>
            <h2 className="text-[15px] font-bold text-[#151A35] dark:text-white tracking-tight">
              Menejerlar tushumi (so'nggi {rangeDays} kun)
            </h2>
          </div>

          <div className="inline-flex items-center p-0.5 rounded-xl bg-[#F4F6FC] dark:bg-slate-900 border border-[#E7EAF3] dark:border-slate-800">
            {([7, 14, 30] as RangeDays[]).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={clsx(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all',
                  rangeDays === days
                    ? 'bg-[#635BFF] text-white shadow-2xs'
                    : 'text-[#78819B] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white'
                )}
              >
                {days}k
              </button>
            ))}
          </div>
        </div>

        <div className="h-[225px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={dailyData}
              margin={{ top: 10, right: 6, left: -6, bottom: 0 }}
              barCategoryGap={rangeDays === 30 ? '26%' : '32%'}
            >
              <defs>
                <linearGradient id="managersRevenueBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#635BFF" stopOpacity={0.98} />
                  <stop offset="100%" stopColor="#A78BFA" stopOpacity={0.42} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E7EAF3"
                strokeOpacity={0.85}
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#78819B', fontSize: 11, fontWeight: 500 }}
                interval={rangeDays === 30 ? 3 : rangeDays === 14 ? 1 : 0}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#78819B', fontSize: 11, fontWeight: 500 }}
                tickFormatter={(v) => formatAxisMln(Number(v))}
                width={48}
              />
              <Tooltip
                cursor={{ fill: 'rgba(99, 91, 255, 0.06)', radius: 6 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null
                  const row = payload[0].payload
                  return (
                    <div className="bg-[#151A35] text-white px-3.5 py-2 rounded-xl shadow-xl text-xs text-center space-y-0.5">
                      <p className="text-[11px] font-medium text-slate-300">{row.fullDate}</p>
                      <p className="text-[13px] font-bold tabular-nums">
                        {formatUzbekCurrency(row.revenue)}
                      </p>
                      <p className="text-[10.5px] text-emerald-400 tabular-nums">
                        Ulush (40%): +{formatUzbekCurrency(row.commission)} · {row.clientsCount} ta
                      </p>
                    </div>
                  )
                }}
              />
              <Bar
                dataKey="revenue"
                fill="url(#managersRevenueBarGrad)"
                radius={[6, 6, 0, 0]}
                maxBarSize={22}
                animationDuration={600}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Panel B — Menejerlar ulushi */}
      <div className="lg:col-span-5 bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_14px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#EEF0FF] dark:bg-[#635BFF]/15 text-[#635BFF] dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Power size={16} />
          </div>
          <h2 className="text-[15px] font-bold text-[#151A35] dark:text-white tracking-tight">
            Menejerlar ulushi
          </h2>
        </div>

        {/* Middle Row: Donut Left + Legend Right */}
        <div className="flex items-center gap-3.5 my-auto">
          <div className="relative w-[124px] h-[124px] 2xl:w-[142px] 2xl:h-[142px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  startAngle={90}
                  endAngle={-270}
                  innerRadius="68%"
                  outerRadius="94%"
                  paddingAngle={2}
                  cornerRadius={8}
                  stroke="none"
                  animationDuration={650}
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const d = payload[0].payload
                    return (
                      <div className="bg-[#151A35] text-white px-3 py-1.5 rounded-xl shadow-xl text-xs">
                        <p className="font-semibold">{d.name} ({d.pct}%)</p>
                        <p className="font-bold tabular-nums">{formatUzbekCurrency(d.actualAmount)}</p>
                      </div>
                    )
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
              <span className="text-xl font-extrabold text-[#151A35] dark:text-white leading-none tabular-nums">
                40%
              </span>
              <span className="text-[10px] font-medium text-[#78819B] dark:text-slate-400 mt-1">
                Umumiy ulush
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#635BFF] shrink-0" />
                <span className="font-medium text-[#151A35] dark:text-slate-200 truncate">
                  Menejer ulushi
                </span>
              </div>
              <span className="font-bold text-[#151A35] dark:text-white tabular-nums shrink-0">
                40%
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C7D2FE] shrink-0" />
                <span className="font-medium text-[#151A35] dark:text-slate-200 truncate">
                  Tashkilot ulushi
                </span>
              </div>
              <span className="font-bold text-[#151A35] dark:text-white tabular-nums shrink-0">
                60%
              </span>
            </div>

            <div className="pt-2 border-t border-[#F0F2F8] dark:border-slate-800 text-[11px] text-[#78819B] dark:text-slate-400 flex items-center justify-between">
              <span>Jami ulush:</span>
              <strong className="text-[#635BFF] dark:text-indigo-300 tabular-nums">
                {formatUzbekCurrency(summary.totalCommission)}
              </strong>
            </div>
          </div>
        </div>

        {/* Bottom Mint Card: Bugungi menejer ulushi */}
        <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/25">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-[#10B981] flex items-center justify-center shrink-0">
            <Wallet size={19} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
              Bugungi menejer ulushi
            </p>
            <p className="text-[15px] font-extrabold text-[#151A35] dark:text-white tabular-nums truncate">
              {formatUzbekCurrency(summary.todayCommission)}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
