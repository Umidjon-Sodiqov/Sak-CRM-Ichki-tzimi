import { useMemo, useState, useEffect } from 'react'
import {
  Wallet,
  Plus,
  FileText,
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react'
import type { ManagerPayout, PayoutType, PaymentType } from '../../types'
import { formatUzDateTime } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'

interface PaymentsAndAdvancesTableProps {
  payouts: ManagerPayout[]
  totalPaid: number
  unpaidBalance: number
  canManagePayouts: boolean
  onCreatePayout: () => void
  onViewReceipt: (payout: ManagerPayout) => void
  isLoading?: boolean
}

const PAGE_SIZE = 10

export default function PaymentsAndAdvancesTable({
  payouts,
  totalPaid,
  unpaidBalance,
  canManagePayouts,
  onCreatePayout,
  onViewReceipt,
  isLoading = false,
}: PaymentsAndAdvancesTableProps) {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | PayoutType>('all')
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentType>('all')
  const [page, setPage] = useState(1)

  const filteredPayouts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return payouts.filter((p) => {
      if (typeFilter !== 'all' && p.payout_type !== typeFilter) return false
      if (methodFilter !== 'all' && p.payment_method !== methodFilter) return false
      if (!q) return true
      return (
        p.receipt_number?.toLowerCase().includes(q) ||
        p.notes?.toLowerCase().includes(q) ||
        p.created_by_name?.toLowerCase().includes(q) ||
        p.date?.toLowerCase().includes(q)
      )
    })
  }, [payouts, search, typeFilter, methodFilter])

  useEffect(() => {
    setPage(1)
  }, [search, typeFilter, methodFilter])

  const totalPages = Math.max(1, Math.ceil(filteredPayouts.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredPayouts.slice(start, start + PAGE_SIZE)
  }, [filteredPayouts, safePage])

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] p-5 space-y-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-11 rounded-xl bg-[#F4F6FC] animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <div className="bg-white rounded-[16px] border border-[#E7EAF3] shadow-[0_2px_10px_-3px_rgba(21,26,53,0.05)] overflow-hidden">
      {/* Header & Filters */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#E7EAF3] bg-[#FAFBFD] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative w-full sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78819B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Akt №, izoh yoki kassir..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E7EAF3] bg-white text-xs text-[#151A35] placeholder:text-[#78819B] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            aria-label="Tranzaksiya turi"
            className="h-9 px-3 rounded-xl border border-[#E7EAF3] bg-white text-xs font-bold text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
          >
            <option value="all">Barcha turlar</option>
            <option value="commission">Ulush (40%)</option>
            <option value="advance">Avans</option>
            <option value="monthly">Oylik hisob</option>
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as any)}
            aria-label="To'lov usuli"
            className="h-9 px-3 rounded-xl border border-[#E7EAF3] bg-white text-xs font-bold text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
          >
            <option value="all">Barcha usullar</option>
            <option value="cash">Naqd</option>
            <option value="card">Karta</option>
            <option value="transfer">Bank o&apos;tkazmasi</option>
          </select>
        </div>

        {canManagePayouts && (
          <button
            type="button"
            onClick={onCreatePayout}
            className="self-start lg:self-auto px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] hover:from-[#534AE8] hover:to-[#7C4DFF] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm shadow-[#635BFF]/20 transition-all active:scale-[0.98]"
          >
            <Plus size={14} />
            <span>Yangi To&apos;lov Berish</span>
          </button>
        )}
      </div>

      {filteredPayouts.length === 0 ? (
        <div className="p-10 text-center">
          <Wallet size={34} className="mx-auto text-[#CBD5E1] mb-2.5" />
          <p className="text-sm font-bold text-[#151A35]">Hozircha kassa to&apos;lovlari yo&apos;q</p>
          <p className="text-xs text-[#78819B] mt-1 max-w-md mx-auto">
            Menejerga kassadan avans yoki hisoblangan 40% ulush berilganda bu yerda to&apos;lov akti bilan saqlanadi.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto max-h-[440px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_#E7EAF3]">
                <tr className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">
                  <th className="py-3 px-4">Tranzaksiya ID</th>
                  <th className="py-3 px-3">Sana &amp; Vaqt</th>
                  <th className="py-3 px-3 text-right">To&apos;lov summasi</th>
                  <th className="py-3 px-3">Tranzaksiya turi</th>
                  <th className="py-3 px-3 text-center">To&apos;lov usuli</th>
                  <th className="py-3 px-3">Tavsif</th>
                  <th className="py-3 px-3 text-center">To&apos;lov holati</th>
                  <th className="py-3 px-4 text-center">Akt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] font-medium">
                {paginated.map((p) => {
                  const typeLabel =
                    p.payout_type === 'advance'
                      ? 'Avans'
                      : p.payout_type === 'monthly'
                      ? 'Oylik'
                      : 'Ulush (40%)'

                  const typeClass =
                    p.payout_type === 'advance'
                      ? 'bg-[#F59E0B]/[0.12] text-[#B45309]'
                      : p.payout_type === 'monthly'
                      ? 'bg-[#3B82F6]/[0.12] text-[#1D4ED8]'
                      : 'bg-[#10B981]/[0.12] text-[#047857]'

                  const methodLabel =
                    p.payment_method === 'cash'
                      ? 'Naqd pul'
                      : p.payment_method === 'card'
                      ? 'Karta'
                      : "Bank o'tkazmasi"

                  return (
                    <tr key={p.id} className="hover:bg-[#FAFBFD] transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#635BFF] whitespace-nowrap">
                        #{p.receipt_number || p.id.slice(0, 8)}
                      </td>
                      <td className="py-3 px-3 text-[#78819B] whitespace-nowrap font-mono text-[11px] tabular-nums">
                        {formatUzDateTime(p.created_at) || p.date}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap font-black text-[#151A35] text-sm tabular-nums">
                        {formatUzbekCurrency(p.amount)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={clsx('px-2.5 py-0.5 rounded-md text-[11px] font-bold', typeClass)}>
                          {typeLabel}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap text-[#151A35]">
                        {methodLabel}
                      </td>
                      <td className="py-3 px-3 max-w-[220px]">
                        <div className="truncate text-[#151A35]">
                          {p.notes || `${p.created_by_name || 'Kassir'} tomonidan`}
                        </div>
                        <div className="text-[10px] text-[#78819B]">
                          Mas&apos;ul: {p.created_by_name || 'Kassir'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#10B981]/[0.12] text-[#047857] border border-[#10B981]/25">
                          <CheckCircle2 size={11} />
                          <span>To&apos;landi</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(p)}
                          className="px-2.5 py-1 rounded-lg bg-[#F4F6FC] hover:bg-[#635BFF]/10 text-[#151A35] hover:text-[#635BFF] text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                          title="Aktni ko'rish va chop etish"
                        >
                          <FileText size={12} />
                          <span>Akt</span>
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8FAFC] font-extrabold text-xs text-[#151A35] border-t-2 border-[#E7EAF3] tabular-nums">
                  <td colSpan={2} className="py-3 px-4">
                    JAMI BERILGAN SUMMA:
                  </td>
                  <td className="py-3 px-3 text-right text-[#10B981] font-black text-sm">
                    {formatUzbekCurrency(totalPaid)}
                  </td>
                  <td colSpan={5} className="py-3 px-4 text-right text-[#F59E0B]">
                    To&apos;lanishi kerak bo&apos;lgan qoldiq: {formatUzbekCurrency(unpaidBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 sm:px-5 py-3 border-t border-[#E7EAF3] flex items-center justify-between text-xs bg-white">
              <span className="text-[#78819B] tabular-nums">
                Sahifa <strong className="text-[#151A35]">{safePage}</strong> / {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-[#E7EAF3] text-[#151A35] disabled:opacity-40 hover:bg-[#F4F6FC]"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-[#E7EAF3] text-[#151A35] disabled:opacity-40 hover:bg-[#F4F6FC]"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
