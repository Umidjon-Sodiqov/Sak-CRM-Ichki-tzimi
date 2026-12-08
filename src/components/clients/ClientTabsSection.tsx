import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Check,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Loader2,
  MessageSquare,
  Paperclip,
  Plane,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import clsx from 'clsx'
import type { Client, ClientAttachment, ClientNote, Payment, PaymentType } from '../../types'
import { EmptyState } from '../ui/States'
import { calculateClientFinancials } from '../../lib/commission'
import { openStoredFile, downloadStoredFile } from '../../lib/storage'
import { safeFormatDate, toSafeDate, toSafeTimeMs } from '../../lib/dateUtils'
import {
  formatClientCode,
  formatCurrencyUz,
  formatTimelineTime,
  getClientStatusMeta,
  type TimelineCategory,
  type TimelineEvent,
} from './clientDetailUtils'

const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  cash: 'Naqd',
  card: 'Karta',
  transfer: "O'tkazma",
  other: 'Boshqa',
}

function formatFileSize(bytes: number | null): string {
  if (!bytes) return '—'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getFileTypeBadge(mimeType: string | null) {
  if (!mimeType) return { label: 'DOC', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' }
  if (mimeType.startsWith('image/')) return { label: 'IMG', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300' }
  if (mimeType === 'application/pdf') return { label: 'PDF', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300' }
  if (mimeType.includes('word')) return { label: 'DOC', cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300' }
  if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) {
    return { label: 'XLS', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' }
  }
  return { label: 'FILE', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' }
}

interface ApplicationsTabProps {
  currentClientId: string
  applications: Client[]
  onNewApplication: () => void
}

export function ClientApplicationsTab({ currentClientId, applications, onNewApplication }: ApplicationsTabProps) {
  const navigate = useNavigate()

  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-bold text-[#151A35] dark:text-white">Mijoz arizalari</h3>
          <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5">
            Ushbu mijozga biriktirilgan barcha xizmat arizalari ({applications.length} ta)
          </p>
        </div>
        <button
          type="button"
          onClick={onNewApplication}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer"
        >
          <Plus size={15} />
          <span>Yangi ariza</span>
        </button>
      </div>

      {applications.length === 0 ? (
        <EmptyState
          icon={<Plane size={24} />}
          title="Arizalar topilmadi"
          description="Yangi ariza yaratish tugmasi orqali ariza qo'shishingiz mumkin"
        />
      ) : (
        <div className="space-y-3">
          {applications.map((app) => {
            const fin = calculateClientFinancials(app)
            const statusMeta = getClientStatusMeta(app.status, app.payment_status)
            const isCurrent = app.id === currentClientId

            return (
              <div
                key={app.id}
                onClick={() => {
                  if (!isCurrent) navigate(`/clients/${app.id}`)
                }}
                className={clsx(
                  'rounded-xl border p-4 transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
                  isCurrent
                    ? 'bg-indigo-50/60 dark:bg-indigo-950/25 border-[#635BFF]/40'
                    : 'bg-[#F8F9FD] dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-700 hover:border-[#635BFF]/50 cursor-pointer'
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-[#635BFF]">
                      {formatClientCode(app.id)}
                    </span>
                    <span className="text-sm font-bold text-[#151A35] dark:text-white truncate">
                      {app.service_type || 'Umumiy xizmat'}
                    </span>
                    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusMeta.pillClass}`}>
                      {statusMeta.label}
                    </span>
                    {isCurrent && (
                      <span className="inline-flex items-center rounded-md bg-[#635BFF] text-white px-2 py-0.5 text-[10px] font-semibold">
                        Joriy ariza
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#78819B] dark:text-slate-400">
                    Yaratilgan: {formatTimelineTime(app.created_at)}
                    {app.flight_details?.iata_route ? ` · Yo'nalish: ${app.flight_details.iata_route}` : ''}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 sm:text-right flex-shrink-0">
                  <div>
                    <p className="text-[10px] text-[#78819B] dark:text-slate-400">Kirim</p>
                    <p className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCurrencyUz(fin.revenue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#78819B] dark:text-slate-400">Sof foyda</p>
                    <p className="text-xs sm:text-sm font-bold text-[#151A35] dark:text-white tabular-nums">
                      {formatCurrencyUz(fin.netProfit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#78819B] dark:text-slate-400">Ulush (40%)</p>
                    <p className="text-xs sm:text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrencyUz(fin.commission)}
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface PaymentsTabProps {
  payments?: Payment[]
  canManage: boolean
  onOpenAddPayment: () => void
  onPrintReceipt: (payment: Payment) => void
  onRequestDeletePayment: (paymentId: string) => void
}

export function ClientPaymentsTab({
  payments,
  canManage,
  onOpenAddPayment,
  onPrintReceipt,
  onRequestDeletePayment,
}: PaymentsTabProps) {
  const paidTotal = payments?.filter((p) => p.payment_status === 'paid').reduce((s, p) => s + Number(p.amount), 0) ?? 0
  const pendingTotal =
    payments?.filter((p) => p.payment_status !== 'paid').reduce((s, p) => s + Number(p.amount), 0) ?? 0

  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-bold text-[#151A35] dark:text-white">To'lovlar tarixi</h3>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs">
            <span className="text-[#78819B] dark:text-slate-400">
              To'langan: <strong className="text-emerald-600 dark:text-emerald-400">{formatCurrencyUz(paidTotal)}</strong>
            </span>
            {pendingTotal > 0 && (
              <span className="text-[#78819B] dark:text-slate-400">
                Kutilmoqda: <strong className="text-amber-600 dark:text-amber-400">{formatCurrencyUz(pendingTotal)}</strong>
              </span>
            )}
          </div>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={onOpenAddPayment}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>To'lov qo'shish</span>
          </button>
        )}
      </div>

      {!payments?.length ? (
        <EmptyState
          icon={<CreditCard size={24} />}
          title="Hali to'lovlar yo'q"
          description="Mijoz bo'yicha to'lovlar qo'shilmagan"
        />
      ) : (
        <div className="space-y-2.5">
          {payments.map((pay) => (
            <div
              key={pay.id}
              className="flex items-center gap-3.5 rounded-xl bg-[#F8F9FD] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 px-4 py-3 group"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                <DollarSign size={16} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-[#151A35] dark:text-white tabular-nums">
                    {formatCurrencyUz(pay.amount)}
                  </span>
                  <span className="rounded-md bg-slate-200/70 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-semibold text-[#4B5572] dark:text-slate-200">
                    {PAYMENT_TYPE_LABELS[pay.payment_type] || 'Naqd'}
                  </span>
                  {pay.payment_status === 'paid' ? (
                    <span className="rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold">
                      To'landi
                    </span>
                  ) : (
                    <span className="rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold">
                      Kutilmoqda
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5 truncate">
                  {safeFormatDate(pay.payment_date, 'dd.MM.yyyy HH:mm', '—')}
                  {pay.description ? ` · ${pay.description}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onPrintReceipt(pay)}
                  className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer"
                  title="Chekni chop etish"
                >
                  <Printer size={15} />
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => onRequestDeletePayment(pay.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                    title="To'lovni o'chirish"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface DocumentsTabProps {
  attachments?: ClientAttachment[]
  canManage: boolean
  uploadingFile: boolean
  hasReceipt: boolean
  onTriggerUpload: () => void
  onOpenReceipt: () => void
  onRequestDeleteAttachment: (id: string) => void
}

export function ClientDocumentsTab({
  attachments,
  canManage,
  uploadingFile,
  hasReceipt,
  onTriggerUpload,
  onOpenReceipt,
  onRequestDeleteAttachment,
}: DocumentsTabProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#151A35] dark:text-white">Hujjatlar & Rasmiy cheklar</h3>
          <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5">
            Shartnomalar, pasport nusxalari, vizalar va to'lov kvitansiyalari
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasReceipt && (
            <button
              type="button"
              onClick={onOpenReceipt}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 transition-all cursor-pointer"
            >
              <Printer size={15} />
              <span>Kassa chekini ochish</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={onTriggerUpload}
              disabled={uploadingFile}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              {uploadingFile ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              <span>Hujjat yuklash</span>
            </button>
          )}
        </div>
      </div>

      {!attachments?.length ? (
        <EmptyState
          icon={<FileText size={24} />}
          title="Hujjatlar biriktirilmagan"
          description="Shartnoma, pasport yoki elektron chiptalarni yuklang"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {attachments.map((att) => {
            const typeBadge = getFileTypeBadge(att.file_type)
            return (
              <div
                key={att.id}
                className="flex items-center gap-3 rounded-xl bg-[#F8F9FD] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3.5 group"
              >
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${typeBadge.cls}`}>
                  {typeBadge.label}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#151A35] dark:text-white truncate">{att.file_name}</p>
                  <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5 truncate">
                    {safeFormatDate(att.created_at, 'dd.MM.yyyy', '—')} · {formatFileSize(att.file_size)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openStoredFile('client-files', att.storage_path, att.file_url)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-[#635BFF] hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Ochish"
                  >
                    <ExternalLink size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadStoredFile('client-files', att.storage_path, att.file_name, att.file_url)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-[#635BFF] hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Yuklab olish"
                  >
                    <Download size={14} />
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => onRequestDeleteAttachment(att.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      title="O'chirish"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface NotesTabProps {
  notes?: ClientNote[]
  noteText: string
  setNoteText: (v: string) => void
  isSubmitting: boolean
  onAddNote: () => void
}

export function ClientNotesTab({ notes, noteText, setNoteText, isSubmitting, onAddNote }: NotesTabProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
      <div className="mb-5">
        <h3 className="text-base font-bold text-[#151A35] dark:text-white">Ichki izohlar</h3>
        <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5">
          Menejerlar va kassirlar o'rtasidagi mijoz bo'yicha eslatmalar
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <textarea
          className="input flex-1 resize-none"
          rows={2}
          placeholder="Mijoz bo'yicha izoh yozing..."
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
        />
        <button
          type="button"
          onClick={onAddNote}
          disabled={!noteText.trim() || isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-50 sm:self-end"
        >
          {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          <span>Qo'shish</span>
        </button>
      </div>

      {!notes?.length ? (
        <EmptyState icon={<MessageSquare size={24} />} title="Izohlar yo'q" description="Birinchi izohni qoldiring" />
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <div key={note.id} className="flex gap-3">
              <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-[#635BFF] dark:text-indigo-300 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                {(note.author as any)?.full_name?.charAt(0) ?? 'M'}
              </div>
              <div className="flex-1 rounded-xl bg-[#F8F9FD] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-bold text-[#151A35] dark:text-white">
                    {(note.author as any)?.full_name || 'Xodim'}
                  </span>
                  <span className="text-[11px] text-[#78819B] dark:text-slate-400">
                    {toSafeDate(note.created_at)
                      ? formatDistanceToNow(toSafeDate(note.created_at)!, { addSuffix: true })
                      : '—'}
                  </span>
                </div>
                <p className="text-sm text-[#313954] dark:text-slate-200 whitespace-pre-wrap">{note.content}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface FilesTabProps {
  attachments?: ClientAttachment[]
  canManage: boolean
  uploadingFile: boolean
  onTriggerUpload: () => void
  onRequestDeleteAttachment: (id: string) => void
}

export function ClientFilesTab({
  attachments,
  canManage,
  uploadingFile,
  onTriggerUpload,
  onRequestDeleteAttachment,
}: FilesTabProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-bold text-[#151A35] dark:text-white">Biriktirilgan fayllar</h3>
          <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5">
            Jami {attachments?.length ?? 0} ta fayl saqlanmoqda
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={onTriggerUpload}
            disabled={uploadingFile}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-60"
          >
            {uploadingFile ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            <span>Fayl qo'shish</span>
          </button>
        )}
      </div>

      {!attachments?.length ? (
        <EmptyState
          icon={<Paperclip size={24} />}
          title="Fayllar mavjud emas"
          description="Mijoz uchun fayl biriktirilmagan"
        />
      ) : (
        <div className="space-y-2.5">
          {attachments.map((att) => {
            const badge = getFileTypeBadge(att.file_type)
            return (
              <div
                key={att.id}
                className="flex items-center gap-3 rounded-xl bg-[#F8F9FD] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 px-4 py-3 group"
              >
                <span className={`w-9 h-9 rounded-lg flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${badge.cls}`}>
                  {badge.label}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#151A35] dark:text-white truncate">{att.file_name}</p>
                  <p className="text-xs text-[#78819B] dark:text-slate-400 truncate">
                    {(att.uploader as any)?.full_name || 'Xodim'} · {safeFormatDate(att.created_at, 'dd.MM.yyyy', '—')} ·{' '}
                    {formatFileSize(att.file_size)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openStoredFile('client-files', att.storage_path, att.file_url)}
                    className="p-2 rounded-lg text-slate-500 hover:text-[#635BFF] hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Ochish"
                  >
                    <ExternalLink size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadStoredFile('client-files', att.storage_path, att.file_name, att.file_url)}
                    className="p-2 rounded-lg text-slate-500 hover:text-[#635BFF] hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Yuklab olish"
                  >
                    <Download size={14} />
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => onRequestDeleteAttachment(att.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      title="O'chirish"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface HistoryTabProps {
  events: TimelineEvent[]
}

export function ClientHistoryTab({ events }: HistoryTabProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | TimelineCategory>('all')

  const sortedEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return [...events]
      .filter((ev) => {
        if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false
        if (q) {
          return ev.title.toLowerCase().includes(q) || ev.subtitle.toLowerCase().includes(q)
        }
        return true
      })
      .sort((a, b) => toSafeTimeMs(b.timestamp) - toSafeTimeMs(a.timestamp))
  }, [events, searchQuery, categoryFilter])

  const filters: { id: 'all' | TimelineCategory; label: string }[] = [
    { id: 'all', label: 'Barchasi' },
    { id: 'payment', label: "To'lovlar" },
    { id: 'edit', label: 'Tahrirlar' },
    { id: 'document', label: 'Hujjatlar' },
    { id: 'note', label: 'Izohlar' },
    { id: 'message', label: 'Xabarlar' },
  ]

  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-bold text-[#151A35] dark:text-white">Ariza va harakatlar tarixi</h3>
          <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5">
            Tizimda qayd etilgan barcha amallar xronologiyasi
          </p>
        </div>

        <div className="relative w-full md:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA3BC]" />
          <input
            type="text"
            className="input pl-9 text-xs sm:text-sm"
            placeholder="Tarix bo'yicha qidirish..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Filter size={14} className="text-[#78819B]" />
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setCategoryFilter(f.id)}
            className={clsx(
              'rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
              categoryFilter === f.id
                ? 'bg-[#635BFF] text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-[#616A85] dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {sortedEvents.length === 0 ? (
        <EmptyState icon={<Clock size={24} />} title="Tarix topilmadi" description="Tanlangan filtr bo'yicha yozuv yo'q" />
      ) : (
        <div className="space-y-4">
          {sortedEvents.map((ev, idx) => {
            const isLast = idx === sortedEvents.length - 1
            return (
              <div key={ev.id} className="relative flex gap-3.5">
                {!isLast && (
                  <div className="absolute left-[11px] top-6 bottom-[-18px] w-0.5 bg-slate-200 dark:bg-slate-700" />
                )}
                <div
                  className={clsx(
                    'relative z-10 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5',
                    ev.state === 'done'
                      ? 'bg-emerald-500 text-white'
                      : ev.state === 'active'
                      ? 'bg-[#635BFF] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-600 text-slate-400'
                  )}
                >
                  {ev.state === 'done' ? <Check size={12} strokeWidth={2.8} /> : <span className="w-2 h-2 rounded-full bg-current" />}
                </div>
                <div className="flex-1 rounded-xl bg-[#F8F9FD] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#151A35] dark:text-white">{ev.title}</p>
                    <span className="text-xs text-[#78819B] dark:text-slate-400 tabular-nums">
                      {formatTimelineTime(ev.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#4B5572] dark:text-slate-300 mt-1">{ev.subtitle}</p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
