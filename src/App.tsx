import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useEffect, Suspense } from 'react'
import { AuthProvider, useAuth, isSessionExpired } from './contexts/AuthContext'
import { ClientAuthProvider, useClientAuth } from './contexts/ClientAuthContext'
import { SecurityProvider, useSecurity } from './contexts/SecurityContext'
import { CompanyProvider } from './contexts/CompanyContext'
import { I18nProvider } from './i18n'
import Layout from './components/layout/Layout'
import AuthPage from './pages/AuthPage'
import { DevicePendingPage, DeviceBlockedPage } from './pages/security/DeviceStatusPage'
import SystemTimeGuard from './components/system/SystemTimeGuard'
import { WinterSeasonController } from './components/winter/WinterSeasonController'
import { lazyWithRetry, registerRoutePrefetcher } from './lib/lazyWithRetry'
import {
  APP_TITLE_SUFFIX,
  getRouteMetaForPath,
  resolveRoutePermissions,
  sanitizeReturnRoute,
} from './lib/routesConfig'

// Dynamic importers registered for both resilient lazy loading and hover/focus prefetching
const importDashboard = () => import('./pages/Dashboard')
const importClients = () => import('./pages/clients/ClientsPage')
const importClientDetail = () => import('./pages/clients/ClientDetailPage')
const importCashier = () => import('./pages/cashier/CashierPage')
const importArchive = () => import('./pages/archive/ArchivePage')
const importDrive = () => import('./pages/drive/MyDrivePage')
const importDocuments = () => import('./pages/documents/DocumentsPage')
const importFlights = () => import('./pages/flights/FlightsPage')
const importNotifications = () => import('./pages/notifications/NotificationsPage')
const importUsers = () => import('./pages/users/UsersPage')
const importSettings = () => import('./pages/settings/SettingsPage')
const importAuditLogs = () => import('./pages/AuditLogsPage')
const importReports = () => import('./pages/ReportsPage')
const importSecurity = () => import('./pages/security/SecurityDashboard')

registerRoutePrefetcher('/', importDashboard)
registerRoutePrefetcher('/clients', importClients)
registerRoutePrefetcher('/cashier', importCashier)
registerRoutePrefetcher('/payments', importCashier)
registerRoutePrefetcher('/archive', importArchive)
registerRoutePrefetcher('/drive', importDrive)
registerRoutePrefetcher('/documents', importDocuments)
registerRoutePrefetcher('/flights', importFlights)
registerRoutePrefetcher('/notifications', importNotifications)
registerRoutePrefetcher('/managers', importUsers)
registerRoutePrefetcher('/users', importUsers)
registerRoutePrefetcher('/settings', importSettings)
registerRoutePrefetcher('/audit-logs', importAuditLogs)
registerRoutePrefetcher('/reports', importReports)
registerRoutePrefetcher('/security', importSecurity)

// Resilient lazy-loaded main CRM routes (retried on network blip / stale deploy chunk)
const Dashboard = lazyWithRetry(importDashboard, 'dashboard')
const ClientsPage = lazyWithRetry(importClients, 'clients')
const ClientDetailPage = lazyWithRetry(importClientDetail, 'client-detail')
const CashierPage = lazyWithRetry(importCashier, 'cashier')
const ArchivePage = lazyWithRetry(importArchive, 'archive')
const MyDrivePage = lazyWithRetry(importDrive, 'drive')
const DocumentsPage = lazyWithRetry(importDocuments, 'documents')
const FlightsPage = lazyWithRetry(importFlights, 'flights')
const NotificationsPage = lazyWithRetry(importNotifications, 'notifications')
const UsersPage = lazyWithRetry(importUsers, 'users')
const SettingsPage = lazyWithRetry(importSettings, 'settings')
const AuditLogsPage = lazyWithRetry(importAuditLogs, 'audit-logs')
const ReportsPage = lazyWithRetry(importReports, 'reports')
const SecurityDashboard = lazyWithRetry(importSecurity, 'security')

// Lazy-loaded Client Portal routes
const ClientLoginPage = lazyWithRetry(() => import('./pages/client-portal/ClientLoginPage'), 'client-login')
const ClientPortalLayout = lazyWithRetry(() => import('./pages/client-portal/ClientPortalLayout'), 'client-layout')
const ClientDashboard = lazyWithRetry(() => import('./pages/client-portal/ClientDashboard'), 'client-dashboard')
const ClientProfilePage = lazyWithRetry(() => import('./pages/client-portal/ClientProfilePage'), 'client-profile')
const ClientPaymentsPage = lazyWithRetry(() => import('./pages/client-portal/ClientPaymentsPage'), 'client-payments')
const ClientFilesPage = lazyWithRetry(() => import('./pages/client-portal/ClientFilesPage'), 'client-files')

function FullPageSpinner({ label }: { label?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-[#070B14]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 border-4 border-[#635BFF] border-t-transparent rounded-full animate-spin" />
        {label && <p className="text-sm text-neutral-500 dark:text-slate-400">{label}</p>}
      </div>
    </div>
  )
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth()
  const { deviceStatus } = useSecurity()
  const location = useLocation()

  if (loading) return <FullPageSpinner label="Yuklanmoqda..." />
  if (!user || isSessionExpired() || !profile) {
    return <Navigate to="/auth" state={{ from: `${location.pathname}${location.search}` }} replace />
  }
  if (profile.is_active === false || profile.deleted_at || (profile as any).is_deleted) {
    return <Navigate to="/auth" replace />
  }
  if (deviceStatus === 'checking') return <FullPageSpinner label="Qurilma tekshirilmoqda..." />
  if (deviceStatus === 'pending') return <DevicePendingPage />
  if (deviceStatus === 'blocked' || deviceStatus === 'revoked') return <DeviceBlockedPage />

  return <>{children}</>
}

function ClientPortalRoute({ children }: { children: React.ReactNode }) {
  const { clientUser, loading } = useClientAuth()
  if (loading) return <FullPageSpinner />
  if (!clientUser) return <Navigate to="/client/login" replace />
  return <>{children}</>
}

export function AppRoutes() {
  const { user, profile, loading } = useAuth()
  const location = useLocation()

  // Synchronize browser tab title with current active route
  useEffect(() => {
    if (location.pathname === '/auth' || location.pathname === '/login') {
      document.title = `Kirish — ${APP_TITLE_SUFFIX}`
      return
    }
    if (location.pathname.startsWith('/client')) {
      document.title = `Mijoz kabineti — ${APP_TITLE_SUFFIX}`
      return
    }
    const meta = getRouteMetaForPath(location.pathname)
    document.title = `${meta.title} — ${APP_TITLE_SUFFIX}`
  }, [location.pathname])

  // Remember active CRM location across refreshes only during valid session
  useEffect(() => {
    const p = location.pathname
    if (p && p !== '/auth' && p !== '/login' && !p.startsWith('/client') && !isSessionExpired()) {
      try {
        sessionStorage.setItem('crm_last_route', p + location.search)
      } catch {}
    }
  }, [location.pathname, location.search])

  if (loading) {
    return <FullPageSpinner label="Tizim yuklanmoqda..." />
  }

  const isValidUser = Boolean(user && profile && !isSessionExpired())
  const perms = resolveRoutePermissions(profile, user?.email)
  const { isAdmin, isCashier, canAccessCashier, canAccessManagers } = perms

  const redirectStateFrom =
    typeof (location.state as any)?.from === 'string' ? (location.state as any).from : null
  const savedLastRoute = (() => {
    try {
      return sessionStorage.getItem('crm_last_route')
    } catch {
      return null
    }
  })()
  const postLoginTarget = sanitizeReturnRoute(redirectStateFrom || savedLastRoute, perms)

  return (
    <Routes>
      <Route
        path="/auth"
        element={isValidUser ? <Navigate to={postLoginTarget} replace /> : <AuthPage />}
      />
      <Route path="/login" element={<Navigate to="/auth" replace />} />

      {/* Main CRM Layout: Layout itself stays mounted synchronously; lazy pages suspend inside Layout's route-keyed Suspense */}
      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={isCashier ? <Navigate to="/cashier" replace /> : <Dashboard />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="clients/:id" element={<ClientDetailPage />} />
        <Route
          path="cashier"
          element={
            canAccessCashier ? (
              <CashierPage key="cashier" pageTitle="Kassa Terminali" />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="payments"
          element={
            canAccessCashier ? (
              <CashierPage key="payments" pageTitle="To'lovlar" />
            ) : (
              <ReportsPage />
            )
          }
        />
        <Route path="archive" element={<ArchivePage />} />
        <Route path="tasks" element={<Navigate to="/archive" replace />} />
        <Route path="drive" element={<MyDrivePage />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="flights" element={<FlightsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="users"
          element={
            isAdmin ? (
              <UsersPage key="users" pageTitle="Xodimlar & Rollar" />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="managers"
          element={
            canAccessManagers ? (
              <UsersPage key="managers" pageTitle="Menejerlar" />
            ) : (
              <Navigate to="/cashier" replace />
            )
          }
        />
        <Route path="audit-logs" element={isAdmin ? <AuditLogsPage /> : <Navigate to="/" replace />} />
        <Route path="security" element={isAdmin ? <SecurityDashboard /> : <Navigate to="/" replace />} />
      </Route>

      {/* Client Portal */}
      <Route
        path="/client/login"
        element={
          <Suspense fallback={<FullPageSpinner label="Yuklanmoqda..." />}>
            <ClientLoginPage />
          </Suspense>
        }
      />
      <Route
        path="/client"
        element={
          <Suspense fallback={<FullPageSpinner label="Yuklanmoqda..." />}>
            <ClientPortalRoute><ClientPortalLayout /></ClientPortalRoute>
          </Suspense>
        }
      >
        <Route index element={<ClientDashboard />} />
        <Route path="profile" element={<ClientProfilePage />} />
        <Route path="payments" element={<ClientPaymentsPage />} />
        <Route path="files" element={<ClientFilesPage />} />
      </Route>

      <Route path="*" element={<Navigate to={isCashier ? '/cashier' : '/'} replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <CompanyProvider>
          <SecurityProvider>
            <ClientAuthProvider>
              <WinterSeasonController>
                <SystemTimeGuard>
                  <AppRoutes />
                </SystemTimeGuard>
              </WinterSeasonController>
            </ClientAuthProvider>
          </SecurityProvider>
        </CompanyProvider>
      </AuthProvider>
    </I18nProvider>
  )
}
