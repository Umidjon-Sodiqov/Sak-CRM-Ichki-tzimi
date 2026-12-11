import { format, subDays, isToday, isYesterday } from 'date-fns'
import type { Client, Profile, UserRole, UserRoleMapping } from '../../types'
import {
  calculateClientFinancials,
  computeManagerCommissions,
  type DailySettlement,
  type ManagerCommissionStats,
} from '../../lib/commission'
import { isUserMatchedInBans, type AuthBansData } from '../../lib/authAccessControl'

export function toSafeDate(val: unknown): Date | null {
  if (!val) return null
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val
  }
  if (typeof val === 'object' && val !== null) {
    const anyVal = val as any
    if (typeof anyVal.toDate === 'function') {
      const d = anyVal.toDate()
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null
    }
    if (typeof anyVal.seconds === 'number') {
      const d = new Date(anyVal.seconds * 1000)
      return Number.isNaN(d.getTime()) ? null : d
    }
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

export type ManagerStatusCategory = 'active' | 'pending' | 'blocked'

export interface ManagerRowData {
  profile: Profile
  stats: ManagerCommissionStats
  statusCategory: ManagerStatusCategory
  commissionRate: number
  displayEmail: string
  hasMissingEmail: boolean
  isSuperAdminEmail: boolean
  authLinked: boolean
  authUid: string | null
}

export interface ManagersSummaryMetrics {
  totalManagers: number
  managerRoleCount: number
  activeCount: number
  pendingCount: number
  blockedCount: number
  activePercentage: number
  newThisMonthCount: number
  managerGrowthPercentage: number
  todayRevenue: number
  yesterdayRevenue: number
  todayClientsCount: number
  revenueGrowthPercentage: number
  totalRevenue: number
  totalNetProfit: number
  totalCommission: number
  todayCommission: number
  companyShare: number
}

export function resolveProfileStatus(p: Profile): ManagerStatusCategory {
  if ((p as any).status === 'pending') return 'pending'
  if (p.is_active === false) return 'blocked'
  return 'active'
}

export function resolveProfileCredentials(p: Profile) {
  const rawEmail = (p.email || '').trim()
  const isSuperAdminEmail = p.role === 'super_admin'
  const hasMissingEmail = rawEmail.length === 0
  const displayEmail = rawEmail

  return { isSuperAdminEmail, displayEmail, hasMissingEmail }
}

export function buildManagersDashboardData(
  profiles: Profile[],
  allClients: Client[],
  settlements?: Record<string, DailySettlement>,
  roleMappings: UserRoleMapping[] = []
): { rows: ManagerRowData[]; summary: ManagersSummaryMetrics } {
  const activeClients = allClients.filter((c) => !c.deleted_at)
  const currentMonthKey = format(new Date(), 'yyyy-MM')

  const roleByProfileId = new Map<string, UserRoleMapping>()
  roleMappings.forEach((rm) => {
    if (rm.is_deleted) return
    if (rm.profile_id) {
      roleByProfileId.set(rm.profile_id, rm)
    }
    if (rm.uid) {
      roleByProfileId.set(rm.uid, rm)
    }
  })

  const rows: ManagerRowData[] = profiles.map((profile) => {
    const stats = computeManagerCommissions(
      profile.id,
      profile.full_name || '',
      activeClients,
      settlements
    )
    const statusCategory = resolveProfileStatus(profile)
    const { isSuperAdminEmail, displayEmail, hasMissingEmail } = resolveProfileCredentials(profile)
    const matchedRole = roleByProfileId.get(profile.id)

    return {
      profile,
      stats,
      statusCategory,
      commissionRate: profile.commission_rate || 40,
      displayEmail,
      hasMissingEmail,
      isSuperAdminEmail,
      authLinked: Boolean(matchedRole && matchedRole.is_active && !matchedRole.is_deleted),
      authUid: matchedRole?.uid || null,
    }
  }).sort((a, b) => {
    const aTime = toSafeDate(a.profile.created_at)?.getTime() ?? 0
    const bTime = toSafeDate(b.profile.created_at)?.getTime() ?? 0
    if (bTime !== aTime) return bTime - aTime
    return (a.profile.full_name || '').localeCompare(b.profile.full_name || '')
  })

  const totalManagers = rows.length
  const managerRoleCount = rows.filter((r) => r.profile.role === 'manager').length
  const activeCount = rows.filter((r) => r.statusCategory === 'active').length
  const pendingCount = rows.filter((r) => r.statusCategory === 'pending').length
  const blockedCount = rows.filter((r) => r.statusCategory === 'blocked').length
  const activePercentage = totalManagers > 0 ? Math.round((activeCount / totalManagers) * 100) : 0

  const newThisMonthCount = rows.filter((r) => {
    const dt = toSafeDate(r.profile.created_at)
    if (!dt) return false
    return format(dt, 'yyyy-MM') === currentMonthKey
  }).length
  const basePriorCount = Math.max(1, totalManagers - newThisMonthCount)
  const managerGrowthPercentage =
    newThisMonthCount > 0 ? Math.round((newThisMonthCount / basePriorCount) * 100) : 0

  let todayRevenue = 0
  let yesterdayRevenue = 0
  let todayClientsCount = 0
  let totalRevenue = 0
  let totalNetProfit = 0
  let totalCommission = 0
  let todayCommission = 0

  activeClients.forEach((client) => {
    const fin = calculateClientFinancials(client)
    totalRevenue += fin.revenue
    totalNetProfit += fin.netProfit
    totalCommission += fin.commission

    const dt = toSafeDate(client.created_at)
    if (dt) {
      if (isToday(dt)) {
        todayClientsCount += 1
        todayRevenue += fin.revenue
        todayCommission += fin.commission
      } else if (isYesterday(dt)) {
        yesterdayRevenue += fin.revenue
      }
    }
  })

  const revenueGrowthPercentage =
    yesterdayRevenue > 0
      ? Math.round(((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100)
      : todayRevenue > 0
      ? 100
      : 0

  const companyShare = Math.max(0, totalNetProfit - totalCommission)

  return {
    rows,
    summary: {
      totalManagers,
      managerRoleCount,
      activeCount,
      pendingCount,
      blockedCount,
      activePercentage,
      newThisMonthCount,
      managerGrowthPercentage,
      todayRevenue,
      yesterdayRevenue,
      todayClientsCount,
      revenueGrowthPercentage,
      totalRevenue,
      totalNetProfit,
      totalCommission,
      todayCommission,
      companyShare,
    },
  }
}

export interface DailyRevenuePoint {
  dateKey: string
  label: string
  fullDate: string
  revenue: number
  commission: number
  clientsCount: number
}

export function buildDailyRevenueSeries(
  clients: Client[],
  days: number
): DailyRevenuePoint[] {
  const activeClients = clients.filter((c) => !c.deleted_at)
  const dayBuckets = new Map<string, { revenue: number; commission: number; clientsCount: number }>()

  for (let i = days - 1; i >= 0; i--) {
    const d = subDays(new Date(), i)
    const key = format(d, 'yyyy-MM-dd')
    dayBuckets.set(key, { revenue: 0, commission: 0, clientsCount: 0 })
  }

  activeClients.forEach((client) => {
    const dt = toSafeDate(client.created_at)
    if (!dt) return
    const key = format(dt, 'yyyy-MM-dd')
    const bucket = dayBuckets.get(key)
    if (!bucket) return
    const fin = calculateClientFinancials(client)
    bucket.revenue += fin.revenue
    bucket.commission += fin.commission
    bucket.clientsCount += 1
  })

  return Array.from(dayBuckets.entries()).map(([dateKey, vals]) => {
    const dt = new Date(`${dateKey}T12:00:00`)
    return {
      dateKey,
      label: format(dt, 'dd.MM'),
      fullDate: format(dt, 'dd.MM.yyyy'),
      revenue: vals.revenue,
      commission: vals.commission,
      clientsCount: vals.clientsCount,
    }
  })
}

export function formatCompactCurrency(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`
  return String(value)
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  manager: 'Menejer',
  cashier: 'Kassir',
  employee: 'Xodim',
}

/**
 * Shared authoritative visibility filter for employee profiles on the Employees / Menejerlar page.
 *
 * Guarantees:
 * - Explicitly restored active profiles (`is_deleted === false && !deleted_at`) are ALWAYS visible.
 * - Soft-deleted profiles (`is_deleted === true` or `deleted_at` truthy) stay excluded.
 * - Collateral bans for different emails/IDs (e.g. `rayxona@sak`) NEVER hide `rayxona@crm.uz`.
 * - Blocked profiles (`is_active: false` or blocked in `auth_bans`) remain visible in All / Blocked views
 *   with `is_active: false` instead of vanishing silently.
 */
export function filterVisibleProfiles(
  profiles: Profile[],
  bans: AuthBansData,
  localDeletedIds: string[] = []
): Profile[] {
  const deletedSet = new Set(localDeletedIds)

  return profiles
    .filter((p) => {
      if (p.is_deleted === true || Boolean(p.deleted_at)) return false
      if (p.is_deleted === false && !p.deleted_at) return true
      if (deletedSet.has(p.id)) return false
      const banMatch = isUserMatchedInBans(
        { id: p.id, email: p.email, fullName: p.full_name, phone: p.phone },
        bans
      )
      if (banMatch.banned && banMatch.record?.action === 'deleted') return false
      return true
    })
    .map((p) => {
      if (p.is_deleted === false && p.is_active === true && !p.blocked_at) {
        return p
      }
      const banMatch = isUserMatchedInBans(
        { id: p.id, email: p.email, fullName: p.full_name, phone: p.phone },
        bans
      )
      if (banMatch.banned && banMatch.record?.action === 'blocked') {
        return { ...p, is_active: false }
      }
      return p
    })
}

export interface ManagerTableFilters {
  statusTab: 'all' | ManagerStatusCategory
  roleFilter: 'all' | UserRole
  dateRange: 'all' | '7d' | '30d' | '90d'
  searchQuery: string
  now?: Date
}

/**
 * Pure filter helper powering Menejerlar tabs (All / Active / Pending / Blocked),
 * role filter, date range, and search (by full_name, phone, email, or exact profile ID).
 */
export function filterManagerRows(
  rows: ManagerRowData[],
  filters: ManagerTableFilters
): ManagerRowData[] {
  const now = filters.now ?? new Date()
  const cutoff =
    filters.dateRange === '7d'
      ? subDays(now, 7)
      : filters.dateRange === '30d'
      ? subDays(now, 30)
      : filters.dateRange === '90d'
      ? subDays(now, 90)
      : null

  const q = filters.searchQuery.trim().toLowerCase()

  return rows.filter((row) => {
    if (filters.statusTab !== 'all' && row.statusCategory !== filters.statusTab) return false
    if (filters.roleFilter !== 'all' && row.profile.role !== filters.roleFilter) return false
    if (cutoff && row.profile.created_at) {
      const created = toSafeDate(row.profile.created_at)
      if (created && created < cutoff) return false
    }
    if (q) {
      const matchName = row.profile.full_name?.toLowerCase().includes(q)
      const matchPhone = row.profile.phone?.toLowerCase().includes(q)
      const matchEmail = row.displayEmail.toLowerCase().includes(q)
      const matchId = row.profile.id.toLowerCase().includes(q)
      if (!matchName && !matchPhone && !matchEmail && !matchId) return false
    }
    return true
  })
}
