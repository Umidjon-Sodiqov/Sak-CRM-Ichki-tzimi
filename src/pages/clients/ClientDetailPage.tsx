import { useState, useRef, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Clock,
  CreditCard,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Plane,
  User,
} from 'lucide-react'
import {
  useClient,
  useClients,
  useUpdateClient,
  useDeleteClient,
  useClientNotes,
  useAddClientNote,
  useClientAttachments,
  useDeleteClientAttachment,
} from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { usePayments, useCreatePayment, useDeletePayment } from '../../hooks/usePayments'
import { useServices } from '../../hooks/useServices'
import { formatUzbekCurrency, SERVICES_LIST } from '../../lib/services'
import { calculateClientFinancials } from '../../lib/commission'
import { useI18n } from '../../i18n'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import Modal from '../../components/ui/Modal'
import ReceiptModal from '../../components/cashier/ReceiptModal'
import PaymentConfirmationDialog from '../../components/cashier/PaymentConfirmationDialog'
import EditClientModal from '../../components/modals/EditClientModal'
import { FormSkeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/ui/States'
import ClientProfileBanner from '../../components/clients/ClientProfileBanner'
import { ClientFinancialKpis } from '../../components/clients/ClientFinancialKpis'
import ClientOverviewSection from '../../components/clients/ClientOverviewSection'
import {
  ClientApplicationsTab,
  ClientDocumentsTab,
  ClientFilesTab,
  ClientHistoryTab,
  ClientNotesTab,
  ClientPaymentsTab,
} from '../../components/clients/ClientTabsSection'
import ClientMessageModal from '../../components/clients/ClientMessageModal'
import { buildClientTimeline } from '../../components/clients/clientDetailUtils'
import toast from 'react-hot-toast'
import { collection, doc, getDocs, addDoc, onSnapshot, query, where, limit } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { buildStoragePath } from '../../lib/storage'
import { useAuth } from '../../contexts/AuthContext'
import { canUserManageClient, isSuperAdminUser } from '../../lib/authAccessControl'
import {
  advanceApplicationStage,
  confirmApplicationPaymentBackend,
  logWorkflowDiagnostic,
} from '../../lib/paymentWorkflow'
import { soundNotifier } from '../../lib/sound'
import clsx from 'clsx'
import type { ActivityLog, Client, ClientStatus, PaymentStatus, PaymentType } from '../../types'

type DetailTabId = 'info' | 'applications' | 'payments' | 'documents' | 'notes' | 'files' | 'history'

function ClientPortalActivation({
  clientId,
  managerId,
  isAdmin,
  staffId,
}: {
  clientId: string
  managerId: string
  isAdmin: boolean
  staffId: string
}) {
  const [loading, setLoading] = useState(false)
  const [hasPortalAccount, setHasPortalAccount] = useState(false)
  const [tempPassword, setTempPassword] = useState<string | null>(null)

  useEffect(() => {
    if (!clientId || (!isAdmin && !staffId)) return
    const q = isAdmin
      ? query(collection(db, 'client_users'), where('client_id', '==', clientId))
      : query(
          collection(db, 'client_users'),
          where('client_id', '==', clientId),
          where('manager_id', '==', staffId)
        )
    getDocs(q)
      .then((snap) => {
        const found = !snap.empty && snap.docs[0].data().active !== false
        setHasPortalAccount(found)
      })
      .catch(() => {
        const local = JSON.parse(localStorage.getItem('crm_client_users') || '[]')
        setHasPortalAccount(local.some((u: any) => u.client_id === clientId && u.active !== false))
      })
  }, [clientId, isAdmin, staffId])

  const handleActivate = async () => {
    setLoading(true)
    const generatedPass = Math.random().toString(36).slice(-8) + 'A1!'
    try {
      await addDoc(collection(db, 'client_users'), {
        client_id: clientId,
        manager_id: managerId || staffId || null,
        active: true,
        temporary_password: generatedPass,
        created_at: new Date().toISOString(),
      })
    } catch {
      // Fallback to localStorage below
    } finally {
      const local = JSON.parse(localStorage.getItem('crm_client_users') || '[]')
      local.push({ client_id: clientId, manager_id: managerId || staffId || null, active: true, temporary_password: generatedPass })
      localStorage.setItem('crm_client_users', JSON.stringify(local))
      setTempPassword(generatedPass)
      setHasPortalAccount(true)
      setLoading(false)
      toast.success('Portal hisobi yaratildi')
    }
  }

  if (hasPortalAccount && !tempPassword) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <span>Portal hisobi faol</span>
        <span className="w-2 h-2 rounded-full bg-emerald-500" />
      </div>
    )
  }

  if (tempPassword) {
    return (
      <div className="space-y-2">
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/40 p-3">
          <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 mb-1">Muvaqqat parol:</p>
          <p className="font-mono font-bold text-amber-950 dark:text-amber-100 text-base select-all">{tempPassword}</p>
          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1.5">
            Ushbu parolni mijozga taqdim eting.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary btn-sm text-xs w-full"
          onClick={() => setTempPassword(null)}
        >
          Yopish
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-3 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
      onClick={handleActivate}
      disabled={loading}
    >
      {loading && <Loader2 size={13} className="animate-spin" />}
      <span>Portalni faollashtirish</span>
    </button>
  )
}

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { t } = useI18n()
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin'
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isCashier = profile?.role === 'cashier'
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { data: client, isLoading, error, refetch } = useClient(id!)
  const { data: allClients } = useClients({ status: 'all', includeArchived: true })
  const { data: notes } = useClientNotes(id!)
  const { data: attachments } = useClientAttachments(id!)
  const { data: payments } = usePayments(id!)
  const { data: profiles } = useProfiles()
  const { data: servicesList = SERVICES_LIST } = useServices()

  const { data: activityLogs = [] } = useQuery({
    queryKey: ['client-activity-logs', id, staffId, isAdmin],
    enabled: !!id && Boolean(user && profile),
    queryFn: async () => {
      try {
        const logsRef = collection(db, 'activity_logs')
        if (isAdmin) {
          const snap = await getDocs(
            query(logsRef, where('entity_type', '==', 'client'), where('entity_id', '==', id))
          )
          return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog))
        }
        if (!staffId) return []
        const [mgrSnap, ownSnap] = await Promise.all([
          getDocs(
            query(
              logsRef,
              where('entity_type', '==', 'client'),
              where('entity_id', '==', id),
              where('manager_id', '==', staffId)
            )
          ),
          getDocs(
            query(
              logsRef,
              where('entity_type', '==', 'client'),
              where('entity_id', '==', id),
              where('user_id', '==', staffId)
            )
          ),
        ])
        const seen = new Set<string>()
        const list: ActivityLog[] = []
        ;[...mgrSnap.docs, ...ownSnap.docs].forEach((d) => {
          if (!seen.has(d.id)) {
            seen.add(d.id)
            list.push({ id: d.id, ...d.data() } as ActivityLog)
          }
        })
        return list
      } catch {
        return []
      }
    },
  })

  const updateClient = useUpdateClient()
  const deleteClient = useDeleteClient()
  const addNote = useAddClientNote()
  const deleteAttachment = useDeleteClientAttachment()
  const createPayment = useCreatePayment()
  const deletePayment = useDeletePayment()

  const [editing, setEditing] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [messageModalOpen, setMessageModalOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [uploadingFile, setUploadingFile] = useState(false)
  const [formData, setFormData] = useState<Record<string, string | null>>({})
  const [activeTab, setActiveTab] = useState<DetailTabId>('info')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    amountDisplay: '',
    payment_type: 'cash' as PaymentType,
    payment_status: (isSuperAdmin ? 'paid' : 'pending') as PaymentStatus,
    description: '',
    payment_date: new Date().toISOString().slice(0, 16),
  })
  const [deleteAttachTarget, setDeleteAttachTarget] = useState<string | null>(null)
  const [deletePayTarget, setDeletePayTarget] = useState<string | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<any>(null)
  const [advancingStage, setAdvancingStage] = useState(false)
  const [confirmModalOpen, setConfirmModalOpen] = useState(false)
  const [confirmPaymentType, setConfirmPaymentType] = useState<PaymentType>('cash')
  const [confirmingPayment, setConfirmingPayment] = useState(false)
  const [paymentConfirmError, setPaymentConfirmError] = useState<string | null>(null)

  const canManage = canUserManageClient(profile, client, user?.email)

  useEffect(() => {
    if (!id || typeof BroadcastChannel === 'undefined') return
    const bc = new BroadcastChannel('crm_realtime_sync')
    bc.onmessage = (msg) => {
      if (msg.data?.type === 'PAYMENT_CONFIRMED' && msg.data?.clientId === id) {
        qc.invalidateQueries({ queryKey: ['clients', id] })
        qc.invalidateQueries({ queryKey: ['payments', id] })
        qc.invalidateQueries({ queryKey: ['client-activity-logs', id] })
      }
    }
    return () => bc.close()
  }, [id, qc])

  // Real-time Firestore sync for application status timeline and status history
  useEffect(() => {
    if (!id || !user || (!isAdmin && !staffId)) return

    const unsubClient = onSnapshot(
      doc(db, 'clients', id),
      (snap) => {
        if (!snap.exists()) return
        const liveClient = { id: snap.id, ...snap.data() } as Client
        qc.setQueryData<Client>(['clients', id], liveClient)
      },
      (err) => {
        console.warn('Realtime client status listener error:', err)
      }
    )

    const logsQuery = isAdmin
      ? query(
          collection(db, 'activity_logs'),
          where('entity_type', '==', 'client'),
          where('entity_id', '==', id),
          limit(100)
        )
      : query(
          collection(db, 'activity_logs'),
          where('entity_type', '==', 'client'),
          where('entity_id', '==', id),
          where('manager_id', '==', staffId),
          limit(100)
        )

    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const liveLogs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog))
        qc.setQueryData<ActivityLog[]>(['client-activity-logs', id, staffId, isAdmin], (prev = []) => {
          const map = new Map<string, ActivityLog>()
          prev.forEach((item) => map.set(item.id, item))
          liveLogs.forEach((item) => map.set(item.id, item))
          return Array.from(map.values())
        })
      },
      (err) => {
        console.warn('Realtime client history listener error:', err)
      }
    )

    return () => {
      unsubClient()
      unsubLogs()
    }
  }, [id, user, staffId, isAdmin, qc])

  const managerName = useMemo(() => {
    if (!client) return '—'
    return (
      client.manager_name ||
      (client.assigned_profile as any)?.full_name ||
      profiles?.find((p) => p.id === client.assigned_to)?.full_name ||
      client.creator_name ||
      (client.creator_profile as any)?.full_name ||
      profiles?.find((p) => p.id === client.created_by)?.full_name ||
      '—'
    )
  }, [client, profiles])

  const creatorName = useMemo(() => {
    if (!client) return '—'
    return (
      client.creator_name ||
      (client.creator_profile as any)?.full_name ||
      profiles?.find((p) => p.id === client.created_by)?.full_name ||
      managerName
    )
  }, [client, profiles, managerName])

  const managerProfile = useMemo(() => {
    if (!client || !profiles?.length) return null
    const mgrId = client.assigned_to || client.created_by
    return profiles.find((p) => p.id === mgrId) || null
  }, [client, profiles])

  const financials = useMemo(() => {
    if (!client) return { revenue: 0, cost: 0, netProfit: 0, commission: 0 }
    return calculateClientFinancials(client)
  }, [client])

  const relatedApplications = useMemo(() => {
    if (!client) return []
    if (!allClients?.length) return [client]

    const normPhone = (client.phone || '').replace(/\D/g, '')
    const normFull = `${client.first_name || ''} ${client.last_name || ''}`.trim().toLowerCase()

    const matched = allClients.filter((c) => {
      if (c.id === client.id) return true
      const cPhone = (c.phone || '').replace(/\D/g, '')
      if (normPhone.length >= 7 && cPhone === normPhone) return true
      const cFull = `${c.first_name || ''} ${c.last_name || ''}`.trim().toLowerCase()
      if (normFull.length >= 4 && normFull !== 'yoq' && normFull !== "yo'q" && cFull === normFull) {
        return true
      }
      return false
    })

    return matched.length > 0 ? matched : [client]
  }, [client, allClients])

  const timelineEvents = useMemo(() => {
    if (!client) return []
    return buildClientTimeline({
      client,
      managerName,
      creatorName,
      payments,
      attachments,
      notes,
      activityLogs,
    })
  }, [client, managerName, creatorName, payments, attachments, notes, activityLogs])

  const startEdit = () => {
    if (!client) return
    if (!canManage) {
      toast.error("Siz faqat o'zingiz qo'shgan mijoz ma'lumotlarini tahrirlashingiz mumkin!")
      return
    }
    const priceVal = client.service_price !== undefined ? Number(client.service_price) : Number(client.amount) || 0
    const costVal = Number(client.service_cost || 0)

    setFormData({
      first_name: client.first_name,
      last_name: client.last_name,
      phone: client.phone || '',
      email: client.email || '',
      company: client.company || '',
      status: client.status,
      end_time: client.end_time ? client.end_time.slice(0, 16) : '',
      notes: client.notes || '',
      assigned_to: client.assigned_to || '',
      service_type: client.service_type || '',
      service_price: String(priceVal),
      amount: String(priceVal),
      service_cost: String(costVal),
    })
    setActiveTab('info')
    setEditing(true)
  }

  const saveEdit = async () => {
    if (!client) return
    if (!canManage) {
      toast.error("Siz faqat o'zingiz qo'shgan mijoz ma'lumotlarini o'zgartira olasiz!")
      setEditing(false)
      return
    }
    try {
      const kirimNum = parseFloat(formData.service_price || formData.amount || '0') || 0
      const chiqimNum = parseFloat(formData.service_cost || '0') || 0
      const netProfit = Math.max(0, kirimNum - chiqimNum)
      const commission = Math.round(netProfit * 0.4)

      const isAlreadyCompleted =
        client.status === 'completed' || client.payment_status === 'completed'
      const requestedStatus = (formData.status as ClientStatus) || client.status
      const safeStatus =
        !isAlreadyCompleted && requestedStatus === 'completed' ? client.status : requestedStatus

      const { status: _ignoredStatus, ...restFormData } = formData
      const updatePayload: Partial<Client> = {
        ...restFormData,
        email: formData.email || null,
        company: formData.company || null,
        end_time: formData.end_time || null,
        notes: formData.notes || null,
        assigned_to: isSuperAdmin ? (formData.assigned_to || null) : (client.assigned_to || null),
        service_type: formData.service_type || client.service_type || null,
        service_price: kirimNum,
        amount: kirimNum,
        service_cost: isSuperAdmin ? chiqimNum : Number(client.service_cost || 0),
        net_profit: netProfit,
        manager_commission_amount: commission,
        ...(isSuperAdmin ? { status: safeStatus } : {}),
      }

      await updateClient.mutateAsync({
        id: client.id,
        data: updatePayload,
      })
      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: profile?.id || (user as any)?.uid || (user as any)?.id || '',
          manager_id: (isSuperAdmin ? formData.assigned_to : client.assigned_to) || client.created_by || staffId || null,
          action: 'update',
          entity_type: 'client',
          entity_id: client.id,
          description: `Ariza ma'lumotlari tahrirlandi: ${client.first_name} ${client.last_name} (Kirim: ${formatUzbekCurrency(kirimNum)}, Chiqim: ${formatUzbekCurrency(chiqimNum)})`,
          created_at: new Date().toISOString(),
        })
        qc.invalidateQueries({ queryKey: ['client-activity-logs', client.id] })
      } catch {}
      toast.success(`Mijoz yangilandi: Kirim ${formatUzbekCurrency(kirimNum)}, Chiqim ${formatUzbekCurrency(chiqimNum)}`)
      setEditing(false)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const onDelete = async () => {
    if (!client) return
    if (!canManage) {
      toast.error("Siz faqat o'zingiz qo'shgan mijozni o'chira olasiz!")
      setDeleteOpen(false)
      return
    }
    try {
      await deleteClient.mutateAsync(client.id)
      toast.success("Mijoz o'chirildi")
      navigate('/clients')
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const onAddNote = async () => {
    if (!noteText.trim() || !id) return
    try {
      await addNote.mutateAsync({
        clientId: id,
        content: noteText.trim(),
        author_id: profile?.id || (user as any)?.uid || '',
        manager_id: client?.assigned_to || client?.created_by || staffId || null,
      } as any)
      setNoteText('')
      qc.invalidateQueries({ queryKey: ['client-activity-logs', id] })
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length || !id || !user) return
    if (!canManage) {
      toast.error("Siz faqat o'zingiz qo'shgan mijozga fayl biriktira olasiz!")
      return
    }
    setUploadingFile(true)
    try {
      const uploaderId = profile?.id || (user as any)?.uid || ''
      const ownerManagerId = client?.assigned_to || client?.created_by || uploaderId || null
      for (const file of files) {
        const path = buildStoragePath(`clients/${id}`, file)
        await addDoc(collection(db, 'client_attachments'), {
          client_id: id,
          uploaded_by: uploaderId,
          manager_id: ownerManagerId,
          file_name: file.name,
          file_url: path,
          storage_path: path,
          file_type: file.type,
          file_size: file.size,
          created_at: new Date().toISOString(),
        })
      }
      toast.success(files.length > 1 ? 'Fayllar yuklandi' : 'Fayl yuklandi')
      qc.invalidateQueries({ queryKey: ['client-attachments', id] })
      qc.invalidateQueries({ queryKey: ['storage-usage'] })
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setUploadingFile(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onAddPayment = async (forcePaid = false) => {
    const rawAmount = parseFloat(paymentForm.amount.replace(/,/g, ''))
    if (!rawAmount || !id) return
    const requestedStatus: PaymentStatus =
      isSuperAdmin && (forcePaid || paymentForm.payment_status === 'paid') ? 'paid' : 'pending'
    try {
      await createPayment.mutateAsync({
        client_id: id,
        manager_id: client?.assigned_to || client?.created_by || staffId || null,
        amount: rawAmount,
        payment_type: paymentForm.payment_type,
        payment_status: requestedStatus,
        description: paymentForm.description || null,
        payment_date: paymentForm.payment_date
          ? new Date(paymentForm.payment_date).toISOString()
          : new Date().toISOString(),
      })
      toast.success("To'lov qo'shildi")
      setPaymentOpen(false)
      setPaymentForm({
        amount: '',
        amountDisplay: '',
        payment_type: 'cash',
        payment_status: isSuperAdmin ? 'paid' : 'pending',
        description: '',
        payment_date: new Date().toISOString().slice(0, 16),
      })
      qc.invalidateQueries({ queryKey: ['client-activity-logs', id] })
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const syncClientCache = (updatedClient: Client) => {
    qc.setQueryData<Client>(['clients', updatedClient.id], updatedClient)
    qc.setQueriesData<Client[]>({ queryKey: ['clients'] }, (prev) =>
      Array.isArray(prev) ? prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)) : prev
    )
    qc.setQueriesData<Client[]>({ queryKey: ['cashier-clients'] }, (prev) =>
      Array.isArray(prev) ? prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)) : prev
    )
    try {
      const local = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      const idx = local.findIndex((c: any) => c.id === updatedClient.id)
      if (idx !== -1) {
        local[idx] = updatedClient
      } else {
        local.unshift(updatedClient)
      }
      localStorage.setItem('crm_local_clients', JSON.stringify(local))
    } catch {}
  }

  const handleAdvanceStage = async (targetStage: 'review' | 'awaiting_payment') => {
    if (!client || advancingStage) return
    if (!isSuperAdmin) {
      toast.error("Ariza holatini faqat vakolatli Super Admin o'zgartira oladi.")
      return
    }
    setAdvancingStage(true)
    setPaymentConfirmError(null)
    try {
      const updated = await advanceApplicationStage(client.id, targetStage)
      toast.success(
        targetStage === 'review'
          ? "Ariza ko'rib chiqishga qabul qilindi va menejerga bildirishnoma yuborildi"
          : "Ariza to'lov kutilmoqda bosqichiga o'tkazildi va menejerga bildirishnoma yuborildi"
      )
      try {
        syncClientCache(updated)
        qc.invalidateQueries({ queryKey: ['clients', client.id] })
        qc.invalidateQueries({ queryKey: ['client-activity-logs', client.id] })
        qc.invalidateQueries({ queryKey: ['notifications'] })
      } catch (syncErr: any) {
        logWorkflowDiagnostic({
          operation: 'advanceStage_post_sync',
          category: 'SECONDARY_SYNC_FAILED',
          firebaseCode: syncErr?.code || null,
          docId: client.id,
        })
      }
    } catch (err: any) {
      toast.error(err?.message || "Bosqichni yangilashda xatolik yuz berdi.")
    } finally {
      setAdvancingStage(false)
    }
  }

  const handleConfirmPayment = async () => {
    if (!client || confirmingPayment) return
    if (!isSuperAdmin) {
      const msg = "Faqat vakolatli Super Admin to'lovni tasdiqlashi mumkin."
      setPaymentConfirmError(msg)
      toast.error(msg)
      return
    }
    setConfirmingPayment(true)
    setPaymentConfirmError(null)
    try {
      const result = await confirmApplicationPaymentBackend({
        clientId: client.id,
        paymentType: confirmPaymentType,
      })
      setConfirmModalOpen(false)
      setPaymentConfirmError(null)
      toast.success(
        result.alreadyConfirmed
          ? "To'lov allaqachon tasdiqlangan."
          : "To‘lov tasdiqlandi! Ariza muvaffaqiyatli yakunlandi."
      )

      try {
        syncClientCache(result.client)
        soundNotifier.playSuccessSound()

        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('crm_realtime_sync')
            bc.postMessage({ type: 'PAYMENT_CONFIRMED', clientId: client.id })
            bc.close()
          } catch {}
        }

        qc.invalidateQueries({ queryKey: ['clients', client.id] })
        qc.invalidateQueries({ queryKey: ['clients'] })
        qc.invalidateQueries({ queryKey: ['cashier-clients'] })
        qc.invalidateQueries({ queryKey: ['payments'] })
        qc.invalidateQueries({ queryKey: ['payments', client.id] })
        qc.invalidateQueries({ queryKey: ['revenue-stats'] })
        qc.invalidateQueries({ queryKey: ['revenue-chart'] })
        qc.invalidateQueries({ queryKey: ['monthly-revenue'] })
        qc.invalidateQueries({ queryKey: ['payments-by-type'] })
        qc.invalidateQueries({ queryKey: ['recent-payments'] })
        qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
        qc.invalidateQueries({ queryKey: ['profiles'] })
        qc.invalidateQueries({ queryKey: ['notifications'] })
        qc.invalidateQueries({ queryKey: ['client-activity-logs', client.id] })
      } catch (syncErr: any) {
        logWorkflowDiagnostic({
          operation: 'clientDetailConfirmPayment_post_sync',
          category: 'SECONDARY_SYNC_FAILED',
          firebaseCode: syncErr?.code || null,
          docId: client.id,
        })
      }
    } catch (err: any) {
      const msg =
        err?.message ||
        "To'lovni tasdiqlashda xatolik yuz berdi. Ariza holati o'zgarmadi."
      setPaymentConfirmError(msg)
      toast.error(msg)
    } finally {
      setConfirmingPayment(false)
    }
  }

  if (isLoading) {
    return (
      <div className="max-w-[1400px] mx-auto space-y-5">
        <div className="h-36 rounded-2xl skeleton" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-24 rounded-2xl skeleton" />
          <div className="h-24 rounded-2xl skeleton" />
          <div className="h-24 rounded-2xl skeleton" />
          <div className="h-24 rounded-2xl skeleton" />
        </div>
        <div className="card p-6">
          <FormSkeleton fields={8} />
        </div>
      </div>
    )
  }

  if (error || !client) {
    return <ErrorState message={t('error_loading')} onRetry={() => refetch()} />
  }

  const hasReceipt =
    client.status === 'completed' ||
    client.payment_status === 'completed' ||
    Boolean(payments && payments.length > 0)

  const tabs: { id: DetailTabId; label: string; icon: any }[] = [
    { id: 'info', label: "Ma'lumotlar", icon: User },
    { id: 'applications', label: `Arizalar (${relatedApplications.length})`, icon: Plane },
    { id: 'payments', label: `To'lovlar (${payments?.length ?? 0})`, icon: CreditCard },
    { id: 'documents', label: `Hujjatlar (${attachments?.length ?? 0})`, icon: FileText },
    { id: 'notes', label: `Izohlar (${notes?.length ?? 0})`, icon: MessageSquare },
    { id: 'files', label: 'Fayllar', icon: Paperclip },
    { id: 'history', label: 'Tarix', icon: Clock },
  ]

  return (
    <div className="max-w-[1400px] mx-auto space-y-5 pb-8">
      {/* Shared hidden file input for Quick Actions, Hujjatlar & Fayllar tabs */}
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileUpload} />

      {/* 1. Profile Hero Banner */}
      <ClientProfileBanner
        client={client}
        managerName={managerName}
        canManage={canManage}
        editing={editing}
        isSavingEdit={updateClient.isPending}
        hasReceipt={hasReceipt}
        onStartInlineEdit={startEdit}
        onSaveInlineEdit={saveEdit}
        onCancelInlineEdit={() => setEditing(false)}
        onOpenFinanceModal={() => setEditModalOpen(true)}
        onOpenDocumentsTab={() => setActiveTab('documents')}
        onOpenMessageModal={() => setMessageModalOpen(true)}
        onOpenReceiptModal={() => {
          setSelectedReceiptPayment(payments?.[0] || null)
          setReceiptOpen(true)
        }}
        onDeleteClick={() => setDeleteOpen(true)}
      />

      {/* 2. 4 Financial KPI Cards */}
      <ClientFinancialKpis
        revenue={financials.revenue}
        cost={financials.cost}
        netProfit={financials.netProfit}
        commission={financials.commission}
      />

      {/* 3. Navigation Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={clsx(
                  'inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer',
                  isActive
                    ? 'border-[#635BFF] text-[#635BFF] dark:text-indigo-400'
                    : 'border-transparent text-[#616A85] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-slate-200'
                )}
              >
                <Icon size={15} className={isActive ? 'text-[#635BFF] dark:text-indigo-400' : 'text-[#8B94AD]'} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 4. Active Tab Content */}
      {activeTab === 'info' && (
        <ClientOverviewSection
          client={client}
          payments={payments}
          managerName={managerName}
          creatorName={creatorName}
          revenue={financials.revenue}
          cost={financials.cost}
          netProfit={financials.netProfit}
          commission={financials.commission}
          timelineEvents={timelineEvents}
          editing={editing}
          canManage={canManage}
          isAdmin={isAdmin}
          isSuperAdmin={isSuperAdmin}
          isCashier={isCashier}
          advancingStage={advancingStage}
          paymentError={paymentConfirmError}
          formData={formData}
          setFormData={setFormData}
          servicesList={servicesList}
          profiles={profiles}
          onStartInlineEdit={startEdit}
          onSaveInlineEdit={saveEdit}
          onCancelInlineEdit={() => setEditing(false)}
          isSavingEdit={updateClient.isPending}
          onAdvanceStage={handleAdvanceStage}
          onOpenConfirmPayment={() => {
            setPaymentConfirmError(null)
            setConfirmModalOpen(true)
          }}
          portalNode={
            <ClientPortalActivation
              clientId={client.id}
              managerId={client.assigned_to || client.created_by || ''}
              isAdmin={isAdmin}
              staffId={staffId}
            />
          }
          onNewApplication={() => navigate('/clients?action=new')}
          onAddPayment={() => setPaymentOpen(true)}
          onUploadDocument={() => fileInputRef.current?.click()}
          onLeaveNote={() => setActiveTab('notes')}
          onSendMessage={() => setMessageModalOpen(true)}
          onViewAllHistory={() => setActiveTab('history')}
        />
      )}

      {activeTab === 'applications' && (
        <ClientApplicationsTab
          currentClientId={client.id}
          applications={relatedApplications}
          onNewApplication={() => navigate('/clients?action=new')}
        />
      )}

      {activeTab === 'payments' && (
        <ClientPaymentsTab
          payments={payments}
          canManage={canManage}
          onOpenAddPayment={() => setPaymentOpen(true)}
          onPrintReceipt={(pay) => {
            setSelectedReceiptPayment(pay)
            setReceiptOpen(true)
          }}
          onRequestDeletePayment={(payId) => setDeletePayTarget(payId)}
        />
      )}

      {activeTab === 'documents' && (
        <ClientDocumentsTab
          attachments={attachments}
          canManage={canManage}
          uploadingFile={uploadingFile}
          hasReceipt={hasReceipt}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onOpenReceipt={() => {
            setSelectedReceiptPayment(payments?.[0] || null)
            setReceiptOpen(true)
          }}
          onRequestDeleteAttachment={(attId) => setDeleteAttachTarget(attId)}
        />
      )}

      {activeTab === 'notes' && (
        <ClientNotesTab
          notes={notes}
          noteText={noteText}
          setNoteText={setNoteText}
          isSubmitting={addNote.isPending}
          onAddNote={onAddNote}
        />
      )}

      {activeTab === 'files' && (
        <ClientFilesTab
          attachments={attachments}
          canManage={canManage}
          uploadingFile={uploadingFile}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onRequestDeleteAttachment={(attId) => setDeleteAttachTarget(attId)}
        />
      )}

      {activeTab === 'history' && <ClientHistoryTab events={timelineEvents} />}

      {/* Add Payment Modal */}
      <Modal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="To'lov qo'shish"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setPaymentOpen(false)}>
              {t('cancel')}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onAddPayment(false)}
              disabled={!paymentForm.amount || createPayment.isPending}
            >
              {createPayment.isPending && <Loader2 size={13} className="animate-spin" />}
              Saqlash
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                className="btn-success"
                onClick={() => onAddPayment(true)}
                disabled={!paymentForm.amount || createPayment.isPending}
              >
                {createPayment.isPending && <Loader2 size={13} className="animate-spin" />}
                To&apos;landi
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label">To&apos;lov holati *</label>
            <div className="flex gap-2 mt-1">
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setPaymentForm((f) => ({ ...f, payment_status: 'paid' }))}
                  className={clsx(
                    'flex-1 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all cursor-pointer',
                    paymentForm.payment_status === 'paid'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:border-slate-300'
                  )}
                >
                  To&apos;landi
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaymentForm((f) => ({ ...f, payment_status: 'pending' }))}
                className={clsx(
                  'flex-1 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all cursor-pointer',
                  !isSuperAdmin || paymentForm.payment_status === 'pending'
                    ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:border-slate-300'
                )}
              >
                Kutilmoqda
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              {isSuperAdmin && paymentForm.payment_status === 'paid'
                ? "Kunlik tushumlarga qo'shiladi"
                : "To'lov Super Admin tasdig'idan so'ng yakunlanadi"}
            </p>
          </div>

          <div>
            <label className="label">Miqdor (so'm) *</label>
            <input
              className="input text-lg font-semibold"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={paymentForm.amountDisplay}
              autoFocus
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '')
                const display = raw ? raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''
                setPaymentForm((f) => ({ ...f, amount: raw, amountDisplay: display }))
              }}
            />
          </div>
          <div>
            <label className="label">To'lov turi</label>
            <select
              className="input"
              value={paymentForm.payment_type}
              onChange={(e) => setPaymentForm((f) => ({ ...f, payment_type: e.target.value as PaymentType }))}
            >
              <option value="cash">Naqd pul</option>
              <option value="card">Bank kartasi</option>
              <option value="transfer">Bank o'tkazma</option>
              <option value="other">Boshqa</option>
            </select>
          </div>
          <div>
            <label className="label">Sana va vaqt</label>
            <input
              className="input"
              type="datetime-local"
              value={paymentForm.payment_date}
              onChange={(e) => setPaymentForm((f) => ({ ...f, payment_date: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">Tavsif (ixtiyoriy)</label>
            <input
              className="input"
              value={paymentForm.description}
              onChange={(e) => setPaymentForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
        </div>
      </Modal>

      {/* Send Message Modal */}
      <ClientMessageModal
        open={messageModalOpen}
        onClose={() => setMessageModalOpen(false)}
        client={client}
        senderId={profile?.id || (user as any)?.uid || ''}
        senderName={profile?.full_name || 'Menejer'}
        onMessageSent={() => qc.invalidateQueries({ queryKey: ['client-activity-logs', client.id] })}
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={onDelete}
        loading={deleteClient.isPending}
        message={`"${client.first_name} ${client.last_name}" mijozini o'chirmoqchimisiz?`}
      />
      <ConfirmDialog
        open={!!deleteAttachTarget}
        onClose={() => setDeleteAttachTarget(null)}
        onConfirm={() => {
          if (deleteAttachTarget) {
            deleteAttachment.mutate({ id: deleteAttachTarget, clientId: id! })
            setDeleteAttachTarget(null)
          }
        }}
        loading={deleteAttachment.isPending}
        message="Bu faylni o'chirmoqchimisiz?"
      />
      <ConfirmDialog
        open={!!deletePayTarget}
        onClose={() => setDeletePayTarget(null)}
        onConfirm={() => {
          if (deletePayTarget) {
            deletePayment.mutate(deletePayTarget)
            setDeletePayTarget(null)
          }
        }}
        loading={deletePayment.isPending}
        message="Bu to'lovni o'chirmoqchimisiz?"
      />

      {/* Printable Receipt Modal */}
      <ReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        client={client}
        payment={selectedReceiptPayment}
        cashierName={client?.cashier_profile?.full_name || profile?.full_name || 'Kassir'}
        amount={selectedReceiptPayment?.amount || client?.amount || client?.service_price || 0}
      />

      {/* Super Admin Payment Confirmation Dialog */}
      <PaymentConfirmationDialog
        client={confirmModalOpen ? client : null}
        managerInfo={{ name: managerName, phone: managerProfile?.phone || null }}
        paymentType={confirmPaymentType}
        onChangePaymentType={setConfirmPaymentType}
        processing={confirmingPayment}
        errorMessage={paymentConfirmError}
        isSuperAdmin={isSuperAdmin}
        onClose={() => {
          if (!confirmingPayment) setConfirmModalOpen(false)
        }}
        onConfirm={handleConfirmPayment}
      />

      {/* Edit Client (Kirim & Chiqim) Full Modal */}
      <EditClientModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        client={client}
        onSaved={() => {
          refetch()
          qc.invalidateQueries({ queryKey: ['client-activity-logs', client.id] })
        }}
      />
    </div>
  )
}
