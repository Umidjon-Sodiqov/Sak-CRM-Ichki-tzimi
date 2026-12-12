import React from 'react'
import {
  FileText,
  Flag,
  CreditCard,
  User,
  Info,
  Lock,
  CheckCircle2,
  MessageSquare,
  ChevronDown,
} from 'lucide-react'
import clsx from 'clsx'
import type { Client, ClientStatus, PaymentStatus, Profile } from '../../../types'

const NOTES_SOFT_LIMIT = 500

interface ApplicationDetailsSectionProps {
  statusSectionRef: React.RefObject<HTMLElement>
  notesSectionRef: React.RefObject<HTMLDivElement>
  client: Client
  profiles: Profile[]
  isSuperAdmin: boolean
  canManage: boolean
  alreadyCompleted: boolean
  status: ClientStatus
  paymentStatus: PaymentStatus
  assignedTo: string
  notes: string
  onStatusChange: (value: ClientStatus) => void
  onPaymentStatusChange: (value: PaymentStatus) => void
  onAssignedToChange: (value: string) => void
  onNotesChange: (value: string) => void
}

export default function ApplicationDetailsSection({
  statusSectionRef,
  notesSectionRef,
  client,
  profiles,
  isSuperAdmin,
  canManage,
  alreadyCompleted,
  status,
  paymentStatus,
  assignedTo,
  notes,
  onStatusChange,
  onPaymentStatusChange,
  onAssignedToChange,
  onNotesChange,
}: ApplicationDetailsSectionProps) {
  const statusLocked = !isSuperAdmin || alreadyCompleted
  const paymentLocked = !isSuperAdmin || !alreadyCompleted
  const assignedManagerLabel =
    client.manager_name ||
    client.creator_name ||
    profiles.find((p) => p.id === client.assigned_to)?.full_name ||
    'Menejer'

  return (
    <section
      ref={statusSectionRef}
      id="edit-modal-section-status"
      data-section-id="status"
      aria-labelledby="edit-modal-status-heading"
      className="rounded-2xl border border-indigo-100/90 bg-white p-5 sm:p-6 shadow-[0_2px_12px_-4px_rgba(79,70,229,0.08)] scroll-mt-4"
    >
      {/* Section 3 Header */}
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
          <FileText size={19} strokeWidth={2} />
        </div>
        <div className="min-w-0">
          <h3
            id="edit-modal-status-heading"
            className="text-[15px] sm:text-base font-bold tracking-tight text-slate-900"
          >
            Ariza ma&apos;lumotlari
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Arizaning holati, to&apos;lov holati va mas&apos;ul menejer
          </p>
        </div>
      </div>

      {/* Three-Column Application Settings */}
      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
        {/* Ariza holati */}
        <div className="min-w-0">
          <label
            htmlFor="edit-client-status"
            className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800"
          >
            <Flag size={14} className="text-indigo-500 shrink-0" />
            <span>Ariza holati</span>
          </label>
          <div className="relative">
            <select
              id="edit-client-status"
              disabled={statusLocked}
              value={status}
              onChange={(e) => onStatusChange(e.target.value as ClientStatus)}
              className="edit-modal-field min-h-[48px] w-full appearance-none rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-4 pr-10 text-sm font-semibold text-slate-900 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="pending">Kutilmoqda</option>
              <option value="active">Faol</option>
              {alreadyCompleted && (
                <option value="completed">Yakunlandi (Tasdiqlangan)</option>
              )}
              <option value="inactive">Nofaol</option>
            </select>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </div>
          {!isSuperAdmin && (
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-amber-700">
              <Lock size={11} className="shrink-0" />
              <span>Ariza holatini faqat Super Admin o&apos;zgartira oladi</span>
            </p>
          )}
        </div>

        {/* To'lov holati */}
        <div className="min-w-0">
          <label
            htmlFor="edit-client-payment-status"
            className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800"
          >
            <CreditCard size={14} className="text-indigo-500 shrink-0" />
            <span>To&apos;lov holati</span>
          </label>
          <div className="relative">
            <select
              id="edit-client-payment-status"
              disabled={paymentLocked}
              value={paymentStatus}
              onChange={(e) => onPaymentStatusChange(e.target.value as PaymentStatus)}
              className="edit-modal-field min-h-[48px] w-full appearance-none rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-4 pr-10 text-sm font-semibold text-slate-900 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="pending">To&apos;lov kutilmoqda</option>
              {alreadyCompleted && (
                <option value="paid">To&apos;langan (Tasdiqlangan)</option>
              )}
            </select>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>

        {/* Mas'ul menejer */}
        <div className="min-w-0">
          <label
            htmlFor="edit-client-assigned-manager"
            className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800"
          >
            <User size={14} className="text-indigo-500 shrink-0" />
            <span>Mas&apos;ul menejer</span>
          </label>
          {isSuperAdmin ? (
            <div className="relative">
              <User
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                id="edit-client-assigned-manager"
                value={assignedTo}
                onChange={(e) => onAssignedToChange(e.target.value)}
                className="edit-modal-field min-h-[48px] w-full appearance-none rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-10 pr-10 text-sm font-semibold text-slate-900 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12"
              >
                <option value="">Tanlanmagan</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.role})
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
            </div>
          ) : (
            <div className="relative">
              <User
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="edit-client-assigned-manager"
                disabled
                value={assignedManagerLabel}
                className="edit-modal-field min-h-[48px] w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 py-3 pl-10 pr-4 text-sm font-semibold text-slate-600"
              />
            </div>
          )}
        </div>
      </div>

      {/* Subtle Orange Info Banner for Super Admin Payment Confirmation Rule */}
      {!alreadyCompleted ? (
        <div
          role="note"
          className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/90 px-3.5 py-2.5 text-xs font-medium text-amber-800"
        >
          <Info size={15} className="shrink-0 text-amber-600" />
          <span>To&apos;lov faqat Super Admin tasdig&apos;i bilan yakunlanadi.</span>
        </div>
      ) : (
        <div
          role="note"
          className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/85 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
          <span>To&apos;lov Super Admin tomonidan tasdiqlangan va ariza yakunlangan.</span>
        </div>
      )}

      {/* Section 4 — Qo'shimcha ma'lumot / Izohlar */}
      <div
        ref={notesSectionRef}
        id="edit-modal-section-notes"
        data-section-id="notes"
        className="mt-5 border-t border-slate-100 pt-5 scroll-mt-4"
      >
        <label
          htmlFor="edit-client-notes"
          className="mb-2.5 flex items-center gap-2 text-[13px] font-bold text-slate-800"
        >
          <MessageSquare size={15} className="text-indigo-500 shrink-0" />
          <span>Izohlar / Qo&apos;shimcha ma&apos;lumot</span>
        </label>
        <div className="relative">
          <textarea
            id="edit-client-notes"
            rows={3}
            disabled={!canManage}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Ariza bo'yicha qo'shimcha izoh..."
            className="edit-modal-field min-h-[104px] w-full resize-y rounded-xl border border-slate-200/95 bg-slate-50/45 px-4 py-3 pb-8 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
          />
          <span
            aria-live="polite"
            className={clsx(
              'pointer-events-none absolute bottom-2.5 right-3.5 text-[11px] font-semibold tabular-nums',
              notes.length > NOTES_SOFT_LIMIT ? 'text-amber-600' : 'text-slate-400'
            )}
          >
            {notes.length} / {NOTES_SOFT_LIMIT}
          </span>
        </div>
      </div>
    </section>
  )
}
