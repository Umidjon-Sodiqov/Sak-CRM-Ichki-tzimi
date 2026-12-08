import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Edit2,
  FileText,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Printer,
  Save,
  ShieldCheck,
  Trash2,
  User,
  Wallet,
  X,
  Loader2,
} from 'lucide-react'
import clsx from 'clsx'
import type { Client } from '../../types'
import { formatClientCode, formatShortDate, getClientStatusMeta } from './clientDetailUtils'

interface ClientProfileBannerProps {
  client: Client
  managerName: string
  canManage: boolean
  editing: boolean
  isSavingEdit: boolean
  hasReceipt: boolean
  onStartInlineEdit: () => void
  onSaveInlineEdit: () => void
  onCancelInlineEdit: () => void
  onOpenFinanceModal: () => void
  onOpenDocumentsTab: () => void
  onOpenMessageModal: () => void
  onOpenReceiptModal: () => void
  onDeleteClick: () => void
}

export default function ClientProfileBanner({
  client,
  managerName,
  canManage,
  editing,
  isSavingEdit,
  hasReceipt,
  onStartInlineEdit,
  onSaveInlineEdit,
  onCancelInlineEdit,
  onOpenFinanceModal,
  onOpenDocumentsTab,
  onOpenMessageModal,
  onOpenReceiptModal,
  onDeleteClick,
}: ClientProfileBannerProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    if (menuOpen) document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  const fullName = `${client.first_name || ''} ${client.last_name || ''}`.trim() || 'Mijoz'
  const clientCode = formatClientCode(client.id)
  const statusMeta = getClientStatusMeta(client.status, client.payment_status)

  return (
    <div className="space-y-3">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm">
        <Link
          to="/clients"
          className="inline-flex items-center gap-1.5 text-[#78819B] hover:text-[#151A35] dark:text-slate-400 dark:hover:text-white transition-colors font-medium"
        >
          <ArrowLeft size={15} />
          <span>Mijozlar & Arizalar</span>
        </Link>
        <ChevronRight size={14} className="text-[#9AA3BC] dark:text-slate-600" />
        <span className="font-semibold text-[#151A35] dark:text-white truncate">Mijoz tafsilotlari</span>
      </nav>

      {/* Hero Gradient Banner */}
      <div className="relative overflow-hidden rounded-[18px] bg-gradient-to-r from-[#5848F4] via-[#6B5CFA] to-[#8764F8] px-5 py-5 sm:px-7 sm:py-6 text-white shadow-[0_14px_34px_-12px_rgba(99,91,255,0.45)]">
        {/* Subtle decorative clouds & airplane vector background matching reference */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute left-1/3 -bottom-16 h-44 w-72 rounded-full bg-indigo-300/15 blur-2xl" />
          <svg
            className="hidden md:block absolute right-52 top-1/2 -translate-y-1/2 w-56 h-32 opacity-20 text-white"
            viewBox="0 0 240 120"
            fill="none"
          >
            <path
              d="M22 92C58 84 95 68 128 52M128 52L112 24L126 22L152 46L186 35C194 32 202 35 203 40C204 45 198 51 190 54L154 68L142 98L130 98L134 71L102 74L92 84L84 82L90 69L78 60L87 58L102 64L128 52Z"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="currentColor"
              fillOpacity="0.22"
            />
          </svg>
        </div>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          {/* Left Identity */}
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/85 backdrop-blur-sm text-[#5848F4] flex items-center justify-center flex-shrink-0 shadow-sm">
              <User size={28} strokeWidth={1.8} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                  {fullName}
                </h1>
                <span
                  title={statusMeta.label}
                  className="inline-flex items-center gap-1 rounded-full bg-white/15 backdrop-blur-xs px-2 py-0.5 text-[11px] font-semibold text-white border border-white/20"
                >
                  <CheckCircle2
                    size={13}
                    className={clsx(
                      client.status === 'active' || client.status === 'completed'
                        ? 'text-emerald-300'
                        : client.status === 'pending'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                    )}
                  />
                  <span>{statusMeta.label}</span>
                </span>
              </div>

              <p className="text-xs sm:text-sm text-white/80 mt-0.5 truncate">
                {client.company || "Kompaniya ko'rsatilmagan"}
              </p>

              {/* Metadata Chips */}
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 backdrop-blur-xs border border-white/15 px-2.5 py-1 text-xs font-medium text-white/95">
                  <span className="text-white/70">Mijoz ID:</span>
                  <span className="font-mono font-semibold">{clientCode}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 backdrop-blur-xs border border-white/15 px-2.5 py-1 text-xs font-medium text-white/95">
                  <User size={12} className="text-white/75" />
                  <span>Menejer: {managerName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 backdrop-blur-xs border border-white/15 px-2.5 py-1 text-xs font-medium text-white/95">
                  <Calendar size={12} className="text-white/75" />
                  <span>Yaratilgan: {formatShortDate(client.created_at)}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            {editing ? (
              <>
                <button
                  type="button"
                  onClick={onCancelInlineEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer"
                >
                  <X size={15} />
                  <span>Bekor qilish</span>
                </button>
                <button
                  type="button"
                  onClick={onSaveInlineEdit}
                  disabled={isSavingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSavingEdit ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  <span>Saqlash</span>
                </button>
              </>
            ) : (
              <>
                {canManage ? (
                  <button
                    type="button"
                    onClick={onStartInlineEdit}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-white/95 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#151A35] shadow-xs transition-all cursor-pointer"
                  >
                    <Edit2 size={14} className="text-[#635BFF]" />
                    <span>Tahrirlash</span>
                  </button>
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/20 px-3 py-2 text-xs font-semibold text-white/90"
                    title="Siz ushbu arizani tahrirlay olmaysiz"
                  >
                    <Lock size={13} />
                    <span>Faqat ko'rish</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={onOpenDocumentsTab}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#151A35] shadow-xs transition-all cursor-pointer"
                >
                  <FileText size={14} className="text-[#635BFF]" />
                  <span>Hujjatlar</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenMessageModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#151A35] shadow-xs transition-all cursor-pointer"
                >
                  <MessageSquare size={14} className="text-[#635BFF]" />
                  <span>Xabar</span>
                </button>

                {/* Qo'shimcha Dropdown */}
                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#151A35] shadow-xs transition-all cursor-pointer"
                  >
                    <MoreHorizontal size={15} className="text-[#635BFF]" />
                    <span>Qo'shimcha</span>
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50 text-[#151A35] dark:text-slate-100">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false)
                            onOpenFinanceModal()
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium hover:bg-indigo-50/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Wallet size={15} className="text-[#635BFF]" />
                          <span>Kirim & Chiqimni tahrirlash</span>
                        </button>
                      )}

                      {hasReceipt && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false)
                            onOpenReceiptModal()
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium hover:bg-emerald-50/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Printer size={15} className="text-emerald-600" />
                          <span>Chek chiqarish</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onOpenDocumentsTab()
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <ShieldCheck size={15} className="text-indigo-500" />
                        <span>Hujjatlar & Arxiv</span>
                      </button>

                      {canManage && (
                        <>
                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false)
                              onDeleteClick()
                            }}
                            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          >
                            <Trash2 size={15} />
                            <span>Mijozni o'chirish</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
