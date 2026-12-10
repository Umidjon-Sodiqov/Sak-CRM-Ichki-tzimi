import { format } from 'date-fns'
import type { ActivityLog, Client, ClientAttachment, ClientNote, ClientStatus, Payment } from '../../types'
import { toSafeDate, safeFormatDate } from '../../lib/dateUtils'
import {
  formatApplicationNumber,
  resolveApplicationStage,
} from '../../lib/applicationWorkflow'

export function formatClientCode(id: string): string {
  return formatApplicationNumber(id)
}

export function formatCurrencyUz(amount: number): string {
  return `${new Intl.NumberFormat('uz-UZ').format(Math.round(amount || 0))} so'm`
}

export function resolveWorkflowStage(
  client: Client,
  _payments?: Payment[]
): 'created' | 'review' | 'awaiting_payment' | 'completed' {
  return resolveApplicationStage(client)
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

  const reviewLog = activityLogs.find(
    (l) => l.action === 'stage_update' && (l.new_status === 'review' || (l.metadata as any)?.new_status === 'review')
  )
  const awaitingPaymentLog = activityLogs.find(
    (l) =>
      l.action === 'stage_update' &&
      (l.new_status === 'awaiting_payment' || (l.metadata as any)?.new_status === 'awaiting_payment')
  )
  const completedLog = activityLogs.find(
    (l) => l.action === 'payment_confirmed' || l.new_status === 'completed'
  )

  const reviewActor =
    client.review_started_by_name ||
    reviewLog?.actor_name ||
    (reviewLog?.metadata as any)?.actor_name ||
    client.reviewed_by_name ||
    'Super Admin'
  const awaitingPaymentActor =
    client.reviewed_by_name ||
    awaitingPaymentLog?.actor_name ||
    (awaitingPaymentLog?.metadata as any)?.actor_name ||
    'Super Admin'
  const completedActor =
    client.confirmed_by_name ||
    completedLog?.actor_name ||
    (completedLog?.metadata as any)?.actor_name ||
    'Super Admin'

  events.push({
    id: 'created',
    title: 'Yaratildi',
    subtitle: creatorName && creatorName !== '—' ? `${creatorName} tomonidan yaratildi` : `${managerName} tomonidan yaratildi`,
    timestamp: client.created_at || null,
    state: 'done',
    category: 'lifecycle',
  })

  const reviewTs =
    client.review_started_at ||
    reviewLog?.created_at ||
    (stage !== 'created' ? client.reviewed_at || client.updated_at : null)
  const awaitingPaymentTs =
    client.reviewed_at ||
    awaitingPaymentLog?.created_at ||
    (stage === 'awaiting_payment' || stage === 'completed' ? client.updated_at : null)
  const paidPayment = payments.find((p) => p.payment_status === 'paid')

  events.push({
    id: 'review',
    title: "Ko'rib chiqilmoqda",
    subtitle:
      stage === 'awaiting_payment' || stage === 'completed'
        ? `${reviewActor} tomonidan ko'rib chiqildi`
        : stage === 'review'
        ? `${reviewActor} tomonidan ko'rib chiqilmoqda`
        : "Super Admin ko'rib chiqish navbatida",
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
      title: "To'lov tasdiqlandi",
      subtitle: paidPayment
        ? `${formatCurrencyUz(paidPayment.amount)} · ${completedActor} tasdiqladi`
        : `${completedActor} tomonidan tasdiqlandi`,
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
          ? `${awaitingPaymentActor} tekshirdi · To'lov tasdig'i kutilmoqda`
          : "Tekshiruv yakunlangach to'lovga o'tadi",
      timestamp: stage === 'awaiting_payment' ? awaitingPaymentTs : null,
      state: stage === 'awaiting_payment' ? 'active' : 'upcoming',
      category: 'payment',
    })
  }

  if (stage === 'completed') {
    events.push({
      id: 'completed',
      title: 'Yakunlandi',
      subtitle: client.payment_reference
        ? `${completedActor} yakunladi · Ref: ${client.payment_reference}`
        : `${completedActor} tomonidan yakunlandi`,
      timestamp: client.completed_at || client.cashier_confirmed_at || client.updated_at || null,
      state: 'done',
      category: 'lifecycle',
    })
  } else {
    events.push({
      id: 'completed-upcoming',
      title: 'Yakunlandi',
      subtitle: "Super Admin to'lovni tasdiqlagach yakunlanadi",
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
    const actorLabel = log.actor_name || (log.metadata as any)?.actor_name || ''
    const roleLabel = log.actor_role || (log.metadata as any)?.actor_role || ''
    const title =
      log.action === 'application_created'
        ? 'Ariza yaratildi'
        : log.action === 'stage_update'
        ? log.new_status === 'review' || (log.metadata as any)?.new_status === 'review'
          ? "Holat: Ko'rib chiqilmoqda"
          : "Holat: To'lov kutilmoqda"
        : log.action === 'payment_confirmed'
        ? "To'lov tasdiqlandi · Yakunlandi"
        : log.action === 'sms'
        ? 'Mijozga xabar yuborildi'
        : log.action === 'update'
        ? "Ariza ma'lumoti yangilandi"
        : 'Tizim harakati'

    const actorSuffix =
      actorLabel && !(log.description || '').includes(actorLabel)
        ? ` · ${actorLabel}${roleLabel ? ` (${roleLabel})` : ''}`
        : ''

    detailedEvents.push({
      id: `log-${log.id}`,
      title,
      subtitle: `${log.description || log.action}${actorSuffix}`,
      timestamp: log.created_at,
      state: 'done',
      category:
        log.action === 'payment_confirmed'
          ? 'payment'
          : log.action === 'stage_update' || log.action === 'application_created'
          ? 'lifecycle'
          : log.action === 'sms'
          ? 'message'
          : 'edit',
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
