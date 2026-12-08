import { useState, useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import StorageWarning from './StorageWarning'
import TopPushNotificationBanner from '../notifications/TopNotificationBanner'
import NewEmployeeWelcome from '../notifications/NewEmployeeWelcome'
import { useRealtimeNotifications } from '../../hooks/useRealtimeNotifications'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'
import { useWorkspaceTheme } from '../../hooks/useWorkspaceTheme'
import clsx from 'clsx'

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const { isDark } = useWorkspaceTheme()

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
        isDark
          ? 'theme-superadmin dark bg-[#070B14] text-slate-100 selection:bg-[#635BFF] selection:text-white'
          : 'bg-[#F4F6FC] text-[#151A35] selection:bg-[#635BFF]/15 selection:text-[#151A35]'
      )}
    >
      {/* Mobile overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-[#10152D]/60 z-30 lg:hidden backdrop-blur-[2px]"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Fixed Dark Navy Sidebar */}
      <Sidebar
        open={sidebarOpen}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onToggleCollapse={() => setSidebarOpen((o) => !o)}
      />

      {/* Main workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        <TopPushNotificationBanner />
        <Topbar
          onMenuClick={() => {
            if (window.innerWidth < 1024) setMobileSidebarOpen(true)
            else setSidebarOpen((o) => !o)
          }}
        />
        <StorageWarning />
        <main className="flex-1 overflow-y-auto relative z-10">
          <div className="max-w-[1640px] mx-auto px-4 sm:px-5 lg:px-6 py-5">
            <Outlet />
          </div>
        </main>
        <NewEmployeeWelcome />
      </div>
    </div>
  )
}
