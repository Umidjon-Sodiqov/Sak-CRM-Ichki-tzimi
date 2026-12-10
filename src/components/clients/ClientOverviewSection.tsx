import type { ReactNode } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Edit2,
  FileUp,
  Info,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Plane,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  TrendingDown,
  TrendingUp,
  User,
  Zap,
  ChevronRight,
} from 'lucide-react'
import { format, startOfDay } from 'date-fns'
import clsx from 'clsx'
import type { Client, Payment, Profile } from '../../types'
import type { ServiceDefinition } from '../../lib/services'
import { formatUzbekCurrency } from '../../lib/services'
import {
  formatClientCode,
  formatCurrencyUz,
  formatTimelineTime,
  getClientStatusMeta,
  getWorkflowSteps,
  resolveWorkflowStage,
  type TimelineEvent,
} from './clientDetailUtils'
import { ClientFinancialSummaryCard } from './ClientFinancialKpis'

interface ClientOverviewSectionProps {
  client: Client
  payments?: Payment[]
  managerName: string
  creatorName: string
  revenue: number
  cost: number
  netProfit: number
  commission: number
  timelineEvents: TimelineEvent[]
  editing: boolean
  canManage: boolean
  isAdmin: boolean
  isSuperAdmin?: boolean
  isCashier?: boolean
  advancingStage?: boolean
  paymentError?: string | null
  formData: Record<string, string | null>
  setFormData: React.Dispatch<React.SetStateAction<Record<string, string | null>>>
  servicesList: ServiceDefinition[]
  profiles?: Profile[]
  onStartInlineEdit: () => void
  onSaveInlineEdit: () => void
  onCancelInlineEdit: () => void
  isSavingEdit: boolean
  onAdvanceStage?: (stage: 'review' | 'awaiting_payment') => void
  onOpenConfirmPayment?: () => void
  portalNode: ReactNode
  onNewApplication: () => void
  onAddPayment: () => void
  onUploadDocument: () => void
  onLeaveNote: () => void
  onSendMessage: () => void
  onViewAllHistory: () => void
}

export default function ClientOverviewSection({
  client,
  payments,
  managerName,
  creatorName,
  revenue,
  cost,
  netProfit,
  commission,
  timelineEvents,
  editing,
  canManage,
  isAdmin,
  isSuperAdmin = false,
  advancingStage = false,
  paymentError = null,
  formData,
  setFormData,
  servicesList,
  profiles,
  onStartInlineEdit,
  onSaveInlineEdit,
  onCancelInlineEdit,
  isSavingEdit,
  onAdvanceStage,
  onOpenConfirmPayment,
  portalNode,
  onNewApplication,
  onAddPayment,
  onUploadDocument,
  onLeaveNote,
  onSendMessage,
  onViewAllHistory,
}: ClientOverviewSectionProps) {
  const clientCode = formatClientCode(client.id)
  const stage = resolveWorkflowStage(client, payments)
  const statusMeta = getClientStatusMeta(client.status, client.payment_status, stage)
  const workflowSteps = getWorkflowSteps(client, payments)
  const isAlreadyCompleted =
    client.status === 'completed' || client.payment_status === 'completed' || stage === 'completed'
  const isBlockedOrInactive =
    client.status === 'blocked' || client.status === 'inactive' || client.status === 'expired'

  const renderEndTime = () => {
    if (!client.end_time) return '—'
    const endTime = new Date(client.end_time)
    if (Number.isNaN(endTime.getTime())) return '—'
    const now = new Date()
    const diffDays = Math.round((startOfDay(endTime).getTime() - startOfDay(now).getTime()) / (1000 * 60 * 60 * 24))
    if (diffDays < 0) {
      return (
        <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-semibold">
          <span>{format(endTime, 'dd.MM.yyyy HH:mm')}</span>
          <span className="text-[10px] rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 px-1.5 py-0.5">
            Muddati o'tgan
          </span>
        </span>
      )
    }
    if (diffDays <= 3) {
      return (
        <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold">
          <span>{format(endTime, 'dd.MM.yyyy HH:mm')}</span>
          <span className="text-[10px] rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 px-1.5 py-0.5">
            {diffDays === 0 ? 'Bugun' : `${diffDays} kunda`}
          </span>
        </span>
      )
    }
    return <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{format(endTime, 'dd.MM.yyyy HH:mm')}</span>
  }

  const infoItems = [
    {
      icon: Briefcase,
      label: 'Xizmat turi',
      value: client.service_type || 'Belgilanmagan',
      valueClass: 'text-[#151A35] dark:text-white font-semibold',
    },
    {
      icon: Phone,
      label: 'Telefon',
      value: client.phone || '—',
      valueClass: 'text-[#151A35] dark:text-white font-semibold',
    },
    {
      icon: TrendingUp,
      label: "Kirim (Mijoz to'lovi)",
      value: formatCurrencyUz(revenue),
      valueClass: 'text-emerald-600 dark:text-emerald-400 font-bold tabular-nums',
    },
    {
      icon: TrendingDown,
      label: 'Chiqim (Tannarx / Boj)',
      value: cost > 0 ? `-${formatCurrencyUz(cost)}` : formatCurrencyUz(0),
      valueClass: 'text-[#151A35] dark:text-white font-bold tabular-nums',
    },
    {
      icon: DollarSign,
      label: 'Sof foyda',
      value: formatCurrencyUz(netProfit),
      valueClass: 'text-[#151A35] dark:text-white font-bold tabular-nums',
    },
    {
      icon: Mail,
      label: 'Email',
      value: client.email || '—',
      valueClass: 'text-[#151A35] dark:text-white font-semibold break-all',
    },
    {
      icon: Building2,
      label: 'Kompaniya',
      value: client.company || '—',
      valueClass: 'text-[#151A35] dark:text-white font-semibold',
    },
    {
      icon: User,
      label: "Mas'ul menejer",
      value: managerName,
      valueClass: 'text-[#151A35] dark:text-white font-semibold',
    },
    {
      icon: Calendar,
      label: 'Tugash vaqti',
      value: renderEndTime(),
      valueClass: 'text-[#151A35] dark:text-white font-semibold',
    },
  ]

  const previewKirim = parseFloat(formData.service_price || formData.amount || '0') || 0
  const previewChiqim = parseFloat(formData.service_cost || '0') || 0
  const previewProfit = Math.max(0, previewKirim - previewChiqim)
  const previewCommission = Math.round(previewProfit * 0.4)

  // Show top 4 core lifecycle milestones in right card
  const compactTimeline = timelineEvents.slice(0, 4)

  return (
    <div className="space-y-5">
      {/* Top 3-column bento matching reference proportions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT: Mijoz ma'lumotlari */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center">
                <User size={16} />
              </div>
              <h2 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white">
                Mijoz ma'lumotlari
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold font-mono text-[#4B5572] dark:text-slate-300">
                ID: {clientCode}
              </span>
              {canManage && !editing && (
                <button
                  type="button"
                  onClick={onStartInlineEdit}
                  className="p-1.5 rounded-lg text-[#78819B] hover:text-[#635BFF] hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Tezkor tahrirlash"
                >
                  <Edit2 size={14} />
                </button>
              )}
            </div>
          </div>

          {editing ? (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="label">Ism *</label>
                <input
                  className="input"
                  value={formData.first_name ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, first_name: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Familiya</label>
                <input
                  className="input"
                  value={formData.last_name ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, last_name: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Telefon *</label>
                <input
                  className="input"
                  value={formData.phone ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Xizmat turi</label>
                <select
                  className="input"
                  value={formData.service_type ?? ''}
                  onChange={(e) => {
                    const srvName = e.target.value
                    const found = servicesList.find((s) => s.name === srvName)
                    setFormData((f) => ({
                      ...f,
                      service_type: srvName,
                      service_price: found && found.kirim > 0 ? String(found.kirim) : f.service_price,
                      amount: found && found.kirim > 0 ? String(found.kirim) : f.amount,
                      service_cost: found && found.chiqim > 0 ? String(found.chiqim) : f.service_cost,
                    }))
                  }}
                >
                  <option value="">-- Xizmatni tanlang --</option>
                  {formData.service_type && !servicesList.some((s) => s.name === formData.service_type) && (
                    <option value={formData.service_type}>{formData.service_type}</option>
                  )}
                  {servicesList.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({formatUzbekCurrency(s.kirim)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label font-bold text-emerald-700 dark:text-emerald-400">Kirim (so'm) *</label>
                <input
                  className="input font-mono font-bold text-emerald-700"
                  type="number"
                  min="0"
                  value={formData.service_price ?? formData.amount ?? ''}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, service_price: e.target.value, amount: e.target.value }))
                  }
                />
              </div>
              <div>
                <label className="label font-bold text-rose-700 dark:text-rose-400">Chiqim (so'm)</label>
                <input
                  className="input font-mono font-bold text-rose-700"
                  type="number"
                  min="0"
                  value={formData.service_cost ?? '0'}
                  onChange={(e) => setFormData((f) => ({ ...f, service_cost: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input
                  className="input"
                  type="email"
                  value={formData.email ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Kompaniya</label>
                <input
                  className="input"
                  value={formData.company ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, company: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Status</label>
                <select
                  className="input disabled:opacity-70 disabled:cursor-not-allowed"
                  value={formData.status ?? 'pending'}
                  onChange={(e) => setFormData((f) => ({ ...f, status: e.target.value }))}
                  disabled={!isSuperAdmin || isAlreadyCompleted}
                >
                  <option value="pending">Kutilmoqda</option>
                  <option value="active">Faol</option>
                  {isAlreadyCompleted && <option value="completed">Yakunlandi</option>}
                  <option value="inactive">Nofaol</option>
                  <option value="expired">Muddati o&apos;tgan</option>
                  <option value="blocked">Bloklangan</option>
                </select>
                {!isSuperAdmin ? (
                  <p className="text-[11px] text-[#78819B] mt-1 flex items-center gap-1">
                    <Lock size={10} />
                    <span>Ariza holatini faqat Super Admin o&apos;zgartira oladi</span>
                  </p>
                ) : !isAlreadyCompleted ? (
                  <p className="text-[11px] text-[#78819B] mt-1">
                    Yakunlash faqat Super Admin to&apos;lov tasdig&apos;i orqali bajariladi
                  </p>
                ) : null}
              </div>
              <div>
                <label className="label">Tugash vaqti</label>
                <input
                  className="input"
                  type="datetime-local"
                  value={formData.end_time ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, end_time: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Mas'ul menejer</label>
                {isAdmin ? (
                  <select
                    className="input"
                    value={formData.assigned_to ?? ''}
                    onChange={(e) => setFormData((f) => ({ ...f, assigned_to: e.target.value }))}
                  >
                    <option value="">Tanlanmagan</option>
                    {profiles?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input className="input opacity-75 cursor-not-allowed" disabled value={managerName} />
                )}
              </div>
              <div className="sm:col-span-2 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-indigo-900 dark:text-indigo-200">
                  Sof foyda: {formatCurrencyUz(previewProfit)}
                </span>
                <span className="font-bold text-amber-700 dark:text-amber-300">
                  Ulush (40%): {formatCurrencyUz(previewCommission)}
                </span>
              </div>
              <div className="sm:col-span-2">
                <label className="label">Izohlar</label>
                <textarea
                  className="input"
                  rows={2}
                  value={formData.notes ?? ''}
                  onChange={(e) => setFormData((f) => ({ ...f, notes: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-1">
                <button type="button" onClick={onCancelInlineEdit} className="btn-secondary btn-sm">
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={onSaveInlineEdit}
                  disabled={isSavingEdit}
                  className="btn-primary btn-sm"
                >
                  {isSavingEdit ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex-1 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
                {infoItems.map((item) => {
                  const Icon = item.icon
                  return (
                    <div key={item.label} className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-indigo-50/80 dark:bg-slate-800 text-[#635BFF] dark:text-indigo-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Icon size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[#78819B] dark:text-slate-400">{item.label}</p>
                        <div className={`text-xs sm:text-sm mt-0.5 truncate ${item.valueClass}`}>{item.value}</div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {client.notes && (
                <div className="rounded-xl bg-[#F7F8FC] dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 p-3">
                  <p className="text-[11px] font-semibold text-[#78819B] dark:text-slate-400 mb-1">Izoh</p>
                  <p className="text-xs sm:text-sm text-[#151A35] dark:text-slate-200 leading-relaxed">{client.notes}</p>
                </div>
              )}

              {client.flight_details &&
                (client.flight_details.iata_route || client.flight_details.flight_date || client.flight_details.pnr) && (
                  <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/40 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sky-900 dark:text-sky-200 font-bold text-xs">
                        <Plane size={14} className="text-sky-600" />
                        <span>Aviachipta & Reys</span>
                      </div>
                      <span className="text-[10px] font-semibold bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded-md">
                        Avia xizmati
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-sky-700 dark:text-sky-400 block">Yo'nalish</span>
                        <strong className="font-mono text-sky-950 dark:text-white">{client.flight_details.iata_route || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-sky-700 dark:text-sky-400 block">Uchish sanasi</span>
                        <strong className="text-sky-950 dark:text-white">{client.flight_details.flight_date || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-sky-700 dark:text-sky-400 block">Aviakompaniya</span>
                        <strong className="text-sky-950 dark:text-white">{client.flight_details.airline || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-sky-700 dark:text-sky-400 block">PNR</span>
                        <strong className="font-mono text-sky-950 dark:text-white">{client.flight_details.pnr || '—'}</strong>
                      </div>
                    </div>
                  </div>
                )}

              {client.sim_details && (client.sim_details.operator || client.sim_details.phone_number) && (
                <div className="rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/40 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-violet-900 dark:text-violet-200 font-bold text-xs">
                    <Smartphone size={14} className="text-violet-600" />
                    <span>SIM Karta Ma'lumotlari</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] text-violet-700 dark:text-violet-400 block">Operator</span>
                      <strong className="text-violet-950 dark:text-white">{client.sim_details.operator || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-violet-700 dark:text-violet-400 block">Raqam</span>
                      <strong className="font-mono text-violet-950 dark:text-white">{client.sim_details.phone_number || '—'}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* CENTER: Ariza holati + Muhim ma'lumotlar */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Card 1: Ariza holati (4-step progress) */}
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)]">
            <div className="flex items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center">
                  <Clock size={16} />
                </div>
                <h2 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white">Ariza holati</h2>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${statusMeta.pillClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
            </div>

            {/* Horizontal 4-Step Progress Tracker */}
            <div className="relative pt-1">
              {/* Continuous background rail across centers of 4 columns (12.5% to 87.5%) */}
              <div className="pointer-events-none absolute top-[17px] left-[12.5%] right-[12.5%] h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className={clsx(
                    'h-full rounded-full transition-all duration-700 ease-out',
                    stage === 'completed'
                      ? 'bg-emerald-500 animate-stage-glow'
                      : stage === 'awaiting_payment'
                      ? 'bg-gradient-to-r from-emerald-500 via-[#635BFF] to-amber-500'
                      : stage === 'review'
                      ? 'bg-gradient-to-r from-emerald-500 to-[#635BFF]'
                      : 'bg-emerald-500'
                  )}
                  style={{
                    width:
                      stage === 'completed'
                        ? '100%'
                        : stage === 'awaiting_payment'
                        ? '66.66%'
                        : stage === 'review'
                        ? '33.33%'
                        : '0%',
                  }}
                />
              </div>

              <div className="relative flex items-start justify-between gap-1">
                {workflowSteps.map((step) => {
                  const isReviewCurrent = step.state === 'current' && step.key === 'review'
                  const isPaymentCurrent = step.state === 'current' && step.key === 'payment'

                  return (
                    <div key={step.key} className="relative flex-1 flex flex-col items-center text-center">
                      <div className="relative flex items-center justify-center">
                        {isReviewCurrent && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-full bg-[#635BFF]/35 animate-ping"
                          />
                        )}
                        {isPaymentCurrent && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-full bg-amber-400/35 animate-ping"
                          />
                        )}
                        <div
                          className={clsx(
                            'relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all duration-300',
                            step.state === 'done'
                              ? clsx(
                                  'bg-emerald-500 border-emerald-500 text-white shadow-xs',
                                  stage === 'completed' && 'ring-4 ring-emerald-500/15'
                                )
                              : isReviewCurrent
                              ? 'bg-[#635BFF] border-[#635BFF] text-white ring-4 ring-indigo-100 dark:ring-indigo-500/20'
                              : isPaymentCurrent
                              ? 'bg-amber-500 border-amber-500 text-white ring-4 ring-amber-100 dark:ring-amber-500/20'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-400'
                          )}
                        >
                          {step.state === 'done' ? (
                            <Check size={13} strokeWidth={2.8} className="animate-check-pop" />
                          ) : step.state === 'current' ? (
                            <span className="w-2 h-2 rounded-full bg-white" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-500" />
                          )}
                        </div>
                      </div>
                      <span
                        className={clsx(
                          'mt-2 text-[11px] leading-tight font-semibold px-0.5 transition-colors',
                          step.state === 'done'
                            ? stage === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[#151A35] dark:text-slate-200'
                            : isReviewCurrent
                            ? 'text-[#635BFF] dark:text-indigo-400'
                            : isPaymentCurrent
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-[#78819B] dark:text-slate-500'
                        )}
                      >
                        {step.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Contextual workflow status & actions */}
            <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              {paymentError && stage !== 'completed' && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 p-3 flex items-start justify-between gap-2 text-xs text-rose-700 dark:text-rose-200">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                    <span className="leading-snug">{paymentError}</span>
                  </div>
                  {isSuperAdmin && onOpenConfirmPayment && (
                    <button
                      type="button"
                      onClick={onOpenConfirmPayment}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white transition-colors cursor-pointer"
                    >
                      <RefreshCw size={11} />
                      <span>Qayta urinish</span>
                    </button>
                  )}
                </div>
              )}

              {stage === 'completed' ? (
                <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-700/40 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-semibold min-w-0">
                    <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">
                      To&apos;lov tasdiqlandi · Yakunlandi
                      {client.confirmed_by_name ? ` (${client.confirmed_by_name})` : ''}
                    </span>
                  </div>
                  {client.cashier_confirmed_at && (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                      {formatTimelineTime(client.cashier_confirmed_at)}
                    </span>
                  )}
                </div>
              ) : isBlockedOrInactive ? (
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <Lock size={13} className="shrink-0" />
                  <span>Ushbu ariza faol emas — bosqichlarni o&apos;zgartirib bo&apos;lmaydi.</span>
                </div>
              ) : stage === 'created' ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#616A85] dark:text-slate-400">
                    {isSuperAdmin
                      ? "Ariza yaratildi. Ko'rib chiqishga qabul qilish tayyor."
                      : "Ariza yaratildi — Super Admin ko'rib chiqishi kutilmoqda"}
                  </span>
                  {isSuperAdmin && onAdvanceStage ? (
                    <button
                      type="button"
                      disabled={advancingStage}
                      onClick={() => onAdvanceStage('review')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-60"
                    >
                      {advancingStage ? <Loader2 size={13} className="animate-spin" /> : <ArrowRight size={13} />}
                      <span>Ko&apos;rib chiqishga qabul qilish</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-[#5B647D] dark:text-slate-300">
                      <Lock size={11} />
                      <span>Faqat o&apos;qish rejimi</span>
                    </span>
                  )}
                </div>
              ) : stage === 'review' ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#635BFF] dark:text-indigo-300 font-medium">
                    Hujjatlar va ma&apos;lumotlar ko&apos;rib chiqilmoqda
                  </span>
                  {isSuperAdmin && onAdvanceStage ? (
                    <button
                      type="button"
                      disabled={advancingStage}
                      onClick={() => onAdvanceStage('awaiting_payment')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-60"
                    >
                      {advancingStage ? <Loader2 size={13} className="animate-spin" /> : <ArrowRight size={13} />}
                      <span>To&apos;lov kutilmoqda ga o&apos;tkazish</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-[#635BFF] dark:text-indigo-300">
                      <Lock size={11} />
                      <span>Super Admin tekshirmoqda</span>
                    </span>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-700/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 font-medium flex items-center gap-2">
                    <Clock size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>To&apos;lov kutilmoqda — To&apos;lov tasdiqlangach ariza yakunlanadi</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {isSuperAdmin && onOpenConfirmPayment ? (
                      <button
                        type="button"
                        onClick={onOpenConfirmPayment}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer"
                      >
                        <CheckCircle2 size={14} />
                        <span>To&apos;lovni tasdiqlash</span>
                      </button>
                    ) : (
                      <div className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-[#5B647D] dark:text-slate-300">
                        <Lock size={13} />
                        <span>To&apos;lovni faqat Super Admin tasdiqlaydi</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Muhim ma'lumotlar */}
          <div className="flex-1 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center">
                  <Info size={16} />
                </div>
                <h2 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white">Muhim ma'lumotlar</h2>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-1">
                <div className="flex items-center justify-between py-2.5 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 text-[#616A85] dark:text-slate-400">
                    <Calendar size={14} className="text-[#635BFF]" />
                    <span>Yaratilgan</span>
                  </span>
                  <span className="font-semibold text-[#151A35] dark:text-white tabular-nums">
                    {formatTimelineTime(client.created_at)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 text-[#616A85] dark:text-slate-400">
                    <Clock size={14} className="text-[#635BFF]" />
                    <span>Yangilangan</span>
                  </span>
                  <span className="font-semibold text-[#151A35] dark:text-white tabular-nums">
                    {formatTimelineTime(client.updated_at)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 text-[#616A85] dark:text-slate-400">
                    <User size={14} className="text-[#635BFF]" />
                    <span>Qo'shgan</span>
                  </span>
                  <span className="font-semibold text-[#151A35] dark:text-white">{creatorName}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#78819B] dark:text-slate-400">
                  Mijoz Portali
                </span>
              </div>
              {portalNode}
            </div>
          </div>
        </div>

        {/* RIGHT: Ariza tarixi */}
        <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center">
                  <Clock size={16} />
                </div>
                <h2 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white">Ariza tarixi</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              {compactTimeline.map((item, idx) => {
                const isLast = idx === compactTimeline.length - 1
                return (
                  <div key={item.id} className="relative flex gap-3">
                    {!isLast && (
                      <div className="absolute left-[11px] top-6 bottom-[-18px] w-0.5 bg-slate-200 dark:bg-slate-700" />
                    )}
                    <div
                      className={clsx(
                        'relative z-10 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5',
                        item.state === 'done'
                          ? 'bg-emerald-500 text-white'
                          : item.state === 'active'
                          ? 'bg-[#635BFF] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-600 text-slate-400'
                      )}
                    >
                      {item.state === 'done' ? (
                        <Check size={12} strokeWidth={2.8} />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-current" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pb-1">
                      <p className="text-xs sm:text-sm font-bold text-[#151A35] dark:text-white leading-snug">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#78819B] dark:text-slate-400 mt-0.5 tabular-nums">
                        {formatTimelineTime(item.timestamp)}
                      </p>
                      <p className="text-[11px] text-[#616A85] dark:text-slate-300 mt-0.5 leading-snug">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onViewAllHistory}
            className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 w-full flex items-center justify-between text-xs font-semibold text-[#635BFF] hover:text-[#4F46E5] transition-colors cursor-pointer"
          >
            <span>To'liq tarixni ko'rish</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Bottom Row: Tezkor amallar + Moliyaviy ko'rsatkichlar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] flex flex-col justify-between">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center">
              <Zap size={16} />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white">Tezkor amallar</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onNewApplication}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer"
            >
              <Plus size={15} />
              <span>Yangi ariza</span>
            </button>

            <button
              type="button"
              onClick={onAddPayment}
              disabled={!canManage}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#4F46E5] dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/30 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CreditCard size={15} />
              <span>To'lov qo'shish</span>
            </button>

            <button
              type="button"
              onClick={onUploadDocument}
              disabled={!canManage}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#151A35] dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileUp size={15} className="text-[#635BFF]" />
              <span>Hujjat yuklash</span>
            </button>

            <button
              type="button"
              onClick={onLeaveNote}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#151A35] dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer"
            >
              <MessageSquare size={15} className="text-[#635BFF]" />
              <span>Izoh qoldirish</span>
            </button>

            <button
              type="button"
              onClick={onSendMessage}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#151A35] dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer"
            >
              <Send size={14} className="text-[#635BFF]" />
              <span>Xabar yuborish</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <ClientFinancialSummaryCard
            revenue={revenue}
            cost={cost}
            netProfit={netProfit}
            commission={commission}
          />
        </div>
      </div>
    </div>
  )
}
