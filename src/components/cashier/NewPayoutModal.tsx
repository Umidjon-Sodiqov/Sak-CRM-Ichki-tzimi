import React, { useState, useMemo, useEffect, useRef } from 'react'
import { ShieldAlert } from 'lucide-react'
import Modal from '../ui/Modal'
import { useProfiles } from '../../hooks/useProfiles'
import { useClients } from '../../hooks/useClients'
import { useManagerPayouts } from '../../hooks/useManagerPayouts'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { useAuth } from '../../contexts/AuthContext'
import type { PaymentType, PayoutType } from '../../types'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

interface NewPayoutModalProps {
  open: boolean
  onClose: () => void
  preselectedManagerId?: string
  onSuccess?: (receiptNumber: string) => void
}

export default function NewPayoutModal({
  open,
  onClose,
  preselectedManagerId,
  onSuccess,
}: NewPayoutModalProps) {
  const { user, profile } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { data: rawClients = [] } = useClients({ status: 'all', includeArchived: true })
  const { settlements } = useDailySettlements()
  const { payouts, createPayout, isCreating } = useManagerPayouts()

  // Filter active staff/managers
  const managers = useMemo(() => {
    return profiles.filter((p) => p.is_active !== false && !p.is_deleted && !p.deleted_at)
  }, [profiles])

  const [selectedManagerId, setSelectedManagerId] = useState<string>(
    preselectedManagerId || managers[0]?.id || ''
  )
  const [payoutType, setPayoutType] = useState<PayoutType>('commission')
  const [amountStr, setAmountStr] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentType>('cash')
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [notes, setNotes] = useState('')
  const submittingRef = useRef(false)

  // Sync preselected manager whenever modal opens or preselectedManagerId changes
  useEffect(() => {
    if (!open) return
    if (preselectedManagerId) {
      setSelectedManagerId(preselectedManagerId)
    } else if (!selectedManagerId && managers.length > 0) {
      setSelectedManagerId(managers[0].id)
    }
  }, [open, preselectedManagerId, managers, selectedManagerId])

  // Compute stats for selected manager
  const targetManager = useMemo(() => {
    return managers.find((m) => m.id === selectedManagerId) || managers[0]
  }, [managers, selectedManagerId])

  const managerCommissionStats = useMemo(() => {
    if (!targetManager) return null
    return computeManagerCommissions(targetManager.id, targetManager.full_name, rawClients, settlements)
  }, [targetManager, rawClients, settlements])

  const totalEarned = managerCommissionStats?.totalCommission || 0
  const alreadyPaid = useMemo(() => {
    if (!targetManager) return 0
    return payouts
      .filter((p) => p.manager_id === targetManager.id)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
  }, [payouts, targetManager])

  const unpaidBalance = Math.max(0, totalEarned - alreadyPaid)
  const rawAmount = Math.round(Number(amountStr.replace(/\D/g, '')) || 0)

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '')
    setAmountStr(val ? parseInt(val, 10).toLocaleString('uz-UZ') : '')
  }

  const setPresetAmount = (amount: number) => {
    setAmountStr(Math.max(0, Math.round(amount)).toLocaleString('uz-UZ'))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submittingRef.current || isCreating) return
    if (!targetManager) {
      toast.error('Menejerni tanlang')
      return
    }
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      toast.error('To\'lov summasi 0 dan katta bo\'lishi shart')
      return
    }

    submittingRef.current = true
    const uniqueSuffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 6).toUpperCase()
      : `${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 90)}`
    const receiptNumber = `PO-${format(new Date(), 'yyyyMMdd')}-${uniqueSuffix}`
    const remainingAfterPayout = Math.max(0, unpaidBalance - rawAmount)

    try {
      await createPayout({
        manager_id: targetManager.id,
        manager_name: targetManager.full_name,
        amount: rawAmount,
        payout_type: payoutType,
        period: format(new Date(), 'yyyy-MM'),
        payment_method: paymentMethod,
        date,
        notes: notes.trim() || null,
        receipt_number: receiptNumber,
        previous_balance: unpaidBalance,
        remaining_balance: remainingAfterPayout,
        created_by: profile?.id || user?.uid || 'cashier',
        created_by_name: profile?.full_name || 'Kassir',
      })

      setAmountStr('')
      setNotes('')
      onClose()
      if (onSuccess) onSuccess(receiptNumber)
    } catch (err) {
      // error handled in hook
    } finally {
      submittingRef.current = false
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Menejer Ulushini To'lash Akti (Kassadan Chiqarish)" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Manager selection */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1">
            Mas'ul Menejer / Xodim <span className="text-rose-500">*</span>
          </label>
          <select
            value={selectedManagerId}
            onChange={(e) => setSelectedManagerId(e.target.value)}
            className="input text-xs font-bold bg-neutral-50"
          >
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name} ({m.role === 'super_admin' ? 'Super Admin' : m.role === 'admin' ? 'Admin' : 'Menejer'})
              </option>
            ))}
          </select>
        </div>

        {/* Manager Balance Card */}
        {targetManager && (
          <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-white border border-amber-200 rounded-2xl">
            <div>
              <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
                Jami Ishlangan 40%:
              </span>
              <span className="text-sm sm:text-base font-black text-neutral-900 block mt-0.5">
                {formatUzbekCurrency(totalEarned)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
                To'lab Berilgan:
              </span>
              <span className="text-sm sm:text-base font-bold text-emerald-700 block mt-0.5">
                {formatUzbekCurrency(alreadyPaid)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block">
                To'lanishi Kerak (Qoldiq):
              </span>
              <span className="text-sm sm:text-base font-black text-amber-900 block mt-0.5">
                {formatUzbekCurrency(unpaidBalance)}
              </span>
            </div>
          </div>
        )}

        {/* Payout Type Selector */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            To'lov Turi
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'commission', label: 'Hisoblangan ulush' },
              { id: 'advance', label: 'Avans to\'lovi' },
              { id: 'monthly', label: 'Oylik to\'liq hisob' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPayoutType(t.id as PayoutType)}
                className={`py-2 px-3 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer ${
                  payoutType === t.id
                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                    : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Amount Input with Quick Presets */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-neutral-700">
              To'lanadigan Summa (so'm) <span className="text-rose-500">*</span>
            </label>
            {unpaidBalance > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPresetAmount(unpaidBalance)}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded-md border border-amber-200 transition-colors"
                >
                  To'liq qoldiq ({formatUzbekCurrency(unpaidBalance)})
                </button>
                <button
                  type="button"
                  onClick={() => setPresetAmount(Math.round(unpaidBalance / 2))}
                  className="text-[11px] font-bold text-neutral-600 hover:text-neutral-900 bg-neutral-100 px-2 py-0.5 rounded-md transition-colors"
                >
                  50%
                </button>
              </div>
            )}
          </div>
          <div className="relative">
            <input
              type="text"
              required
              placeholder="0"
              value={amountStr}
              onChange={handleAmountChange}
              className="input text-base font-black text-neutral-900 pl-3 pr-14"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-400">
              so'm
            </span>
          </div>
        </div>

        {/* Payment Method & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              To'lov Usuli (Kassa manbasi)
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentType)}
              className="input text-xs"
            >
              <option value="cash">💵 Naqd pul (Kassadan yechiladi)</option>
              <option value="card">💳 Plastik kartaga o'tkazish</option>
              <option value="transfer">🏦 Bank hisobidan to'lash</option>
            </select>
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

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">
            Qo'shimcha Izoh (Asos)
          </label>
          <input
            type="text"
            placeholder="Masalan: Oktabr oyi 40% ulushining yakuniy to'lovi..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input text-xs"
          />
        </div>

        {/* Warning if paying more than balance */}
        {rawAmount > unpaidBalance && unpaidBalance > 0 && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-900 text-xs">
            <ShieldAlert size={16} className="text-amber-600 shrink-0" />
            <span>
              Eslatma: Kiritilgan summa joriy hisoblangan qoldiqdan ({formatUzbekCurrency(unpaidBalance)}) ortiq. Bu avans sifatida hisobga olinadi.
            </span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-all cursor-pointer"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={isCreating || rawAmount <= 0}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span>{isCreating ? 'To\'lanmoqda...' : 'Menejerga To\'lash va Chek Chiqarish'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
