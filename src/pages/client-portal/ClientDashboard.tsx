import { useNavigate } from 'react-router-dom'
import { Clock, CreditCard, FileText, User, AlertCircle } from 'lucide-react'
import { useClientAuth } from '../../contexts/ClientAuthContext'
import { useQuery } from '@tanstack/react-query'
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { differenceInDays } from 'date-fns'
import { toSafeDate, safeFormatDate } from '../../lib/dateUtils'
import clsx from 'clsx'
import { EmptyState } from '../../components/ui/States'
import { openStoredFile } from '../../lib/storage'

function formatCurrency(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} mlrd so'm`
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} mln so'm`
  return new Intl.NumberFormat('uz-UZ').format(amount) + " so'm"
}

export default function ClientDashboard() {
  const { clientUser } = useClientAuth()
  const navigate = useNavigate()

  // Fetch client data
  const { data: client } = useQuery({
    queryKey: ['client-portal-profile', clientUser?.client_id],
    queryFn: async () => {
      if (!clientUser?.client_id) return null
      try {
        const snap = await getDoc(doc(db, 'clients', clientUser.client_id))
        if (snap.exists()) {
          return { id: snap.id, ...snap.data() } as any
        }
      } catch (e) {}
      const local = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      return local.find((c: any) => c.id === clientUser.client_id) || null
    },
    enabled: !!clientUser?.client_id,
  })

  // Fetch payments
  const { data: payments } = useQuery({
    queryKey: ['client-portal-payments', clientUser?.client_id],
    queryFn: async () => {
      if (!clientUser?.client_id) return []
      try {
        const snap = await getDocs(query(collection(db, 'payments'), where('client_id', '==', clientUser.client_id)))
        return snap.docs.map((d) => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        const local = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
        return local.filter((p: any) => p.client_id === clientUser.client_id)
      }
    },
    enabled: !!clientUser?.client_id,
  })

  // Fetch files
  const { data: attachments } = useQuery({
    queryKey: ['client-portal-attachments', clientUser?.client_id],
    queryFn: async () => {
      if (!clientUser?.client_id) return []
      try {
        const snap = await getDocs(query(collection(db, 'client_attachments'), where('client_id', '==', clientUser.client_id)))
        return snap.docs.map((d) => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        return JSON.parse(localStorage.getItem(`crm_attachments_${clientUser.client_id}`) || '[]')
      }
    },
    enabled: !!clientUser?.client_id,
  })

  const totalPayments = payments?.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0) ?? 0
  const parsedEndDate = toSafeDate(client?.end_time)
  const daysLeft = parsedEndDate ? differenceInDays(parsedEndDate, new Date()) : null

  const statusColors: Record<string, string> = {
    active: 'bg-success-100 text-success-700',
    inactive: 'bg-neutral-100 text-neutral-700',
    pending: 'bg-warning-50 text-warning-700',
    expired: 'bg-danger-100 text-danger-700',
    blocked: 'bg-danger-100 text-danger-700',
  }

  const statusLabels: Record<string, string> = {
    active: 'Faol',
    inactive: 'Nofaol',
    pending: "Kutilmoqda",
    expired: "Muddati o'tgan",
    blocked: 'Bloklangan',
  }

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div className="card p-5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-primary-100 rounded-xl flex items-center justify-center flex-shrink-0">
            <User size={24} className="text-primary-600" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold text-neutral-900">
                Xush kelibsiz, {clientUser?.client_name || client?.first_name || 'Mijoz'}!
              </h1>
              {client?.status && (
                <span className={clsx('badge text-xs', statusColors[client.status])}>
                  {statusLabels[client.status] || client.status}
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 mt-1">
              Bu yerda xizmatingiz holati, to'lovlar va biriktirilgan fayllarni ko'rishingiz mumkin.
            </p>
          </div>
        </div>
      </div>

      {/* Expiry alert */}
      {daysLeft !== null && daysLeft <= 7 && daysLeft >= 0 && (
        <div className="card p-4 bg-warning-50 border-warning-200 flex items-center gap-3">
          <AlertCircle size={20} className="text-warning-600 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-warning-800">
              Xizmat muddati yaqinlashmoqda!
            </p>
            <p className="text-xs text-warning-600 mt-0.5">
              Xizmatingiz {daysLeft === 0 ? "bugun tugaydi" : `${daysLeft} kundan keyin tugaydi`}. Muddati: {safeFormatDate(client.end_time, 'dd.MM.yyyy', '—')}
            </p>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center">
              <Clock size={20} className="text-primary-600" />
            </div>
            <div>
              <p className="text-xs text-neutral-400">Xizmat muddati</p>
              <p className="text-sm font-semibold text-neutral-800 mt-0.5">
                {safeFormatDate(client?.end_time, 'dd.MM.yyyy', '—')}
              </p>
              {daysLeft !== null && (
                <p className={clsx('text-xs mt-0.5', daysLeft < 0 ? 'text-danger-500 font-medium' : daysLeft <= 7 ? 'text-warning-600 font-medium' : 'text-neutral-400')}>
                  {daysLeft < 0 ? `${Math.abs(daysLeft)} kun o'tdi` : `${daysLeft} kun qoldi`}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-success-50 flex items-center justify-center">
              <CreditCard size={20} className="text-success-600" />
            </div>
            <div>
              <p className="text-xs text-neutral-400">Jami to'langan</p>
              <p className="text-sm font-semibold text-neutral-800 mt-0.5">
                {formatCurrency(totalPayments)}
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">
                {payments?.length ?? 0} ta to'lov
              </p>
            </div>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-secondary-50 flex items-center justify-center">
              <FileText size={20} className="text-secondary-600" />
            </div>
            <div>
              <p className="text-xs text-neutral-400">Fayllar</p>
              <p className="text-sm font-semibold text-neutral-800 mt-0.5">
                {attachments?.length ?? 0} ta fayl
              </p>
              <button
                onClick={() => navigate('/portal/files')}
                className="text-xs text-primary-600 hover:underline mt-0.5 block"
              >
                Barchasini ko'rish →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Service Info */}
      <div className="card p-6">
        <h2 className="text-sm font-semibold text-neutral-700 mb-4">Xizmat ma'lumotlari</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <p className="text-xs text-neutral-400">Xizmat turi</p>
            <p className="text-sm font-medium text-neutral-800 mt-0.5">{client?.service_type || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-400">Kompaniya</p>
            <p className="text-sm font-medium text-neutral-800 mt-0.5">{client?.company || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-400">Telefon</p>
            <p className="text-sm font-medium text-neutral-800 mt-0.5">{client?.phone || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-400">Boshlanish sanasi</p>
            <p className="text-sm font-medium text-neutral-800 mt-0.5">
              {safeFormatDate(client?.start_time, 'dd.MM.yyyy', '—')}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-400">Tugash sanasi</p>
            <p className="text-sm font-medium text-neutral-800 mt-0.5">
              {safeFormatDate(client?.end_time, 'dd.MM.yyyy', '—')}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-400">Shartnoma summasi</p>
            <p className="text-sm font-medium text-neutral-800 mt-0.5">
              {client?.amount ? formatCurrency(client.amount) : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Recent Payments & Files */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent payments */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">Oxirgi to'lovlar</h2>
            <button
              onClick={() => navigate('/portal/payments')}
              className="text-xs text-primary-600 hover:underline"
            >
              Barchasi →
            </button>
          </div>
          {!payments?.length ? (
            <div className="p-5">
              <EmptyState title="To'lovlar yo'q" description="Hali to'lovlar qayd etilmagan" />
            </div>
          ) : (
            <div className="divide-y divide-neutral-50">
              {payments.map((pay: any) => (
                <div key={pay.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium text-neutral-800">{formatCurrency(pay.amount)}</p>
                    <p className="text-xs text-neutral-400">
                      {safeFormatDate(pay.payment_date, 'dd.MM.yyyy HH:mm', '—')}
                    </p>
                  </div>
                  <span className="badge bg-success-50 text-success-700 text-xs">
                    {pay.payment_type}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent files */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">Oxirgi fayllar</h2>
            <button
              onClick={() => navigate('/portal/files')}
              className="text-xs text-primary-600 hover:underline"
            >
              Barchasi →
            </button>
          </div>
          {!attachments?.length ? (
            <div className="p-5">
              <EmptyState title="Fayllar yo'q" description="Biriktirilgan fayllar mavjud emas" />
            </div>
          ) : (
            <div className="divide-y divide-neutral-50">
              {attachments.map((att: any) => (
                <div key={att.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText size={16} className="text-neutral-400 flex-shrink-0" />
                    <span className="truncate text-neutral-700">{att.file_name}</span>
                  </div>
                  <button
                    onClick={() => openStoredFile('client-files', att.storage_path, att.file_url)}
                    className="text-xs text-primary-600 hover:underline ml-2 flex-shrink-0"
                  >
                    Ochish
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
