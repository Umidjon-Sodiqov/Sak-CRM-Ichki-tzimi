import { describe, expect, it } from 'vitest'
import {
  advanceApplicationStage,
  ApiWorkflowError,
  clampStr,
  confirmApplicationPaymentBackend,
  LEGACY_INSECURE_STORAGE_KEYS,
  mapFirestoreWorkflowError,
  scrubLegacyAuthStorage,
  toSafeNonNegativeInt,
} from './paymentWorkflow'
import { calculateClientFinancials } from './commission'

describe('paymentWorkflow security, error classification, legacy-data safety & direct Firestore validation', () => {
  it('defines all legacy credential localStorage keys for automatic scrubbing', () => {
    expect(LEGACY_INSECURE_STORAGE_KEYS).toContain('sak_api_session_token')
    expect(LEGACY_INSECURE_STORAGE_KEYS).toContain('crm_local_users')
    expect(LEGACY_INSECURE_STORAGE_KEYS).toContain('crm_passwords_registry')
    expect(() => scrubLegacyAuthStorage()).not.toThrow()
  })

  it('handles NaN, negative, malformed strings, and upper bounds safely for legacy records', () => {
    expect(toSafeNonNegativeInt('not-a-number')).toBe(0)
    expect(toSafeNonNegativeInt(NaN)).toBe(0)
    expect(toSafeNonNegativeInt(-5000)).toBe(0)
    expect(toSafeNonNegativeInt(123456.7)).toBe(123457)
    expect(toSafeNonNegativeInt(999_999_999_999, 10_000_000_000)).toBe(10_000_000_000)
    expect(clampStr('  Super Admin Name  ', 11)).toBe('Super Admin')

    // Single-source 40% net profit formula with malformed legacy values
    expect(
      calculateClientFinancials({
        service_price: 'invalid' as unknown as number,
        service_cost: null,
      })
    ).toEqual({
      revenue: 0,
      cost: 0,
      netProfit: 0,
      commission: 0,
      commissionRate: 40,
    })

    // Exact 40% net profit formula on standard record
    expect(
      calculateClientFinancials({
        service_price: 2_500_000,
        service_cost: 500_000,
      })
    ).toEqual({
      revenue: 2_500_000,
      cost: 500_000,
      netProfit: 2_000_000,
      commission: 800_000,
      commissionRate: 40,
    })
  })

  it('maps distinct error categories accurately without collapsing errors into HTTP 404', () => {
    const permErr = mapFirestoreWorkflowError(
      { code: 'permission-denied', message: 'PERMISSION_DENIED' },
      'fallback',
      'confirmApplicationPayment',
      'doc-1'
    )
    expect(permErr.category).toBe('FIREBASE_PERMISSION_DENIED')
    expect(permErr.status).toBe(403)

    const unauthErr = mapFirestoreWorkflowError(
      { code: 'unauthenticated', message: 'unauthenticated' },
      'fallback',
      'confirmApplicationPayment',
      'doc-1'
    )
    expect(unauthErr.category).toBe('FIREBASE_UNAUTHENTICATED')
    expect(unauthErr.status).toBe(401)

    const notFoundErr = mapFirestoreWorkflowError(
      { code: 'not-found', message: 'No document to update' },
      'fallback',
      'confirmApplicationPayment',
      'doc-1'
    )
    expect(notFoundErr.category).toBe('FIRESTORE_NOT_FOUND')
    expect(notFoundErr.status).toBe(404)

    const indexErr = mapFirestoreWorkflowError(
      Object.assign(new Error('The query requires an index. You can create it here'), {
        code: 'failed-precondition',
      }),
      'fallback',
      'advanceApplicationStage',
      'doc-1'
    )
    expect(indexErr.category).toBe('FIRESTORE_INDEX_REQUIRED')
    expect(indexErr.status).toBe(412)

    const conflictErr = mapFirestoreWorkflowError(
      { code: 'aborted', message: 'Transaction aborted due to contention' },
      'fallback',
      'confirmApplicationPayment',
      'doc-1'
    )
    expect(conflictErr.category).toBe('TRANSACTION_CONFLICT')
    expect(conflictErr.status).toBe(409)

    const netErr = mapFirestoreWorkflowError(
      { code: 'unavailable', message: 'Client is offline' },
      'fallback',
      'confirmApplicationPayment',
      'doc-1'
    )
    expect(netErr.category).toBe('NETWORK_FAILURE')
    expect(netErr.status).toBe(503)

    const stageErr = mapFirestoreWorkflowError(
      new ApiWorkflowError("Avval ko'rib chiqish kerak", 409, 'REVIEW_REQUIRED_FIRST'),
      'fallback',
      'advanceApplicationStage',
      'doc-1'
    )
    expect(stageErr.category).toBe('INVALID_STAGE_TRANSITION')
    expect(stageErr.status).toBe(409)

    const vercel404 = mapFirestoreWorkflowError(
      new Error('Vercel HTTP 404 NOT_FOUND'),
      'fallback',
      'confirmApplicationPayment',
      'doc-1'
    )
    expect(vercel404.category).toBe('VERCEL_NOT_FOUND')
    expect(vercel404.status).toBe(404)
  })

  it('rejects missing clientId before attempting any Firestore transaction', async () => {
    await expect(advanceApplicationStage('   ', 'review')).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_CLIENT_ID',
    })
    await expect(
      confirmApplicationPaymentBackend({ clientId: '', paymentType: 'cash' })
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_CLIENT_ID',
    })
  })

  it('rejects unauthenticated callers with 401 FIREBASE_AUTH_REQUIRED (never calls /api/auth/login)', async () => {
    await expect(advanceApplicationStage('app-123', 'review')).rejects.toMatchObject({
      status: 401,
      code: 'FIREBASE_AUTH_REQUIRED',
    })
    await expect(
      confirmApplicationPaymentBackend({ clientId: 'app-123', paymentType: 'cash' })
    ).rejects.toMatchObject({
      status: 401,
      code: 'FIREBASE_AUTH_REQUIRED',
    })
  })
})
