import React, { useMemo, useState, useEffect } from 'react'
import {
  Calendar,
  CheckCircle2,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Sparkles,
  AlertTriangle,
  RotateCcw,
  Search,
} from 'lucide-react'
import { format, subDays } from 'date-fns'
import type { DailyCommissionRecord, MonthlyCommissionRecord } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { toSafeDate } from '../managers/managerTypes'
import clsx from 'clsx'

interface DailyAccountingTableProps {
  dailyBreakdown: DailyCommissionRecord[]
  monthlyBreakdown: MonthlyCommissionRecord[]
  selectedMonthFilter: string
  onMonthFilterChange: (monthKey: string) => void
  expandedDay: string | null
  onToggleExpandDay: (date: string | null) => void
  canSettle: boolean
  onToggleSettlement: (day: DailyCommissionRecord) => Promise<void> | void
  isLoading?: boolean
  error?: string | null
}

const PAGE_SIZE = 10

export default function DailyAccountingTable({
  dailyBreakdown,
  monthlyBreakdown,
  selectedMonthFilter,
  onMonthFilterChange,
  expandedDay,
  onToggleExpandDay,
  canSettle,
  onToggleSettlement,
  isLoading = false,
  error = null,
}: DailyAccountingTableProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'settled' | 'pending'>('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)

  const filteredDays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return dailyBreakdown.filter((d) => {
      if (selectedMonthFilter !== 'all' && !d.date.startsWith(selectedMonthFilter)) {
        return false
      }
      if (statusFilter === 'settled' && !d.isSettled) return false
      if (statusFilter === 'pending' && d.isSettled) return false
      if (dateFrom && d.date < dateFrom) return false
      if (dateTo && d.date > dateTo) return false
      if (q) {
        const matchesDay =
          d.date.toLowerCase().includes(q) ||
          d.dateFormatted.toLowerCase().includes(q) ||
          d.dayOfWeek.toLowerCase().includes(q)
        const matchesClient = (d.clients || []).some(
          (c) =>
            c.first_name?.toLowerCase().includes(q) ||
            c.last_name?.toLowerCase().includes(q) ||
            c.phone?.toLowerCase().includes(q) ||
            c.service_type?.toLowerCase().includes(q)
        )
        if (!matchesDay && !matchesClient) return false
      }
      return true
    })
  }, [dailyBreakdown, selectedMonthFilter, statusFilter, dateFrom, dateTo, searchQuery])

  useEffect(() => {
    setPage(1)
  }, [selectedMonthFilter, statusFilter, dateFrom, dateTo, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filteredDays.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginatedDays = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredDays.slice(start, start + PAGE_SIZE)
  }, [filteredDays, safePage])

  const filteredTotals = useMemo(() => {
    return filteredDays.reduce(
      (acc, d) => ({
        clients: acc.clients + d.clientCount,
        revenue: acc.revenue + d.revenue,
        cost: acc.cost + d.cost,
        netProfit: acc.netProfit + d.netProfit,
        commission: acc.commission + d.commission,
      }),
      { clients: 0, revenue: 0, cost: 0, netProfit: 0, commission: 0 }
    )
  }, [filteredDays])

  const applyQuickRange = (daysBack: number | null) => {
    if (daysBack === null) {
      setDateFrom('')
      setDateTo('')
      return
    }
    const today = new Date()
    setDateTo(format(today, 'yyyy-MM-dd'))
    setDateFrom(format(subDays(today, daysBack - 1), 'yyyy-MM-dd'))
  }

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] p-5 space-y-3">
        {[...Array(5)].map((_, idx) => (
          <div key={idx} className="h-11 rounded-xl bg-[#F4F6FC] animate-pulse" />
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-white rounded-[16px] border border-[#FECACA] p-8 text-center">
        <AlertTriangle size={28} className="mx-auto text-[#EF4444] mb-2" />
        <p className="text-sm font-bold text-[#151A35]">Kunlik hisob-kitobni yuklashda xatolik</p>
        <p className="text-xs text-[#78819B] mt-1">{error}</p>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-[16px] border border-[#E7EAF3] shadow-[0_2px_10px_-3px_rgba(21,26,53,0.05)] overflow-hidden">
      {/* Filters & Working Days Toolbar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#E7EAF3] flex flex-col gap-3 bg-[#FAFBFD]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Search by date or client */}
            <div className="relative w-full sm:w-56">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78819B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Sana, mijoz yoki xizmat..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E7EAF3] bg-white text-xs text-[#151A35] placeholder:text-[#78819B] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
              />
            </div>

            {monthlyBreakdown.length > 0 && (
              <select
                value={selectedMonthFilter}
                onChange={(e) => onMonthFilterChange(e.target.value)}
                aria-label="Oyni tanlash"
                className="h-9 px-3 rounded-xl border border-[#E7EAF3] bg-white text-xs font-bold text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
              >
                <option value="all">Barcha oylar kunlari</option>
                {monthlyBreakdown.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.monthName} ({m.workingDaysCount} kun)
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label="Holat filtri"
              className="h-9 px-3 rounded-xl border border-[#E7EAF3] bg-white text-xs font-bold text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
            >
              <option value="all">Barcha holatlar</option>
              <option value="settled">Qabul qilindi</option>
              <option value="pending">Kutilmoqda</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#635BFF]/10 text-[#635BFF] font-bold tabular-nums">
              <Calendar size={13} />
              <span>Jami ish kunlari: {filteredDays.length} ta</span>
            </span>
          </div>
        </div>

        {/* Date Range Picker Row */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Boshlanish sanasi"
              className="h-8 px-2.5 rounded-xl border border-[#E7EAF3] bg-white text-xs font-medium text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
            />
            <span className="text-xs text-[#78819B]">—</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Tugash sanasi"
              className="h-8 px-2.5 rounded-xl border border-[#E7EAF3] bg-white text-xs font-medium text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
            />
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => applyQuickRange(7)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-[#635BFF]/10 text-[#78819B] hover:text-[#635BFF] border border-[#E7EAF3] transition-colors"
            >
              7 kun
            </button>
            <button
              type="button"
              onClick={() => applyQuickRange(30)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-[#635BFF]/10 text-[#78819B] hover:text-[#635BFF] border border-[#E7EAF3] transition-colors"
            >
              30 kun
            </button>
            {(dateFrom || dateTo || selectedMonthFilter !== 'all' || statusFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setStatusFilter('all')
                  onMonthFilterChange('all')
                  applyQuickRange(null)
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#635BFF]/10 text-[#635BFF] inline-flex items-center gap-1 transition-colors"
                title="Filtrni tozalash"
              >
                <RotateCcw size={11} />
                <span>Tozalash</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {filteredDays.length === 0 ? (
        <div className="p-10 text-center">
          <Calendar size={34} className="mx-auto text-[#CBD5E1] mb-2.5" />
          <p className="text-sm font-bold text-[#151A35]">Kunlik ulushlar yozuvi mavjud emas</p>
          <p className="text-xs text-[#78819B] mt-1">
            Tanlangan davr bo&apos;yicha yozuvlar topilmadi yoki menejerga hali mijoz biriktirilmagan.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto max-h-[440px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_#E7EAF3]">
                <tr className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">
                  <th className="py-3 px-4">Sana &amp; Vaqt</th>
                  <th className="py-3 px-3 text-center">Arizalar</th>
                  <th className="py-3 px-3 text-right">Kirim</th>
                  <th className="py-3 px-3 text-right">Chiqim</th>
                  <th className="py-3 px-3 text-right">Sof foyda</th>
                  <th className="py-3 px-3 text-right">Menejer ulushi (40%)</th>
                  <th className="py-3 px-3 text-center">Holat</th>
                  <th className="py-3 px-3 text-center w-12">Tafsilot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs font-medium">
                {paginatedDays.map((day) => {
                  const isExpanded = expandedDay === day.date
                  const dayClients = day.clients || []

                  return (
                    <React.Fragment key={day.date}>
                      <tr
                        onClick={() => onToggleExpandDay(isExpanded ? null : day.date)}
                        className={clsx(
                          'transition-colors cursor-pointer select-none',
                          isExpanded
                            ? 'bg-[#635BFF]/[0.05]'
                            : day.isSettled
                            ? 'bg-[#F8FAFC]/60 hover:bg-[#F4F6FC]'
                            : day.isToday
                            ? 'bg-[#FFFBEB]/50 hover:bg-[#FEF3C7]/40'
                            : 'bg-white hover:bg-[#F4F6FC]/70'
                        )}
                      >
                        {/* Sana & Vaqt */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-[#151A35]">{day.dateFormatted}</span>
                            <span className="text-[#78819B] text-[11px]">({day.dayOfWeek})</span>
                            {day.isToday && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-[#F59E0B] text-white">
                                Bugun
                              </span>
                            )}
                            {day.isYesterday && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-[#E7EAF3] text-[#151A35]">
                                Kecha
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#78819B] font-mono mt-0.5 tabular-nums">
                            Vaqt: {day.timeFormatted}
                          </div>
                        </td>

                        {/* Arizalar */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-lg bg-[#F4F6FC] font-bold text-[#151A35] text-[11px] tabular-nums">
                            {day.clientCount} ta
                          </span>
                        </td>

                        {/* Kirim */}
                        <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-[#059669] tabular-nums">
                          +{formatUzbekCurrency(day.revenue)}
                        </td>

                        {/* Chiqim */}
                        <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-[#EF4444] tabular-nums">
                          {day.cost > 0 ? `-${formatUzbekCurrency(day.cost)}` : '—'}
                        </td>

                        {/* Sof foyda */}
                        <td className="py-3 px-3 text-right whitespace-nowrap font-extrabold text-[#10B981] tabular-nums">
                          +{formatUzbekCurrency(day.netProfit)}
                        </td>

                        {/* Menejer ulushi (40%) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span
                            className={clsx(
                              'inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black tabular-nums',
                              day.isSettled
                                ? 'bg-[#10B981]/10 text-[#059669]'
                                : 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                            )}
                          >
                            +{formatUzbekCurrency(day.commission)}
                          </span>
                        </td>

                        {/* Holat */}
                        <td
                          className="py-3 px-3 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {day.isSettled ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#10B981]/[0.12] text-[#047857] border border-[#10B981]/25">
                                <CheckCircle2 size={11} />
                                <span>Qabul qilindi</span>
                              </span>
                              {canSettle && (
                                <button
                                  type="button"
                                  onClick={() => onToggleSettlement(day)}
                                  className="text-[10px] font-semibold text-[#78819B] hover:text-[#EF4444] underline"
                                  title="Qayta kutilmoqda qilish"
                                >
                                  Bekor
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#F59E0B]/[0.12] text-[#B45309] border border-[#F59E0B]/30">
                                <Clock size={10} />
                                <span>Kutilmoqda</span>
                              </span>
                              {canSettle && (
                                <button
                                  type="button"
                                  onClick={() => onToggleSettlement(day)}
                                  className="px-2 py-0.5 rounded-md bg-[#10B981] hover:bg-[#059669] text-white text-[10px] font-bold transition-colors"
                                  title="Tushumni tasdiqlash"
                                >
                                  Yopish
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Tafsilot */}
                        <td
                          className="py-3 px-3 text-center"
                          onClick={(e) => {
                            e.stopPropagation()
                            onToggleExpandDay(isExpanded ? null : day.date)
                          }}
                        >
                          <button
                            type="button"
                            className={clsx(
                              'inline-flex items-center justify-center w-7 h-7 rounded-lg transition-colors',
                              isExpanded
                                ? 'bg-[#635BFF]/10 text-[#635BFF]'
                                : 'text-[#78819B] hover:bg-[#F4F6FC] hover:text-[#151A35]'
                            )}
                            aria-label="Kun tafsilotini ochish"
                          >
                            {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </button>
                        </td>
                      </tr>

                      {/* Expandable Client Deals */}
                      {isExpanded && (
                        <tr className="bg-[#F4F6FC]/70">
                          <td colSpan={8} className="p-3 sm:p-4">
                            <div className="bg-white rounded-xl border border-[#E7EAF3] p-3.5 space-y-2.5 shadow-sm">
                              <div className="flex items-center justify-between flex-wrap gap-2">
                                <span className="text-xs font-extrabold text-[#151A35] inline-flex items-center gap-1.5">
                                  <Sparkles size={13} className="text-[#635BFF]" />
                                  <span>{day.dateFormatted} kungi arizalar va 40% ulush tafsiloti</span>
                                </span>
                                <span className="text-xs font-extrabold text-[#10B981] tabular-nums">
                                  Kunlik ulush: +{formatUzbekCurrency(day.commission)}
                                </span>
                              </div>

                              {dayClients.length === 0 ? (
                                <p className="text-xs text-[#78819B] italic">Mijozlar topilmadi</p>
                              ) : (
                                <>
                                  {/* Mobile-friendly transaction cards */}
                                  <div className="sm:hidden space-y-2.5">
                                    {dayClients.map((c) => {
                                      const dt = toSafeDate(c.created_at)
                                      const clientTime = dt ? format(dt, 'HH:mm') : '—'
                                      const isPaid = c.payment_status === 'paid' || c.status === 'completed'
                                      return (
                                        <div
                                          key={c.id}
                                          className="rounded-xl border border-[#E7EAF3] bg-[#FAFBFD] p-3 space-y-2"
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div>
                                              <p className="text-xs font-bold text-[#151A35]">
                                                {c.first_name} {c.last_name || ''}
                                              </p>
                                              <p className="text-[11px] text-[#78819B]">
                                                {c.service_type || 'Xizmat'} • {clientTime}
                                              </p>
                                            </div>
                                            <span
                                              className={clsx(
                                                'px-2 py-0.5 rounded-full text-[10px] font-bold',
                                                isPaid
                                                  ? 'bg-[#10B981]/[0.12] text-[#047857]'
                                                  : 'bg-[#F59E0B]/[0.12] text-[#B45309]'
                                              )}
                                            >
                                              {isPaid ? "To'landi" : 'Kutilmoqda'}
                                            </span>
                                          </div>
                                          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#E7EAF3] text-[11px] tabular-nums">
                                            <div>
                                              <span className="text-[#78819B] block">Kirim</span>
                                              <span className="font-bold text-[#059669]">
                                                +{formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                                              </span>
                                            </div>
                                            <div>
                                              <span className="text-[#78819B] block">Chiqim</span>
                                              <span className="font-bold text-[#EF4444]">
                                                {Number(c.service_cost || 0) > 0
                                                  ? `-${formatUzbekCurrency(Number(c.service_cost))}`
                                                  : '—'}
                                              </span>
                                            </div>
                                            <div className="text-right">
                                              <span className="text-[#78819B] block">40% Ulush</span>
                                              <span className="font-black text-[#10B981]">
                                                +{formatUzbekCurrency(c.calculatedCommission)}
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>

                                  {/* Desktop/Tablet detailed table */}
                                  <div className="hidden sm:block overflow-x-auto">
                                    <table className="w-full text-left text-xs border-collapse">
                                      <thead>
                                        <tr className="bg-[#F8FAFC] text-[10px] font-bold text-[#78819B] uppercase border-b border-[#E7EAF3]">
                                          <th className="py-2 px-2.5">Vaqt</th>
                                          <th className="py-2 px-2.5">Mijoz</th>
                                          <th className="py-2 px-2.5">Xizmat turi</th>
                                          <th className="py-2 px-2.5 text-right">Kirim</th>
                                          <th className="py-2 px-2.5 text-right">Chiqim</th>
                                          <th className="py-2 px-2.5 text-right">Sof foyda</th>
                                          <th className="py-2 px-2.5 text-right">40% Ulush</th>
                                          <th className="py-2 px-2.5 text-center">To&apos;lov</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-[#F1F5F9]">
                                        {dayClients.map((c) => {
                                          const dt = toSafeDate(c.created_at)
                                          const clientTime = dt ? format(dt, 'HH:mm') : '—'
                                          const isPaid = c.payment_status === 'paid' || c.status === 'completed'

                                          return (
                                            <tr key={c.id} className="hover:bg-[#FAFBFD]">
                                              <td className="py-2 px-2.5 font-mono text-[#78819B] tabular-nums">
                                                {clientTime}
                                              </td>
                                              <td className="py-2 px-2.5">
                                                <div className="font-bold text-[#151A35]">
                                                  {c.first_name} {c.last_name || ''}
                                                </div>
                                                {c.phone && (
                                                  <div className="text-[10px] text-[#78819B] tabular-nums">
                                                    {c.phone}
                                                  </div>
                                                )}
                                              </td>
                                              <td className="py-2 px-2.5 text-[#151A35]">
                                                {c.service_type || 'Xizmat'}
                                              </td>
                                              <td className="py-2 px-2.5 text-right font-semibold text-[#059669] tabular-nums">
                                                +{formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                                              </td>
                                              <td className="py-2 px-2.5 text-right font-semibold text-[#EF4444] tabular-nums">
                                                {Number(c.service_cost || 0) > 0
                                                  ? `-${formatUzbekCurrency(Number(c.service_cost))}`
                                                  : '—'}
                                              </td>
                                              <td className="py-2 px-2.5 text-right font-bold text-[#10B981] tabular-nums">
                                                +{formatUzbekCurrency(c.calculatedProfit)}
                                              </td>
                                              <td className="py-2 px-2.5 text-right font-black text-[#10B981] tabular-nums">
                                                +{formatUzbekCurrency(c.calculatedCommission)}
                                              </td>
                                              <td className="py-2 px-2.5 text-center">
                                                <span
                                                  className={clsx(
                                                    'px-2 py-0.5 rounded-full text-[10px] font-bold',
                                                    isPaid
                                                      ? 'bg-[#10B981]/[0.12] text-[#047857]'
                                                      : 'bg-[#F59E0B]/[0.12] text-[#B45309]'
                                                  )}
                                                >
                                                  {isPaid ? "To'landi" : 'Kutilmoqda'}
                                                </span>
                                              </td>
                                            </tr>
                                          )
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8FAFC] font-extrabold text-xs text-[#151A35] border-t-2 border-[#E7EAF3] tabular-nums">
                  <td className="py-3 px-4">JAMI ({filteredDays.length} kun):</td>
                  <td className="py-3 px-3 text-center">{filteredTotals.clients} ta</td>
                  <td className="py-3 px-3 text-right text-[#059669]">+{formatUzbekCurrency(filteredTotals.revenue)}</td>
                  <td className="py-3 px-3 text-right text-[#EF4444]">
                    -{formatUzbekCurrency(filteredTotals.cost)}
                  </td>
                  <td className="py-3 px-3 text-right text-[#10B981]">+{formatUzbekCurrency(filteredTotals.netProfit)}</td>
                  <td className="py-3 px-3 text-right text-[#10B981]">
                    +{formatUzbekCurrency(filteredTotals.commission)}
                  </td>
                  <td colSpan={2} className="py-3 px-3 text-center text-[11px] text-[#78819B]">
                    40% muhrlangan
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-4 sm:px-5 py-3 border-t border-[#E7EAF3] flex items-center justify-between text-xs bg-white">
              <span className="text-[#78819B] tabular-nums">
                Sahifa <strong className="text-[#151A35]">{safePage}</strong> / {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-[#E7EAF3] text-[#151A35] disabled:opacity-40 hover:bg-[#F4F6FC]"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-[#E7EAF3] text-[#151A35] disabled:opacity-40 hover:bg-[#F4F6FC]"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
