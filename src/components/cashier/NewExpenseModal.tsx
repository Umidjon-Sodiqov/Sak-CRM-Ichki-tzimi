import React, { useState } from 'react'
import { X, DollarSign, Calendar, FileText, ArrowDownRight, Tag, CreditCard, Building, User } from 'lucide-react'
import Modal from '../ui/Modal'
import { EXPENSE_CATEGORIES, useExpenses } from '../../hooks/useExpenses'
import { useAuth } from '../../contexts/AuthContext'
import { formatUzbekCurrency } from '../../lib/services'
import type { ExpenseCategory, PaymentType } from '../../types'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

interface NewExpenseModalProps {
  open: boolean
  onClose: () => void
  onSuccess?: (receiptNumber: string) => void
}

export default function NewExpenseModal({ open, onClose, onSuccess }: NewExpenseModalProps) {
  const { user, profile } = useAuth()
  const { addExpense, isAdding } = useExpenses()

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ExpenseCategory>('rent')
  const [amountStr, setAmountStr] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentType>('cash')
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [recipient, setRecipient] = useState('')
  const [description, setDescription] = useState('')

  const rawAmount = parseFloat(amountStr.replace(/\D/g, '')) || 0

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setAmountStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      toast.error('Chiqim nomi yoki maqsadini kiriting')
      return
    }
    if (rawAmount <= 0) {
      toast.error('Xarajat summasi 0 dan katta bo\'lishi shart')
      return
    }

    const receiptNumber = `CKO-${format(new Date(), 'yyyyMMdd')}-${Math.floor(100 + Math.random() * 900)}`

    try {
      await addExpense({
        title: title.trim(),
        category,
        amount: rawAmount,
        date,
        payment_method: paymentMethod,
        recipient: recipient.trim() || null,
        description: description.trim() || null,
        receipt_number: receiptNumber,
        created_by: profile?.id || user?.uid || null,
        created_by_name: profile?.full_name || 'Kassir',
      })

      // Reset form
      setTitle('')
      setAmountStr('')
      setRecipient('')
      setDescription('')
      onClose()
      if (onSuccess) onSuccess(receiptNumber)
    } catch (err) {
      // error handled in mutation
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Yangi Chiqim Kassa Orderi (Ofis Xarajati)" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Category selector */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-2">
            Xarajat Kategoriyasi
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {EXPENSE_CATEGORIES.map((cat) => {
              const isSelected = category === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                      : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                  }`}
                >
                  <span className="text-base">{cat.icon}</span>
                  <span className="truncate">{cat.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Title / Purpose */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Chiqim Nomi & Maqsadi <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            placeholder="Masalan: Sentabr oyi ofis ijarasi yoki Target reklama..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="input text-xs"
          />
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Chiqim Summasi (so'm) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                required
                placeholder="0"
                value={amountStr}
                onChange={handleAmountChange}
                className="input text-sm font-bold text-neutral-900 pl-3 pr-14"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-400">
                so'm
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              To'lov Sanasi
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input text-xs"
            />
          </div>
        </div>

        {/* Payment Method & Recipient */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              To'lov Usuli
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentType)}
              className="input text-xs"
            >
              <option value="cash">💵 Naqd pul (Kassadan)</option>
              <option value="card">💳 Korporativ karta</option>
              <option value="transfer">🏦 Bank hisobidan o'tkazma</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Kimga To'landi (Qabul qiluvchi)
            </label>
            <input
              type="text"
              placeholder="Masalan: Bino egasi, Yandex, Oqibat MCHJ..."
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="input text-xs"
            />
          </div>
        </div>

        {/* Description / Notes */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Qo'shimcha izoh yoki kvitansiya ma'lumoti
          </label>
          <textarea
            rows={2}
            placeholder="Asos: Shartnoma №14 yoki schyot-faktura..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="input text-xs resize-none"
          />
        </div>

        {/* Summary Card */}
        {rawAmount > 0 && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2 text-rose-800 text-xs font-bold">
              <ArrowDownRight size={16} />
              <span>Kassadan chiqim qilinadi:</span>
            </div>
            <span className="text-base font-black text-rose-900 font-mono">
              -{formatUzbekCurrency(rawAmount)}
            </span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-all"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={isAdding || rawAmount <= 0}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span>{isAdding ? 'Saqlanmoqda...' : 'Chiqim Orderini Tasdiqlash'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
