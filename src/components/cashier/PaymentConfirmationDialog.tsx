import { AlertCircle, Banknote, CreditCard, Building, CheckCircle2, Loader2, Lock } from 'lucide-react'
import Modal from '../ui/Modal'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'
import type { Client, PaymentType } from '../../types'

interface PaymentConfirmationDialogProps {
  client: Client | null
  managerInfo: { name: string; phone: string | null } | null
  paymentType: PaymentType
  onChangePaymentType: (type: PaymentType) => void
  processing: boolean
  errorMessage?: string | null
  isSuperAdmin?: boolean
  onClose: () => void
  onConfirm: () => void
}

export default function PaymentConfirmationDialog({
  client,
  managerInfo,
  paymentType,
  onChangePaymentType,
  processing,
  errorMessage,
  isSuperAdmin = true,
  onClose,
  onConfirm,
}: PaymentConfirmationDialogProps) {
  const revenue = Number(client?.service_price || client?.amount || 0)
  const cost = Number(client?.service_cost || 0)
  const netProfit = revenue - cost

  return (
    <Modal
      open={!!client}
      onClose={processing ? () => {} : onClose}
      title="Kassa to'lovini qabul qilish va tasdiqlash"
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2.5 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={processing}
            className="px-4 py-2 rounded-xl border border-[#E7EAF3] dark:border-slate-700 text-xs font-bold text-[#5B647D] dark:text-slate-300 hover:bg-[#F4F6FC] dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={processing || !isSuperAdmin}
            className="px-5 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            {processing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            <span>{processing ? 'Serverda tasdiqlanmoqda...' : errorMessage ? "Qayta tasdiqlash" : "To'lovni tasdiqlash"}</span>
          </button>
        </div>
      }
    >
      {client && (
        <div className="space-y-4">
          {!isSuperAdmin && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-200 flex items-start gap-2.5 text-xs">
              <Lock size={15} className="shrink-0 mt-0.5 text-amber-600" />
              <span>Faqat vakolatli Super Admin to&apos;lovni tasdiqlashi va arizani yakunlashi mumkin.</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-200 flex items-start gap-2.5 text-xs">
              <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
              <div>
                <p className="font-bold">Tasdiqlash amalga oshmadi</p>
                <p className="mt-0.5">{errorMessage}</p>
              </div>
            </div>
          )}

          <div className="p-4 bg-[#F8FAFD] dark:bg-slate-900/60 rounded-2xl border border-[#E7EAF3] dark:border-slate-800 space-y-3">
            <div className="flex justify-between items-start gap-3">
              <div>
                <span className="text-[11px] font-bold text-[#78819B] uppercase">Mijoz</span>
                <p className="text-base font-bold text-[#151A35] dark:text-white">
                  {client.first_name} {client.last_name || ''}
                </p>
                {client.phone && (
                  <p className="text-xs text-[#78819B] font-mono mt-0.5">{client.phone}</p>
                )}
              </div>
              <div className="text-right">
                <span className="text-[11px] font-bold text-[#78819B] uppercase">Mas&apos;ul Menejer</span>
                <p className="text-sm font-bold text-[#635BFF]">
                  {managerInfo?.name || 'Menejer'}
                </p>
                {managerInfo?.phone && (
                  <p className="text-[11px] text-[#78819B] font-mono mt-0.5">{managerInfo.phone}</p>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-[#E7EAF3] dark:border-slate-800">
              <span className="text-[11px] font-bold text-[#78819B] uppercase">Xizmat turi</span>
              <p className="text-sm font-semibold text-[#151A35] dark:text-slate-200">
                {client.service_type || 'Standart xizmat'}
              </p>
            </div>
          </div>

          {/* Financials highlight */}
          <div className="grid grid-cols-3 gap-2 p-3.5 bg-emerald-50/90 dark:bg-emerald-500/10 rounded-xl border border-emerald-200/80 dark:border-emerald-500/20 text-center">
            <div>
              <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-semibold uppercase">Mijozdan to&apos;lov</span>
              <p className="text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatUzbekCurrency(revenue)}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-[#78819B] font-semibold uppercase">Tannarx (Chiqim)</span>
              <p className="text-sm font-bold text-[#151A35] dark:text-slate-200 tabular-nums">
                {formatUzbekCurrency(cost)}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-[#635BFF] font-semibold uppercase">Sof Foyda</span>
              <p className="text-sm font-black text-[#635BFF] tabular-nums">
                +{formatUzbekCurrency(netProfit)}
              </p>
            </div>
          </div>

          {/* Payment method selector */}
          <div>
            <label className="label text-xs font-bold text-[#151A35] dark:text-slate-200 mb-2">
              To&apos;lov turi (usuli) *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => onChangePaymentType('cash')}
                className={clsx(
                  'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60',
                  paymentType === 'cash'
                    ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-bold'
                    : 'border-[#E7EAF3] dark:border-slate-700 hover:border-[#635BFF]/40 text-[#5B647D]'
                )}
              >
                <Banknote size={20} className={paymentType === 'cash' ? 'text-[#10B981]' : 'text-[#78819B]'} />
                <span className="text-xs">Naqd pul</span>
              </button>

              <button
                type="button"
                disabled={processing}
                onClick={() => onChangePaymentType('card')}
                className={clsx(
                  'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60',
                  paymentType === 'card'
                    ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-bold'
                    : 'border-[#E7EAF3] dark:border-slate-700 hover:border-[#635BFF]/40 text-[#5B647D]'
                )}
              >
                <CreditCard size={20} className={paymentType === 'card' ? 'text-[#10B981]' : 'text-[#78819B]'} />
                <span className="text-xs">Plastik karta</span>
              </button>

              <button
                type="button"
                disabled={processing}
                onClick={() => onChangePaymentType('transfer')}
                className={clsx(
                  'p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60',
                  paymentType === 'transfer'
                    ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-bold'
                    : 'border-[#E7EAF3] dark:border-slate-700 hover:border-[#635BFF]/40 text-[#5B647D]'
                )}
              >
                <Building size={20} className={paymentType === 'transfer' ? 'text-[#10B981]' : 'text-[#78819B]'} />
                <span className="text-xs">O&apos;tkazma</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-[#78819B] text-center">
            Server tasdiqlaganidan so&apos;ng ariza statusi &quot;Yakunlandi&quot; holatiga o&apos;tadi va kassa cheki ochiladi.
          </p>
        </div>
      )}
    </Modal>
  )
}

