import { ArrowRight, Clock, Database, TrendingUp, Users, Wallet } from 'lucide-react'
import clsx from 'clsx'
import { formatUzbekCurrency } from '../../lib/services'

interface ClientsKpiCardsProps {
  monthLabel: string
  monthlyRevenue: number
  monthlyTotalEntered: number
  prevMonthDeltaPct: number | null
  todayCommission: number
  todayClientsCount: number
  totalCommission: number
  totalClientsCount: number
  todayTotalIncome: number
  todayCompletedCount: number
  todayPendingCount: number
  onOpenMonthlyHistory: () => void
  onOpenManagerProfile: () => void
  onFilterPending: () => void
}

export default function ClientsKpiCards({
  monthLabel,
  monthlyRevenue,
  monthlyTotalEntered,
  prevMonthDeltaPct,
  todayCommission,
  todayClientsCount,
  totalCommission,
  totalClientsCount,
  todayTotalIncome,
  todayCompletedCount,
  todayPendingCount,
  onOpenMonthlyHistory,
  onOpenManagerProfile,
  onFilterPending,
}: ClientsKpiCardsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      {/* 1. Monthly Revenue */}
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenMonthlyHistory}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpenMonthlyHistory()
          }
        }}
        className="rounded-2xl border border-[#C9F0DB] dark:border-emerald-800/40 bg-gradient-to-br from-[#EEFCF5] to-[#E3F9EE] dark:from-emerald-950/40 dark:to-emerald-900/20 p-4 flex flex-col justify-between cursor-pointer hover:shadow-md transition-all group"
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                <Database size={16} />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 leading-tight truncate">
                {monthLabel} tushumi
              </span>
            </div>
            {prevMonthDeltaPct !== null && (
              <span
                className={clsx(
                  'rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums flex-shrink-0',
                  prevMonthDeltaPct >= 0
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                )}
              >
                {prevMonthDeltaPct >= 0 ? `+${prevMonthDeltaPct}%` : `${prevMonthDeltaPct}%`}
              </span>
            )}
          </div>
          <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-emerald-700 dark:text-emerald-300 tabular-nums">
            {formatUzbekCurrency(monthlyRevenue)}
          </p>
        </div>

        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#4B5572] dark:text-slate-300 tabular-nums">
            <span className="truncate">Bazaga kiritilgan:</span>
            <strong className="text-[#151A35] dark:text-white shrink-0">
              {formatUzbekCurrency(monthlyTotalEntered)}
            </strong>
          </div>
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
            <span>Oldingi oylarni ko'rish</span>
            <ArrowRight size={11} />
          </p>
        </div>
      </div>

      {/* 2. Today's 40% Commission */}
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenManagerProfile}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpenManagerProfile()
          }
        }}
        className="rounded-2xl border border-[#D8CCFA] dark:border-violet-800/40 bg-gradient-to-br from-[#F4EFFF] to-[#EAE2FF] dark:from-violet-950/40 dark:to-violet-900/20 p-4 flex flex-col justify-between cursor-pointer hover:shadow-md transition-all group"
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#635BFF]/15 text-[#635BFF] dark:text-violet-400 flex items-center justify-center flex-shrink-0">
                <Users size={16} />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#3B2FA3] dark:text-violet-300 leading-tight">
                Bugungi 40% ulushingiz
              </span>
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#4F46E5] dark:text-violet-300 tabular-nums">
            +{formatUzbekCurrency(todayCommission)}
          </p>
        </div>

        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#4B5572] dark:text-slate-300 tabular-nums">
            <span>Bugungi arizalaringiz:</span>
            <strong className="text-[#151A35] dark:text-white">{todayClientsCount} ta</strong>
          </div>
          <p className="text-[11px] font-semibold text-[#5848F4] dark:text-violet-400 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
            <span>Batafsil hisobotni ko'rish</span>
            <ArrowRight size={11} />
          </p>
        </div>
      </div>

      {/* 3. Total Accumulated 40% Commission */}
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenManagerProfile}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpenManagerProfile()
          }
        }}
        className="rounded-2xl border border-[#CDDDFD] dark:border-indigo-800/40 bg-gradient-to-br from-[#EFF4FF] to-[#E4ECFF] dark:from-indigo-950/40 dark:to-indigo-900/20 p-4 flex flex-col justify-between cursor-pointer hover:shadow-md transition-all group"
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
                <Wallet size={16} />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-indigo-300 leading-tight">
                Umumiy jamg'arma ulushingiz
              </span>
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#2D38B8] dark:text-indigo-300 tabular-nums">
            {formatUzbekCurrency(totalCommission)}
          </p>
        </div>

        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#4B5572] dark:text-slate-300 tabular-nums">
            <span>Jami mijozlaringiz:</span>
            <strong className="text-[#151A35] dark:text-white">{totalClientsCount} ta</strong>
          </div>
          <p className="text-[11px] font-semibold text-[#2D38B8] dark:text-indigo-400 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
            <span>Profil tarixini ko'rish</span>
            <ArrowRight size={11} />
          </p>
        </div>
      </div>

      {/* 4. Today's Total Revenue */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-gradient-to-br from-[#F8FAFF] to-[#F1F5FC] dark:from-[#111827] dark:to-[#0F172A] p-4 flex flex-col justify-between transition-all hover:shadow-sm">
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
                <TrendingUp size={16} />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4B5572] dark:text-slate-300 leading-tight">
                Bugungi jami tushum
              </span>
            </div>
            <span className="rounded-md bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-[#4B5572] dark:text-slate-300 tabular-nums shrink-0">
              {todayCompletedCount} ta
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#151A35] dark:text-white tabular-nums">
            {formatUzbekCurrency(todayTotalIncome)}
          </p>
        </div>

        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#4B5572] dark:text-slate-300 tabular-nums">
            <span>To'langan arizalar:</span>
            <span className="rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[11px] font-bold">
              {todayCompletedCount} ta
            </span>
          </div>
          <p className="text-[11px] text-[#78819B] dark:text-slate-400">Ofis bo'yicha jami kirim</p>
        </div>
      </div>

      {/* 5. Pending Cashier */}
      <div
        role="button"
        tabIndex={0}
        onClick={onFilterPending}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onFilterPending()
          }
        }}
        className="rounded-2xl border border-[#FBE2B4] dark:border-amber-800/40 bg-gradient-to-br from-[#FFF8EC] to-[#FFF1D8] dark:from-amber-950/40 dark:to-amber-900/20 p-4 flex flex-col justify-between cursor-pointer hover:shadow-md transition-all"
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                <Clock size={16} />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300 leading-tight">
                Kassada kutilmoqda
              </span>
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-amber-700 dark:text-amber-300 tabular-nums">
            {todayPendingCount} ta ariza
          </p>
        </div>

        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#4B5572] dark:text-slate-300 tabular-nums">
            <span>To'lov kutilmoqda:</span>
            <span className="rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 text-[11px] font-bold">
              {todayPendingCount} ta
            </span>
          </div>
          <p className="text-[11px] text-[#78819B] dark:text-slate-400">Kassir to'lovini kutmoqda</p>
        </div>
      </div>
    </div>
  )
}
