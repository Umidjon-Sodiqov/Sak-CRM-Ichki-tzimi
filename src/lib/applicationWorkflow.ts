export type WorkflowStage = 'created' | 'review' | 'awaiting_payment' | 'completed'

export type WorkflowNotificationType =
  | 'application_review'
  | 'application_awaiting_payment'
  | 'application_completed'

export const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  created: 'Yaratildi',
  review: "Ko'rib chiqilmoqda",
  awaiting_payment: "To'lov kutilmoqda",
  completed: 'Yakunlandi',
}

/**
 * Deterministic human-readable application number matching the CRM UI badge (#C-XXXXX).
 */
export function formatApplicationNumber(id: string): string {
  if (!id) return '#C-00000'
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 90000
  }
  const num = 10000 + Math.abs(hash)
  return `#C-${num}`
}

/**
 * Resolve current workflow stage from persisted Firestore client fields.
 * Never marks an application completed unless payment/completion is stored in Firestore.
 */
export function resolveApplicationStage(data: {
  status?: unknown
  payment_status?: unknown
  workflow_stage?: unknown
}): WorkflowStage {
  if (
    data.status === 'completed' ||
    data.payment_status === 'completed' ||
    data.workflow_stage === 'completed'
  ) {
    return 'completed'
  }
  if (
    data.workflow_stage === 'created' ||
    data.workflow_stage === 'review' ||
    data.workflow_stage === 'awaiting_payment'
  ) {
    return data.workflow_stage
  }
  if (data.status === 'active') {
    return 'awaiting_payment'
  }
  return 'created'
}

export interface StageTransitionValidation {
  ok: boolean
  idempotent?: boolean
  status?: number
  code?: string
  error?: string
}

/**
 * Strictly validates Super Admin application status transitions:
 *   created -> review -> awaiting_payment -> completed (via payment confirmation ONLY)
 */
export function validateStageTransition(
  currentStage: WorkflowStage,
  targetStage: string
): StageTransitionValidation {
  if (targetStage === 'completed') {
    return {
      ok: false,
      status: 403,
      code: 'PAYMENT_CONFIRMATION_REQUIRED',
      error: "Ariza faqat Super Admin to'lovni tasdiqlaganidan so'ng yakunlanadi.",
    }
  }

  if (targetStage !== 'review' && targetStage !== 'awaiting_payment') {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_STAGE',
      error: "Noto'g'ri bosqich ko'rsatildi. Faqat 'review' yoki 'awaiting_payment' ruxsat etiladi.",
    }
  }

  if (currentStage === 'completed') {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_COMPLETED',
      error: "Yakunlangan arizaning bosqichini o'zgartirish mumkin emas.",
    }
  }

  if (currentStage === targetStage) {
    return { ok: true, idempotent: true }
  }

  if (currentStage === 'created' && targetStage === 'review') {
    return { ok: true }
  }

  if (currentStage === 'review' && targetStage === 'awaiting_payment') {
    return { ok: true }
  }

  if (currentStage === 'created' && targetStage === 'awaiting_payment') {
    return {
      ok: false,
      status: 409,
      code: 'REVIEW_REQUIRED_FIRST',
      error: "Avval arizani \"Ko'rib chiqilmoqda\" bosqichiga o'tkazing.",
    }
  }

  return {
    ok: false,
    status: 409,
    code: 'INVALID_TRANSITION',
    error: "Ariza allaqachon to'lov kutish bosqichiga o'tgan.",
  }
}

export function sanitizeDocIdSegment(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 96)
}

export function buildTransitionHistoryDocId(clientId: string, stage: WorkflowStage): string {
  return `stage_${sanitizeDocIdSegment(clientId)}_${stage}`
}

export function buildTransitionNotificationDocId(
  clientId: string,
  stage: Exclude<WorkflowStage, 'created'>
): string {
  return `notif_${sanitizeDocIdSegment(clientId)}_${stage}`
}

export function buildManagerStageNotification(params: {
  clientId: string
  recipientManagerId: string
  stage: Exclude<WorkflowStage, 'created'>
  createdAt: string
}): { docId: string; payload: Record<string, unknown> } {
  const applicationNumber = formatApplicationNumber(params.clientId)
  const docId = buildTransitionNotificationDocId(params.clientId, params.stage)

  let title = ''
  let message = ''
  let type: WorkflowNotificationType = 'application_review'

  if (params.stage === 'review') {
    title = "Ariza ko'rib chiqilmoqda"
    message = `Sizning ${applicationNumber} raqamli arizangiz ko'rib chiqishga qabul qilindi.`
    type = 'application_review'
  } else if (params.stage === 'awaiting_payment') {
    title = "To'lov kutilmoqda"
    message = `Sizning ${applicationNumber} raqamli arizangiz ko'rib chiqildi. To'lov kutilmoqda.`
    type = 'application_awaiting_payment'
  } else {
    title = 'Ariza yakunlandi'
    message = `Sizning ${applicationNumber} raqamli arizangiz muvaffaqiyatli yakunlandi.`
    type = 'application_completed'
  }

  return {
    docId,
    payload: {
      user_id: params.recipientManagerId,
      recipient_manager_id: params.recipientManagerId,
      application_id: params.clientId,
      application_number: applicationNumber,
      title,
      body: message,
      message,
      type,
      is_read: false,
      related_table: 'clients',
      related_id: params.clientId,
      related_status: params.stage,
      event_id: docId,
      created_at: params.createdAt,
    },
  }
}

export function buildStatusHistoryPayload(params: {
  clientId: string
  previousStatus: WorkflowStage | null
  newStatus: WorkflowStage
  actorId: string
  actorRole: string
  actorName: string
  managerId?: string | null
  createdAt: string
  description: string
  extraMetadata?: Record<string, unknown>
}): { docId: string; payload: Record<string, unknown> } {
  const docId = buildTransitionHistoryDocId(params.clientId, params.newStatus)
  const applicationNumber = formatApplicationNumber(params.clientId)
  const action =
    params.newStatus === 'created'
      ? 'application_created'
      : params.newStatus === 'completed'
      ? 'payment_confirmed'
      : 'stage_update'

  return {
    docId,
    payload: {
      user_id: params.actorId,
      manager_id: params.managerId || null,
      actor_id: params.actorId,
      actor_role: params.actorRole,
      actor_name: params.actorName,
      action,
      entity_type: 'client',
      entity_id: params.clientId,
      previous_status: params.previousStatus,
      new_status: params.newStatus,
      description: params.description,
      metadata: {
        event_id: docId,
        previous_status: params.previousStatus,
        new_status: params.newStatus,
        application_number: applicationNumber,
        actor_id: params.actorId,
        actor_role: params.actorRole,
        actor_name: params.actorName,
        ...(params.extraMetadata || {}),
      },
      created_at: params.createdAt,
    },
  }
}
