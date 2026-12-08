import { useMemo } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts'
import { Briefcase } from 'lucide-react'
import type { Client } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'
import { formatCompactCurrency } from './dashboardUtils'

interface ServiceAnalyticsProps {
  clients: Client[]
  isLoading: boolean
}

const BAR_COLORS = ['#635BFF', '#8B5CF6', '#10B981', '#3B82F6', '#F59E0B']

export default function ServiceAnalytics({
  clients,
  isLoading,
}: ServiceAnalyticsProps) {
  const servicesData = useMemo(() => {
    const valid = clients.filter((c) => !c.deleted_at)
    const map = new Map<string, { name: string; revenue: number; count: number }>()

    valid.forEach((c) => {
      const rawName = (c.service_type || 'Boshqa xizmat').trim()
      const price = Number(c.service_price ?? c.amount ?? 0) || 0
      const prev = map.get(rawName) || { name: rawName, revenue: 0, count: 0 }
      prev.revenue += price
      prev.count += 1
      map.set(rawName, prev)
    })

    const totalRev = Array.from(map.values()).reduce((s, item) => s + item.revenue, 0)
    const top = Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue || b.count - a.count)
      .slice(0, 5)
      .map((item) => ({
        ...item,
        shortName: item.name.length > 22 ? `${item.name.slice(0, 20)}…` : item.name,
        sharePct: totalRev > 0 ? Math.round((item.revenue / totalRev) * 100) : 0,
      }))

    return { top, totalRev }
  }, [clients])

  if (isLoading) {
    return (
      <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 h-[310px] animate-pulse" />
    )
  }

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-500/15 text-[#8B5CF6] flex items-center justify-center shrink-0">
            <Briefcase size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
              Xizmatlar Tahlili
            </h3>
            <p className="text-[11px] text-[#78819B] dark:text-slate-400">
              Eng ko&apos;p sotilgan xizmatlar va ulushi
            </p>
          </div>
        </div>
      </div>

      {servicesData.top.length === 0 ? (
        <div className="h-[200px] flex flex-col items-center justify-center text-center text-xs text-[#78819B] dark:text-slate-400">
          Xizmatlar bo&apos;yicha ma&apos;lumot hali kiritilmagan
        </div>
      ) : (
        <div className="space-y-3 my-auto">
          <div className="w-full h-[146px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={servicesData.top}
                layout="vertical"
                margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
              >
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={118}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#5B647D', fontSize: 11, fontWeight: 500 }}
                />
                <Tooltip
                  formatter={(val: any, _name: any, props: any) => [
                    `${formatUzbekCurrency(Number(val || 0))} (${props?.payload?.count || 0} ta · ${props?.payload?.sharePct || 0}%)`,
                    props?.payload?.name || 'Xizmat',
                  ]}
                  contentStyle={{
                    borderRadius: '10px',
                    border: 'none',
                    backgroundColor: '#151A35',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                  cursor={{ fill: 'rgba(99, 91, 255, 0.05)' }}
                />
                <Bar dataKey="revenue" radius={[0, 6, 6, 0]} barSize={14} animationDuration={500}>
                  {servicesData.top.map((_, idx) => (
                    <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#F1F3F9] dark:border-slate-800/80">
            {servicesData.top.slice(0, 3).map((srv, idx) => (
              <div key={srv.name} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 min-w-0 text-[#5B647D] dark:text-slate-300">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: BAR_COLORS[idx % BAR_COLORS.length] }}
                  />
                  <span className="truncate">{srv.name}</span>
                </span>
                <span className="font-bold text-[#151A35] dark:text-white tabular-nums shrink-0">
                  {formatCompactCurrency(srv.revenue)}{' '}
                  <span className="text-[11px] font-medium text-[#78819B]">
                    ({srv.sharePct}%)
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
