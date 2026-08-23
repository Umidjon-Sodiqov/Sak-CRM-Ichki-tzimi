import React, { useRef } from 'react'
import { Printer, CheckCircle, Copy, X, Share2, Receipt, ShieldCheck } from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import type { Client, Payment } from '../../types'

interface ReceiptModalProps {
  open: boolean
  onClose: () => void
  client?: Client | null
  payment?: Payment | null
  cashierName?: string
  paymentMethod?: string
  amount?: number
  receiptNumber?: string
}

export default function ReceiptModal({
  open,
  onClose,
  client,
  payment,
  cashierName = 'Kassir',
  paymentMethod,
  amount,
  receiptNumber,
}: ReceiptModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null)

  if (!open) return null

  const finalAmount = amount ?? payment?.amount ?? client?.service_cost ?? client?.amount ?? 0
  const finalMethod = paymentMethod ?? (payment?.payment_type === 'card' ? 'Plastik karta' : payment?.payment_type === 'transfer' ? "O'tkazma" : 'Naqd pul')
  const clientName = client ? `${client.first_name} ${client.last_name}` : 'Mijoz'
  const serviceName = client?.service_type || payment?.description || 'Ko\'rsatilgan xizmat'
  const clientPhone = client?.phone || payment?.client?.phone || '—'
  const finalDate = payment?.payment_date ? new Date(payment.payment_date) : (client?.cashier_confirmed_at ? new Date(client.cashier_confirmed_at) : new Date())
  
  const generatedReceiptNo = receiptNumber || (payment?.id ? `CHK-${payment.id.substring(0, 8).toUpperCase()}` : (client?.id ? `CHK-${client.id.substring(0, 8).toUpperCase()}` : `CHK-${Date.now().toString().slice(-6)}`))

  const handlePrint = () => {
    window.print()
  }

  const handleCopyText = () => {
    const text = `==============================
🏢 CRM TO'LOV CHEKI (FISKAL)
==============================
Chek №: ${generatedReceiptNo}
Sana: ${format(finalDate, 'dd.MM.yyyy HH:mm')}
------------------------------
Mijoz: ${clientName}
Tel: ${clientPhone}
Xizmat: ${serviceName}
To'lov usuli: ${finalMethod}
------------------------------
JAMI SUMMA: ${finalAmount.toLocaleString()} UZS
Holati: TO'LANGAN / TASDIQLANGAN ✅
Kassir: ${cashierName}
==============================
Xaridingiz uchun tashakkur!`

    navigator.clipboard.writeText(text)
    toast.success("Chek ma'lumotlari nusxalandi")
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-enter">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-neutral-200">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 bg-neutral-50/80 no-print">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Receipt size={16} />
            </div>
            <div>
              <h3 className="font-black text-sm text-neutral-900">Kassa To'lov Cheki</h3>
              <p className="text-[11px] text-neutral-500">Muvaffaqiyatli to'lov hujjati</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-neutral-200 text-neutral-400 hover:text-neutral-700 flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Printable Receipt Paper Container */}
        <div className="p-6 bg-neutral-100/60 overflow-y-auto max-h-[75vh]">
          <div
            id="printable-receipt"
            ref={receiptRef}
            className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-200/80 font-sans text-neutral-800 space-y-4 max-w-sm mx-auto receipt-paper"
          >
            {/* Header / Brand */}
            <div className="text-center space-y-1 pb-3 border-b border-dashed border-neutral-300">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-emerald-600 text-white mb-1 shadow-sm">
                <CheckCircle size={20} />
              </div>
              <h2 className="text-base font-black tracking-tight text-neutral-900 uppercase">
                CRM XIZMAT MARKAZI
              </h2>
              <p className="text-[11px] text-neutral-500 font-medium">
                KASSA TO'LOV CHEKI / FISKAL
              </p>
              <div className="pt-1 flex items-center justify-center gap-2 text-xs font-mono text-neutral-600 font-semibold">
                <span>№ {generatedReceiptNo}</span>
                <span>•</span>
                <span>{format(finalDate, 'dd.MM.yyyy HH:mm')}</span>
              </div>
            </div>

            {/* Client & Service Info */}
            <div className="space-y-2 text-xs border-b border-dashed border-neutral-300 pb-3">
              <div className="flex justify-between items-center py-0.5">
                <span className="text-neutral-500">Mijoz:</span>
                <span className="font-bold text-neutral-900 text-right">{clientName}</span>
              </div>
              {clientPhone && clientPhone !== '—' && (
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-neutral-500">Telefon:</span>
                  <span className="font-mono font-medium text-neutral-700">{clientPhone}</span>
                </div>
              )}
              <div className="flex justify-between items-center py-0.5">
                <span className="text-neutral-500">Xizmat turi:</span>
                <span className="font-semibold text-neutral-800 text-right max-w-[180px] truncate">{serviceName}</span>
              </div>
              <div className="flex justify-between items-center py-0.5">
                <span className="text-neutral-500">To'lov turi:</span>
                <span className="font-medium text-neutral-800">{finalMethod}</span>
              </div>
              <div className="flex justify-between items-center py-0.5">
                <span className="text-neutral-500">Kassir:</span>
                <span className="font-medium text-neutral-800">{cashierName}</span>
              </div>
            </div>

            {/* Total Amount Block */}
            <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200/80 text-center space-y-1">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                Jami To'langan Summa
              </span>
              <p className="text-2xl font-black text-emerald-950 font-mono tracking-tight">
                {finalAmount.toLocaleString()}{' '}
                <span className="text-sm font-bold text-emerald-800">UZS</span>
              </p>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                <ShieldCheck size={12} />
                <span>TO'LOV TASDIQLANGAN</span>
              </div>
            </div>

            {/* Barcode visual simulation */}
            <div className="pt-2 text-center space-y-1.5">
              <div className="flex items-center justify-center gap-0.5 h-8 px-4 opacity-75">
                {/* SVG Barcode effect */}
                {[3,1,2,4,1,3,2,1,4,2,3,1,2,3,1,4,2,1,3,2,4,1,2,3,1,4,2].map((w, i) => (
                  <div
                    key={i}
                    style={{ width: `${w * 1.5}px` }}
                    className="h-full bg-neutral-900 rounded-xs"
                  />
                ))}
              </div>
              <p className="text-[10px] font-mono text-neutral-400 tracking-widest uppercase">
                {generatedReceiptNo}
              </p>
            </div>

            {/* Footer Notice */}
            <div className="text-center pt-2 text-[10px] text-neutral-400 space-y-0.5">
              <p className="font-semibold text-neutral-600">Xaridingiz uchun tashakkur!</p>
              <p>Murojaat va ma'lumot uchun: +998 71 200 00 00</p>
            </div>
          </div>
        </div>

        {/* Modal Action Buttons */}
        <div className="p-4 bg-white border-t border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-3 no-print">
          <button
            onClick={handleCopyText}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Copy size={14} />
            <span>Nusxalash</span>
          </button>
          
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-600 text-xs font-bold transition-colors"
            >
              Yopish
            </button>
            <button
              onClick={handlePrint}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98"
            >
              <Printer size={15} />
              <span>Chekni Chiqarish (Chop etish)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
