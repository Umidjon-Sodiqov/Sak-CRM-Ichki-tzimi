import { useMemo } from 'react'
import { Wallet, Plus, CheckCircle2, Clock, TrendingUp } from 'lucide-react'
import { AreaChart, Area, ResponsiveContainer, Tooltip } from 'recharts'
import type { DailyCommissionRecord } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'

interface FinancialBalancePanelProps {
  totalCommission: number
  totalPaid: number
  unpaidBalance: number
  payoutCount: number
  dailyBreakdown: DailyCommissionRecord[]
  canManagePayouts: boolean
  onCreatePayout: () => void
}

export default function FinancialBalancePanel({
  totalCommission,
  totalPaid,
  unpaidBalance,
  payoutCount,
  dailyBreakdown,
  canManagePayouts,
  onCreatePayout,
}: FinancialBalancePanelProps) {
  const chartData = useMemo(() => {
    if (!dailyBreakdown || dailyBreakdown.length === 0) {
      return [
        { label: '—', value: 0 },
        { label: '—', value: 0 },
      ]
    }
    const recent = [...dailyBreakdown].slice(0, 12).reverse()
    return recent.map((d) => ({
      label: d.dateFormatted,
      value: d.commission,
    }))
  }, [dailyBreakdown])

  const paidProgress =
    totalCommission > 0
      ? Math.min(100, Math.round((totalPaid / totalCommission) * 100))
      : 0

  return (
    <div className="relative overflow-hidden rounded-[18px] bg-[#10152D] text-white border border-[#232A4D] shadow-[0_14px_34px_-12px_rgba(16,21,45,0.45)] p-5 sm:p-6">
      {/* Subtle Purple Gradient Ambient Accents */}
      <div className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-[#635BFF]/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-[#8B5CF6]/15 blur-3xl" />

      <div className="relative z-10 space-y-5">
        {/* Top Banner Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] text-white flex items-center justify-center shadow-lg shadow-[#635BFF]/30 shrink-0">
              <Wallet size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-base font-extrabold text-white tracking-tight">
                  Menejer Hisob-Kitobi va Balansi
                </h3>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold bg-[#635BFF]/25 text-[#C4B5FD] border border-[#8B5CF6]/35 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                  Kassa Bilan Real-Time
                </span>
              </div>
              <p className="text-xs text-[#A3AED0] mt-1 max-w-2xl leading-relaxed">
                Jami ishlangan ulushdan kassadan berilgan avans va to&apos;lovlar chegirilib, qoldiq avtomatik hisoblanadi.
              </p>
            </div>
          </div>

          {canManagePayouts && (
            <button
              type="button"
              onClick={onCreatePayout}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] hover:from-[#534AE8] hover:to-[#7C4DFF] text-white font-bold text-xs shadow-lg shadow-[#635BFF]/30 inline-flex items-center justify-center gap-2 transition-all shrink-0 active:scale-[0.98] print:hidden"
            >
              <Plus size={15} />
              <span>Kassadan To&apos;lov Chiqarish (Akt)</span>
            </button>
          )}
        </div>

        {/* Bottom Area: 3 Financial Cards + Decorative Purple Gradient Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 pt-4 border-t border-white/10 items-stretch">
          <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* A. Jami ishlangan ulush (AJMI) */}
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm border border-white/10 p-4 flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[#A3AED0] block">
                  Jami ishlangan ulush (AJMI)
                </span>
                <span className="text-lg sm:text-xl font-black text-white block mt-1.5 tabular-nums tracking-tight">
                  +{formatUzbekCurrency(totalCommission)}
                </span>
              </div>
              <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#A3AED0]">
                <span>Hisoblangan 40% ulush</span>
                <span className="font-bold text-[#C4B5FD] tabular-nums">{paidProgress}% to&apos;landi</span>
              </div>
            </div>

            {/* B. Kassadan to'lab berilgan */}
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm border border-white/10 p-4 flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[#A3AED0] block">
                  Kassadan to&apos;lab berilgan
                </span>
                <span className="text-lg sm:text-xl font-black text-[#10B981] block mt-1.5 tabular-nums tracking-tight">
                  {formatUzbekCurrency(totalPaid)}
                </span>
              </div>
              <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#A3AED0]">
                <span>Avans va to&apos;lovlar:</span>
                <span className="font-bold text-white tabular-nums">{payoutCount} ta yozuv</span>
              </div>
            </div>

            {/* C. To'lanishi kerak bo'lgan qoldiq */}
            <div
              className={clsx(
                'rounded-2xl p-4 border flex flex-col justify-between',
                unpaidBalance > 0
                  ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30'
                  : 'bg-[#10B981]/10 border-[#10B981]/30'
              )}
            >
              <div>
                <span
                  className={clsx(
                    'text-[11px] font-semibold block',
                    unpaidBalance > 0 ? 'text-[#FDE68A]' : 'text-[#A7F3D0]'
                  )}
                >
                  {unpaidBalance > 0
                    ? "To'lanishi kerak bo'lgan qoldiq"
                    : "Hisob to'liq yopilgan"}
                </span>
                <span
                  className={clsx(
                    'text-lg sm:text-xl font-black block mt-1.5 tabular-nums tracking-tight',
                    unpaidBalance > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
                  )}
                >
                  {formatUzbekCurrency(unpaidBalance)}
                </span>
              </div>
              <div className="mt-3 pt-2 border-t border-white/10 flex items-center gap-1.5 text-[11px]">
                {unpaidBalance > 0 ? (
                  <>
                    <Clock size={12} className="text-[#F59E0B] shrink-0" />
                    <span className="text-[#FDE68A] font-semibold">Kutilayotgan to&apos;lov</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={12} className="text-[#10B981] shrink-0" />
                    <span className="text-[#A7F3D0] font-semibold">Barcha ulush to&apos;langan</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Decorative Purple Gradient Sparkline Chart on Right */}
          <div className="hidden lg:flex lg:col-span-3 rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex-col justify-between">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#A3AED0] font-semibold inline-flex items-center gap-1">
                <TrendingUp size={12} className="text-[#8B5CF6]" />
                Ulush dinamikasi
              </span>
              <span className="text-[#C4B5FD] font-bold tabular-nums">
                {dailyBreakdown.length} kun
              </span>
            </div>

            <div className="h-[74px] w-full mt-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                  <defs>
                    <linearGradient id="balancePurpleGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.65} />
                      <stop offset="100%" stopColor="#635BFF" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#10152D',
                      border: '1px solid rgba(139,92,246,0.4)',
                      borderRadius: '10px',
                      fontSize: '11px',
                      color: '#fff',
                      padding: '6px 10px',
                    }}
                    formatter={(value: any) => [formatUzbekCurrency(Number(value || 0)), 'Ulush']}
                    labelFormatter={(label) => String(label)}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="#8B5CF6"
                    strokeWidth={2}
                    fill="url(#balancePurpleGradient)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
