import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  createMemoryRouter,
  MemoryRouter,
  NavLink,
  Navigate,
  Outlet,
  redirect,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  getRouteMetaForPath,
  getVisibleSidebarItems,
  isRouteAllowedForPermissions,
  isRoutePathActive,
  resolveRoutePermissions,
  sanitizeReturnRoute,
  type CrmRoutePermissions,
} from './routesConfig'
import { isChunkLoadError, lazyWithRetry, prefetchRoute, registerRoutePrefetcher } from './lazyWithRetry'
import { RouteErrorBoundary } from '../components/routing/RouteErrorBoundary'
import type { Profile } from '../types'

const SUPER_ADMIN_PROFILE: Profile = {
  id: 'sa-1',
  full_name: 'Super Admin',
  role: 'super_admin',
  email: 'umidjonsodiqov550@gmail.com',
  phone: '+998900000000',
  avatar_url: null,
  is_active: true,
  language: 'uz',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
}

const MANAGER_PROFILE: Profile = {
  ...SUPER_ADMIN_PROFILE,
  id: 'mgr-1',
  full_name: 'Rayxona',
  role: 'manager',
  email: 'rayxona@crm.uz',
}

const CASHIER_PROFILE: Profile = {
  ...SUPER_ADMIN_PROFILE,
  id: 'cashier-1',
  full_name: 'Kassir',
  role: 'cashier',
  email: 'kassa@crm.uz',
}

/**
 * Lightweight test shell mirroring Layout + Sidebar NavLink + route-keyed Outlet
 * to verify exact React Router v7 rendering & active link synchronization across all CRM routes.
 */
function TestCrmShell({ perms }: { perms: CrmRoutePermissions }) {
  const { mainItems, systemItems } = getVisibleSidebarItems(perms)
  const location = useLocation()
  const allItems = [...mainItems, ...systemItems]

  return (
    <div data-current-path={location.pathname}>
      <nav aria-label="Sidebar">
        {allItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            data-nav-key={item.key}
            className={({ isActive }) => (isActive ? 'nav-active' : 'nav-idle')}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <main>
        <RouteErrorBoundary key={location.pathname} pathname={location.pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </main>
    </div>
  )
}

function renderCrmRouteAt(pathname: string, perms: CrmRoutePermissions, isAuthenticated = true) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[pathname]}>
      <Routes>
        <Route path="/auth" element={<section data-page="auth">Auth Page</section>} />
        <Route
          path="/"
          element={
            isAuthenticated ? (
              <TestCrmShell perms={perms} />
            ) : (
              <Navigate to="/auth" state={{ from: pathname }} replace />
            )
          }
        >
          <Route
            index
            element={
              perms.isCashier ? (
                <Navigate to="/cashier" replace />
              ) : (
                <section data-page="dashboard">Bosh sahifa</section>
              )
            }
          />
          <Route
            path="cashier"
            element={
              perms.canAccessCashier ? (
                <section data-page="cashier">Kassa Terminali</section>
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route path="clients" element={<section data-page="clients">Mijozlar & Arizalar</section>} />
          <Route path="clients/:id" element={<section data-page="client_detail">Mijoz profili</section>} />
          <Route
            path="managers"
            element={
              perms.canAccessManagers ? (
                <section data-page="managers">Menejerlar</section>
              ) : (
                <Navigate to="/cashier" replace />
              )
            }
          />
          <Route path="archive" element={<section data-page="archive">Arxiv</section>} />
          <Route path="reports" element={<section data-page="reports">Hisobotlar</section>} />
          <Route
            path="payments"
            element={
              perms.canAccessCashier ? (
                <section data-page="payments">To&apos;lovlar</section>
              ) : (
                <section data-page="reports">Hisobotlar</section>
              )
            }
          />
          <Route path="documents" element={<section data-page="documents">Hujjatlar</section>} />
          <Route path="flights" element={<section data-page="flights">Aviabiletlar</section>} />
          <Route
            path="users"
            element={
              perms.isAdmin ? (
                <section data-page="users">Xodimlar & Rollar</section>
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="security"
            element={
              perms.isAdmin ? (
                <section data-page="security">Xavfsizlik markazi</section>
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="audit-logs"
            element={
              perms.isAdmin ? (
                <section data-page="audit_logs">Audit jurnali</section>
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route path="settings" element={<section data-page="settings">Sozlamalar</section>} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

function getActiveNavKeysFromHtml(html: string): string[] {
  const matches = [...html.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)]
  return matches
    .map((m) => {
      const keyMatch = m[0].match(/data-nav-key="([^"]+)"/)
      return keyMatch ? keyMatch[1] : ''
    })
    .filter(Boolean)
}

describe('CRM Routing, Sidebar Synchronization & Navigation Regression Suite', () => {
  const superAdminPerms = resolveRoutePermissions(SUPER_ADMIN_PROFILE, SUPER_ADMIN_PROFILE.email)
  const managerPerms = resolveRoutePermissions(MANAGER_PROFILE, MANAGER_PROFILE.email)
  const cashierPerms = resolveRoutePermissions(CASHIER_PROFILE, CASHIER_PROFILE.email)

  it('navigates cleanly from Cashier (/cashier) to Managers (/managers) and back with synchronized sidebar and rendered content', async () => {
    const router = createMemoryRouter(
      [
        { path: '/', element: null },
        { path: '/cashier', element: null },
        { path: '/managers', element: null },
      ],
      { initialEntries: ['/cashier'] }
    )

    // 1. Start on /cashier
    expect(router.state.location.pathname).toBe('/cashier')
    const cashierHtml = renderCrmRouteAt(router.state.location.pathname, superAdminPerms)
    expect(cashierHtml).toContain('data-page="cashier"')
    expect(cashierHtml).not.toContain('data-page="managers"')
    expect(getActiveNavKeysFromHtml(cashierHtml)).toEqual(['cashier'])

    // 2. Navigate to /managers
    await router.navigate('/managers')
    expect(router.state.location.pathname).toBe('/managers')
    const managersHtml = renderCrmRouteAt(router.state.location.pathname, superAdminPerms)
    expect(managersHtml).toContain('data-page="managers"')
    expect(managersHtml).not.toContain('data-page="cashier"')
    expect(getActiveNavKeysFromHtml(managersHtml)).toEqual(['managers'])

    // 3. Navigate back to /cashier
    await router.navigate('/cashier')
    expect(router.state.location.pathname).toBe('/cashier')
    const backToCashierHtml = renderCrmRouteAt(router.state.location.pathname, superAdminPerms)
    expect(backToCashierHtml).toContain('data-page="cashier"')
    expect(backToCashierHtml).not.toContain('data-page="managers"')
    expect(getActiveNavKeysFromHtml(backToCashierHtml)).toEqual(['cashier'])
  })

  it('supports Browser Back and Forward history transitions accurately across Cashier, Managers, and Clients', async () => {
    const router = createMemoryRouter(
      [
        { path: '/', element: null },
        { path: '/cashier', element: null },
        { path: '/managers', element: null },
        { path: '/clients', element: null },
      ],
      { initialEntries: ['/cashier'] }
    )

    await router.navigate('/managers')
    await router.navigate('/clients')
    expect(router.state.location.pathname).toBe('/clients')

    // Browser Back -> /managers
    await router.navigate(-1)
    expect(router.state.location.pathname).toBe('/managers')
    const backHtml = renderCrmRouteAt(router.state.location.pathname, superAdminPerms)
    expect(backHtml).toContain('data-page="managers"')
    expect(getActiveNavKeysFromHtml(backHtml)).toEqual(['managers'])

    // Browser Back -> /cashier
    await router.navigate(-1)
    expect(router.state.location.pathname).toBe('/cashier')
    const back2Html = renderCrmRouteAt(router.state.location.pathname, superAdminPerms)
    expect(back2Html).toContain('data-page="cashier"')
    expect(getActiveNavKeysFromHtml(back2Html)).toEqual(['cashier'])

    // Browser Forward -> /managers
    await router.navigate(1)
    expect(router.state.location.pathname).toBe('/managers')
    const forwardHtml = renderCrmRouteAt(router.state.location.pathname, superAdminPerms)
    expect(forwardHtml).toContain('data-page="managers"')
    expect(getActiveNavKeysFromHtml(forwardHtml)).toEqual(['managers'])
  })

  it('renders the exact page, page title, and single active sidebar item for all 13 CRM sections + nested client detail', () => {
    const sections: Array<{
      path: string
      expectedPage: string
      expectedNavKey: string
      expectedTitle: string
    }> = [
      { path: '/', expectedPage: 'dashboard', expectedNavKey: 'dashboard', expectedTitle: 'Bosh sahifa' },
      { path: '/cashier', expectedPage: 'cashier', expectedNavKey: 'cashier', expectedTitle: 'Kassa Terminali' },
      { path: '/clients', expectedPage: 'clients', expectedNavKey: 'clients', expectedTitle: 'Mijozlar & Arizalar' },
      { path: '/clients/client-99', expectedPage: 'client_detail', expectedNavKey: 'clients', expectedTitle: 'Mijoz profili' },
      { path: '/managers', expectedPage: 'managers', expectedNavKey: 'managers', expectedTitle: 'Menejerlar' },
      { path: '/archive', expectedPage: 'archive', expectedNavKey: 'archive', expectedTitle: 'Arxiv' },
      { path: '/reports', expectedPage: 'reports', expectedNavKey: 'reports', expectedTitle: 'Hisobotlar' },
      { path: '/payments', expectedPage: 'payments', expectedNavKey: 'payments', expectedTitle: "To'lovlar" },
      { path: '/documents', expectedPage: 'documents', expectedNavKey: 'documents', expectedTitle: 'Hujjatlar' },
      { path: '/flights', expectedPage: 'flights', expectedNavKey: 'flights', expectedTitle: 'Aviabiletlar' },
      { path: '/users', expectedPage: 'users', expectedNavKey: 'users', expectedTitle: 'Xodimlar & Rollar' },
      { path: '/security', expectedPage: 'security', expectedNavKey: 'security', expectedTitle: 'Xavfsizlik markazi' },
      { path: '/audit-logs', expectedPage: 'audit_logs', expectedNavKey: 'audit_logs', expectedTitle: 'Audit jurnali' },
      { path: '/settings', expectedPage: 'settings', expectedNavKey: 'settings', expectedTitle: 'Sozlamalar' },
    ]

    for (const s of sections) {
      const html = renderCrmRouteAt(s.path, superAdminPerms)
      expect(html).toContain(`data-page="${s.expectedPage}"`)
      expect(getActiveNavKeysFromHtml(html)).toEqual([s.expectedNavKey])
      expect(getRouteMetaForPath(s.path).title).toBe(s.expectedTitle)
    }
  })

  it('preserves direct loading and refresh on /#/managers (including query params) and enforces auth/role guards', async () => {
    // Direct load of /managers for authenticated Super Admin & Manager
    const directSaHtml = renderCrmRouteAt('/managers', superAdminPerms, true)
    expect(directSaHtml).toContain('data-page="managers"')
    expect(getActiveNavKeysFromHtml(directSaHtml)).toEqual(['managers'])

    const directMgrHtml = renderCrmRouteAt('/managers', managerPerms, true)
    expect(directMgrHtml).toContain('data-page="managers"')
    expect(getActiveNavKeysFromHtml(directMgrHtml)).toEqual(['managers'])

    // Saved route preservation on refresh / post-login redirect
    expect(sanitizeReturnRoute('/managers?manager=prof_rayxona', superAdminPerms)).toBe(
      '/managers?manager=prof_rayxona'
    )
    expect(sanitizeReturnRoute('/auth', superAdminPerms)).toBe('/')
    expect(sanitizeReturnRoute('/client/payments', superAdminPerms)).toBe('/')
    // Unauthorized saved route falls back cleanly to role default
    expect(sanitizeReturnRoute('/security', managerPerms)).toBe('/')
    expect(sanitizeReturnRoute('/managers', cashierPerms)).toBe('/cashier')

    // Role permission checks
    expect(isRouteAllowedForPermissions('/managers', superAdminPerms)).toBe(true)
    expect(isRouteAllowedForPermissions('/managers', managerPerms)).toBe(true)
    expect(isRouteAllowedForPermissions('/managers', cashierPerms)).toBe(false)
    expect(isRouteAllowedForPermissions('/cashier', managerPerms)).toBe(false)
    expect(isRouteAllowedForPermissions('/users', managerPerms)).toBe(false)
    expect(isRouteAllowedForPermissions('/security', managerPerms)).toBe(false)
    expect(isRouteAllowedForPermissions('/audit-logs', managerPerms)).toBe(false)

    // Unauthenticated direct access to /managers never renders managers and redirects to /auth
    const unauthDirectRender = renderCrmRouteAt('/managers', superAdminPerms, false)
    expect(unauthDirectRender).not.toContain('data-page="managers"')

    const unauthRouter = createMemoryRouter(
      [
        { path: '/', element: null },
        { path: '/auth', element: null },
        {
          path: '/managers',
          loader: () => redirect('/auth'),
          element: null,
        },
      ],
      { initialEntries: ['/'] }
    )
    await unauthRouter.navigate('/managers')
    expect(unauthRouter.state.location.pathname).toBe('/auth')
    const unauthResolvedHtml = renderCrmRouteAt(unauthRouter.state.location.pathname, superAdminPerms, false)
    expect(unauthResolvedHtml).toContain('data-page="auth"')

    // Cashier accessing /managers never renders managers and redirects cleanly to /cashier
    const cashierDirectRender = renderCrmRouteAt('/managers', cashierPerms, true)
    expect(cashierDirectRender).not.toContain('data-page="managers"')

    const cashierRouter = createMemoryRouter(
      [
        { path: '/', element: null },
        { path: '/cashier', element: null },
        {
          path: '/managers',
          loader: () => (!isRouteAllowedForPermissions('/managers', cashierPerms) ? redirect('/cashier') : null),
          element: null,
        },
      ],
      { initialEntries: ['/'] }
    )
    await cashierRouter.navigate('/managers')
    expect(cashierRouter.state.location.pathname).toBe('/cashier')
    const cashierResolvedHtml = renderCrmRouteAt(cashierRouter.state.location.pathname, cashierPerms, true)
    expect(cashierResolvedHtml).toContain('data-page="cashier"')
    expect(getActiveNavKeysFromHtml(cashierResolvedHtml)).toEqual(['cashier'])

    // Active matching helper matches nested clients routes without falsely matching siblings
    expect(isRoutePathActive('/clients/abc-123', '/clients', false)).toBe(true)
    expect(isRoutePathActive('/managers', '/cashier', true)).toBe(false)
    expect(isRoutePathActive('/managers', '/', true)).toBe(false)
  })

  it('recovers from transient lazy chunk failures, detects chunk errors, prefetches idempotently, and isolates page crashes in RouteErrorBoundary', async () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/UsersPage.js'))).toBe(true)
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Random validation error'))).toBe(false)

    // Prefetcher runs idempotently once per path
    const loader = vi.fn().mockResolvedValue({ default: () => null })
    registerRoutePrefetcher('/test-prefetch-route', loader)
    prefetchRoute('/test-prefetch-route')
    prefetchRoute('/test-prefetch-route')
    expect(loader).toHaveBeenCalledTimes(1)

    // lazyWithRetry succeeds after a single transient network failure
    let attempts = 0
    const flakyImporter = vi.fn(async () => {
      attempts += 1
      if (attempts === 1) throw new Error('Network glitch')
      return { default: () => React.createElement('div', null, 'Recovered') }
    })
    const LazyComp = lazyWithRetry(flakyImporter, 'test-flaky')
    const result = await (LazyComp as any)._payload._result()
    expect(flakyImporter).toHaveBeenCalledTimes(2)
    expect(result.default).toBeTypeOf('function')

    // RouteErrorBoundary derives error state cleanly and renders accessible fallback alert
    const derived = RouteErrorBoundary.getDerivedStateFromError(
      new Error('Failed to fetch dynamically imported module: /assets/UsersPage.js')
    )
    expect(derived.hasError).toBe(true)

    const boundary = new RouteErrorBoundary({ children: null, pathname: '/managers' })
    boundary.state = derived
    const fallbackHtml = renderToStaticMarkup(boundary.render() as React.ReactElement)
    expect(fallbackHtml).toContain('data-testid="route-error-fallback"')
    expect(fallbackHtml).toContain('Sahifa moduli yuklanmadi')
    expect(fallbackHtml).toContain('Qayta urinish')
  })
})
