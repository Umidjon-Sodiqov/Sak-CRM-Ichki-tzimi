import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { BarChart3 } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'

export interface DailyFinancialPoint {
  dateKey: string
  label: string
  kirim: number
  chiqim: number
  sofFoyda: number
}

interface ProfitLossChartProps {
  data: DailyFinancialPoint[]
}

function formatCompactAxis(value: number): string {
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)} mlrd`
  if (abs >= 1_000_000) return `${Math.round((value / 1_000_000) * 10) / 10} mln`
  if (abs >= 1_000) return `${Math.round(value / 1_000)} ming`
  return String(value)
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl bg-[#151A35] text-white px-3.5 py-2.5 shadow-xl border border-white/10 text-xs space-y-1 min-w-[170px]">
      <p className="font-bold text-slate-200 border-b border-white/10 pb-1 mb-1">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
            <span>{entry.name}</span>
          </span>
          <span className="font-bold tabular-nums">{formatUzbekCurrency(Number(entry.value || 0))}</span>
        </div>
      ))}
    </div>
  )
}

export default function ProfitLossChart({ data }: ProfitLossChartProps) {
  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 sm:p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between h-full">
      {/* Header & Legend */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
            <BarChart3 size={15} />
          </div>
          <h3 className="text-[13.5px] font-bold text-[#151A35] dark:text-white truncate">
            Kirim, chiqim va sof foyda (oxirgi 7 kun)
          </h3>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-semibold text-[#5B647D] dark:text-slate-300 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#10B981]" />
            <span>Kirim</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FB7185]" />
            <span>Chiqim</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#635BFF]" />
            <span>Sof foyda</span>
          </span>
        </div>
      </div>

      {/* Chart Area */}
      <div className="w-full h-[180px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 6, left: -12, bottom: 0 }} barGap={4}>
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
              tick={{ fill: '#78819B', fontSize: 10.5 }}
              tickFormatter={formatCompactAxis}
              width={56}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(99, 91, 255, 0.05)' }} />
            <Bar
              dataKey="kirim"
              name="Kirim"
              fill="#34D399"
              radius={[5, 5, 0, 0]}
              barSize={12}
              animationDuration={500}
            />
            <Bar
              dataKey="chiqim"
              name="Chiqim"
              fill="#FB7185"
              radius={[5, 5, 0, 0]}
              barSize={9}
              animationDuration={500}
            />
            <Line
              type="monotone"
              dataKey="sofFoyda"
              name="Sof foyda"
              stroke="#635BFF"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#635BFF', strokeWidth: 2 }}
              activeDot={{ r: 5, fill: '#635BFF', stroke: '#FFFFFF', strokeWidth: 2 }}
              animationDuration={600}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
