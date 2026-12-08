import { useState, useMemo } from 'react'
import {
  ArrowDownRight, ArrowUpRight, DollarSign, Calendar,
  Download, Printer, Building, Sparkles,
  Users, Award
} from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import { toSafeDate } from '../../lib/dateUtils'
import { EXPENSE_CATEGORIES, getCategoryInfo } from '../../hooks/useExpenses'
import { format, isWithinInterval, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, subDays } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Client, Expense, ManagerPayout, Profile } from '../../types'

interface ProfitLossStatementProps {
  clients: Client[]
  expenses: Expense[]
  payouts: ManagerPayout[]
  profiles: Profile[]
  onOpenExpenseModal: () => void
  onOpenPayoutModal: () => void
}

type PeriodPreset = 'today' | 'week' | 'month' | 'prev_month' | 'year' | 'all'

export default function ProfitLossStatement({
  clients,
  expenses,
  payouts,
  onOpenExpenseModal,
  onOpenPayoutModal,
}: ProfitLossStatementProps) {
  const [period, setPeriod] = useState<PeriodPreset>('month')

  // Date interval filtering
  const now = new Date()
  const interval = useMemo(() => {
    if (period === 'today') {
      return { start: startOfDay(now), end: endOfDay(now) }
    } else if (period === 'week') {
      return { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) }
    } else if (period === 'month') {
      return { start: startOfMonth(now), end: endOfMonth(now) }
    } else if (period === 'prev_month') {
      const prev = subDays(startOfMonth(now), 1)
      return { start: startOfMonth(prev), end: endOfMonth(prev) }
    } else if (period === 'year') {
      return { start: startOfYear(now), end: endOfYear(now) }
    }
    return null
  }, [period])

  // Filter clients within period (only completed/paid)
  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      const isPaid = c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active' || c.payment_status === 'paid'
      if (!isPaid) return false
      if (!interval) return true
      const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
      return d ? isWithinInterval(d, interval) : false
    })
  }, [clients, interval])

  // Filter expenses within period
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (!interval) return true
      const d = toSafeDate(e.date)
      return d ? isWithinInterval(d, interval) : false
    })
  }, [expenses, interval])

  // Filter payouts within period
  const filteredPayouts = useMemo(() => {
    return payouts.filter((p) => {
      if (!interval) return true
      const d = toSafeDate(p.date)
      return d ? isWithinInterval(d, interval) : false
    })
  }, [payouts, interval])

  // Calculations:
  // 1. Gross Revenue (Jami tushum)
  const totalRevenue = useMemo(() => {
    return filteredClients.reduce((sum, c) => sum + (Number(c.service_price || c.amount) || 0), 0)
  }, [filteredClients])

  // 2. Direct Service Costs (Davlat bojlari & aviachiptalar tannarxi)
  const totalDirectCosts = useMemo(() => {
    return filteredClients.reduce((sum, c) => sum + (Number(c.service_cost) || 0), 0)
  }, [filteredClients])

  // 3. Gross Operating Profit before expenses (Birlamchi yalpi foyda)
  const grossProfit = Math.max(0, totalRevenue - totalDirectCosts)

  // 4. Manager Commissions (Hisoblangan 40% ulush)
  const totalManagerCommissions = Math.round(grossProfit * 0.40)

  // 5. Actually paid manager payouts during this period
  const totalManagerPayouts = useMemo(() => {
    return filteredPayouts.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  }, [filteredPayouts])

  // 6. Office Operational Expenses (Ofis ijarasi, reklama, internet...)
  const totalOperatingExpenses = useMemo(() => {
    return filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  }, [filteredExpenses])

  // 7. NET COMPANY PROFIT (Korxona Toza Sof Foydasi - Rahbar foydasi)
  // Sof Foyda = Jami Tushum - Bojlar - 40% Menejer ulushi - Ofis operatsion xarajatlari
  const netOperatingProfit = totalRevenue - totalDirectCosts - totalManagerCommissions - totalOperatingExpenses

  // Cash flow in Cashier (Kassa qoldig'i naqd pulda)
  const cashIncome = useMemo(() => {
    return filteredClients.reduce((sum, c) => sum + (Number(c.service_price || c.amount) || 0), 0)
  }, [filteredClients])

  const cashOutflow = useMemo(() => {
    const expenseCash = filteredExpenses.filter((e) => e.payment_method === 'cash').reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    const payoutCash = filteredPayouts.filter((p) => p.payment_method === 'cash').reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    return expenseCash + payoutCash
  }, [filteredExpenses, filteredPayouts])

  // Expenses grouped by Category
  const expenseByCategory = useMemo(() => {
    const map: Record<string, number> = {}
    filteredExpenses.forEach((e) => {
      map[e.category] = (map[e.category] || 0) + Number(e.amount || 0)
    })
    return EXPENSE_CATEGORIES.map((cat) => ({
      ...cat,
      total: map[cat.id] || 0,
      percentage: totalOperatingExpenses > 0 ? Math.round(((map[cat.id] || 0) / totalOperatingExpenses) * 100) : 0,
    })).filter((c) => c.total > 0)
  }, [filteredExpenses, totalOperatingExpenses])

  // Export P&L to CSV
  const handleExportCSV = () => {
    const sanitizeCsvCell = (val: string | number) => {
      const str = String(val ?? '').replace(/"/g, '""')
      const safe = /^[=+\-@\t\r]/.test(str) && typeof val === 'string' ? `'${str}` : str
      return `"${safe}"`
    }

    const headers = ['Ko\'rsatkich', 'Summa (so\'m)', 'Izoh']
    const rows = [
      ['Jami Kirim (Tushum)', totalRevenue, `${filteredClients.length} ta bajarilgan mijoz arizalari`],
      ['Davlat bojlari & tannarx', -totalDirectCosts, 'Xizmatlarning birlamchi chiqimlari'],
      ['Birlamchi yalpi foyda', grossProfit, 'Tushum - Bojlar'],
      ['Menejerlar 40% ulushi (hisoblangan)', -totalManagerCommissions, 'Xodimlar uchun 40% ulush'],
      ['Menejerlarga amalda to\'langan (Payouts)', -totalManagerPayouts, `${filteredPayouts.length} ta to'lov akti`],
      ['Ofis operatsion xarajatlari', -totalOperatingExpenses, `${filteredExpenses.length} ta chiqim orderi`],
      ['KORXONA TOZA SOF FOYDASI', netOperatingProfit, 'Rahbar ixtiyorida qoladigan toza daromad'],
    ]

    const csvContent = '\uFEFF' + [headers.map(sanitizeCsvCell).join(','), ...rows.map((r) => r.map(sanitizeCsvCell).join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `PL_Hisoboti_${format(new Date(), 'yyyy-MM-dd')}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success('P&L Moliya hisoboti Excel (CSV) fayliga yuklandi!')
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="space-y-6">
      {/* Top Filter & Actions Header */}
      <div className="card p-4 bg-white shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Period Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
            <Calendar size={13} />
            Davr:
          </span>
          {[
            { id: 'today', label: 'Bugun' },
            { id: 'week', label: 'Oxirgi 7 kun' },
            { id: 'month', label: 'Bu oy' },
            { id: 'prev_month', label: 'O\'tgan oy' },
            { id: 'year', label: 'Shu yil' },
            { id: 'all', label: 'Barcha vaqt' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id as PeriodPreset)}
              className={clsx(
                'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer',
                period === p.id
                  ? 'bg-neutral-900 text-white shadow-xs'
                  : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={onOpenExpenseModal}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
          >
            <ArrowDownRight size={14} />
            <span>+ Chiqim Kassa Orderi</span>
          </button>

          <button
            onClick={onOpenPayoutModal}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
          >
            <DollarSign size={14} />
            <span>+ Menejerga Ulush To'lash</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="p-2 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
            title="Excel (CSV) eksport"
          >
            <Download size={14} />
          </button>

          <button
            onClick={handlePrint}
            className="p-2 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 border border-neutral-200 flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
            title="Chop etish"
          >
            <Printer size={14} />
          </button>
        </div>
      </div>

      {/* 5 Big Financial Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* 1. Jami Tushum (Kirim) */}
        <div className="card p-3.5 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-white border border-emerald-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider">
              1. Jami Kirim
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
              <ArrowUpRight size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl font-black text-emerald-950">
              {formatUzbekCurrency(totalRevenue)}
            </span>
          </div>
          <p className="text-[11px] text-emerald-700 mt-0.5 font-medium">
            {filteredClients.length} ta bajarilgan ariza
          </p>
        </div>

        {/* 2. Davlat bojlari / Xarajat */}
        <div className="card p-3.5 bg-gradient-to-br from-blue-500/10 via-blue-500/5 to-white border border-blue-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-blue-900 uppercase tracking-wider">
              2. Davlat Bojlari
            </span>
            <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs">
              <ArrowDownRight size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl font-black text-blue-950">
              -{formatUzbekCurrency(totalDirectCosts)}
            </span>
          </div>
          <p className="text-[11px] text-blue-600 mt-0.5 font-medium">
            Birlamchi xizmat tannarxi
          </p>
        </div>

        {/* 3. Menejerlar 40% Ulushi */}
        <div className="card p-3.5 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-white border border-amber-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider">
              3. 40% Menejer Ulushi
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-2xs">
              <Users size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl font-black text-amber-950">
              -{formatUzbekCurrency(totalManagerCommissions)}
            </span>
          </div>
          <p className="text-[11px] text-amber-700 mt-0.5 font-medium flex items-center justify-between">
            <span>To'langan:</span>
            <strong className="font-bold">{formatUzbekCurrency(totalManagerPayouts)}</strong>
          </p>
        </div>

        {/* 4. Ofis Operatsion Chiqimlari */}
        <div className="card p-3.5 bg-gradient-to-br from-rose-500/10 via-rose-500/5 to-white border border-rose-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-rose-900 uppercase tracking-wider">
              4. Ofis Chiqimlari
            </span>
            <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-2xs">
              <Building size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl font-black text-rose-950">
              -{formatUzbekCurrency(totalOperatingExpenses)}
            </span>
          </div>
          <p className="text-[11px] text-rose-600 mt-0.5 font-medium">
            {filteredExpenses.length} ta chiqim orderi
          </p>
        </div>

        {/* 5. KORXONA TOZA SOF FOYDASI (GRAND NET PROFIT) */}
        <div className={clsx(
          'card p-3.5 border-2 relative overflow-hidden',
          netOperatingProfit >= 0
            ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white border-emerald-500 shadow-md'
            : 'bg-gradient-to-br from-rose-600 to-red-700 text-white border-rose-500 shadow-md'
        )}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-100">
              🏆 RAHBAR SOF FOYDASI
            </span>
            <div className="w-7 h-7 rounded-lg bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <Award size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-white">
              {netOperatingProfit >= 0 ? `+${formatUzbekCurrency(netOperatingProfit)}` : `-${formatUzbekCurrency(Math.abs(netOperatingProfit))}`}
            </span>
          </div>
          <p className="text-[10px] text-emerald-100/90 mt-0.5 font-semibold">
            Barcha xarajatlar chiqarilgandan so'ng
          </p>
        </div>
      </div>

      {/* Real-time Math Formula & Cash In Hand Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* P&L Formula Explanation */}
        <div className="md:col-span-2 card p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-400">
            <Sparkles size={14} />
            <span>Shaffof P&L Hisob-kitob Qoidasi (Real-vaqt formulasi):</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
            <div className="p-2 bg-slate-800/80 rounded-xl border border-slate-700">
              <span className="text-[10px] text-slate-400 block">Jami Tushum:</span>
              <strong className="text-emerald-400 font-mono text-xs">+{formatUzbekCurrency(totalRevenue)}</strong>
            </div>
            <div className="p-2 bg-slate-800/80 rounded-xl border border-slate-700">
              <span className="text-[10px] text-slate-400 block">Bojlar & Tannarx:</span>
              <strong className="text-blue-400 font-mono text-xs">-{formatUzbekCurrency(totalDirectCosts)}</strong>
            </div>
            <div className="p-2 bg-slate-800/80 rounded-xl border border-slate-700">
              <span className="text-[10px] text-slate-400 block">Ofis Chiqimlari:</span>
              <strong className="text-rose-400 font-mono text-xs">-{formatUzbekCurrency(totalOperatingExpenses)}</strong>
            </div>
            <div className="p-2 bg-slate-800/80 rounded-xl border border-slate-700">
              <span className="text-[10px] text-slate-400 block">Menejerlar Ulushi:</span>
              <strong className="text-amber-400 font-mono text-xs">-{formatUzbekCurrency(totalManagerCommissions)}</strong>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 pt-1">
            Har bir yangi kassa to'lovi, ofis chiqimi yoki ulush to'lovi ushbu ko'rsatkichlarni soniyalar ichida avtomatik yangilaydi.
          </p>
        </div>

        {/* Kassa Naqd Pul Qoldig'i (Cash In Hand) */}
        <div className="card p-4 bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/90 rounded-2xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-amber-950 uppercase tracking-wider">
                Kassa Naqd Qoldig'i
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-900">
                Naqd Pul Balansi
              </span>
            </div>
            <p className="text-2xl font-black text-amber-950 mt-2 font-mono">
              {formatUzbekCurrency(Math.max(0, cashIncome - cashOutflow))}
            </p>
            <p className="text-xs text-amber-800 mt-1">
              Kassaga tushgan naqd puldan naqd chiqimlar chegirilgan qoldiq
            </p>
          </div>

          <div className="pt-3 border-t border-amber-200/80 flex items-center justify-between text-[11px] text-amber-900 font-medium">
            <span>Chiqimlar oqimi:</span>
            <span className="font-bold">-{formatUzbekCurrency(cashOutflow)}</span>
          </div>
        </div>
      </div>

      {/* Expense by Category Breakdown & Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Category Breakdown (Left) */}
        <div className="card p-4 bg-white border border-neutral-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-neutral-900 uppercase tracking-wider flex items-center gap-1.5">
              <Building size={14} className="text-rose-600" />
              <span>Chiqimlar Taqsimoti (Kategoriyalar)</span>
            </h3>
            <span className="text-xs font-bold text-neutral-500">
              Jami: {formatUzbekCurrency(totalOperatingExpenses)}
            </span>
          </div>

          {expenseByCategory.length === 0 ? (
            <div className="p-6 text-center text-neutral-400 text-xs">
              Ushbu davrda ofis chiqimlari kiritilmagan
            </div>
          ) : (
            <div className="space-y-2.5">
              {expenseByCategory.map((cat) => (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span>{cat.icon}</span>
                      <span className="font-bold text-neutral-800">{cat.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-neutral-400 font-medium">{cat.percentage}%</span>
                      <strong className="font-bold text-neutral-900 font-mono">
                        {formatUzbekCurrency(cat.total)}
                      </strong>
                    </div>
                  </div>
                  <div className="w-full bg-neutral-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-rose-500 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${cat.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Expenses List (Right) */}
        <div className="lg:col-span-2 card p-4 bg-white border border-neutral-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-neutral-900 uppercase tracking-wider flex items-center gap-1.5">
              <ArrowDownRight size={14} className="text-rose-600" />
              <span>So'nggi Chiqim Kassa Orderlari ({filteredExpenses.length} ta)</span>
            </h3>
            <button
              onClick={onOpenExpenseModal}
              className="text-xs font-bold text-rose-600 hover:text-rose-800 transition-colors"
            >
              + Chiqim qo'shish
            </button>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="p-6 text-center text-neutral-400 text-xs">
              Chiqim kassa orderlari mavjud emas
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 text-[10px] font-bold text-neutral-500 uppercase border-b border-neutral-200">
                    <th className="py-2 px-2.5">Sana</th>
                    <th className="py-2 px-2.5">Chiqim Nomi & Kategoriya</th>
                    <th className="py-2 px-2.5">Qabul qiluvchi</th>
                    <th className="py-2 px-2.5 text-right">Summa</th>
                    <th className="py-2 px-2.5 text-center">To'lov Usuli</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-medium">
                  {filteredExpenses.slice(0, 8).map((exp) => {
                    const catInfo = getCategoryInfo(exp.category)
                    return (
                      <tr key={exp.id} className="hover:bg-neutral-50/70">
                        <td className="py-2 px-2.5 whitespace-nowrap text-neutral-500 font-mono text-[11px]">
                          {exp.date}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-bold text-neutral-900">{exp.title}</div>
                          <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.2 rounded mt-0.5 border ${catInfo.color}`}>
                            <span>{catInfo.icon}</span>
                            <span>{catInfo.label}</span>
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-neutral-600">
                          {exp.recipient || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-black text-rose-700 whitespace-nowrap font-mono">
                          -{formatUzbekCurrency(exp.amount)}
                        </td>
                        <td className="py-2 px-2.5 text-center whitespace-nowrap">
                          <span className="text-[10px] font-bold text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-md">
                            {exp.payment_method === 'cash' ? '💵 Naqd' : exp.payment_method === 'card' ? '💳 Karta' : '🏦 O\'tkazma'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
