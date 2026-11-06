import React, { useRef } from 'react'
import { Printer, X, Download, Building, CheckCircle2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { formatUzbekCurrency } from '../../lib/services'
import { getCategoryInfo } from '../../hooks/useExpenses'
import type { Expense } from '../../types'

interface ExpenseReceiptModalProps {
  open: boolean
  onClose: () => void
  expense: Expense | null
}

export default function ExpenseReceiptModal({ open, onClose, expense }: ExpenseReceiptModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null)

  if (!expense) return null
  const cat = getCategoryInfo(expense.category)

  const handlePrint = () => {
    window.print()
  }

  return (
    <Modal open={open} onClose={onClose} title="Chiqim Kassa Orderi (Kvitansiya)" size="md">
      <div className="space-y-4">
        {/* Printable Receipt Container */}
        <div
          ref={receiptRef}
          className="p-6 bg-white border border-neutral-300 rounded-2xl space-y-4 text-neutral-900 print:border-none print:p-0 print:m-0"
        >
          {/* Header */}
          <div className="text-center pb-3 border-b-2 border-neutral-900 space-y-1">
            <h2 className="text-base font-black uppercase tracking-wider">CHIQIM KASSA ORDERI</h2>
            <p className="text-xs text-neutral-500 font-mono">№ {expense.receipt_number || 'CKO-001'}</p>
            <p className="text-[11px] text-neutral-400">Sana: {expense.date}</p>
          </div>

          {/* Details Table */}
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">Chiqim yo'nalishi:</span>
              <span className="font-bold">{cat.icon} {cat.label}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">To'lov maqsadi:</span>
              <span className="font-bold text-right max-w-[200px]">{expense.title}</span>
            </div>
            {expense.recipient && (
              <div className="flex justify-between py-1 border-b border-neutral-100">
                <span className="text-neutral-500">Qabul qiluvchi:</span>
                <span className="font-bold">{expense.recipient}</span>
              </div>
            )}
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">To'lov shakli:</span>
              <span className="font-bold font-mono">
                {expense.payment_method === 'cash' ? 'Naqd pul' : expense.payment_method === 'card' ? 'Plastik karta' : 'Bank o\'tkazmasi'}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">Kassir / Mas'ul:</span>
              <span className="font-bold">{expense.created_by_name || 'Kassa'}</span>
            </div>

            {/* Sum */}
            <div className="p-3 bg-neutral-100 rounded-xl flex items-center justify-between mt-3">
              <span className="font-bold uppercase tracking-wider text-xs">Jami to'langan summa:</span>
              <span className="text-lg font-black font-mono text-neutral-900">
                {formatUzbekCurrency(expense.amount)}
              </span>
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-4 pt-6 text-[11px] text-neutral-600">
            <div className="border-t border-neutral-400 pt-1 text-center">
              <p className="font-bold">Rahbar / Kassir imzosi</p>
              <p className="text-[10px] text-neutral-400 mt-3">__________________</p>
            </div>
            <div className="border-t border-neutral-400 pt-1 text-center">
              <p className="font-bold">Pulni oluvchi imzosi</p>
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
