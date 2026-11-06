import React, { useRef } from 'react'
import { Printer, X, Download, User, CheckCircle2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { formatUzbekCurrency } from '../../lib/services'
import type { ManagerPayout } from '../../types'

interface PayoutReceiptModalProps {
  open: boolean
  onClose: () => void
  payout: ManagerPayout | null
}

export default function PayoutReceiptModal({ open, onClose, payout }: PayoutReceiptModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null)

  if (!payout) return null

  const handlePrint = () => {
    window.print()
  }

  const payoutTypeLabel =
    payout.payout_type === 'advance'
      ? 'Avans to\'lovi'
      : payout.payout_type === 'monthly'
      ? 'Oylik to\'liq hisob'
      : '40% Ulush to\'lovi'

  return (
    <Modal open={open} onClose={onClose} title="Menejer Ulushini To'lash Akti (Kvitansiya)" size="md">
      <div className="space-y-4">
        {/* Printable Voucher */}
        <div
          ref={receiptRef}
          className="p-6 bg-white border border-neutral-300 rounded-2xl space-y-4 text-neutral-900 print:border-none print:p-0 print:m-0"
        >
          {/* Header */}
          <div className="text-center pb-3 border-b-2 border-neutral-900 space-y-1">
            <h2 className="text-base font-black uppercase tracking-wider">
              MENEJER ULUSHINI TO'LASH AKTI
            </h2>
            <p className="text-xs text-neutral-500 font-mono">№ {payout.receipt_number || 'PO-001'}</p>
            <p className="text-[11px] text-neutral-400">Sana: {payout.date}</p>
          </div>

          {/* Details Table */}
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">Menejer (F.I.SH):</span>
              <span className="font-bold text-sm text-neutral-900">{payout.manager_name}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">To'lov maqsadi:</span>
              <span className="font-bold text-emerald-800">{payoutTypeLabel}</span>
            </div>
            {payout.period && (
              <div className="flex justify-between py-1 border-b border-neutral-100">
                <span className="text-neutral-500">Davr:</span>
                <span className="font-bold">{payout.period}</span>
              </div>
            )}
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">To'lov shakli:</span>
              <span className="font-bold font-mono">
                {payout.payment_method === 'cash' ? '💵 Naqd pul (Kassadan)' : payout.payment_method === 'card' ? '💳 Karta' : '🏦 Bank o\'tkazmasi'}
              </span>
            </div>
            {payout.notes && (
              <div className="flex justify-between py-1 border-b border-neutral-100">
                <span className="text-neutral-500">Izoh (Asos):</span>
                <span className="font-medium text-neutral-700 max-w-[200px] text-right">{payout.notes}</span>
              </div>
            )}
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">To'lovni amalga oshirdi:</span>
              <span className="font-bold">{payout.created_by_name || 'Kassa'}</span>
            </div>

            {/* Sum */}
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between mt-3">
              <span className="font-bold uppercase tracking-wider text-xs text-emerald-900">
                To'langan sof summa:
              </span>
              <span className="text-lg font-black font-mono text-emerald-800">
                +{formatUzbekCurrency(payout.amount)}
              </span>
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-4 pt-6 text-[11px] text-neutral-600">
            <div className="border-t border-neutral-400 pt-1 text-center">
              <p className="font-bold">Kassir / Rahbar imzosi</p>
              <p className="text-[10px] text-neutral-400 mt-3">__________________</p>
            </div>
            <div className="border-t border-neutral-400 pt-1 text-center">
              <p className="font-bold">Menejer imzosi (Oldim)</p>
              <p className="text-[10px] text-neutral-400 mt-3">__________________</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700"
          >
            Yopish
          </button>
          <button
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-900 hover:bg-neutral-800 text-white flex items-center gap-1.5 shadow-sm"
          >
            <Printer size={14} />
            <span>Chop etish</span>
          </button>
        </div>
      </div>
    </Modal>
  )
}
