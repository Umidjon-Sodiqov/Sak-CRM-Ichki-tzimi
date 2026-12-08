import { useClientAuth } from '../../contexts/ClientAuthContext'
import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { safeFormatDate } from '../../lib/dateUtils'
import { CreditCard, DollarSign } from 'lucide-react'
import type { PaymentType } from '../../types'
import { EmptyState } from '../../components/ui/States'

const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  cash: 'Naqd',
  card: 'Karta',
  transfer: "O'tkazma",
  other: 'Boshqa',
}

function formatCurrency(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} mlrd so'm`
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} mln so'm`
  return new Intl.NumberFormat('uz-UZ').format(amount) + " so'm"
}

export default function ClientPaymentsPage() {
  const { clientUser } = useClientAuth()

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

  const totalPayments = payments?.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0) ?? 0

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-neutral-900">To'lovlar</h1>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5 bg-gradient-to-br from-success-500 to-success-600">
          <p className="text-sm text-success-100">Jami to'lovlar</p>
          <p className="text-2xl font-bold text-white mt-1">{formatCurrency(totalPayments)}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-neutral-500">To'lovlar soni</p>
          <p className="text-2xl font-bold text-neutral-900 mt-1">{payments?.length ?? 0}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-neutral-500">O'rtacha to'lov</p>
          <p className="text-2xl font-bold text-neutral-900 mt-1">
            {payments?.length ? formatCurrency(totalPayments / payments.length) : '—'}
          </p>
        </div>
      </div>

      {/* Payments list */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100">
          <h2 className="text-sm font-semibold text-neutral-800">To'lovlar tarixi</h2>
        </div>
        {!payments?.length ? (
          <EmptyState icon={<CreditCard size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="To'lovlar tarixi mavjud emas" />
        ) : (
          <div className="divide-y divide-neutral-50">
            {payments.map((pay: any) => (
              <div key={pay.id} className="flex items-center gap-4 px-5 py-4">
                <div className="w-10 h-10 rounded-xl bg-success-50 flex items-center justify-center flex-shrink-0">
                  <DollarSign size={18} className="text-success-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-base font-bold text-neutral-900">{formatCurrency(pay.amount)}</p>
                    <span className="badge bg-neutral-100 text-neutral-600 text-xs">
                      {PAYMENT_TYPE_LABELS[pay.payment_type as PaymentType] || pay.payment_type}
                    </span>
                  </div>
                  <p className="text-sm text-neutral-500 mt-0.5">
                    {safeFormatDate(pay.payment_date, 'dd MMMM yyyy, HH:mm', '-')}
                  </p>
                  {pay.description && (
                    <p className="text-xs text-neutral-400 mt-1">{pay.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
