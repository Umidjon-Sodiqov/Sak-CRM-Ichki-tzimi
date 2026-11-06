import { useState, useEffect, useRef, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DollarSign, CheckCircle2, Clock, Users, ArrowUpRight, ArrowDownRight,
  TrendingUp, RefreshCw, Search, CreditCard, Banknote, Building, Check,
  Volume2, VolumeX, Sparkles, Filter, ChevronRight, UserCheck, Printer, FileText,
  Play, Music, Wallet, Receipt, PieChart, Plus, Trash2, Eye, Award, ShieldAlert,
  Calendar, Lock, Edit3
} from 'lucide-react'
import { collection, doc, getDocs, updateDoc, addDoc, onSnapshot, query, orderBy } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import { useI18n } from '../../i18n'
import { formatUzbekCurrency, findServiceByName } from '../../lib/services'
import { soundNotifier, SoundPreset } from '../../lib/sound'
import { persistManagerCommission, computeManagerCommissions } from '../../lib/commission'
import Modal from '../../components/ui/Modal'
import Badge from '../../components/ui/Badge'
import ReceiptModal from '../../components/cashier/ReceiptModal'
import NewExpenseModal from '../../components/cashier/NewExpenseModal'
import EditExpenseModal from '../../components/cashier/EditExpenseModal'
import NewPayoutModal from '../../components/cashier/NewPayoutModal'
import ExpenseReceiptModal from '../../components/cashier/ExpenseReceiptModal'
import PayoutReceiptModal from '../../components/cashier/PayoutReceiptModal'
import ProfitLossStatement from '../../components/cashier/ProfitLossStatement'
import { TableSkeleton, CardSkeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/States'
import { useProfiles } from '../../hooks/useProfiles'
import { useExpenses, EXPENSE_CATEGORIES, getCategoryInfo } from '../../hooks/useExpenses'
import { useManagerPayouts } from '../../hooks/useManagerPayouts'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { format, isToday, startOfDay, endOfDay, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Client, Expense, ManagerPayout, PaymentType, Profile } from '../../types'

type KassaMode = 'clients' | 'expenses' | 'payouts' | 'pl'

export default function CashierPage() {
  const { user, profile } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { settlements } = useDailySettlements()
  const { t } = useI18n()
  const qc = useQueryClient()

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)

  // High-level Kassa Mode
  const [kassaMode, setKassaMode] = useState<KassaMode>('clients')

  // Financial Hooks
  const { expenses, deleteExpense, isDeleting: isDeletingExpense } = useExpenses()
  const { payouts, deletePayout, getManagerPayoutStats } = useManagerPayouts()

  // Editing locked expense (Super Admin only)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)

  // Terminal & Sound state
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [soundPreset, setSoundPreset] = useState<SoundPreset>(soundNotifier.getPreset())
  const [filterTab, setFilterTab] = useState<'pending' | 'completed' | 'all' | 'history'>('pending')
  const [search, setSearch] = useState('')
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [paymentType, setPaymentType] = useState<PaymentType>('cash')
  const [processing, setProcessing] = useState(false)
  const previousPendingCount = useRef<number | null>(null)

  // Modals state
  const [newExpenseOpen, setNewExpenseOpen] = useState(false)
  const [newPayoutOpen, setNewPayoutOpen] = useState(false)
  const [selectedPayoutManagerId, setSelectedPayoutManagerId] = useState<string | undefined>()

  const [activeExpenseReceipt, setActiveExpenseReceipt] = useState<Expense | null>(null)
  const [activePayoutReceipt, setActivePayoutReceipt] = useState<ManagerPayout | null>(null)

  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('all')
  const [expenseSearch, setExpenseSearch] = useState('')
  const [payoutSearch, setPayoutSearch] = useState('')

  // Receipt Modal State for Client Payments
  const [receiptModalOpen, setReceiptModalOpen] = useState(false)
  const [receiptClient, setReceiptClient] = useState<Client | null>(null)
  const [receiptPaymentMethod, setReceiptPaymentMethod] = useState<string>('Naqd pul')
  const [receiptAmount, setReceiptAmount] = useState<number>(0)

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

  // Active managers list
  const activeManagers = useMemo(() => {
    return profiles.filter((p) => p.is_active !== false && !p.is_deleted && !p.deleted_at)
  }, [profiles])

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

  // KUNLIK to'lov kutayotganlar (faqat bugungi)
  const pendingList = (clients || []).filter(c => {
    const isPending = c.status === 'pending' || c.payment_status === 'pending'
    return isPending && isClientToday(c.created_at)
  })

  const todayIncome = todayCompleted.reduce((acc, c) => acc + (Number(c.service_price || c.amount) || 0), 0)
  const todayExpense = todayCompleted.reduce((acc, c) => acc + (Number(c.service_cost) || 0), 0)
  const todayProfit = todayIncome - todayExpense
  const pendingTotal = pendingList.reduce((acc, c) => acc + (Number(c.service_price || c.amount) || 0), 0)

  // Operating Expenses calculations
  const todayOperatingExpenses = useMemo(() => {
    return expenses.filter(e => isClientToday(e.date)).reduce((sum, e) => sum + Number(e.amount || 0), 0)
  }, [expenses])

  const thisMonthOperatingExpenses = useMemo(() => {
    const currentMonthKey = format(new Date(), 'yyyy-MM')
    return expenses.filter(e => e.date?.startsWith(currentMonthKey)).reduce((sum, e) => sum + Number(e.amount || 0), 0)
  }, [expenses])

  const totalOperatingExpenses = useMemo(() => {
    return expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  }, [expenses])

  // Manager Payouts and Balance calculations
  const managerBalances = useMemo(() => {
    const allClients = clients || []
    return activeManagers.map((m) => {
      const stats = computeManagerCommissions(m.id, m.full_name, allClients, settlements)
      const payoutStats = getManagerPayoutStats(m.id, stats.totalCommission)
      return {
        profile: m,
        stats,
        totalEarned: stats.totalCommission,
        totalPaid: payoutStats.totalPaid,
        unpaidBalance: payoutStats.unpaidBalance,
        payoutCount: payoutStats.payoutCount,
      }
    }).sort((a, b) => b.unpaidBalance - a.unpaidBalance)
  }, [activeManagers, clients, settlements, getManagerPayoutStats])

  const totalAllManagersEarned = useMemo(() => {
    return managerBalances.reduce((sum, m) => sum + m.totalEarned, 0)
  }, [managerBalances])

  const totalAllManagersPaid = useMemo(() => {
    return payouts.reduce((sum, p) => sum + Number(p.amount || 0), 0)
  }, [payouts])

  const totalAllManagersUnpaid = useMemo(() => {
    return Math.max(0, totalAllManagersEarned - totalAllManagersPaid)
  }, [totalAllManagersEarned, totalAllManagersPaid])

  // Filtered clients: strictly kunlik to'lov kutilmoqda
  const filteredClients = (clients || []).filter(c => {
    const isPending = c.status === 'pending' || c.payment_status === 'pending'
    const isCompleted = c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active'

    if (filterTab === 'pending') {
      if (!isPending || !isClientToday(c.created_at)) return false
    } else if (filterTab === 'completed') {
      const isCompletedToday = isCompleted && isClientToday(c.cashier_confirmed_at || c.updated_at || c.created_at)
      if (!isCompletedToday) return false
    } else if (filterTab === 'all') {
      if (!isClientToday(c.created_at)) return false
    } else if (filterTab === 'history') {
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

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (expenseCategoryFilter !== 'all' && e.category !== expenseCategoryFilter) return false
      if (expenseSearch.trim()) {
        const q = expenseSearch.toLowerCase()
        const matchTitle = (e.title || '').toLowerCase().includes(q)
        const matchRecip = (e.recipient || '').toLowerCase().includes(q)
        const matchReceipt = (e.receipt_number || '').toLowerCase().includes(q)
        return matchTitle || matchRecip || matchReceipt
      }
      return true
    })
  }, [expenses, expenseCategoryFilter, expenseSearch])

  // Filtered Payouts
  const filteredPayouts = useMemo(() => {
    return payouts.filter((p) => {
      if (payoutSearch.trim()) {
        const q = payoutSearch.toLowerCase()
        const matchName = (p.manager_name || '').toLowerCase().includes(q)
        const matchReceipt = (p.receipt_number || '').toLowerCase().includes(q)
        const matchNotes = (p.notes || '').toLowerCase().includes(q)
        return matchName || matchReceipt || matchNotes
      }
      return true
    })
  }, [payouts, payoutSearch])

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

    // 6. Asynchronous persistence to Firestore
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
              Kassir & Moliya Markazi
            </span>
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-100"></span>
            </span>
            <span className="text-xs text-emerald-100 font-medium">Realtime Moliya & P&L</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">Kassa, Xarajatlar & Ulushlar</h1>
          <p className="text-sm text-emerald-100">
            Arizalar to'lovi, ofis operatsion chiqimlari, menejerlar 40% ulushini to'lash va real-vaqt P&L balansi
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Sound selector */}
          <div className="flex items-center bg-black/20 backdrop-blur-sm rounded-xl p-1 border border-white/10 text-xs">
            <Music size={14} className="ml-2 text-emerald-200" />
            <select
              value={soundPreset}
              onChange={(e) => {
                const newPreset = e.target.value as SoundPreset
                setSoundPreset(newPreset)
                soundNotifier.setPreset(newPreset)
                soundNotifier.playNewOrderSound(newPreset)
                toast.success(`Ovoz o'zgartirildi: ${newPreset}`)
              }}
              className="bg-transparent text-white border-0 text-xs font-semibold focus:ring-0 cursor-pointer py-1 pl-2 pr-6"
            >
              <option value="luxury_chime" className="text-neutral-900">✨ Premial Qo'ng'iroq</option>
              <option value="crystal_bell" className="text-neutral-900">🔔 Kristal Bell</option>
              <option value="marimba" className="text-neutral-900">🎵 Marimba Melodiya</option>
              <option value="cash_register" className="text-neutral-900">💰 Kassa & Tanga</option>
              <option value="modern_ding" className="text-neutral-900">⚡ Ding-Dong</option>
            </select>
          </div>

          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={clsx(
              'px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all border border-white/10 cursor-pointer',
              soundEnabled ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-black/30 text-neutral-300 hover:bg-black/40'
            )}
            title={soundEnabled ? "Ovozli bildirishnoma yoqilgan" : "Ovozli bildirishnoma o'chirilgan"}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span>{soundEnabled ? 'Ovoz: Yoqilgan' : 'Ovoz: O\'chiq'}</span>
          </button>

          <button
            onClick={() => refetch()}
            className="p-2 bg-white/20 hover:bg-white/30 text-white rounded-xl transition-all border border-white/10 cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* Main Kassa Navigation Switcher (Tabs) */}
      <div className="flex items-center gap-1.5 p-1.5 bg-neutral-100 rounded-2xl border border-neutral-200/80 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setKassaMode('clients')}
          className={clsx(
            'px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shrink-0 cursor-pointer',
            kassaMode === 'clients'
              ? 'bg-white text-neutral-900 shadow-sm'
              : 'text-neutral-600 hover:text-neutral-900'
          )}
        >
          <DollarSign size={15} className="text-emerald-600" />
          <span>Mijozlar To'lovlari</span>
          {pendingList.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white animate-pulse">
              {pendingList.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setKassaMode('expenses')}
          className={clsx(
            'px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shrink-0 cursor-pointer',
            kassaMode === 'expenses'
              ? 'bg-white text-neutral-900 shadow-sm'
              : 'text-neutral-600 hover:text-neutral-900'
          )}
        >
          <ArrowDownRight size={15} className="text-rose-600" />
          <span>Ofis Chiqimlari (Kassa Orderi)</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-neutral-200 text-neutral-700">
            {expenses.length} ta
          </span>
        </button>

        <button
          onClick={() => setKassaMode('payouts')}
          className={clsx(
            'px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shrink-0 cursor-pointer',
            kassaMode === 'payouts'
              ? 'bg-white text-neutral-900 shadow-sm'
              : 'text-neutral-600 hover:text-neutral-900'
          )}
        >
          <Wallet size={15} className="text-amber-600" />
          <span>Menejerlar Ulushini To'lash (Payouts)</span>
          {totalAllManagersUnpaid > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-200">
              Qoldiq bor
            </span>
          )}
        </button>

        <button
          onClick={() => setKassaMode('pl')}
          className={clsx(
            'px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shrink-0 cursor-pointer',
            kassaMode === 'pl'
              ? 'bg-white text-neutral-900 shadow-sm'
              : 'text-neutral-600 hover:text-neutral-900'
          )}
        >
          <PieChart size={15} className="text-indigo-600" />
          <span>Real-time P&L (Rahbar Sof Foydasi)</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
            Jonli hisob
          </span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* MODE 1: MIJOZLAR TO'LOVLARI (CLIENT TERMINAL)                   */}
      {/* ============================================================== */}
      {kassaMode === 'clients' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-4 border-l-4 border-l-emerald-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Jami Kirim</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <DollarSign size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-neutral-900 mt-2">{formatUzbekCurrency(todayIncome)}</p>
              <p className="text-xs text-neutral-400 mt-1">{todayCompleted.length} ta bajarilgan to'lov</p>
            </div>

            <div className="card p-4 border-l-4 border-l-blue-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Davlat Bojlari & Chiqim</span>
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <ArrowDownRight size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-neutral-900 mt-2">-{formatUzbekCurrency(todayExpense)}</p>
              <p className="text-xs text-neutral-400 mt-1">Xizmatlar tannarxi</p>
            </div>

            <div className="card p-4 border-l-4 border-l-rose-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Ofis Chiqimlari</span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Building size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-rose-900 mt-2">-{formatUzbekCurrency(todayOperatingExpenses)}</p>
              <p className="text-xs text-neutral-400 mt-1">Kassa chiqim orderlari</p>
            </div>

            <div className="card p-4 border-l-4 border-l-amber-500 bg-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Kutilayotgan To'lovlar</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">Kunlik</span>
                </div>
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Clock size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-amber-600 mt-2">{pendingList.length} ta ariza</p>
              <p className="text-xs text-neutral-400 mt-1">{formatUzbekCurrency(pendingTotal)} kutilmoqda</p>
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
                    'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
                    filterTab === 'pending'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  )}
                >
                  <Clock size={15} />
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
                    'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
                    filterTab === 'completed'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  )}
                >
                  <CheckCircle2 size={15} />
                  <span>Bugun to'langan ({todayCompleted.length})</span>
                </button>

                <button
                  onClick={() => setFilterTab('all')}
                  className={clsx(
                    'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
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
                    'px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer',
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
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Mijoz, xizmat yoki menejerni qidirish..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input pl-9 text-xs"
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
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-neutral-100 bg-neutral-50/70 text-neutral-500 text-[11px] font-bold uppercase">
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
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {filteredClients.map((client) => {
                      const isPending = client.status === 'pending' || client.payment_status === 'pending'
                      const price = Number(client.service_price || client.amount || 0)
                      const cost = Number(client.service_cost || 0)
                      const profit = price - cost
                      const mgr = getManager(client)

                      return (
                        <tr
                          key={client.id}
                          className={clsx(
                            'transition-colors',
                            isPending ? 'bg-amber-50/40 hover:bg-amber-50/80' : 'hover:bg-neutral-50'
                          )}
                        >
                          {/* Manager */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">
                                {mgr.name.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className="font-bold text-neutral-900">{mgr.name}</div>
                                {mgr.phone && <div className="text-[10px] text-neutral-400 font-mono">{mgr.phone}</div>}
                              </div>
                            </div>
                          </td>

                          {/* Client */}
                          <td className="py-3 px-4">
                            <div className="font-bold text-neutral-900">{client.first_name} {client.last_name || ''}</div>
                            {client.phone && <div className="text-[11px] text-neutral-400 font-mono">{client.phone}</div>}
                          </td>

                          {/* Service */}
                          <td className="py-3 px-4">
                            <span className="font-semibold text-neutral-800">{client.service_type || 'Standart xizmat'}</span>
                          </td>

                          {/* Price */}
                          <td className="py-3 px-4 text-right font-black text-neutral-900 whitespace-nowrap">
                            {formatUzbekCurrency(price)}
                          </td>

                          {/* Cost */}
                          <td className="py-3 px-4 text-right font-semibold text-rose-600 whitespace-nowrap">
                            {cost > 0 ? `-${formatUzbekCurrency(cost)}` : '-'}
                          </td>

                          {/* Profit */}
                          <td className="py-3 px-4 text-right font-bold text-emerald-700 whitespace-nowrap">
                            +{formatUzbekCurrency(profit)}
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {isPending ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                <Clock size={11} className="animate-spin" />
                                <span>Kutilmoqda</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 size={11} />
                                <span>To'langan</span>
                              </span>
                            )}
                          </td>

                          {/* Time */}
                          <td className="py-3 px-4 text-center text-neutral-400 font-mono text-[11px] whitespace-nowrap">
                            {client.created_at ? format(new Date(client.created_at), 'HH:mm') : '-'}
                          </td>

                          {/* Action Button */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isPending ? (
                              <button
                                onClick={() => setSelectedClient(client)}
                                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 ml-auto cursor-pointer"
                              >
                                <Check size={14} />
                                <span>To'lovni tasdiqlash</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => {
                                  setReceiptClient(client)
                                  setReceiptPaymentMethod('Tasdiqlangan')
                                  setReceiptAmount(price)
                                  setReceiptModalOpen(true)
                                }}
                                className="px-2.5 py-1 text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                title="Chekni qayta chop etish"
                              >
                                <Printer size={13} />
                                <span>Chek</span>
                              </button>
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
        </div>
      )}

      {/* ============================================================== */}
      {/* MODE 2: OFIS CHIQIMLARI (EXPENSES LEDGER)                      */}
      {/* ============================================================== */}
      {kassaMode === 'expenses' && (
        <div className="space-y-6">
          {/* Expenses KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-4 border-l-4 border-l-rose-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Bugungi Chiqimlar</span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <ArrowDownRight size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-rose-950 mt-2">
                -{formatUzbekCurrency(todayOperatingExpenses)}
              </p>
              <p className="text-xs text-neutral-400 mt-1">Bugun rasmiylashtirilgan orderlar</p>
            </div>

            <div className="card p-4 border-l-4 border-l-purple-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Joriy Oy Chiqimlari</span>
                <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                  <Calendar size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-purple-950 mt-2">
                -{formatUzbekCurrency(thisMonthOperatingExpenses)}
              </p>
              <p className="text-xs text-neutral-400 mt-1">Bu oydagi barcha operatsion xarajat</p>
            </div>

            <div className="card p-4 border-l-4 border-l-slate-700 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Jami Chiqimlar</span>
                <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Building size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-neutral-900 mt-2">
                -{formatUzbekCurrency(totalOperatingExpenses)}
              </p>
              <p className="text-xs text-neutral-400 mt-1">{expenses.length} ta kassa orderi</p>
            </div>

            <div className="card p-4 bg-gradient-to-br from-rose-50 to-orange-50 border border-rose-200 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-rose-900 uppercase tracking-wider block">Yangi Chiqim</span>
                <p className="text-xs text-rose-700 mt-1">Ijara, reklama, internet yoki ofis uchun kassa chiqim orderi yozish</p>
              </div>
              <button
                onClick={() => setNewExpenseOpen(true)}
                className="mt-3 w-full py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
              >
                <Plus size={15} />
                <span>+ Chiqim Orderi Qo'shish</span>
              </button>
            </div>
          </div>

          {/* Expenses Table & Filters */}
          <div className="card overflow-hidden bg-white border border-neutral-200">
            {/* Filter toolbar */}
            <div className="p-4 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  onClick={() => setExpenseCategoryFilter('all')}
                  className={clsx(
                    'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer',
                    expenseCategoryFilter === 'all'
                      ? 'bg-neutral-900 text-white shadow-2xs'
                      : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                  )}
                >
                  Barchasi ({expenses.length})
                </button>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setExpenseCategoryFilter(cat.id)}
                    className={clsx(
                      'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1 cursor-pointer',
                      expenseCategoryFilter === cat.id
                        ? 'bg-neutral-900 text-white shadow-2xs'
                        : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                    )}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>

              <div className="relative max-w-xs w-full">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Chiqim nomi, qabul qiluvchi..."
                  value={expenseSearch}
                  onChange={(e) => setExpenseSearch(e.target.value)}
                  className="input pl-9 text-xs"
                />
              </div>
            </div>

            {/* Expenses List */}
            {!filteredExpenses.length ? (
              <EmptyState
                icon={<Building size={32} className="text-neutral-300" />}
                title="Chiqim orderlari topilmadi"
                description="Yangi chiqim orderi qo'shish tugmasi orqali ofis xarajatlarini kassa orqali yozishingiz mumkin."
                action={
                  <button
                    onClick={() => setNewExpenseOpen(true)}
                    className="btn-primary text-xs"
                  >
                    + Chiqim qo'shish
                  </button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-neutral-100 bg-neutral-50/70 text-neutral-500 text-[11px] font-bold uppercase">
                      <th className="table-header text-left">Order № & Sana</th>
                      <th className="table-header text-left">Kategoriya</th>
                      <th className="table-header text-left">Chiqim Maqsadi (Nomi)</th>
                      <th className="table-header text-left">Qabul Qiluvchi</th>
                      <th className="table-header text-right">Summa (so'm)</th>
                      <th className="table-header text-center">To'lov Usuli</th>
                      <th className="table-header text-center">Tizim Holati</th>
                      <th className="table-header text-left">Mas'ul</th>
                      <th className="table-header text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {filteredExpenses.map((exp) => {
                      const cat = getCategoryInfo(exp.category)
                      return (
                        <tr key={exp.id} className="hover:bg-neutral-50 transition-colors">
                          {/* Order & Date */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-bold font-mono text-neutral-900">{exp.receipt_number || 'CKO-001'}</div>
                            <div className="text-[11px] text-neutral-400 font-mono mt-0.5">{exp.date}</div>
                          </td>

                          {/* Category */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${cat.color}`}>
                              <span>{cat.icon}</span>
                              <span>{cat.label}</span>
                            </span>
                          </td>

                          {/* Title */}
                          <td className="py-3 px-4">
                            <div className="font-bold text-neutral-900">{exp.title}</div>
                            {exp.description && (
                              <div className="text-[11px] text-neutral-500 mt-0.5 truncate max-w-xs">{exp.description}</div>
                            )}
                          </td>

                          {/* Recipient */}
                          <td className="py-3 px-4 text-neutral-700">
                            {exp.recipient || '—'}
                          </td>

                          {/* Amount */}
                          <td className="py-3 px-4 text-right font-black text-rose-700 font-mono whitespace-nowrap">
                            -{formatUzbekCurrency(exp.amount)}
                          </td>

                          {/* Payment Method */}
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span className="text-[10px] font-bold text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-md">
                              {exp.payment_method === 'cash' ? '💵 Naqd' : exp.payment_method === 'card' ? '💳 Karta' : '🏦 O\'tkazma'}
                            </span>
                          </td>

                          {/* System Lock Status */}
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-900 text-amber-300 border border-neutral-700 shadow-2xs">
                              <Lock size={10} className="text-amber-400" />
                              <span>Qotirilgan</span>
                            </span>
                          </td>

                          {/* Created By */}
                          <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                            {exp.created_by_name || 'Kassa'}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setActiveExpenseReceipt(exp)}
                                className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                                title="Chiqim Kassa Orderini chop etish"
                              >
                                <Printer size={13} />
                                <span>Kvitansiya</span>
                              </button>

                              {/* Edit: Strictly Super Admin only */}
                              {isSuperAdmin && (
                                <button
                                  onClick={() => setEditingExpense(exp)}
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 transition-colors inline-flex items-center justify-center text-xs font-bold cursor-pointer border border-amber-200"
                                  title="Tahrirlash (Faqat Super Admin)"
                                >
                                  <Edit3 size={13} />
                                </button>
                              )}

                              {/* Delete: Strictly Super Admin only */}
                              {isSuperAdmin ? (
                                <button
                                  onClick={() => {
                                    if (confirm(`"${exp.title}" chiqim orderini o'chirmoqchimisiz?`)) {
                                      deleteExpense(exp.id)
                                    }
                                  }}
                                  className="p-1.5 rounded-lg bg-neutral-100 hover:bg-rose-100 text-neutral-500 hover:text-rose-700 transition-colors cursor-pointer"
                                  title="O'chirish (Super Admin)"
                                >
                                  <Trash2 size={13} />
                                </button>
                              ) : (
                                <span
                                  className="p-1.5 rounded-lg bg-neutral-100 text-neutral-400 cursor-not-allowed inline-flex items-center"
                                  title="Super Admin tomonidan tizimda qotirilgan. O'zgartirish taqiqlangan."
                                >
                                  <Lock size={13} />
                                </span>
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
        </div>
      )}

      {/* ============================================================== */}
      {/* MODE 3: MENEJERLARGA ULUSH TO'LASH (PAYOUTS & AVANSLAR)        */}
      {/* ============================================================== */}
      {kassaMode === 'payouts' && (
        <div className="space-y-6">
          {/* Payouts Grand KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-4 border-l-4 border-l-blue-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Jami Ishlangan 40%</span>
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Award size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-neutral-900 mt-2">
                {formatUzbekCurrency(totalAllManagersEarned)}
              </p>
              <p className="text-xs text-neutral-400 mt-1">Barcha arizalardan 40% ulush</p>
            </div>

            <div className="card p-4 border-l-4 border-l-emerald-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">To'lab Berilgan (Payouts)</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-emerald-700 mt-2">
                {formatUzbekCurrency(totalAllManagersPaid)}
              </p>
              <p className="text-xs text-neutral-400 mt-1">{payouts.length} ta to'lov amalga oshirilgan</p>
            </div>

            <div className="card p-4 border-l-4 border-l-amber-500 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Qoldiq Qarzdorlik (Balans)</span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Wallet size={16} />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-black text-amber-900 mt-2">
                {formatUzbekCurrency(totalAllManagersUnpaid)}
              </p>
              <p className="text-xs text-neutral-400 mt-1">Menejerlarga to'lanishi kerak bo'lgan qoldiq</p>
            </div>

            <div className="card p-4 bg-gradient-to-br from-amber-50 to-emerald-50 border border-amber-200 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-amber-900 uppercase tracking-wider block">To'lov Chiqarish</span>
                <p className="text-xs text-amber-800 mt-1">Menejerga avans yoki oylik ulushni kassa orqali yechib berish</p>
              </div>
              <button
                onClick={() => {
                  setSelectedPayoutManagerId(undefined)
                  setNewPayoutOpen(true)
                }}
                className="mt-3 w-full py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
              >
                <DollarSign size={15} />
                <span>+ Menejerga Ulush To'lash</span>
              </button>
            </div>
          </div>

          {/* Manager Balances Table */}
          <div className="card overflow-hidden bg-white border border-neutral-200 space-y-3 p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-neutral-900 tracking-tight flex items-center gap-2">
                  <span>Menejerlar Ulush Balansi & Qarzdorlik</span>
                  <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                    {managerBalances.length} nafar xodim
                  </span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Har bir xodimning hisoblangan 40% ulushi, to'langan summalar va to'lanishi kerak bo'lgan qoldig'i
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-100 bg-neutral-50/70 text-neutral-500 text-[11px] font-bold uppercase">
                    <th className="table-header text-left">Menejer</th>
                    <th className="table-header text-center">Arizalar soni</th>
                    <th className="table-header text-right">Jami 40% Ulushi</th>
                    <th className="table-header text-right">To'langan (Oldi)</th>
                    <th className="table-header text-right">To'lanadigan Qoldiq</th>
                    <th className="table-header text-center">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-medium">
                  {managerBalances.map(({ profile: m, stats, totalEarned, totalPaid, unpaidBalance, payoutCount }) => (
                    <tr key={m.id} className="hover:bg-amber-50/40 transition-colors">
                      {/* Name & Role */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-700 text-white font-black text-xs flex items-center justify-center shrink-0">
                            {m.full_name?.charAt(0)?.toUpperCase() || 'M'}
                          </div>
                          <div>
                            <div className="font-bold text-neutral-900 flex items-center gap-1.5">
                              <span>{m.full_name}</span>
                              <span className="text-[10px] text-neutral-400 font-normal">
                                ({m.role === 'super_admin' ? 'Super Admin' : m.role === 'admin' ? 'Admin' : 'Menejer'})
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                              {m.phone || m.email || 'Aloqa yo\'q'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Clients Count */}
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-md bg-neutral-100 font-bold text-neutral-800 text-xs">
                          {stats.totalClientsCount} ta
                        </span>
                      </td>

                      {/* Total Earned */}
                      <td className="py-3 px-4 text-right font-bold text-neutral-900 font-mono">
                        {formatUzbekCurrency(totalEarned)}
                      </td>

                      {/* Already Paid */}
                      <td className="py-3 px-4 text-right font-bold text-emerald-700 font-mono">
                        {formatUzbekCurrency(totalPaid)}
                        <span className="text-[10px] text-neutral-400 block font-normal">({payoutCount} ta to'lov)</span>
                      </td>

                      {/* Unpaid Balance */}
                      <td className="py-3 px-4 text-right">
                        <span className={clsx(
                          'inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black font-mono',
                          unpaidBalance > 0
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-neutral-100 text-neutral-500'
                        )}>
                          {unpaidBalance > 0 ? `+${formatUzbekCurrency(unpaidBalance)}` : '0 so\'m (To\'liq yopilgan)'}
                        </span>
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => {
                            setSelectedPayoutManagerId(m.id)
                            setNewPayoutOpen(true)
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                        >
                          <DollarSign size={13} />
                          <span>Ulush to'lash</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payouts History Table */}
          <div className="card overflow-hidden bg-white border border-neutral-200 space-y-3 p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-neutral-900 tracking-tight flex items-center gap-2">
                  <Receipt size={16} className="text-amber-600" />
                  <span>Amalga Oshirilgan To'lovlar Tarixi (Payouts History)</span>
                  <span className="text-xs font-bold text-neutral-500">({payouts.length} ta)</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Kassadan chiqarilgan barcha avans va oylik ulush to'lovlari kvitansiyalari
                </p>
              </div>

              <div className="relative max-w-xs w-full">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Menejer, kvitansiya raqami..."
                  value={payoutSearch}
                  onChange={(e) => setPayoutSearch(e.target.value)}
                  className="input pl-9 text-xs"
                />
              </div>
            </div>

            {!filteredPayouts.length ? (
              <div className="p-8 text-center text-neutral-400 text-xs">
                To'lov aktlari mavjud emas
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-neutral-100 bg-neutral-50/70 text-neutral-500 text-[11px] font-bold uppercase">
                      <th className="table-header text-left">Kvitansiya № & Sana</th>
                      <th className="table-header text-left">Menejer (Xodim)</th>
                      <th className="table-header text-left">To'lov Turi</th>
                      <th className="table-header text-right">Summa</th>
                      <th className="table-header text-center">To'lov Usuli</th>
                      <th className="table-header text-left">Izoh</th>
                      <th className="table-header text-left">Kassir</th>
                      <th className="table-header text-right">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {filteredPayouts.map((p) => (
                      <tr key={p.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold font-mono text-neutral-900">{p.receipt_number || 'PO-001'}</div>
                          <div className="text-[11px] text-neutral-400 font-mono mt-0.5">{p.date}</div>
                        </td>

                        <td className="py-3 px-4 font-bold text-neutral-900">
                          {p.manager_name}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                            {p.payout_type === 'advance' ? 'Avans to\'lovi' : p.payout_type === 'monthly' ? 'Oylik to\'liq hisob' : '40% Ulush to\'lovi'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right font-black text-emerald-700 font-mono whitespace-nowrap">
                          +{formatUzbekCurrency(p.amount)}
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className="text-[10px] font-bold text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-md">
                            {p.payment_method === 'cash' ? '💵 Naqd pul' : p.payment_method === 'card' ? '💳 Karta' : '🏦 O\'tkazma'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-neutral-500 max-w-xs truncate">
                          {p.notes || '—'}
                        </td>

                        <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                          {p.created_by_name || 'Kassa'}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setActivePayoutReceipt(p)}
                              className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                              title="Kvitansiyani chop etish"
                            >
                              <Printer size={13} />
                              <span>Chek</span>
                            </button>
                            <button
                              onClick={() => {
                                if (confirm(`"${p.receipt_number}" to'lov aktini bekor qilmoqchimisiz?`)) {
                                  deletePayout(p.id)
                                }
                              }}
                              className="p-1.5 rounded-lg bg-neutral-100 hover:bg-rose-100 text-neutral-500 hover:text-rose-700 transition-colors cursor-pointer"
                              title="Bekor qilish"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODE 4: REAL-TIME P&L STATEMENT (RAHBAR SOF FOYDASI)            */}
      {/* ============================================================== */}
      {kassaMode === 'pl' && (
        <ProfitLossStatement
          clients={clients || []}
          expenses={expenses}
          payouts={payouts}
          profiles={profiles}
          onOpenExpenseModal={() => setNewExpenseOpen(true)}
          onOpenPayoutModal={() => {
            setSelectedPayoutManagerId(undefined)
            setNewPayoutOpen(true)
          }}
        />
      )}

      {/* Modal for Confirming Client Payment */}
      <Modal
        open={!!selectedClient}
        onClose={() => setSelectedClient(null)}
        title="Kassa to'lovini qabul qilish va tasdiqlash"
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setSelectedClient(null)}
              className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:bg-neutral-100 transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={confirmPayment}
              disabled={processing}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 size={14} />
              <span>{processing ? "Tasdiqlanmoqda..." : "To'lovni tasdiqlash"}</span>
            </button>
          </div>
        }
      >
        {selectedClient && (
          <div className="space-y-4">
            <div className="p-4 bg-neutral-50 rounded-2xl border border-neutral-100 space-y-3">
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
                    'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer',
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
                    'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer',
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
                    'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer',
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

      {/* Printable Receipt Modal for Client Payments */}
      <ReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        client={receiptClient}
        cashierName={profile?.full_name || 'Kassir'}
        managerName={receiptClient ? getManager(receiptClient).name : undefined}
        paymentMethod={receiptPaymentMethod}
        amount={receiptAmount}
      />

      {/* New Office Expense Modal */}
      <NewExpenseModal
        open={newExpenseOpen}
        onClose={() => setNewExpenseOpen(false)}
      />

      {/* New Manager Payout Modal */}
      <NewPayoutModal
        open={newPayoutOpen}
        onClose={() => setNewPayoutOpen(false)}
        preselectedManagerId={selectedPayoutManagerId}
      />

      {/* Printable Chiqim Kassa Orderi */}
      <ExpenseReceiptModal
        open={!!activeExpenseReceipt}
        onClose={() => setActiveExpenseReceipt(null)}
        expense={activeExpenseReceipt}
      />

      {/* Edit Locked Expense Modal (Super Admin only) */}
      <EditExpenseModal
        open={!!editingExpense}
        onClose={() => setEditingExpense(null)}
        expense={editingExpense}
      />

      {/* Printable Menejer Ulushini To'lash Akti */}
      <PayoutReceiptModal
        open={!!activePayoutReceipt}
        onClose={() => setActivePayoutReceipt(null)}
        payout={activePayoutReceipt}
      />
    </div>
  )
}
