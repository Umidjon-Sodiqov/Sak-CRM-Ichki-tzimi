import { describe, expect, it } from 'vitest'
import { buildManagersDashboardData } from './managerTypes'
import type { Client, Profile, UserRoleMapping } from '../../types'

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
