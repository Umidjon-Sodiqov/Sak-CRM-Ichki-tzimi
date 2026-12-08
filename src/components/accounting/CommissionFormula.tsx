import { useState } from 'react'
import { Calculator, Info, X, CheckCircle2 } from 'lucide-react'

export default function CommissionFormula() {
  const [rulesOpen, setRulesOpen] = useState(false)

  return (
    <>
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] px-4 sm:px-5 py-3.5 shadow-[0_2px_8px_-2px_rgba(21,26,53,0.04)] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#635BFF]/10 text-[#635BFF] flex items-center justify-center shrink-0">
            <Calculator size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-[#151A35]">
                40% Ulush Hisob-Kitob Formulasi
              </span>
              <span className="hidden sm:inline-block w-1 h-1 rounded-full bg-[#CBD5E1]" />
              <span className="text-[11px] font-semibold text-[#635BFF] bg-[#635BFF]/[0.08] px-2 py-0.5 rounded-md">
                Menejer Ulushi = Sof Foyda × 40%
              </span>
            </div>
            <p className="text-[11px] text-[#78819B] mt-0.5 font-mono">
              Sof Foyda = Kirim (Mijoz to&apos;lovi) − Chiqim (Davlat boji / tannarx)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRulesOpen(true)}
          className="self-start md:self-auto px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#F4F6FC] hover:bg-[#E7EAF3]/80 text-[#151A35] border border-[#E7EAF3] inline-flex items-center gap-1.5 transition-colors shrink-0 print:hidden"
        >
          <Info size={14} className="text-[#635BFF]" />
          <span>Hisoblash qoidasi</span>
        </button>
      </div>

      {/* Explanatory Calculation Rules Secondary Modal */}
      {rulesOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Hisoblash qoidasi"
        >
          <div
            className="fixed inset-0 bg-[#10152D]/50 backdrop-blur-[2px]"
            onClick={() => setRulesOpen(false)}
          />
          <div className="relative z-10 w-full max-w-lg bg-white rounded-[18px] border border-[#E7EAF3] shadow-2xl overflow-hidden animate-modal-in">
            <div className="px-5 py-4 border-b border-[#E7EAF3] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#635BFF]/10 text-[#635BFF] flex items-center justify-center">
                  <Calculator size={16} />
                </div>
                <h4 className="text-sm font-extrabold text-[#151A35]">
                  40% Ulush Hisoblash Qoidalari
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="p-1.5 rounded-lg text-[#78819B] hover:bg-[#F4F6FC] hover:text-[#151A35]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-[#151A35]">
              <div className="p-3.5 rounded-xl bg-[#F4F6FC] border border-[#E7EAF3] space-y-1.5">
                <p className="font-bold text-[#151A35]">Asosiy formula:</p>
                <p className="font-mono text-[11px] text-[#635BFF] font-bold">
                  Sof Foyda = max(0, Kirim − Chiqim)
                </p>
                <p className="font-mono text-[11px] text-[#10B981] font-bold">
                  Menejer Ulushi = Math.round(Sof Foyda × 0.40)
                </p>
              </div>

              <ul className="space-y-2.5 text-[#78819B]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-[#10B981] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#151A35]">Kirim:</strong> Mijoz arizasidagi xizmat narxi yoki umumiy to&apos;lov summasi.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-[#10B981] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#151A35]">Chiqim:</strong> Davlat boji, aviabilet tannarxi yoki boshqa xizmat xarajatlari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-[#10B981] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#151A35]">Balans va Avanslar:</strong> Jami ishlangan ulushdan kassadan berilgan avans va to&apos;lov aktlari avtomatik ayriladi (Qoldiq = Jami ulush − To&apos;langan).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-[#10B981] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#151A35]">Kunlik yopish:</strong> Har bir ish kuni bo&apos;yicha tushum kassada tasdiqlanganda holat &laquo;Qabul qilindi / To&apos;landi&raquo; ga o&apos;tadi.
                  </span>
                </li>
              </ul>
            </div>

            <div className="px-5 py-3 bg-[#F4F6FC] border-t border-[#E7EAF3] flex justify-end">
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#10152D] hover:bg-[#1B2246] text-white text-xs font-bold transition-colors"
              >
                Tushunarli
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
