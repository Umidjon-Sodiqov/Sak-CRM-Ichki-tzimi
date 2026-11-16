import { useEffect, useMemo, useState } from 'react'
import {
  X,
  TrendingUp,
  TrendingDown,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  Briefcase,
  Users,
  Wallet,
  Clock,
  ChevronRight,
  Layers,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts'
import clsx from 'clsx'
import { useMonthlyFinancials } from '../../hooks/useMonthlyFinancials'
import { formatUzbekCurrency } from '../../lib/services'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser } from '../../lib/authAccessControl'

interface MonthlyHistoryModalProps {
  open: boolean
  onClose: () => void
  initialMonthKey?: string
}

function formatCompactMoney(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} mlrd`
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} mln`
  if (amount >= 1_000) return `${Math.round(amount / 1_000)} ming`
  return String(amount)
}

export default function MonthlyHistoryModal({
  open,
  onClose,
  initialMonthKey,
}: MonthlyHistoryModalProps) {
  const { user, profile } = useAuth()
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const {
    currentMonthKey,
    currentMonth,
    monthsHistory,
    monthsChronological,
    allTimeTotalRevenue,
    allTimeTotalEntered,
    isLoading,
  } = useMonthlyFinancials()

  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(
    initialMonthKey || currentMonthKey
  )

  useEffect(() => {
    if (open) {
      setSelectedMonthKey(initialMonthKey || currentMonthKey)
    }
  }, [open, initialMonthKey, currentMonthKey])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const selectedMonth = useMemo(() => {
    return (
      monthsHistory.find((m) => m.monthKey === selectedMonthKey) ||
      currentMonth ||
      monthsHistory[0]
    )
  }, [monthsHistory, selectedMonthKey, currentMonth])

  if (!open) return null

  const maxServiceAmount = selectedMonth?.topServices[0]?.amount || 1
  const maxManagerAmount = selectedMonth?.topManagers[0]?.amount || 1

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Oylik tushumlar va baza tarixi"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div
        className={clsx(
          'relative w-full max-w-5xl rounded-2xl border shadow-modal flex flex-col max-h-[92vh] overflow-hidden animate-welcome-stage',
          isSuperAdmin
            ? 'bg-[#0D1527] border-slate-800 text-slate-100'
            : 'bg-white border-neutral-200 text-neutral-900'
        )}
      >
        {/* Header */}
        <div
          className={clsx(
            'flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b shrink-0',
            isSuperAdmin ? 'border-slate-800 bg-[#09101F]' : 'border-neutral-100 bg-white'
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={clsx(
                'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                isSuperAdmin
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-emerald-50 text-emerald-600 border border-emerald-200/80'
              )}
            >
              <Calendar size={19} />
            </div>
            <div className="min-w-0">
              <h2
                className={clsx(
                  'font-display text-base sm:text-lg font-bold tracking-tight truncate',
                  isSuperAdmin ? 'text-white' : 'text-neutral-900'
                )}
              >
                Oylik Tushumlar & Baza Aylanmasi Tarixi
              </h2>
              <p
                className={clsx(
                  'text-xs mt-0.5 truncate',
                  isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                )}
              >
                Joriy va oldingi oylardagi bazaga kiritilgan summalar va tasdiqlangan tushumlar
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={clsx(
              'p-2 rounded-xl transition-colors shrink-0',
              isSuperAdmin
                ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700'
            )}
            aria-label="Yopish"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Top 3 Summary KPIs */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* KPI 1: Current Month Revenue */}
            <div
              className={clsx(
                'p-4 rounded-xl border',
                isSuperAdmin
                  ? 'bg-[#09101F] border-slate-800'
                  : 'bg-neutral-50/70 border-neutral-200/80'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={clsx(
                    'text-[11px] font-bold uppercase tracking-wider',
                    isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                  )}
                >
                  {currentMonth?.label || 'Joriy oy'} tushumi
                </span>
                <TrendingUp size={15} className="text-emerald-500 shrink-0" />
              </div>
              <p
                className={clsx(
                  'text-2xl font-black mt-1.5 tabular-nums tracking-tight',
                  isSuperAdmin ? 'text-emerald-400' : 'text-emerald-700'
                )}
              >
                {formatUzbekCurrency(currentMonth?.revenue || 0)}
              </p>
              <div
                className={clsx(
                  'mt-2 flex items-center justify-between text-xs font-medium',
                  isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                )}
              >
                <span>{currentMonth?.paidCount || 0} ta to'langan ariza</span>
                {currentMonth?.prevMonthDeltaPct !== null &&
                  currentMonth?.prevMonthDeltaPct !== undefined && (
                    <span
                      className={clsx(
                        'inline-flex items-center gap-0.5 font-bold tabular-nums',
                        currentMonth.prevMonthDeltaPct >= 0
                          ? 'text-emerald-500'
                          : 'text-rose-500'
                      )}
                    >
                      {currentMonth.prevMonthDeltaPct >= 0 ? (
                        <ArrowUpRight size={13} />
                      ) : (
                        <ArrowDownRight size={13} />
                      )}
                      {Math.abs(currentMonth.prevMonthDeltaPct)}%
                    </span>
                  )}
              </div>
            </div>

            {/* KPI 2: Total Entered into Database this Month */}
            <div
              className={clsx(
                'p-4 rounded-xl border',
                isSuperAdmin
                  ? 'bg-[#09101F] border-slate-800'
                  : 'bg-neutral-50/70 border-neutral-200/80'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={clsx(
                    'text-[11px] font-bold uppercase tracking-wider',
                    isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                  )}
                >
                  Bazaga kiritilgan (Shu oy)
                </span>
                <Layers size={15} className="text-indigo-500 shrink-0" />
              </div>
              <p
                className={clsx(
                  'text-2xl font-black mt-1.5 tabular-nums tracking-tight',
                  isSuperAdmin ? 'text-white' : 'text-neutral-900'
                )}
              >
                {formatUzbekCurrency(currentMonth?.totalEntered || 0)}
              </p>
              <div className="mt-2 space-y-1.5">
                <div
                  className={clsx(
                    'flex items-center justify-between text-xs font-medium tabular-nums',
                    isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                  )}
                >
                  <span>{currentMonth?.enteredCount || 0} ta kiritilgan ariza</span>
                  <span className="font-bold text-indigo-500">
                    {currentMonth?.collectionRate || 0}% to'langan
                  </span>
                </div>
                <div
                  className={clsx(
                    'h-1.5 w-full rounded-full overflow-hidden',
                    isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-200'
                  )}
                >
                  <div
                    className="h-full bg-indigo-500 rounded-full transition-all duration-500"
                    style={{ width: `${currentMonth?.collectionRate || 0}%` }}
                  />
                </div>
              </div>
            </div>

            {/* KPI 3: All-Time Cumulative */}
            <div
              className={clsx(
                'p-4 rounded-xl border',
                isSuperAdmin
                  ? 'bg-[#09101F] border-slate-800'
                  : 'bg-neutral-50/70 border-neutral-200/80'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={clsx(
                    'text-[11px] font-bold uppercase tracking-wider',
                    isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                  )}
                >
                  Barcha oylar jami tushumi
                </span>
                <Wallet size={15} className="text-amber-500 shrink-0" />
              </div>
              <p
                className={clsx(
                  'text-2xl font-black mt-1.5 tabular-nums tracking-tight',
                  isSuperAdmin ? 'text-amber-400' : 'text-neutral-900'
                )}
              >
                {formatUzbekCurrency(allTimeTotalRevenue)}
              </p>
              <p
                className={clsx(
                  'mt-2 text-xs font-medium tabular-nums',
                  isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                )}
              >
                {monthsHistory.length} ta oy · Bazada: {formatUzbekCurrency(allTimeTotalEntered)}
              </p>
            </div>
          </div>

          {/* Monthly Trend Bar Chart */}
          {monthsChronological.length > 0 && (
            <div
              className={clsx(
                'p-4 rounded-xl border',
                isSuperAdmin ? 'bg-[#09101F] border-slate-800' : 'bg-white border-neutral-200/80'
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div>
                  <h3
                    className={clsx(
                      'text-sm font-bold',
                      isSuperAdmin ? 'text-white' : 'text-neutral-900'
                    )}
                  >
                    Oylar kesimida tushum dinamikasi
                  </h3>
                  <p
                    className={clsx(
                      'text-xs',
                      isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                    )}
                  >
                    Istalgan oy ustuniga bosib batafsil ko'rsatkichlarni oching
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                    <span className={isSuperAdmin ? 'text-slate-300' : 'text-neutral-600'}>
                      Tasdiqlangan tushum
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={clsx(
                        'w-2.5 h-2.5 rounded-sm',
                        isSuperAdmin ? 'bg-indigo-500/60' : 'bg-indigo-200'
                      )}
                    />
                    <span className={isSuperAdmin ? 'text-slate-300' : 'text-neutral-600'}>
                      Bazaga kiritilgan
                    </span>
                  </span>
                </div>
              </div>

              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={monthsChronological}
                    margin={{ top: 6, right: 6, left: 0, bottom: 0 }}
                    onClick={(state: any) => {
                      if (state?.activePayload?.[0]?.payload?.monthKey) {
                        setSelectedMonthKey(state.activePayload[0].payload.monthKey)
                      }
                    }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={isSuperAdmin ? '#1E293B' : '#f1f5f9'}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fontSize: 11, fill: isSuperAdmin ? '#94A3B8' : '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: isSuperAdmin ? '#94A3B8' : '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactMoney(Number(v))}
                      width={58}
                    />
                    <Tooltip
                      cursor={{ fill: isSuperAdmin ? 'rgba(30,41,59,0.5)' : '#f8fafc' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const item = payload[0].payload
                        return (
                          <div
                            className={clsx(
                              'rounded-xl border px-3.5 py-2.5 text-xs shadow-lg',
                              isSuperAdmin
                                ? 'bg-[#0D1527] border-slate-700 text-slate-100'
                                : 'bg-white border-neutral-200 text-neutral-900'
                            )}
                          >
                            <p className="font-bold mb-1">{item.label}</p>
                            <p className="text-emerald-500 font-semibold tabular-nums">
                              Tushum: {formatUzbekCurrency(item.revenue)}
                            </p>
                            <p
                              className={clsx(
                                'font-medium tabular-nums',
                                isSuperAdmin ? 'text-indigo-300' : 'text-indigo-600'
                              )}
                            >
                              Bazada: {formatUzbekCurrency(item.totalEntered)}
                            </p>
                          </div>
                        )
                      }}
                    />
                    <Bar
                      dataKey="totalEntered"
                      radius={[5, 5, 0, 0]}
                      barSize={22}
                      fill={isSuperAdmin ? 'rgba(99,102,241,0.35)' : '#c7d2fe'}
                    />
                    <Bar dataKey="revenue" radius={[5, 5, 0, 0]} barSize={22}>
                      {monthsChronological.map((entry) => (
                        <Cell
                          key={entry.monthKey}
                          cursor="pointer"
                          fill={
                            entry.monthKey === selectedMonth?.monthKey
                              ? '#10b981'
                              : isSuperAdmin
                              ? '#34d399'
                              : '#059669'
                          }
                          fillOpacity={entry.monthKey === selectedMonth?.monthKey ? 1 : 0.72}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Master-Detail: Previous Months List + Selected Month Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left column: Month Selector List */}
            <div
              className={clsx(
                'lg:col-span-5 rounded-xl border overflow-hidden flex flex-col',
                isSuperAdmin ? 'bg-[#09101F] border-slate-800' : 'bg-white border-neutral-200/80'
              )}
            >
              <div
                className={clsx(
                  'px-4 py-3 border-b flex items-center justify-between',
                  isSuperAdmin ? 'border-slate-800' : 'border-neutral-100'
                )}
              >
                <span
                  className={clsx(
                    'text-xs font-bold uppercase tracking-wider',
                    isSuperAdmin ? 'text-slate-300' : 'text-neutral-700'
                  )}
                >
                  Oylar ro'yxati ({monthsHistory.length})
                </span>
                <span
                  className={clsx(
                    'text-[11px]',
                    isSuperAdmin ? 'text-slate-500' : 'text-neutral-400'
                  )}
                >
                  Tanlash uchun bosing
                </span>
              </div>

              <div className="divide-y divide-neutral-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
                {isLoading && monthsHistory.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-400">
                    Ma'lumotlar yuklanmoqda...
                  </div>
                ) : (
                  monthsHistory.map((m) => {
                    const isSelected = m.monthKey === selectedMonth?.monthKey
                    return (
                      <button
                        key={m.monthKey}
                        type="button"
                        onClick={() => setSelectedMonthKey(m.monthKey)}
                        className={clsx(
                          'w-full px-4 py-3.5 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer',
                          isSelected
                            ? isSuperAdmin
                              ? 'bg-indigo-600/20 text-white'
                              : 'bg-primary-50/80 text-neutral-900'
                            : isSuperAdmin
                            ? 'hover:bg-slate-800/60 text-slate-200'
                            : 'hover:bg-neutral-50 text-neutral-800'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm truncate">{m.label}</span>
                            {m.isCurrentMonth && (
                              <span className="text-[11px] font-semibold text-emerald-500 shrink-0">
                                · Joriy oy
                              </span>
                            )}
                          </div>
                          <p
                            className={clsx(
                              'text-xs mt-0.5 tabular-nums truncate',
                              isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                            )}
                          >
                            Bazada: {formatUzbekCurrency(m.totalEntered)} · {m.enteredCount} ta ariza
                          </p>
                        </div>

                        <div className="text-right shrink-0 flex items-center gap-2">
                          <div>
                            <p
                              className={clsx(
                                'text-sm font-black tabular-nums',
                                isSuperAdmin ? 'text-emerald-400' : 'text-emerald-700'
                              )}
                            >
                              {formatUzbekCurrency(m.revenue)}
                            </p>
                            {m.prevMonthDeltaPct !== null && (
                              <p
                                className={clsx(
                                  'text-[11px] font-semibold tabular-nums flex items-center justify-end gap-0.5',
                                  m.prevMonthDeltaPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                                )}
                              >
                                {m.prevMonthDeltaPct >= 0 ? (
                                  <TrendingUp size={11} />
                                ) : (
                                  <TrendingDown size={11} />
                                )}
                                {m.prevMonthDeltaPct > 0 ? `+${m.prevMonthDeltaPct}%` : `${m.prevMonthDeltaPct}%`}
                              </p>
                            )}
                          </div>
                          <ChevronRight
                            size={15}
                            className={clsx(
                              'transition-transform',
                              isSelected
                                ? isSuperAdmin
                                  ? 'text-indigo-400 translate-x-0.5'
                                  : 'text-primary-600 translate-x-0.5'
                                : 'text-neutral-400'
                            )}
                          />
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </div>

            {/* Right column: Selected Month Details */}
            {selectedMonth && (
              <div
                className={clsx(
                  'lg:col-span-7 rounded-xl border p-4 sm:p-5 space-y-5',
                  isSuperAdmin ? 'bg-[#09101F] border-slate-800' : 'bg-white border-neutral-200/80'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-slate-800">
                  <div>
                    <h3
                      className={clsx(
                        'font-display text-base font-bold',
                        isSuperAdmin ? 'text-white' : 'text-neutral-900'
                      )}
                    >
                      {selectedMonth.label} — Batafsil hisobot
                    </h3>
                    <p
                      className={clsx(
                        'text-xs mt-0.5 tabular-nums',
                        isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                      )}
                    >
                      {selectedMonth.paidCount} ta tasdiqlangan · {selectedMonth.pendingCount} ta kutilmoqda · {selectedMonth.collectionRate}% yig'im
                    </p>
                  </div>
                </div>

                {/* Key Financial Breakdown Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <p className={clsx('text-[11px] font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
                      Tasdiqlangan tushum
                    </p>
                    <p className="text-base font-black text-emerald-500 tabular-nums mt-0.5">
                      {formatUzbekCurrency(selectedMonth.revenue)}
                    </p>
                  </div>
                  <div>
                    <p className={clsx('text-[11px] font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
                      Bazaga kiritilgan jami
                    </p>
                    <p className={clsx('text-base font-bold tabular-nums mt-0.5', isSuperAdmin ? 'text-white' : 'text-neutral-900')}>
                      {formatUzbekCurrency(selectedMonth.totalEntered)}
                    </p>
                  </div>
                  <div>
                    <p className={clsx('text-[11px] font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
                      Kutilayotgan qoldiq
                    </p>
                    <p className="text-base font-bold text-amber-500 tabular-nums mt-0.5">
                      {formatUzbekCurrency(selectedMonth.pendingAmount)}
                    </p>
                  </div>
                  <div>
                    <p className={clsx('text-[11px] font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
                      Boj & Xizmat tannarxi
                    </p>
                    <p className="text-base font-bold text-rose-500 tabular-nums mt-0.5">
                      {formatUzbekCurrency(selectedMonth.serviceCost)}
                    </p>
                  </div>
                  <div>
                    <p className={clsx('text-[11px] font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
                      Ofis xarajatlari
                    </p>
                    <p className="text-base font-bold text-rose-400 tabular-nums mt-0.5">
                      {formatUzbekCurrency(selectedMonth.officeExpenses)}
                    </p>
                  </div>
                  <div>
                    <p className={clsx('text-[11px] font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
                      Sof Foyda
                    </p>
                    <p
                      className={clsx(
                        'text-base font-black tabular-nums mt-0.5',
                        selectedMonth.netProfit >= 0 ? 'text-teal-500' : 'text-rose-500'
                      )}
                    >
                      {formatUzbekCurrency(selectedMonth.netProfit)}
                    </p>
                  </div>
                </div>

                {/* Top Services & Top Managers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-neutral-100 dark:border-slate-800">
                  {/* Top Services */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <Briefcase size={13} className="text-indigo-500" />
                      <h4
                        className={clsx(
                          'text-xs font-bold uppercase tracking-wider',
                          isSuperAdmin ? 'text-slate-300' : 'text-neutral-700'
                        )}
                      >
                        Top Xizmatlar
                      </h4>
                    </div>
                    {selectedMonth.topServices.length === 0 ? (
                      <p className="text-xs text-neutral-400 flex items-center gap-1.5 py-2">
                        <Clock size={12} /> Ushbu oyda ma'lumot yo'q
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedMonth.topServices.map((srv) => (
                          <div key={srv.name} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span
                                className={clsx(
                                  'truncate font-medium',
                                  isSuperAdmin ? 'text-slate-200' : 'text-neutral-800'
                                )}
                                title={srv.name}
                              >
                                {srv.name}
                              </span>
                              <span className="font-bold tabular-nums shrink-0 text-emerald-500">
                                {formatCompactMoney(srv.amount)} ({srv.count})
                              </span>
                            </div>
                            <div
                              className={clsx(
                                'h-1.5 rounded-full overflow-hidden',
                                isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-100'
                              )}
                            >
                              <div
                                className="h-full bg-indigo-500 rounded-full"
                                style={{
                                  width: `${Math.max(6, Math.round((srv.amount / maxServiceAmount) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Top Managers */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <Users size={13} className="text-emerald-500" />
                      <h4
                        className={clsx(
                          'text-xs font-bold uppercase tracking-wider',
                          isSuperAdmin ? 'text-slate-300' : 'text-neutral-700'
                        )}
                      >
                        Menejerlar Ulushi
                      </h4>
                    </div>
                    {selectedMonth.topManagers.length === 0 ? (
                      <p className="text-xs text-neutral-400 flex items-center gap-1.5 py-2">
                        <Clock size={12} /> Ushbu oyda ma'lumot yo'q
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedMonth.topManagers.map((mgr) => (
                          <div key={mgr.name} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span
                                className={clsx(
                                  'truncate font-medium',
                                  isSuperAdmin ? 'text-slate-200' : 'text-neutral-800'
                                )}
                              >
                                {mgr.name}
                              </span>
                              <span className="font-bold tabular-nums shrink-0 text-emerald-500">
                                {formatCompactMoney(mgr.amount)} ({mgr.count})
                              </span>
                            </div>
                            <div
                              className={clsx(
                                'h-1.5 rounded-full overflow-hidden',
                                isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-100'
                              )}
                            >
                              <div
                                className="h-full bg-emerald-500 rounded-full"
                                style={{
                                  width: `${Math.max(6, Math.round((mgr.amount / maxManagerAmount) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className={clsx(
            'px-5 sm:px-6 py-3.5 border-t flex items-center justify-between gap-3 shrink-0',
            isSuperAdmin ? 'border-slate-800 bg-[#09101F]' : 'border-neutral-100 bg-neutral-50'
          )}
        >
          <p className={clsx('text-xs', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Faol va arxivlangan barcha arizalar hamda to'lovlar asosida hisoblandi
          </p>
          <button
            type="button"
            onClick={onClose}
            className="btn-primary btn-sm whitespace-nowrap shrink-0"
          >
            Yopish
          </button>
        </div>
      </div>
    </div>
  )
}
