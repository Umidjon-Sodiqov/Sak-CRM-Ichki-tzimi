import { useState, useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import StorageWarning from './StorageWarning'
import TopPushNotificationBanner from '../notifications/TopNotificationBanner'
import NewEmployeeWelcome from '../notifications/NewEmployeeWelcome'
import { useRealtimeNotifications } from '../../hooks/useRealtimeNotifications'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import clsx from 'clsx'

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const { profile, user } = useAuth()

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)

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

  return (
    <div
      className={clsx(
        'flex h-screen overflow-hidden transition-colors duration-200',
        isSuperAdmin
          ? 'theme-superadmin bg-[#070B14] text-slate-100 selection:bg-indigo-500 selection:text-white'
          : 'bg-neutral-50 text-neutral-900'
      )}
    >
      {/* Mobile overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-30 lg:hidden backdrop-blur-xs"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <Sidebar
        open={sidebarOpen}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {isSuperAdmin && (
          <>
            <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(99,102,241,0.12),rgba(0,0,0,0))] z-0" />
            <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_60%_40%_at_100%_0%,rgba(14,165,233,0.06),rgba(0,0,0,0))] z-0" />
          </>
        )}
        <TopPushNotificationBanner />
        <Topbar
          onMenuClick={() => {
            if (window.innerWidth < 1024) setMobileSidebarOpen(true)
            else setSidebarOpen((o) => !o)
          }}
        />
        <StorageWarning />
        <main className="flex-1 overflow-y-auto relative z-10">
          <div className="max-w-[1600px] mx-auto p-6">
            <Outlet />
          </div>
        </main>
        <NewEmployeeWelcome />
      </div>
    </div>
  )
}
