import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DollarSign, CheckCircle2, Clock, Users, ArrowUpRight, ArrowDownRight,
  TrendingUp, RefreshCw, Search, CreditCard, Banknote, Building, Check,
  Volume2, VolumeX, Sparkles, Filter, ChevronRight, UserCheck, Printer, FileText,
  Play, Music
} from 'lucide-react'
import { collection, doc, getDocs, updateDoc, addDoc, onSnapshot, query, orderBy } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { useI18n } from '../../i18n'
import { formatUzbekCurrency, findServiceByName } from '../../lib/services'
import { soundNotifier, SoundPreset } from '../../lib/sound'
import { persistManagerCommission } from '../../lib/commission'
import Modal from '../../components/ui/Modal'
import Badge from '../../components/ui/Badge'
import ReceiptModal from '../../components/cashier/ReceiptModal'
import { TableSkeleton, CardSkeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/States'
import { format, isToday, startOfDay, endOfDay } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { useProfiles } from '../../hooks/useProfiles'
import type { Client, PaymentType } from '../../types'

export default function CashierPage() {
  const { user, profile } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { t } = useI18n()
  const qc = useQueryClient()

  const [soundEnabled, setSoundEnabled] = useState(true)
  const [soundPreset, setSoundPreset] = useState<SoundPreset>(soundNotifier.getPreset())
  const [filterTab, setFilterTab] = useState<'pending' | 'completed' | 'all' | 'history'>('pending')
  const [search, setSearch] = useState('')
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [paymentType, setPaymentType] = useState<PaymentType>('cash')
  const [processing, setProcessing] = useState(false)
  const previousPendingCount = useRef<number | null>(null)

  // Safe daily date checker (Kunlik tekshiruv)
  const isClientToday = (dateVal?: any): boolean => {
    if (!dateVal) return false
    try {
      const d = new Date(dateVal)
      if (isNaN(d.getTime())) return false
      return isToday(d)
    } catch {
      return false
    }
  }

  // Manager details resolver
  const getManager = (c: Client) => {
    const matched = profiles.find((p) => p.id === c.assigned_to || p.id === c.created_by)
    const name = c.manager_name || c.creator_name || c.creator_profile?.full_name || c.assigned_profile?.full_name || matched?.full_name || 'Menejer'
    const phone = c.manager_phone || c.creator_profile?.phone || c.assigned_profile?.phone || matched?.phone || null
    return { name, phone }
  }

  // Receipt Modal State
  const [receiptModalOpen, setReceiptModalOpen] = useState(false)
  const [receiptClient, setReceiptClient] = useState<Client | null>(null)
  const [receiptPaymentMethod, setReceiptPaymentMethod] = useState<string>('Naqd pul')
  const [receiptAmount, setReceiptAmount] = useState<number>(0)

  // Fetch clients for cashier terminal
  const { data: clients, isLoading, refetch } = useQuery({
    queryKey: ['cashier-clients'],
    queryFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'clients'))
        const list: Client[] = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        } as Client))
        const active = list.filter((c) => !c.deleted_at)
        active.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        return active
      } catch (err) {
        console.warn('Loading cashier clients from local cache:', err)
        const local = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
        return local.filter((c: any) => !c.deleted_at) as Client[]
      }
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  // Realtime subscription for instant updates on clients table
  useEffect(() => {
    if (!user) return
    let isFirst = true
    const q = query(collection(db, 'clients'), orderBy('created_at', 'desc'))
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isFirst) {
          isFirst = false
          return
        }

        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const newClient = { id: change.doc.id, ...change.doc.data() } as Client
            qc.invalidateQueries({ queryKey: ['cashier-clients'] })
            qc.invalidateQueries({ queryKey: ['clients'] })
            qc.invalidateQueries({ queryKey: ['revenue-stats'] })
            qc.invalidateQueries({ queryKey: ['payments'] })

            // Only trigger notifications for TODAY'S pending items
            if ((newClient.status === 'pending' || newClient.payment_status === 'pending') && isClientToday(newClient.created_at)) {
              if (soundEnabled) soundNotifier.playNewOrderSound()
              const mgrInfo = getManager(newClient)
              toast.custom((t) => (
                <div id={`toast-order-${newClient.id}`} className={`${t.visible ? 'animate-enter' : 'animate-leave'} bg-amber-500 text-white p-4 rounded-xl shadow-lg flex items-center gap-3 border border-amber-400`}>
                  <Sparkles size={20} className="animate-spin text-white flex-shrink-0" />
                  <div>
                    <p className="font-bold text-sm">Yangi kunlik ariza keldi!</p>
                    <p className="text-xs text-amber-100 font-semibold">Menejer: {mgrInfo.name}</p>
                    <p className="text-xs text-amber-50">{newClient.first_name} {newClient.last_name || ''} · {newClient.service_type || 'Xizmat'}</p>
                  </div>
                </div>
              ), { duration: 6000 })
            }
          }
        })
      },
      (err) => console.warn('Cashier snapshot err:', err)
    )

    // Cross-tab broadcast channel
    let bc: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('crm_realtime_sync')
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'NEW_CLIENT') {
          qc.invalidateQueries({ queryKey: ['cashier-clients'] })
          if (soundEnabled) soundNotifier.playNewOrderSound()
        } else if (msg.data?.type === 'PAYMENT_CONFIRMED') {
          qc.invalidateQueries({ queryKey: ['cashier-clients'] })
        }
      }
    }

    return () => {
      unsubscribe()
      if (bc) bc.close()
    }
  }, [user, qc, soundEnabled])

  // Detect new pending items for sound notification (only today's pending items)
  useEffect(() => {
    if (!clients) return
    const currentPending = clients.filter(c => (c.status === 'pending' || c.payment_status === 'pending') && isClientToday(c.created_at)).length
    if (previousPendingCount.current !== null && currentPending > previousPendingCount.current) {
      if (soundEnabled) soundNotifier.playNewOrderSound()
    }
    previousPendingCount.current = currentPending
  }, [clients, soundEnabled])

  // Statistics calculation for today (kunlik)
  const todayClients = (clients || []).filter(c => isClientToday(c.created_at))
  const todayCompleted = (clients || []).filter(c => {
    const isCompleted = c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active'
    const dateStr = c.cashier_confirmed_at || c.updated_at || c.created_at
    return isCompleted && isClientToday(dateStr)
  })

  // KUNLIK to'lov kutayotganlar (umumiy to'lov kutishdagilar chiqarilmaydi, faqat bugungi)
  const pendingList = (clients || []).filter(c => {
    const isPending = c.status === 'pending' || c.payment_status === 'pending'
    return isPending && isClientToday(c.created_at)
  })

  const todayIncome = todayCompleted.reduce((acc, c) => acc + (Number(c.service_price || c.amount) || 0), 0)
  const todayExpense = todayCompleted.reduce((acc, c) => acc + (Number(c.service_cost) || 0), 0)
  const todayProfit = todayIncome - todayExpense
  const pendingTotal = pendingList.reduce((acc, c) => acc + (Number(c.service_price || c.amount) || 0), 0)

  // Manager breakdown calculation
  const managerStatsMap = new Map<string, { name: string; count: number; completedCount: number; totalIncome: number }>()
  todayClients.forEach(c => {
    const mgr = getManager(c)
    const existing = managerStatsMap.get(mgr.name) || { name: mgr.name, count: 0, completedCount: 0, totalIncome: 0 }
    existing.count += 1
    if (c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active') {
      existing.completedCount += 1
      existing.totalIncome += Number(c.service_price || c.amount || 0)
    }
    managerStatsMap.set(mgr.name, existing)
  })
  const managerStats = Array.from(managerStatsMap.values())

  // Filtered clients: strictly kunlik to'lov kutilmoqda
  const filteredClients = (clients || []).filter(c => {
    const isPending = c.status === 'pending' || c.payment_status === 'pending'
    const isCompleted = c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active'

    if (filterTab === 'pending') {
      // FAQAT BUGUNGI TO'LOV KUTILAYOTGANLAR (UMUMIY KUTILAYOTGANLAR CHIQARILMAYDI)
      if (!isPending || !isClientToday(c.created_at)) return false
    } else if (filterTab === 'completed') {
      // Bugun to'langanlar
      const isCompletedToday = isCompleted && isClientToday(c.cashier_confirmed_at || c.updated_at || c.created_at)
      if (!isCompletedToday) return false
    } else if (filterTab === 'all') {
      // Bugungi barcha arizalar
      if (!isClientToday(c.created_at)) return false
    } else if (filterTab === 'history') {
      // Barcha vaqt bo'yicha to'langanlar (tarix)
      if (!isCompleted) return false
    }

    if (search.trim()) {
      const q = search.toLowerCase()
      const matchName = `${c.first_name} ${c.last_name || ''}`.toLowerCase().includes(q)
      const matchPhone = (c.phone || '').toLowerCase().includes(q)
      const matchService = (c.service_type || '').toLowerCase().includes(q)
      const mgr = getManager(c)
      const matchManager = mgr.name.toLowerCase().includes(q) || (mgr.phone || '').includes(q)
      return matchName || matchPhone || matchService || matchManager
    }
    return true
  })

  // Confirm Payment & Mark as Completed (Instant Optimistic Execution)
  const confirmPayment = async () => {
    if (!selectedClient) return

    const target = selectedClient
    const amount = Number(target.service_price || target.amount || 0)
    const cost = Number(target.service_cost || 0)
    const nowIso = new Date().toISOString()

    const updateData: Partial<Client> = {
      status: 'completed',
      payment_status: 'completed',
      cashier_id: profile?.id || null,
      cashier_confirmed_at: nowIso,
      updated_at: nowIso,
    }

    const updatedClient: Client = { ...target, ...updateData } as Client

    // 1. Instantly update React Query cache in memory (0ms UI latency)
    qc.setQueryData<Client[]>(['cashier-clients'], (prev = []) =>
      prev.map((c) => (c.id === target.id ? updatedClient : c))
    )
    qc.setQueryData<Client[]>(['clients'], (prev = []) =>
      prev.map((c) => (c.id === target.id ? updatedClient : c))
    )

    // 2. Instantly update local storage cache
    try {
      const local = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      const idx = local.findIndex((c: any) => c.id === target.id)
      if (idx !== -1) {
        local[idx] = updatedClient
      } else {
        local.unshift(updatedClient)
      }
      localStorage.setItem('crm_local_clients', JSON.stringify(local))
    } catch (e) {}

    // 3. Close confirmation modal immediately & open printable receipt
    setSelectedClient(null)
    setProcessing(false)
    setReceiptClient(updatedClient)
    setReceiptPaymentMethod(
      paymentType === 'card' ? 'Plastik karta' : paymentType === 'transfer' ? "O'tkazma" : 'Naqd pul'
    )
    setReceiptAmount(amount)
    setReceiptModalOpen(true)

    // 4. Sound & feedback immediately
    if (soundEnabled) soundNotifier.playSuccessSound()
    toast.success(`To'lov muvaffaqiyatli qabul qilindi: ${formatUzbekCurrency(amount)}`)

    // 5. Broadcast across tabs
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('crm_realtime_sync')
        bc.postMessage({ type: 'PAYMENT_CONFIRMED', clientId: target.id })
        bc.close()
      } catch (e) {}
    }

    // 6. Asynchronous persistence to Firestore (non-blocking with timeout)
    ;(async () => {
      try {
        await Promise.race([
          updateDoc(doc(db, 'clients', target.id), updateData),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
        ])
      } catch (clientError: any) {
        console.warn('Firestore client update non-blocking note:', clientError?.message)
      }

      // If mirrored in sim_orders, update too
      try {
        if (target.partition_block === 'sim_orders' || target.service_type?.toLowerCase().includes('sim')) {
          await updateDoc(doc(db, 'sim_orders', target.id), updateData).catch(() => {})
        }
      } catch (e) {}

      // Insert record into payments table
      try {
        await addDoc(collection(db, 'payments'), {
          client_id: target.id,
          amount: amount,
          payment_type: paymentType,
          payment_status: 'paid',
          payment_date: nowIso,
          description: `Kassa to'lovi: ${target.service_type || 'Xizmat'} (${target.first_name} ${target.last_name || ''})`,
          created_by: profile?.id || target.created_by || null,
          created_at: nowIso,
          updated_at: nowIso,
        })
      } catch (pErr) {
        console.warn('Payment insert fallback note:', pErr)
      }

      // Update manager 40% commission records
      const netProfit = Math.max(0, (target.service_price || amount) - cost)
      const commission = Math.round(netProfit * 0.4)
      const mgrId = target.assigned_to || target.created_by
      if (mgrId) {
        persistManagerCommission(mgrId, {
          clientId: target.id,
          clientName: `${target.first_name} ${target.last_name || ''}`.trim(),
          serviceType: target.service_type || 'Xizmat',
          revenue: target.service_price || amount,
          cost: cost,
          netProfit: netProfit,
          commission: commission,
          dateStr: format(new Date(), 'yyyy-MM-dd'),
        }).catch((err) => console.warn('Manager commission update err:', err))
      }

      // Invalidate background financial queries
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['payments'] })
    })()
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 p-6 rounded-2xl text-white shadow-md">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/20 text-white backdrop-blur-sm">
              Kassir Terminali
            </span>
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-100"></span>
            </span>
            <span className="text-xs text-emerald-100 font-medium">Realtime jonli rejim</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">Kassa & To'lovlar Markazi</h1>
          <p className="text-sm text-emerald-100">
            Menejerlar arizalarini real-vaqt rejimida qabul qilish va to'lovlarni tasdiqlash
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Sound preset selector */}
          <div className="flex items-center bg-black/20 backdrop-blur-sm rounded-xl p-1 border border-white/10 text-xs">
            <Music size={14} className="ml-2 text-emerald-200" />
            <select
              value={soundPreset}
              onChange={(e) => {
                const newPreset = e.target.value as SoundPreset
                setSoundPreset(newPreset)
                soundNotifier.setPreset(newPreset)
                soundNotifier.playNewOrderSound(newPreset)
                toast.success(`Ovoz o'zgartirildi: ${
                  newPreset === 'luxury_chime' ? 'Premial Qo\'ng\'iroq' :
                  newPreset === 'crystal_bell' ? 'Kristal Bell' :
                  newPreset === 'marimba' ? 'Marimba' :
                  newPreset === 'cash_register' ? 'Kassa Tanga' : 'Ding-Dong'
                }`)
              }}
              className="bg-transparent text-white border-0 text-xs font-semibold focus:ring-0 cursor-pointer py-1 pl-2 pr-6"
            >
              <option value="luxury_chime" className="text-neutral-900">✨ Premial Qo'ng'iroq</option>
              <option value="crystal_bell" className="text-neutral-900">🔔 Kristal Bell</option>
              <option value="marimba" className="text-neutral-900">🎵 Marimba Melodiya</option>
              <option value="cash_register" className="text-neutral-900">💰 Kassa & Tanga</option>
              <option value="modern_ding" className="text-neutral-900">⚡ Ding-Dong</option>
            </select>

            <button
              onClick={() => {
                soundNotifier.playNewOrderSound(soundPreset)
                toast.success('Ovoz eshittirildi')
              }}
              className="p-1.5 hover:bg-white/20 rounded-lg text-white transition-all ml-1"
              title="Ovozni sinab ko'rish"
            >
              <Play size={13} fill="currentColor" />
            </button>
          </div>

          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={clsx(
              'px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all border border-white/10',
              soundEnabled ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-black/30 text-neutral-300 hover:bg-black/40'
            )}
            title={soundEnabled ? "Ovozli bildirishnoma yoqilgan" : "Ovozli bildirishnoma o'chirilgan"}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span>{soundEnabled ? 'Ovoz: Yoqilgan' : 'Ovoz: O\'chiq'}</span>
          </button>

          <button
            onClick={() => refetch()}
            className="p-2 bg-white/20 hover:bg-white/30 text-white rounded-xl transition-all border border-white/10"
            title="Yangilash"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5 border-l-4 border-l-emerald-500 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Jami Kirim</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <DollarSign size={18} />
            </div>
          </div>
          <p className="text-2xl font-black text-neutral-900 mt-2">{formatUzbekCurrency(todayIncome)}</p>
          <p className="text-xs text-neutral-400 mt-1">{todayCompleted.length} ta bajarilgan to'lov</p>
        </div>

        <div className="card p-5 border-l-4 border-l-blue-500 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Chiqim (Xarajat)</span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <ArrowDownRight size={18} />
            </div>
          </div>
          <p className="text-2xl font-black text-neutral-900 mt-2">{formatUzbekCurrency(todayExpense)}</p>
          <p className="text-xs text-neutral-400 mt-1">Davlat to'lovlari & tannarx</p>
        </div>

        <div className="card p-5 border-l-4 border-l-teal-500 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Sof Foyda</span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp size={18} />
            </div>
          </div>
          <p className="text-2xl font-black text-teal-600 mt-2">{formatUzbekCurrency(todayProfit)}</p>
          <p className="text-xs text-neutral-400 mt-1">Kirim - Chiqim</p>
        </div>

        <div className="card p-5 border-l-4 border-l-amber-500 bg-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Kunlik Kutilayotgan To'lovlar</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">Faqat Bugun</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock size={18} />
            </div>
          </div>
          <p className="text-2xl font-black text-amber-600 mt-2">{pendingList.length} ta ariza</p>
          <p className="text-xs text-neutral-400 mt-1">{formatUzbekCurrency(pendingTotal)} kutilmoqda (kunlik)</p>
        </div>
      </div>

      {/* Main Terminal Controls & Requests */}
      <div className="card overflow-hidden">
        {/* Navigation Tabs and Search */}
        <div className="p-4 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setFilterTab('pending')}
              className={clsx(
                'px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all',
                filterTab === 'pending'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              )}
            >
              <Clock size={16} />
              <span>To'lov kutilmoqda (Kunlik)</span>
              {pendingList.length > 0 && (
                <span className={clsx(
                  'px-2 py-0.5 text-xs rounded-full font-black',
                  filterTab === 'pending' ? 'bg-white text-amber-700' : 'bg-amber-500 text-white'
                )}>
                  {pendingList.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setFilterTab('completed')}
              className={clsx(
                'px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all',
                filterTab === 'completed'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              )}
            >
              <CheckCircle2 size={16} />
              <span>Bugun to'langan ({todayCompleted.length})</span>
            </button>

            <button
              onClick={() => setFilterTab('all')}
              className={clsx(
                'px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all',
                filterTab === 'all'
                  ? 'bg-neutral-800 text-white shadow-sm'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              )}
            >
              <span>Bugungi barchasi ({todayClients.length})</span>
            </button>

            <button
              onClick={() => setFilterTab('history')}
              className={clsx(
                'px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all',
                filterTab === 'history'
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200'
              )}
              title="Barcha to'langanlar tarixi (chekni qayta chiqarish uchun)"
            >
              <span>Barcha to'langanlar (Tarix)</span>
            </button>
          </div>

          <div className="relative max-w-sm w-full">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder="Mijoz, xizmat yoki menejerni qidirish..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-9 text-sm"
            />
          </div>
        </div>

        {/* Requests Table */}
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !filteredClients.length ? (
          <EmptyState
            icon={<CheckCircle2 size={32} className="text-emerald-500" />}
            title={filterTab === 'pending' ? "Kutilayotgan arizalar yo'q" : "Arizalar topilmadi"}
            description={
              filterTab === 'pending'
                ? "Ajoyib! Barcha arizalar to'lovi qabul qilingan. Menejer yangi mijoz qo'shishi bilan bu yerda real vaqtda paydo bo'ladi."
                : "Hech qanday ariza topilmadi."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/70 text-neutral-500 text-xs">
                  <th className="table-header text-left">Menejer</th>
                  <th className="table-header text-left">Mijoz (F.I.O & Tel)</th>
                  <th className="table-header text-left">Xizmat turi</th>
                  <th className="table-header text-right">Kirim (To'lov)</th>
                  <th className="table-header text-right">Chiqim</th>
                  <th className="table-header text-right">Foyda</th>
                  <th className="table-header text-center">Status</th>
                  <th className="table-header text-center">Vaqt</th>
                  <th className="table-header text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredClients.map((client) => {
                  const isPending = client.status === 'pending' || client.payment_status === 'pending'
                  const price = Number(client.service_price || client.amount || 0)
                  const cost = Number(client.service_cost || 0)
                  const profit = price - cost

                  return (
                    <tr
                      key={client.id}
                      className={clsx(
                        'transition-colors',
                        isPending ? 'bg-amber-50/40 hover:bg-amber-50/80' : 'hover:bg-neutral-50'
                      )}
                    >
                      {/* Menejer */}
                      <td className="table-cell">
                        {(() => {
                          const mgr = getManager(client)
                          return (
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center flex-shrink-0 border border-blue-200 shadow-xs">
                                {mgr.name.charAt(0).toUpperCase() || 'M'}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-neutral-900 leading-tight truncate">
                                  {mgr.name}
                                </p>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                                    Menejer
                                  </span>
                                  {mgr.phone && (
                                    <span className="text-[10px] text-neutral-400 font-mono hidden sm:inline">
                                      {mgr.phone}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })()}
                      </td>

                      {/* Mijoz */}
                      <td className="table-cell">
                        <div>
                          <p className="text-sm font-bold text-neutral-900">
                            {client.first_name} {client.last_name || ''}
                          </p>
                          {client.phone ? (
                            <p className="text-xs text-neutral-500 font-mono mt-0.5">{client.phone}</p>
                          ) : (
                            <span className="text-[11px] text-neutral-400">Tel: ko'rsatilmagan</span>
                          )}
                        </div>
                      </td>

                      {/* Xizmat turi */}
                      <td className="table-cell max-w-[280px]">
                        <p className="text-xs font-semibold text-neutral-800 line-clamp-2">
                          {client.service_type || 'Standart xizmat'}
                        </p>
                        {client.notes && (
                          <p className="text-[11px] text-neutral-400 truncate mt-0.5">Izoh: {client.notes}</p>
                        )}
                      </td>

                      {/* Kirim */}
                      <td className="table-cell text-right">
                        <span className="text-sm font-black text-emerald-600">
                          {formatUzbekCurrency(price)}
                        </span>
                      </td>

                      {/* Chiqim */}
                      <td className="table-cell text-right">
                        <span className="text-xs font-medium text-neutral-500">
                          {formatUzbekCurrency(cost)}
                        </span>
                      </td>

                      {/* Foyda */}
                      <td className="table-cell text-right">
                        <span className="text-xs font-bold text-teal-600">
                          +{formatUzbekCurrency(profit)}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="table-cell text-center">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
                            <Clock size={12} />
                            Kutilmoqda
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 size={12} />
                            Bajarildi
                          </span>
                        )}
                      </td>

                      {/* Vaqt */}
                      <td className="table-cell text-center text-xs text-neutral-400 whitespace-nowrap">
                        {format(new Date(client.created_at), 'HH:mm · dd.MM')}
                      </td>

                      {/* Action */}
                      <td className="table-cell text-right">
                        {isPending ? (
                          <button
                            onClick={() => setSelectedClient(client)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm hover:shadow transition-all"
                          >
                            <Check size={14} />
                            <span>To'lovni olish</span>
                          </button>
                        ) : (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => {
                                setReceiptClient(client)
                                const pType = (client as any).payment_type
                                setReceiptPaymentMethod(pType === 'card' ? 'Plastik karta' : pType === 'transfer' ? "O'tkazma" : 'Naqd pul')
                                setReceiptAmount(Number(client.service_price || client.amount || 0))
                                setReceiptModalOpen(true)
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-neutral-100 hover:bg-emerald-50 text-neutral-700 hover:text-emerald-700 border border-neutral-200 hover:border-emerald-300 transition-all shadow-2xs"
                              title="Chekni chop etish"
                            >
                              <Printer size={13} className="text-emerald-600" />
                              <span>Chek chiqarish</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Menejerlar bo'yicha hisobot (Manager Summary) */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-neutral-900">Menejerlar bo'yicha kunlik hisobot</h2>
            <p className="text-xs text-neutral-400 mt-0.5">Bugun qaysi menejer qancha ariza kiritdi va tushum qildi</p>
          </div>
          <span className="text-xs font-semibold text-neutral-500 bg-neutral-100 px-2.5 py-1 rounded-lg">
            {managerStats.length} ta menejer
          </span>
        </div>

        {!managerStats.length ? (
          <p className="text-sm text-neutral-400 text-center py-4">Bugun hali arizalar kiritilmagan</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {managerStats.map((mgr, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary-100 text-primary-700 font-bold text-sm flex items-center justify-center">
                    {mgr.name.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-neutral-900 truncate">{mgr.name}</p>
                    <p className="text-xs text-neutral-400">{mgr.count} ta ariza ({mgr.completedCount} ta to'langan)</p>
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-neutral-200 flex items-center justify-between">
                  <span className="text-xs text-neutral-500">Tushum summasi:</span>
                  <span className="text-sm font-black text-emerald-600">{formatUzbekCurrency(mgr.totalIncome)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payment Confirmation Modal */}
      <Modal
        open={!!selectedClient}
        onClose={() => setSelectedClient(null)}
        title="To'lovni qabul qilish & Bajarildi qilish"
        size="md"
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setSelectedClient(null)}
              disabled={processing}
            >
              Bekor qilish
            </button>
            <button
              className="btn-primary bg-emerald-600 hover:bg-emerald-700 flex items-center gap-2"
              onClick={confirmPayment}
              disabled={processing}
            >
              <Printer size={16} />
              {processing ? 'Tasdiqlanmoqda...' : 'To\'lovni tasdiqlash & Chek chiqarish'}
            </button>
          </>
        }
      >
        {selectedClient && (
          <div className="space-y-4">
            {/* Client and Service info card */}
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">Mijoz</span>
                  <p className="text-base font-bold text-neutral-900">
                    {selectedClient.first_name} {selectedClient.last_name || ''}
                  </p>
                  {selectedClient.phone && (
                    <p className="text-xs text-neutral-500 font-mono mt-0.5">{selectedClient.phone}</p>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">Mas'ul Menejer</span>
                  <p className="text-sm font-bold text-blue-700">
                    {getManager(selectedClient).name}
                  </p>
                  {getManager(selectedClient).phone && (
                    <p className="text-[11px] text-neutral-500 font-mono mt-0.5">{getManager(selectedClient).phone}</p>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-neutral-200">
                <span className="text-[11px] font-bold text-neutral-400 uppercase">Xizmat turi</span>
                <p className="text-sm font-semibold text-neutral-800">
                  {selectedClient.service_type || 'Standart xizmat'}
                </p>
              </div>
            </div>

            {/* Financials highlight */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
              <div>
                <span className="text-[10px] text-emerald-800 font-semibold uppercase">Mijozdan to'lov</span>
                <p className="text-base font-black text-emerald-700">
                  {formatUzbekCurrency(Number(selectedClient.service_price || selectedClient.amount || 0))}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 font-semibold uppercase">Tannarx (Chiqim)</span>
                <p className="text-sm font-bold text-neutral-700">
                  {formatUzbekCurrency(Number(selectedClient.service_cost || 0))}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-teal-800 font-semibold uppercase">Sof Foyda</span>
                <p className="text-sm font-black text-teal-700">
                  +{formatUzbekCurrency(Number(selectedClient.service_price || selectedClient.amount || 0) - Number(selectedClient.service_cost || 0))}
                </p>
              </div>
            </div>

            {/* Payment method selector */}
            <div>
              <label className="label text-xs font-bold text-neutral-700 mb-2">To'lov turi (usuli) *</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentType('cash')}
                  className={clsx(
                    'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all',
                    paymentType === 'cash'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold'
                      : 'border-neutral-200 hover:border-neutral-300 text-neutral-600'
                  )}
                >
                  <Banknote size={20} className={paymentType === 'cash' ? 'text-emerald-600' : 'text-neutral-400'} />
                  <span className="text-xs">Naqd pul</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentType('card')}
                  className={clsx(
                    'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all',
                    paymentType === 'card'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold'
                      : 'border-neutral-200 hover:border-neutral-300 text-neutral-600'
                  )}
                >
                  <CreditCard size={20} className={paymentType === 'card' ? 'text-emerald-600' : 'text-neutral-400'} />
                  <span className="text-xs">Plastik karta</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentType('transfer')}
                  className={clsx(
                    'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all',
                    paymentType === 'transfer'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold'
                      : 'border-neutral-200 hover:border-neutral-300 text-neutral-600'
                  )}
                >
                  <Building size={20} className={paymentType === 'transfer' ? 'text-emerald-600' : 'text-neutral-400'} />
                  <span className="text-xs">O'tkazma</span>
                </button>
              </div>
            </div>

            <p className="text-xs text-neutral-400 text-center">
              Tasdiqlangandan so'ng, ariza statusi darhol "Bajarildi" holatiga o'tadi va chop etish uchun kassa cheki ochiladi.
            </p>
          </div>
        )}
      </Modal>

      {/* Printable Receipt Modal */}
      <ReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        client={receiptClient}
        cashierName={profile?.full_name || 'Kassir'}
        managerName={receiptClient ? getManager(receiptClient).name : undefined}
        paymentMethod={receiptPaymentMethod}
        amount={receiptAmount}
      />
    </div>
  )
}
