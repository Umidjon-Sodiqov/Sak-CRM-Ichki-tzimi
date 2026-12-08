import { useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts'
import { usePayments, useMonthlyRevenue, usePaymentsByType, useRevenueStats } from '../hooks/usePayments'
import { useClients } from '../hooks/useClients'
import { CardSkeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/States'
import { Download, TrendingUp, DollarSign, Users, BarChart2, FileText, Calendar } from 'lucide-react'
import { format, startOfMonth, subMonths } from 'date-fns'
import { toSafeDate, safeFormatDate } from '../lib/dateUtils'
import clsx from 'clsx'

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('uz-UZ').format(amount) + ' so\'m'
}

const PIE_COLORS = ['#2563eb', '#22c55e', '#f97316', '#94a3b8']

const CustomTooltipBar = ({ active, payload, label }: any) => {
  if (active && payload?.length) {
    return (
      <div className="bg-white border border-neutral-200 rounded-xl shadow-modal px-4 py-3 text-sm min-w-[160px]">
        <p className="text-neutral-500 text-xs mb-1">{label}</p>
        <p className="font-bold text-neutral-900">{formatCurrency(payload[0].value)}</p>
        {payload[0].payload.count !== undefined && (
          <p className="text-xs text-neutral-400 mt-0.5">{payload[0].payload.count} ta to'lov</p>
        )}
      </div>
    )
  }
  return null
}

function exportCSV(data: Record<string, unknown>[], filename: string) {
  if (!data.length) return
  const sanitizeVal = (v: unknown) => {
    const raw = String(v ?? '').replace(/"/g, '""')
    const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
    return `"${safe}"`
  }
  const headers = Object.keys(data[0])
  const rows = data.map(row => headers.map(h => sanitizeVal(row[h])).join(','))
  const csv = [headers.map(h => sanitizeVal(h)).join(','), ...rows].join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

type Period = 'month' | '3month' | '6month' | 'year'

const periodLabels: Record<Period, string> = {
  month: 'Bu oy',
  '3month': '3 oy',
  '6month': '6 oy',
  year: '1 yil',
}

export default function ReportsPage() {
  const [period, setPeriod] = useState<Period>('month')

  const { data: revenue, isLoading: revLoading } = useRevenueStats()
  const { data: monthly } = useMonthlyRevenue()
  const { data: byType } = usePaymentsByType('month')
  const { data: allPayments } = usePayments()
  const { data: clients } = useClients()

  // Filter payments by selected period
  const getPeriodStart = () => {
    const now = new Date()
    if (period === 'month') return startOfMonth(now)
    if (period === '3month') return startOfMonth(subMonths(now, 2))
    if (period === '6month') return startOfMonth(subMonths(now, 5))
    return startOfMonth(subMonths(now, 11))
  }

  const periodStart = getPeriodStart()
  const filteredPayments = allPayments?.filter(p => {
    const d = toSafeDate(p.payment_date || p.created_at)
    return d ? d >= periodStart : false
  }) ?? []
  const periodTotal = filteredPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const periodCount = filteredPayments.length
  const periodAvg = periodCount > 0 ? periodTotal / periodCount : 0

  // Group by client for top clients table
  const byClient: Record<string, { name: string; total: number; count: number }> = {}
  filteredPayments.forEach(p => {
    if (!p.client_id) return
    const name = p.client ? `${(p.client as any).first_name} ${(p.client as any).last_name}` : p.client_id
    if (!byClient[p.client_id]) byClient[p.client_id] = { name, total: 0, count: 0 }
    byClient[p.client_id].total += Number(p.amount) || 0
    byClient[p.client_id].count += 1
  })
  const topClients = Object.values(byClient).sort((a, b) => b.total - a.total).slice(0, 10)

  const handleExportPayments = () => {
    const rows = filteredPayments.map(p => ({
      'Sana': safeFormatDate(p.payment_date || p.created_at, 'dd.MM.yyyy HH:mm', '-'),
      'Miqdor': p.amount,
      "To'lov turi": p.payment_type,
      'Mijoz': p.client ? `${(p.client as any).first_name} ${(p.client as any).last_name}` : '',
      'Tavsif': p.description ?? '',
    }))
    exportCSV(rows, `tolovlar_${format(new Date(), 'yyyyMMdd')}.csv`)
  }

  const handleExportClients = () => {
    const rows = (clients ?? []).map(c => ({
      'Ism': c.first_name,
      'Familiya': c.last_name,
      'Telefon': c.phone,
      'Kompaniya': c.company ?? '',
      'Status': c.status,
      'Tugash vaqti': safeFormatDate(c.end_time, 'dd.MM.yyyy', ''),
      'Miqdor': c.amount ?? '',
      "Qo'shilgan": safeFormatDate(c.created_at, 'dd.MM.yyyy', ''),
    }))
    exportCSV(rows, `mijozlar_${format(new Date(), 'yyyyMMdd')}.csv`)
  }

  const monthlyChart = (monthly ?? []).slice(-12)

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">Hisobotlar</h1>
          <p className="text-sm text-neutral-400 mt-0.5">Moliyaviy va statistik tahlil</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary btn-sm" onClick={handleExportPayments}>
            <Download size={13} />To'lovlar (CSV)
          </button>
          <button className="btn-secondary btn-sm" onClick={handleExportClients}>
            <Download size={13} />Mijozlar (CSV)
          </button>
        </div>
      </div>

      {/* Period filter */}
      <div className="flex items-center gap-2">
        <Calendar size={15} className="text-neutral-400" />
        <span className="text-sm text-neutral-500">Davr:</span>
        {(Object.keys(periodLabels) as Period[]).map(p => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={clsx(
              'px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors',
              period === p ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-neutral-600 border-neutral-200 hover:border-primary-300'
            )}
          >
            {periodLabels[p]}
          </button>
        ))}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {revLoading ? [1,2,3,4].map(i => <CardSkeleton key={i} />) : (
          <>
            <div className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-neutral-400 font-medium">Davr tushumlar</p>
                  <p className="text-xl font-bold text-neutral-900 mt-1">{formatCurrency(periodTotal)}</p>
                  <p className="text-xs text-neutral-400 mt-1">{periodCount} ta to'lov</p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-success-50 flex items-center justify-center">
                  <DollarSign size={18} className="text-success-600" />
                </div>
              </div>
            </div>
            <div className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-neutral-400 font-medium">O'rtacha to'lov</p>
                  <p className="text-xl font-bold text-neutral-900 mt-1">{formatCurrency(Math.round(periodAvg))}</p>
                  <p className="text-xs text-neutral-400 mt-1">1 ta to'lov uchun</p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-primary-50 flex items-center justify-center">
                  <TrendingUp size={18} className="text-primary-600" />
                </div>
              </div>
            </div>
            <div className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-neutral-400 font-medium">Oylik tushum</p>
                  <p className="text-xl font-bold text-neutral-900 mt-1">{formatCurrency(revenue?.monthly ?? 0)}</p>
                  <p className="text-xs text-neutral-400 mt-1">{revenue?.monthly_count} ta to'lov</p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-warning-50 flex items-center justify-center">
                  <BarChart2 size={18} className="text-warning-600" />
                </div>
              </div>
            </div>
            <div className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-neutral-400 font-medium">Jami mijozlar</p>
                  <p className="text-xl font-bold text-neutral-900 mt-1">{clients?.length ?? 0}</p>
                  <p className="text-xs text-neutral-400 mt-1">{clients?.filter(c => c.status === 'active').length ?? 0} faol</p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-accent-50 flex items-center justify-center">
                  <Users size={18} className="text-accent-500" />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly bar chart */}
        <div className="lg:col-span-2 card p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-neutral-800">Oylar bo'yicha tushum</h2>
            <p className="text-xs text-neutral-400 mt-0.5">So'nggi 12 oy</p>
          </div>
          {!monthlyChart.length ? (
            <EmptyState icon={<BarChart2 size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Oylar bo'yicha tushum mavjud emas" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthlyChart} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false}
                  tickFormatter={v => v >= 1_000_000 ? `${(v/1_000_000).toFixed(0)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : v}
                  width={52}
                />
                <Tooltip content={<CustomTooltipBar />} cursor={{ fill: '#f1f5f9', radius: 4 }} />
                <Bar dataKey="amount" fill="#2563eb" radius={[5,5,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Pie chart by type */}
        <div className="card p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-neutral-800">To'lov turlari (bu oy)</h2>
          </div>
          {!byType?.length ? (
            <EmptyState icon={<DollarSign size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="To'lov turlari bo'yicha data mavjud emas" />
          ) : (
            <div className="flex flex-col items-center">
              <PieChart width={180} height={180}>
                <Pie
                  data={byType}
                  cx={90} cy={90}
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={3}
                  dataKey="amount"
                >
                  {byType.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => formatCurrency(v)} />
              </PieChart>
              <div className="w-full mt-3 space-y-2">
                {byType.map((item, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="text-xs text-neutral-600">{item.label}</span>
                    </div>
                    <span className="text-xs font-semibold text-neutral-800">{formatCurrency(item.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top clients table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
          <h2 className="text-sm font-semibold text-neutral-800">Top mijozlar ({periodLabels[period]})</h2>
          <span className="text-xs text-neutral-400">{topClients.length} ta</span>
        </div>
        {!topClients.length ? (
          <EmptyState icon={<Users size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Top mijozlar uchun to'lovlar mavjud emas" />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-100">
                <th className="table-header">#</th>
                <th className="table-header">Mijoz</th>
                <th className="table-header text-right">To'lovlar</th>
                <th className="table-header text-right">Jami summa</th>
                <th className="table-header">Ulush</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-50">
              {topClients.map((client, idx) => {
                const share = periodTotal > 0 ? (client.total / periodTotal) * 100 : 0
                return (
                  <tr key={idx} className="hover:bg-neutral-50">
                    <td className="table-cell w-10 text-neutral-400 font-medium">{idx + 1}</td>
                    <td className="table-cell">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 text-xs font-bold flex-shrink-0">
                          {client.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-medium text-neutral-800">{client.name}</span>
                      </div>
                    </td>
                    <td className="table-cell text-right text-neutral-500">{client.count} ta</td>
                    <td className="table-cell text-right font-semibold text-neutral-900">{formatCurrency(client.total)}</td>
                    <td className="table-cell">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary-500 rounded-full transition-all"
                            style={{ width: `${Math.min(share, 100)}%` }}
                          />
                        </div>
                        <span className="text-xs text-neutral-400 w-10 text-right">{share.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Detailed payments table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
          <h2 className="text-sm font-semibold text-neutral-800">To'lovlar jadvali ({periodLabels[period]})</h2>
          <button className="btn-secondary btn-sm" onClick={handleExportPayments}>
            <Download size={13} />CSV
          </button>
        </div>
        {!filteredPayments.length ? (
          <EmptyState icon={<FileText size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="To'lovlar jadvali bo'sh" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100">
                  <th className="table-header">Sana</th>
                  <th className="table-header">Mijoz</th>
                  <th className="table-header">Tur</th>
                  <th className="table-header">Tavsif</th>
                  <th className="table-header text-right">Miqdor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {filteredPayments.slice(0, 50).map(pay => (
                  <tr key={pay.id} className="hover:bg-neutral-50">
                    <td className="table-cell text-xs text-neutral-500">{format(new Date(pay.payment_date), 'dd.MM.yyyy HH:mm')}</td>
                    <td className="table-cell text-sm">
                      {pay.client ? `${(pay.client as any).first_name} ${(pay.client as any).last_name}` : '—'}
                    </td>
                    <td className="table-cell">
                      <span className="badge bg-neutral-100 text-neutral-600 text-xs capitalize">{pay.payment_type}</span>
                    </td>
                    <td className="table-cell text-xs text-neutral-400 max-w-xs truncate">{pay.description || '—'}</td>
                    <td className="table-cell text-right font-semibold text-neutral-900">{formatCurrency(Number(pay.amount))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-neutral-200 bg-neutral-50">
                  <td colSpan={4} className="px-4 py-3 text-sm font-semibold text-neutral-700 text-right">Jami:</td>
                  <td className="px-4 py-3 text-right font-bold text-primary-700">{formatCurrency(periodTotal)}</td>
                </tr>
              </tfoot>
            </table>
            {filteredPayments.length > 50 && (
              <p className="text-xs text-center text-neutral-400 py-3">
                Ko'rsatilgan: 50 / {filteredPayments.length} — To'liq ro'yxat uchun CSV yuklab oling
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
