import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { Building2, LayoutDashboard, FileText, CreditCard, FolderOpen, LogOut, User } from 'lucide-react'
import { useClientAuth } from '../../contexts/ClientAuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import clsx from 'clsx'

export default function ClientPortalLayout() {
  const { clientUser, logout } = useClientAuth()
  const { company } = useCompany()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/client/login')
  }

  const navItems = [
    { path: '/client', icon: LayoutDashboard, label: 'Bosh sahifa', end: true },
    { path: '/client/profile', icon: User, label: 'Profil' },
    { path: '/client/payments', icon: CreditCard, label: "To'lovlar" },
    { path: '/client/files', icon: FolderOpen, label: 'Fayllar' },
  ]

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-14">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
                <Building2 size={16} className="text-white" />
              </div>
              <span className="font-black text-neutral-900 text-sm">
                {company.company_name || 'SAK PRIME TRAVEL'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-sm text-neutral-600 hidden sm:block">
                {clientUser?.client_name}
              </span>
              <button
                onClick={handleLogout}
                className="p-2 rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-danger-500 transition-colors"
                title="Chiqish"
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile nav */}
      <nav className="bg-white border-b border-neutral-200 lg:hidden sticky top-14 z-20">
        <div className="flex justify-around">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              className={({ isActive }) =>
                clsx(
                  'flex flex-col items-center py-2 px-3 text-xs font-medium transition-colors',
                  isActive
                    ? 'text-primary-600'
                    : 'text-neutral-500 hover:text-neutral-700'
                )
              }
            >
              <item.icon size={18} />
              <span className="mt-0.5">{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex gap-6">
          {/* Desktop sidebar */}
          <aside className="hidden lg:block w-48 flex-shrink-0">
            <nav className="space-y-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.end}
                  className={({ isActive }) =>
                    clsx(
                      'flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                    )
                  }
                >
                  <item.icon size={16} />
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </aside>

          {/* Main content */}
          <main className="flex-1 min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
