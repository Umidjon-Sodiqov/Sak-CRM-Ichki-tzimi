import { Calendar, Download, RefreshCw, Sparkles } from 'lucide-react'
import clsx from 'clsx'
import { formatUzFullDate, type DashboardPeriod } from './dashboardUtils'

interface DashboardHeaderProps {
  userName?: string | null
  isSuperAdmin?: boolean
  period: DashboardPeriod
  onPeriodChange: (period: DashboardPeriod) => void
  onRefresh: () => void
  isRefreshing: boolean
  onExportReport: () => void
}

const PERIOD_OPTIONS: { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Bugun' },
  { id: 'week', label: 'Hafta' },
  { id: 'month', label: 'Bu oy' },
  { id: 'year', label: 'Joriy yil' },
  { id: 'all', label: 'Barchasi' },
]

export default function DashboardHeader({
  userName,
  isSuperAdmin = true,
  period,
  onPeriodChange,
  onRefresh,
  isRefreshing,
  onExportReport,
}: DashboardHeaderProps) {
  const todayFormatted = formatUzFullDate(new Date())
  const headingText = isSuperAdmin
    ? 'Xush kelibsiz, Super Admin!'
    : `Xush kelibsiz, ${userName || 'Menejer'}!`

  return (
    <section
      className={clsx(
        'relative overflow-hidden rounded-[18px] border p-5 sm:p-6 transition-colors',
        'bg-white dark:bg-[#0D1527] border-[#E7EAF3] dark:border-slate-800',
        'shadow-[0_4px_20px_-6px_rgba(21,26,53,0.06)]'
      )}
    >
      {/* Subtle purple gradient accent aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-gradient-to-br from-[#635BFF]/15 via-[#8B5CF6]/10 to-transparent blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#635BFF] via-[#8B5CF6] to-[#3B82F6]"
      />

      <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        {/* Welcome text & date */}
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#635BFF] dark:text-indigo-300">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles size={13} className="text-[#8B5CF6]" />
              <span>SAK PRIME TRAVEL · Boshqaruv markazi</span>
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-slate-700">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#78819B] dark:text-slate-400 font-medium">
              <Calendar size={13} />
              <span className="tabular-nums">{todayFormatted}</span>
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#151A35] dark:text-white font-display text-balance">
            {headingText}
          </h1>

          <p className="text-[13.5px] text-[#78819B] dark:text-slate-400 max-w-2xl leading-relaxed">
            SAK PRIME TRAVEL boshqaruv paneli. Biznesingizning barcha muhim ko&apos;rsatkichlarini bir joyda kuzating.
          </p>
        </div>

        {/* Right Controls: Period Filter + Refresh + Export */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Date Range Segmented Control */}
          <div
            role="group"
            aria-label="Davrni tanlash"
            className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FC] dark:bg-slate-900 border border-[#E7EAF3] dark:border-slate-800 overflow-x-auto max-w-full"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPeriodChange(opt.id)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer',
                    active
                      ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white shadow-[0_4px_12px_-2px_rgba(99,91,255,0.45)]'
                      : 'text-[#5B647D] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white'
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          {/* Refresh button */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className={clsx(
              'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer',
              'bg-white dark:bg-slate-900 border-[#E7EAF3] dark:border-slate-700',
              'text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800',
              'disabled:opacity-60'
            )}
            title="Ma'lumotlarni yangilash"
          >
            <RefreshCw
              size={14}
              className={clsx('text-[#635BFF]', isRefreshing && 'animate-spin')}
            />
            <span>Yangilash</span>
          </button>

          {/* Export report button */}
          <button
            type="button"
            onClick={onExportReport}
            className={clsx(
              'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer',
              'bg-[#151A35] hover:bg-[#1E254B] dark:bg-[#635BFF] dark:hover:bg-[#5249F5] text-white shadow-sm'
            )}
          >
            <Download size={14} />
            <span>Hisobot eksport</span>
          </button>
        </div>
      </div>
    </section>
  )
}
