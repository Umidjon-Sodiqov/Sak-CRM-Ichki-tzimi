import { useMemo, useState } from 'react'
import { format, subDays } from 'date-fns'
import ProfitLossChart, { DailyFinancialPoint } from './ProfitLossChart'
import ProfitDistributionChart from './ProfitDistributionChart'
import ManagerCommissionCard from './ManagerCommissionCard'
import { toSafeDate } from '../../lib/dateUtils'
import { COMMISSION_RATE } from '../../lib/commission'
import type { Client, Expense } from '../../types'

interface FinancialAnalyticsProps {
  clients: Client[]
  expenses: Expense[]
  todayIncome: number
  todayDirectExpense: number
  todayOperatingExpenses: number
  onOpenPayouts: () => void
}

const UZ_SHORT_MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']

export default function FinancialAnalytics({
  clients,
  expenses,
  todayIncome,
  todayDirectExpense,
  todayOperatingExpenses,
  onOpenPayouts,
}: FinancialAnalyticsProps) {
  const [summaryScope, setSummaryScope] = useState<'today' | '7d'>('today')

  // Build real 7-day daily financial series from completed payments & expenses
  const sevenDayData = useMemo<DailyFinancialPoint[]>(() => {
    const days: DailyFinancialPoint[] = []
    const now = new Date()

    for (let i = 6; i >= 0; i--) {
      const d = subDays(now, i)
      const dateKey = format(d, 'yyyy-MM-dd')
      const label = `${d.getDate()} ${UZ_SHORT_MONTHS[d.getMonth()]}`
      days.push({
        dateKey,
        label,
        kirim: 0,
        chiqim: 0,
        sofFoyda: 0,
      })
    }

    const byKey = new Map<string, DailyFinancialPoint>(days.map((d) => [d.dateKey, d]))

    clients.forEach((c) => {
      const isCompleted =
        c.status === 'completed' ||
        c.payment_status === 'completed' ||
        c.status === 'active' ||
        c.payment_status === 'paid'
      if (!isCompleted) return

      const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
      if (!d) return
      const key = format(d, 'yyyy-MM-dd')
      const point = byKey.get(key)
      if (!point) return

      const revenue = Math.max(0, Number(c.service_price || c.amount || 0))
      const cost = Math.max(0, Number(c.service_cost || 0))
      point.kirim += revenue
      point.chiqim += cost
    })

    expenses.forEach((exp) => {
      const d = toSafeDate(exp.date || exp.created_at)
      if (!d) return
      const key = format(d, 'yyyy-MM-dd')
      const point = byKey.get(key)
      if (!point) return
      point.chiqim += Math.max(0, Number(exp.amount || 0))
    })

    days.forEach((pt) => {
      pt.sofFoyda = Math.max(0, pt.kirim - pt.chiqim)
    })

    return days
  }, [clients, expenses])

  // Summary metrics for Donut (Panel B) and 40% Manager Commission Card (Panel C)
  const summaryMetrics = useMemo(() => {
    if (summaryScope === 'today') {
      const totalExp = todayDirectExpense + todayOperatingExpenses
      const grossServiceProfit = Math.max(0, todayIncome - todayDirectExpense)
      const netProfit = Math.max(0, todayIncome - totalExp)
      const commission = Math.round(grossServiceProfit * COMMISSION_RATE)
      return {
        income: todayIncome,
        expense: totalExp,
        netProfit,
        commission,
      }
    }

    const income7d = sevenDayData.reduce((s, d) => s + d.kirim, 0)
    const expense7d = sevenDayData.reduce((s, d) => s + d.chiqim, 0)
    const net7d = Math.max(0, income7d - expense7d)
    const commission7d = Math.round(net7d * COMMISSION_RATE)
    return {
      income: income7d,
      expense: expense7d,
      netProfit: net7d,
      commission: commission7d,
    }
  }, [summaryScope, todayIncome, todayDirectExpense, todayOperatingExpenses, sevenDayData])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <div className="lg:col-span-5">
        <ProfitLossChart data={sevenDayData} />
      </div>

      <div className="lg:col-span-4">
        <ProfitDistributionChart
          income={summaryMetrics.income}
          expense={summaryMetrics.expense}
          netProfit={summaryMetrics.netProfit}
          periodLabel={summaryScope === 'today' ? 'Bugun' : 'Oxirgi 7 kun'}
          onTogglePeriod={() => setSummaryScope((prev) => (prev === 'today' ? '7d' : 'today'))}
        />
      </div>

      <div className="lg:col-span-3">
        <ManagerCommissionCard
          commissionAmount={summaryMetrics.commission}
          onOpenPayouts={onOpenPayouts}
        />
      </div>
    </div>
  )
}
