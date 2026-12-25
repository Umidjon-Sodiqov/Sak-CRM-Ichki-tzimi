import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Menu, PanelLeft, Search, Bell, Globe, LogOut, User, ChevronDown,
  Sparkles, Zap, Sun, Moon, ArrowRight, CheckCheck, CheckCircle2, Clock, FileCheck, Snowflake
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useI18n } from '../../i18n'
import {
  useNotifications,
  useUnreadCount,
  useMarkNotificationRead,
  useMarkAllRead,
} from '../../hooks/useNotifications'
import { toSafeDate } from '../../lib/dateUtils'
import { formatDistanceToNow } from 'date-fns'
import { useClients } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import { useWorkspaceTheme } from '../../hooks/useWorkspaceTheme'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import SmartOptimizerModal from '../modals/SmartOptimizerModal'
import { ToastCloseButton } from '../notifications/GlobalToaster'
import { useSmartOptimizer } from '../../hooks/useSmartOptimizer'
import { useWinterSeason } from '../winter/WinterSeasonController'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'

interface TopbarProps {
  onMenuClick: () => void
}

const Topbar = React.memo(function Topbar({ onMenuClick }: TopbarProps) {
  const { profile, user, signOut } = useAuth()
  const { t, language, setLanguage } = useI18n()
  const { data: unreadCount } = useUnreadCount()
  const { data: notifications = [] } = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllRead()
  const { data: rawClients = [] } = useClients({ status: 'all' })
  const { data: profiles = [] } = useProfiles()
  const { report } = useSmartOptimizer()
  const { isDark, toggleTheme } = useWorkspaceTheme()
  const { isWinterActive } = useWinterSeason()
  const navigate = useNavigate()

  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [notifMenuOpen, setNotifMenuOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [smartOptimizerOpen, setSmartOptimizerOpen] = useState(false)
  const [globalQuery, setGlobalQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const searchBoxRef = useRef<HTMLDivElement>(null)

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''

  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', rawClients)
  }, [userId, profile?.full_name, rawClients])

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const canViewManagers = isSuperAdmin || profile?.role !== 'cashier'

  const roleLabels: Record<string, string> = {
    super_admin: t('role_super_admin'),
    admin: t('role_admin'),
    manager: t('role_manager'),
    cashier: 'Kassir',
    employee: t('role_employee'),
  }

  // Live global search across managers and clients
  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase()
    if (!q) return { managers: [], clients: [] }

    const matchedManagers = canViewManagers
      ? profiles
          .filter(
            (p) =>
              p.full_name?.toLowerCase().includes(q) ||
              p.phone?.toLowerCase().includes(q) ||
              p.email?.toLowerCase().includes(q)
          )
          .slice(0, 4)
      : []

    const matchedClients = rawClients
      .filter(
        (c) =>
          `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase().includes(q) ||
          c.phone?.toLowerCase().includes(q) ||
          c.service_type?.toLowerCase().includes(q)
      )
      .slice(0, 4)

    return { managers: matchedManagers, clients: matchedClients }
  }, [globalQuery, profiles, rawClients, canViewManagers])

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const hasResults = searchResults.managers.length > 0 || searchResults.clients.length > 0

  return (
    <>
      <header
        className={clsx(
          'relative h-16 flex items-center px-4 sm:px-6 gap-2.5 sm:gap-3 flex-shrink-0 z-20 transition-colors border-b',
          isDark
            ? 'bg-[#0B1120] border-slate-800 text-slate-100'
            : isWinterActive
            ? 'bg-white/95 backdrop-blur-md border-[#DCE6F7] text-[#151A35]'
            : 'bg-white border-[#E7EAF3] text-[#151A35]'
        )}
      >
        {/* Sidebar toggle */}
        <button
          type="button"
          onClick={onMenuClick}
          className={clsx(
            'p-2 rounded-xl border transition-colors shrink-0',
            isDark
              ? 'border-slate-800 text-slate-300 hover:bg-slate-800'
              : 'border-[#E7EAF3] text-[#78819B] hover:bg-[#F4F6FC] hover:text-[#151A35]'
          )}
          aria-label="Yon panelni yig'ish yoki ochish"
          title="Yon panelni yig'ish / ochish"
        >
          <Menu size={18} className="lg:hidden" />
          <PanelLeft size={17} className="hidden lg:block" />
        </button>

        {/* Global Search Input */}
        <div className="flex-1 max-w-md relative" ref={searchBoxRef}>
          <div className="relative">
            <Search
              size={16}
              className={clsx(
                'absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none',
                isDark ? 'text-slate-400' : 'text-[#78819B]'
              )}
            />
            <input
              type="text"
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Menejer, mijoz yoki telefon bo'yicha qidirish..."
              className={clsx(
                'w-full pl-10 pr-12 py-2 text-sm rounded-xl border transition-all',
                isDark
                  ? 'bg-slate-900/90 border-slate-700/80 text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#635BFF]/40 focus:border-[#635BFF]'
                  : 'bg-[#F1F5FD] border-[#DCE5F5] text-[#151A35] placeholder-[#78819B] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#635BFF]/20 focus:border-[#635BFF]'
              )}
            />
            <span
              aria-hidden="true"
              className={clsx(
                'pointer-events-none hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold absolute right-2.5 top-1/2 -translate-y-1/2',
                isDark ? 'bg-slate-800 text-slate-400' : 'bg-white/80 text-[#78819B] border border-[#E2E8F5]'
              )}
            >
              ⌘K
            </span>
          </div>

          {searchFocused && globalQuery.trim().length > 0 && (
            <div
              className={clsx(
                'absolute left-0 right-0 top-full mt-2 rounded-2xl border shadow-xl z-50 overflow-hidden',
                isDark ? 'bg-[#0D1527] border-slate-800' : 'bg-white border-[#E7EAF3]'
              )}
            >
              {!hasResults ? (
                <div className="p-4 text-center text-xs text-[#78819B]">
                  Hech qanday mos natija topilmadi
                </div>
              ) : (
                <div className="divide-y divide-[#E7EAF3] dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {searchResults.managers.length > 0 && (
                    <div className="p-2">
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#78819B]">
                        Menejerlar
                      </p>
                      {searchResults.managers.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSearchFocused(false)
                            setGlobalQuery('')
                            navigate(`/managers?manager=${encodeURIComponent(m.id)}`)
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 text-left transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#151A35] dark:text-white truncate">{m.full_name}</p>
                            <p className="text-[11px] text-[#78819B] truncate">{m.phone || m.email || m.role}</p>
                          </div>
                          <ArrowRight size={14} className="text-[#635BFF] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.clients.length > 0 && (
                    <div className="p-2">
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#78819B]">
                        Mijozlar & Arizalar
                      </p>
                      {searchResults.clients.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSearchFocused(false)
                            setGlobalQuery('')
                            navigate(`/clients/${c.id}`)
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 text-left transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#151A35] dark:text-white truncate">
                              {c.first_name} {c.last_name}
                            </p>
                            <p className="text-[11px] text-[#78819B] truncate">
                              {c.service_type || 'Xizmat'} {c.phone ? `• ${c.phone}` : ''}
                            </p>
                          </div>
                          <ArrowRight size={14} className="text-[#635BFF] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
          {/* Compact Festive Winter Badge (Active strictly Dec 25, 2026 - Jan 10, 2027 Asia/Tashkent) */}
          {isWinterActive && (
            <button
              type="button"
              onClick={() => navigate('/')}
              data-testid="navbar-winter-badge"
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-full text-[11px] xl:text-[11.5px] font-semibold text-white bg-gradient-to-r from-[#213370] via-[#2C4291] to-[#3A4EA8] border border-blue-300/25 shadow-[0_4px_14px_-4px_rgba(33,51,112,0.55)] hover:brightness-110 transition-all whitespace-nowrap shrink-0"
              title="Yangi yil bayram mavsumi"
            >
              <Snowflake size={13} className="text-sky-200 shrink-0" />
              <span>Yangi yil kayfiyati</span>
              <Sparkles size={12} className="text-amber-300 shrink-0" />
            </button>
          )}

          {/* System Stability Indicator */}
          <button
            type="button"
            onClick={() => setSmartOptimizerOpen(true)}
            className={clsx(
              'hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all shrink-0',
              isDark
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100/70'
            )}
            title="Tizim barqarorligi va tezlik ko'rsatkichi"
          >
            <Zap size={13} className="text-[#10B981] fill-[#10B981]" />
            <span className="font-bold tabular-nums">{report.score}%</span>
            <span className="hidden xl:inline text-[11px] opacity-85">Barqaror</span>
          </button>

          {/* Today's Commission Indicator */}
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className={clsx(
              'hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all shrink-0',
              isDark
                ? 'bg-[#635BFF]/15 text-indigo-200 border-[#635BFF]/40 hover:bg-[#635BFF]/25'
                : 'bg-[#F5F4FF] text-[#4C45D6] border-[#635BFF]/20 hover:border-[#635BFF]/40'
            )}
            title="Bugungi 40% ulush hisobi"
          >
            <Sparkles size={13} className="text-[#635BFF]" />
            <span>
              Bugungi ulush:{' '}
              <strong className="font-bold tabular-nums text-[#635BFF] dark:text-indigo-300">
                +{formatUzbekCurrency(myStats.todayCommission)}
              </strong>
            </span>
          </button>

          {/* Dark/Light Mode Switch */}
          <button
            type="button"
            onClick={toggleTheme}
            className={clsx(
              'p-2 rounded-xl border transition-colors',
              isDark
                ? 'border-slate-800 text-amber-300 hover:bg-slate-800'
                : 'border-[#E7EAF3] text-[#78819B] hover:bg-[#F4F6FC] hover:text-[#151A35]'
            )}
            title={isDark ? "Yorug' rejimga o'tish" : "Tungi rejimga o'tish"}
            aria-label={isDark ? "Yorug' rejim" : 'Tungi rejim'}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {/* Language Selector */}
          <button
            type="button"
            onClick={() => setLanguage(language === 'uz' ? 'ru' : 'uz')}
            className={clsx(
              'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors',
              isDark
                ? 'border-slate-800 text-slate-300 hover:bg-slate-800'
                : 'border-[#E7EAF3] text-[#151A35] hover:bg-[#F4F6FC]'
            )}
            title="Tilni almashtirish"
          >
            <Globe size={14} className="text-[#78819B]" />
            <span className="uppercase">{language}</span>
          </button>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifMenuOpen((o) => !o)
                setUserMenuOpen(false)
              }}
              className={clsx(
                'relative p-2 rounded-xl border transition-colors cursor-pointer',
                isDark
                  ? 'border-slate-800 text-slate-300 hover:bg-slate-800'
                  : 'border-[#E7EAF3] text-[#78819B] hover:bg-[#F4F6FC] hover:text-[#151A35]'
              )}
              aria-label="Bildirishnomalar"
            >
              <Bell size={18} />
              {unreadCount && unreadCount > 0 ? (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] bg-[#F43F5E] text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1 tabular-nums ring-2 ring-white dark:ring-[#0B1120]">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </button>

            {notifMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setNotifMenuOpen(false)} />
                <div
                  className={clsx(
                    'absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl border z-50 shadow-xl overflow-hidden',
                    isDark
                      ? 'bg-[#0D1527] border-slate-800 text-slate-100'
                      : 'bg-white border-[#E7EAF3] text-[#151A35]'
                  )}
                >
                  <div className="px-4 py-3 border-b border-[#E7EAF3] dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">{t('notifications')}</span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 text-[#635BFF] dark:text-indigo-300 text-[10px] font-bold tabular-nums">
                          {unreadCount} ta yangi
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => markAllRead.mutate()}
                          disabled={markAllRead.isPending}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#635BFF] hover:text-[#4F46E5] cursor-pointer disabled:opacity-50"
                        >
                          <CheckCheck size={13} />
                          <span>Barchasi o&apos;qildi</span>
                        </button>
                      )}
                      <ToastCloseButton
                        tone={isDark ? 'dark' : 'light'}
                        onDismiss={() => setNotifMenuOpen(false)}
                      />
                    </div>
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                    {notifications.length === 0 ? (
                      <div className="py-8 px-4 text-center">
                        <Bell size={22} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-xs font-medium text-[#78819B]">Hozircha bildirishnomalar yo&apos;q</p>
                      </div>
                    ) : (
                      notifications.slice(0, 10).map((notif) => {
                        const targetClientId =
                          notif.application_id ||
                          (notif.related_table === 'clients' ? notif.related_id : null)
                        const safeDate = toSafeDate(notif.created_at)
                        const isCompleted = notif.type === 'application_completed' || notif.type === 'payment_received'
                        const isPayment = notif.type === 'application_awaiting_payment'
                        const isReview = notif.type === 'application_review'

                        return (
                          <button
                            key={notif.id}
                            type="button"
                            onClick={() => {
                              if (!notif.is_read) {
                                markRead.mutate(notif.id)
                              }
                              setNotifMenuOpen(false)
                              if (targetClientId) {
                                navigate(`/clients/${targetClientId}`)
                              } else {
                                navigate('/notifications')
                              }
                            }}
                            className={clsx(
                              'w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer',
                              !notif.is_read
                                ? isDark
                                  ? 'bg-indigo-500/10 hover:bg-indigo-500/15'
                                  : 'bg-indigo-50/50 hover:bg-indigo-50/80'
                                : isDark
                                ? 'hover:bg-slate-800/70'
                                : 'hover:bg-slate-50'
                            )}
                          >
                            <div
                              className={clsx(
                                'w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                                isCompleted
                                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                                  : isPayment
                                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                                  : isReview
                                  ? 'bg-indigo-50 text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-400'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              )}
                            >
                              {isCompleted ? (
                                <CheckCircle2 size={15} />
                              ) : isPayment ? (
                                <Clock size={15} />
                              ) : isReview ? (
                                <FileCheck size={15} />
                              ) : (
                                <Bell size={15} />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className={clsx('text-xs leading-snug', !notif.is_read ? 'font-bold' : 'font-medium opacity-80')}>
                                  {notif.title}
                                </p>
                                {!notif.is_read && (
                                  <span className="w-2 h-2 rounded-full bg-[#635BFF] shrink-0 mt-1" />
                                )}
                              </div>
                              <p className="text-[11px] text-[#616A85] dark:text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                                {notif.message || notif.body}
                              </p>
                              <div className="flex items-center justify-between gap-2 mt-1.5">
                                {notif.application_number ? (
                                  <span className="text-[10px] font-mono font-bold text-[#635BFF] dark:text-indigo-300">
                                    {notif.application_number}
                                  </span>
                                ) : (
                                  <span />
                                )}
                                <span className="text-[10px] text-[#8B94AD]">
                                  {safeDate ? formatDistanceToNow(safeDate, { addSuffix: true }) : ''}
                                </span>
                              </div>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>

                  <div className="px-4 py-2.5 border-t border-[#E7EAF3] dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifMenuOpen(false)
                        navigate('/notifications')
                      }}
                      className="w-full text-center text-xs font-semibold text-[#635BFF] hover:text-[#4F46E5] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Barcha bildirishnomalarni ko&apos;rish</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User Avatar & Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setUserMenuOpen((o) => !o)}
              className={clsx(
                'flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-xl border transition-colors',
                isDark
                  ? 'border-slate-800 hover:bg-slate-800 text-slate-200'
                  : 'border-[#E7EAF3] hover:bg-[#F4F6FC] text-[#151A35]'
              )}
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#635BFF] to-[#8B5CF6] flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-xs">
                {profile?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="hidden sm:block text-left min-w-0">
                <p className="text-xs font-semibold truncate max-w-[120px] leading-tight">
                  {profile?.full_name}
                </p>
                <p className="text-[10.5px] text-[#78819B] truncate leading-tight">
                  {isSuperAdmin ? 'Super Admin' : roleLabels[profile?.role || 'employee']}
                </p>
              </div>
              <ChevronDown size={14} className="text-[#78819B] hidden sm:block" />
            </button>

            {userMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                <div
                  className={clsx(
                    'absolute right-0 top-full mt-2 w-60 rounded-2xl border py-1.5 z-50 shadow-xl',
                    isDark
                      ? 'bg-[#0D1527] border-slate-800 text-slate-100'
                      : 'bg-white border-[#E7EAF3] text-[#151A35]'
                  )}
                >
                  <div className="px-4 py-2.5 border-b border-[#E7EAF3] dark:border-slate-800">
                    <p className="text-xs font-bold truncate">{profile?.full_name}</p>
                    <p className="text-[11px] font-semibold text-[#10B981] mt-0.5 tabular-nums">
                      Ulush (40%): {formatUzbekCurrency(myStats.totalCommission)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setProfileModalOpen(true)
                      setUserMenuOpen(false)
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-left hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <Sparkles size={15} className="text-[#635BFF]" />
                    <span>Mening profilim & 40% Ulush</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      navigate('/settings')
                      setUserMenuOpen(false)
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-left hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <User size={15} className="text-[#78819B]" />
                    <span>{t('settings')}</span>
                  </button>

                  <div className="mx-3 my-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                    <span>Sessiya xavfsizligi faol</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      signOut()
                      setUserMenuOpen(false)
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-left text-[#F43F5E] hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <LogOut size={15} />
                    <span>{t('sign_out')}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Subtle frosted evergreen pine accent at very top-right corner during winter season */}
        {isWinterActive && (
          <img
            src="/assets/winter/trees/snowy-branches.png"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none select-none hidden xl:block absolute -top-2 -right-3 w-[84px] h-auto object-contain opacity-75 rotate-12 z-10"
          />
        )}
      </header>

      {profileModalOpen && (
        <ManagerProfileModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          targetProfileId={userId}
        />
      )}

      {smartOptimizerOpen && (
        <SmartOptimizerModal
          open={smartOptimizerOpen}
          onClose={() => setSmartOptimizerOpen(false)}
        />
      )}
    </>
  )
})

export default Topbar
