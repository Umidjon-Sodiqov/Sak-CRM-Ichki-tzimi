import React, { useState, useEffect } from 'react'
import { Lock, Save, DollarSign, Calendar, FileText, Tag, CreditCard, User, X } from 'lucide-react'
import Modal from '../ui/Modal'
import { EXPENSE_CATEGORIES, useExpenses } from '../../hooks/useExpenses'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import { formatUzbekCurrency } from '../../lib/services'
import type { Expense, ExpenseCategory, PaymentType } from '../../types'
import toast from 'react-hot-toast'

interface EditExpenseModalProps {
  open: boolean
  onClose: () => void
  expense: Expense | null
}

export default function EditExpenseModal({ open, onClose, expense }: EditExpenseModalProps) {
  const { user, profile } = useAuth()
  const { updateExpense, isUpdating } = useExpenses()
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ExpenseCategory>('rent')
  const [amountStr, setAmountStr] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentType>('cash')
  const [date, setDate] = useState('')
  const [recipient, setRecipient] = useState('')
  const [description, setDescription] = useState('')
  const [isLocked, setIsLocked] = useState(true)

  useEffect(() => {
    if (expense) {
      setTitle(expense.title || '')
      setCategory(expense.category || 'rent')
      setAmountStr(expense.amount ? expense.amount.toLocaleString('uz-UZ') : '')
      setPaymentMethod(expense.payment_method || 'cash')
      setDate(expense.date || '')
      setRecipient(expense.recipient || '')
      setDescription(expense.description || '')
      setIsLocked(expense.is_locked !== false)
    }
  }, [expense])

  if (!expense) return null

  const rawAmount = parseFloat(amountStr.replace(/\D/g, '')) || 0

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setAmountStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSuperAdmin) {
      toast.error("Tizimda qotirilgan chiqimlarni faqat Super Admin o'zgartira oladi!")
      onClose()
      return
    }
    if (!title.trim()) {
      toast.error('Chiqim nomi kiritilishi shart')
      return
    }
    if (rawAmount <= 0) {
      toast.error('Xarajat summasi 0 dan katta bo\'lishi shart')
      return
    }

    try {
      await updateExpense({
        ...expense,
        title: title.trim(),
        category,
        amount: rawAmount,
        date,
        payment_method: paymentMethod,
        recipient: recipient.trim() || null,
        description: description.trim() || null,
        is_locked: isLocked,
        locked_by: profile?.id || user?.uid || 'super_admin',
        locked_by_name: profile?.full_name || 'Super Admin',
      })
      onClose()
    } catch (err: any) {
      toast.error(err.message || 'Xatolik yuz berdi')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chiqim Kassa Orderini Tahrirlash (Super Admin)"
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Security Lock Notice */}
        <div className="p-3 bg-neutral-900 text-white rounded-xl text-xs flex items-center justify-between gap-2 border border-neutral-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <Lock size={16} className="text-amber-400 shrink-0" />
            <div>
              <p className="font-bold text-amber-300">Tizimda Qotirilgan Chiqim Orderi</p>
              <p className="text-[11px] text-neutral-300">
                Ushbu chiqimni faqat Super Admin o'zgartira oladi. Oddiy kassir yoki menejer uni o'zgartira olmaydi.
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded border border-amber-400/20 shrink-0">
            {expense.receipt_number || 'CKO'}
          </span>
        </div>

        {/* Title */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Chiqim nomi / To'lov maqsadi *
          </label>
          <div className="relative">
            <FileText size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              required
              className="input pl-9 text-xs py-2"
              placeholder="Masalan: Ofis ijarasi uchun to'lov"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
        </div>

        {/* Category & Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Chiqim Toifasi *
            </label>
            <div className="relative">
              <Tag size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="input pl-9 text-xs py-2 bg-white"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.icon} {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Chiqim Summasi (so'm) *
            </label>
            <div className="relative">
              <DollarSign size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                required
                className="input pl-9 text-xs py-2 font-mono font-bold text-neutral-900"
                placeholder="0"
                value={amountStr}
                onChange={handleAmountChange}
              />
            </div>
            {rawAmount > 0 && (
              <p className="text-[11px] text-emerald-700 font-bold mt-1 text-right font-mono">
                {formatUzbekCurrency(rawAmount)}
              </p>
            )}
          </div>
        </div>

        {/* Date & Payment Method */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Chiqim Sanasi *
            </label>
            <div className="relative">
              <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="date"
                required
                className="input pl-9 text-xs py-2"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              To'lov Usuli *
            </label>
            <div className="relative">
              <CreditCard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentType)}
                className="input pl-9 text-xs py-2 bg-white"
              >
                <option value="cash">💵 Naqd pul</option>
                <option value="card">💳 Plastik karta</option>
                <option value="transfer">🏦 Bank o'tkazmasi</option>
              </select>
            </div>
          </div>
        </div>

        {/* Recipient */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Qabul qiluvchi shaxs / Tashkilot
          </label>
          <div className="relative">
            <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              className="input pl-9 text-xs py-2"
              placeholder="Masalan: Bino egasi, Target menejer..."
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Qo'shimcha izoh yoki chek raqami
          </label>
          <textarea
            rows={2}
            className="input text-xs py-2"
            placeholder="Xarajat bo'yicha batafsil izoh..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={isUpdating}
            className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save size={14} />
            <span>{isUpdating ? 'Saqlanmoqda...' : 'O\'zgarishlarni Saqlash'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
