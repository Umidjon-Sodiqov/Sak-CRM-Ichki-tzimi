import React from 'react'
import {
  Folder, Calendar, ArrowRight, TrendingUp, CheckCircle2,
  Clock, DollarSign, ArrowUpRight, ArrowDownRight, Download
} from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import { parseISO, isToday, isYesterday } from 'date-fns'
import clsx from 'clsx'
import type { Client } from '../../types'
import { useAuth } from '../../contexts/AuthContext'

interface ArchiveDayCardProps {
  dayKey: string // "YYYY-MM-DD"
  clients: Client[]
  onOpen: (dayKey: string) => void
}

export const getDayTitleUz = (dateStr: string) => {
  try {
    const d = parseISO(dateStr)
    const monthsUz = [
      'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
      'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'
    ]
    const weekDaysUz = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba']
    const day = d.getDate()
    const month = monthsUz[d.getMonth()]
    const year = d.getFullYear()
    const weekDay = weekDaysUz[d.getDay()]
    return {
      formatted: `${day}-${month}, ${year}`,
      weekDay,
      dayNum: day,
      monthName: month,
      year,
      isTodayDate: isToday(d),
      isYesterdayDate: isYesterday(d),
    }
  } catch {
    return {
      formatted: dateStr,
      weekDay: '',
      dayNum: 0,
      monthName: '',
      year: 0,
      isTodayDate: false,
      isYesterdayDate: false,
    }
  }
}

export default function ArchiveDayCard({
  dayKey,
  clients,
  onOpen,
}: ArchiveDayCardProps) {
  const dayInfo = getDayTitleUz(dayKey)
  const { profile, user } = useAuth()
  const isSuperAdminOrAdmin = profile?.role === 'super_admin' || profile?.role === 'admin'
  const currentUserId = profile?.id || user?.id

  const stats = React.useMemo(() => {
    let totalKirim = 0
    let totalChiqim = 0
    let paidCount = 0
    let myProfit = 0

    clients.forEach((c) => {
      const price = Number(c.service_price || c.amount || 0)
      const cost = Number(c.service_cost || 0)
      const net = Math.max(0, price - cost)
      totalKirim += price
      totalChiqim += cost
      if (c.payment_status === 'paid' || c.status === 'completed') {
        paidCount++
      }
      if (c.assigned_to === currentUserId || c.created_by === currentUserId) {
        myProfit += net
      }
    })

    const totalProfit = totalKirim - totalChiqim
    return {
      count: clients.length,
      paidCount,
      totalKirim,
      totalChiqim,
      totalProfit,
      myProfit,
      myCommission: Math.round(myProfit * 0.40),
    }
  }, [clients, currentUserId])

  return (
    <div
      onClick={() => onOpen(dayKey)}
      className="group relative bg-white rounded-2xl border border-neutral-200 hover:border-amber-400 p-5 transition-all duration-200 shadow-xs hover:shadow-md cursor-pointer flex flex-col justify-between"
    >
      {/* Top accent line */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 rounded-t-2xl opacity-80 group-hover:opacity-100 transition-opacity" />

      {/* Header section */}
      <div>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-200/70 flex items-center justify-center group-hover:bg-amber-500 group-hover:text-white transition-colors shrink-0 shadow-2xs">
              <Folder size={24} className="transition-transform group-hover:scale-105" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-neutral-900 tracking-tight group-hover:text-amber-950">
                  {dayInfo.formatted}
                </h3>
                {dayInfo.isYesterdayDate && (
                  <span className="text-[11px] font-extrabold bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-md border border-blue-200">
                    Kecha
                  </span>
                )}
                {dayInfo.isTodayDate && (
                  <span className="text-[11px] font-extrabold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-md border border-emerald-200">
                    Bugun
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-neutral-500 mt-1 flex items-center gap-1.5">
                <Calendar size={13} className="text-neutral-400" />
                <span>{dayInfo.weekDay}</span>
                <span className="text-neutral-300">•</span>
                <span className="text-emerald-700 font-bold">{stats.paidCount} ta to'langan</span>
              </p>
            </div>
          </div>

          <span className="text-xs font-black bg-neutral-100 text-neutral-900 px-3 py-1.5 rounded-xl border border-neutral-200 shrink-0">
            {stats.count} ta ariza
          </span>
        </div>

        {/* Spacious Financial Blocks */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-neutral-50 border border-neutral-200/80 group-hover:border-amber-200/80 transition-colors my-2">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
              Jami Kirim
            </span>
            <span className="text-sm font-black text-blue-950 block">
              {formatUzbekCurrency(stats.totalKirim)}
            </span>
          </div>

          <div className="space-y-1 border-l border-neutral-200/80 pl-2.5">
            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
              Davlat boji
            </span>
            <span className="text-sm font-bold text-rose-950 block">
              {formatUzbekCurrency(stats.totalChiqim)}
            </span>
          </div>

          <div className="space-y-1 border-t sm:border-t-0 sm:border-l border-neutral-200/80 pt-2 sm:pt-0 sm:pl-2.5">
            <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
              {isSuperAdminOrAdmin ? "Sof Foyda" : "Sizning Foydangiz"}
            </span>
            <span className="text-sm font-black text-emerald-700 block">
              +{formatUzbekCurrency(isSuperAdminOrAdmin ? stats.totalProfit : stats.myProfit)}
            </span>
          </div>

          <div className="space-y-1 border-t sm:border-t-0 sm:border-l border-neutral-200/80 pt-2 sm:pt-0 sm:pl-2.5">
            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
              {isSuperAdminOrAdmin ? "Ulush (40%)" : "Ulushingiz (40%)"}
            </span>
            <span className="text-sm font-black text-emerald-800 block">
              +{formatUzbekCurrency(isSuperAdminOrAdmin ? Math.round(Math.max(0, stats.totalProfit) * 0.40) : stats.myCommission)}
            </span>
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div className="pt-3.5 border-t border-neutral-100 flex items-center justify-between text-xs mt-3">
        <div className="flex items-center gap-1.5 text-neutral-500">
          <CheckCircle2 size={14} className="text-emerald-600" />
          <span>Barcha arizalar arxivlangan</span>
        </div>

        <div className="flex items-center gap-1.5 font-bold text-amber-700 group-hover:text-amber-900 group-hover:translate-x-1 transition-all">
          <span>Ochish & Ko'rish</span>
          <ArrowRight size={15} />
        </div>
      </div>
    </div>
  )
}
