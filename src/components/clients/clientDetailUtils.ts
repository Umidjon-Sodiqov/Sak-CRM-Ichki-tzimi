import { format } from 'date-fns'
import type { ActivityLog, Client, ClientAttachment, ClientNote, ClientStatus, Payment } from '../../types'
import { toSafeDate, safeFormatDate } from '../../lib/dateUtils'

export function formatClientCode(id: string): string {
  if (!id) return '#C-00000'
  // Keep deterministic short numeric/alphanumeric code from Firestore ID
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 90000
  }
  const num = 10000 + Math.abs(hash)
  return `#C-${num}`
}

export function formatCurrencyUz(amount: number): string {
  return `${new Intl.NumberFormat('uz-UZ').format(Math.round(amount || 0))} so'm`
}

export function resolveWorkflowStage(
  client: Client,
  _payments?: Payment[]
): 'created' | 'review' | 'awaiting_payment' | 'completed' {
  if (
    client.status === 'completed' ||
    client.payment_status === 'completed' ||
    client.workflow_stage === 'completed'
  ) {
    return 'completed'
  }
  if (
    client.workflow_stage === 'created' ||
    client.workflow_stage === 'review' ||
    client.workflow_stage === 'awaiting_payment'
  ) {
    return client.workflow_stage
  }
  if (client.status === 'active') {
    return 'awaiting_payment'
  }
  if (client.updated_at && client.created_at && client.updated_at !== client.created_at) {
    return 'review'
  }
  return 'created'
}

export function getClientStatusMeta(
  status: ClientStatus | string,
  paymentStatus?: string | null,
  workflowStage?: string | null
) {
  if (status === 'completed' || paymentStatus === 'completed' || workflowStage === 'completed') {
    return {
      label: 'Yakunlandi',
      pillClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      dotClass: 'bg-emerald-500',
    }
  }
  if (workflowStage === 'awaiting_payment') {
    return {
      label: "To'lov kutilmoqda",
      pillClass: 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      dotClass: 'bg-amber-500',
    }
  }
  if (workflowStage === 'review') {
    return {
      label: "Ko'rib chiqilmoqda",
      pillClass: 'bg-indigo-50 text-[#635BFF] border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      dotClass: 'bg-[#635BFF]',
    }
  }
  if (workflowStage === 'created') {
    return {
      label: 'Yaratildi',
      pillClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      dotClass: 'bg-emerald-500',
    }
  }
  switch (status) {
    case 'active':
      return {
        label: 'Faol',
        pillClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
        dotClass: 'bg-emerald-500',
      }
    case 'pending':
      return {
        label: 'Kutilmoqda',
        pillClass: 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
        dotClass: 'bg-amber-500',
      }
    case 'expired':
      return {
        label: "Muddati o'tgan",
        pillClass: 'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
        dotClass: 'bg-rose-500',
      }
    case 'blocked':
      return {
        label: 'Bloklangan',
        pillClass: 'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
        dotClass: 'bg-rose-500',
      }
    case 'inactive':
    default:
      return {
        label: 'Nofaol',
        pillClass: 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        dotClass: 'bg-slate-400',
      }
  }
}

export interface WorkflowStep {
  key: 'created' | 'review' | 'payment' | 'completed'
  label: string
  state: 'done' | 'current' | 'upcoming'
}

export function getWorkflowSteps(client: Client, payments?: Payment[]): WorkflowStep[] {
  const stage = resolveWorkflowStage(client, payments)

  if (stage === 'completed') {
    return [
      { key: 'created', label: 'Yaratildi', state: 'done' },
      { key: 'review', label: "Ko'rib chiqilmoqda", state: 'done' },
      { key: 'payment', label: "To'lov tasdiqlandi", state: 'done' },
      { key: 'completed', label: 'Yakunlandi', state: 'done' },
    ]
  }

  if (stage === 'awaiting_payment') {
    return [
      { key: 'created', label: 'Yaratildi', state: 'done' },
      { key: 'review', label: "Ko'rib chiqilmoqda", state: 'done' },
      { key: 'payment', label: "To'lov kutilmoqda", state: 'current' },
      { key: 'completed', label: 'Yakunlandi', state: 'upcoming' },
    ]
  }

  if (stage === 'review') {
    return [
      { key: 'created', label: 'Yaratildi', state: 'done' },
      { key: 'review', label: "Ko'rib chiqilmoqda", state: 'current' },
      { key: 'payment', label: "To'lov kutilmoqda", state: 'upcoming' },
      { key: 'completed', label: 'Yakunlandi', state: 'upcoming' },
    ]
  }

  return [
    { key: 'created', label: 'Yaratildi', state: 'done' },
    { key: 'review', label: "Ko'rib chiqilmoqda", state: 'upcoming' },
    { key: 'payment', label: "To'lov kutilmoqda", state: 'upcoming' },
    { key: 'completed', label: 'Yakunlandi', state: 'upcoming' },
  ]
}

export type TimelineCategory = 'lifecycle' | 'payment' | 'document' | 'note' | 'edit' | 'message'

export interface TimelineEvent {
  id: string
  title: string
  subtitle: string
  timestamp: string | null
  state: 'done' | 'active' | 'upcoming'
  category: TimelineCategory
}

export function buildClientTimeline(params: {
  client: Client
  managerName: string
  creatorName: string
  payments?: Payment[]
  attachments?: ClientAttachment[]
  notes?: ClientNote[]
  activityLogs?: ActivityLog[]
}): TimelineEvent[] {
  const { client, managerName, creatorName, payments = [], attachments = [], notes = [], activityLogs = [] } = params
  const events: TimelineEvent[] = []
  const stage = resolveWorkflowStage(client, payments)

  events.push({
    id: 'created',
    title: 'Ariza yaratildi',
    subtitle: creatorName && creatorName !== '-' ? `${creatorName} tomonidan` : `${managerName} tomonidan`,
    timestamp: client.created_at || null,
    state: 'done',
    category: 'lifecycle',
  })

  const reviewTs = client.reviewed_at || (stage !== 'created' ? client.updated_at : null)
  const paidPayment = payments.find((p) => p.payment_status === 'paid')

  events.push({
    id: 'review',
    title: "Ko'rib chiqilmoqda",
    subtitle:
      stage === 'awaiting_payment' || stage === 'completed'
        ? "Hujjatlar va ma'lumotlar tekshiruvdan o'tdi"
        : stage === 'review'
        ? "Hujjatlar va ma'lumotlar tekshirilmoqda"
        : "Ko'rib chiqish navbatida",
    timestamp: reviewTs || null,
    state:
      stage === 'awaiting_payment' || stage === 'completed'
        ? 'done'
        : stage === 'review'
        ? 'active'
        : 'upcoming',
    category: 'lifecycle',
  })

  if (stage === 'completed') {
    events.push({
      id: 'payment-done',
      title: "To'lov qabul qilindi",
      subtitle: paidPayment
        ? `${formatCurrencyUz(paidPayment.amount)} · ${client.confirmed_by_name || 'Super Admin'} tasdiqladi`
        : `${client.confirmed_by_name || 'Super Admin'} tomonidan tasdiqlandi`,
      timestamp: client.cashier_confirmed_at || paidPayment?.payment_date || client.updated_at || null,
      state: 'done',
      category: 'payment',
    })
  } else {
    events.push({
      id: 'payment-wait',
      title: "To'lov kutilmoqda",
      subtitle:
        stage === 'awaiting_payment'
          ? "Super Admin to'lov tasdig'i kutilmoqda"
          : "Tekshiruv yakunlangach to'lovga o'tadi",
      timestamp: null,
      state: stage === 'awaiting_payment' ? 'active' : 'upcoming',
      category: 'payment',
    })
  }

  if (stage === 'completed') {
    events.push({
      id: 'completed',
      title: 'Yakunlandi',
      subtitle: "Ariza to'liq yakuniga yetkazildi",
      timestamp: client.cashier_confirmed_at || client.updated_at || null,
      state: 'done',
      category: 'lifecycle',
    })
  } else {
    events.push({
      id: 'completed-upcoming',
      title: 'Yakunlandi',
      subtitle: "To'lov tasdiqlangach yakunlanadi",
      timestamp: null,
      state: 'upcoming',
      category: 'lifecycle',
    })
  }

  // Additional real audit events for full History tab
  const detailedEvents: TimelineEvent[] = [...events]

  payments.forEach((pay) => {
    detailedEvents.push({
      id: `pay-${pay.id}`,
      title: pay.payment_status === 'paid' ? "To'lov amalga oshirildi" : "Kutilayotgan to'lov qo'shildi",
      subtitle: `${formatCurrencyUz(pay.amount)}${pay.description ? ` · ${pay.description}` : ''}`,
      timestamp: pay.payment_date || pay.created_at,
      state: pay.payment_status === 'paid' ? 'done' : 'active',
      category: 'payment',
    })
  })

  attachments.forEach((att) => {
    detailedEvents.push({
      id: `att-${att.id}`,
      title: 'Hujjat / fayl yuklandi',
      subtitle: att.file_name,
      timestamp: att.created_at,
      state: 'done',
      category: 'document',
    })
  })

  notes.forEach((note) => {
    detailedEvents.push({
      id: `note-${note.id}`,
      title: "Izoh qo'shildi",
      subtitle: note.content,
      timestamp: note.created_at,
      state: 'done',
      category: 'note',
    })
  })

  activityLogs.forEach((log) => {
    detailedEvents.push({
      id: `log-${log.id}`,
      title: log.action === 'sms' ? 'Mijozga xabar yuborildi' : log.action === 'update' ? "Ariza ma'lumoti yangilandi" : 'Tizim harakati',
      subtitle: log.description || log.action,
      timestamp: log.created_at,
      state: 'done',
      category: log.action === 'sms' ? 'message' : 'edit',
    })
  })

  return detailedEvents
}

export function formatTimelineTime(ts: string | null): string {
  if (!ts) return '—'
  const date = toSafeDate(ts)
  if (!date) return '—'
  return format(date, 'dd.MM.yyyy, HH:mm')
}

export function formatShortDate(ts: string | null | undefined): string {
  return safeFormatDate(ts, 'dd.MM.yyyy', '—')
}
