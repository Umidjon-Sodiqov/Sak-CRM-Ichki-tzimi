import { isSuperAdminUser } from './authAccessControl'
import type { Profile } from '../types'

export type CrmRouteKey =
  | 'dashboard'
  | 'cashier'
  | 'clients'
  | 'client_detail'
  | 'managers'
  | 'archive'
  | 'reports'
  | 'payments'
  | 'documents'
  | 'flights'
  | 'drive'
  | 'notifications'
  | 'users'
  | 'security'
  | 'audit_logs'
  | 'settings'

export interface CrmRoutePermissions {
  isSuperAdmin: boolean
  isAdmin: boolean
  isCashier: boolean
  canAccessCashier: boolean
  canAccessManagers: boolean
}

export interface SidebarNavDefinition {
  key: CrmRouteKey
  path: string
  label: string
  end?: boolean
  section: 'main' | 'system'
}

export interface CrmRouteMeta {
  key: CrmRouteKey
  path: string
  title: string
  matchPrefix?: boolean
}

export const APP_TITLE_SUFFIX = 'SAK PRIME TRAVEL'

export const CRM_ROUTE_META: CrmRouteMeta[] = [
  { key: 'dashboard', path: '/', title: 'Bosh sahifa' },
  { key: 'cashier', path: '/cashier', title: 'Kassa Terminali' },
  { key: 'clients', path: '/clients', title: 'Mijozlar & Arizalar', matchPrefix: true },
  { key: 'managers', path: '/managers', title: 'Menejerlar' },
  { key: 'archive', path: '/archive', title: 'Arxiv' },
  { key: 'reports', path: '/reports', title: 'Hisobotlar' },
  { key: 'payments', path: '/payments', title: "To'lovlar" },
  { key: 'documents', path: '/documents', title: 'Hujjatlar' },
  { key: 'flights', path: '/flights', title: 'Aviabiletlar' },
  { key: 'drive', path: '/drive', title: 'Mening Diskim' },
  { key: 'notifications', path: '/notifications', title: 'Bildirishnomalar' },
  { key: 'users', path: '/users', title: 'Xodimlar & Rollar' },
  { key: 'security', path: '/security', title: 'Xavfsizlik markazi' },
  { key: 'audit_logs', path: '/audit-logs', title: 'Audit jurnali' },
  { key: 'settings', path: '/settings', title: 'Sozlamalar' },
]

/**
 * Single source of truth for CRM role-based route permissions.
 */
export function resolveRoutePermissions(
  profile: Profile | null | undefined,
  userEmail?: string | null
): CrmRoutePermissions {
  const isSuperAdmin = isSuperAdminUser(profile ?? null, userEmail)
  const isAdmin = isSuperAdmin || profile?.role === 'admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isSuperAdmin || isAdmin
  const canAccessManagers = !isCashier

  return {
    isSuperAdmin,
    isAdmin,
    isCashier,
    canAccessCashier,
    canAccessManagers,
  }
}

/**
 * Single source of truth for Sidebar navigation items visible to the current role.
 */
export function getVisibleSidebarItems(perms: CrmRoutePermissions): {
  mainItems: SidebarNavDefinition[]
  systemItems: SidebarNavDefinition[]
} {
  const mainItems: SidebarNavDefinition[] = [
    { key: 'dashboard', path: '/', label: 'Bosh sahifa', end: true, section: 'main' },
    ...(perms.canAccessCashier
      ? [{ key: 'cashier' as const, path: '/cashier', label: 'Kassa Terminali', end: true, section: 'main' as const }]
      : []),
    { key: 'clients', path: '/clients', label: 'Mijozlar & Arizalar', end: false, section: 'main' },
    ...(perms.canAccessManagers
      ? [{ key: 'managers' as const, path: '/managers', label: 'Menejerlar', end: true, section: 'main' as const }]
      : []),
    { key: 'archive', path: '/archive', label: 'Arxiv', end: true, section: 'main' },
    { key: 'reports', path: '/reports', label: 'Hisobotlar', end: true, section: 'main' },
    { key: 'payments', path: '/payments', label: "To'lovlar", end: true, section: 'main' },
    { key: 'documents', path: '/documents', label: 'Hujjatlar', end: true, section: 'main' },
    { key: 'flights', path: '/flights', label: 'Aviabiletlar', end: true, section: 'main' },
  ]

  const systemItems: SidebarNavDefinition[] = [
    ...(perms.isAdmin
      ? [
          { key: 'users' as const, path: '/users', label: 'Xodimlar & Rollar', end: true, section: 'system' as const },
          { key: 'security' as const, path: '/security', label: 'Xavfsizlik markazi', end: true, section: 'system' as const },
          { key: 'audit_logs' as const, path: '/audit-logs', label: 'Audit jurnali', end: true, section: 'system' as const },
        ]
      : []),
    { key: 'settings', path: '/settings', label: 'Sozlamalar', end: true, section: 'system' },
  ]

  return { mainItems, systemItems }
}

/**
 * Normalizes a pathname by removing trailing slashes (except root '/').
 */
export function normalizeRoutePath(pathname: string): string {
  const trimmed = (pathname || '/').trim()
  if (!trimmed || trimmed === '/') return '/'
  return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed
}

/**
 * Deterministic check matching React Router's NavLink active matching rules.
 */
export function isRoutePathActive(
  currentPathname: string,
  targetPath: string,
  end = true
): boolean {
  const current = normalizeRoutePath(currentPathname)
  const target = normalizeRoutePath(targetPath)
  if (end || target === '/') {
    return current === target
  }
  return current === target || current.startsWith(`${target}/`)
}

/**
 * Resolves metadata (title, route key) for the given pathname.
 */
export function getRouteMetaForPath(pathname: string): CrmRouteMeta {
  const clean = normalizeRoutePath(pathname)
  if (clean.startsWith('/clients/')) {
    return { key: 'client_detail', path: '/clients', title: 'Mijoz profili', matchPrefix: true }
  }
  const exact = CRM_ROUTE_META.find((m) => m.path === clean)
  if (exact) return exact
  const prefix = CRM_ROUTE_META.find((m) => m.matchPrefix && clean.startsWith(`${m.path}/`))
  if (prefix) return prefix
  return CRM_ROUTE_META[0]
}

/**
 * Checks whether a user with given permissions can access a CRM pathname.
 */
export function isRouteAllowedForPermissions(
  pathname: string,
  perms: CrmRoutePermissions
): boolean {
  const clean = normalizeRoutePath(pathname)
  if (clean === '/cashier') return perms.canAccessCashier
  if (clean === '/managers') return perms.canAccessManagers
  if (clean === '/users' || clean === '/security' || clean === '/audit-logs') {
    return perms.isAdmin
  }
  return true
}

/**
 * Validates a saved or redirected return route so auth guards never send users
 * into auth loops, client-portal paths, or unauthorized routes.
 */
export function sanitizeReturnRoute(
  candidate: string | null | undefined,
  perms: CrmRoutePermissions
): string {
  const defaultRoute = perms.isCashier ? '/cashier' : '/'
  if (!candidate || typeof candidate !== 'string') return defaultRoute

  const trimmed = candidate.trim()
  if (!trimmed.startsWith('/')) return defaultRoute

  const [pathOnly] = trimmed.split('?')
  const cleanPath = normalizeRoutePath(pathOnly)

  if (
    cleanPath === '/auth' ||
    cleanPath === '/login' ||
    cleanPath.startsWith('/client')
  ) {
    return defaultRoute
  }

  if (!isRouteAllowedForPermissions(cleanPath, perms)) {
    return defaultRoute
  }

  return trimmed
}
