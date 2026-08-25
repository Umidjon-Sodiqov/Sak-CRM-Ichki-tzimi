import React, { useRef } from 'react'
import { Printer, CheckCircle, Copy, X, Receipt, ShieldCheck, Plane } from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { useCompany } from '../../contexts/CompanyContext'
import type { Client, Payment } from '../../types'

interface ReceiptModalProps {
  open: boolean
  onClose: () => void
  client?: Client | null
  payment?: Payment | null
  cashierName?: string
  managerName?: string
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
  managerName,
  paymentMethod,
  amount,
  receiptNumber,
}: ReceiptModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null)
  const { company } = useCompany()

  if (!open) return null

  const compName = company?.company_name || 'SAK PRIME TRAVEL'
  const compSlogan = company?.company_slogan || 'Turizm & Sayohat Agentligi'
  const compPhone = company?.company_phone || '+998 71 200 00 00'
  const compAddress = company?.company_address || "Toshkent shahri"

  const finalAmount = amount ?? payment?.amount ?? client?.service_cost ?? client?.amount ?? 0
  const finalMethod = paymentMethod ?? (payment?.payment_type === 'card' ? 'Plastik karta' : payment?.payment_type === 'transfer' ? "O'tkazma" : 'Naqd pul')
  const clientName = client ? `${client.first_name} ${client.last_name || ''}`.trim() : 'Mijoz'
  const serviceName = client?.service_type || payment?.description || 'Turizm va viza xizmati'
  const clientPhone = client?.phone || payment?.client?.phone || '—'
  const finalManagerName = managerName || client?.manager_name || client?.creator_name || client?.creator_profile?.full_name || client?.assigned_profile?.full_name || 'Menejer'
  const finalDate = payment?.payment_date ? new Date(payment.payment_date) : (client?.cashier_confirmed_at ? new Date(client.cashier_confirmed_at) : new Date())
  
  const generatedReceiptNo = receiptNumber || (payment?.id ? `SAK-${payment.id.substring(0, 8).toUpperCase()}` : (client?.id ? `SAK-${client.id.substring(0, 8).toUpperCase()}` : `SAK-${Date.now().toString().slice(-6)}`))

  const handlePrint = () => {
    // Direct isolated iframe printing for 100% clean output without browser headers/footers
    let iframe = document.getElementById('receipt-print-iframe') as HTMLIFrameElement
    if (!iframe) {
      iframe = document.createElement('iframe')
      iframe.id = 'receipt-print-iframe'
      iframe.style.position = 'fixed'
      iframe.style.right = '0'
      iframe.style.bottom = '0'
      iframe.style.width = '0'
      iframe.style.height = '0'
      iframe.style.border = '0'
      document.body.appendChild(iframe)
    }

    const doc = iframe.contentWindow?.document
    if (!doc) {
      window.print()
      return
    }

    doc.open()
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${compName} - To'lov Cheki</title>
          <meta charset="utf-8" />
          <style>
            @page {
              size: auto;
              margin: 0mm !important;
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              margin: 0;
              padding: 8mm 5mm;
              background: #ffffff;
              color: #111827;
              display: flex;
              justify-content: center;
            }
            .receipt-box {
              width: 100%;
              max-width: 76mm;
              margin: 0 auto;
              background: #ffffff;
              font-size: 11px;
              line-height: 1.4;
            }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .font-bold { font-weight: 700; }
            .font-black { font-weight: 900; }
            .brand-title { font-size: 16px; font-weight: 900; letter-spacing: -0.3px; margin: 0; color: #0f172a; }
            .brand-sub { font-size: 10px; color: #475569; font-weight: 700; margin-top: 2px; text-transform: uppercase; }
            .receipt-kind { font-size: 9px; color: #64748b; font-weight: 600; margin-top: 1px; }
            .meta-row { font-size: 10px; color: #475569; font-family: monospace; font-weight: 700; margin-top: 4px; }
            .dashed-divider { border-top: 1px dashed #94a3b8; margin: 8px 0; }
            .row { display: flex; justify-content: space-between; margin-bottom: 4px; }
            .label { color: #64748b; }
            .val { font-weight: 700; color: #0f172a; text-align: right; max-width: 60%; word-break: break-word; }
            .total-box {
              background-color: #ecfdf5 !important;
              border: 1px solid #a7f3d0;
              border-radius: 8px;
              padding: 8px 6px;
              text-align: center;
              margin: 10px 0;
            }
            .total-label { font-size: 10px; font-weight: 700; color: #065f46; text-transform: uppercase; }
            .total-sum { font-size: 18px; font-weight: 900; color: #022c22; font-family: monospace; margin: 2px 0; }
            .status-badge {
              display: inline-block;
              background-color: #d1fae5 !important;
              color: #047857;
              font-size: 9px;
              font-weight: 800;
              padding: 2px 6px;
              border-radius: 4px;
              margin-top: 2px;
            }
            .barcode {
              display: flex;
              justify-content: center;
              align-items: center;
              gap: 1.5px;
              height: 26px;
              margin: 6px 0 2px 0;
              opacity: 0.85;
            }
            .bar { background-color: #0f172a !important; height: 100%; border-radius: 0.5px; }
            .footer-note { font-size: 9px; color: #64748b; text-align: center; margin-top: 6px; }
            .footer-note p { margin: 2px 0; }
          </style>
        </head>
        <body>
          <div class="receipt-box">
            <div class="text-center">
              <h1 class="brand-title">${compName}</h1>
              <div class="brand-sub">${compSlogan}</div>
              <div class="receipt-kind">KASSA TO'LOV CHEKI (FISKAL)</div>
              <div class="meta-row">№ ${generatedReceiptNo} • ${format(finalDate, 'dd.MM.yyyy HH:mm')}</div>
            </div>

            <div class="dashed-divider"></div>

            <div class="row">
              <span class="label">Mijoz:</span>
              <span class="val">${clientName}</span>
            </div>
            ${clientPhone && clientPhone !== '—' ? `
            <div class="row">
              <span class="label">Telefon:</span>
              <span class="val" style="font-family: monospace;">${clientPhone}</span>
            </div>` : ''}
            <div class="row">
              <span class="label">Xizmat:</span>
              <span class="val">${serviceName}</span>
            </div>
            <div class="row">
              <span class="label">Mas'ul menejer:</span>
              <span class="val font-bold" style="color: #2563eb;">${finalManagerName}</span>
            </div>
            <div class="row">
              <span class="label">To'lov usuli:</span>
              <span class="val font-bold">${finalMethod}</span>
            </div>
            <div class="row">
              <span class="label">Kassir:</span>
              <span class="val">${cashierName}</span>
            </div>

            <div class="dashed-divider"></div>

            <div class="total-box">
              <div class="total-label">Jami To'langan Summa</div>
              <div class="total-sum">${finalAmount.toLocaleString()} UZS</div>
              <div class="status-badge">✓ TO'LOV TASDIQLANGAN</div>
            </div>

            <div class="barcode">
              ${[3,1,2,4,1,3,2,1,4,2,3,1,2,3,1,4,2,1,3,2,4,1,2,3,1,4,2].map(w => `<div class="bar" style="width: ${w * 1.5}px;"></div>`).join('')}
            </div>
            <div class="text-center" style="font-size: 9px; font-family: monospace; color: #64748b; letter-spacing: 1px;">
              ${generatedReceiptNo}
            </div>

            <div class="dashed-divider"></div>

            <div class="footer-note">
              <p class="font-bold" style="color: #334155;">${compName} xizmatlaridan foydalanganingiz uchun tashakkur!</p>
              <p>Murojaat va aloqa: ${compPhone}</p>
              ${compAddress ? `<p style="font-size: 8px; color: #94a3b8;">${compAddress}</p>` : ''}
            </div>
          </div>
        </body>
      </html>
    `)
    doc.close()

    setTimeout(() => {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    }, 250)
  }

  const handleCopyText = () => {
    const text = `==============================
✈️ ${compName} - TO'LOV CHEKI
==============================
Chek №: ${generatedReceiptNo}
Sana: ${format(finalDate, 'dd.MM.yyyy HH:mm')}
------------------------------
Mijoz: ${clientName}
Tel: ${clientPhone}
Xizmat: ${serviceName}
Mas'ul menejer: ${finalManagerName}
To'lov usuli: ${finalMethod}
------------------------------
JAMI SUMMA: ${finalAmount.toLocaleString()} UZS
Holati: TO'LANGAN / TASDIQLANGAN ✅
Kassir: ${cashierName}
==============================
${compName} xizmatlaridan foydalanganingiz uchun tashakkur!`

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
              <h3 className="font-black text-sm text-neutral-900">{compName} Cheki</h3>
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
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-primary-600 text-white mb-1 shadow-sm">
                <Plane size={20} />
              </div>
              <h2 className="text-base font-black tracking-tight text-neutral-900 uppercase">
                {compName}
              </h2>
              <p className="text-[11px] text-neutral-500 font-medium uppercase">
                {compSlogan} / KASSA CHEKI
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
                <span className="text-neutral-500">Mas'ul menejer:</span>
                <span className="font-semibold text-blue-700 text-right">{finalManagerName}</span>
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
              <p className="font-semibold text-neutral-600">{compName} xizmatlaridan foydalanganingiz uchun tashakkur!</p>
              <p>Murojaat va ma'lumot uchun: {compPhone}</p>
              {compAddress ? <p className="text-[9px] text-neutral-400">{compAddress}</p> : null}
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

