import React, { useMemo, useState, useCallback } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Home, Users, Archive, FileText, Settings, UserCog,
  ShieldCheck, ScrollText, X, ChevronLeft, ChevronRight, BarChart2,
  CreditCard, Plane, Wallet, Briefcase, LogOut, Crown, ChevronDown, Send
} from 'lucide-react'
import { useI18n } from '../../i18n'
import { useAuth } from '../../contexts/AuthContext'
import { useCompany } from '../../contexts/CompanyContext'
import { useClients } from '../../hooks/useClients'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import {
  getVisibleSidebarItems,
  resolveRoutePermissions,
  type CrmRouteKey,
} from '../../lib/routesConfig'
import { prefetchRoute } from '../../lib/lazyWithRetry'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import { isSafeToday } from '../../lib/dateUtils'
import { useWinterSeason } from '../winter/WinterSeasonController'
import clsx from 'clsx'

interface SidebarProps {
  open: boolean
  mobileOpen: boolean
  onCloseMobile: () => void
  onToggleCollapse?: () => void
}

const ROUTE_ICONS: Record<CrmRouteKey, React.ElementType> = {
  dashboard: Home,
  cashier: CreditCard,
  clients: Users,
  client_detail: Users,
  managers: Briefcase,
  archive: Archive,
  reports: BarChart2,
  payments: Wallet,
  documents: FileText,
  flights: Plane,
  drive: FileText,
  notifications: FileText,
  users: UserCog,
  security: ShieldCheck,
  audit_logs: ScrollText,
  settings: Settings,
}

const Sidebar = React.memo(function Sidebar({
  open,
  mobileOpen,
  onCloseMobile,
  onToggleCollapse,
}: SidebarProps) {
  const { t } = useI18n()
  const { profile, user, signOut } = useAuth()
  const { company } = useCompany()
  const { data: allClients = [] } = useClients({ status: 'all' })
  const navigate = useNavigate()
  const location = useLocation()
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const { isWinterActive } = useWinterSeason()

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''
  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', allClients)
  }, [userId, profile?.full_name, allClients])

  const perms = useMemo(
    () => resolveRoutePermissions(profile, user?.email),
    [profile, user?.email]
  )
  const { isSuperAdmin } = perms

  const pendingCount = useMemo(
    () =>
      allClients.filter(
        (c) =>
          (c.status === 'pending' || c.payment_status === 'pending') &&
          isSafeToday(c.created_at)
      ).length,
    [allClients]
  )

  const { mainItems, systemItems } = useMemo(() => getVisibleSidebarItems(perms), [perms])

  const navItems = useMemo(
    () =>
      mainItems.map((item) => ({
        ...item,
        icon: ROUTE_ICONS[item.key] || Home,
        badgeCount: item.key === 'cashier' ? pendingCount : undefined,
      })),
    [mainItems, pendingCount]
  )

  const systemNavItems = useMemo(
    () =>
      systemItems.map((item) => ({
        ...item,
        icon: ROUTE_ICONS[item.key] || Settings,
        label: item.key === 'settings' ? t('settings') || item.label : item.label,
      })),
    [systemItems, t]
  )

  const handleNavClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
      onCloseMobile()
      // Avoid redundant history entries on rapid double-clicks of the already active route
      if (location.pathname === targetPath && !location.search) {
        e.preventDefault()
      }
    },
    [location.pathname, location.search, onCloseMobile]
  )

  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : profile?.role === 'admin'
    ? 'Admin'
    : profile?.role === 'cashier'
    ? 'Kassir'
    : profile?.role === 'manager'
    ? 'Menejer'
    : 'Xodim'

  const commissionProgress = useMemo(() => {
    if (myStats.totalCommission <= 0) return 38
    const pct = Math.round((myStats.todayCommission / Math.max(1, myStats.totalCommission)) * 100)
    return Math.max(18, Math.min(100, pct || 38))
  }, [myStats.todayCommission, myStats.totalCommission])

  const renderSidebarContent = (isCollapsed: boolean) => (
    <div className="relative flex flex-col h-full bg-[#0E152E] text-slate-200 select-none overflow-hidden">
      {/* Real winter-night texture + snowy pine edge accents (strictly pointer-events-none) */}
      {isWinterActive && (
        <>
          <img
            src="/assets/winter/backgrounds/winter-night.webp"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-45 z-0"
          />
          {/* Top-left snow frost rim & subtle frosted branch peek above logo */}
          <svg
            aria-hidden="true"
            viewBox="0 0 260 22"
            preserveAspectRatio="none"
            className="pointer-events-none select-none absolute top-0 left-0 w-full h-[14px] z-20"
          >
            <path
              d="M0,0 L260,0 L260,10 Q235,16 210,9 Q182,4 156,11 Q125,17 96,8 Q65,3 38,11 Q18,16 0,8 Z"
              fill="#F1F6FF"
              opacity="0.92"
            />
            <path
              d="M0,0 L260,0 L260,5.5 Q220,11 180,5 Q138,12 94,5.5 Q48,11 0,5 Z"
              fill="#FFFFFF"
            />
          </svg>
          {!isCollapsed && (
            <img
              src="/assets/winter/trees/snowy-branches.png"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none select-none absolute -top-2 -left-3 w-[82px] h-auto object-contain opacity-75 z-20 -rotate-12"
            />
          )}
          {/* Subtle snow-dusted pine branch tucked behind lower-left sidebar edge */}
          {!isCollapsed && (
            <img
              src="/assets/winter/trees/snowy-branches.png"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none select-none absolute -bottom-3 -left-4 w-[138px] h-auto object-contain opacity-65 z-0"
            />
          )}
        </>
      )}

      {/* Brand Header */}
      <div
        className={clsx(
          'relative z-10 flex items-center h-16 transition-all duration-200 shrink-0',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <button
          type="button"
          onClick={() => {
            navigate('/')
            onCloseMobile()
          }}
          className={clsx('flex items-center gap-2.5 min-w-0 text-left group', isCollapsed && 'justify-center')}
          title={company.company_name || 'SAK PRIME TRAVEL'}
        >
          <div
            className={clsx(
              'w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0 transition-colors',
              isWinterActive
                ? 'bg-gradient-to-br from-[#6D5BFF] to-[#8B5CF6] shadow-[0_6px_16px_-4px_rgba(109,91,255,0.8)]'
                : 'rounded-lg bg-white/[0.08] border border-white/[0.1] group-hover:bg-[#635BFF]'
            )}
          >
            {isWinterActive ? (
              <Send size={14} strokeWidth={2.1} className="-ml-0.5 mt-0.5" />
            ) : (
              <Home size={16} strokeWidth={1.85} />
            )}
          </div>
          {!isCollapsed && (
            <div className="min-w-0">
              <span className="text-[13px] font-bold text-white tracking-tight truncate block font-display">
                {company.company_name || 'SAK PRIME TRAVEL'}
              </span>
              <span className="text-[10.5px] font-medium text-[#7C85A8] block truncate">
                Ichki tizim
              </span>
            </div>
          )}
        </button>

        {!isCollapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
            title="Yon panelni yig'ish"
            aria-label="Yon panelni yig'ish"
          >
            <ChevronLeft size={15} />
          </button>
        )}
      </div>

      {isCollapsed && onToggleCollapse && (
        <div className="hidden lg:flex justify-center pb-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-9 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            title="Yon panelni kengaytirish"
            aria-label="Yon panelni kengaytirish"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav aria-label="Asosiy navigatsiya" className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            data-nav-key={item.key}
            onMouseEnter={() => prefetchRoute(item.path)}
            onFocus={() => prefetchRoute(item.path)}
            onClick={(e) => handleNavClick(e, item.path)}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              clsx(
                'group relative flex items-center rounded-xl text-[13px] font-medium transition-all duration-150',
                isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5',
                isActive
                  ? 'bg-gradient-to-r from-[#635BFF] to-[#7C69EF] text-white font-semibold shadow-[0_8px_20px_-6px_rgba(99,91,255,0.7)]'
                  : 'text-[#A6B0CF] hover:bg-white/[0.06] hover:text-white'
              )
            }
          >
            <item.icon size={17} strokeWidth={1.85} className="shrink-0" />
            {!isCollapsed && <span className="flex-1 truncate">{item.label}</span>}
            {!isCollapsed && item.badgeCount && item.badgeCount > 0 ? (
              <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#F59E0B] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {item.badgeCount}
              </span>
            ) : null}
            {isCollapsed && item.badgeCount && item.badgeCount > 0 ? (
              <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-[#F59E0B] ring-2 ring-[#10152D]" />
            ) : null}
          </NavLink>
        ))}

        {/* System Management Section */}
        <div className={clsx('pt-5 pb-1.5', isCollapsed ? 'px-1' : 'px-3.5')}>
          {isCollapsed ? (
            <div className="h-px bg-white/[0.08] my-1" />
          ) : (
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#667096]">
              TIZIM BOSHQARUVI
            </p>
          )}
        </div>

        {systemNavItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            data-nav-key={item.key}
            onMouseEnter={() => prefetchRoute(item.path)}
            onFocus={() => prefetchRoute(item.path)}
            onClick={(e) => handleNavClick(e, item.path)}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              clsx(
                'group relative flex items-center rounded-xl text-[13px] font-medium transition-all duration-150',
                isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5',
                isActive
                  ? 'bg-gradient-to-r from-[#635BFF] to-[#7C69EF] text-white font-semibold shadow-[0_8px_20px_-6px_rgba(99,91,255,0.7)]'
                  : 'text-[#A6B0CF] hover:bg-white/[0.06] hover:text-white'
              )
            }
          >
            <item.icon size={17} strokeWidth={1.85} className="shrink-0" />
            {!isCollapsed && <span className="flex-1 truncate">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Bottom Commission Widget + User Profile */}
      <div className="p-3 space-y-3 shrink-0">
        {isCollapsed ? (
          <button
            type="button"
            onClick={() => {
              onCloseMobile()
              setProfileModalOpen(true)
            }}
            className="w-full h-10 rounded-xl bg-[#1A2142] border border-white/[0.08] flex items-center justify-center text-[#8B5CF6] hover:border-[#635BFF] transition-all"
            title={`Ulushim (40%): +${formatUzbekCurrency(myStats.todayCommission)}`}
          >
            <Crown size={16} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onCloseMobile()
              setProfileModalOpen(true)
            }}
            className="w-full text-left p-3.5 rounded-2xl bg-[#181F3F] border border-white/[0.07] hover:border-[#635BFF]/50 transition-all group"
            title="40% ulush hisobotini ochish"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] flex items-center justify-center text-white shrink-0">
                  <Crown size={12} />
                </span>
                <span className="text-xs font-semibold text-white truncate">
                  Ulushim (40%)
                </span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#10B981] text-white shrink-0">
                Bugun
              </span>
            </div>

            <p className="text-[15px] font-extrabold text-white tabular-nums truncate">
              +{formatUzbekCurrency(myStats.todayCommission)}
            </p>
            <p className="text-[11px] text-[#8B93B3] mt-0.5 tabular-nums truncate">
              Jami: <span className="text-slate-200 font-semibold">{formatUzbekCurrency(myStats.totalCommission)}</span>
            </p>

            {/* Subtle purple progress bar */}
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#635BFF] to-[#A78BFA] transition-all duration-500"
                style={{ width: `${commissionProgress}%` }}
              />
            </div>
          </button>
        )}

        {/* User Profile */}
        {isCollapsed ? (
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="w-full flex items-center justify-center py-1"
            title={`${profile?.full_name || 'Foydalanuvchi'} (${roleLabel})`}
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#635BFF] to-[#8B5CF6] text-white text-xs font-bold flex items-center justify-center ring-2 ring-white/15">
              {profile?.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-2.5 px-1.5 pt-1 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#635BFF] to-[#8B5CF6] text-white text-xs font-bold flex items-center justify-center shrink-0 ring-2 ring-white/15"
            >
              {profile?.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </button>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-xs font-semibold text-white truncate">{profile?.full_name || 'Foydalanuvchi'}</p>
              <p className="text-[11px] text-[#7C85A8] truncate">{roleLabel}</p>
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="p-1.5 rounded-lg text-[#7C85A8] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title={t('sign_out') || 'Chiqish'}
              aria-label={t('sign_out') || 'Chiqish'}
            >
              <LogOut size={14} />
            </button>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="p-1 text-[#7C85A8] hover:text-white transition-colors"
              aria-label="Profil"
            >
              <ChevronDown size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop Fixed Dark Navy Sidebar */}
      <aside
        className={clsx(
          'hidden lg:flex flex-col shrink-0 transition-all duration-200 ease-out bg-[#0E152E] z-20',
          open ? 'w-[230px]' : 'w-[74px]'
        )}
      >
        {renderSidebarContent(!open)}
      </aside>

      {/* Mobile Slide-in Sidebar */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 w-64 flex flex-col lg:hidden transition-transform duration-200 bg-[#10152D] border-r border-white/[0.08] shadow-2xl',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <button
          type="button"
          onClick={onCloseMobile}
          className="absolute top-4 right-3 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 z-10"
          aria-label="Yopish"
        >
          <X size={18} />
        </button>
        {renderSidebarContent(false)}
      </aside>

      {/* Manager Profile & 40% Commissions Modal — mounted only when opened to avoid background Firestore reads */}
      {profileModalOpen && (
        <ManagerProfileModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          targetProfileId={userId}
        />
      )}
    </>
  )
})

export default Sidebar
