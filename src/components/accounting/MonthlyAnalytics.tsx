import { useMemo, useState } from 'react'
import { BarChart2, Calendar, ChevronRight, TrendingUp } from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts'
import type { ManagerCommissionStats } from '../../lib/commission'
import type { ManagerPayout } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'

interface MonthlyAnalyticsProps {
  stats: ManagerCommissionStats
  payouts: ManagerPayout[]
  totalPaid: number
  unpaidBalance: number
  onSelectMonthForDaily: (monthKey: string) => void
}

export default function MonthlyAnalytics({
  stats,
  payouts,
  totalPaid,
  unpaidBalance,
  onSelectMonthForDaily,
}: MonthlyAnalyticsProps) {
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('all')

  const filteredMonths = useMemo(() => {
    if (selectedMonthKey === 'all') return stats.monthlyBreakdown
    return stats.monthlyBreakdown.filter((m) => m.monthKey === selectedMonthKey)
  }, [stats.monthlyBreakdown, selectedMonthKey])

  const summary = useMemo(() => {
    if (selectedMonthKey === 'all') {
      return {
        netProfit: stats.totalNetProfit,
        earnedCommission: stats.totalCommission,
        paidAdvances: totalPaid,
        remainingBalance: unpaidBalance,
      }
    }
    const targetMonth = stats.monthlyBreakdown.find((m) => m.monthKey === selectedMonthKey)
    const earned = targetMonth?.commission || 0
    const monthPayouts = payouts
      .filter((p) => p.period === selectedMonthKey || p.date?.startsWith(selectedMonthKey))
      .reduce((acc, p) => acc + Number(p.amount || 0), 0)
    return {
      netProfit: targetMonth?.netProfit || 0,
      earnedCommission: earned,
      paidAdvances: monthPayouts,
      remainingBalance: Math.max(0, earned - monthPayouts),
    }
  }, [selectedMonthKey, stats, payouts, totalPaid, unpaidBalance])

  const chartData = useMemo(() => {
    const source = [...filteredMonths].reverse()
    return source.map((m) => ({
      name: m.monthName,
      Kirim: m.revenue,
      Chiqim: m.cost,
      Ulush: m.commission,
    }))
  }, [filteredMonths])

  if (stats.monthlyBreakdown.length === 0) {
    return (
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] p-10 text-center">
        <BarChart2 size={34} className="mx-auto text-[#CBD5E1] mb-2.5" />
        <p className="text-sm font-bold text-[#151A35]">Oylik tahlil ma&apos;lumotlari mavjud emas</p>
        <p className="text-xs text-[#78819B] mt-1">
          Arizalar qo&apos;shilgandan so&apos;ng oylik kirim, chiqim va 40% ulush grafigi shakllanadi.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header & Month Filter */}
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(21,26,53,0.05)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#151A35] flex items-center gap-2">
              <TrendingUp size={16} className="text-[#635BFF]" />
              <span>Oylik tushum, xarajatlar va 40% ulush tahlili</span>
            </h3>
            <p className="text-xs text-[#78819B] mt-0.5">
              Har bir oy bo&apos;yicha sof foyda, ishlangan ulush va to&apos;lovlar kesimi
            </p>
          </div>

          <select
            value={selectedMonthKey}
            onChange={(e) => setSelectedMonthKey(e.target.value)}
            aria-label="Oylik filtr"
            className="h-9 px-3 rounded-xl border border-[#E7EAF3] bg-[#FAFBFD] text-xs font-bold text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
          >
            <option value="all">Barcha oylar ({stats.monthlyBreakdown.length} oy)</option>
            {stats.monthlyBreakdown.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {m.monthName}
              </option>
            ))}
          </select>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#F4F6FC] border border-[#E7EAF3] p-3">
            <span className="text-[11px] font-semibold text-[#78819B] block">Sof foyda</span>
            <span className="text-sm sm:text-base font-black text-[#151A35] mt-1 block tabular-nums">
              {formatUzbekCurrency(summary.netProfit)}
            </span>
          </div>
          <div className="rounded-xl bg-[#ECFDF5] border border-[#D1FAE5] p-3">
            <span className="text-[11px] font-semibold text-[#047857] block">Ishlangan ulush (40%)</span>
            <span className="text-sm sm:text-base font-black text-[#065F46] mt-1 block tabular-nums">
              +{formatUzbekCurrency(summary.earnedCommission)}
            </span>
          </div>
          <div className="rounded-xl bg-[#EFF6FF] border border-[#DBEAFE] p-3">
            <span className="text-[11px] font-semibold text-[#1D4ED8] block">To&apos;langan avanslar</span>
            <span className="text-sm sm:text-base font-black text-[#1E3A8A] mt-1 block tabular-nums">
              {formatUzbekCurrency(summary.paidAdvances)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3">
            <span className="text-[11px] font-semibold text-[#B45309] block">Qolgan qoldiq</span>
            <span className="text-sm sm:text-base font-black text-[#92400E] mt-1 block tabular-nums">
              {formatUzbekCurrency(summary.remainingBalance)}
            </span>
          </div>
        </div>

        {/* Interactive Recharts Monthly Revenue & Expense Chart */}
        <div className="h-[260px] w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
              <defs>
                <linearGradient id="monthlyRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#635BFF" />
                  <stop offset="100%" stopColor="#8B5CF6" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E7EAF3" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#78819B', fontWeight: 600 }}
                axisLine={{ stroke: '#E7EAF3' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#78819B' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(99, 91, 255, 0.06)' }}
                contentStyle={{
                  backgroundColor: '#10152D',
                  border: '1px solid rgba(139, 92, 246, 0.35)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#FFFFFF',
                }}
                formatter={(value: any, name: string) => [formatUzbekCurrency(Number(value || 0)), name]}
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
              <Bar dataKey="Kirim" fill="url(#monthlyRevenueGrad)" radius={[6, 6, 0, 0]} maxBarSize={38} />
              <Bar dataKey="Chiqim" fill="#EF4444" radius={[6, 6, 0, 0]} maxBarSize={38} />
              <Bar dataKey="Ulush" name="Ulush (40%)" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={38} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Monthly Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filteredMonths.map((m) => {
          const isBest = stats.bestMonth?.monthName === m.monthName
          const ratio =
            stats.bestMonth && stats.bestMonth.commission > 0
              ? Math.min(100, Math.round((m.commission / stats.bestMonth.commission) * 100))
              : 100

          return (
            <div
              key={m.monthKey}
              className={clsx(
                'rounded-[16px] p-4 bg-white border transition-all',
                isBest
                  ? 'border-[#635BFF]/40 shadow-[0_6px_20px_-6px_rgba(99,91,255,0.2)]'
                  : 'border-[#E7EAF3] hover:border-[#635BFF]/30'
              )}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#635BFF]/10 text-[#635BFF] flex items-center justify-center shrink-0">
                    <Calendar size={16} />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="text-sm font-extrabold text-[#151A35]">{m.monthName}</h4>
                      {isBest && (
                        <span className="text-[10px] font-bold bg-[#635BFF] text-white px-2 py-0.5 rounded-full">
                          Eng daromadli oy
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#78819B]">
                      {m.workingDaysCount} ish kuni • {m.clientCount} ta mijoz
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-bold text-[#78819B] uppercase block">
                    40% Ulush
                  </span>
                  <span className="text-base font-black text-[#10B981] tabular-nums">
                    +{formatUzbekCurrency(m.commission)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F4F6FC] text-center text-xs">
                <div>
                  <span className="text-[10px] text-[#78819B] block font-semibold">Jami kirim</span>
                  <span className="font-bold text-[#151A35] tabular-nums">
                    {formatUzbekCurrency(m.revenue)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#78819B] block font-semibold">Chiqim</span>
                  <span className="font-bold text-[#EF4444] tabular-nums">
                    {m.cost > 0 ? `-${formatUzbekCurrency(m.cost)}` : '0'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#78819B] block font-semibold">Sof foyda</span>
                  <span className="font-bold text-[#10B981] tabular-nums">
                    +{formatUzbekCurrency(m.netProfit)}
                  </span>
                </div>
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] text-[#78819B] mb-1">
                  <span>Samaradorlik ko&apos;rsatkichi</span>
                  <span className="font-bold text-[#151A35] tabular-nums">{ratio}%</span>
                </div>
                <div className="w-full bg-[#E7EAF3] rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] h-1.5 rounded-full transition-all duration-500"
                    style={{ width: `${ratio}%` }}
                  />
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-[#E7EAF3] flex items-center justify-between">
                <span className="text-[11px] text-[#78819B] tabular-nums">
                  Yopilgan:{' '}
                  <strong className="text-[#10B981] font-bold">
                    {formatUzbekCurrency(m.settledCommission)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => onSelectMonthForDaily(m.monthKey)}
                  className="text-xs font-bold text-[#635BFF] hover:text-[#4B44D6] inline-flex items-center gap-1 transition-colors"
                >
                  <span>Kunlik tafsilotlar</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Monthly Summary Table */}
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] overflow-hidden shadow-[0_2px_10px_-3px_rgba(21,26,53,0.05)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E7EAF3] text-[11px] font-bold text-[#78819B] uppercase tracking-wider">
                <th className="py-3 px-4">Oy nomi</th>
                <th className="py-3 px-3 text-center">Ish kunlari</th>
                <th className="py-3 px-3 text-center">Arizalar</th>
                <th className="py-3 px-3 text-right">Jami kirim</th>
                <th className="py-3 px-3 text-right">Chiqim</th>
                <th className="py-3 px-3 text-right">Sof foyda</th>
                <th className="py-3 px-3 text-right">Ulush (40%)</th>
                <th className="py-3 px-3 text-center">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] font-medium">
              {filteredMonths.map((m) => (
                <tr key={m.monthKey} className="hover:bg-[#FAFBFD]">
                  <td className="py-3 px-4 font-bold text-[#151A35]">{m.monthName}</td>
                  <td className="py-3 px-3 text-center tabular-nums">{m.workingDaysCount} kun</td>
                  <td className="py-3 px-3 text-center font-bold tabular-nums">{m.clientCount} ta</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatUzbekCurrency(m.revenue)}</td>
                  <td className="py-3 px-3 text-right text-[#EF4444] tabular-nums">
                    {m.cost > 0 ? `-${formatUzbekCurrency(m.cost)}` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-[#151A35] tabular-nums">
                    {formatUzbekCurrency(m.netProfit)}
                  </td>
                  <td className="py-3 px-3 text-right font-black text-[#10B981] tabular-nums">
                    +{formatUzbekCurrency(m.commission)}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => onSelectMonthForDaily(m.monthKey)}
                      className="px-2.5 py-1 rounded-lg bg-[#635BFF]/10 hover:bg-[#635BFF]/20 text-[#635BFF] font-bold text-[11px] transition-colors"
                    >
                      Kunlar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#F8FAFC] font-extrabold text-xs text-[#151A35] border-t-2 border-[#E7EAF3] tabular-nums">
                <td className="py-3 px-4">BARCHA OYLAR JAMI:</td>
                <td className="py-3 px-3 text-center">{stats.dailyBreakdown.length} kun</td>
                <td className="py-3 px-3 text-center">{stats.totalClientsCount} ta</td>
                <td className="py-3 px-3 text-right">{formatUzbekCurrency(stats.totalRevenue)}</td>
                <td className="py-3 px-3 text-right text-[#EF4444]">
                  -{formatUzbekCurrency(stats.totalCost)}
                </td>
                <td className="py-3 px-3 text-right">{formatUzbekCurrency(stats.totalNetProfit)}</td>
                <td className="py-3 px-3 text-right text-[#10B981]">
                  +{formatUzbekCurrency(stats.totalCommission)}
                </td>
                <td className="py-3 px-3 text-center text-[11px] text-[#78819B]">40%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}
