import { describe, expect, it } from 'vitest'
import {
  PILOT_MANAGER_EMAIL,
  auditManagerProfiles,
  auditStaffProfiles,
  canProceedWithRemainingManagers,
  isValidMigrationEmail,
  parseBanAndDeletedRegistries,
  planAllEligibleMigration,
  redactSensitiveFields,
  type RawProfileRecord,
  type RawUserRoleRecord,
} from './managerMigration'

describe('managerMigration email validation & redaction', () => {
  it('accepts valid manager emails and rejects invalid domains like rayxona@sak', () => {
    expect(isValidMigrationEmail('abduali@crm.uz')).toBe(true)
    expect(isValidMigrationEmail('  Manager.One+sak@crm.uz  ')).toBe(true)
    expect(isValidMigrationEmail('rayxona@sak')).toBe(false)
    expect(isValidMigrationEmail('no-at-symbol.uz')).toBe(false)
    expect(isValidMigrationEmail('bad@domain.a')).toBe(false)
    expect(isValidMigrationEmail('')).toBe(false)
    expect(isValidMigrationEmail(null)).toBe(false)
  })

  it('strips all password and token fields recursively from backup/report payloads', () => {
    const raw = {
      id: 'mgr-1',
      full_name: 'Abduali',
      email: 'abduali@crm.uz',
      password: 'plain-password',
      raw_password: 'raw-password',
      temp_password: 'temp-password',
      temporary_password: 'temporary-password',
      idToken: 'eyJ...',
      refreshToken: 'ref-123',
      accessToken: 'acc-123',
      nested: {
        keep: true,
        secret: 'top-secret',
        token: 'tok-xyz',
      },
    }

    const sanitized = redactSensitiveFields(raw)
    expect(sanitized).toEqual({
      id: 'mgr-1',
      full_name: 'Abduali',
      email: 'abduali@crm.uz',
      nested: { keep: true },
    })
  })
})

describe('managerMigration classification & pilot gate', () => {
  const buildDataset = (pilotMigrated: boolean): {
    profiles: RawProfileRecord[]
    userRoles: RawUserRoleRecord[]
  } => {
    const profiles: RawProfileRecord[] = [
      // Non-manager accounts (should not be classified as managers, but still checked for email collisions)
      { id: 'sa-1', full_name: 'Super Admin', email: 'superadmin@crm.local', role: 'super_admin', is_active: true },
      { id: 'cash-1', full_name: 'Cashier', email: 'kassa@crm.uz', role: 'cashier', is_active: true },

      // Pilot manager
      { id: 'mgr-pilot', full_name: 'Abduali', email: PILOT_MANAGER_EMAIL, role: 'manager', is_active: true },

      // Valid active unmigrated managers
      { id: 'mgr-2', full_name: 'Dilshod', email: 'dilshod@crm.uz', role: 'manager', is_active: true },
      { id: 'mgr-3', full_name: 'Malika', email: 'malika@crm.uz', role: 'manager', is_active: true },

      // Duplicate active email pair (umidjon@crm.uz + d0a0fad9)
      { id: 'mgr-umid-1', full_name: 'Umidjon Primary', email: 'umidjon@crm.uz', role: 'manager', is_active: true },
      { id: 'd0a0fad9', full_name: 'Umidjon Duplicate', email: 'umidjon@crm.uz', role: 'manager', is_active: true },

      // Invalid email domain (rayxona@sak)
      { id: 'mgr-rayxona', full_name: 'Rayxona', email: 'rayxona@sak', role: 'manager', is_active: true },

      // Inactive manager
      { id: 'mgr-inactive', full_name: 'Inactive Manager', email: 'inactive@crm.uz', role: 'manager', is_active: false },

      // 4 deleted manager profiles (via is_deleted, deleted_at, and auth_bans)
      { id: 'del-1', full_name: 'Deleted 1', email: 'del1@crm.uz', role: 'manager', is_deleted: true },
      { id: 'del-2', full_name: 'Deleted 2', email: 'del2@crm.uz', role: 'manager', deleted_at: '2026-01-01T00:00:00Z' },
      { id: 'del-3', full_name: 'Deleted 3', email: 'del3@crm.uz', role: 'manager', is_active: true },
      { id: 'del-4', full_name: 'Deleted 4', email: 'del4@crm.uz', role: 'manager', is_active: true },
    ]

    const userRoles: RawUserRoleRecord[] = [
      {
        uid: 'uid-superadmin',
        profile_id: 'sa-1',
        email: 'superadmin@crm.local',
        role: 'super_admin',
        is_active: true,
        is_deleted: false,
      },
    ]

    if (pilotMigrated) {
      userRoles.push({
        uid: 'uid-pilot-abduali',
        profile_id: 'mgr-pilot',
        email: PILOT_MANAGER_EMAIL,
        role: 'manager',
        is_active: true,
        is_deleted: false,
      })
    }

    return { profiles, userRoles }
  }

  it('classifies active, duplicate, invalid, inactive, and deleted managers accurately', () => {
    const { profiles, userRoles } = buildDataset(false)
    const result = auditManagerProfiles({
      profiles,
      userRoles,
      bannedDeletedIds: new Set(['del-3']),
      bannedDeletedEmails: new Set(['del4@crm.uz']),
    })

    const byId = new Map(result.managers.map((m) => [m.profileId, m]))

    expect(byId.get('mgr-pilot')?.category).toBe('ACTIVE_UNMIGRATED')
    expect(byId.get('mgr-2')?.category).toBe('ACTIVE_UNMIGRATED')
    expect(byId.get('mgr-3')?.category).toBe('ACTIVE_UNMIGRATED')

    // Duplicate umidjon@crm.uz records are BOTH blocked from auto-migration
    expect(byId.get('mgr-umid-1')?.category).toBe('DUPLICATE_OR_INVALID')
    expect(byId.get('mgr-umid-1')?.eligibleForAutoMigration).toBe(false)
    expect(byId.get('d0a0fad9')?.category).toBe('DUPLICATE_OR_INVALID')
    expect(byId.get('d0a0fad9')?.eligibleForAutoMigration).toBe(false)
    expect(result.duplicateEmails.has('umidjon@crm.uz')).toBe(true)

    // Invalid rayxona@sak is blocked from auto-migration
    expect(byId.get('mgr-rayxona')?.category).toBe('DUPLICATE_OR_INVALID')
    expect(byId.get('mgr-rayxona')?.eligibleForAutoMigration).toBe(false)

    // Inactive manager is skipped
    expect(byId.get('mgr-inactive')?.category).toBe('INACTIVE')
    expect(byId.get('mgr-inactive')?.eligibleForAutoMigration).toBe(false)

    // All 4 deleted managers are classified DELETED and never eligible
    for (const delId of ['del-1', 'del-2', 'del-3', 'del-4']) {
      expect(byId.get(delId)?.category).toBe('DELETED')
      expect(byId.get(delId)?.eligibleForAutoMigration).toBe(false)
    }

    // Pilot is NOT yet verified
    expect(result.pilot.found).toBe(true)
    expect(result.pilot.verified).toBe(false)
  })

  it('enforces the pilot gate: blocks remaining managers until abduali@crm.uz is verified', () => {
    const beforePilot = auditManagerProfiles(buildDataset(false))

    // Targeting pilot itself is allowed so pilot can be migrated first
    expect(canProceedWithRemainingManagers(beforePilot.pilot, 'mgr-pilot').allowed).toBe(true)

    // Targeting another manager or batch run is BLOCKED until pilot is verified
    expect(canProceedWithRemainingManagers(beforePilot.pilot, 'mgr-2').allowed).toBe(false)
    expect(canProceedWithRemainingManagers(beforePilot.pilot).allowed).toBe(false)

    // Once pilot is linked & active in user_roles with role='manager', remaining managers unlock
    const afterPilot = auditManagerProfiles(buildDataset(true))
    expect(afterPilot.pilot.verified).toBe(true)
    expect(afterPilot.pilot.uid).toBe('uid-pilot-abduali')
    expect(afterPilot.managers.find((m) => m.profileId === 'mgr-pilot')?.category).toBe('ALREADY_MIGRATED')
    expect(canProceedWithRemainingManagers(afterPilot.pilot, 'mgr-2').allowed).toBe(true)
    expect(canProceedWithRemainingManagers(afterPilot.pilot).allowed).toBe(true)
  })

  it('flags user_roles role mismatch, email conflict, and legacy employee role as MANUAL_REVIEW', () => {
    const profiles: RawProfileRecord[] = [
      { id: 'mgr-mismatch', full_name: 'Role Mismatch', email: 'mismatch@crm.uz', role: 'manager', is_active: true },
      { id: 'mgr-conflict', full_name: 'Email Conflict', email: 'conflict@crm.uz', role: 'manager', is_active: true },
      { id: 'mgr-legacy', full_name: 'Legacy Employee', email: 'legacy@crm.uz', role: 'employee', is_active: true },
    ]
    const userRoles: RawUserRoleRecord[] = [
      {
        uid: 'uid-mismatch',
        profile_id: 'mgr-mismatch',
        email: 'mismatch@crm.uz',
        role: 'super_admin',
        is_active: true,
        is_deleted: false,
      },
      {
        uid: 'uid-other',
        profile_id: 'someone-else',
        email: 'conflict@crm.uz',
        role: 'manager',
        is_active: true,
        is_deleted: false,
      },
    ]

    const result = auditManagerProfiles({ profiles, userRoles })
    const byId = new Map(result.managers.map((m) => [m.profileId, m]))

    expect(byId.get('mgr-mismatch')?.category).toBe('MANUAL_REVIEW')
    expect(byId.get('mgr-conflict')?.category).toBe('MANUAL_REVIEW')
    expect(byId.get('mgr-legacy')?.category).toBe('MANUAL_REVIEW')
  })

  it('parses map-based auth_bans and array-based deleted_registry cleanly', () => {
    const parsed = parseBanAndDeletedRegistries(
      {
        blocked_ids: {
          'id-blocked': { action: 'blocked' },
          'id-deleted': { action: 'deleted' },
        },
        blocked_emails: {
          'Blocked@crm.uz': { action: 'blocked' },
          'Deleted@crm.uz': { action: 'deleted' },
        },
      },
      {
        ids: ['reg-del-1'],
        emails: ['RegDel@crm.uz'],
      }
    )

    expect(parsed.bannedBlockedIds.has('id-blocked')).toBe(true)
    expect(parsed.bannedDeletedIds.has('id-deleted')).toBe(true)
    expect(parsed.bannedDeletedIds.has('reg-del-1')).toBe(true)
    expect(parsed.bannedBlockedEmails.has('blocked@crm.uz')).toBe(true)
    expect(parsed.bannedDeletedEmails.has('deleted@crm.uz')).toBe(true)
    expect(parsed.bannedDeletedEmails.has('regdel@crm.uz')).toBe(true)
  })

  it('builds controlled batches for ALL eligible managers with pilot first and special cases isolated', () => {
    const { profiles, userRoles } = buildDataset(false)
    const audit = auditManagerProfiles({
      profiles,
      userRoles,
      bannedDeletedIds: new Set(['del-3']),
      bannedDeletedEmails: new Set(['del4@crm.uz']),
    })

    const plan = planAllEligibleMigration(audit.managers, 2)

    // Pilot abduali@crm.uz + dilshod@crm.uz + malika@crm.uz = 3 eligible managers in 2 controlled batches
    expect(plan.orderedEligible.map((m) => m.email)).toEqual([
      PILOT_MANAGER_EMAIL,
      'dilshod@crm.uz',
      'malika@crm.uz',
    ])
    expect(plan.batches).toHaveLength(2)
    expect(plan.batches[0]).toHaveLength(2)
    expect(plan.batches[1]).toHaveLength(1)

    // Special cases isolated into manualReview (duplicate umidjon pair + invalid rayxona@sak)
    expect(plan.manualReview.map((m) => m.profileId).sort()).toEqual([
      'd0a0fad9',
      'mgr-rayxona',
      'mgr-umid-1',
    ])

    // Inactive + 4 deleted isolated into skipped
    expect(plan.skipped).toHaveLength(5)
  })
})

describe('auditStaffProfiles for all 8 CRM staff (6 Managers + 2 Super Admins)', () => {
  it('audits 6 Managers + 2 Super Admins, preserves exact roles, isolates MISSING_EMAIL & conflicts, and orders batches', () => {
    const profiles: RawProfileRecord[] = [
      // 2 Super Admins: 1 already migrated, 1 active unmigrated
      {
        id: 'sa-umidjon',
        full_name: 'Umidjon Sodiqov',
        email: 'umidjonsodiqov550@gmail.com',
        phone: '+998901110001',
        role: 'super_admin',
        is_active: true,
      },
      {
        id: 'sa-second',
        full_name: 'Second Super Admin',
        email: 'admin2@sakprime.uz',
        phone: '+998901110002',
        role: 'super_admin',
        is_active: true,
      },
      // 6 Managers:
      // 1. Pilot manager (active unmigrated)
      {
        id: 'mgr-abduali',
        full_name: 'Abduali',
        email: PILOT_MANAGER_EMAIL,
        phone: '+998901110003',
        role: 'manager',
        is_active: true,
      },
      // 2. Standard active unmigrated manager
      {
        id: 'mgr-dilshod',
        full_name: 'Dilshod',
        email: 'dilshod@crm.uz',
        phone: '+998901110004',
        role: 'manager',
        is_active: true,
      },
      // 3. Manager with MISSING_EMAIL (must NOT fabricate email)
      {
        id: 'mgr-noemail',
        full_name: 'No Email Manager',
        email: '',
        phone: '+998901110005',
        role: 'manager',
        is_active: true,
      },
      // 4. Invalid email domain (rayxona@sak) + name overlap with Rayxona Ismatillayeva
      {
        id: 'mgr-rayxona-1',
        full_name: 'Rayxona',
        email: 'rayxona@sak',
        phone: '+998901110006',
        role: 'manager',
        is_active: true,
      },
      // 5. Rayxona Ismatillayeva (active unmigrated, triggers name overlap note with Rayxona)
      {
        id: 'mgr-rayxona-2',
        full_name: 'RAYXONA ISMATILLAYEVA',
        email: 'rayxona.i@crm.uz',
        phone: '+998901110007',
        role: 'manager',
        is_active: true,
      },
      // 6. Umidjon manager overlapping prefix with Umidjon Sodiqov (Super Admin)
      {
        id: 'mgr-umidjon',
        full_name: 'Umidjon Manager',
        email: 'umidjon@crm.uz',
        phone: '+998901110008',
        role: 'manager',
        is_active: true,
      },
    ]

    const userRoles: RawUserRoleRecord[] = [
      {
        uid: 'uid-sa-umidjon',
        profile_id: 'sa-umidjon',
        email: 'umidjonsodiqov550@gmail.com',
        role: 'super_admin',
        is_active: true,
        is_deleted: false,
      },
    ]

    const audit = auditStaffProfiles({
      profiles,
      userRoles,
      includeAllStaff: true,
    })

    expect(audit.staff).toHaveLength(8)
    expect(audit.superAdmins).toHaveLength(2)
    expect(audit.managers).toHaveLength(6)

    const byId = new Map(audit.staff.map((s) => [s.profileId, s]))

    // Super Admin 1 already migrated with exact role preserved
    expect(byId.get('sa-umidjon')?.category).toBe('ALREADY_MIGRATED')
    expect(byId.get('sa-umidjon')?.role).toBe('super_admin')

    // Super Admin 2 eligible for auto-migration preserving super_admin role
    expect(byId.get('sa-second')?.category).toBe('ACTIVE_UNMIGRATED')
    expect(byId.get('sa-second')?.role).toBe('super_admin')
    expect(byId.get('sa-second')?.eligibleForAutoMigration).toBe(true)

    // MISSING_EMAIL explicitly isolated (distinct from DUPLICATE_OR_INVALID)
    expect(byId.get('mgr-noemail')?.category).toBe('MISSING_EMAIL')
    expect(byId.get('mgr-noemail')?.email).toBe('')
    expect(byId.get('mgr-noemail')?.eligibleForAutoMigration).toBe(false)

    // Invalid email rayxona@sak isolated as DUPLICATE_OR_INVALID
    expect(byId.get('mgr-rayxona-1')?.category).toBe('DUPLICATE_OR_INVALID')
    expect(byId.get('mgr-rayxona-1')?.eligibleForAutoMigration).toBe(false)

    // Identity overlap investigation notes attached without auto-merging
    expect(byId.get('mgr-rayxona-1')?.investigationNotes.some((n) => n.includes('mgr-rayxona-2'))).toBe(true)
    expect(byId.get('mgr-rayxona-2')?.investigationNotes.some((n) => n.includes('mgr-rayxona-1'))).toBe(true)
    expect(byId.get('sa-umidjon')?.investigationNotes.some((n) => n.includes('mgr-umidjon'))).toBe(true)
    expect(byId.get('mgr-umidjon')?.investigationNotes.some((n) => n.includes('sa-umidjon'))).toBe(true)

    // Batch plan prioritizes Super Admin first, then pilot abduali@crm.uz, then remaining eligible managers alphabetically
    const plan = planAllEligibleMigration(audit.staff, 5)
    expect(plan.orderedEligible.map((s) => `${s.role}:${s.email}`)).toEqual([
      'super_admin:admin2@sakprime.uz',
      `manager:${PILOT_MANAGER_EMAIL}`,
      'manager:dilshod@crm.uz',
      'manager:rayxona.i@crm.uz',
      'manager:umidjon@crm.uz',
    ])
    expect(plan.alreadyMigrated.map((s) => s.profileId)).toEqual(['sa-umidjon'])
    expect(plan.missingEmail.map((s) => s.profileId)).toEqual(['mgr-noemail'])
    expect(plan.manualReview.map((s) => s.profileId)).toEqual(['mgr-rayxona-1'])
    expect(plan.skipped).toHaveLength(0)
  })

  it('flags shared phone numbers, exact duplicate full_name, and super_admin/manager role mismatch as MANUAL_REVIEW', () => {
    const profiles: RawProfileRecord[] = [
      {
        id: 'sa-mismatched',
        full_name: 'Admin Demoted',
        email: 'admin.mismatch@crm.uz',
        phone: '+998901234567',
        role: 'super_admin',
        is_active: true,
      },
      {
        id: 'mgr-phone-1',
        full_name: 'Shared Phone A',
        email: 'phone.a@crm.uz',
        phone: '+998 90 555 44 33',
        role: 'manager',
        is_active: true,
      },
      {
        id: 'mgr-phone-2',
        full_name: 'Shared Phone B',
        email: 'phone.b@crm.uz',
        phone: '905554433',
        role: 'manager',
        is_active: true,
      },
      {
        id: 'mgr-name-1',
        full_name: 'Jasur Karimov',
        email: 'jasur1@crm.uz',
        phone: '+998907770001',
        role: 'manager',
        is_active: true,
      },
      {
        id: 'mgr-name-2',
        full_name: '  jasur   karimov ',
        email: 'jasur2@crm.uz',
        phone: '+998907770002',
        role: 'manager',
        is_active: true,
      },
    ]

    const userRoles: RawUserRoleRecord[] = [
      {
        uid: 'uid-sa-mismatch',
        profile_id: 'sa-mismatched',
        email: 'admin.mismatch@crm.uz',
        role: 'manager', // mismatch: profile is super_admin
        is_active: true,
        is_deleted: false,
      },
    ]

    const audit = auditStaffProfiles({ profiles, userRoles, includeAllStaff: true })
    const byId = new Map(audit.staff.map((s) => [s.profileId, s]))

    expect(byId.get('sa-mismatched')?.category).toBe('MANUAL_REVIEW')
    expect(byId.get('mgr-phone-1')?.category).toBe('MANUAL_REVIEW')
    expect(byId.get('mgr-phone-2')?.category).toBe('MANUAL_REVIEW')
    expect(byId.get('mgr-name-1')?.category).toBe('MANUAL_REVIEW')
    expect(byId.get('mgr-name-2')?.category).toBe('MANUAL_REVIEW')
    expect(audit.duplicatePhones.has('905554433')).toBe(true)
  })
})

