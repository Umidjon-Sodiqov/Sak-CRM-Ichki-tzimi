import { describe, expect, it } from 'vitest'
import {
  analyzeEmployeeRecoveryCandidates,
  assertSafeRestoreRole,
  type RawHistoricalCollectionData,
} from './employeeRecovery'

describe('employeeRecovery investigation engine (Rayxona collateral deletion diagnostics)', () => {
  it('separately identifies rayxona@crm.uz and rayxona@sak without merging them and detects collateral tombstone overwrite', () => {
    const data: RawHistoricalCollectionData = {
      profiles: [
        {
          id: 'prof-rayxona-valid',
          full_name: 'Rayxona',
          email: 'rayxona@sak', // Overwritten by legacy banUserInCloud collateral tombstone!
          role: 'manager',
          is_active: false,
          is_deleted: true,
          deleted_at: '2026-12-08T09:00:00.000Z',
        },
        {
          id: 'prof-rayxona-sak',
          full_name: 'Rayxona',
          email: 'rayxona@sak',
          role: 'manager',
          is_active: false,
          is_deleted: true,
          deleted_at: '2026-12-08T09:00:00.000Z',
        },
      ],
      userRoles: [
        {
          uid: 'uid-rayxona-1',
          profile_id: 'prof-rayxona-valid',
          email: 'rayxona@crm.uz',
          role: 'manager',
          is_active: false,
          is_deleted: true,
        },
      ],
      authBans: {
        blocked_ids: {
          'prof-rayxona-valid': {
            id: 'prof-rayxona-sak',
            email: 'rayxona@sak',
            action: 'deleted',
            timestamp: '2026-12-08T09:00:00.000Z',
          },
          'prof-rayxona-sak': {
            id: 'prof-rayxona-sak',
            email: 'rayxona@sak',
            action: 'deleted',
            timestamp: '2026-12-08T09:00:00.000Z',
          },
        },
        blocked_emails: {
          'rayxona@sak': {
            id: 'prof-rayxona-sak',
            email: 'rayxona@sak',
            action: 'deleted',
            timestamp: '2026-12-08T09:00:00.000Z',
          },
          'rayxona@crm.uz': {
            id: 'prof-rayxona-sak',
            email: 'rayxona@sak',
            action: 'deleted',
            timestamp: '2026-12-08T09:00:00.000Z',
          },
        },
        blocked_usernames: {
          rayxona: {
            id: 'prof-rayxona-sak',
            email: 'rayxona@sak',
            action: 'deleted',
            timestamp: '2026-12-08T09:00:00.000Z',
          },
        },
        blocked_phones: {},
        blocked_names: {},
      },
      deletedRegistry: {
        ids: ['prof-rayxona-valid', 'prof-rayxona-sak'],
        emails: ['rayxona@sak', 'rayxona@crm.uz'],
        usernames: ['rayxona'],
        phones: [],
      },
      clients: [
        {
          id: 'client-1',
          assigned_to: 'prof-rayxona-valid',
          manager_name: 'Rayxona Ismatillayeva',
        },
      ],
      archivedClients: [],
      payments: [{ id: 'pay-1', manager_id: 'prof-rayxona-valid', amount: 500000 }],
      expenses: [{ id: 'exp-1', created_by: 'prof-rayxona-valid', amount: 100000 }],
      commissions: [
        {
          id: 'comm-1',
          manager_id: 'prof-rayxona-valid',
          commission_amount: 200000,
        },
      ],
      settlements: [{ id: 'settle-1', manager_id: 'prof-rayxona-valid' }],
      activityLogs: [{ id: 'log-1', user_id: 'prof-rayxona-valid' }],
      notifications: [
        { id: 'notif-1', user_id: 'prof-rayxona-valid', title: 'Komissiya' },
        { id: 'notif-2', recipient_manager_id: 'prof-rayxona-valid', title: "To'lov" },
      ],
      clientUsers: [{ id: 'cu-1', created_by: 'prof-rayxona-valid' }],
      localDeletedIds: ['prof-rayxona-sak'],
    }

    const report = analyzeEmployeeRecoveryCandidates(data, 'rayxona')
    expect(report.candidates).toHaveLength(2)
    expect(report.inspectedCollections).toEqual(
      expect.arrayContaining([
        'profiles',
        'user_roles',
        'clients',
        'archived_clients',
        'payments',
        'expenses',
        'manager_commissions',
        'daily_settlements',
        'activity_logs',
        'notifications',
        'client_users',
      ])
    )

    const validCandidate = report.candidates.find((c) => c.profileId === 'prof-rayxona-valid')!
    const invalidCandidate = report.candidates.find((c) => c.profileId === 'prof-rayxona-sak')!

    expect(validCandidate).toBeDefined()
    expect(validCandidate.suggestedEmail).toBe('rayxona@crm.uz')
    expect(validCandidate.isValidEmailFormat).toBe(true)
    expect(validCandidate.detectedAuthUid).toBe('uid-rayxona-1')
    expect(validCandidate.roleLinkStatus).toBe('LINKED_INACTIVE_OR_DELETED')
    expect(validCandidate.causes).toContain('SOFT_DELETED_IN_PROFILES')
    expect(validCandidate.causes).toContain('OVERWRITTEN_BY_COLLATERAL_TOMBSTONE')
    expect(validCandidate.causes).toContain('COLLATERAL_PREFIX_OR_NAME_BAN')
    expect(validCandidate.causes).toContain('LISTED_IN_DELETED_REGISTRY')
    expect(validCandidate.history.clientsCount).toBe(1)
    expect(validCandidate.history.paymentsCount).toBe(1)
    expect(validCandidate.history.expensesCount).toBe(1)
    expect(validCandidate.history.commissionsCount).toBe(1)
    expect(validCandidate.history.totalCommissionAmount).toBe(200000)
    expect(validCandidate.history.settlementsCount).toBe(1)
    expect(validCandidate.history.activityLogsCount).toBe(1)
    expect(validCandidate.history.notificationsCount).toBe(2)
    expect(validCandidate.history.clientUsersCount).toBe(1)
    expect(validCandidate.history.recoveredNamesFromHistory).toContain('Rayxona Ismatillayeva')
    // Phone was not in Firestore -> must be flagged missing, never fabricated!
    expect(validCandidate.missingFields).toContain('phone')
    expect(validCandidate.suggestedPhone).toBe('')

    // Separate invalid record rayxona@sak stays distinct and flagged as likely invalid duplicate
    expect(invalidCandidate).toBeDefined()
    expect(invalidCandidate.isLikelyInvalidDuplicate).toBe(true)
    expect(invalidCandidate.history.clientsCount).toBe(0)
  })

  it('detects missing user_roles link and email-matched user_roles profile_id mismatch', () => {
    const emptyBans = {
      blocked_ids: {},
      blocked_emails: {},
      blocked_usernames: {},
      blocked_phones: {},
      blocked_names: {},
    }

    const mismatchReport = analyzeEmployeeRecoveryCandidates(
      {
        profiles: [
          {
            id: 'prof-rayxona-orig',
            full_name: 'Rayxona',
            email: 'rayxona@crm.uz',
            role: 'manager',
            is_active: true,
            is_deleted: false,
          },
        ],
        userRoles: [
          {
            uid: 'firebase-auth-uid-rayxona',
            profile_id: 'prof-wrong-stale-id',
            email: 'rayxona@crm.uz',
            role: 'manager',
            is_active: true,
            is_deleted: false,
          },
        ],
        authBans: emptyBans,
        deletedRegistry: {},
        clients: [],
        archivedClients: [],
        payments: [],
        expenses: [],
        commissions: [],
        settlements: [],
        activityLogs: [],
        notifications: [],
        clientUsers: [],
        localDeletedIds: [],
      },
      'rayxona@crm.uz'
    )

    const mismatchCandidate = mismatchReport.candidates.find(
      (c) => c.profileId === 'prof-rayxona-orig'
    )!
    expect(mismatchCandidate.roleLinkStatus).toBe('EMAIL_ROLE_MISMATCH')
    expect(mismatchCandidate.causes).toContain('USER_ROLE_PROFILE_MISMATCH')
    expect(mismatchCandidate.detectedAuthUid).toBe('firebase-auth-uid-rayxona')

    const missingRoleReport = analyzeEmployeeRecoveryCandidates(
      {
        profiles: [
          {
            id: 'prof-rayxona-orig',
            full_name: 'Rayxona',
            email: 'rayxona@crm.uz',
            role: 'manager',
            is_active: true,
            is_deleted: false,
          },
        ],
        userRoles: [],
        authBans: emptyBans,
        deletedRegistry: {},
        clients: [],
        archivedClients: [],
        payments: [],
        expenses: [],
        commissions: [],
        settlements: [],
        activityLogs: [],
        notifications: [],
        clientUsers: [],
        localDeletedIds: [],
      },
      'rayxona@crm.uz'
    )

    const missingCandidate = missingRoleReport.candidates.find(
      (c) => c.profileId === 'prof-rayxona-orig'
    )!
    expect(missingCandidate.roleLinkStatus).toBe('MISSING_ROLE_LINK')
    expect(missingCandidate.causes).toContain('MISSING_USER_ROLE_LINK')
    expect(missingCandidate.detectedAuthUid).toBeNull()
  })

  it('enforces strict role safety: preserves manager role and forbids escalating a manager to super_admin', () => {
    expect(assertSafeRestoreRole('manager')).toBe('manager')
    expect(assertSafeRestoreRole('manager', 'manager')).toBe('manager')
    expect(assertSafeRestoreRole('super_admin', 'super_admin')).toBe('super_admin')
    expect(() => assertSafeRestoreRole('manager', 'super_admin')).toThrow(/super_admin/i)
    expect(() => assertSafeRestoreRole('employee', 'super_admin')).toThrow(/super_admin/i)
  })
})

