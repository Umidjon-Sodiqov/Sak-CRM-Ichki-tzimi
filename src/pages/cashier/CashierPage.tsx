import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  DollarSign, CheckCircle2, ArrowDownRight, Search, Sparkles, Printer,
  Wallet, Receipt, Plus, Trash2, Award, Calendar, Lock, Edit3, Building
} from 'lucide-react'
import { collection, doc, getDocs, updateDoc, setDoc, onSnapshot, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser, isSuperAdminOrAdmin } from '../../lib/authAccessControl'
import { formatUzbekCurrency } from '../../lib/services'
import { soundNotifier, SoundPreset } from '../../lib/sound'
import { computeManagerCommissions } from '../../lib/commission'
import {
  confirmApplicationPaymentBackend,
  logWorkflowDiagnostic,
} from '../../lib/paymentWorkflow'
import { isSafeToday, toSafeTimeMs, safeFormatDate } from '../../lib/dateUtils'
import CashRegisterHeader from '../../components/cashier/CashRegisterHeader'
import FinancialNavigationTabs, { KassaMode } from '../../components/cashier/FinancialNavigationTabs'
import FinancialKpiCards from '../../components/cashier/FinancialKpiCards'
import FinancialAnalytics from '../../components/cashier/FinancialAnalytics'
import PaymentFilters, { PaymentFilterTab } from '../../components/cashier/PaymentFilters'
import TransactionsTable from '../../components/cashier/TransactionsTable'
import PaymentConfirmationDialog from '../../components/cashier/PaymentConfirmationDialog'
import ReceiptModal from '../../components/cashier/ReceiptModal'
import NewExpenseModal from '../../components/cashier/NewExpenseModal'
import EditExpenseModal from '../../components/cashier/EditExpenseModal'
import NewPayoutModal from '../../components/cashier/NewPayoutModal'
import ExpenseReceiptModal from '../../components/cashier/ExpenseReceiptModal'
import PayoutReceiptModal from '../../components/cashier/PayoutReceiptModal'
import ProfitLossStatement from '../../components/cashier/ProfitLossStatement'
import { ToastCloseButton } from '../../components/notifications/GlobalToaster'
import { EmptyState } from '../../components/ui/States'
import { useProfiles } from '../../hooks/useProfiles'
import { useExpenses, EXPENSE_CATEGORIES, getCategoryInfo } from '../../hooks/useExpenses'
import { useManagerPayouts } from '../../hooks/useManagerPayouts'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { format, subDays } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Client, Expense, ManagerPayout, PaymentType } from '../../types'

interface CashierPageProps {
  pageTitle?: string
}

export function CashRegisterPage() {
  return <CashierPage />
}

export default function CashierPage({ pageTitle }: CashierPageProps = {}) {
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { settlements } = useDailySettlements()
  const qc = useQueryClient()

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isPrivilegedFinance = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  // High-level Kassa Mode
  const [kassaMode, setKassaMode] = useState<KassaMode>('clients')

  // Financial Hooks
  const { expenses, deleteExpense } = useExpenses()
  const { payouts, deletePayout, getManagerPayoutStats } = useManagerPayouts()

  // Editing locked expense (Super Admin only)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)

  // Terminal & Sound state
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [soundPreset, setSoundPreset] = useState<SoundPreset>(() => soundNotifier.getPreset())
  const [filterTab, setFilterTab] = useState<PaymentFilterTab>('pending')
  const [search, setSearch] = useState('')
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [paymentType, setPaymentType] = useState<PaymentType>('cash')
  const [processing, setProcessing] = useState(false)
  const [paymentConfirmError, setPaymentConfirmError] = useState<string | null>(null)
  const previousPendingCount = useRef<number | null>(null)
  const processingPaymentIdsRef = useRef<Set<string>>(new Set())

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
  const isClientToday = (dateVal?: any): boolean => isSafeToday(dateVal)

  // Manager details resolver
  const getManager = useCallback(
    (c: Client) => {
      const matched = profiles.find((p) => p.id === c.assigned_to || p.id === c.created_by)
      const name =
        c.manager_name ||
        c.creator_name ||
        c.creator_profile?.full_name ||
        c.assigned_profile?.full_name ||
        matched?.full_name ||
        'Menejer'
      const phone =
        c.manager_phone ||
        c.creator_profile?.phone ||
        c.assigned_profile?.phone ||
        matched?.phone ||
        null
      return { name, phone }
    },
    [profiles]
  )

  // Active managers list
  const activeManagers = useMemo(() => {
    return profiles.filter((p) => p.is_active !== false && !p.is_deleted && !p.deleted_at)
  }, [profiles])

  // Fetch clients for cashier terminal
  const { data: clients, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['cashier-clients', isPrivilegedFinance],
    enabled: Boolean(user && profile && isPrivilegedFinance),
    queryFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'clients'))
        const list: Client[] = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        } as Client))
        const active = list.filter((c) => !c.deleted_at)
        active.sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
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

  const soundEnabledRef = useRef(soundEnabled)
  useEffect(() => {
    soundEnabledRef.current = soundEnabled
  }, [soundEnabled])

  const getManagerRef = useRef(getManager)
  useEffect(() => {
    getManagerRef.current = getManager
  }, [getManager])

  const userUid = (user as any)?.uid || ''

  // Realtime subscription for instant updates on clients table (bounded & stable across re-renders)
  useEffect(() => {
    if (!userUid || !isPrivilegedFinance) return
    let isFirst = true
    const q = query(collection(db, 'clients'), orderBy('created_at', 'desc'), limit(500))
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isFirst) {
          isFirst = false
          return
        }

        let shouldInvalidate = false
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified' || change.type === 'removed') {
            shouldInvalidate = true
          }
          if (change.type === 'added') {
            const newClient = { id: change.doc.id, ...change.doc.data() } as Client

            // Only trigger notifications for TODAY'S pending items
            if ((newClient.status === 'pending' || newClient.payment_status === 'pending') && isClientToday(newClient.created_at)) {
              if (soundEnabledRef.current) soundNotifier.playNewOrderSound()
              const mgrInfo = getManagerRef.current(newClient)
              toast.custom(
                (t) => (
                  <div
                    id={`toast-order-${newClient.id}`}
                    role="status"
                    aria-live="polite"
                    className={`${t.visible ? 'animate-toast-enter' : 'animate-toast-leave'} w-[min(calc(100vw-2rem),24rem)] bg-amber-500 text-white p-3.5 pr-2 rounded-xl shadow-lg flex items-start gap-3 border border-amber-400 pointer-events-auto`}
                  >
                    <Sparkles size={20} className="animate-spin text-white flex-shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm">Yangi kunlik ariza keldi!</p>
                      <p className="text-xs text-amber-100 font-semibold truncate">Menejer: {mgrInfo.name}</p>
                      <p className="text-xs text-amber-50 truncate">
                        {newClient.first_name} {newClient.last_name || ''} · {newClient.service_type || 'Xizmat'}
                      </p>
                    </div>
                    <ToastCloseButton
                      tone="colored"
                      onDismiss={() => toast.dismiss(t.id)}
                    />
                  </div>
                ),
                { duration: 6000 }
              )
            }
          }
        })
        if (shouldInvalidate) {
          qc.invalidateQueries({ queryKey: ['cashier-clients'] })
          qc.invalidateQueries({ queryKey: ['clients'] })
          qc.invalidateQueries({ queryKey: ['revenue-stats'] })
          qc.invalidateQueries({ queryKey: ['payments'] })
        }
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
          if (soundEnabledRef.current) soundNotifier.playNewOrderSound()
        } else if (msg.data?.type === 'PAYMENT_CONFIRMED') {
          qc.invalidateQueries({ queryKey: ['cashier-clients'] })
        }
      }
    }

    return () => {
      unsubscribe()
      if (bc) bc.close()
    }
  }, [userUid, isPrivilegedFinance, qc])

  // Detect new pending items for sound notification (only today's pending items)
  useEffect(() => {
    if (!clients) return
    const currentPending = clients.filter(
      (c) => (c.status === 'pending' || c.payment_status === 'pending') && isClientToday(c.created_at)
    ).length
    if (previousPendingCount.current !== null && currentPending > previousPendingCount.current) {
      if (soundEnabled) soundNotifier.playNewOrderSound()
    }
    previousPendingCount.current = currentPending
  }, [clients, soundEnabled])

  // Statistics calculation for today (kunlik)
  const todayClients = useMemo(
    () => (clients || []).filter((c) => isClientToday(c.created_at)),
    [clients]
  )
  const todayCompleted = useMemo(
    () =>
      (clients || []).filter((c) => {
        const isCompleted = c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active'
        const dateStr = c.cashier_confirmed_at || c.updated_at || c.created_at
        return isCompleted && isClientToday(dateStr)
      }),
    [clients]
  )

  // KUNLIK to'lov kutayotganlar (faqat bugungi)
  const pendingList = useMemo(
    () =>
      (clients || []).filter((c) => {
        const isPending = c.status === 'pending' || c.payment_status === 'pending'
        return isPending && isClientToday(c.created_at)
      }),
    [clients]
  )

  const todayIncome = useMemo(
    () => todayCompleted.reduce((acc, c) => acc + (Number(c.service_price || c.amount) || 0), 0),
    [todayCompleted]
  )
  const todayExpense = useMemo(
    () => todayCompleted.reduce((acc, c) => acc + (Number(c.service_cost) || 0), 0),
    [todayCompleted]
  )
  const pendingTotal = useMemo(
    () => pendingList.reduce((acc, c) => acc + (Number(c.service_price || c.amount) || 0), 0),
    [pendingList]
  )

  // Yesterday income comparison for growth badge
  const incomeGrowthPct = useMemo(() => {
    const yesterdayKey = format(subDays(new Date(), 1), 'yyyy-MM-dd')
    const yesterdayIncome = (clients || []).reduce((acc, c) => {
      const isCompleted = c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active'
      if (!isCompleted) return acc
      const d = safeFormatDate(c.cashier_confirmed_at || c.updated_at || c.created_at, 'yyyy-MM-dd', '')
      return d === yesterdayKey ? acc + (Number(c.service_price || c.amount) || 0) : acc
    }, 0)
    if (yesterdayIncome <= 0) return todayIncome > 0 ? 100 : 0
    return Math.round(((todayIncome - yesterdayIncome) / yesterdayIncome) * 100)
  }, [clients, todayIncome])

  // Operating Expenses calculations
  const todayOperatingExpensesList = useMemo(
    () => expenses.filter((e) => isClientToday(e.date)),
    [expenses]
  )
  const todayOperatingExpenses = useMemo(
    () => todayOperatingExpensesList.reduce((sum, e) => sum + Number(e.amount || 0), 0),
    [todayOperatingExpensesList]
  )

  const thisMonthOperatingExpenses = useMemo(() => {
    const currentMonthKey = format(new Date(), 'yyyy-MM')
    return expenses.filter((e) => e.date?.startsWith(currentMonthKey)).reduce((sum, e) => sum + Number(e.amount || 0), 0)
  }, [expenses])

  const totalOperatingExpenses = useMemo(() => {
    return expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  }, [expenses])

  // Manager Payouts and Balance calculations
  const managerBalances = useMemo(() => {
    const allClients = clients || []
    return activeManagers
      .map((m) => {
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
      })
      .sort((a, b) => b.unpaidBalance - a.unpaidBalance)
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
  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (clients || []).filter((c) => {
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

      if (q) {
        const matchName = `${c.first_name} ${c.last_name || ''}`.toLowerCase().includes(q)
        const matchPhone = (c.phone || '').toLowerCase().includes(q)
        const matchService = (c.service_type || '').toLowerCase().includes(q)
        const mgr = getManager(c)
        const matchManager = mgr.name.toLowerCase().includes(q) || (mgr.phone || '').includes(q)
        return matchName || matchPhone || matchService || matchManager
      }
      return true
    })
  }, [clients, filterTab, search, getManager])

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

  // CSV Export for filtered transactions
  const handleExportTransactionsCsv = () => {
    if (!filteredClients.length) {
      toast.error("Eksport uchun tranzaksiyalar topilmadi")
      return
    }
    const sanitizeCell = (v: string | number | null | undefined) => {
      const str = String(v ?? '-')
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
      return `"${safe.replace(/"/g, '""')}"`
    }
    const headers = ['Menejer', 'Mijoz', 'Telefon', 'Xizmat turi', "Kirim (so'm)", "Chiqim (so'm)", "Foyda (so'm)", 'Status', 'Vaqt']
    const rows = filteredClients.map((c) => {
      const mgr = getManager(c)
      const price = Math.max(0, Number(c.service_price || c.amount || 0))
      const cost = Math.max(0, Number(c.service_cost || 0))
      const isPending = c.status === 'pending' || c.payment_status === 'pending'
      return [
        sanitizeCell(mgr.name),
        sanitizeCell(`${c.first_name} ${c.last_name || ''}`.trim()),
        sanitizeCell(c.phone || '-'),
        sanitizeCell(c.service_type || '-'),
        price,
        cost,
        price - cost,
        sanitizeCell(isPending ? 'Kutilmoqda' : "To'langan"),
        sanitizeCell(safeFormatDate(c.cashier_confirmed_at || c.created_at, 'dd.MM.yyyy HH:mm', '-')),
      ]
    })
    const csv = '\uFEFF' + [headers.map(sanitizeCell).join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `Kassa_Tranzaksiyalar_${format(new Date(), 'yyyy-MM-dd')}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast.success("Kassa tranzaksiyalari CSV faylga yuklandi")
  }

  // Confirm Payment & Mark as Completed (Backend Super Admin Verified, Atomic & Idempotent)
  const confirmPayment = async () => {
    if (!selectedClient || processing) return
    const target = selectedClient

    if (!isSuperAdmin) {
      const msg = "Faqat vakolatli Super Admin to'lovni tasdiqlashi mumkin."
      setPaymentConfirmError(msg)
      toast.error(msg)
      return
    }

    if (processingPaymentIdsRef.current.has(target.id)) {
      return
    }
    if (target.status === 'completed' || target.payment_status === 'completed') {
      toast.error("Ushbu ariza to'lovi allaqachon tasdiqlangan")
      setSelectedClient(null)
      setPaymentConfirmError(null)
      return
    }

    processingPaymentIdsRef.current.add(target.id)
    setProcessing(true)
    setPaymentConfirmError(null)

    try {
      const result = await confirmApplicationPaymentBackend({
        clientId: target.id,
        paymentType,
      })

      const updatedClient = result.client
      const amount = Math.max(0, Math.round(Number(updatedClient.service_price || updatedClient.amount || 0)))

      setSelectedClient(null)
      setPaymentConfirmError(null)
      setReceiptClient(updatedClient)
      setReceiptPaymentMethod(
        paymentType === 'card' ? 'Plastik karta' : paymentType === 'transfer' ? "O'tkazma" : 'Naqd pul'
      )
      setReceiptAmount(amount)
      setReceiptModalOpen(true)

      toast.success(
        result.alreadyConfirmed
          ? "To'lov allaqachon tasdiqlangan."
          : "To‘lov tasdiqlandi! Ariza muvaffaqiyatli yakunlandi."
      )

      // Post-transaction cache/UI/broadcast sync is isolated so a secondary failure
      // NEVER falsely reports that the committed Firestore payment failed.
      try {
        qc.setQueriesData<Client[]>({ queryKey: ['cashier-clients'] }, (prev) =>
          Array.isArray(prev) ? prev.map((c) => (c.id === target.id ? updatedClient : c)) : prev
        )
        qc.setQueriesData<Client[]>({ queryKey: ['clients'] }, (prev) =>
          Array.isArray(prev) ? prev.map((c) => (c.id === target.id ? updatedClient : c)) : prev
        )
        qc.setQueryData<Client>(['clients', target.id], updatedClient)

        try {
          const local = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
          const idx = local.findIndex((c: any) => c.id === target.id)
          if (idx !== -1) {
            local[idx] = updatedClient
          } else {
            local.unshift(updatedClient)
          }
          localStorage.setItem('crm_local_clients', JSON.stringify(local))
        } catch {}

        if (soundEnabled) soundNotifier.playSuccessSound()

        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('crm_realtime_sync')
            bc.postMessage({ type: 'PAYMENT_CONFIRMED', clientId: target.id })
            bc.close()
          } catch {}
        }

        qc.invalidateQueries({ queryKey: ['cashier-clients'] })
        qc.invalidateQueries({ queryKey: ['clients'] })
        qc.invalidateQueries({ queryKey: ['clients', target.id] })
        qc.invalidateQueries({ queryKey: ['client-activity-logs', target.id] })
        qc.invalidateQueries({ queryKey: ['revenue-stats'] })
        qc.invalidateQueries({ queryKey: ['revenue-chart'] })
        qc.invalidateQueries({ queryKey: ['monthly-revenue'] })
        qc.invalidateQueries({ queryKey: ['payments-by-type'] })
        qc.invalidateQueries({ queryKey: ['recent-payments'] })
        qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
        qc.invalidateQueries({ queryKey: ['payments'] })
        qc.invalidateQueries({ queryKey: ['profiles'] })
        qc.invalidateQueries({ queryKey: ['notifications'] })
      } catch (syncErr: any) {
        logWorkflowDiagnostic({
          operation: 'confirmPayment_post_sync',
          category: 'SECONDARY_SYNC_FAILED',
          firebaseCode: syncErr?.code || null,
          docId: target.id,
        })
      }
    } catch (err: any) {
      const errorMsg = err?.message || "To'lovni tasdiqlashda xatolik yuz berdi. Ariza holati o'zgarmadi."
      setPaymentConfirmError(errorMsg)
      toast.error(errorMsg)
    } finally {
      setProcessing(false)
      processingPaymentIdsRef.current.delete(target.id)
    }
  }

  return (
    <div className="space-y-5">
      {/* Main Purple Gradient Header Banner */}
      <CashRegisterHeader
        sectionLabel={pageTitle}
        soundPreset={soundPreset}
        onChangeSoundPreset={(newPreset) => {
          setSoundPreset(newPreset)
          soundNotifier.setPreset(newPreset)
          soundNotifier.playNewOrderSound(newPreset)
          toast.success(`Ovoz o'zgartirildi: ${newPreset}`)
        }}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
      />

      {/* Horizontal Financial Navigation Tabs */}
      <FinancialNavigationTabs
        activeMode={kassaMode}
        onChangeMode={setKassaMode}
        pendingCount={pendingList.length}
        expensesCount={expenses.length}
        hasUnpaidCommissions={totalAllManagersUnpaid > 0}
      />

      {/* ============================================================== */}
      {/* MODE 1: MIJOZLAR TO'LOVLARI (CLIENT TERMINAL)                  */}
      {/* ============================================================== */}
      {kassaMode === 'clients' && (
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <FinancialKpiCards
            todayIncome={todayIncome}
            todayCompletedCount={todayCompleted.length}
            todayExpense={todayExpense}
            todayOperatingExpenses={todayOperatingExpenses}
            todayOperatingExpensesCount={todayOperatingExpensesList.length}
            pendingCount={pendingList.length}
            pendingTotal={pendingTotal}
            incomeGrowthPct={incomeGrowthPct}
          />

          {/* 3 Financial Analytics Panels */}
          <FinancialAnalytics
            clients={clients || []}
            expenses={expenses}
            todayIncome={todayIncome}
            todayDirectExpense={todayExpense}
            todayOperatingExpenses={todayOperatingExpenses}
            onOpenPayouts={() => setKassaMode('payouts')}
          />

          {/* Payment Filter Tabs + Search */}
          <PaymentFilters
            activeTab={filterTab}
            onChangeTab={setFilterTab}
            pendingCount={pendingList.length}
            todayCompletedCount={todayCompleted.length}
            todayAllCount={todayClients.length}
            search={search}
            onSearchChange={setSearch}
            onExportCsv={handleExportTransactionsCsv}
          />

          {/* Transactions Data Table */}
          <TransactionsTable
            clients={filteredClients}
            isLoading={isLoading}
            filterTab={filterTab}
            isSuperAdmin={isSuperAdmin}
            getManager={getManager}
            onConfirmPayment={(client) => {
              setPaymentConfirmError(null)
              setSelectedClient(client)
            }}
            onPrintReceipt={(client) => {
              const price = Math.max(0, Number(client.service_price || client.amount || 0))
              setReceiptClient(client)
              setReceiptPaymentMethod('Tasdiqlangan')
              setReceiptAmount(price)
              setReceiptModalOpen(true)
            }}
            onViewClient={(clientId) => navigate(`/clients/${clientId}`)}
          />
        </div>
      )}

      {/* ============================================================== */}
      {/* MODE 2: OFIS CHIQIMLARI (EXPENSES LEDGER)                      */}
      {/* ============================================================== */}
      {kassaMode === 'expenses' && (
        <div className="space-y-5">
          {/* Expenses KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-[#EF4444] flex items-center justify-center shrink-0">
                <ArrowDownRight size={20} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">Bugungi Chiqimlar</span>
                <p className="text-xl sm:text-[22px] font-extrabold text-[#E11D48] dark:text-rose-400 mt-1 tabular-nums">
                  -{formatUzbekCurrency(todayOperatingExpenses)}
                </p>
                <p className="text-xs text-[#78819B] mt-0.5">Bugun rasmiylashtirilgan orderlar</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <Calendar size={20} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">Joriy Oy Chiqimlari</span>
                <p className="text-xl sm:text-[22px] font-extrabold text-[#151A35] dark:text-white mt-1 tabular-nums">
                  -{formatUzbekCurrency(thisMonthOperatingExpenses)}
                </p>
                <p className="text-xs text-[#78819B] mt-0.5">Bu oydagi barcha operatsion xarajat</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#151A35] dark:text-slate-200 flex items-center justify-center shrink-0">
                <Building size={20} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">Jami Chiqimlar</span>
                <p className="text-xl sm:text-[22px] font-extrabold text-[#151A35] dark:text-white mt-1 tabular-nums">
                  -{formatUzbekCurrency(totalOperatingExpenses)}
                </p>
                <p className="text-xs text-[#78819B] mt-0.5">{expenses.length} ta kassa orderi</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-gradient-to-br from-[#FFF1F2] to-[#FFE4E6] dark:from-rose-950/40 dark:to-slate-900 border border-rose-200/80 dark:border-rose-800/40 p-4 flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold text-rose-900 dark:text-rose-200 uppercase tracking-wider block">
                  Yangi Chiqim
                </span>
                <p className="text-xs text-rose-700 dark:text-rose-300 mt-1">
                  Ijara, reklama, internet yoki ofis uchun kassa chiqim orderi yozish
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewExpenseOpen(true)}
                className="mt-3 w-full py-2 bg-[#EF4444] hover:bg-rose-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
              >
                <Plus size={15} />
                <span>Chiqim Orderi Qo&apos;shish</span>
              </button>
            </div>
          </div>

          {/* Expenses Table & Filters */}
          <div className="rounded-[16px] overflow-hidden bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)]">
            <div className="p-4 border-b border-[#E7EAF3] dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setExpenseCategoryFilter('all')}
                  className={clsx(
                    'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer',
                    expenseCategoryFilter === 'all'
                      ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white shadow-xs'
                      : 'bg-[#F4F6FC] hover:bg-[#E7EAF3] text-[#151A35]'
                  )}
                >
                  Barchasi ({expenses.length})
                </button>

                {EXPENSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setExpenseCategoryFilter(cat.id)}
                    className={clsx(
                      'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1 cursor-pointer',
                      expenseCategoryFilter === cat.id
                        ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white shadow-xs'
                        : 'bg-[#F4F6FC] hover:bg-[#E7EAF3] text-[#5B647D]'
                    )}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>

              <div className="relative max-w-xs w-full">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78819B]" />
                <input
                  type="text"
                  placeholder="Chiqim nomi, qabul qiluvchi..."
                  value={expenseSearch}
                  onChange={(e) => setExpenseSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E7EAF3] dark:border-slate-800 text-xs bg-white dark:bg-slate-900"
                />
              </div>
            </div>

            {!filteredExpenses.length ? (
              <div className="py-10">
                <EmptyState
                  icon={<Building size={32} className="text-neutral-300" />}
                  title="Chiqim orderlari topilmadi"
                  description="Yangi chiqim orderi qo'shish tugmasi orqali ofis xarajatlarini kassa orqali yozishingiz mumkin."
                  action={
                    <button
                      type="button"
                      onClick={() => setNewExpenseOpen(true)}
                      className="px-4 py-2 rounded-xl bg-[#635BFF] text-white text-xs font-bold cursor-pointer"
                    >
                      + Chiqim qo&apos;shish
                    </button>
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#F8FAFD] dark:bg-[#09101F] border-b border-[#E7EAF3] dark:border-slate-800">
                    <tr className="text-[#78819B] text-[11px] font-bold uppercase">
                      <th className="py-3 px-4 text-left">Order № &amp; Sana</th>
                      <th className="py-3 px-4 text-left">Kategoriya</th>
                      <th className="py-3 px-4 text-left">Chiqim Maqsadi (Nomi)</th>
                      <th className="py-3 px-4 text-left">Qabul Qiluvchi</th>
                      <th className="py-3 px-4 text-right">Summa (so&apos;m)</th>
                      <th className="py-3 px-4 text-center">To&apos;lov Usuli</th>
                      <th className="py-3 px-4 text-center">Tizim Holati</th>
                      <th className="py-3 px-4 text-left">Mas&apos;ul</th>
                      <th className="py-3 px-4 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF2F9] dark:divide-slate-800 font-medium">
                    {filteredExpenses.map((exp) => {
                      const cat = getCategoryInfo(exp.category)
                      return (
                        <tr key={exp.id} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-bold font-mono text-[#151A35] dark:text-white">{exp.receipt_number || 'CKO-001'}</div>
                            <div className="text-[11px] text-[#78819B] font-mono mt-0.5">{exp.date}</div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${cat.color}`}>
                              <span>{cat.icon}</span>
                              <span>{cat.label}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#151A35] dark:text-white">{exp.title}</div>
                            {exp.description && (
                              <div className="text-[11px] text-[#78819B] mt-0.5 truncate max-w-xs">{exp.description}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#5B647D] dark:text-slate-300">{exp.recipient || '—'}</td>
                          <td className="py-3 px-4 text-right font-extrabold text-[#EF4444] font-mono tabular-nums whitespace-nowrap">
                            -{formatUzbekCurrency(exp.amount)}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span className="text-[10.5px] font-bold text-[#5B647D] bg-[#F4F6FC] dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                              {exp.payment_method === 'cash' ? 'Naqd' : exp.payment_method === 'card' ? 'Karta' : "O'tkazma"}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#151A35] text-amber-300 border border-slate-700">
                              <Lock size={10} className="text-amber-400" />
                              <span>Qotirilgan</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[#78819B] whitespace-nowrap">{exp.created_by_name || 'Kassa'}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setActiveExpenseReceipt(exp)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#F4F6FC] hover:bg-[#E7EAF3] text-[#151A35] transition-colors inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                                title="Chiqim Kassa Orderini chop etish"
                              >
                                <Printer size={13} />
                                <span>Kvitansiya</span>
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setEditingExpense(exp)}
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 transition-colors inline-flex items-center justify-center text-xs font-bold cursor-pointer border border-amber-200"
                                  title="Tahrirlash (Faqat Super Admin)"
                                >
                                  <Edit3 size={13} />
                                </button>
                              )}
                              {isSuperAdmin ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (confirm(`"${exp.title}" chiqim orderini o'chirmoqchimisiz?`)) {
                                      deleteExpense(exp.id)
                                    }
                                  }}
                                  className="p-1.5 rounded-lg bg-[#F4F6FC] hover:bg-rose-100 text-[#78819B] hover:text-rose-700 transition-colors cursor-pointer"
                                  title="O'chirish (Super Admin)"
                                >
                                  <Trash2 size={13} />
                                </button>
                              ) : (
                                <span
                                  className="p-1.5 rounded-lg bg-[#F4F6FC] text-neutral-400 cursor-not-allowed inline-flex items-center"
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
        <div className="space-y-5">
          {/* Payouts Grand KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <Award size={20} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">Jami Ishlangan 40%</span>
                <p className="text-xl sm:text-[22px] font-extrabold text-[#151A35] dark:text-white mt-1 tabular-nums">
                  {formatUzbekCurrency(totalAllManagersEarned)}
                </p>
                <p className="text-xs text-[#78819B] mt-0.5">Barcha arizalardan 40% ulush</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-[#10B981] flex items-center justify-center shrink-0">
                <CheckCircle2 size={20} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">To&apos;lab Berilgan</span>
                <p className="text-xl sm:text-[22px] font-extrabold text-[#10B981] mt-1 tabular-nums">
                  {formatUzbekCurrency(totalAllManagersPaid)}
                </p>
                <p className="text-xs text-[#78819B] mt-0.5">{payouts.length} ta to&apos;lov amalga oshirilgan</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-[#F59E0B] flex items-center justify-center shrink-0">
                <Wallet size={20} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">Qoldiq Qarzdorlik</span>
                <p className="text-xl sm:text-[22px] font-extrabold text-[#D97706] dark:text-amber-400 mt-1 tabular-nums">
                  {formatUzbekCurrency(totalAllManagersUnpaid)}
                </p>
                <p className="text-xs text-[#78819B] mt-0.5">To&apos;lanishi kerak bo&apos;lgan qoldiq</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-gradient-to-br from-[#F7F5FF] to-[#EDE9FE] dark:from-indigo-950/50 dark:to-slate-900 border border-[#DDD6FE] dark:border-indigo-800/40 p-4 flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold text-[#4C45D6] dark:text-indigo-300 uppercase tracking-wider block">
                  To&apos;lov Chiqarish
                </span>
                <p className="text-xs text-[#5B647D] dark:text-slate-300 mt-1">
                  Menejerga avans yoki oylik ulushni kassa orqali yechib berish
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPayoutManagerId(undefined)
                  setNewPayoutOpen(true)
                }}
                className="mt-3 w-full py-2 bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] hover:opacity-95 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <DollarSign size={15} />
                <span>Menejerga Ulush To&apos;lash</span>
              </button>
            </div>
          </div>

          {/* Manager Balances Table */}
          <div className="rounded-[16px] overflow-hidden bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-[#151A35] dark:text-white tracking-tight flex items-center gap-2">
                  <span>Menejerlar Ulush Balansi &amp; Qarzdorlik</span>
                  <span className="text-[11px] font-bold bg-[#EDE9FE] text-[#5B21B6] px-2.5 py-0.5 rounded-full">
                    {managerBalances.length} nafar xodim
                  </span>
                </h3>
                <p className="text-xs text-[#78819B] mt-0.5">
                  Har bir xodimning hisoblangan 40% ulushi, to&apos;langan summalar va to&apos;lanishi kerak bo&apos;lgan qoldig&apos;i
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E7EAF3] dark:border-slate-800 bg-[#F8FAFD] dark:bg-[#09101F] text-[#78819B] text-[11px] font-bold uppercase">
                    <th className="py-3 px-4 text-left">Menejer</th>
                    <th className="py-3 px-4 text-center">Arizalar soni</th>
                    <th className="py-3 px-4 text-right">Jami 40% Ulushi</th>
                    <th className="py-3 px-4 text-right">To&apos;langan (Oldi)</th>
                    <th className="py-3 px-4 text-right">To&apos;lanadigan Qoldiq</th>
                    <th className="py-3 px-4 text-center">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF2F9] dark:divide-slate-800 font-medium">
                  {managerBalances.map(({ profile: m, stats, totalEarned, totalPaid, unpaidBalance, payoutCount }) => (
                    <tr key={m.id} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#635BFF] to-[#8B5CF6] text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {m.full_name?.charAt(0)?.toUpperCase() || 'M'}
                          </div>
                          <div>
                            <div className="font-bold text-[#151A35] dark:text-white flex items-center gap-1.5">
                              <span>{m.full_name}</span>
                              <span className="text-[10px] text-[#78819B] font-normal">
                                ({m.role === 'super_admin' ? 'Super Admin' : m.role === 'admin' ? 'Admin' : 'Menejer'})
                              </span>
                            </div>
                            <div className="text-[11px] text-[#78819B] font-mono mt-0.5">
                              {m.phone || m.email || "Aloqa yo'q"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#F4F6FC] dark:bg-slate-800 font-bold text-[#151A35] dark:text-white text-xs tabular-nums">
                          {stats.totalClientsCount} ta
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#151A35] dark:text-white font-mono tabular-nums">
                        {formatUzbekCurrency(totalEarned)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#10B981] font-mono tabular-nums">
                        {formatUzbekCurrency(totalPaid)}
                        <span className="text-[10px] text-[#78819B] block font-normal">({payoutCount} ta to&apos;lov)</span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={clsx(
                            'inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-extrabold font-mono tabular-nums',
                            unpaidBalance > 0
                              ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
                              : 'bg-[#F4F6FC] text-[#78819B]'
                          )}
                        >
                          {unpaidBalance > 0 ? `+${formatUzbekCurrency(unpaidBalance)}` : "0 so'm (To'liq yopilgan)"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPayoutManagerId(m.id)
                            setNewPayoutOpen(true)
                          }}
                          className="px-3.5 py-1.5 bg-[#10B981] hover:bg-[#059669] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                        >
                          <DollarSign size={13} />
                          <span>Ulush to&apos;lash</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payouts History Table */}
          <div className="rounded-[16px] overflow-hidden bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#151A35] dark:text-white tracking-tight flex items-center gap-2">
                  <Receipt size={16} className="text-[#F59E0B]" />
                  <span>Amalga Oshirilgan To&apos;lovlar Tarixi (Payouts History)</span>
                  <span className="text-xs font-bold text-[#78819B]">({payouts.length} ta)</span>
                </h3>
                <p className="text-xs text-[#78819B] mt-0.5">
                  Kassadan chiqarilgan barcha avans va oylik ulush to&apos;lovlari kvitansiyalari
                </p>
              </div>

              <div className="relative max-w-xs w-full">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78819B]" />
                <input
                  type="text"
                  placeholder="Menejer, kvitansiya raqami..."
                  value={payoutSearch}
                  onChange={(e) => setPayoutSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E7EAF3] dark:border-slate-800 text-xs bg-white dark:bg-slate-900"
                />
              </div>
            </div>

            {!filteredPayouts.length ? (
              <div className="p-8 text-center text-[#78819B] text-xs">To&apos;lov aktlari mavjud emas</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E7EAF3] dark:border-slate-800 bg-[#F8FAFD] dark:bg-[#09101F] text-[#78819B] text-[11px] font-bold uppercase">
                      <th className="py-3 px-4 text-left">Kvitansiya № &amp; Sana</th>
                      <th className="py-3 px-4 text-left">Menejer (Xodim)</th>
                      <th className="py-3 px-4 text-left">To&apos;lov Turi</th>
                      <th className="py-3 px-4 text-right">Summa</th>
                      <th className="py-3 px-4 text-center">To&apos;lov Usuli</th>
                      <th className="py-3 px-4 text-left">Izoh</th>
                      <th className="py-3 px-4 text-left">Kassir</th>
                      <th className="py-3 px-4 text-right">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF2F9] dark:divide-slate-800 font-medium">
                    {filteredPayouts.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold font-mono text-[#151A35] dark:text-white">{p.receipt_number || 'PO-001'}</div>
                          <div className="text-[11px] text-[#78819B] font-mono mt-0.5">{p.date}</div>
                        </td>
                        <td className="py-3 px-4 font-bold text-[#151A35] dark:text-white">{p.manager_name}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]">
                            {p.payout_type === 'advance' ? "Avans to'lovi" : p.payout_type === 'monthly' ? "Oylik to'liq hisob" : "40% Ulush to'lovi"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-extrabold text-[#10B981] font-mono tabular-nums whitespace-nowrap">
                          +{formatUzbekCurrency(p.amount)}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className="text-[10.5px] font-bold text-[#5B647D] bg-[#F4F6FC] dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                            {p.payment_method === 'cash' ? 'Naqd pul' : p.payment_method === 'card' ? 'Karta' : "O'tkazma"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#78819B] max-w-xs truncate">{p.notes || '—'}</td>
                        <td className="py-3 px-4 text-[#78819B] whitespace-nowrap">{p.created_by_name || 'Kassa'}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActivePayoutReceipt(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#F4F6FC] hover:bg-[#E7EAF3] text-[#151A35] transition-colors inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                              title="Kvitansiyani chop etish"
                            >
                              <Printer size={13} />
                              <span>Chek</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`"${p.receipt_number}" to'lov aktini bekor qilmoqchimisiz?`)) {
                                  deletePayout(p.id)
                                }
                              }}
                              className="p-1.5 rounded-lg bg-[#F4F6FC] hover:bg-rose-100 text-[#78819B] hover:text-rose-700 transition-colors cursor-pointer"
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
      {/* MODE 4: REAL-TIME P&L STATEMENT (RAHBAR SOF FOYDASI)           */}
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

      {/* Confirm Payment Modal */}
      <PaymentConfirmationDialog
        client={selectedClient}
        managerInfo={selectedClient ? getManager(selectedClient) : null}
        paymentType={paymentType}
        onChangePaymentType={setPaymentType}
        processing={processing}
        errorMessage={paymentConfirmError}
        isSuperAdmin={isSuperAdmin}
        onClose={() => {
          setSelectedClient(null)
          setPaymentConfirmError(null)
        }}
        onConfirm={confirmPayment}
      />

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
      <NewExpenseModal open={newExpenseOpen} onClose={() => setNewExpenseOpen(false)} />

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
