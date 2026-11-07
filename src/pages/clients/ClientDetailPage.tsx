import { useState, useRef, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ArrowLeft, Edit2, Trash2, Phone, Mail, Building2, Clock, Calendar,
  User, Tag, Save, X, Loader2, Plus, Paperclip, Download, ExternalLink,
  CreditCard, DollarSign, MessageSquare, Printer, Plane, Smartphone, Ticket, Globe, Compass, Lock,
  TrendingDown, TrendingUp, Sparkles, AlertCircle, Briefcase, FileText, Percent
} from 'lucide-react'
import {
  useClient, useUpdateClient, useDeleteClient,
  useClientNotes, useAddClientNote,
  useClientAttachments, useDeleteClientAttachment,
} from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { usePayments, useCreatePayment, useDeletePayment } from '../../hooks/usePayments'
import { useServices } from '../../hooks/useServices'
import { formatUzbekCurrency, SERVICES_LIST } from '../../lib/services'
import { useI18n } from '../../i18n'
import Badge from '../../components/ui/Badge'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import Modal from '../../components/ui/Modal'
import ReceiptModal from '../../components/cashier/ReceiptModal'
import EditClientModal from '../../components/modals/EditClientModal'
import { FormSkeleton } from '../../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { format, formatDistanceToNow, startOfDay } from 'date-fns'
import toast from 'react-hot-toast'
import { collection, doc, getDocs, getDoc, addDoc, setDoc, query, where } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { buildStoragePath, downloadStoredFile, openStoredFile } from '../../lib/storage'
import { useAuth } from '../../contexts/AuthContext'
import { canUserManageClient } from '../../lib/authAccessControl'
import clsx from 'clsx'
import type { ClientStatus, PaymentType, PaymentStatus } from '../../types'

const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  cash: 'Naqd',
  card: 'Karta',
  transfer: "O'tkazma",
  other: 'Boshqa',
}

function formatFileSize(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getFileIcon(mimeType: string | null) {
  if (!mimeType) return '📄'
  if (mimeType.startsWith('image/')) return '🖼️'
  if (mimeType === 'application/pdf') return '📕'
  if (mimeType.includes('word')) return '📝'
  if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return '📊'
  return '📄'
}

// Client Portal Activation Component
function ClientPortalActivation({ clientId, clientName }: { clientId: string; clientName: string }) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(false)
  const [hasPortalAccount, setHasPortalAccount] = useState(false)
  const [tempPassword, setTempPassword] = useState<string | null>(null)

  useEffect(() => {
    const q = query(collection(db, 'client_users'), where('client_id', '==', clientId))
    getDocs(q)
      .then((snap) => {
        const found = !snap.empty && snap.docs[0].data().active !== false
        setHasPortalAccount(found)
      })
      .catch(() => {
        const local = JSON.parse(localStorage.getItem('crm_client_users') || '[]')
        setHasPortalAccount(local.some((u: any) => u.client_id === clientId && u.active !== false))
      })
  }, [clientId])

  const handleActivate = async () => {
    setLoading(true)
    try {
      const generatedPass = Math.random().toString(36).slice(-8) + 'A1!'
      await addDoc(collection(db, 'client_users'), {
        client_id: clientId,
        active: true,
        temporary_password: generatedPass,
        created_at: new Date().toISOString(),
      })
      const local = JSON.parse(localStorage.getItem('crm_client_users') || '[]')
      local.push({ client_id: clientId, active: true, temporary_password: generatedPass })
      localStorage.setItem('crm_client_users', JSON.stringify(local))

      setTempPassword(generatedPass)
      setHasPortalAccount(true)
      toast.success('Portal hisobi yaratildi')
    } catch (err: any) {
      const generatedPass = Math.random().toString(36).slice(-8) + 'A1!'
      const local = JSON.parse(localStorage.getItem('crm_client_users') || '[]')
      local.push({ client_id: clientId, active: true, temporary_password: generatedPass })
      localStorage.setItem('crm_client_users', JSON.stringify(local))
      setTempPassword(generatedPass)
      setHasPortalAccount(true)
      toast.success('Portal hisobi yaratildi')
    } finally {
      setLoading(false)
    }
  }

  if (hasPortalAccount && !tempPassword) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <div className="w-2 h-2 bg-success-500 rounded-full" />
        <span className="text-neutral-600">Portal hisobi faol</span>
      </div>
    )
  }

  if (tempPassword) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-sm text-success-600">
          <div className="w-2 h-2 bg-success-500 rounded-full" />
          Portal hisobi yaratildi
        </div>
        <div className="bg-warning-50 border border-warning-200 rounded-lg p-3">
          <p className="text-xs text-warning-700 mb-1">Muvaqqat parol:</p>
          <p className="font-mono font-bold text-warning-900 text-lg">{tempPassword}</p>
          <p className="text-xs text-warning-600 mt-2">
            Bu parolni mijozga bering. Mijoz kirganda yangi parol o'rnatishi kerak.
          </p>
        </div>
        <button
          className="btn-secondary btn-sm text-xs w-full mt-2"
          onClick={() => setTempPassword(null)}
        >
          Yopish
        </button>
      </div>
    )
  }

  return (
    <button
      className="btn-primary btn-sm w-full"
      onClick={handleActivate}
      disabled={loading}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : null}
      Portalni faollashtirish
    </button>
  )
}

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { t, language } = useI18n()
  const { user, profile } = useAuth()
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin'
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { data: client, isLoading, error, refetch } = useClient(id!)
  const { data: notes } = useClientNotes(id!)
  const { data: attachments } = useClientAttachments(id!)
  const { data: payments } = usePayments(id!)
  const { data: profiles } = useProfiles()
  const updateClient = useUpdateClient()
  const deleteClient = useDeleteClient()
  const addNote = useAddClientNote()
  const deleteAttachment = useDeleteClientAttachment()
  const createPayment = useCreatePayment()
  const deletePayment = useDeletePayment()

  const { data: servicesList = SERVICES_LIST } = useServices()
  const [editing, setEditing] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [uploadingFile, setUploadingFile] = useState(false)
  const [formData, setFormData] = useState<Record<string, string | null>>({})
  const [activeTab, setActiveTab] = useState<'info' | 'notes' | 'files' | 'payments'>('info')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    amountDisplay: '',
    payment_type: 'cash' as PaymentType,
    payment_status: 'paid' as PaymentStatus,
    description: '',
    payment_date: new Date().toISOString().slice(0, 16),
  })
  const [deleteAttachTarget, setDeleteAttachTarget] = useState<string | null>(null)
  const [deletePayTarget, setDeletePayTarget] = useState<string | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<any>(null)

  const startEdit = () => {
    if (!client) return
    if (!canUserManageClient(profile, client)) {
      toast.error("Siz faqat o'zingiz qo'shgan mijoz ma'lumotlarini tahrirlashingiz mumkin!")
      return
    }

    const priceVal = client.service_price !== undefined ? Number(client.service_price) : (Number(client.amount) || 0)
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
    setEditing(true)
  }

  const saveEdit = async () => {
    if (!client) return
    if (!canUserManageClient(profile, client)) {
      toast.error("Siz faqat o'zingiz qo'shgan mijoz ma'lumotlarini o'zgartira olasiz!")
      setEditing(false)
      return
    }
    try {
      const kirimNum = parseFloat(formData.service_price || formData.amount || '0') || 0
      const chiqimNum = parseFloat(formData.service_cost || '0') || 0
      const netProfit = Math.max(0, kirimNum - chiqimNum)
      const commission = Math.round(netProfit * 0.40)

      await updateClient.mutateAsync({
        id: client.id,
        data: {
          ...formData,
          email: formData.email || null,
          company: formData.company || null,
          end_time: formData.end_time || null,
          notes: formData.notes || null,
          assigned_to: formData.assigned_to || null,
          service_type: formData.service_type || client.service_type || null,
          service_price: kirimNum,
          amount: kirimNum,
          service_cost: chiqimNum,
          net_profit: netProfit,
          manager_commission_amount: commission,
          status: (formData.status as ClientStatus) || client.status,
        },
      })
      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: profile?.id || (user as any)?.uid || (user as any)?.id || '',
          action: 'update',
          entity_type: 'client',
          entity_id: client.id,
          description: `Ariza moliyaviy ma'lumotlari tahrirlandi: ${client.first_name} ${client.last_name} (Kirim: ${formatUzbekCurrency(kirimNum)}, Chiqim: ${formatUzbekCurrency(chiqimNum)})`,
          created_at: new Date().toISOString(),
        })
      } catch (e) {}
      toast.success(`Mijoz yangilandi: Kirim ${formatUzbekCurrency(kirimNum)}, Chiqim ${formatUzbekCurrency(chiqimNum)}`)
      setEditing(false)
    } catch (err: any) { toast.error(err.message) }
  }

  const onDelete = async () => {
    if (!client) return
    if (!canUserManageClient(profile, client)) {
      toast.error("Siz faqat o'zingiz qo'shgan mijozni o'chira olasiz!")
      setDeleteOpen(false)
      return
    }
    try {
      await deleteClient.mutateAsync(client.id)
      toast.success('Mijoz o\'chirildi')
      navigate('/clients')
    } catch (err: any) { toast.error(err.message) }
  }

  const onAddNote = async () => {
    if (!noteText.trim() || !id) return
    try {
      await addNote.mutateAsync({ clientId: id, content: noteText.trim() })
      setNoteText('')
    } catch (err: any) { toast.error(err.message) }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length || !id || !user) return
    if (!canUserManageClient(profile, client)) {
      toast.error("Siz faqat o'zingiz qo'shgan mijozga fayl biriktira olasiz!")
      return
    }
    setUploadingFile(true)
    try {
      for (const file of files) {
        const path = buildStoragePath(`clients/${id}`, file)
        await addDoc(collection(db, 'client_attachments'), {
          client_id: id,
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
    } catch (err: any) { toast.error(err.message) } finally {
      setUploadingFile(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onAddPayment = async (forcePaid = false) => {
    const rawAmount = parseFloat(paymentForm.amount.replace(/,/g, ''))
    if (!rawAmount || !id) return
    try {
      await createPayment.mutateAsync({
        client_id: id,
        amount: rawAmount,
        payment_type: paymentForm.payment_type,
        payment_status: forcePaid ? 'paid' : paymentForm.payment_status,
        description: paymentForm.description || null,
        payment_date: paymentForm.payment_date ? new Date(paymentForm.payment_date).toISOString() : new Date().toISOString(),
      })
      toast.success('To\'lov qo\'shildi')
      setPaymentOpen(false)
      setPaymentForm({ amount: '', amountDisplay: '', payment_type: 'cash', payment_status: 'paid', description: '', payment_date: new Date().toISOString().slice(0, 16) })
    } catch (err: any) { toast.error(err.message) }
  }

  const totalPayments = payments?.filter(p => p.payment_status === 'paid').reduce((sum, p) => sum + Number(p.amount), 0) ?? 0
  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('uz-UZ').format(amount) + ' so\'m'

  if (isLoading) {
    return (
      <div className="max-w-5xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="skeleton h-8 w-8 rounded-lg" />
          <div className="skeleton h-6 w-48" />
        </div>
        <div className="card p-6"><FormSkeleton fields={8} /></div>
      </div>
    )
  }

  if (error || !client) {
    return <ErrorState message={t('error_loading')} onRetry={() => refetch()} />
  }

  const tabs = [
    { id: 'info' as const, label: "Ma'lumotlar" },
    { id: 'notes' as const, label: `Izohlar (${notes?.length ?? 0})` },
    { id: 'files' as const, label: `Fayllar (${attachments?.length ?? 0})` },
    { id: 'payments' as const, label: `To'lovlar (${payments?.length ?? 0})` },
  ]

  return (
    <div className="max-w-5xl space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap">
        <Link to="/clients" className="p-2 rounded-lg text-neutral-400 hover:bg-neutral-100 transition-colors">
          <ArrowLeft size={18} />
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold text-neutral-900">{client.first_name} {client.last_name}</h1>
          <p className="text-sm text-neutral-400">{client.company || 'Kompaniya ko\'rsatilmagan'}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge value={client.status} type="client_status" lang={language} />

          {/* Print Receipt button if completed or has payments */}
          {(client.status === 'completed' || client.payment_status === 'completed' || (payments && payments.length > 0)) && (
            <button
              className="btn-secondary btn-sm text-emerald-700 border-emerald-300 hover:bg-emerald-50 bg-emerald-50/40"
              onClick={() => {
                setSelectedReceiptPayment(payments?.[0] || null)
                setReceiptOpen(true)
              }}
              title="Kassa to'lov chekini chop etish"
            >
              <Printer size={13} className="text-emerald-600" />
              <span>Chek chiqarish</span>
            </button>
          )}

          {canUserManageClient(profile, client) ? (
            !editing ? (
              <>
                <button
                  className="btn-primary btn-sm flex items-center gap-1.5 shadow-xs"
                  onClick={() => setEditModalOpen(true)}
                  title="Arizaning barcha moliyaviy ma'lumotlarini (Kirim, Chiqim, Xizmat turi) to'liq tahrirlash"
                >
                  <Edit2 size={13} />
                  <span>Kirim & Chiqimni tahrirlash</span>
                </button>
                <button className="btn-secondary btn-sm" onClick={startEdit}><FileText size={13} />{t('edit')}</button>
                <button className="btn-danger btn-sm" onClick={() => setDeleteOpen(true)}><Trash2 size={13} />{t('delete')}</button>
              </>
            ) : (
              <>
                <button className="btn-secondary btn-sm" onClick={() => setEditing(false)}><X size={13} />{t('cancel')}</button>
                <button className="btn-primary btn-sm" onClick={saveEdit} disabled={updateClient.isPending}>
                  {updateClient.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}{t('save')}
                </button>
              </>
            )
          ) : (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-100 text-neutral-600 border border-neutral-200 cursor-default"
              title="Siz ushbu arizani tahrirlay yoki o'chira olmaysiz. Faqat ko'rish rejimi."
            >
              <Lock size={12} className="text-neutral-500" />
              <span>Faqat ko'rish (Boshqa menejer arizasi)</span>
            </span>
          )}
        </div>
      </div>

      {/* Stat cards: Kirim, Chiqim, Sof Foyda, 40% Menejer ulushi */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="card p-4 bg-white border border-emerald-100 shadow-2xs">
          <p className="text-xs text-neutral-500 font-semibold flex items-center gap-1">
            <TrendingUp size={12} className="text-emerald-600" />
            <span>Kirim (Mijoz to'lovi)</span>
          </p>
          <p className="text-base font-black text-emerald-700 mt-1">
            {formatUzbekCurrency(Number(client.service_price !== undefined ? client.service_price : (client.amount || 0)))}
          </p>
        </div>
        <div className="card p-4 bg-white border border-rose-100 shadow-2xs">
          <p className="text-xs text-neutral-500 font-semibold flex items-center gap-1">
            <TrendingDown size={12} className="text-rose-600" />
            <span>Chiqim (Tannarx / Boj)</span>
          </p>
          <p className="text-base font-black text-rose-700 mt-1">
            {Number(client.service_cost || 0) > 0 ? `-${formatUzbekCurrency(Number(client.service_cost))}` : '0 so\'m'}
          </p>
        </div>
        <div className="card p-4 bg-white border border-indigo-100 shadow-2xs">
          <p className="text-xs text-neutral-500 font-semibold flex items-center gap-1">
            <DollarSign size={12} className="text-indigo-600" />
            <span>Sof Foyda</span>
          </p>
          <p className="text-base font-black text-indigo-700 mt-1">
            {formatUzbekCurrency(Math.max(0, Number(client.service_price !== undefined ? client.service_price : (client.amount || 0)) - Number(client.service_cost || 0)))}
          </p>
        </div>
        <div className="card p-4 bg-white border border-amber-100 shadow-2xs">
          <p className="text-xs text-neutral-500 font-semibold flex items-center gap-1">
            <Percent size={12} className="text-amber-600" />
            <span>Menejer Ulushi (40%)</span>
          </p>
          <p className="text-base font-black text-amber-700 mt-1">
            {formatUzbekCurrency(Math.round(Math.max(0, Number(client.service_price !== undefined ? client.service_price : (client.amount || 0)) - Number(client.service_cost || 0)) * 0.40))}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-neutral-200">
        <div className="flex gap-0">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                'px-5 py-3 text-sm font-medium border-b-2 transition-colors',
                activeTab === tab.id
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main content */}
        <div className="lg:col-span-2">
          {/* INFO tab */}
          {activeTab === 'info' && (
            <div className="card p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {editing ? (
                  <>
                    <div><label className="label">Ism *</label><input className="input" value={formData.first_name ?? ''} onChange={e => setFormData(f => ({ ...f, first_name: e.target.value }))} /></div>
                    <div><label className="label">Familiya</label><input className="input" value={formData.last_name ?? ''} onChange={e => setFormData(f => ({ ...f, last_name: e.target.value }))} /></div>
                    <div><label className="label">Telefon *</label><input className="input" value={formData.phone ?? ''} onChange={e => setFormData(f => ({ ...f, phone: e.target.value }))} /></div>
                    <div>
                      <label className="label">Xizmat turi</label>
                      <select
                        className="input"
                        value={formData.service_type ?? ''}
                        onChange={e => {
                          const srvName = e.target.value
                          const found = servicesList.find(s => s.name === srvName)
                          setFormData(f => ({
                            ...f,
                            service_type: srvName,
                            service_price: found && found.kirim > 0 ? String(found.kirim) : f.service_price,
                            service_cost: found && found.chiqim > 0 ? String(found.chiqim) : f.service_cost,
                          }))
                        }}
                      >
                        <option value="">-- Xizmatni tanlang --</option>
                        {formData.service_type && !servicesList.some(s => s.name === formData.service_type) && (
                          <option value={formData.service_type}>{formData.service_type}</option>
                        )}
                        {servicesList.map(s => <option key={s.id} value={s.name}>{s.name} ({formatUzbekCurrency(s.kirim)})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label font-bold text-emerald-800">Kirim (Mijoz to'lovi - so'm) *</label>
                      <input
                        className="input font-bold font-mono text-emerald-700"
                        type="number"
                        min="0"
                        value={formData.service_price ?? formData.amount ?? ''}
                        onChange={e => setFormData(f => ({ ...f, service_price: e.target.value, amount: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="label font-bold text-rose-800">Chiqim (Tannarx / Davlat boji - so'm)</label>
                      <input
                        className="input font-bold font-mono text-rose-700"
                        type="number"
                        min="0"
                        value={formData.service_cost ?? '0'}
                        onChange={e => setFormData(f => ({ ...f, service_cost: e.target.value }))}
                      />
                    </div>
                    <div><label className="label">Email</label><input className="input" type="email" value={formData.email ?? ''} onChange={e => setFormData(f => ({ ...f, email: e.target.value }))} /></div>
                    <div><label className="label">Kompaniya</label><input className="input" value={formData.company ?? ''} onChange={e => setFormData(f => ({ ...f, company: e.target.value }))} /></div>
                    <div><label className="label">Status</label>
                      <select className="input" value={formData.status ?? 'active'} onChange={e => setFormData(f => ({ ...f, status: e.target.value }))}>
                        <option value="active">Faol</option><option value="inactive">Nofaol</option>
                        <option value="pending">Kutilmoqda</option><option value="expired">Muddati o'tgan</option>
                        <option value="blocked">Bloklangan</option>
                      </select>
                    </div>
                    <div><label className="label">Tugash vaqti</label><input className="input" type="datetime-local" value={formData.end_time ?? ''} onChange={e => setFormData(f => ({ ...f, end_time: e.target.value }))} /></div>
                    <div><label className="label">Mas'ul</label>
                      {isAdmin ? (
                        <select className="input" value={formData.assigned_to ?? ''} onChange={e => setFormData(f => ({ ...f, assigned_to: e.target.value }))}>
                          <option value="">Tanlanmagan</option>
                          {profiles?.map(p => <option key={p.id} value={p.id}>{p.full_name} ({p.role})</option>)}
                        </select>
                      ) : (
                        <input
                          className="input bg-neutral-100 text-neutral-600 cursor-not-allowed"
                          disabled
                          value={profiles?.find(p => p.id === formData.assigned_to)?.full_name || profile?.full_name || 'Menejer'}
                        />
                      )}
                    </div>
                    <div className="sm:col-span-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between flex-wrap gap-2 text-xs">
                      <span className="font-bold text-emerald-900">
                        Hisoblangan Sof Foyda: {formatUzbekCurrency(Math.max(0, (parseFloat(formData.service_price || formData.amount || '0') || 0) - (parseFloat(formData.service_cost || '0') || 0)))}
                      </span>
                      <span className="font-bold text-amber-800">
                        Menejer ulushi (40%): {formatUzbekCurrency(Math.round(Math.max(0, (parseFloat(formData.service_price || formData.amount || '0') || 0) - (parseFloat(formData.service_cost || '0') || 0)) * 0.40))}
                      </span>
                    </div>
                    <div className="sm:col-span-2"><label className="label">Izohlar</label><textarea className="input" rows={3} value={formData.notes ?? ''} onChange={e => setFormData(f => ({ ...f, notes: e.target.value }))} /></div>
                  </>
                ) : (
                  <>
                    {[
                      { icon: Briefcase, label: 'Xizmat turi', value: client.service_type || 'Belgilanmagan' },
                      { icon: Phone, label: 'Telefon', value: client.phone },
                      { icon: TrendingUp, label: 'Kirim (Mijoz to\'lovi)', value: formatUzbekCurrency(Number(client.service_price !== undefined ? client.service_price : (client.amount || 0))) },
                      { icon: TrendingDown, label: 'Chiqim (Tannarx / Boj)', value: Number(client.service_cost || 0) > 0 ? `-${formatUzbekCurrency(Number(client.service_cost))}` : '0 so\'m' },
                      { icon: DollarSign, label: 'Sof Foyda', value: formatUzbekCurrency(Math.max(0, Number(client.service_price !== undefined ? client.service_price : (client.amount || 0)) - Number(client.service_cost || 0))) },
                      { icon: Mail, label: 'Email', value: client.email || '-' },
                      { icon: Building2, label: 'Kompaniya', value: client.company || '-' },
                      { icon: User, label: "Mas'ul", value: client.manager_name || client.creator_name || (client.assigned_profile as any)?.full_name || (client.creator_profile as any)?.full_name || profiles?.find(p => p.id === client.assigned_to || p.id === client.created_by)?.full_name || '-' },
                      { icon: Calendar, label: 'Tugash vaqti', value: client.end_time ? (
                        (() => {
                          const endTime = new Date(client.end_time);
                          const now = new Date();
                          const startOfNow = startOfDay(now);
                          const startOfEnd = startOfDay(endTime);
                          const diffDays = Math.round((startOfEnd.getTime() - startOfNow.getTime()) / (1000 * 60 * 60 * 24));
                          
                          if (diffDays < 0) {
                            return (
                              <span className="inline-flex items-center gap-1 text-danger-600 font-semibold text-sm">
                                {format(endTime, 'dd.MM.yyyy HH:mm')} 
                                <span className="text-[10px] bg-danger-500 text-white px-1.5 py-0.5 rounded-full ml-1 font-normal">Muddati o'tgan</span>
                              </span>
                            );
                          } else if (diffDays <= 3) {
                            return (
                              <span className="inline-flex items-center gap-1 text-warning-600 font-semibold text-sm">
                                {format(endTime, 'dd.MM.yyyy HH:mm')} 
                                <span className="text-[10px] bg-warning-500 text-white px-1.5 py-0.5 rounded-full ml-1 font-normal">
                                  {diffDays === 0 ? 'Bugun' : `${diffDays} kunda`}
                                </span>
                              </span>
                            );
                          } else {
                            return (
                              <span className="text-success-600 font-semibold text-sm">
                                {format(endTime, 'dd.MM.yyyy HH:mm')}
                              </span>
                            );
                          }
                        })()
                      ) : '-' },
                    ].map(({ icon: Icon, label, value, mono }: { icon: any, label: string, value: any, mono?: boolean }) => (
                      <div key={label} className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center flex-shrink-0">
                          <Icon size={15} className="text-neutral-500" />
                        </div>
                        <div>
                          <p className="text-xs text-neutral-400">{label}</p>
                          <p className={clsx('text-sm font-medium text-neutral-800', mono && 'font-mono')}>{value}</p>
                        </div>
                      </div>
                    ))}
                    {client.notes && (
                      <div className="sm:col-span-2">
                        <p className="text-xs text-neutral-400 mb-1">Izohlar</p>
                        <p className="text-sm text-neutral-700 bg-neutral-50 rounded-lg p-3">{client.notes}</p>
                      </div>
                    )}

                    {/* Aviachipta ma'lumotlari kartasi */}
                    {client.flight_details && (client.flight_details.iata_route || client.flight_details.flight_date || client.flight_details.pnr) && (
                      <div className="sm:col-span-2 p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-sky-900 font-bold text-xs">
                            <div className="w-6 h-6 rounded-lg bg-sky-500 text-white flex items-center justify-center">
                              <Plane size={13} />
                            </div>
                            <span>Aviachipta & Reys Ma'lumotlari</span>
                          </div>
                          <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded">
                            Avia xizmati
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                          <div>
                            <span className="text-[10px] text-sky-700 block">IATA Yo'nalish</span>
                            <strong className="text-sky-950 font-mono text-sm">{client.flight_details.iata_route || '-'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-sky-700 block">Uchish sanasi</span>
                            <strong className="text-sky-950">{client.flight_details.flight_date || '-'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-sky-700 block">Aviakompaniya</span>
                            <strong className="text-sky-950">{client.flight_details.airline || '-'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-sky-700 block">PNR / Bron</span>
                            <strong className="text-sky-950 font-mono">{client.flight_details.pnr || '-'}</strong>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* SIM Karta ma'lumotlari kartasi */}
                    {client.sim_details && (client.sim_details.operator || client.sim_details.phone_number) && (
                      <div className="sm:col-span-2 p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-purple-900 font-bold text-xs">
                            <div className="w-6 h-6 rounded-lg bg-purple-500 text-white flex items-center justify-center">
                              <Smartphone size={13} />
                            </div>
                            <span>SIM Karta Ma'lumotlari</span>
                          </div>
                          <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                            Sim karta
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                          <div>
                            <span className="text-[10px] text-purple-700 block">Operator</span>
                            <strong className="text-purple-950">{client.sim_details.operator || '-'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-purple-700 block">SIM / Telefon raqami</span>
                            <strong className="text-purple-950 font-mono">{client.sim_details.phone_number || '-'}</strong>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* NOTES tab */}
          {activeTab === 'notes' && (
            <div className="card p-6">
              <div className="flex gap-3 mb-5">
                <textarea
                  className="input flex-1 resize-none"
                  rows={2}
                  placeholder="Izoh yozing..."
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                />
                <button
                  className="btn-primary btn-sm self-end"
                  onClick={onAddNote}
                  disabled={!noteText.trim() || addNote.isPending}
                >
                  <Plus size={14} />Qo'shish
                </button>
              </div>
              <div className="space-y-3">
                {!notes?.length && <EmptyState icon={<MessageSquare size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Izohlar qo'shilmagan" />}
                {notes?.map((note) => (
                  <div key={note.id} className="flex gap-3">
                    <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 text-xs font-bold flex-shrink-0 mt-0.5">
                      {(note.author as any)?.full_name?.charAt(0) ?? '?'}
                    </div>
                    <div className="flex-1 bg-neutral-50 rounded-xl p-3">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-semibold text-neutral-700">{(note.author as any)?.full_name}</span>
                        <span className="text-xs text-neutral-400">{formatDistanceToNow(new Date(note.created_at), { addSuffix: true })}</span>
                      </div>
                      <p className="text-sm text-neutral-700">{note.content}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FILES tab */}
          {activeTab === 'files' && (
            <div className="card p-6">
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm font-semibold text-neutral-700">Biriktirilgan fayllar</p>
                <div>
                  <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileUpload} />
                  {canUserManageClient(profile, client) && (
                    <button
                      className="btn-primary btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingFile}
                    >
                      {uploadingFile ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                      Fayl qo'shish
                    </button>
                  )}
                </div>
              </div>
              {!attachments?.length ? (
                <EmptyState icon={<Paperclip size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Mijoz uchun fayl biriktirilmagan" />
              ) : (
                <div className="space-y-2">
                  {attachments.map((att) => (
                    <div key={att.id} className="flex items-center gap-3 bg-neutral-50 rounded-xl px-4 py-3 border border-neutral-100 group">
                      <span className="text-lg flex-shrink-0">{getFileIcon(att.file_type)}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-neutral-800 truncate">{att.file_name}</p>
                        <p className="text-xs text-neutral-400">
                          {(att.uploader as any)?.full_name} · {format(new Date(att.created_at), 'dd.MM.yyyy')} · {formatFileSize(att.file_size)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button type="button" onClick={() => openStoredFile('client-files', att.storage_path, att.file_url)} className="p-1.5 rounded hover:bg-white text-neutral-400 hover:text-primary-500 transition-colors">
                          <ExternalLink size={13} />
                        </button>
                        <button type="button" onClick={() => downloadStoredFile('client-files', att.storage_path, att.file_name, att.file_url)} className="p-1.5 rounded hover:bg-white text-neutral-400 hover:text-primary-500 transition-colors">
                          <Download size={13} />
                        </button>
                        {canUserManageClient(profile, client) && (
                          <button className="p-1.5 rounded hover:bg-white text-neutral-400 hover:text-danger-500 transition-colors" onClick={() => setDeleteAttachTarget(att.id)}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PAYMENTS tab */}
          {activeTab === 'payments' && (
            <div className="card p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-sm font-semibold text-neutral-700">To'lovlar tarixi</p>
                  <p className="text-xs text-neutral-400 mt-0.5">Jami: <span className="font-semibold text-success-600">{formatCurrency(totalPayments)}</span></p>
                </div>
                {canUserManageClient(profile, client) && (
                  <button className="btn-primary btn-sm" onClick={() => setPaymentOpen(true)}>
                    <Plus size={13} />To'lov qo'shish
                  </button>
                )}
              </div>
              {!payments?.length ? (
                <EmptyState icon={<DollarSign size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="To'lovlar qo'shilmagan" />
              ) : (
                <div className="space-y-2">
                  {payments.map((pay) => (
                    <div key={pay.id} className="flex items-center gap-4 bg-neutral-50 rounded-xl px-4 py-3 border border-neutral-100 group">
                      <div className="w-8 h-8 rounded-lg bg-success-50 flex items-center justify-center flex-shrink-0">
                        <DollarSign size={15} className="text-success-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-neutral-900">{formatCurrency(pay.amount)}</p>
                          <span className="badge bg-neutral-100 text-neutral-500 text-xs">{PAYMENT_TYPE_LABELS[pay.payment_type]}</span>
                          {pay.payment_status === 'paid' ? (
                            <span className="badge bg-success-50 text-success-700 text-xs">To'landi</span>
                          ) : (
                            <span className="badge bg-warning-50 text-warning-700 text-xs">Kutilmoqda</span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-400 mt-0.5">
                          {format(new Date(pay.payment_date), 'dd.MM.yyyy HH:mm')}
                          {pay.description && ` · ${pay.description}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          className="p-1.5 rounded hover:bg-white text-emerald-600 hover:text-emerald-700 transition-colors"
                          onClick={() => {
                            setSelectedReceiptPayment(pay)
                            setReceiptOpen(true)
                          }}
                          title="Chekni chop etish"
                        >
                          <Printer size={14} />
                        </button>
                        {canUserManageClient(profile, client) && (
                          <button
                            className="p-1.5 rounded hover:bg-white text-neutral-400 hover:text-danger-500 transition-colors opacity-0 group-hover:opacity-100"
                            onClick={() => setDeletePayTarget(pay.id)}
                            title="To'lovni o'chirish"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">Ma'lumot</h2>
            <div className="space-y-3">
              {[
                { label: 'Yaratilgan', value: format(new Date(client.created_at), 'dd.MM.yyyy') },
                { label: 'Yangilangan', value: format(new Date(client.updated_at), 'dd.MM.yyyy') },
                { label: "Qo'shgan", value: (client.creator_profile as any)?.full_name || '-' },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center">
                  <span className="text-xs text-neutral-500">{label}</span>
                  <span className="text-xs font-medium text-neutral-700">{value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Client Portal Activation */}
          <div className="card p-5">
            <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">Mijoz Portali</h2>
            <ClientPortalActivation clientId={client.id} clientName={`${client.first_name} ${client.last_name}`} />
          </div>
        </div>
      </div>

      {/* Add Payment Modal */}
      <Modal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="To'lov qo'shish"
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPaymentOpen(false)}>{t('cancel')}</button>
            <button className="btn-primary" onClick={() => onAddPayment(false)} disabled={!paymentForm.amount || createPayment.isPending}>
              {createPayment.isPending && <Loader2 size={13} className="animate-spin" />}
              Saqlash
            </button>
            <button className="btn-success" onClick={() => onAddPayment(true)} disabled={!paymentForm.amount || createPayment.isPending}>
              {createPayment.isPending && <Loader2 size={13} className="animate-spin" />}
              To'landi
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Payment status toggle */}
          <div>
            <label className="label">To'lov holati *</label>
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => setPaymentForm(f => ({ ...f, payment_status: 'paid' }))}
                className={clsx(
                  'flex-1 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all',
                  paymentForm.payment_status === 'paid'
                    ? 'border-success-500 bg-success-50 text-success-700'
                    : 'border-neutral-200 text-neutral-500 hover:border-neutral-300'
                )}
              >
                To'landi
              </button>
              <button
                type="button"
                onClick={() => setPaymentForm(f => ({ ...f, payment_status: 'pending' }))}
                className={clsx(
                  'flex-1 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all',
                  paymentForm.payment_status === 'pending'
                    ? 'border-warning-500 bg-warning-50 text-warning-700'
                    : 'border-neutral-200 text-neutral-500 hover:border-neutral-300'
                )}
              >
                Kutilmoqda
              </button>
            </div>
            <p className="text-xs text-neutral-400 mt-1.5">
              {paymentForm.payment_status === 'paid'
                ? 'Kunlik tushumlarga qo\'shiladi'
                : 'Tushumlarga qo\'shilmaydi, kutilayotgan holat'}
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
              onChange={e => {
                const raw = e.target.value.replace(/[^0-9]/g, '')
                const display = raw ? raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''
                setPaymentForm(f => ({ ...f, amount: raw, amountDisplay: display }))
              }}
            />
          </div>
          <div>
            <label className="label">To'lov turi</label>
            <select className="input" value={paymentForm.payment_type} onChange={e => setPaymentForm(f => ({ ...f, payment_type: e.target.value as PaymentType }))}>
              <option value="cash">Naqd pul</option>
              <option value="card">Bank kartasi</option>
              <option value="transfer">Bank o'tkazma</option>
              <option value="other">Boshqa</option>
            </select>
          </div>
          <div>
            <label className="label">Sana va vaqt</label>
            <input className="input" type="datetime-local" value={paymentForm.payment_date} onChange={e => setPaymentForm(f => ({ ...f, payment_date: e.target.value }))} />
          </div>
          <div>
            <label className="label">Tavsif (ixtiyoriy)</label>
            <input className="input" value={paymentForm.description} onChange={e => setPaymentForm(f => ({ ...f, description: e.target.value }))} />
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={onDelete} loading={deleteClient.isPending} message={`"${client.first_name} ${client.last_name}" mijozini o'chirmoqchimisiz?`} />
      <ConfirmDialog open={!!deleteAttachTarget} onClose={() => setDeleteAttachTarget(null)} onConfirm={() => deleteAttachTarget && deleteAttachment.mutate({ id: deleteAttachTarget, clientId: id! })} loading={deleteAttachment.isPending} message="Bu faylni o'chirmoqchimisiz?" />
      <ConfirmDialog open={!!deletePayTarget} onClose={() => setDeletePayTarget(null)} onConfirm={() => deletePayTarget && deletePayment.mutate(deletePayTarget)} loading={deletePayment.isPending} message="Bu to'lovni o'chirmoqchimisiz?" />

      {/* Printable Receipt Modal */}
      <ReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        client={client}
        payment={selectedReceiptPayment}
        cashierName={client?.cashier_profile?.full_name || profile?.full_name || 'Kassir'}
        amount={selectedReceiptPayment?.amount || client?.amount || client?.service_price || 0}
      />

      {/* Edit Client (Kirim & Chiqim) Full Modal */}
      <EditClientModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        client={client}
        onSaved={() => {
          refetch()
        }}
      />
    </div>
  )
}
