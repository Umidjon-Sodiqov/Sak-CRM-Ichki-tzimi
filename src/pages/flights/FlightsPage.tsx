import { useState, useMemo } from 'react'
import {
  Plane, Ticket, Calendar, Clock, Plus, Search, Filter, Users,
  CheckCircle2, AlertCircle, Sparkles, Copy, Check, Eye, Trash2,
  Edit2, ChevronRight, Globe, Compass, ArrowRight, Printer,
  Phone, User, ShieldCheck, Download
} from 'lucide-react'
import {
  useFlightTickets,
  useCreateFlightTicket,
  useUpdateFlightTicket,
  useDeleteFlightTicket
} from '../../hooks/useFlightTickets'
import { useAuth } from '../../contexts/AuthContext'
import { useProfiles } from '../../hooks/useProfiles'
import { formatUzbekCurrency } from '../../lib/services'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import Badge from '../../components/ui/Badge'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/States'
import { format, isToday, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { canUserManageFlightTicket } from '../../lib/authAccessControl'
import type { FlightTicket, Passenger } from '../../types'

// Format Uzbek date with full month name, year, hour and minute
function formatUzFlightDateTime(dateIsoStr?: string | null): string {
  if (!dateIsoStr) return '—'
  try {
    const d = new Date(dateIsoStr)
    if (isNaN(d.getTime())) return dateIsoStr
    const months = [
      'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
      'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'
    ]
    const day = d.getDate()
    const month = months[d.getMonth()]
    const year = d.getFullYear()
    const hours = String(d.getHours()).padStart(2, '0')
    const mins = String(d.getMinutes()).padStart(2, '0')
    return `${day}-${month} ${year}, ${hours}:${mins}`
  } catch {
    return dateIsoStr
  }
}

// Helpers for thousands formatting (e.g. 1,000,000)
function formatNumberWithCommas(value: number | string): string {
  if (value === undefined || value === null || value === '') return ''
  const numStr = String(value).replace(/\D/g, '')
  if (!numStr) return ''
  return Number(numStr).toLocaleString('en-US')
}

function parseCommasToNumber(value: string): number {
  const digits = value.replace(/\D/g, '')
  return digits ? parseInt(digits, 10) : 0
}

export default function FlightsPage() {
  const { profile, user } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { data: tickets = [], isLoading, refetch } = useFlightTickets()
  const createTicket = useCreateFlightTicket()
  const updateTicket = useUpdateFlightTicket()
  const deleteTicket = useDeleteFlightTicket()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'pending' | 'flown' | 'cancelled'>('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [detailTarget, setDetailTarget] = useState<FlightTicket | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FlightTicket | null>(null)
  const [copiedPnr, setCopiedPnr] = useState<string | null>(null)

  // Form State for creating a new flight ticket
  const [passengerCount, setPassengerCount] = useState<number>(1)
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [iataRoute, setIataRoute] = useState('TAS - DXB')
  const [airline, setAirline] = useState('Uzbekistan Airways')
  const [flightNumber, setFlightNumber] = useState('HY-')
  const [flightDate, setFlightDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [flightTime, setFlightTime] = useState('08:30')
  const [tripType, setTripType] = useState<'one_way' | 'round_trip'>('one_way')
  const [returnFlightDate, setReturnFlightDate] = useState('')
  const [returnFlightTime, setReturnFlightTime] = useState('18:00')
  const [pnr, setPnr] = useState('')
  const [ticketNumber, setTicketNumber] = useState('')
  const [priceInput, setPriceInput] = useState('3,500,000')
  const [costInput, setCostInput] = useState('3,000,000')
  const [notes, setNotes] = useState('')
  const [assignedManagerId, setAssignedManagerId] = useState(profile?.id || '')

  // Dynamic passengers list when passengerCount >= 2
  const [passengersList, setPassengersList] = useState<Passenger[]>([
    { name: '', passport: '', phone: '' }
  ])

  // Update passengers list size when passengerCount changes
  const handlePassengerCountChange = (count: number) => {
    const validCount = Math.max(1, count)
    setPassengerCount(validCount)
    setPassengersList((prev) => {
      const copy = [...prev]
      while (copy.length < validCount) {
        copy.push({ name: '', passport: '', phone: '' })
      }
      return copy.slice(0, validCount)
    })
  }

  const handleCopyPnr = (code: string) => {
    navigator.clipboard.writeText(code)
    setCopiedPnr(code)
    toast.success('PNR nusxalandi: ' + code)
    setTimeout(() => setCopiedPnr(null), 2500)
  }

  // Filtered tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (!search.trim()) return true
      const q = search.toLowerCase().trim()
      const matchPassengers = t.passengers?.some(p => p.name.toLowerCase().includes(q) || p.passport?.toLowerCase().includes(q))
      return (
        t.client_name?.toLowerCase().includes(q) ||
        t.iata_route?.toLowerCase().includes(q) ||
        t.airline?.toLowerCase().includes(q) ||
        t.pnr?.toLowerCase().includes(q) ||
        t.flight_number?.toLowerCase().includes(q) ||
        t.ticket_number?.toLowerCase().includes(q) ||
        t.manager_name?.toLowerCase().includes(q) ||
        matchPassengers
      )
    })
  }, [tickets, search, statusFilter])

  // Grand stats
  const stats = useMemo(() => {
    const total = tickets.length
    const todayFlights = tickets.filter(t => t.flight_date === format(new Date(), 'yyyy-MM-dd')).length
    const totalPassengers = tickets.reduce((s, t) => s + (t.passenger_count || 1), 0)
    const totalRevenue = tickets.reduce((s, t) => s + (t.price || 0), 0)
    const totalProfit = tickets.reduce((s, t) => s + (t.net_profit || 0), 0)
    return { total, todayFlights, totalPassengers, totalRevenue, totalProfit }
  }, [tickets])

  const openAddModal = () => {
    setClientName('')
    setClientPhone('')
    setIataRoute('TAS - DXB')
    setAirline('Uzbekistan Airways')
    setFlightNumber('HY-')
    setFlightDate(format(new Date(), 'yyyy-MM-dd'))
    setFlightTime('08:30')
    setTripType('one_way')
    setReturnFlightDate('')
    setPnr('')
    setTicketNumber('')
    setPriceInput('3,500,000')
    setCostInput('3,000,000')
    setPassengerCount(1)
    setPassengersList([{ name: '', passport: '', phone: '' }])
    setNotes('')
    setAssignedManagerId(profile?.id || '')
    setModalOpen(true)
  }

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!clientName.trim() || !iataRoute.trim() || !flightDate) {
      toast.error("Iltimos, yo'lovchi ismi, yo'nalish va parvoz sanasini kiriting")
      return
    }

    const price = parseCommasToNumber(priceInput)
    const cost = parseCommasToNumber(costInput)
    const netProfit = Math.max(0, price - cost)

    // Assemble final passenger list
    const finalPassengers: Passenger[] = []
    if (passengerCount === 1) {
      finalPassengers.push({
        name: clientName.trim(),
        phone: clientPhone.trim() || undefined,
      })
    } else {
      for (let i = 0; i < passengerCount; i++) {
        const p = passengersList[i]
        finalPassengers.push({
          name: p?.name?.trim() || (i === 0 ? clientName.trim() : `${clientName.trim()} (Yo'lovchi ${i + 1})`),
          passport: p?.passport?.trim() || undefined,
          phone: p?.phone?.trim() || (i === 0 ? clientPhone.trim() : undefined),
        })
      }
    }

    const selectedManager = profiles.find(p => p.id === assignedManagerId) || profile

    try {
      await createTicket.mutateAsync({
        client_name: clientName.trim(),
        client_phone: clientPhone.trim() || null,
        airline: airline.trim() || 'Aviakompaniya',
        flight_number: flightNumber.trim() || null,
        iata_route: iataRoute.trim().toUpperCase(),
        flight_date: flightDate,
        flight_time: flightTime || '00:00',
        trip_type: tripType,
        return_flight_date: tripType === 'round_trip' ? returnFlightDate : null,
        return_flight_time: tripType === 'round_trip' ? returnFlightTime : null,
        pnr: pnr.trim().toUpperCase() || null,
        ticket_number: ticketNumber.trim() || null,
        passenger_count: passengerCount,
        passengers: finalPassengers,
        price,
        cost,
        net_profit: netProfit,
        manager_id: assignedManagerId || null,
        manager_name: selectedManager?.full_name || 'Menejer',
        status: 'confirmed',
        notes: notes.trim() || null,
      })

      toast.success("Aviabilet muvaffaqiyatli saqlandi! Sana, soat va barcha yo'lovchilar ro'yxatga olindi.", {
        icon: '✈️',
        duration: 4500,
      })
      setModalOpen(false)
    } catch (err: any) {
      toast.error(err.message || 'Aviabiletni saqlashda xatolik yuz berdi')
    }
  }

  const handleDeleteTicket = async () => {
    if (!deleteTarget) return
    if (!canUserManageFlightTicket(profile, deleteTarget)) {
      toast.error("Siz faqat o'zingiz rasmiylashtirgan aviabiletni o'chira olasiz!")
      setDeleteTarget(null)
      return
    }
    try {
      await deleteTicket.mutateAsync(deleteTarget.id)
      toast.success("Aviabilet tizimdan o'chirildi")
      setDeleteTarget(null)
    } catch (err: any) {
      toast.error(err.message || "O'chirishda xatolik yuz berdi")
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-neutral-900 tracking-tight flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-sky-500 to-blue-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
                <Plane size={22} />
              </span>
              <span>Aviabiletlar & Parvozlar Jurnali</span>
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-sky-100 text-sky-800 border border-sky-300">
              Alohida Bo'lim
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-1">
            Barcha sotilgan aviachiptalar, yo'lovchilar soni, parvoz sanasi, soati va bron kodlari (PNR) to'liq saqlanadi.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="btn-primary flex items-center gap-2 shadow-sm shadow-primary-500/20 px-4 py-2.5"
        >
          <Plus size={16} />
          <span>Yangi Aviabilet qo'shish</span>
        </button>
      </div>

      {/* Grand Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Tickets */}
        <div className="card p-4 border border-sky-100 bg-gradient-to-br from-white via-sky-50/20 to-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Jami Chiptalar</span>
            <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
              <Ticket size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-neutral-900 mt-2">{stats.total} ta</p>
          <p className="text-[11px] text-neutral-400 mt-1">Rasmiylashtirilgan biletlar</p>
        </div>

        {/* Today Flights */}
        <div className="card p-4 border border-emerald-100 bg-gradient-to-br from-white via-emerald-50/20 to-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Parvozlar</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Calendar size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-700 mt-2">{stats.todayFlights} ta</p>
          <p className="text-[11px] text-emerald-600 mt-1 font-semibold">Bugun parvoz qiluvchilar</p>
        </div>

        {/* Total Passengers */}
        <div className="card p-4 border border-indigo-100 bg-gradient-to-br from-white via-indigo-50/20 to-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Jami Yo'lovchilar</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Users size={16} />
            </div>
          </div>
          <p className="text-2xl font-black text-indigo-700 mt-2">{stats.totalPassengers} kishi</p>
          <p className="text-[11px] text-neutral-400 mt-1">Guruh & individual yo'lovchilar</p>
        </div>

        {/* Total Ticket Revenue */}
        <div className="card p-4 border border-neutral-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Biletlar Aylanmasi</span>
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
              <Sparkles size={16} />
            </div>
          </div>
          <p className="text-xl font-black text-neutral-900 mt-2">{formatUzbekCurrency(stats.totalRevenue)}</p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Sof foyda: <strong className="text-emerald-700">+{formatUzbekCurrency(stats.totalProfit)}</strong>
          </p>
        </div>
      </div>

      {/* Search and Status Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(['all', 'confirmed', 'pending', 'flown', 'cancelled'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={clsx(
                'px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap',
                statusFilter === tab
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
              )}
            >
              {tab === 'all' ? 'Barcha biletlar' :
               tab === 'confirmed' ? 'Tasdiqlangan' :
               tab === 'pending' ? 'Kutilmoqda' :
               tab === 'flown' ? 'Uchib ketgan' : 'Bekor qilingan'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            className="input text-xs pl-8 py-2 w-full bg-white"
            placeholder="Yo'nalish, PNR, Yo'lovchi, Reys..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Flight Tickets Table */}
      <div className="card overflow-hidden border border-neutral-200 shadow-sm">
        {isLoading ? (
          <TableSkeleton rows={5} cols={7} />
        ) : filteredTickets.length === 0 ? (
          <EmptyState
            icon={<Plane size={28} className="text-sky-500" />}
            title="Aviabiletlar topilmadi"
            description="Ushbu mezon bo'yicha hech qanday aviabilet ro'yxatga olinmagan"
            action={
              <button onClick={openAddModal} className="btn-primary btn-sm flex items-center gap-1.5 mt-2">
                <Plus size={14} />
                <span>Birinchi chiptani qo'shish</span>
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50/80 text-[11px] text-neutral-600 font-bold uppercase tracking-wider">
                  <th className="py-3 px-4 text-left">Yo'lovchi (F.I.O)</th>
                  <th className="py-3 px-3 text-center">Yo'lovchilar</th>
                  <th className="py-3 px-4 text-left">Yo'nalish (IATA)</th>
                  <th className="py-3 px-4 text-left">Parvoz Sanasi & Soati</th>
                  <th className="py-3 px-4 text-left">Aviakompaniya / Reys</th>
                  <th className="py-3 px-3 text-left">PNR (Bron)</th>
                  <th className="py-3 px-4 text-right">Narxi & Foyda</th>
                  <th className="py-3 px-4 text-left">Saqlangan Vaqti</th>
                  <th className="py-3 px-3 text-center">Holat</th>
                  <th className="py-3 px-3 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {filteredTickets.map((ticket) => {
                  const passCount = ticket.passenger_count || 1
                  const isMultiplePassengers = passCount >= 2

                  return (
                    <tr
                      key={ticket.id}
                      onClick={() => setDetailTarget(ticket)}
                      className="hover:bg-sky-50/40 transition-colors cursor-pointer group"
                    >
                      {/* Passenger Name & Phone */}
                      <td className="py-3.5 px-4">
                        <div>
                          <p className="font-bold text-neutral-900 group-hover:text-sky-700 transition-colors">
                            {ticket.client_name}
                          </p>
                          {ticket.client_phone && (
                            <p className="text-[11px] text-neutral-400 font-mono mt-0.5 flex items-center gap-1">
                              <Phone size={10} />
                              {ticket.client_phone}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Passenger Count Badge */}
                      <td className="py-3.5 px-3 text-center">
                        {isMultiplePassengers ? (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-100 text-indigo-800 border border-indigo-200"
                            title={`${passCount} nafar yo'lovchi ro'yxatga olingan`}
                          >
                            <Users size={12} className="text-indigo-600" />
                            <span>{passCount} kishi</span>
                          </span>
                        ) : (
                          <span className="text-neutral-500 font-semibold text-xs">
                            1 kishi
                          </span>
                        )}
                      </td>

                      {/* Route */}
                      <td className="py-3.5 px-4 font-mono font-bold text-sky-900">
                        <div className="flex items-center gap-1.5">
                          <Compass size={13} className="text-sky-600 shrink-0" />
                          <span className="px-2 py-0.5 bg-sky-50 text-sky-800 rounded-md border border-sky-200 text-xs">
                            {ticket.iata_route || 'TAS - DXB'}
                          </span>
                        </div>
                      </td>

                      {/* Flight Date & Exact Time */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-bold text-neutral-800">
                          <Calendar size={13} className="text-amber-500 shrink-0" />
                          <span>{ticket.flight_date}</span>
                        </div>
                        {ticket.flight_time && (
                          <div className="flex items-center gap-1 text-[11px] text-neutral-500 font-mono mt-0.5 pl-4">
                            <Clock size={11} className="text-neutral-400" />
                            <span>Soat: {ticket.flight_time}</span>
                          </div>
                        )}
                      </td>

                      {/* Airline / Flight Number */}
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-neutral-800">{ticket.airline || 'Aviakompaniya'}</p>
                        {ticket.flight_number && (
                          <span className="text-[10px] font-mono font-bold bg-neutral-100 text-neutral-600 px-1.5 py-0.2 rounded">
                            {ticket.flight_number}
                          </span>
                        )}
                      </td>

                      {/* PNR / Booking Code */}
                      <td className="py-3.5 px-3" onClick={(e) => e.stopPropagation()}>
                        {ticket.pnr ? (
                          <button
                            type="button"
                            onClick={() => handleCopyPnr(ticket.pnr!)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-mono font-bold text-xs bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 transition-colors"
                            title="Nusxa olish uchun bosing"
                          >
                            <span>{ticket.pnr}</span>
                            {copiedPnr === ticket.pnr ? (
                              <Check size={12} className="text-emerald-600" />
                            ) : (
                              <Copy size={11} className="text-amber-600" />
                            )}
                          </button>
                        ) : (
                          <span className="text-neutral-400 text-xs">—</span>
                        )}
                      </td>

                      {/* Price & Net Profit */}
                      <td className="py-3.5 px-4 text-right">
                        <p className="font-black text-neutral-900 text-xs">
                          {formatUzbekCurrency(ticket.price)}
                        </p>
                        <p className="text-[11px] text-emerald-600 font-bold mt-0.5">
                          Foyda: +{formatUzbekCurrency(ticket.net_profit)}
                        </p>
                      </td>

                      {/* Saved Timestamp (Sana, oy, yil, soat va daqiqa) */}
                      <td className="py-3.5 px-4 text-neutral-600 text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Clock size={12} className="text-sky-500 shrink-0" />
                          <span>{formatUzFlightDateTime(ticket.created_at)}</span>
                        </div>
                        {ticket.manager_name && (
                          <p className="text-[11px] text-neutral-400 mt-0.5 truncate max-w-[140px]">
                            {ticket.manager_name}
                          </p>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 text-center">
                        <span className={clsx(
                          'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold',
                          ticket.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                          ticket.status === 'flown' ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' :
                          ticket.status === 'cancelled' ? 'bg-rose-100 text-rose-800 border border-rose-300' :
                          'bg-amber-100 text-amber-800 border border-amber-300'
                        )}>
                          {ticket.status === 'confirmed' ? 'Tasdiqlangan' :
                           ticket.status === 'flown' ? 'Uchib ketgan' :
                           ticket.status === 'cancelled' ? 'Bekor qilingan' : 'Kutilmoqda'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(ticket)}
                            className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-sky-600 transition-colors"
                            title="Batafsil ko'rish"
                          >
                            <Eye size={15} />
                          </button>
                          {canUserManageFlightTicket(profile, ticket) && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(ticket)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-neutral-400 hover:text-rose-600 transition-colors"
                              title="O'chirish"
                            >
                              <Trash2 size={15} />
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

      {/* CREATE AVIABILET MODAL */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Yangi Aviabilet Rasmiylashtirish"
        size="2xl"
      >
        <form onSubmit={handleSaveTicket} className="space-y-4">
          {/* Main Flight Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label font-bold text-neutral-800">
                Asosiy buyurtmachi (F.I.O) *
              </label>
              <input
                type="text"
                className="input font-semibold"
                placeholder="Masalan: Alisher Vohidov"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="label font-bold text-neutral-800">
                Telefon raqami
              </label>
              <input
                type="tel"
                className="input font-mono"
                placeholder="+998 90 123 45 67"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
              />
            </div>
          </div>

          {/* Route, Airline, PNR */}
          <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-1.5">
                <Plane size={14} className="text-sky-600" />
                Parvoz & IATA Yo'nalish Ma'lumotlari
              </span>
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTripType('one_way')}
                  className={clsx(
                    'px-2.5 py-1 rounded-lg font-bold text-xs transition-colors',
                    tripType === 'one_way' ? 'bg-sky-600 text-white' : 'bg-white text-neutral-600'
                  )}
                >
                  Bir tomonlama
                </button>
                <button
                  type="button"
                  onClick={() => setTripType('round_trip')}
                  className={clsx(
                    'px-2.5 py-1 rounded-lg font-bold text-xs transition-colors',
                    tripType === 'round_trip' ? 'bg-sky-600 text-white' : 'bg-white text-neutral-600'
                  )}
                >
                  Borish-qaytish
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-sky-900 block mb-1">
                  Yo'nalish (IATA) *
                </label>
                <input
                  type="text"
                  className="input text-xs uppercase font-mono font-bold bg-white"
                  placeholder="TAS - DXB"
                  value={iataRoute}
                  onChange={(e) => setIataRoute(e.target.value.toUpperCase())}
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-sky-900 block mb-1">
                  Aviakompaniya *
                </label>
                <input
                  type="text"
                  className="input text-xs bg-white font-medium"
                  placeholder="Uzbekistan Airways"
                  value={airline}
                  onChange={(e) => setAirline(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-sky-900 block mb-1">
                  Reys № (Flight)
                </label>
                <input
                  type="text"
                  className="input text-xs uppercase font-mono font-bold bg-white"
                  placeholder="HY-101"
                  value={flightNumber}
                  onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
                />
              </div>
            </div>

            {/* Flight Departure Date & Exact Hour/Minute */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-bold text-neutral-800 flex items-center gap-1 mb-1">
                  <Calendar size={13} className="text-sky-600" />
                  Uchish Sanasi *
                </label>
                <input
                  type="date"
                  className="input text-xs font-bold bg-white"
                  value={flightDate}
                  onChange={(e) => setFlightDate(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-800 flex items-center gap-1 mb-1">
                  <Clock size={13} className="text-sky-600" />
                  Uchish Vaqti (Soat va daqiqa) *
                </label>
                <input
                  type="time"
                  className="input text-xs font-mono font-bold bg-white"
                  value={flightTime}
                  onChange={(e) => setFlightTime(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* If Round trip, return date and time */}
            {tripType === 'round_trip' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-sky-200/60">
                <div>
                  <label className="text-xs font-bold text-indigo-900 flex items-center gap-1 mb-1">
                    <Calendar size={13} className="text-indigo-600" />
                    Qaytish Sanasi
                  </label>
                  <input
                    type="date"
                    className="input text-xs font-bold bg-white"
                    value={returnFlightDate}
                    onChange={(e) => setReturnFlightDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-indigo-900 flex items-center gap-1 mb-1">
                    <Clock size={13} className="text-indigo-600" />
                    Qaytish Soati (Vaqti)
                  </label>
                  <input
                    type="time"
                    className="input text-xs font-mono font-bold bg-white"
                    value={returnFlightTime}
                    onChange={(e) => setReturnFlightTime(e.target.value)}
                  />
                </div>
              </div>
            )}

            {/* PNR and Ticket number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-bold text-neutral-800 flex items-center gap-1 mb-1">
                  <Ticket size={13} className="text-amber-600" />
                  PNR / Bron kodi
                </label>
                <input
                  type="text"
                  className="input text-xs uppercase font-mono font-bold bg-white"
                  placeholder="Masalan: 6X7Y8Z"
                  value={pnr}
                  onChange={(e) => setPnr(e.target.value.toUpperCase())}
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-800 flex items-center gap-1 mb-1">
                  <ShieldCheck size={13} className="text-neutral-500" />
                  Elektron Chipta Raqami
                </label>
                <input
                  type="text"
                  className="input text-xs font-mono bg-white"
                  placeholder="250-1234567890"
                  value={ticketNumber}
                  onChange={(e) => setTicketNumber(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* PASSENGERS COUNT & DYNAMIC PASSENGERS LIST */}
          <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-black text-indigo-950 uppercase tracking-wider flex items-center gap-1.5">
                  <Users size={14} className="text-indigo-600" />
                  Yo'lovchilar Soni & Ma'lumotlari
                </span>
                <p className="text-[11px] text-indigo-700 mt-0.5">
                  Agar yo'lovchilar 2 ta yoki undan ko'proq bo'lsa, har birining ma'lumotlari kiritiladi.
                </p>
              </div>

              {/* Stepper for passenger count */}
              <div className="flex items-center gap-2 bg-white px-2 py-1 rounded-xl border border-indigo-200 shadow-2xs">
                <button
                  type="button"
                  onClick={() => handlePassengerCountChange(passengerCount - 1)}
                  disabled={passengerCount <= 1}
                  className="w-6 h-6 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-black text-sm flex items-center justify-center disabled:opacity-30"
                >
                  -
                </button>
                <span className="text-xs font-black text-indigo-900 min-w-[20px] text-center">
                  {passengerCount}
                </span>
                <button
                  type="button"
                  onClick={() => handlePassengerCountChange(passengerCount + 1)}
                  className="w-6 h-6 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm flex items-center justify-center"
                >
                  +
                </button>
              </div>
            </div>

            {/* If 2 or more passengers, show individual passenger cards */}
            {passengerCount >= 2 && (
              <div className="space-y-2.5 pt-1">
                {Array.from({ length: passengerCount }).map((_, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-white rounded-xl border border-indigo-100 shadow-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-950 flex items-center gap-1">
                        <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-black">
                          {idx + 1}
                        </span>
                        {idx === 0 ? "1-Yo'lovchi (Asosiy)" : `${idx + 1}-Yo'lovchi`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <input
                          type="text"
                          className="input text-xs"
                          placeholder={idx === 0 ? (clientName || "Ism-familiya") : `Yo'lovchi ${idx + 1} F.I.O`}
                          value={passengersList[idx]?.name || (idx === 0 ? clientName : '')}
                          onChange={(e) => {
                            const val = e.target.value
                            setPassengersList((prev) => {
                              const copy = [...prev]
                              if (!copy[idx]) copy[idx] = { name: '' }
                              copy[idx].name = val
                              return copy
                            })
                            if (idx === 0 && !clientName) setClientName(val)
                          }}
                        />
                      </div>

                      <div>
                        <input
                          type="text"
                          className="input text-xs uppercase font-mono"
                          placeholder="Pasport № (AA1234567)"
                          value={passengersList[idx]?.passport || ''}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase()
                            setPassengersList((prev) => {
                              const copy = [...prev]
                              if (!copy[idx]) copy[idx] = { name: '' }
                              copy[idx].passport = val
                              return copy
                            })
                          }}
                        />
                      </div>

                      <div>
                        <input
                          type="tel"
                          className="input text-xs font-mono"
                          placeholder="Telefon raqami"
                          value={passengersList[idx]?.phone || (idx === 0 ? clientPhone : '')}
                          onChange={(e) => {
                            const val = e.target.value
                            setPassengersList((prev) => {
                              const copy = [...prev]
                              if (!copy[idx]) copy[idx] = { name: '' }
                              copy[idx].phone = val
                              return copy
                            })
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* FINANCIALS WITH AUTOMATIC COMMA SEPARATION */}
          <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3">
            <span className="text-xs font-black text-emerald-950 uppercase tracking-wider block">
              Narxlar & Hisob-Kitob
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-emerald-900 block mb-1">
                  Mijoz to'lovi (Kirim narxi) *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="input font-bold text-emerald-700 bg-white pr-14"
                    placeholder="1,000,000"
                    value={priceInput}
                    onChange={(e) => setPriceInput(formatNumberWithCommas(e.target.value))}
                    required
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-bold">
                    so'm
                  </span>
                </div>
                <p className="text-[10px] text-emerald-800 mt-1">Avtomatik vergullar bilan ajratiladi</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-neutral-800">
                    Tannarx (Chiqim xarajati)
                  </label>
                  {parseCommasToNumber(costInput) > 0 && (
                    <button
                      type="button"
                      onClick={() => setCostInput('0')}
                      className="text-[10px] text-emerald-600 hover:underline font-bold"
                    >
                      Chiqimsiz qilish (0)
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    className="input font-semibold text-neutral-700 bg-white pr-14"
                    placeholder="0"
                    value={costInput}
                    onChange={(e) => setCostInput(formatNumberWithCommas(e.target.value))}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 font-bold">
                    so'm
                  </span>
                </div>
                <p className="text-[10px] text-neutral-500 mt-1">Aviakompaniya yoki bronlash tizimi tannarxi</p>
              </div>
            </div>

            {/* Live Profit */}
            <div className="pt-2 border-t border-emerald-200 flex items-center justify-between bg-emerald-100/60 p-3 rounded-xl">
              <div>
                <span className="text-xs font-bold text-emerald-950 block">Sof Foyda:</span>
                <span className="text-[11px] text-emerald-700">
                  Menejerga 40% ulush ({formatUzbekCurrency(Math.round(Math.max(0, parseCommasToNumber(priceInput) - parseCommasToNumber(costInput)) * 0.40))})
                </span>
              </div>
              <span className="text-base font-black text-emerald-800">
                +{formatUzbekCurrency(Math.max(0, parseCommasToNumber(priceInput) - parseCommasToNumber(costInput)))}
              </span>
            </div>
          </div>

          {/* Assigned Manager */}
          <div>
            <label className="label font-bold text-neutral-800">
              Mas'ul Menejer *
            </label>
            <select
              className="input font-semibold"
              value={assignedManagerId}
              onChange={(e) => setAssignedManagerId(e.target.value)}
              required
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({p.role === 'manager' ? 'Menejer' : p.role})
                </option>
              ))}
            </select>
          </div>

          {/* Notes */}
          <div>
            <label className="label font-bold text-neutral-800">
              Qo'shimcha izoh / Eslatma
            </label>
            <textarea
              className="input text-xs"
              rows={2}
              placeholder="Bagaj ma'lumotlari, tranzit yoki alohida istaklar..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="pt-3 border-t border-neutral-100 flex items-center justify-end gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setModalOpen(false)}
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="btn-primary flex items-center gap-1.5"
              disabled={createTicket.isPending}
            >
              <CheckCircle2 size={16} />
              <span>{createTicket.isPending ? 'Saqlanmoqda...' : 'Aviabiletni Saqlash'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* TICKET DETAILS MODAL */}
      <Modal
        open={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        title="Aviabilet & Yo'lovchilar Tafsilotlari"
        size="lg"
      >
        {detailTarget && (
          <div className="space-y-4">
            {/* Header Flight Card */}
            <div className="p-4 rounded-2xl bg-gradient-to-tr from-sky-600 via-sky-700 to-indigo-800 text-white space-y-3 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-100 flex items-center gap-1">
                  <Plane size={14} />
                  {detailTarget.airline || 'Aviakompaniya'}
                </span>
                {detailTarget.pnr && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-white/20 text-white font-mono font-black text-xs">
                    PNR: {detailTarget.pnr}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between py-2 border-y border-white/20">
                <div>
                  <p className="text-xs text-sky-200">Yo'nalish</p>
                  <p className="text-xl font-black tracking-tight">{detailTarget.iata_route}</p>
                </div>
                <ArrowRight size={24} className="text-sky-300" />
                <div className="text-right">
                  <p className="text-xs text-sky-200">Parvoz Sanasi</p>
                  <p className="text-lg font-black">{detailTarget.flight_date}</p>
                  {detailTarget.flight_time && (
                    <p className="text-xs font-mono text-sky-200">Soat: {detailTarget.flight_time}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-sky-100">
                <span>Yo'lovchilar soni: <strong>{detailTarget.passenger_count || 1} kishi</strong></span>
                <span>Mas'ul: <strong>{detailTarget.manager_name || 'Menejer'}</strong></span>
              </div>
            </div>

            {/* Passengers List */}
            <div className="space-y-2">
              <h4 className="text-xs font-black text-neutral-800 uppercase tracking-wider flex items-center gap-1.5">
                <Users size={14} className="text-indigo-600" />
                Ro'yxatga Olingan Yo'lovchilar ({detailTarget.passengers?.length || detailTarget.passenger_count || 1} nafar)
              </h4>

              <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden bg-white">
                {(detailTarget.passengers && detailTarget.passengers.length > 0
                  ? detailTarget.passengers
                  : [{ name: detailTarget.client_name, phone: detailTarget.client_phone || undefined }]
                ).map((p, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-50 text-indigo-700 font-black text-[11px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="font-bold text-neutral-900">{p.name}</p>
                        {p.phone && <p className="text-[11px] text-neutral-400 font-mono">{p.phone}</p>}
                      </div>
                    </div>
                    {p.passport && (
                      <span className="px-2 py-0.5 rounded font-mono font-bold bg-neutral-100 text-neutral-700 text-[11px]">
                        Pasport: {p.passport}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Financial Details */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-neutral-50 rounded-xl text-center">
              <div>
                <p className="text-[10px] text-neutral-400 uppercase font-bold">Kirim Narxi</p>
                <p className="text-sm font-black text-neutral-900 mt-0.5">{formatUzbekCurrency(detailTarget.price)}</p>
              </div>
              <div>
                <p className="text-[10px] text-neutral-400 uppercase font-bold">Tannarx</p>
                <p className="text-sm font-bold text-neutral-600 mt-0.5">{formatUzbekCurrency(detailTarget.cost)}</p>
              </div>
              <div>
                <p className="text-[10px] text-emerald-600 uppercase font-bold">Sof Foyda</p>
                <p className="text-sm font-black text-emerald-700 mt-0.5">+{formatUzbekCurrency(detailTarget.net_profit)}</p>
              </div>
            </div>

            {/* Saved timestamp */}
            <div className="p-3 bg-sky-50 rounded-xl border border-sky-100 text-xs text-sky-900 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-medium">
                <Clock size={13} className="text-sky-600" />
                Tizimga saqlangan aniq vaqt:
              </span>
              <strong className="font-bold">{formatUzFlightDateTime(detailTarget.created_at)}</strong>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteTicket}
        loading={deleteTicket.isPending}
        title="Aviabiletni o'chirish"
        message={`Rostdan ham "${deleteTarget?.client_name}" yo'lovchisiga tegishli aviabiletni (${deleteTarget?.iata_route}) tizimdan o'chirmoqchimisiz?`}
        confirmLabel="Ha, o'chirilsin"
        variant="danger"
      />
    </div>
  )
}
