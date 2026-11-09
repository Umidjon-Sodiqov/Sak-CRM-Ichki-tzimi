import React, { useState, useMemo } from 'react'
import {
  ArrowLeft, Search, Download, Printer, Eye, CheckCircle2,
  Clock, DollarSign, TrendingUp, ArrowDownRight, ArrowUpRight,
  Plane, Smartphone, FileText, User, Phone, RotateCcw,
  Calendar, Layers, Filter, CheckSquare, Sparkles
} from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import { getDayTitleUz } from './ArchiveDayCard'
import { formatFullUzDateTime } from './ArchiveClientModal'
import { parseISO, format } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Client, Profile } from '../../types'
import { useAuth } from '../../contexts/AuthContext'
import { canUserManageClient, isSuperAdminOrAdmin as checkIsSuperAdminOrAdmin } from '../../lib/authAccessControl'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'

interface ArchiveDayDetailProps {
  dayKey: string // "YYYY-MM-DD"
  clients: Client[]
  profiles: Profile[]
  dynamicServices: any[]
  onBack: () => void
  onSelectClient: (client: Client) => void
  onRestoreClient: (client: Client) => void
}

export default function ArchiveDayDetail({
  dayKey,
  clients,
  profiles,
  dynamicServices,
  onBack,
  onSelectClient,
  onRestoreClient,
}: ArchiveDayDetailProps) {
  const [search, setSearch] = useState('')
  const [serviceFilter, setServiceFilter] = useState('all')
  const [paymentFilter, setPaymentFilter] = useState('all')
  const [managerFilter, setManagerFilter] = useState('all')
  const [activeModalManagerId, setActiveModalManagerId] = useState<string | null>(null)

  const { profile, user } = useAuth()
  const isSuperAdminOrAdmin = checkIsSuperAdminOrAdmin(profile, user?.email)
  const currentUserId = profile?.id || user?.id

  const dayInfo = getDayTitleUz(dayKey)

  // Calculate managers who worked on this day with their 40% commission
  const dayManagers = useMemo(() => {
    const map = new Map<string, { profileId: string; name: string; clientsCount: number; netProfit: number; commission: number }>()

    clients.forEach((c) => {
      const mgrId = c.assigned_to || c.created_by
      if (!mgrId) return
      const matchedProfile = profiles.find((p) => p.id === mgrId)
      const name = matchedProfile?.full_name || c.manager_name || c.creator_name || 'Menejer'
      const price = Number(c.service_price || c.amount || 0)
      const cost = Number(c.service_cost || 0)
      const net = Math.max(0, price - cost)
      const comm = Math.round(net * 0.40)

      const existing = map.get(mgrId) || {
        profileId: mgrId,
        name,
        clientsCount: 0,
        netProfit: 0,
        commission: 0,
      }
      existing.clientsCount += 1
      existing.netProfit += net
      existing.commission += comm
      map.set(mgrId, existing)
    })

    return Array.from(map.values())
  }, [clients, profiles])

  // Manager name resolver
  const getManagerName = (c: Client) => {
    const matched = profiles.find((p) => p.id === c.assigned_to || p.id === c.created_by)
    return (
      c.manager_name ||
      c.creator_name ||
      c.creator_profile?.full_name ||
      c.assigned_profile?.full_name ||
      matched?.full_name ||
      'Menejer'
    )
  }

  // Filter clients within this day
  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      // Search
      if (search.trim()) {
        const s = search.toLowerCase()
        const fullName = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase()
        const phone = (c.phone || '').toLowerCase()
        const service = (c.service_type || '').toLowerCase()
        const pnr = (c.flight_details?.pnr || '').toLowerCase()
        const sim = (c.sim_details?.phone_number || '').toLowerCase()
        const matches =
          fullName.includes(s) ||
          phone.includes(s) ||
          service.includes(s) ||
          pnr.includes(s) ||
          sim.includes(s)
        if (!matches) return false
      }

      // Service filter
      if (serviceFilter !== 'all') {
        if (c.service_type !== serviceFilter) return false
      }

      // Payment filter
      if (paymentFilter !== 'all') {
        const isPaid = c.payment_status === 'paid' || c.status === 'completed'
        if (paymentFilter === 'paid' && !isPaid) return false
        if (paymentFilter === 'pending' && isPaid) return false
      }

      // Manager filter
      if (managerFilter !== 'all') {
        if (c.assigned_to !== managerFilter && c.created_by !== managerFilter) return false
      }

      return true
    })
  }, [clients, search, serviceFilter, paymentFilter, managerFilter])

  // Financial calculations for this day
  const stats = useMemo(() => {
    let totalKirim = 0
    let totalChiqim = 0
    let paidCount = 0

    clients.forEach((c) => {
      const price = Number(c.service_price || c.amount || 0)
      const cost = Number(c.service_cost || 0)
      totalKirim += price
      totalChiqim += cost
      if (c.payment_status === 'paid' || c.status === 'completed') {
        paidCount++
      }
    })

    const totalProfit = totalKirim - totalChiqim
    return {
      count: clients.length,
      paidCount,
      totalKirim,
      totalChiqim,
      totalProfit,
    }
  }, [clients])

  // Single Day CSV export
  const handleExportDayCSV = () => {
    if (clients.length === 0) {
      toast.error('Eksport qilish uchun arizalar yo\'q')
      return
    }

    const headers = [
      'ID',
      'Qabul qilingan vaqt',
      'Mijoz FISH',
      'Telefon',
      'Xizmat turi',
      'Kirim (so\'m)',
      'Davlat boji / Chiqim (so\'m)',
      'Sof Foyda (so\'m)',
      'To\'lov holati',
      'Menejer',
      'Qo\'shimcha rekvizitlar',
    ]

    const rows = filteredClients.map((c, idx) => {
      const kirim = Number(c.service_price || c.amount || 0)
      const chiqim = Number(c.service_cost || 0)
      const profit = kirim - chiqim
      return [
        idx + 1,
        formatFullUzDateTime(c.created_at),
        `"${c.first_name} ${c.last_name || ''}"`,
        `"${c.phone || '-'}"`,
        `"${c.service_type || '-'}"`,
        kirim,
        chiqim,
        profit,
        c.payment_status === 'paid' ? 'To\'langan' : 'Kutilmoqda',
        `"${getManagerName(c)}"`,
        `"${c.flight_details?.iata_route || c.sim_details?.operator || c.notes || '-'}"`,
      ]
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `Arxiv_${dayKey}_Mijozlar.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success(`${dayInfo.formatted} kunlik hisoboti Excel (CSV) fayliga yuklandi!`)
  }

  // Print view
  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="space-y-5">
      {/* Navigation Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 sm:px-3.5 sm:py-2 rounded-xl bg-white hover:bg-neutral-100 text-neutral-800 border border-neutral-200 flex items-center gap-1.5 transition-all text-xs font-bold shadow-2xs hover:shadow-xs"
          >
            <ArrowLeft size={16} />
            <span className="hidden sm:inline">Barcha arxiv kunlariga qaytish</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-neutral-900 tracking-tight">
                {dayInfo.formatted}
              </h2>
              <span className="text-xs font-extrabold bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full border border-amber-200">
                {dayInfo.weekDay}
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              Ushbu kunda jami {clients.length} ta ariza qabul qilingan va arxivga muhrlangan
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExportDayCSV}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 transition-all shadow-2xs hover:shadow-xs"
          >
            <Download size={14} />
            <span>Kunlik Excel (CSV)</span>
          </button>

          <button
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 flex items-center gap-1.5 transition-all shadow-2xs"
          >
            <Printer size={14} />
            <span>Chop etish</span>
          </button>
        </div>
      </div>

      {/* Day KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-3.5 bg-gradient-to-br from-amber-500/10 to-white border-amber-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-800">Kunlik arizalar</span>
            <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-2xs">
              <Calendar size={14} />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black text-neutral-900">{stats.count}</span>
            <span className="text-xs font-semibold text-neutral-500">ta ariza</span>
          </div>
          <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
            To'langan: <strong className="font-bold">{stats.paidCount} ta</strong>
          </p>
        </div>

        <div className="card p-3.5 bg-gradient-to-br from-blue-500/10 to-white border-blue-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-800">Jami tushum (Kirim)</span>
            <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs">
              <ArrowUpRight size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-lg sm:text-xl font-black text-blue-950">
              {formatUzbekCurrency(stats.totalKirim)}
            </span>
          </div>
          <p className="text-[11px] text-blue-600 mt-0.5 font-medium">Mijozlardan qabul qilingan</p>
        </div>

        <div className="card p-3.5 bg-gradient-to-br from-rose-500/10 to-white border-rose-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-800">Davlat boji / Chiqim</span>
            <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-2xs">
              <ArrowDownRight size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-lg sm:text-xl font-black text-rose-950">
              {formatUzbekCurrency(stats.totalChiqim)}
            </span>
          </div>
          <p className="text-[11px] text-rose-600 mt-0.5 font-medium">Xarajatlar & boj to'lovlari</p>
        </div>

        <div className="card p-3.5 bg-gradient-to-br from-emerald-500/10 to-white border-emerald-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-800">Kunlik sof foyda</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
              <TrendingUp size={14} />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-lg sm:text-xl font-black text-emerald-700">
              +{formatUzbekCurrency(stats.totalProfit)}
            </span>
          </div>
          <p className="text-[11px] text-emerald-600 mt-0.5 font-medium flex items-center justify-between">
            <span>{isSuperAdminOrAdmin ? "Tashkilot daromadi" : "Ofis jami"}</span>
            {isSuperAdminOrAdmin ? (
              <span className="font-bold text-emerald-800">40% ulush: +{formatUzbekCurrency(Math.round(Math.max(0, stats.totalProfit) * 0.40))}</span>
            ) : (
              <span className="font-bold text-emerald-800">
                Sizning ulushingiz: +{formatUzbekCurrency(Math.round(Math.max(0, clients.filter(c => c.assigned_to === currentUserId || c.created_by === currentUserId).reduce((sum, c) => sum + Math.max(0, (Number(c.service_price || c.amount) || 0) - (Number(c.service_cost) || 0)), 0)) * 0.40))}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Ushbu kundagi menejerlar ulushi hisob-kitob bloki */}
      {dayManagers.length > 0 && (
        <div className="card p-3.5 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-white border border-amber-200/90 shadow-2xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div className="flex items-center gap-2">
              <Sparkles size={14} className="text-amber-600 shrink-0" />
              <h4 className="text-xs font-black text-amber-950 uppercase tracking-wider">
                Ushbu kundagi menejerlar ulushi ({dayManagers.length} nafar mas'ul)
              </h4>
            </div>
            <span className="text-[11px] text-amber-800 font-medium">
              Kunlik va oylik to'liq hisob-kitobni ko'rish uchun menejer ustiga bosing ↗
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {dayManagers.map((m) => (
              <button
                key={m.profileId}
                type="button"
                onClick={() => setActiveModalManagerId(m.profileId)}
                className="p-2 px-3 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-200 text-left transition-all shadow-2xs hover:shadow-xs group shrink-0 flex items-center gap-2.5 cursor-pointer"
                title={`${m.name}ning kunlik va oylik ulush hisobini ko'rish`}
              >
                <div className="w-8 h-8 rounded-lg bg-amber-500 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-2xs">
                  {m.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-bold text-neutral-900 group-hover:text-amber-950 flex items-center gap-1.5">
                    <span>{m.name}</span>
                    <span className="text-[10px] text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded font-mono font-bold">
                      {m.clientsCount} ta
                    </span>
                  </div>
                  <div className="text-[11px] font-black text-emerald-700">
                    +{formatUzbekCurrency(m.commission)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter and Search Bar within the Day */}
      <div className="card p-3.5 bg-white shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5 relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder="Mijoz FISH, telefon, xizmat turi yoki PNR..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-9 text-xs bg-neutral-50 focus:bg-white"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="input text-xs bg-neutral-50 focus:bg-white"
            >
              <option value="all">Barcha xizmat turlari</option>
              {dynamicServices.map((s: any) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="input text-xs bg-neutral-50 focus:bg-white"
            >
              <option value="all">Barcha to'lovlar</option>
              <option value="paid">To'langan</option>
              <option value="pending">Kutilmoqda</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <select
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
              className="input text-xs bg-neutral-50 focus:bg-white"
            >
              <option value="all">Barcha xodimlar</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name || p.email}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Table of Clients for this Day */}
      <div className="card overflow-hidden bg-white border border-neutral-200/90 shadow-2xs">
        {filteredClients.length === 0 ? (
          <div className="p-10 text-center text-neutral-500 text-xs">
            Qidiruv sharti bo'yicha hech qanday mijoz topilmadi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50/90 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3 px-3.5">Vaqt</th>
                  <th className="py-3 px-3.5">Mijoz FISH & Telefon</th>
                  <th className="py-3 px-3.5">Xizmat turi</th>
                  <th className="py-3 px-3.5">Kirim / Davlat boji / Foyda</th>
                  <th className="py-3 px-3.5">To'lov</th>
                  <th className="py-3 px-3.5">Mas'ul xodim</th>
                  <th className="py-3 px-3.5 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs font-medium">
                {filteredClients.map((client) => {
                  const kirim = Number(client.service_price || client.amount || 0)
                  const chiqim = Number(client.service_cost || 0)
                  const profit = kirim - chiqim
                  const isFlight =
                    client.service_type?.toLowerCase().includes('avia') ||
                    !!client.flight_details?.iata_route
                  const isSim =
                    client.service_type?.toLowerCase().includes('sim') ||
                    !!client.sim_details?.operator

                  // Exact hour and minute from created_at
                  const timeFormatted = client.created_at
                    ? format(parseISO(client.created_at), 'HH:mm')
                    : '-'

                  return (
                    <tr
                      key={client.id}
                      className="hover:bg-amber-50/40 transition-colors group cursor-pointer"
                      onClick={() => onSelectClient(client)}
                    >
                      {/* Qabul qilingan soat va daqiqa */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-neutral-900">
                          <Clock size={13} className="text-amber-500 shrink-0" />
                          <span>{timeFormatted}</span>
                        </div>
                      </td>

                      {/* Mijoz FISH & Telefon */}
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-neutral-900">
                          {client.first_name} {client.last_name || ''}
                        </div>
                        <div className="text-[11px] text-neutral-500 font-mono flex items-center gap-1 mt-0.5">
                          <Phone size={11} className="text-neutral-400" />
                          <span>{client.phone || '-'}</span>
                        </div>
                      </td>

                      {/* Xizmat turi va tafsilotlar */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-1.5">
                          {isFlight && <Plane size={14} className="text-sky-600 shrink-0" />}
                          {isSim && <Smartphone size={14} className="text-purple-600 shrink-0" />}
                          {!isFlight && !isSim && (
                            <FileText size={14} className="text-emerald-600 shrink-0" />
                          )}
                          <span className="font-semibold text-neutral-800 truncate max-w-[220px]">
                            {client.service_type || 'Xizmat'}
                          </span>
                        </div>

                        {isFlight && client.flight_details?.iata_route && (
                          <span className="text-[10px] font-mono text-sky-700 bg-sky-50 px-1.5 py-0.2 rounded mt-0.5 inline-block font-bold">
                            ✈️ {client.flight_details.iata_route}
                          </span>
                        )}
                        {isSim && client.sim_details?.operator && (
                          <span className="text-[10px] text-purple-700 bg-purple-50 px-1.5 py-0.2 rounded mt-0.5 inline-block font-bold">
                            📱 {client.sim_details.operator}
                          </span>
                        )}
                      </td>

                      {/* Moliyaviy hisob */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-bold text-neutral-900">
                          {formatUzbekCurrency(kirim)}
                        </div>
                        <div className="text-[10px] text-neutral-500 flex items-center gap-1.5 mt-0.5">
                          <span>Boj: {formatUzbekCurrency(chiqim)}</span>
                          <span>•</span>
                          <span className="text-emerald-700 font-bold">
                            Foyda: {isSuperAdminOrAdmin || client.assigned_to === currentUserId || client.created_by === currentUserId
                              ? `+${formatUzbekCurrency(profit)}`
                              : '—'}
                          </span>
                        </div>
                        {(isSuperAdminOrAdmin || client.assigned_to === currentUserId || client.created_by === currentUserId) ? (
                          <div className="text-[10px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded w-fit mt-1">
                            Ulush (40%): +{formatUzbekCurrency(Math.round(Math.max(0, profit) * 0.40))}
                          </div>
                        ) : (
                          <div className="text-[10px] text-neutral-400 font-medium mt-1 select-none">
                            Ulush: Maxfiy
                          </div>
                        )}
                      </td>

                      {/* To'lov holati */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {client.payment_status === 'paid' || client.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                            <CheckCircle2 size={12} />
                            To'langan
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200">
                            <Clock size={12} />
                            Kutilmoqda
                          </span>
                        )}
                      </td>

                      {/* Mas'ul xodim */}
                      <td
                        className="py-3 px-3.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const mgrId = client.assigned_to || client.created_by
                            if (mgrId) {
                              setActiveModalManagerId(mgrId)
                            } else {
                              const found = profiles.find((p) => p.full_name === getManagerName(client))
                              if (found) setActiveModalManagerId(found.id)
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-amber-100/80 text-neutral-800 hover:text-amber-950 border border-neutral-200 hover:border-amber-300 transition-all text-xs font-bold shadow-2xs group/btn cursor-pointer"
                          title="Ushbu menejerning kunlik va oylik ulushini ko'rish"
                        >
                          <User size={12} className="text-amber-600 group-hover/btn:scale-110 transition-transform" />
                          <span>{getManagerName(client)}</span>
                          <span className="text-[10px] text-emerald-800 bg-emerald-50 px-1 py-0.2 rounded font-mono font-bold border border-emerald-200">
                            40% ↗
                          </span>
                        </button>
                      </td>

                      {/* Amallar */}
                      <td
                        className="py-3 px-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => onSelectClient(client)}
                            className="p-1.5 rounded-lg bg-neutral-100 hover:bg-amber-100 text-neutral-700 hover:text-amber-900 transition-colors inline-flex items-center gap-1 text-xs font-bold"
                            title="Tafsilotlarni ko'rish"
                          >
                            <Eye size={13} />
                            <span>Ko'rish</span>
                          </button>

                          {canUserManageClient(profile, client) && (
                            <button
                              onClick={() => onRestoreClient(client)}
                              className="p-1.5 rounded-lg bg-neutral-100 hover:bg-blue-100 text-neutral-600 hover:text-blue-700 transition-colors"
                              title="Joriy ro'yxatga qaytarish"
                            >
                              <RotateCcw size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manager Daily & Monthly Commission Calculation Modal */}
      {activeModalManagerId && (
        <ManagerProfileModal
          open={!!activeModalManagerId}
          onClose={() => setActiveModalManagerId(null)}
          managerId={activeModalManagerId}
          highlightDay={dayKey}
        />
      )}
    </div>
  )
}
