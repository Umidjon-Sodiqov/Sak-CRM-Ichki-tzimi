import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Users, Archive, FolderOpen, FileText,
  Bell, Settings, UserCog, Shield, X, ChevronLeft,
  Building2, BarChart2, CreditCard, Sparkles, Plane
} from 'lucide-react'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import { useUnreadCount } from '../../hooks/useNotifications'
import { useClients } from '../../hooks/useClients'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import { useMemo, useState } from 'react'
import clsx from 'clsx'

interface SidebarProps {
  open: boolean
  mobileOpen: boolean
  onCloseMobile: () => void
}

export default function Sidebar({ open, mobileOpen, onCloseMobile }: SidebarProps) {
  const { t } = useI18n()
  const { profile, user } = useAuth()
  const { company } = useCompany()
  const { data: unreadCount } = useUnreadCount()
  const { data: clients } = useClients({ status: 'pending' })
  const { data: allClients = [] } = useClients({ status: 'all' })
  const navigate = useNavigate()
  const [profileModalOpen, setProfileModalOpen] = useState(false)

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''
  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', allClients)
  }, [userId, profile?.full_name, allClients])

  const isSuperAdmin = profile?.role === 'super_admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isSuperAdmin
  const pendingCount = (clients || []).filter(c => c.status === 'pending' || c.payment_status === 'pending').length

  const navItems = [
    { key: 'dashboard', path: '/', icon: LayoutDashboard, end: true, label: 'Dashboard' },
    ...(canAccessCashier ? [
      { key: 'cashier', path: '/cashier', icon: CreditCard, label: 'Kassa Terminali', badgeCount: pendingCount, highlight: true }
    ] : []),
    { key: 'clients', path: '/clients', icon: Users, label: 'Mijozlar & Arizalar' },
    { key: 'archive', path: '/archive', icon: Archive, label: 'Arxiv' },
    { key: 'reports', path: '/reports', icon: BarChart2, label: 'Hisobotlar' },
    { key: 'my_drive', path: '/drive', icon: FolderOpen, label: 'Fayllar' },
    { key: 'documents', path: '/documents', icon: FileText, label: 'Hujjatlar' },
    { key: 'notifications', path: '/notifications', icon: Bell, label: 'Bildirishnomalar', badge: true },
  ]

  const adminNavItems = [
    { key: 'users', path: '/users', icon: UserCog, label: 'Xodimlar & Rollar' },
    { key: 'audit_logs', path: '/audit-logs', icon: Shield, label: 'Audit jurnali' },
    { key: 'security', path: '/security', icon: Shield, label: 'Xavfsizlik markazi' },
  ]

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-neutral-100">
        <div className="w-9 h-9 bg-primary-600 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm">
          <Plane size={20} className="text-white" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="text-sm font-black text-neutral-900 truncate tracking-tight">
              {company.company_name || 'SAK PRIME TRAVEL'}
            </h1>
            <span className="px-1.5 py-0.5 text-[9px] font-bold bg-emerald-100 text-emerald-800 rounded">Online</span>
          </div>
          <p className="text-xs text-neutral-400 truncate">
            {profile?.full_name || ''} ({profile?.role === 'cashier' ? 'Kassir' : profile?.role === 'manager' ? 'Menejer' : profile?.role || 'Foydalanuvchi'})
          </p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              clsx(
                'sidebar-link flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all',
                isActive
                  ? 'bg-primary-600 text-white shadow-sm'
                  : item.highlight && item.badgeCount && item.badgeCount > 0
                  ? 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
              )
            }
          >
            <item.icon size={18} className="flex-shrink-0" />
            <span className="flex-1 truncate">{item.label}</span>
            {item.badgeCount && item.badgeCount > 0 ? (
              <span className="ml-auto min-w-[20px] h-5 bg-amber-500 text-white text-[11px] font-black rounded-full flex items-center justify-center px-1.5 animate-pulse">
                {item.badgeCount}
              </span>
            ) : null}
            {item.badge && unreadCount && unreadCount > 0 ? (
              <span className="ml-auto min-w-[20px] h-5 bg-danger-500 text-white text-xs rounded-full flex items-center justify-center px-1">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : null}
          </NavLink>
        ))}

        {isSuperAdmin && (
          <>
            <div className="pt-4 pb-1">
              <p className="px-3 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Super Admin</p>
            </div>
            {adminNavItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  clsx(
                    'sidebar-link flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all',
                    isActive
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                  )
                }
              >
                <item.icon size={18} className="flex-shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
              </NavLink>
            ))}
          </>
        )}
      </nav>

      {/* Manager 40% Commission Widget */}
      <div className="px-3 pt-2">
        <button
          onClick={() => {
            onCloseMobile()
            setProfileModalOpen(true)
          }}
          className="w-full text-left p-3 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-teal-50 to-emerald-50 border border-emerald-200/80 hover:border-emerald-300 transition-all shadow-2xs group"
          title="Mening 40% ulushim: Profil va hisobot"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1">
              <Sparkles size={12} className="text-emerald-600" />
              <span>Ulushim (40%)</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.2 bg-emerald-600 text-white rounded-md">
              Bugun
            </span>
          </div>
          <p className="text-sm font-black text-emerald-900 truncate">
            +{formatUzbekCurrency(myStats.todayCommission)}
          </p>
          <div className="text-[10px] text-emerald-700/80 mt-1 flex items-center justify-between font-medium">
            <span>Jami jamg'arma:</span>
            <span className="font-bold text-neutral-800">{formatUzbekCurrency(myStats.totalCommission)}</span>
          </div>
        </button>
      </div>

      {/* Settings at bottom */}
      <div className="px-3 py-3 border-t border-neutral-100">
        <NavLink
          to="/settings"
          onClick={onCloseMobile}
          className={({ isActive }) =>
            clsx(
              'sidebar-link flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all',
              isActive
                ? 'bg-primary-600 text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
            )
          }
        >
          <Settings size={18} />
          <span>{t('settings')}</span>
        </NavLink>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={clsx(
          'hidden lg:flex flex-col bg-white border-r border-neutral-200 transition-sidebar overflow-hidden flex-shrink-0',
          open ? 'w-60' : 'w-0'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile sidebar */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-neutral-200 flex flex-col lg:hidden transition-transform duration-200',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <button
          onClick={onCloseMobile}
          className="absolute top-4 right-4 p-1 rounded-lg text-neutral-500 hover:bg-neutral-100"
        >
          <X size={18} />
        </button>
        {sidebarContent}
      </aside>

      {/* Manager Profile & 40% Commissions Modal */}
      <ManagerProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        targetProfileId={userId}
      />
    </>
  )
}
