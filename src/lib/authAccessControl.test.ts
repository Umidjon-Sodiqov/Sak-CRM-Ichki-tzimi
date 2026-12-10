import { describe, expect, it } from 'vitest'
import { isUserMatchedInBans, type AuthBansData } from './authAccessControl'

describe('authAccessControl collateral ban protection (Rayxona regression tests)', () => {
  it('does NOT ban or hide rayxona@crm.uz when rayxona@sak was deleted and left prefix/name entries', () => {
    const legacyCollateralBans: AuthBansData = {
      blocked_ids: {
        'prof-rayxona-sak': {
          id: 'prof-rayxona-sak',
          email: 'rayxona@sak',
          fullName: 'Rayxona',
          action: 'deleted',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
      },
      blocked_emails: {
        'rayxona@sak': {
          id: 'prof-rayxona-sak',
          email: 'rayxona@sak',
          fullName: 'Rayxona',
          action: 'deleted',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
        // Legacy banUserInCloud bug used to synthesize rayxona@crm.uz pointing to prof-rayxona-sak!
        'rayxona@crm.uz': {
          id: 'prof-rayxona-sak',
          email: 'rayxona@sak',
          fullName: 'Rayxona',
          action: 'deleted',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
      },
      blocked_usernames: {
        rayxona: {
          id: 'prof-rayxona-sak',
          email: 'rayxona@sak',
          fullName: 'Rayxona',
          action: 'deleted',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
      },
      blocked_phones: {},
      blocked_names: {
        rayxona: {
          id: 'prof-rayxona-sak',
          email: 'rayxona@sak',
          fullName: 'Rayxona',
          action: 'deleted',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
      },
    }

    // Real employee rayxona@crm.uz must NOT be treated as banned/deleted!
    const checkValid = isUserMatchedInBans(
      {
        id: 'prof-rayxona-valid',
        email: 'rayxona@crm.uz',
        fullName: 'Rayxona Ismatillayeva',
      },
      legacyCollateralBans
    )
    expect(checkValid.banned).toBe(false)

    // The actually deleted invalid record rayxona@sak MUST still match its own exact ban
    const checkDeleted = isUserMatchedInBans(
      {
        id: 'prof-rayxona-sak',
        email: 'rayxona@sak',
        fullName: 'Rayxona',
      },
      legacyCollateralBans
    )
    expect(checkDeleted.banned).toBe(true)
    expect(checkDeleted.record?.action).toBe('deleted')
  })

  it('matches exact banned profile ID and exact banned email accurately', () => {
    const bans: AuthBansData = {
      blocked_ids: {
        'prof-exact-1': {
          id: 'prof-exact-1',
          email: 'blocked@crm.uz',
          action: 'blocked',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
      },
      blocked_emails: {
        'blocked@crm.uz': {
          id: 'prof-exact-1',
          email: 'blocked@crm.uz',
          action: 'blocked',
          timestamp: '2026-12-01T10:00:00.000Z',
        },
      },
      blocked_usernames: {},
      blocked_phones: {},
      blocked_names: {},
    }

    expect(
      isUserMatchedInBans({ id: 'prof-exact-1', email: 'blocked@crm.uz' }, bans).banned
    ).toBe(true)
    expect(
      isUserMatchedInBans({ id: 'prof-other-2', email: 'blocked@other.uz' }, bans).banned
    ).toBe(false)
  })
})
