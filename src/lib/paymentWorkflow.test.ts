import { describe, expect, it } from 'vitest'
import {
  buildApiUrl,
  getApiSessionToken,
  setApiSessionToken,
} from './paymentWorkflow'

describe('paymentWorkflow API URL & in-memory session token security', () => {
  it('builds normalized relative /api paths without requiring external env variables', () => {
    expect(buildApiUrl('/api/health')).toBe('/api/health')
    expect(buildApiUrl('/payments/confirm')).toBe('/api/payments/confirm')
    expect(buildApiUrl('applications/123/stage')).toBe('/api/applications/123/stage')
  })

  it('stores session token strictly in memory and clears cleanly', () => {
    setApiSessionToken(null)
    expect(getApiSessionToken()).toBeNull()

    setApiSessionToken('  ephemeral.session.token  ')
    expect(getApiSessionToken()).toBe('ephemeral.session.token')

    setApiSessionToken(null)
    expect(getApiSessionToken()).toBeNull()
  })
})
