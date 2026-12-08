import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useEffect, lazy, Suspense } from 'react'
import { AuthProvider, useAuth, isSessionExpired } from './contexts/AuthContext'
import { isSuperAdminUser } from './lib/authAccessControl'
import { ClientAuthProvider, useClientAuth } from './contexts/ClientAuthContext'
import { SecurityProvider, useSecurity } from './contexts/SecurityContext'
import { CompanyProvider } from './contexts/CompanyContext'
import { I18nProvider } from './i18n'
import Layout from './components/layout/Layout'
import AuthPage from './pages/AuthPage'
import { DevicePendingPage, DeviceBlockedPage } from './pages/security/DeviceStatusPage'

// Lazy-loaded main CRM routes for faster initial bundle load
const Dashboard = lazy(() => import('./pages/Dashboard'))
const ClientsPage = lazy(() => import('./pages/clients/ClientsPage'))
const ClientDetailPage = lazy(() => import('./pages/clients/ClientDetailPage'))
const CashierPage = lazy(() => import('./pages/cashier/CashierPage'))
const ArchivePage = lazy(() => import('./pages/archive/ArchivePage'))
const MyDrivePage = lazy(() => import('./pages/drive/MyDrivePage'))
const DocumentsPage = lazy(() => import('./pages/documents/DocumentsPage'))
const FlightsPage = lazy(() => import('./pages/flights/FlightsPage'))
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'))
const UsersPage = lazy(() => import('./pages/users/UsersPage'))
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage'))
const AuditLogsPage = lazy(() => import('./pages/AuditLogsPage'))
const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const SecurityDashboard = lazy(() => import('./pages/security/SecurityDashboard'))

// Lazy-loaded Client Portal routes
const ClientLoginPage = lazy(() => import('./pages/client-portal/ClientLoginPage'))
const ClientPortalLayout = lazy(() => import('./pages/client-portal/ClientPortalLayout'))
const ClientDashboard = lazy(() => import('./pages/client-portal/ClientDashboard'))
const ClientProfilePage = lazy(() => import('./pages/client-portal/ClientProfilePage'))
const ClientPaymentsPage = lazy(() => import('./pages/client-portal/ClientPaymentsPage'))
const ClientFilesPage = lazy(() => import('./pages/client-portal/ClientFilesPage'))

function FullPageSpinner({ label }: { label?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
        {label && <p className="text-sm text-neutral-500">{label}</p>}
      </div>
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth()
  const { deviceStatus } = useSecurity()

  if (loading) return <FullPageSpinner label="Yuklanmoqda..." />
  if (!user || isSessionExpired()) return <Navigate to="/auth" replace />
  if (!profile) return <Navigate to="/auth" replace />
  if (profile && (profile.is_active === false || profile.deleted_at || (profile as any).is_deleted)) {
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

function AppRoutes() {
  const { user, profile, loading } = useAuth()
  const location = useLocation()

  // Remember active location across refreshes only during valid session
  useEffect(() => {
    if (location.pathname && location.pathname !== '/auth' && !isSessionExpired()) {
      sessionStorage.setItem('crm_last_route', location.pathname + location.search)
    }
  }, [location.pathname, location.search])

  if (loading) {
    return <FullPageSpinner label="Tizim yuklanmoqda..." />
  }

  const isValidUser = user && profile && !isSessionExpired()
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isAdmin = isSuperAdmin || profile?.role === 'admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isSuperAdmin || isAdmin

  return (
    <Suspense fallback={<FullPageSpinner label="Sahifa yuklanmoqda..." />}>
      <Routes>
        <Route
          path="/auth"
          element={
            isValidUser ? (
              <Navigate to={sessionStorage.getItem('crm_last_route') || (isCashier ? "/cashier" : "/")} replace />
            ) : (
              <AuthPage />
            )
          }
        />
        <Route path="/login" element={<Navigate to="/auth" replace />} />

        <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route index element={isCashier ? <Navigate to="/cashier" replace /> : <Dashboard />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="clients/:id" element={<ClientDetailPage />} />
          <Route path="cashier" element={canAccessCashier ? <CashierPage /> : <Navigate to="/" replace />} />
          <Route path="payments" element={canAccessCashier ? <CashierPage /> : <ReportsPage />} />
          <Route path="archive" element={<ArchivePage />} />
          <Route path="tasks" element={<Navigate to="/archive" replace />} />
          <Route path="drive" element={<MyDrivePage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="flights" element={<FlightsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="users" element={isAdmin ? <UsersPage /> : <Navigate to="/" replace />} />
          <Route path="managers" element={!isCashier ? <UsersPage /> : <Navigate to="/cashier" replace />} />
          <Route path="audit-logs" element={isAdmin ? <AuditLogsPage /> : <Navigate to="/" replace />} />
          <Route path="security" element={isAdmin ? <SecurityDashboard /> : <Navigate to="/" replace />} />
        </Route>

        {/* Client Portal */}
        <Route path="/client/login" element={<ClientLoginPage />} />
        <Route path="/client" element={<ClientPortalRoute><ClientPortalLayout /></ClientPortalRoute>}>
          <Route index element={<ClientDashboard />} />
          <Route path="profile" element={<ClientProfilePage />} />
          <Route path="payments" element={<ClientPaymentsPage />} />
          <Route path="files" element={<ClientFilesPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <CompanyProvider>
          <SecurityProvider>
            <ClientAuthProvider>
              <AppRoutes />
            </ClientAuthProvider>
          </SecurityProvider>
        </CompanyProvider>
      </AuthProvider>
    </I18nProvider>
  )
}
