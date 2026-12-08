import { useState, useMemo, useRef, useEffect } from 'react'
import {
  Menu, PanelLeft, Search, Bell, Globe, LogOut, User, ChevronDown,
  Sparkles, Zap, Sun, Moon, ArrowRight
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useI18n } from '../../i18n'
import { useUnreadCount } from '../../hooks/useNotifications'
import { useClients } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { isSuperAdminUser } from '../../lib/authAccessControl'
import { useWorkspaceTheme } from '../../hooks/useWorkspaceTheme'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import SmartOptimizerModal from '../modals/SmartOptimizerModal'
import { useSmartOptimizer } from '../../hooks/useSmartOptimizer'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'

interface TopbarProps {
  onMenuClick: () => void
}

export default function Topbar({ onMenuClick }: TopbarProps) {
  const { profile, user, signOut } = useAuth()
  const { t, language, setLanguage } = useI18n()
  const { data: unreadCount } = useUnreadCount()
  const { data: rawClients = [] } = useClients({ status: 'all' })
  const { data: profiles = [] } = useProfiles()
  const { report } = useSmartOptimizer()
  const { isDark, toggleTheme } = useWorkspaceTheme()
  const navigate = useNavigate()

  const [userMenuOpen, setUserMenuOpen] = useState(false)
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
          'h-16 flex items-center px-4 sm:px-6 gap-3 flex-shrink-0 z-20 transition-colors border-b',
          isDark
            ? 'bg-[#0B1120] border-slate-800 text-slate-100'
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
                'w-full pl-10 pr-4 py-2 text-sm rounded-xl border transition-all',
                isDark
                  ? 'bg-slate-900/90 border-slate-700/80 text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#635BFF]/40 focus:border-[#635BFF]'
                  : 'bg-[#F4F6FC] border-[#E7EAF3] text-[#151A35] placeholder-[#78819B] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#635BFF]/20 focus:border-[#635BFF]'
              )}
            />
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

          {/* Notifications */}
          <button
            type="button"
            onClick={() => navigate('/notifications')}
            className={clsx(
              'relative p-2 rounded-xl border transition-colors',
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
      </header>

      <ManagerProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        targetProfileId={userId}
      />

      <SmartOptimizerModal
        open={smartOptimizerOpen}
        onClose={() => setSmartOptimizerOpen(false)}
      />
    </>
  )
}
