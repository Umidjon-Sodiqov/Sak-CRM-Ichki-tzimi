import { describe, expect, it } from 'vitest'
import { auditStaffProfiles, type RawProfileRecord, type RawUserRoleRecord } from './managerMigration'
import {
  buildClientMigrationReport,
  extractFirebaseErrorInfo,
  type ClientMigrationItemResult,
} from './clientStaffMigration'

describe('clientStaffMigration — 8-employee report & error handling', () => {
  it('computes accurate 9-row final report metrics for 6 managers + 2 super admins', () => {
    const profiles: RawProfileRecord[] = [
      { id: 'sa-1', full_name: 'Super Admin 1', email: 'superadmin@crm.local', role: 'super_admin', is_active: true },
      { id: 'sa-2', full_name: 'Super Admin 2', email: 'umidjonsodiqov550@gmail.com', role: 'super_admin', is_active: true },
      { id: 'm-1', full_name: 'Abduali', email: 'abduali@crm.uz', role: 'manager', is_active: true },
      { id: 'm-2', full_name: 'Manager Two', email: 'm2@crm.uz', role: 'manager', is_active: true },
      { id: 'm-3', full_name: 'No Email Manager', email: '', role: 'manager', is_active: true },
      { id: 'm-4', full_name: 'Invalid Email Manager', email: 'rayxona@sak', role: 'manager', is_active: true },
      { id: 'm-5', full_name: 'Manager Five', email: 'm5@crm.uz', role: 'manager', is_active: true },
      { id: 'm-6', full_name: 'Manager Six', email: 'm6@crm.uz', role: 'manager', is_active: true },
    ]
    const userRoles: RawUserRoleRecord[] = [
      { uid: 'uid-sa-1', profile_id: 'sa-1', email: 'superadmin@crm.local', role: 'super_admin', is_active: true, is_deleted: false },
      { uid: 'uid-m-1', profile_id: 'm-1', email: 'abduali@crm.uz', role: 'manager', is_active: true, is_deleted: false },
    ]

    const audit = auditStaffProfiles({ profiles, userRoles, includeAllStaff: true })
    const activeStaff = audit.staff.filter((s) => !s.isDeleted)

    const results = new Map<string, ClientMigrationItemResult>([
      [
        'sa-2',
        {
          profileId: 'sa-2',
          fullName: 'Super Admin 2',
          email: 'umidjonsodiqov550@gmail.com',
          role: 'super_admin',
          status: 'REUSED_AND_LINKED',
          uid: 'uid-sa-2',
          verified: true,
          resetEmailSent: false,
          message: 'Reused',
        },
      ],
      [
        'm-2',
        {
          profileId: 'm-2',
          fullName: 'Manager Two',
          email: 'm2@crm.uz',
          role: 'manager',
          status: 'NEWLY_REGISTERED_AND_LINKED',
          uid: 'uid-m-2',
          verified: true,
          resetEmailSent: true,
          message: 'Created',
        },
      ],
      [
        'm-5',
        {
          profileId: 'm-5',
          fullName: 'Manager Five',
          email: 'm5@crm.uz',
          role: 'manager',
          status: 'MANUAL_REVIEW',
          uid: null,
          verified: false,
          resetEmailSent: false,
          errorCode: 'auth/email-already-in-use',
          message: 'Already exists in Auth',
        },
      ],
      [
        'm-6',
        {
          profileId: 'm-6',
          fullName: 'Manager Six',
          email: 'm6@crm.uz',
          role: 'manager',
          status: 'FAILED',
          uid: null,
          verified: false,
          resetEmailSent: false,
          errorCode: 'permission-denied',
          message: 'Firestore rule denied',
        },
      ],
    ])

    const report = buildClientMigrationReport(activeStaff, results)
    expect(report).toEqual({
      totalEmployees: 8,
      managers: 6,
      superAdmins: 2,
      alreadyRegistered: 3, // sa-1, m-1, and reused sa-2
      newlyRegistered: 1, // m-2
      successfullyLinked: 2, // sa-2 (reused & linked) + m-2 (newly created & linked)
      missingEmail: 1, // m-3
      duplicateOrConflicting: 2, // m-4 (invalid email) + m-5 (auth/email-already-in-use)
      failed: 1, // m-6
    })
  })

  it('extracts structured Firebase error codes cleanly', () => {
    const info = extractFirebaseErrorInfo(
      Object.assign(new Error('Email already in use'), { code: 'auth/email-already-in-use' })
    )
    expect(info).toEqual({
      code: 'auth/email-already-in-use',
      message: 'Email already in use',
    })
  })
})
