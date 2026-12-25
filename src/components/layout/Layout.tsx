import { useState, useEffect, useCallback, useRef, Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import StorageWarning from './StorageWarning'
import TopPushNotificationBanner from '../notifications/TopNotificationBanner'
import NewEmployeeWelcome from '../notifications/NewEmployeeWelcome'
import RouteErrorBoundary from '../routing/RouteErrorBoundary'
import RouteLoadingFallback from '../routing/RouteLoadingFallback'
import { useWinterSeason } from '../winter/WinterSeasonController'
import { isLoginWinterSeasonActive } from '../../lib/winterSeason'
import SnowfallEffect from '../winter/SnowfallEffect'
import WinterDecorations from '../winter/WinterDecorations'
import { useRealtimeNotifications } from '../../hooks/useRealtimeNotifications'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'
import { useWorkspaceTheme } from '../../hooks/useWorkspaceTheme'
import clsx from 'clsx'

function LayoutShell() {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const { isDark } = useWorkspaceTheme()
  const { isWinterActive: isCrmWinterActive, nowMs } = useWinterSeason()
  const isWinterActive = isCrmWinterActive || isLoginWinterSeasonActive(new Date(nowMs))
  const location = useLocation()
  const mainRef = useRef<HTMLElement | null>(null)

  const isHomeDashboard = location.pathname === '/'
  const showHomeWinterAtmosphere = isWinterActive && isHomeDashboard

  // Real-time notification and data sync hooks
  useRealtimeNotifications()
  useRealtimeSync()

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) setSidebarOpen(false)
      else setSidebarOpen(true)
    }
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Reset scroll offset and close mobile drawer on every route change
  useEffect(() => {
    setMobileSidebarOpen(false)
    if (mainRef.current) {
      mainRef.current.scrollTop = 0
    }
  }, [location.pathname])

  const handleCloseMobile = useCallback(() => {
    setMobileSidebarOpen(false)
  }, [])

  const handleToggleCollapse = useCallback(() => {
    setSidebarOpen((o) => !o)
  }, [])

  const handleMenuClick = useCallback(() => {
    if (window.innerWidth < 1024) setMobileSidebarOpen(true)
    else setSidebarOpen((o) => !o)
  }, [])

  return (
    <div
      className={clsx(
        'relative flex h-screen overflow-hidden transition-colors duration-200',
        isDark
          ? 'theme-superadmin dark bg-[#070B14] text-slate-100 selection:bg-[#635BFF] selection:text-white'
          : showHomeWinterAtmosphere
          ? 'bg-gradient-to-br from-[#E9F1FD] via-[#EEF4FD] to-[#DEEBF9] text-[#151A35] selection:bg-[#635BFF]/15 selection:text-[#151A35]'
          : 'bg-[#F4F6FC] text-[#151A35] selection:bg-[#635BFF]/15 selection:text-[#151A35]'
      )}
    >
      {/* Subtle winter night atmospheric background layer in dark mode */}
      {isWinterActive && isDark && (
        <img
          src="/assets/winter/backgrounds/winter-night.webp"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover opacity-55 z-0"
        />
      )}

      {/* Global continuous 3-layer viewport snowfall across ALL CRM routes during active winter season (single canvas loop, zero click blocking) */}
      {isWinterActive && <SnowfallEffect enabled={true} isDark={isDark} zIndexClass="z-[28]" />}

      {/* Mobile overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-[#10152D]/60 z-30 lg:hidden backdrop-blur-[2px]"
          onClick={handleCloseMobile}
        />
      )}

      {/* Fixed Dark Navy Sidebar */}
      <Sidebar
        open={sidebarOpen}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={handleCloseMobile}
        onToggleCollapse={handleToggleCollapse}
      />

      {/* Main workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {/* Page-wide Home Dashboard transparent raster winter decorations (snowman, snowy pine branches, snowy bottom foreground) */}
        {showHomeWinterAtmosphere && <WinterDecorations isDark={isDark} />}

        <TopPushNotificationBanner />
        <Topbar onMenuClick={handleMenuClick} />
        <StorageWarning />
        <main
          ref={mainRef}
          data-active-route={location.pathname}
          className="flex-1 overflow-y-auto relative z-10"
        >
          <div className="max-w-[1640px] mx-auto px-4 sm:px-5 lg:px-6 py-4 sm:py-5">
            {/* Keying RouteErrorBoundary & Suspense by location.pathname guarantees React 18
                immediately commits Sidebar active state and unmounts the previous page during
                React Router v7 startTransition navigations instead of leaving stale page content. */}
            <RouteErrorBoundary key={`err-${location.pathname}`} pathname={location.pathname}>
              <Suspense key={`suspense-${location.pathname}`} fallback={<RouteLoadingFallback />}>
                <Outlet />
              </Suspense>
            </RouteErrorBoundary>
          </div>
        </main>
        <NewEmployeeWelcome />
      </div>
    </div>
  )
}

export default function Layout() {
  return <LayoutShell />
}

