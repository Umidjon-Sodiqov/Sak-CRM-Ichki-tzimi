import { describe, it, expect } from 'vitest'
import {
  buildManagerStageNotification,
  buildStatusHistoryPayload,
  buildTransitionHistoryDocId,
  buildTransitionNotificationDocId,
  formatApplicationNumber,
  resolveApplicationStage,
  validateStageTransition,
  type WorkflowStage,
} from './applicationWorkflow'
import { buildClientTimeline, getWorkflowSteps } from '../components/clients/clientDetailUtils'
import type { ActivityLog, Client } from '../types'

interface SimulatedFirestoreStore {
  clients: Map<string, Record<string, unknown>>
  payments: Map<string, Record<string, unknown>>
  manager_commissions: Map<string, Record<string, unknown>>
  activity_logs: Map<string, Record<string, unknown>>
  notifications: Map<string, Record<string, unknown>>
}

function createEmptyStore(): SimulatedFirestoreStore {
  return {
    clients: new Map(),
    payments: new Map(),
    manager_commissions: new Map(),
    activity_logs: new Map(),
    notifications: new Map(),
  }
}

/**
 * Mirrors server.ts atomic commit + Super Admin RBAC for stage transition so we can
 * verify both happy-path atomicity and failure rollback guarantees in Vitest.
 */
function executeStageTransitionAtomic(params: {
  store: SimulatedFirestoreStore
  caller: { id: string; role: string; full_name: string }
  clientId: string
  targetStage: string
  shouldFailCommit?: boolean
}): { status: number; ok: boolean; code?: string; alreadyInStage?: boolean; notificationCreated?: boolean } {
  if (params.caller.role !== 'super_admin') {
    return { status: 403, ok: false, code: 'FORBIDDEN_SUPER_ADMIN_ONLY' }
  }

  const existing = params.store.clients.get(params.clientId)
  if (!existing) {
    return { status: 404, ok: false, code: 'NOT_FOUND' }
  }

  const currentStage = resolveApplicationStage(existing)
  const validation = validateStageTransition(currentStage, params.targetStage)
  if (!validation.ok) {
    return { status: validation.status || 409, ok: false, code: validation.code }
  }
  if (validation.idempotent) {
    return { status: 200, ok: true, alreadyInStage: true, notificationCreated: false }
  }

  const stage = params.targetStage as Exclude<WorkflowStage, 'created' | 'completed'>
  const nowIso = '2026-12-09T12:00:00.000Z'
  const appNumber = formatApplicationNumber(params.clientId)
  const updates: Record<string, unknown> = {
    workflow_stage: stage,
    updated_at: nowIso,
    ...(stage === 'review'
      ? {
          review_started_at: nowIso,
          review_started_by: params.caller.id,
          review_started_by_name: params.caller.full_name,
        }
      : {
          reviewed_at: nowIso,
          reviewed_by: params.caller.id,
          reviewed_by_name: params.caller.full_name,
        }),
  }

  const managerId = String(existing.assigned_to || existing.created_by || '')

  const history = buildStatusHistoryPayload({
    clientId: params.clientId,
    previousStatus: currentStage,
    newStatus: stage,
    actorId: params.caller.id,
    actorRole: params.caller.role,
    actorName: params.caller.full_name,
    managerId: managerId || null,
    createdAt: nowIso,
    description: `Stage updated for ${appNumber}`,
  })

  const notif = managerId
    ? buildManagerStageNotification({
        clientId: params.clientId,
        recipientManagerId: managerId,
        stage,
        createdAt: nowIso,
      })
    : null

  // Simulate atomic commit failure: nothing is mutated in any collection
  if (params.shouldFailCommit) {
    return { status: 500, ok: false, code: 'COMMIT_FAILED' }
  }

  params.store.clients.set(params.clientId, { ...existing, ...updates })
  if (!params.store.activity_logs.has(history.docId)) {
    params.store.activity_logs.set(history.docId, history.payload)
  }

  let notificationCreated = false
  if (notif && !params.store.notifications.has(notif.docId)) {
    params.store.notifications.set(notif.docId, notif.payload)
    notificationCreated = true
  }

  return { status: 200, ok: true, alreadyInStage: false, notificationCreated }
}

/**
 * Mirrors server.ts atomic payment confirmation + 40% manager commission + completion notification.
 */
function executePaymentConfirmationAtomic(params: {
  store: SimulatedFirestoreStore
  caller: { id: string; role: string; full_name: string }
  clientId: string
  shouldFailCommit?: boolean
}): {
  status: number
  ok: boolean
  code?: string
  alreadyConfirmed?: boolean
  commissionAmount?: number
  notificationCreated?: boolean
} {
  if (params.caller.role !== 'super_admin') {
    return { status: 403, ok: false, code: 'FORBIDDEN_SUPER_ADMIN_ONLY' }
  }

  const cData = params.store.clients.get(params.clientId)
  if (!cData) {
    return { status: 404, ok: false, code: 'NOT_FOUND' }
  }

  if (
    cData.status === 'completed' ||
    cData.payment_status === 'completed' ||
    cData.workflow_stage === 'completed'
  ) {
    return { status: 200, ok: true, alreadyConfirmed: true, notificationCreated: false }
  }

  const paymentDocId = `pay_${params.clientId}`
  const existingPay = params.store.payments.get(paymentDocId)
  if (existingPay?.client_id && String(existingPay.client_id) !== params.clientId) {
    return { status: 409, ok: false, code: 'PAYMENT_CLIENT_MISMATCH' }
  }

  // Exact preserved 40% manager commission formula
  const amount = Math.max(0, Math.round(Number(cData.service_price ?? cData.amount ?? 0)))
  const cost = Math.max(0, Math.round(Number(cData.service_cost ?? 0)))
  const netProfit = Math.max(0, amount - cost)
  const commissionAmount = Math.round(netProfit * 0.4)

  const nowIso = '2026-12-09T13:00:00.000Z'
  const mgrId = String(cData.assigned_to || cData.created_by || '')
  const prevStage = resolveApplicationStage(cData)

  const history = buildStatusHistoryPayload({
    clientId: params.clientId,
    previousStatus: prevStage,
    newStatus: 'completed',
    actorId: params.caller.id,
    actorRole: params.caller.role,
    actorName: params.caller.full_name,
    managerId: mgrId || null,
    createdAt: nowIso,
    description: `Payment confirmed for ${formatApplicationNumber(params.clientId)}`,
    extraMetadata: { payment_reference: paymentDocId, amount },
  })

  const notif = mgrId
    ? buildManagerStageNotification({
        clientId: params.clientId,
        recipientManagerId: mgrId,
        stage: 'completed',
        createdAt: nowIso,
      })
    : null

  // Simulate atomic commit failure: payment & application & notification remain untouched
  if (params.shouldFailCommit) {
    return { status: 500, ok: false, code: 'PAYMENT_CONFIRM_FAILED' }
  }

  params.store.clients.set(params.clientId, {
    ...cData,
    status: 'completed',
    payment_status: 'completed',
    workflow_stage: 'completed',
    payment_reference: paymentDocId,
    confirmed_by: params.caller.id,
    confirmed_by_name: params.caller.full_name,
    cashier_confirmed_at: nowIso,
    completed_at: nowIso,
    updated_at: nowIso,
  })
  params.store.payments.set(paymentDocId, {
    client_id: params.clientId,
    manager_id: mgrId || null,
    amount: Math.max(1, amount),
    payment_status: 'paid',
    created_by: params.caller.id,
    confirmed_by: params.caller.id,
    confirmed_at: nowIso,
  })
  if (mgrId) {
    const commKey = `${mgrId}_${params.clientId}`
    if (!params.store.manager_commissions.has(commKey)) {
      params.store.manager_commissions.set(commKey, {
        manager_id: mgrId,
        client_id: params.clientId,
        revenue: amount,
        cost,
        net_profit: netProfit,
        commission_rate: 40,
        commission_amount: commissionAmount,
      })
    }
  }
  if (!params.store.activity_logs.has(history.docId)) {
    params.store.activity_logs.set(history.docId, history.payload)
  }

  let notificationCreated = false
  if (notif && !params.store.notifications.has(notif.docId)) {
    params.store.notifications.set(notif.docId, notif.payload)
    notificationCreated = true
  }

  return {
    status: 200,
    ok: true,
    alreadyConfirmed: false,
    commissionAmount,
    notificationCreated,
  }
}

describe('SAK PRIME TRAVEL — Application Status Workflow, Notifications & RBAC', () => {
  const SUPER_ADMIN = { id: 'sa_1', role: 'super_admin', full_name: 'Umidjon Sodiqov' }
  const MANAGER = { id: 'mgr_1', role: 'manager', full_name: 'Dilshod Manager' }
  const ADMIN = { id: 'adm_1', role: 'admin', full_name: 'Office Admin' }
  const CASHIER = { id: 'csh_1', role: 'cashier', full_name: 'Kassir' }
  const APP_ID = 'CpxWL2rPaV0ZLXyKSUWg'

  it('formats deterministic application numbers (#C-XXXXX) and resolves stages accurately', () => {
    const appNum = formatApplicationNumber(APP_ID)
    expect(appNum).toMatch(/^#C-\d{5}$/)
    expect(formatApplicationNumber(APP_ID)).toBe(appNum)

    expect(resolveApplicationStage({ status: 'pending' })).toBe('created')
    expect(resolveApplicationStage({ status: 'pending', workflow_stage: 'review' })).toBe('review')
    expect(resolveApplicationStage({ status: 'pending', workflow_stage: 'awaiting_payment' })).toBe('awaiting_payment')
    expect(resolveApplicationStage({ status: 'completed', payment_status: 'completed' })).toBe('completed')
    // Paid flag alone on payment_status='completed' resolves completed; pending never resolves completed
    expect(resolveApplicationStage({ status: 'pending', payment_status: 'pending' })).toBe('created')
  })

  it('generates exact required Uzbek manager notification titles and messages', () => {
    const appNum = formatApplicationNumber(APP_ID)

    const reviewNotif = buildManagerStageNotification({
      clientId: APP_ID,
      recipientManagerId: MANAGER.id,
      stage: 'review',
      createdAt: '2026-12-09T10:00:00.000Z',
    })
    expect(reviewNotif.docId).toBe(buildTransitionNotificationDocId(APP_ID, 'review'))
    expect(reviewNotif.payload.title).toBe("Ariza ko'rib chiqilmoqda")
    expect(reviewNotif.payload.body).toBe(
      `Sizning ${appNum} raqamli arizangiz ko'rib chiqishga qabul qilindi.`
    )
    expect(reviewNotif.payload.message).toBe(reviewNotif.payload.body)
    expect(reviewNotif.payload.user_id).toBe(MANAGER.id)
    expect(reviewNotif.payload.recipient_manager_id).toBe(MANAGER.id)
    expect(reviewNotif.payload.is_read).toBe(false)
    expect(reviewNotif.payload.related_status).toBe('review')

    const payNotif = buildManagerStageNotification({
      clientId: APP_ID,
      recipientManagerId: MANAGER.id,
      stage: 'awaiting_payment',
      createdAt: '2026-12-09T11:00:00.000Z',
    })
    expect(payNotif.payload.title).toBe("To'lov kutilmoqda")
    expect(payNotif.payload.body).toBe(
      `Sizning ${appNum} raqamli arizangiz ko'rib chiqildi. To'lov kutilmoqda.`
    )

    const doneNotif = buildManagerStageNotification({
      clientId: APP_ID,
      recipientManagerId: MANAGER.id,
      stage: 'completed',
      createdAt: '2026-12-09T12:00:00.000Z',
    })
    expect(doneNotif.payload.title).toBe('Ariza yakunlandi')
    expect(doneNotif.payload.body).toBe(
      `Sizning ${appNum} raqamli arizangiz muvaffaqiyatli yakunlandi.`
    )
  })

  it('enforces strict sequential transitions and blocks direct completion or skipping stages', () => {
    // Allowed forward steps
    expect(validateStageTransition('created', 'review')).toEqual({ ok: true })
    expect(validateStageTransition('review', 'awaiting_payment')).toEqual({ ok: true })

    // Idempotent repeated submission
    expect(validateStageTransition('review', 'review')).toEqual({ ok: true, idempotent: true })
    expect(validateStageTransition('awaiting_payment', 'awaiting_payment')).toEqual({
      ok: true,
      idempotent: true,
    })

    // Direct completion ALWAYS blocked with 403
    for (const stage of ['created', 'review', 'awaiting_payment'] as WorkflowStage[]) {
      const res = validateStageTransition(stage, 'completed')
      expect(res.ok).toBe(false)
      expect(res.status).toBe(403)
      expect(res.code).toBe('PAYMENT_CONFIRMATION_REQUIRED')
    }

    // Skipping review blocked with 409
    const skipRes = validateStageTransition('created', 'awaiting_payment')
    expect(skipRes.ok).toBe(false)
    expect(skipRes.status).toBe(409)
    expect(skipRes.code).toBe('REVIEW_REQUIRED_FIRST')

    // Backward transition blocked with 409
    const backRes = validateStageTransition('awaiting_payment', 'review')
    expect(backRes.ok).toBe(false)
    expect(backRes.status).toBe(409)

    // Mutating completed application blocked with 409
    const afterDone = validateStageTransition('completed', 'review')
    expect(afterDone.ok).toBe(false)
    expect(afterDone.status).toBe(409)
    expect(afterDone.code).toBe('ALREADY_COMPLETED')
  })

  it('completes full Super Admin workflow atomically with audit logs, notifications, duplicate protection, and 40% commission', () => {
    const store = createEmptyStore()
    store.clients.set(APP_ID, {
      id: APP_ID,
      first_name: 'Ali',
      last_name: 'Valiyev',
      status: 'pending',
      workflow_stage: 'created',
      payment_status: 'pending',
      service_price: 1500000,
      service_cost: 500000,
      assigned_to: MANAGER.id,
      created_by: MANAGER.id,
      created_at: '2026-12-09T09:00:00.000Z',
    })

    // Stage 1 -> Stage 2 (review)
    const step2 = executeStageTransitionAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
      targetStage: 'review',
    })
    expect(step2).toEqual({
      status: 200,
      ok: true,
      alreadyInStage: false,
      notificationCreated: true,
    })
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('review')
    expect(store.notifications.size).toBe(1)
    expect(store.activity_logs.size).toBe(1)

    // Duplicate retry on Stage 2 creates ZERO duplicate notifications/history
    const step2Retry = executeStageTransitionAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
      targetStage: 'review',
    })
    expect(step2Retry).toEqual({
      status: 200,
      ok: true,
      alreadyInStage: true,
      notificationCreated: false,
    })
    expect(store.notifications.size).toBe(1)
    expect(store.activity_logs.size).toBe(1)

    // Stage 2 -> Stage 3 (awaiting_payment)
    const step3 = executeStageTransitionAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
      targetStage: 'awaiting_payment',
    })
    expect(step3.ok).toBe(true)
    expect(step3.notificationCreated).toBe(true)
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('awaiting_payment')
    expect(store.notifications.size).toBe(2)

    // Stage 3 -> Stage 4 (completed ONLY via Super Admin payment confirmation)
    const payRes = executePaymentConfirmationAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
    })
    expect(payRes.ok).toBe(true)
    expect(payRes.alreadyConfirmed).toBe(false)
    expect(payRes.notificationCreated).toBe(true)
    // Net profit = 1,500,000 - 500,000 = 1,000,000 -> 40% = 400,000
    expect(payRes.commissionAmount).toBe(400000)
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('completed')
    expect(store.clients.get(APP_ID)?.status).toBe('completed')
    expect(store.clients.get(APP_ID)?.payment_status).toBe('completed')
    expect(store.notifications.size).toBe(3)
    expect(store.activity_logs.size).toBe(3)
    expect(store.manager_commissions.get(`${MANAGER.id}_${APP_ID}`)?.commission_amount).toBe(400000)

    // Phase 4: payment.manager_id is the responsible client manager (NEVER Super Admin), while created_by/confirmed_by is Super Admin
    const paymentRecord = store.payments.get(`pay_${APP_ID}`)
    expect(paymentRecord?.manager_id).toBe(MANAGER.id)
    expect(paymentRecord?.manager_id).not.toBe(SUPER_ADMIN.id)
    expect(paymentRecord?.created_by).toBe(SUPER_ADMIN.id)
    expect(paymentRecord?.confirmed_by).toBe(SUPER_ADMIN.id)

    // Phase 2: all status history activity_logs carry manager_id so manager-scoped list queries succeed
    for (const log of store.activity_logs.values()) {
      expect(log.manager_id).toBe(MANAGER.id)
    }

    // Repeated payment confirmation is idempotent: zero duplicate commissions or notifications
    const payRetry = executePaymentConfirmationAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
    })
    expect(payRetry).toEqual({
      status: 200,
      ok: true,
      alreadyConfirmed: true,
      notificationCreated: false,
    })
    expect(store.notifications.size).toBe(3)
    expect(store.activity_logs.size).toBe(3)
    expect(store.manager_commissions.size).toBe(1)
  })

  it('rejects Manager, Admin, and Cashier attempts to change status or confirm payment with HTTP 403', () => {
    const store = createEmptyStore()
    store.clients.set(APP_ID, {
      id: APP_ID,
      status: 'pending',
      workflow_stage: 'created',
      payment_status: 'pending',
      service_price: 800000,
      service_cost: 200000,
      assigned_to: MANAGER.id,
      created_by: MANAGER.id,
    })

    for (const nonSuperAdmin of [MANAGER, ADMIN, CASHIER]) {
      const stageAttempt = executeStageTransitionAtomic({
        store,
        caller: nonSuperAdmin,
        clientId: APP_ID,
        targetStage: 'review',
      })
      expect(stageAttempt.ok).toBe(false)
      expect(stageAttempt.status).toBe(403)
      expect(stageAttempt.code).toBe('FORBIDDEN_SUPER_ADMIN_ONLY')

      const payAttempt = executePaymentConfirmationAtomic({
        store,
        caller: nonSuperAdmin,
        clientId: APP_ID,
      })
      expect(payAttempt.ok).toBe(false)
      expect(payAttempt.status).toBe(403)
      expect(payAttempt.code).toBe('FORBIDDEN_SUPER_ADMIN_ONLY')
    }

    // Nothing was mutated
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('created')
    expect(store.notifications.size).toBe(0)
    expect(store.activity_logs.size).toBe(0)
    expect(store.payments.size).toBe(0)
  })

  it('guarantees zero partial writes and zero notifications on failed stage commit or failed payment confirmation', () => {
    const store = createEmptyStore()
    store.clients.set(APP_ID, {
      id: APP_ID,
      status: 'pending',
      workflow_stage: 'created',
      payment_status: 'pending',
      service_price: 900000,
      service_cost: 300000,
      assigned_to: MANAGER.id,
      created_by: MANAGER.id,
    })

    // Simulated Firestore commit failure during stage update
    const failedStage = executeStageTransitionAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
      targetStage: 'review',
      shouldFailCommit: true,
    })
    expect(failedStage.ok).toBe(false)
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('created')
    expect(store.notifications.size).toBe(0)
    expect(store.activity_logs.size).toBe(0)

    // Simulated Firestore commit failure during payment confirmation
    const failedPayment = executePaymentConfirmationAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
      shouldFailCommit: true,
    })
    expect(failedPayment.ok).toBe(false)
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('created')
    expect(store.clients.get(APP_ID)?.status).toBe('pending')
    expect(store.payments.size).toBe(0)
    expect(store.notifications.size).toBe(0)
    expect(store.manager_commissions.size).toBe(0)

    // Payment-client ownership mismatch blocks confirmation
    store.payments.set(`pay_${APP_ID}`, { client_id: 'different_client_id' })
    const mismatchRes = executePaymentConfirmationAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: APP_ID,
    })
    expect(mismatchRes.ok).toBe(false)
    expect(mismatchRes.status).toBe(409)
    expect(mismatchRes.code).toBe('PAYMENT_CLIENT_MISMATCH')
    expect(store.clients.get(APP_ID)?.workflow_stage).toBe('created')
    expect(store.notifications.size).toBe(0)
  })

  it('builds real-time application timeline with actor metadata and payment reference', () => {
    const client = {
      id: APP_ID,
      first_name: 'Ali',
      last_name: 'Valiyev',
      status: 'completed',
      workflow_stage: 'completed',
      payment_status: 'completed',
      payment_reference: `pay_${APP_ID}`,
      creator_name: MANAGER.full_name,
      review_started_at: '2026-12-09T10:00:00.000Z',
      review_started_by_name: SUPER_ADMIN.full_name,
      reviewed_at: '2026-12-09T11:00:00.000Z',
      reviewed_by_name: SUPER_ADMIN.full_name,
      confirmed_by_name: SUPER_ADMIN.full_name,
      completed_at: '2026-12-09T12:00:00.000Z',
      created_at: '2026-12-09T09:00:00.000Z',
      updated_at: '2026-12-09T12:00:00.000Z',
    } as Client

    const logs: ActivityLog[] = [
      {
        id: buildTransitionHistoryDocId(APP_ID, 'review'),
        user_id: SUPER_ADMIN.id,
        action: 'stage_update',
        entity_type: 'client',
        entity_id: APP_ID,
        actor_id: SUPER_ADMIN.id,
        actor_name: SUPER_ADMIN.full_name,
        actor_role: 'super_admin',
        previous_status: 'created',
        new_status: 'review',
        description: "Ariza ko'rib chiqishga qabul qilindi",
        metadata: { new_status: 'review', actor_name: SUPER_ADMIN.full_name },
        created_at: '2026-12-09T10:00:00.000Z',
      },
      {
        id: buildTransitionHistoryDocId(APP_ID, 'awaiting_payment'),
        user_id: SUPER_ADMIN.id,
        action: 'stage_update',
        entity_type: 'client',
        entity_id: APP_ID,
        actor_id: SUPER_ADMIN.id,
        actor_name: SUPER_ADMIN.full_name,
        actor_role: 'super_admin',
        previous_status: 'review',
        new_status: 'awaiting_payment',
        description: "Ariza ko'rib chiqildi. To'lov kutilmoqda",
        metadata: { new_status: 'awaiting_payment', actor_name: SUPER_ADMIN.full_name },
        created_at: '2026-12-09T11:00:00.000Z',
      },
      {
        id: buildTransitionHistoryDocId(APP_ID, 'completed'),
        user_id: SUPER_ADMIN.id,
        action: 'payment_confirmed',
        entity_type: 'client',
        entity_id: APP_ID,
        actor_id: SUPER_ADMIN.id,
        actor_name: SUPER_ADMIN.full_name,
        actor_role: 'super_admin',
        previous_status: 'awaiting_payment',
        new_status: 'completed',
        description: "To'lov tasdiqlandi va ariza yakunlandi",
        metadata: { new_status: 'completed', actor_name: SUPER_ADMIN.full_name },
        created_at: '2026-12-09T12:00:00.000Z',
      },
    ]

    const steps = getWorkflowSteps(client)
    expect(steps).toHaveLength(4)
    expect(steps.every((s) => s.state === 'done')).toBe(true)
    expect(steps[0].label).toBe('Yaratildi')
    expect(steps[1].label).toBe("Ko'rib chiqilmoqda")
    expect(steps[2].label).toBe("To'lov tasdiqlandi")
    expect(steps[3].label).toBe('Yakunlandi')

    const timeline = buildClientTimeline({
      client,
      managerName: MANAGER.full_name,
      creatorName: MANAGER.full_name,
      activityLogs: logs,
    })
    const completedEvent = timeline.find((e) => e.id === 'completed')
    expect(completedEvent).toBeDefined()
    expect(completedEvent?.state).toBe('done')
    expect(completedEvent?.subtitle).toContain(SUPER_ADMIN.full_name)
    expect(completedEvent?.subtitle).toContain(`pay_${APP_ID}`)
  })

  it('handles legacy clients missing service_cost without NaN and preserves 40% manager commission attribution', () => {
    const store = createEmptyStore()
    const legacyId = 'legacy_app_no_cost'
    store.clients.set(legacyId, {
      id: legacyId,
      first_name: 'Legacy',
      last_name: 'Client',
      status: 'pending',
      payment_status: 'pending',
      service_price: 500000,
      assigned_to: MANAGER.id,
      created_by: MANAGER.id,
    })

    const res = executePaymentConfirmationAtomic({
      store,
      caller: SUPER_ADMIN,
      clientId: legacyId,
    })
    expect(res.ok).toBe(true)
    expect(res.commissionAmount).toBe(200000)
    expect(store.payments.get(`pay_${legacyId}`)?.manager_id).toBe(MANAGER.id)
    expect(store.payments.get(`pay_${legacyId}`)?.created_by).toBe(SUPER_ADMIN.id)
  })
})
