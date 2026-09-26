import React from 'react'
import toast, { Toast } from 'react-hot-toast'
import { Sparkles, DollarSign, X, CheckCircle2, TrendingUp, User, ArrowRight } from 'lucide-react'
import { formatUzbekCurrency } from '../../lib/services'
import { soundNotifier } from '../../lib/sound'

interface ManagerCommissionToastProps {
  t: Toast
  clientName: string
  serviceType: string
  revenue: number
  cost: number
  netProfit: number
  commission: number
  dailyTotal?: number
  onViewDetails?: () => void
}

export function ManagerCommissionToast({
  t,
  clientName,
  serviceType,
  revenue,
  cost,
  netProfit,
  commission,
  dailyTotal,
  onViewDetails,
}: ManagerCommissionToastProps) {
  return (
    <div
      className={`
        ${t.visible ? 'animate-enter' : 'animate-leave'}
        max-w-md w-full bg-white dark:bg-neutral-900 shadow-2xl rounded-2xl pointer-events-auto
        flex flex-col border-2 border-emerald-500 overflow-hidden ring-4 ring-emerald-500/20
      `}
      style={{
        boxShadow: '0 20px 25px -5px rgba(16, 185, 129, 0.25), 0 8px 10px -6px rgba(16, 185, 129, 0.2)'
      }}
    >
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-4 py-2.5 flex items-center justify-between text-white">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-xs">
            <Sparkles size={16} className="text-amber-300 animate-spin" style={{ animationDuration: '4s' }} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black tracking-wide uppercase">40% Sof Foyda Ulushi</span>
              <span className="px-1.5 py-0.2 text-[9px] font-bold bg-amber-400 text-neutral-900 rounded-full">
                Muvaffaqiyatli
              </span>
            </div>
            <p className="text-[10px] text-emerald-100 font-medium">Profilingizga muhrlandi va saqlandi</p>
          </div>
        </div>

        {/* Close button */}
        <button
          onClick={() => toast.dismiss(t.id)}
          className="p-1 rounded-lg text-emerald-100 hover:text-white hover:bg-white/20 transition-colors"
          title="Xabarni yopish"
        >
          <X size={16} />
        </button>
      </div>

      {/* Main Details Body */}
      <div className="p-4 space-y-3">
        {/* Client & Service */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">Mijoz & Xizmat</p>
            <p className="text-sm font-bold text-neutral-900 truncate mt-0.5">{clientName}</p>
            <p className="text-xs text-neutral-500 truncate">{serviceType}</p>
          </div>
          <div className="text-right flex-shrink-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800">
              40% Foiz
            </span>
          </div>
        </div>

        {/* Financial calculation breakdown */}
        <div className="bg-neutral-50 rounded-xl p-2.5 border border-neutral-100 space-y-1.5 text-xs">
          <div className="flex justify-between text-neutral-600">
            <span>Mijoz to'lovi (Kirim):</span>
            <span className="font-semibold text-neutral-800">{formatUzbekCurrency(revenue)}</span>
          </div>
          {cost > 0 && (
            <div className="flex justify-between text-neutral-600">
              <span>Davlat boji / Xarajat (Chiqim):</span>
              <span className="font-semibold text-rose-600">-{formatUzbekCurrency(cost)}</span>
            </div>
          )}
          <div className="flex justify-between text-neutral-700 pt-1 border-t border-neutral-200/60 font-medium">
            <span>Sof foyda (Kirim - Chiqim):</span>
            <span className="font-bold text-neutral-900">{formatUzbekCurrency(netProfit)}</span>
          </div>
        </div>

        {/* Highlighted 40% Commission Badge */}
        <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200/80 rounded-xl p-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide">
              Sizga hisoblangan ulush (40%):
            </p>
            <p className="text-2xl font-black text-emerald-700 tracking-tight mt-0.5">
              +{formatUzbekCurrency(commission)}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md">
            <DollarSign size={22} />
          </div>
        </div>

        {/* Daily total info if available */}
        {dailyTotal !== undefined && dailyTotal > 0 && (
          <div className="flex items-center justify-between text-xs text-neutral-500 px-1">
            <span className="flex items-center gap-1 font-medium">
              <TrendingUp size={13} className="text-emerald-600" />
              <span>Bugungi jamg'arilgan ulushingiz:</span>
            </span>
            <span className="font-bold text-neutral-900">{formatUzbekCurrency(dailyTotal)}</span>
          </div>
        )}

        {/* Footer Action Buttons */}
        <div className="pt-1 flex items-center gap-2">
          {onViewDetails && (
            <button
              onClick={() => {
                toast.dismiss(t.id)
                onViewDetails()
              }}
              className="flex-1 py-2 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Profilim & Ulushlarim</span>
              <ArrowRight size={13} />
            </button>
          )}
          <button
            onClick={() => toast.dismiss(t.id)}
            className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 size={14} />
            <span>Xabarni yopish</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Fires the Toastify-style rich notification for a manager's 40% commission
 */
export function showManagerCommissionToast(props: {
  clientName: string
  serviceType: string
  revenue: number
  cost: number
  netProfit: number
  commission: number
  dailyTotal?: number
  onViewDetails?: () => void
}) {
  // Play pleasant sound
  soundNotifier.playPaymentConfirmedSound()

  toast.custom(
    (t) => (
      <ManagerCommissionToast
        t={t}
        clientName={props.clientName}
        serviceType={props.serviceType}
        revenue={props.revenue}
        cost={props.cost}
        netProfit={props.netProfit}
        commission={props.commission}
        dailyTotal={props.dailyTotal}
        onViewDetails={props.onViewDetails}
      />
    ),
    {
      id: `commission_${Date.now()}`,
      duration: 8000,
      position: 'top-right',
    }
  )
}
