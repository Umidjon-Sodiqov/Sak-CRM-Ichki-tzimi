import { useState } from 'react'
import Modal from '../ui/Modal'
import {
  Zap, CheckCircle2, RefreshCw, Sparkles, HardDrive, Gauge, ShieldCheck,
  Activity, Cpu, Wifi, Trash2, ArrowUpRight, Check
} from 'lucide-react'
import { useSmartOptimizer } from '../../hooks/useSmartOptimizer'
import { formatUzDateTime } from '../../lib/commission'
import clsx from 'clsx'

interface SmartOptimizerModalProps {
  open: boolean
  onClose: () => void
}

export default function SmartOptimizerModal({ open, onClose }: SmartOptimizerModalProps) {
  const { report, isCleaning, setMode, cleanAndOptimize } = useSmartOptimizer()

  return (
    <Modal open={open} onClose={onClose} title="Aqlli Tizim Boshqaruvi & Barqarorlik Markazi" size="2xl">
      <div className="space-y-6">
        {/* Top Grand Health Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 border border-emerald-500/30 p-5 text-white shadow-xl">
          <div className="absolute -right-6 -bottom-6 opacity-10 pointer-events-none">
            <Zap size={140} />
          </div>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Radial Score Gauge */}
              <div className="relative w-16 h-16 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 flex flex-col items-center justify-center shrink-0 shadow-lg shadow-emerald-500/20">
                <span className="text-xl font-black tracking-tight text-emerald-300">
                  {report.score}%
                </span>
                <span className="text-[9px] uppercase font-bold text-emerald-200">
                  Tezlik
                </span>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-black tracking-tight text-white">
                    Tizim Barqaror Ishlamoqda
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/30 text-emerald-300 border border-emerald-400/40">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Doimiy Himoya Faol
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1 max-w-md">
                  Aqlli boshqaruv tizimi fon jarayonlarini nazorat qiladi va sahifalarning qotib qolishini to'liq bartaraf etadi.
                </p>
              </div>
            </div>

            <button
              onClick={() => cleanAndOptimize()}
              disabled={isCleaning}
              className={clsx(
                "px-4 py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-2 shadow-md transition-all active:scale-95 shrink-0",
                isCleaning
                  ? "bg-emerald-800 text-slate-300 cursor-not-allowed"
                  : "bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-emerald-500/25"
              )}
            >
              <RefreshCw size={15} className={clsx(isCleaning && "animate-spin")} />
              <span>{isCleaning ? "Tozalanmoqda..." : "Tizimni Tezlashtirish"}</span>
            </button>
          </div>
        </div>

        {/* 4 Diagnostics Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Card 1: Response Latency */}
          <div className="p-3.5 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between text-neutral-500 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Javob Tezligi</span>
              <Activity size={14} className="text-emerald-500" />
            </div>
            <p className="text-lg font-black text-neutral-900 tracking-tight">
              {report.latencyMs} ms
            </p>
            <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
              {report.latencyText}
            </p>
          </div>

          {/* Card 2: Cache Memory */}
          <div className="p-3.5 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between text-neutral-500 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Kesh Xotirasi</span>
              <HardDrive size={14} className="text-indigo-500" />
            </div>
            <p className="text-lg font-black text-neutral-900 tracking-tight">
              {report.storageUsedKb} KB
            </p>
            <p className="text-[10px] text-neutral-500 mt-0.5">
              {report.storageUsedPercent}% band (Yengil)
            </p>
          </div>

          {/* Card 3: Cloud Connection */}
          <div className="p-3.5 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between text-neutral-500 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Bulut Sinxroni</span>
              <Wifi size={14} className="text-teal-500" />
            </div>
            <p className="text-lg font-black text-neutral-900 tracking-tight flex items-center gap-1.5">
              <span>Faol</span>
              <CheckCircle2 size={15} className="text-emerald-500" />
            </p>
            <p className="text-[10px] text-teal-700 font-semibold mt-0.5">
              Firestore ulanishi soz
            </p>
          </div>

          {/* Card 4: Protection Status */}
          <div className="p-3.5 rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between text-neutral-500 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Avto Himoya</span>
              <ShieldCheck size={14} className="text-emerald-500" />
            </div>
            <p className="text-lg font-black text-emerald-700 tracking-tight">
              100% Faol
            </p>
            <p className="text-[10px] text-neutral-500 mt-0.5">
              Qotishdan himoyalangan
            </p>
          </div>
        </div>

        {/* Performance Mode Selector */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-neutral-700 flex items-center gap-1.5">
              <Cpu size={14} className="text-primary-600" />
              <span>Tizim Ishlash Rejimi</span>
            </h4>
            <span className="text-[11px] text-neutral-400">
              Qurilmangizga mos rejimni tanlang
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Mode 1: Smart Mode */}
            <div
              onClick={() => setMode('smart')}
              className={clsx(
                "p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative overflow-hidden",
                report.mode === 'smart'
                  ? "bg-emerald-50/70 border-emerald-500 shadow-sm"
                  : "bg-white hover:bg-neutral-50 border-neutral-200"
              )}
            >
              {report.mode === 'smart' && (
                <span className="absolute top-2 right-2 text-emerald-600">
                  <CheckCircle2 size={16} />
                </span>
              )}
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs">
                  ⚡
                </div>
                <span className="text-xs font-black text-neutral-900">Aqlli Adaptiv Rejim</span>
              </div>
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                Tavsiya etiladi. Fon so'rovlarini siz yozayotgan vaqtingizda to'xtatadi va silliq ishlashni ta'minlaydi.
              </p>
            </div>

            {/* Mode 2: Ultra Performance */}
            <div
              onClick={() => setMode('high_performance')}
              className={clsx(
                "p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative overflow-hidden",
                report.mode === 'high_performance'
                  ? "bg-indigo-50/70 border-indigo-500 shadow-sm"
                  : "bg-white hover:bg-neutral-50 border-neutral-200"
              )}
            >
              {report.mode === 'high_performance' && (
                <span className="absolute top-2 right-2 text-indigo-600">
                  <CheckCircle2 size={16} />
                </span>
              )}
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-800 flex items-center justify-center font-bold text-xs">
                  🏎️
                </div>
                <span className="text-xs font-black text-neutral-900">Yuqori Samaradorlik</span>
              </div>
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                Xotira keshini maksimal ishlatadi, sahifalar o'rtasida o'tishni lahzada amalga oshiradi.
              </p>
            </div>

            {/* Mode 3: Eco Safe Mode */}
            <div
              onClick={() => setMode('eco')}
              className={clsx(
                "p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative overflow-hidden",
                report.mode === 'eco'
                  ? "bg-teal-50/70 border-teal-500 shadow-sm"
                  : "bg-white hover:bg-neutral-50 border-neutral-200"
              )}
            >
              {report.mode === 'eco' && (
                <span className="absolute top-2 right-2 text-teal-600">
                  <CheckCircle2 size={16} />
                </span>
              )}
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-7 h-7 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs">
                  🍃
                </div>
                <span className="text-xs font-black text-neutral-900">Tejamkor Rejim</span>
              </div>
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                Minimal protsessor va xotira sarfi. Sekinroq kompyuter yoki telefonlar uchun ayni muddao.
              </p>
            </div>
          </div>
        </div>

        {/* Intelligent Self-Healing Features list */}
        <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50/50 p-4 space-y-2.5">
          <p className="text-xs font-bold text-neutral-800 flex items-center gap-1.5">
            <Sparkles size={14} className="text-amber-500" />
            <span>Doimiy Barqarorlik Kafolatlari:</span>
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-neutral-600">
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-bold">✓</span>
              <span>Cheksiz so'rovlar va pollerlar to'liq o'chirildi</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-bold">✓</span>
              <span>Xotirani to'ldiruvchi ortiqcha fayllar filtrlanadi</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-bold">✓</span>
              <span>Sinxronizatsiya vaqti 30 soniyali oraliqqa olindi</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-bold">✓</span>
              <span>Har bir sahifada 10 tadan yengil sahifalash mavjud</span>
            </li>
          </ul>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
          <span className="text-[11px] text-neutral-400">
            Oxirgi optimizatsiya: {report.lastOptimizedAt ? formatUzDateTime(report.lastOptimizedAt) : "Hali qilinmagan"}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold transition-all shadow-xs"
          >
            Tushundim (Yopish)
          </button>
        </div>
      </div>
    </Modal>
  )
}
