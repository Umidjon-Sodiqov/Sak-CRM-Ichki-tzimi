import { useState, useEffect, useMemo } from 'react'
import {
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Printer,
  MoreHorizontal,
  Eye,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import { safeFormatDate } from '../../lib/dateUtils'
import { TableSkeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/States'
import clsx from 'clsx'
import type { Client } from '../../types'
import type { PaymentFilterTab } from './PaymentFilters'

interface TransactionsTableProps {
  clients: Client[]
  isLoading: boolean
  filterTab: PaymentFilterTab
  isSuperAdmin?: boolean
  getManager: (client: Client) => { name: string; phone: string | null }
  onConfirmPayment: (client: Client) => void
  onPrintReceipt: (client: Client) => void
  onViewClient: (clientId: string) => void
}

const AVATAR_TONES = [
  'bg-indigo-50 text-[#635BFF] border-indigo-100',
  'bg-blue-50 text-blue-600 border-blue-100',
  'bg-emerald-50 text-emerald-600 border-emerald-100',
  'bg-violet-50 text-violet-600 border-violet-100',
  'bg-amber-50 text-amber-700 border-amber-100',
]

export default function TransactionsTable({
  clients,
  isLoading,
  filterTab,
  isSuperAdmin = false,
  getManager,
  onConfirmPayment,
  onPrintReceipt,
  onViewClient,
}: TransactionsTableProps) {
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)

  useEffect(() => {
    setCurrentPage(1)
  }, [clients.length, filterTab, pageSize])

  const totalItems = clients.length
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const paginatedClients = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return clients.slice(start, start + pageSize)
  }, [clients, currentPage, pageSize])

  const visiblePages = useMemo(() => {
    const pages: number[] = []
    const start = Math.max(1, currentPage - 2)
    const end = Math.min(totalPages, start + 4)
    for (let p = start; p <= end; p++) pages.push(p)
    return pages
  }, [currentPage, totalPages])

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] overflow-hidden">
      {isLoading ? (
        <div className="p-4">
          <TableSkeleton rows={6} cols={7} />
        </div>
      ) : !clients.length ? (
        <div className="py-10">
          <EmptyState
            icon={<CheckCircle2 size={32} className="text-[#10B981]" />}
            title={filterTab === 'pending' ? "Kutilayotgan arizalar yo'q" : 'Arizalar topilmadi'}
            description={
              filterTab === 'pending'
                ? "Barcha bugungi arizalar to'lovi tasdiqlangan. Yangi ariza qo'shilishi bilan bu yerda ko'rinadi."
                : "Tanlangan filtr yoki qidiruv bo'yicha ma'lumot topilmadi."
            }
          />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F8FAFD] dark:bg-[#09101F] border-b border-[#E7EAF3] dark:border-slate-800">
                <tr className="text-[11px] font-bold uppercase tracking-wider text-[#78819B]">
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">MENEJER</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">MIJOZ (F.I.O &amp; TEL)</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap">XIZMAT TURI</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">KIRIM (TO&apos;LOV)</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">CHIQIM</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">FOYDA</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">STATUS</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">VAQT</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">AMALLAR</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#EFF2F9] dark:divide-slate-800/80 font-medium">
                {paginatedClients.map((client, idx) => {
                  const isPending =
                    client.status === 'pending' || client.payment_status === 'pending'
                  const price = Math.max(0, Number(client.service_price || client.amount || 0))
                  const cost = Math.max(0, Number(client.service_cost || 0))
                  const profit = price - cost
                  const mgr = getManager(client)
                  const avatarTone = AVATAR_TONES[(mgr.name.charCodeAt(0) + idx) % AVATAR_TONES.length]
                  const timeStr = safeFormatDate(
                    client.cashier_confirmed_at || client.created_at,
                    'HH:mm',
                    '—'
                  )
                  const clientFullName = `${client.first_name || ''} ${client.last_name || ''}`.trim() || 'Mijoz'

                  return (
                    <tr
                      key={client.id}
                      className={clsx(
                        'transition-colors duration-150 group',
                        isPending
                          ? 'hover:bg-[#F7F6FF] dark:hover:bg-indigo-950/20'
                          : 'hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40'
                      )}
                    >
                      {/* 1. MENEJER */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={clsx(
                              'w-7 h-7 rounded-full border flex items-center justify-center font-bold text-[11px] shrink-0',
                              avatarTone
                            )}
                          >
                            {mgr.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-[#151A35] dark:text-white truncate max-w-[160px]">
                              {mgr.name}
                            </p>
                            {mgr.phone && (
                              <p className="text-[10.5px] text-[#78819B] font-mono leading-tight">
                                {mgr.phone}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 2. MIJOZ (F.I.O & TEL) */}
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onViewClient(client.id)}
                          className="text-left hover:text-[#635BFF] transition-colors cursor-pointer"
                        >
                          <p className="font-semibold text-[#151A35] dark:text-slate-100 truncate max-w-[180px]">
                            {clientFullName}
                          </p>
                          {client.phone && (
                            <p className="text-[11px] text-[#78819B] font-mono mt-0.5">
                              {client.phone}
                            </p>
                          )}
                        </button>
                      </td>

                      {/* 3. XIZMAT TURI */}
                      <td className="py-3 px-4">
                        <span className="text-[#151A35] dark:text-slate-200 font-medium block truncate max-w-[230px]">
                          {client.service_type || 'Standart xizmat'}
                        </span>
                      </td>

                      {/* 4. KIRIM (TO'LOV) */}
                      <td className="py-3 px-4 text-right font-extrabold text-[#151A35] dark:text-white tabular-nums whitespace-nowrap">
                        {formatUzbekCurrency(price)}
                      </td>

                      {/* 5. CHIQIM */}
                      <td className="py-3 px-4 text-right font-semibold text-[#EF4444] tabular-nums whitespace-nowrap">
                        {cost > 0 ? `-${formatUzbekCurrency(cost)}` : '—'}
                      </td>

                      {/* 6. FOYDA */}
                      <td className="py-3 px-4 text-right font-bold text-[#10B981] tabular-nums whitespace-nowrap">
                        {profit >= 0 ? `+${formatUzbekCurrency(profit)}` : `-${formatUzbekCurrency(Math.abs(profit))}`}
                      </td>

                      {/* 7. STATUS */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]">
                            <Clock size={11} />
                            <span>Kutilmoqda</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]">
                            <CheckCircle2 size={11} />
                            <span>To&apos;langan</span>
                          </span>
                        )}
                      </td>

                      {/* 8. VAQT */}
                      <td className="py-3 px-4 text-center text-[#78819B] font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {timeStr}
                      </td>

                      {/* 9. AMALLAR */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5 relative">
                          {isPending ? (
                            isSuperAdmin ? (
                              <button
                                type="button"
                                onClick={() => onConfirmPayment(client)}
                                className="px-3.5 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer active:scale-[0.98]"
                              >
                                <Check size={14} strokeWidth={2.5} />
                                <span>To&apos;lovni tasdiqlash</span>
                              </button>
                            ) : (
                              <span
                                className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40 text-[11px] font-semibold inline-flex items-center gap-1.5"
                                title="To'lovni faqat Super Admin tasdiqlaydi"
                              >
                                <Lock size={12} />
                                <span>Super Admin kutilmoqda</span>
                              </span>
                            )
                          ) : (
                            <button
                              type="button"
                              onClick={() => onPrintReceipt(client)}
                              className="px-3 py-1.5 rounded-xl bg-[#F4F6FC] hover:bg-[#E7EAF3] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#151A35] dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              title="Chekni qayta chop etish"
                            >
                              <Printer size={13} />
                              <span>Chek</span>
                            </button>
                          )}

                          {/* Three-dot menu */}
                          <button
                            type="button"
                            onClick={() => setOpenMenuId(openMenuId === client.id ? null : client.id)}
                            className="w-8 h-8 rounded-lg text-[#78819B] hover:text-[#151A35] hover:bg-[#F4F6FC] dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                            aria-label="Qo'shimcha amallar"
                          >
                            <MoreHorizontal size={16} />
                          </button>

                          {openMenuId === client.id && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setOpenMenuId(null)}
                              />
                              <div className="absolute right-0 top-full mt-1 w-48 rounded-xl bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-700 shadow-xl py-1 z-40 text-left">
                                {isPending && isSuperAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null)
                                      onConfirmPayment(client)
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-semibold text-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-500/10 flex items-center gap-2 cursor-pointer"
                                  >
                                    <CheckCircle2 size={14} />
                                    <span>To&apos;lovni tasdiqlash</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    onPrintReceipt(client)
                                  }}
                                  className="w-full px-3.5 py-2 text-xs font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                >
                                  <Printer size={14} className="text-[#78819B]" />
                                  <span>Chekni chop etish</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    onViewClient(client.id)
                                  }}
                                  className="w-full px-3.5 py-2 text-xs font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                >
                                  <Eye size={14} className="text-[#635BFF]" />
                                  <span>Mijoz kartasi</span>
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-[#E7EAF3] dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#09101F] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#78819B]">
            <div className="tabular-nums">
              Jami: <strong className="text-[#151A35] dark:text-white">{totalItems} ta</strong> tranzaksiya
              {totalItems > 0 && (
                <span className="ml-2">
                  ({(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, totalItems)})
                </span>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="w-8 h-8 rounded-lg border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-[#0D1527] flex items-center justify-center hover:border-[#635BFF] disabled:opacity-40 cursor-pointer"
                  aria-label="Oldingi sahifa"
                >
                  <ChevronLeft size={14} />
                </button>
                {visiblePages.map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={clsx(
                      'w-8 h-8 rounded-lg text-xs font-bold tabular-nums transition-all cursor-pointer',
                      currentPage === page
                        ? 'bg-[#635BFF] text-white shadow-xs'
                        : 'border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-slate-200 hover:border-[#635BFF]/50'
                    )}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="w-8 h-8 rounded-lg border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-[#0D1527] flex items-center justify-center hover:border-[#635BFF] disabled:opacity-40 cursor-pointer"
                  aria-label="Keyingi sahifa"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span>Har sahifada:</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-[#0D1527] text-xs font-bold text-[#151A35] dark:text-white cursor-pointer"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
