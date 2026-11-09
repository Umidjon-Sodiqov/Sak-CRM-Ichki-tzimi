import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Users, Archive, FolderOpen, FileText,
  Bell, Settings, UserCog, Shield, X, ChevronLeft,
  Building2, BarChart2, CreditCard, Sparkles, Plane, Crown, ShieldCheck, Zap
} from 'lucide-react'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import { useUnreadCount } from '../../hooks/useNotifications'
import { useClients } from '../../hooks/useClients'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import SmartOptimizerModal from '../modals/SmartOptimizerModal'
import { useSmartOptimizer } from '../../hooks/useSmartOptimizer'
import { useMemo, useState } from 'react'
import { isToday } from 'date-fns'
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
  const { data: allClients = [] } = useClients({ status: 'all' })
  const navigate = useNavigate()
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [smartOptimizerOpen, setSmartOptimizerOpen] = useState(false)
  const { report } = useSmartOptimizer()

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''
  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', allClients)
  }, [userId, profile?.full_name, allClients])

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isAdmin = isSuperAdmin || profile?.role === 'admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isSuperAdmin || isAdmin
  const pendingCount = allClients.filter(
    (c) => (c.status === 'pending' || c.payment_status === 'pending') && (c.created_at ? isToday(new Date(c.created_at)) : false)
  ).length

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
    { key: 'flights', path: '/flights', icon: Plane, label: 'Aviabiletlar' },
  ]

  const adminNavItems = [
    { key: 'users', path: '/users', icon: UserCog, label: 'Xodimlar & Rollar' },
    { key: 'audit_logs', path: '/audit-logs', icon: Shield, label: 'Audit jurnali' },
    { key: 'security', path: '/security', icon: Shield, label: 'Xavfsizlik markazi' },
  ]

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div
        className={clsx(
          'flex items-center gap-3 px-4 py-5 border-b transition-colors',
          isSuperAdmin ? 'border-slate-800/80 bg-slate-950/40' : 'border-neutral-100'
        )}
      >
        <div
          className={clsx(
            'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm transition-all',
            isSuperAdmin
              ? 'bg-gradient-to-tr from-indigo-600 to-blue-600 text-white shadow-indigo-500/25 ring-1 ring-indigo-400/40'
              : 'bg-primary-600 text-white'
          )}
        >
          {isSuperAdmin ? <Crown size={19} className="text-amber-300" /> : <Plane size={20} className="text-white" />}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1
              className={clsx(
                'text-sm font-black truncate tracking-tight',
                isSuperAdmin ? 'text-white' : 'text-neutral-900'
              )}
            >
              {company.company_name || 'SAK PRIME TRAVEL'}
            </h1>
            {isSuperAdmin ? (
              <span className="px-1.5 py-0.5 text-[9px] font-black tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded flex items-center gap-0.5">
                SUPER
              </span>
            ) : (
              <span className="px-1.5 py-0.5 text-[9px] font-bold bg-emerald-100 text-emerald-800 rounded">Online</span>
            )}
          </div>
          <p className={clsx('text-xs truncate', isSuperAdmin ? 'text-slate-400' : 'text-neutral-400')}>
            {profile?.full_name || ''} ({isSuperAdmin ? 'Super Admin' : profile?.role === 'cashier' ? 'Kassir' : profile?.role === 'manager' ? 'Menejer' : profile?.role || 'Foydalanuvchi'})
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
                isSuperAdmin
                  ? isActive
                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-600/30 border-l-2 border-indigo-400'
                    : item.highlight && item.badgeCount && item.badgeCount > 0
                    ? 'bg-amber-950/40 text-amber-300 border border-amber-500/30 hover:bg-amber-900/40'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                  : isActive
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
            {(item as any).badge && unreadCount && unreadCount > 0 ? (
              <span className="ml-auto min-w-[20px] h-5 bg-danger-500 text-white text-xs rounded-full flex items-center justify-center px-1">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : null}
          </NavLink>
        ))}

        {(isSuperAdmin || isAdmin) && (
          <>
            <div className="pt-4 pb-1 px-3">
              <p className={clsx('text-[10px] font-bold uppercase tracking-wider', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                Tizim boshqaruvi
              </p>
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
                      ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-600/30 border-l-2 border-indigo-400'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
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
          className={clsx(
            'w-full text-left p-3 rounded-2xl transition-all shadow-2xs group border',
            isSuperAdmin
              ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 border-emerald-500/30 hover:border-emerald-400 text-slate-100'
              : 'bg-gradient-to-br from-emerald-500/10 via-teal-50 to-emerald-50 border-emerald-200/80 hover:border-emerald-300'
          )}
          title="Mening 40% ulushim: Profil va hisobot"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span
              className={clsx(
                'text-[10px] font-black uppercase tracking-wider flex items-center gap-1',
                isSuperAdmin ? 'text-emerald-400' : 'text-emerald-800'
              )}
            >
              <Sparkles size={12} className="text-emerald-500" />
              <span>Ulushim (40%)</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.2 bg-emerald-600 text-white rounded-md">
              Bugun
            </span>
          </div>
          <p
            className={clsx(
              'text-sm font-black truncate',
              isSuperAdmin ? 'text-emerald-300' : 'text-emerald-900'
            )}
          >
            +{formatUzbekCurrency(myStats.todayCommission)}
          </p>
          <div
            className={clsx(
              'text-[10px] mt-1 flex items-center justify-between font-medium',
              isSuperAdmin ? 'text-slate-400' : 'text-emerald-700/80'
            )}
          >
            <span>Jami jamg'arma:</span>
            <span className={clsx('font-bold', isSuperAdmin ? 'text-slate-200' : 'text-neutral-800')}>
              {formatUzbekCurrency(myStats.totalCommission)}
            </span>
          </div>
        </button>
      </div>

      {/* Settings & Smart Optimizer at bottom */}
      <div
        className={clsx(
          'px-3 py-2.5 border-t space-y-1',
          isSuperAdmin ? 'border-slate-800/80' : 'border-neutral-100'
        )}
      >
        <button
          onClick={() => {
            onCloseMobile()
            setSmartOptimizerOpen(true)
          }}
          className={clsx(
            'w-full sidebar-link flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all',
            isSuperAdmin
              ? 'text-cyan-300 hover:bg-slate-800/70'
              : 'text-emerald-700 hover:bg-emerald-50'
          )}
        >
          <div className="flex items-center gap-2.5">
            <Zap size={16} className="text-amber-400 fill-amber-400 animate-pulse" />
            <span>Aqlli Boshqaruv</span>
          </div>
          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
            {report.score}%
          </span>
        </button>

        <NavLink
          to="/settings"
          onClick={onCloseMobile}
          className={({ isActive }) =>
            clsx(
              'sidebar-link flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-bold transition-all',
              isSuperAdmin
                ? isActive
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                : isActive
                ? 'bg-primary-600 text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
            )
          }
        >
          <Settings size={17} />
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
          'hidden lg:flex flex-col transition-sidebar overflow-hidden flex-shrink-0',
          isSuperAdmin
            ? 'bg-[#080E1C] border-r border-slate-800/80 text-slate-100 shadow-xl'
            : 'bg-white border-r border-neutral-200 text-neutral-900',
          open ? 'w-60' : 'w-0'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile sidebar */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 w-64 flex flex-col lg:hidden transition-transform duration-200',
          isSuperAdmin
            ? 'bg-[#080E1C] border-r border-slate-800 text-slate-100'
            : 'bg-white border-r border-neutral-200 text-neutral-900',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <button
          onClick={onCloseMobile}
          className={clsx(
            'absolute top-4 right-4 p-1 rounded-lg',
            isSuperAdmin ? 'text-slate-400 hover:bg-slate-800' : 'text-neutral-500 hover:bg-neutral-100'
          )}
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

      {/* Smart System Optimizer Modal */}
      <SmartOptimizerModal
        open={smartOptimizerOpen}
        onClose={() => setSmartOptimizerOpen(false)}
      />
    </>
  )
}
