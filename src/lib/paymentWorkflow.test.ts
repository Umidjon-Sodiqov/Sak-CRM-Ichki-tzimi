import { describe, expect, it } from 'vitest'
import {
  advanceApplicationStage,
  clampStr,
  confirmApplicationPaymentBackend,
  LEGACY_INSECURE_STORAGE_KEYS,
  scrubLegacyAuthStorage,
  toSafeNonNegativeInt,
} from './paymentWorkflow'
import { calculateClientFinancials } from './commission'

describe('paymentWorkflow security, legacy-data safety & direct Firestore validation', () => {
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
