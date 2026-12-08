import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts'
import { PieChart as PieChartIcon } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'

interface ProfitDistributionChartProps {
  income: number
  expense: number
  netProfit: number
  periodLabel?: string
  onTogglePeriod?: () => void
}

function formatCompactSum(val: number): string {
  const sign = val > 0 ? '+' : val < 0 ? '-' : '+'
  const abs = Math.abs(val)
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)} mlrd`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)} mln`
  return `${sign}${new Intl.NumberFormat('uz-UZ').format(abs)} so'm`
}

export default function ProfitDistributionChart({
  income,
  expense,
  netProfit,
  periodLabel = 'Bugun',
  onTogglePeriod,
}: ProfitDistributionChartProps) {
  const safeIncome = Math.max(0, income)
  const safeExpense = Math.max(0, expense)
  const safeProfit = Math.max(0, netProfit)
  const totalBase = safeIncome + safeExpense + safeProfit

  const incomePct = totalBase > 0 ? Math.round((safeIncome / totalBase) * 100) : 0
  const expensePct = totalBase > 0 ? Math.round((safeExpense / totalBase) * 100) : 0
  const profitPct = totalBase > 0 ? Math.max(0, 100 - incomePct - expensePct) : 0

  const chartData =
    totalBase > 0
      ? [
          { name: 'Jami kirim', value: safeIncome, color: '#34D399' },
          { name: 'Jami chiqim', value: safeExpense, color: '#FB7185' },
          { name: 'Sof foyda', value: safeProfit, color: '#635BFF' },
        ]
      : [
          { name: 'Jami kirim', value: 1, color: '#34D399' },
          { name: 'Jami chiqim', value: 1, color: '#FB7185' },
          { name: 'Sof foyda', value: 1, color: '#635BFF' },
        ]

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 sm:p-5 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
            <PieChartIcon size={15} />
          </div>
          <h3 className="text-[13.5px] font-bold text-[#151A35] dark:text-white truncate">
            Umumiy P&amp;L taqsimoti
          </h3>
        </div>
        {onTogglePeriod && (
          <button
            type="button"
            onClick={onTogglePeriod}
            className="px-2.5 py-1 rounded-lg bg-[#F4F6FC] dark:bg-slate-800 text-[11px] font-semibold text-[#5B647D] dark:text-slate-300 hover:text-[#635BFF] transition-colors cursor-pointer shrink-0"
          >
            {periodLabel}
          </button>
        )}
      </div>

      {/* Donut + Legend */}
      <div className="flex flex-col sm:flex-row items-center gap-4 my-auto">
        <div className="relative w-[142px] h-[142px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={46}
                outerRadius={64}
                paddingAngle={3}
                dataKey="value"
                stroke="none"
                startAngle={90}
                endAngle={-270}
              >
                {chartData.map((entry, idx) => (
                  <Cell
                    key={`cell-${idx}`}
                    fill={entry.color}
                    fillOpacity={totalBase > 0 ? 1 : 0.72}
                  />
                ))}
              </Pie>
              {totalBase > 0 && (
                <Tooltip
                  formatter={(value: any) => formatUzbekCurrency(Number(value || 0))}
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

          {/* Center label */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
            <span className="text-[10.5px] font-medium text-[#78819B]">Sof foyda</span>
            <span className="text-[13px] font-extrabold text-[#151A35] dark:text-white tabular-nums leading-tight mt-0.5">
              {formatCompactSum(netProfit)}
            </span>
          </div>
        </div>

        {/* Right Breakdown List */}
        <div className="flex-1 w-full space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[#5B647D] dark:text-slate-300 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-[#34D399] shrink-0" />
              <span>Jami kirim</span>
            </span>
            <span className="font-bold text-[#151A35] dark:text-white tabular-nums text-right">
              {formatUzbekCurrency(safeIncome)}{' '}
              <span className="font-medium text-[#78819B]">({incomePct}%)</span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[#5B647D] dark:text-slate-300 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FB7185] shrink-0" />
              <span>Jami chiqim</span>
            </span>
            <span className="font-bold text-[#151A35] dark:text-white tabular-nums text-right">
              {formatUzbekCurrency(safeExpense)}{' '}
              <span className="font-medium text-[#78819B]">({expensePct}%)</span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[#5B647D] dark:text-slate-300 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-[#635BFF] shrink-0" />
              <span>Sof foyda</span>
            </span>
            <span className="font-bold text-[#151A35] dark:text-white tabular-nums text-right">
              {formatUzbekCurrency(netProfit)}{' '}
              <span className="font-medium text-[#78819B]">({profitPct}%)</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
