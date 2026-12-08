import { useMemo } from 'react'
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts'
import { FileCheck2 } from 'lucide-react'
import type { Client } from '../../types'

interface ApplicationStatisticsProps {
  clients: Client[]
  isLoading: boolean
}

export default function ApplicationStatistics({
  clients,
  isLoading,
}: ApplicationStatisticsProps) {
  const stats = useMemo(() => {
    const activeList = clients.filter((c) => !c.deleted_at)
    const total = activeList.length
    const pendingNew = activeList.filter(
      (c) => c.status === 'pending' && c.payment_status !== 'completed' && c.payment_status !== 'paid'
    ).length
    const approved = activeList.filter(
      (c) =>
        c.status === 'completed' ||
        c.status === 'active' ||
        c.payment_status === 'completed' ||
        c.payment_status === 'paid'
    ).length
    const cancelled = activeList.filter(
      (c) => c.status === 'inactive' || c.status === 'blocked' || c.status === 'expired'
    ).length

    return {
      total,
      pendingNew,
      approved,
      cancelled,
      chartData: [
        { name: 'Tasdiqlangan', value: approved, color: '#10B981' },
        { name: 'Yangi (Kutilmoqda)', value: pendingNew, color: '#F59E0B' },
        { name: 'Bekor qilingan', value: cancelled, color: '#EF4444' },
      ].filter((d) => d.value > 0),
    }
  }, [clients])

  if (isLoading) {
    return (
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 h-[310px] animate-pulse" />
    )
  }

  const displayData =
    stats.chartData.length > 0
      ? stats.chartData
      : [{ name: 'Maʼlumot yoʻq', value: 1, color: '#E2E8F0' }]

  const rows = [
    { label: 'Jami arizalar', value: stats.total, color: 'bg-[#635BFF]', textColor: 'text-[#151A35] dark:text-white' },
    { label: 'Yangi arizalar', value: stats.pendingNew, color: 'bg-[#F59E0B]', textColor: 'text-[#F59E0B]' },
    { label: 'Tasdiqlangan arizalar', value: stats.approved, color: 'bg-[#10B981]', textColor: 'text-[#10B981]' },
    { label: 'Bekor qilingan arizalar', value: stats.cancelled, color: 'bg-[#EF4444]', textColor: 'text-[#EF4444]' },
  ]

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
            <FileCheck2 size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
              Arizalar Statistikasi
            </h3>
            <p className="text-[11px] text-[#78819B] dark:text-slate-400">
              Holatlar bo&apos;yicha taqsimot
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 my-auto">
        <div className="relative w-[132px] h-[132px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={displayData}
                cx="50%"
                cy="50%"
                innerRadius={42}
                outerRadius={58}
                paddingAngle={stats.chartData.length > 1 ? 3 : 0}
                dataKey="value"
                stroke="none"
                startAngle={90}
                endAngle={-270}
              >
                {displayData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              {stats.total > 0 && (
                <Tooltip
                  formatter={(val: any, name: any) => [`${val} ta`, name]}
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
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10.5px] font-medium text-[#78819B] dark:text-slate-400">
              Jami
            </span>
            <span className="text-lg font-extrabold text-[#151A35] dark:text-white tabular-nums leading-tight">
              {stats.total}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-2.5">
          {rows.map((row) => {
            const pct = stats.total > 0 ? Math.round((row.value / stats.total) * 100) : 0
            return (
              <div key={row.label} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 text-[#5B647D] dark:text-slate-300 font-medium min-w-0 truncate">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${row.color}`} />
                  <span className="truncate">{row.label}</span>
                </span>
                <span className={`font-bold tabular-nums shrink-0 ${row.textColor}`}>
                  {row.value} ta{' '}
                  {row.label !== 'Jami arizalar' && (
                    <span className="text-[11px] font-medium text-[#78819B] dark:text-slate-500">
                      ({pct}%)
                    </span>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
