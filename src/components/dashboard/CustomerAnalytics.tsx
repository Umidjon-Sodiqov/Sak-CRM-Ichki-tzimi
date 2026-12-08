import { useMemo } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts'
import { Users } from 'lucide-react'
import { subDays, format } from 'date-fns'
import type { Client } from '../../types'
import { toSafeDate } from '../../lib/dateUtils'

interface CustomerAnalyticsProps {
  clients: Client[]
  isLoading: boolean
}

export default function CustomerAnalytics({
  clients,
  isLoading,
}: CustomerAnalyticsProps) {
  const analytics = useMemo(() => {
    const valid = clients.filter((c) => !c.deleted_at)
    const now = new Date()
    const thirtyDaysAgoMs = subDays(now, 30).getTime()

    // Identify unique vs repeat customers by phone or normalized full name
    const identityCount = new Map<string, number>()
    valid.forEach((c) => {
      const phoneKey = (c.phone || '').replace(/\D/g, '')
      const nameKey = `${c.first_name || ''} ${c.last_name || ''}`.trim().toLowerCase()
      const key = phoneKey.length >= 7 ? `p:${phoneKey}` : nameKey ? `n:${nameKey}` : `id:${c.id}`
      identityCount.set(key, (identityCount.get(key) || 0) + 1)
    })

    const repeatCount = Array.from(identityCount.values()).filter((count) => count > 1).length
    const newCount = valid.filter((c) => {
      const d = toSafeDate(c.created_at)
      return d ? d.getTime() >= thirtyDaysAgoMs : false
    }).length
    const activeCount = valid.filter(
      (c) => c.status === 'active' || c.status === 'completed' || c.status === 'pending'
    ).length

    // Last 7 days new customer acquisition bars
    const dayBuckets = new Map<string, { label: string; count: number }>()
    for (let i = 6; i >= 0; i--) {
      const d = subDays(now, i)
      const k = format(d, 'yyyy-MM-dd')
      dayBuckets.set(k, { label: format(d, 'dd.MM'), count: 0 })
    }

    valid.forEach((c) => {
      const d = toSafeDate(c.created_at)
      if (!d) return
      const k = format(d, 'yyyy-MM-dd')
      const b = dayBuckets.get(k)
      if (b) b.count += 1
    })

    const dailySeries = Array.from(dayBuckets.values())
    const maxDay = Math.max(...dailySeries.map((d) => d.count), 1)

    return {
      total: valid.length,
      newCount,
      activeCount,
      repeatCount,
      dailySeries,
      maxDay,
    }
  }, [clients])

  if (isLoading) {
    return (
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 h-[310px] animate-pulse" />
    )
  }

  const metrics = [
    { label: 'Jami mijozlar', value: analytics.total, tone: 'text-[#151A35] dark:text-white' },
    { label: 'Yangi (30 kun)', value: analytics.newCount, tone: 'text-[#635BFF]' },
    { label: 'Faol mijozlar', value: analytics.activeCount, tone: 'text-[#10B981]' },
    { label: 'Takroriy mijozlar', value: analytics.repeatCount, tone: 'text-[#8B5CF6]' },
  ]

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Users size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
              Mijozlar Tahlili
            </h3>
            <p className="text-[11px] text-[#78819B] dark:text-slate-400">
              Oxirgi 7 kunlik o&apos;sish va segmentlar
            </p>
          </div>
        </div>
      </div>

      {/* 4 compact stat readouts without nested borders */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 py-2 border-y border-[#F1F3F9] dark:border-slate-800/80 mb-3">
        {metrics.map((m) => (
          <div key={m.label} className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[#78819B] dark:text-slate-400 truncate">
              {m.label}
            </span>
            <span className={`text-sm font-extrabold tabular-nums shrink-0 ${m.tone}`}>
              {m.value}
            </span>
          </div>
        ))}
      </div>

      {/* 7-day acquisition bar chart */}
      <div className="w-full h-[116px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={analytics.dailySeries} margin={{ top: 4, right: 2, left: -24, bottom: 0 }}>
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#78819B', fontSize: 10 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              tick={{ fill: '#78819B', fontSize: 10 }}
            />
            <Tooltip
              formatter={(val: any) => [`${val} ta mijoz`, 'Yangi']}
              contentStyle={{
                borderRadius: '10px',
                border: 'none',
                backgroundColor: '#151A35',
                color: '#fff',
                fontSize: '12px',
              }}
              cursor={{ fill: 'rgba(99, 91, 255, 0.06)' }}
            />
            <Bar dataKey="count" radius={[5, 5, 0, 0]} barSize={18} animationDuration={450}>
              {analytics.dailySeries.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.count === analytics.maxDay && entry.count > 0 ? '#635BFF' : '#93C5FD'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
