import { describe, expect, it } from 'vitest'
import {
  buildManagersDashboardData,
  filterManagerRows,
  filterVisibleProfiles,
} from './managerTypes'
import type { Client, Profile, UserRoleMapping } from '../../types'
import type { AuthBansData } from '../../lib/authAccessControl'

describe('buildManagersDashboardData', () => {
  it('places newly created managers at the very top of rows regardless of UID order', () => {
    const profiles: Profile[] = [
      {
        id: 'aaa_old_manager',
        full_name: 'Old Manager',
        role: 'manager',
        email: 'old@crm.uz',
        phone: '+998901111111',
        avatar_url: null,
        is_active: true,
        language: 'uz',
        created_at: '2026-01-10T10:00:00.000Z',
        updated_at: '2026-01-10T10:00:00.000Z',
      },
      {
        id: 'zzz_newest_manager',
        full_name: 'Brand New Manager',
        role: 'manager',
        email: 'newmanager@crm.uz',
        phone: '+998909999999',
        avatar_url: null,
        is_active: true,
        language: 'uz',
        created_at: '2026-12-10T22:45:00.000Z',
        updated_at: '2026-12-10T22:45:00.000Z',
      },
      {
        id: 'mmm_mid_manager',
        full_name: 'Middle Manager',
        role: 'manager',
        email: 'mid@crm.uz',
        phone: '+998902222222',
        avatar_url: null,
        is_active: true,
        language: 'uz',
        created_at: '2026-06-05T12:00:00.000Z',
        updated_at: '2026-06-05T12:00:00.000Z',
      },
    ]

    const roles: UserRoleMapping[] = [
      {
        uid: 'zzz_newest_manager',
        profile_id: 'zzz_newest_manager',
        email: 'newmanager@crm.uz',
        role: 'manager',
        is_active: true,
        is_deleted: false,
      },
    ]

    const clients: Client[] = [
      {
        id: 'client_1',
        first_name: 'Test',
        last_name: 'Client',
        phone: '+998900000001',
        assigned_to: 'zzz_newest_manager',
        created_by: 'zzz_newest_manager',
        status: 'completed',
        payment_status: 'completed',
        service_type: 'Viza',
        service_price: 1_000_000,
        service_cost: 200_000,
        created_at: '2026-12-10T22:46:00.000Z',
        updated_at: '2026-12-10T22:46:00.000Z',
      } as Client,
    ]

    const { rows, summary } = buildManagersDashboardData(profiles, clients, undefined, roles)

    expect(rows.map((r) => r.profile.id)).toEqual([
      'zzz_newest_manager',
      'mmm_mid_manager',
      'aaa_old_manager',
    ])
    expect(rows[0].authLinked).toBe(true)
    expect(rows[0].authUid).toBe('zzz_newest_manager')
    expect(rows[1].authLinked).toBe(false)
    // Verify exact 40% net profit commission formula: (1,000,000 - 200,000) * 0.4 = 320,000
    expect(rows[0].stats.totalCommission).toBe(320_000)
    expect(summary.totalCommission).toBe(320_000)
    expect(summary.totalManagers).toBe(3)
  })
})

describe('Employees / Menejerlar visibility and filtering (Rayxona recovery verification)', () => {
  it('keeps restored active rayxona@crm.uz visible despite collateral rayxona@sak bans while hiding soft-deleted duplicates', () => {
    const restoredRayxona: Profile = {
      id: 'prof_rayxona_orig',
      full_name: 'Rayxona',
      role: 'manager',
      email: 'rayxona@crm.uz',
      phone: '+998901234567',
      avatar_url: null,
      is_active: true,
      is_deleted: false,
      deleted_at: null,
      blocked_at: null,
      language: 'uz',
      created_at: '2026-02-01T10:00:00.000Z',
      updated_at: '2026-12-11T10:00:00.000Z',
    }

    const softDeletedDuplicate: Profile = {
      id: 'prof_rayxona_sak',
      full_name: 'Rayxona',
      role: 'manager',
      email: 'rayxona@sak',
      phone: null,
      avatar_url: null,
      is_active: false,
      is_deleted: true,
      deleted_at: '2026-12-08T09:00:00.000Z',
      language: 'uz',
      created_at: '2026-02-02T10:00:00.000Z',
      updated_at: '2026-12-08T09:00:00.000Z',
    }

    const blockedEmployee: Profile = {
      id: 'prof_blocked_emp',
      full_name: 'Blocked Manager',
      role: 'manager',
      email: 'blocked@crm.uz',
      phone: null,
      avatar_url: null,
      is_active: false,
      is_deleted: false,
      deleted_at: null,
      language: 'uz',
      created_at: '2026-03-01T10:00:00.000Z',
      updated_at: '2026-03-01T10:00:00.000Z',
    }

    const collateralBans: AuthBansData = {
      blocked_ids: {
        prof_rayxona_sak: {
          id: 'prof_rayxona_sak',
          email: 'rayxona@sak',
          action: 'deleted',
          timestamp: '2026-12-08T09:00:00.000Z',
        },
      },
      blocked_emails: {
        'rayxona@sak': {
          id: 'prof_rayxona_sak',
          email: 'rayxona@sak',
          action: 'deleted',
          timestamp: '2026-12-08T09:00:00.000Z',
        },
      },
      blocked_usernames: {
        rayxona: {
          id: 'prof_rayxona_sak',
          email: 'rayxona@sak',
          action: 'deleted',
          timestamp: '2026-12-08T09:00:00.000Z',
        },
      },
      blocked_phones: {},
      blocked_names: {
        rayxona: {
          id: 'prof_rayxona_sak',
          email: 'rayxona@sak',
          action: 'deleted',
          timestamp: '2026-12-08T09:00:00.000Z',
        },
      },
    }

    const visible = filterVisibleProfiles(
      [restoredRayxona, softDeletedDuplicate, blockedEmployee],
      collateralBans,
      ['prof_rayxona_orig', 'prof_rayxona_sak']
    )

    expect(visible.map((p) => p.id)).toEqual(['prof_rayxona_orig', 'prof_blocked_emp'])
    expect(visible.find((p) => p.id === 'prof_rayxona_orig')?.is_active).toBe(true)
    expect(visible.find((p) => p.id === 'prof_blocked_emp')?.is_active).toBe(false)
  })

  it('finds rayxona@crm.uz across All, Active, Manager role filter, and search while preserving 40% commission stats', () => {
    const profiles: Profile[] = [
      {
        id: 'prof_rayxona_orig',
        full_name: 'Rayxona',
        role: 'manager',
        email: 'rayxona@crm.uz',
        phone: '+998901234567',
        avatar_url: null,
        is_active: true,
        is_deleted: false,
        deleted_at: null,
        language: 'uz',
        created_at: '2026-02-01T10:00:00.000Z',
        updated_at: '2026-12-11T10:00:00.000Z',
      },
      {
        id: 'prof_admin',
        full_name: 'Super Admin',
        role: 'super_admin',
        email: 'admin@crm.uz',
        phone: '+998900000000',
        avatar_url: null,
        is_active: true,
        is_deleted: false,
        deleted_at: null,
        language: 'uz',
        created_at: '2026-01-01T10:00:00.000Z',
        updated_at: '2026-01-01T10:00:00.000Z',
      },
    ]

    const roles: UserRoleMapping[] = [
      {
        uid: 'uid_rayxona_auth',
        profile_id: 'prof_rayxona_orig',
        email: 'rayxona@crm.uz',
        role: 'manager',
        is_active: true,
        is_deleted: false,
      },
    ]

    const clients: Client[] = [
      {
        id: 'client_rayxona_1',
        first_name: 'Dilshod',
        last_name: 'Karimov',
        phone: '+998911112233',
        assigned_to: 'prof_rayxona_orig',
        created_by: 'prof_rayxona_orig',
        status: 'completed',
        payment_status: 'completed',
        service_type: 'Viza',
        service_price: 2_500_000,
        service_cost: 500_000,
        created_at: '2026-05-01T10:00:00.000Z',
        updated_at: '2026-05-01T10:00:00.000Z',
      } as Client,
    ]

    const { rows } = buildManagersDashboardData(profiles, clients, undefined, roles)

    const allRows = filterManagerRows(rows, {
      statusTab: 'all',
      roleFilter: 'all',
      dateRange: 'all',
      searchQuery: '',
    })
    expect(allRows).toHaveLength(2)

    const activeManagers = filterManagerRows(rows, {
      statusTab: 'active',
      roleFilter: 'manager',
      dateRange: 'all',
      searchQuery: '',
    })
    expect(activeManagers).toHaveLength(1)
    expect(activeManagers[0].profile.id).toBe('prof_rayxona_orig')
    expect(activeManagers[0].authLinked).toBe(true)
    expect(activeManagers[0].authUid).toBe('uid_rayxona_auth')
    // (2,500,000 - 500,000) * 40% = 800,000
    expect(activeManagers[0].stats.totalCommission).toBe(800_000)

    const byEmail = filterManagerRows(rows, {
      statusTab: 'all',
      roleFilter: 'all',
      dateRange: 'all',
      searchQuery: 'rayxona@crm.uz',
    })
    expect(byEmail.map((r) => r.profile.id)).toEqual(['prof_rayxona_orig'])

    const byOriginalId = filterManagerRows(rows, {
      statusTab: 'all',
      roleFilter: 'all',
      dateRange: 'all',
      searchQuery: 'prof_rayxona_orig',
    })
    expect(byOriginalId.map((r) => r.profile.id)).toEqual(['prof_rayxona_orig'])
  })
})

