import React from 'react'
import {
  Folder, Calendar, ArrowRight, CheckCircle2, Clock,
  ArrowUpRight, ArrowDownRight, TrendingUp, Download, Eye
} from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import { getDayTitleUz } from './ArchiveDayCard'
import type { Client } from '../../types'
import { useAuth } from '../../contexts/AuthContext'
import clsx from 'clsx'

interface ArchiveDayRowProps {
  dayKey: string
  clients: Client[]
  onOpen: (dayKey: string) => void
}

export default function ArchiveDayRow({
  dayKey,
  clients,
  onOpen,
}: ArchiveDayRowProps) {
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
      className="group bg-white hover:bg-amber-50/30 rounded-2xl border border-neutral-200/90 hover:border-amber-400 p-4 sm:p-5 transition-all duration-200 shadow-2xs hover:shadow-sm cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4"
    >
      {/* Left info: Icon, Date, Status */}
      <div className="flex items-center gap-3.5 min-w-[240px]">
        <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-200/80 flex items-center justify-center group-hover:bg-amber-500 group-hover:text-white transition-colors shrink-0 shadow-2xs">
          <Folder size={22} className="transition-transform group-hover:scale-105" />
        </div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-black text-neutral-900 tracking-tight group-hover:text-amber-950">
              {dayInfo.formatted}
            </h3>
            {dayInfo.isYesterdayDate && (
              <span className="text-[10px] font-extrabold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-md border border-blue-200">
                Kecha
              </span>
            )}
            {dayInfo.isTodayDate && (
              <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md border border-emerald-200">
                Bugun
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 mt-1">
            <span className="flex items-center gap-1">
              <Calendar size={12} className="text-neutral-400" />
              {dayInfo.weekDay}
            </span>
            <span className="text-neutral-300">•</span>
            <span className="text-neutral-700 font-bold bg-neutral-100 px-2 py-0.5 rounded-md">
              {stats.count} ta ariza
            </span>
          </div>
        </div>
      </div>

      {/* Center financial metrics: Spacious with clear columns */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 bg-neutral-50/80 group-hover:bg-white rounded-xl p-3 sm:px-5 sm:py-2.5 border border-neutral-100 group-hover:border-amber-200 transition-colors flex-1 max-w-2xl">
        {/* Kirim */}
        <div>
          <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
            Jami Kirim
          </span>
          <span className="text-sm sm:text-base font-black text-blue-950 block mt-0.5">
            {formatUzbekCurrency(stats.totalKirim)}
          </span>
        </div>

        {/* Davlat boji / Chiqim */}
        <div>
          <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
            Boj / Chiqim
          </span>
          <span className="text-sm sm:text-base font-bold text-rose-950 block mt-0.5">
            {formatUzbekCurrency(stats.totalChiqim)}
          </span>
        </div>

        {/* Sof Foyda */}
        <div>
          <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
            {isSuperAdminOrAdmin ? "Sof Foyda" : "Sizning Foydangiz"}
          </span>
          <span className="text-sm sm:text-base font-black text-emerald-700 block mt-0.5">
            +{formatUzbekCurrency(isSuperAdminOrAdmin ? stats.totalProfit : stats.myProfit)}
          </span>
        </div>

        {/* Menejer Ulushi 40% */}
        <div>
          <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
            {isSuperAdminOrAdmin ? "Ulush (40%)" : "Ulushingiz (40%)"}
          </span>
          <span className="text-sm sm:text-base font-black text-emerald-800 block mt-0.5">
            +{formatUzbekCurrency(isSuperAdminOrAdmin ? Math.round(Math.max(0, stats.totalProfit) * 0.40) : stats.myCommission)}
          </span>
        </div>
      </div>

      {/* Right action button */}
      <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-neutral-100">
        <div className="flex items-center gap-1.5 text-xs text-neutral-500 font-medium md:hidden">
          <CheckCircle2 size={13} className="text-emerald-600" />
          <span>To'langan: {stats.paidCount} ta</span>
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation()
            onOpen(dayKey)
          }}
          className="px-4 py-2 rounded-xl bg-amber-50 group-hover:bg-amber-500 text-amber-900 group-hover:text-white border border-amber-200 group-hover:border-amber-500 flex items-center gap-1.5 text-xs font-bold transition-all shadow-2xs"
        >
          <Eye size={14} />
          <span>Arizalarni ochish</span>
          <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </div>
  )
}
