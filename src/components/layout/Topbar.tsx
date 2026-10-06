import { useState, useMemo } from 'react'
import { Menu, Search, Bell, Globe, LogOut, User, ChevronDown, Sparkles, DollarSign, Crown, ShieldCheck, Zap } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useI18n } from '../../i18n'
import { useUnreadCount } from '../../hooks/useNotifications'
import { useClients } from '../../hooks/useClients'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import { isSuperAdminUser } from '../../lib/authAccessControl'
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
  const { report } = useSmartOptimizer()
  const navigate = useNavigate()
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [smartOptimizerOpen, setSmartOptimizerOpen] = useState(false)

  const userId = profile?.id || (user as any)?.uid || (user as any)?.id || ''

  const myStats = useMemo(() => {
    return computeManagerCommissions(userId, profile?.full_name || '', rawClients)
  }, [userId, profile?.full_name, rawClients])

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)

  const roleLabels: Record<string, string> = {
    super_admin: t('role_super_admin'),
    admin: t('role_admin'),
    manager: t('role_manager'),
    employee: t('role_employee'),
  }

  return (
    <>
      <header
        className={clsx(
          'h-14 flex items-center px-4 gap-3 flex-shrink-0 z-20 transition-colors',
          isSuperAdmin
            ? 'bg-[#0A1021] border-b border-slate-800/90 text-slate-100 shadow-md'
            : 'bg-white border-b border-neutral-200 text-neutral-900'
        )}
      >
        <button
          onClick={onMenuClick}
          className={clsx(
            'p-2 rounded-lg transition-colors',
            isSuperAdmin ? 'text-slate-300 hover:bg-slate-800' : 'text-neutral-500 hover:bg-neutral-100'
          )}
        >
          <Menu size={20} />
        </button>

        <div className="flex-1 max-w-md">
          <div className="relative">
            <Search
              size={16}
              className={clsx('absolute left-3 top-1/2 -translate-y-1/2', isSuperAdmin ? 'text-slate-400' : 'text-neutral-400')}
            />
            <input
              type="text"
              placeholder={t('search') + '...'}
              className={clsx(
                'w-full pl-9 pr-4 py-1.5 text-sm rounded-lg transition-all',
                isSuperAdmin
                  ? 'bg-slate-900/90 border border-slate-700/80 text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500'
                  : 'bg-neutral-100 border-transparent text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:bg-white'
              )}
            />
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {/* Smart System Performance & Stability Indicator */}
          <button
            onClick={() => setSmartOptimizerOpen(true)}
            className={clsx(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs border shrink-0',
              isSuperAdmin
                ? 'bg-slate-900/90 text-cyan-300 border-cyan-500/40 hover:border-cyan-400 hover:bg-slate-800'
                : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
            )}
            title="Aqlli Tizim Boshqaruvi & Barqarorlik Markazi (Qotishni oldini olish)"
          >
            <Zap size={13} className="text-amber-400 fill-amber-400 animate-pulse" />
            <span className="font-black">{report.score}%</span>
            <span className="hidden xl:inline font-medium text-[11px] opacity-85">Barqaror</span>
          </button>

          {/* Quick 40% Commission Badge Pill */}
          <button
            onClick={() => setProfileModalOpen(true)}
            className={clsx(
              'hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs border',
              isSuperAdmin
                ? 'bg-slate-900/90 text-emerald-300 border-emerald-500/40 hover:border-emerald-400 hover:bg-slate-800'
                : 'bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-100 text-emerald-900 border-emerald-300 hover:from-emerald-100 hover:to-teal-200'
            )}
            title="Mening 40% ulushim: Bugungi va jami hisoblar"
          >
            <Sparkles size={14} className="text-emerald-500 animate-spin" style={{ animationDuration: '8s' }} />
            <span>
              Bugungi ulush:{' '}
              <strong className={isSuperAdmin ? 'text-emerald-400' : 'text-emerald-800'}>
                +{formatUzbekCurrency(myStats.todayCommission)}
              </strong>
            </span>
          </button>

          {/* Language toggle */}
          <button
            onClick={() => setLanguage(language === 'uz' ? 'ru' : 'uz')}
            className={clsx(
              'flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors border',
              isSuperAdmin
                ? 'text-slate-300 hover:bg-slate-800 hover:text-white border-slate-800/90'
                : 'text-neutral-600 hover:bg-neutral-100 border-transparent'
            )}
          >
            <Globe size={15} />
            <span className="uppercase font-semibold">{language}</span>
          </button>

          {/* Notifications */}
          <button
            onClick={() => navigate('/notifications')}
            className={clsx(
              'relative p-2 rounded-lg transition-colors border',
              isSuperAdmin
                ? 'text-slate-300 hover:bg-slate-800 hover:text-white border-slate-800/90'
                : 'text-neutral-500 hover:bg-neutral-100 border-transparent'
            )}
          >
            <Bell size={20} />
            {unreadCount && unreadCount > 0 ? (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 bg-danger-500 text-white text-[10px] rounded-full flex items-center justify-center px-0.5">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : null}
          </button>

          {/* User menu */}
          <div className="relative">
            <button
              onClick={() => setUserMenuOpen((o) => !o)}
              className={clsx(
                'flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors',
                isSuperAdmin ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-neutral-100 text-neutral-800'
              )}
            >
              <div
                className={clsx(
                  'w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0 shadow-xs',
                  isSuperAdmin
                    ? 'bg-gradient-to-tr from-amber-500 via-indigo-600 to-blue-600 ring-2 ring-amber-400/40'
                    : 'bg-primary-600'
                )}
              >
                {profile?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="hidden sm:block text-left min-w-0">
                <p
                  className={clsx(
                    'text-xs font-semibold truncate max-w-[120px]',
                    isSuperAdmin ? 'text-white' : 'text-neutral-800'
                  )}
                >
                  {profile?.full_name}
                </p>
                <p
                  className={clsx(
                    'text-[10px] truncate',
                    isSuperAdmin ? 'text-amber-400 font-bold' : 'text-neutral-400'
                  )}
                >
                  {isSuperAdmin ? 'Super Admin' : roleLabels[profile?.role || 'employee']}
                </p>
              </div>
              <ChevronDown size={14} className={isSuperAdmin ? 'text-slate-400 hidden sm:block' : 'text-neutral-400 hidden sm:block'} />
            </button>

            {userMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                <div
                  className={clsx(
                    'absolute right-0 top-full mt-1 w-56 rounded-xl border py-1 z-50 shadow-2xl transition-all',
                    isSuperAdmin
                      ? 'bg-[#0B1324] border-slate-800 text-slate-100'
                      : 'bg-white border-neutral-200 text-neutral-900 shadow-modal'
                  )}
                >
                  <div
                    className={clsx(
                      'px-4 py-2 border-b',
                      isSuperAdmin ? 'border-slate-800 bg-slate-900/60' : 'border-neutral-100'
                    )}
                  >
                    <p className={clsx('text-xs font-bold truncate', isSuperAdmin ? 'text-white' : 'text-neutral-900')}>
                      {profile?.full_name}
                    </p>
                    <p className={clsx('text-[11px] font-semibold mt-0.5', isSuperAdmin ? 'text-emerald-400' : 'text-emerald-600')}>
                      Ulush (40%): {formatUzbekCurrency(myStats.totalCommission)}
                    </p>
                  </div>

                  <button
                    onClick={() => {
                      setProfileModalOpen(true)
                      setUserMenuOpen(false)
                    }}
                    className={clsx(
                      'w-full flex items-center gap-2.5 px-4 py-2.5 text-sm transition-colors text-left font-medium',
                      isSuperAdmin
                        ? 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                        : 'text-neutral-700 hover:bg-neutral-50'
                    )}
                  >
                    <Sparkles size={15} className="text-emerald-500" />
                    <span>Mening profilim & 40% Ulush</span>
                  </button>

                  <button
                    onClick={() => {
                      navigate('/settings')
                      setUserMenuOpen(false)
                    }}
                    className={clsx(
                      'w-full flex items-center gap-2.5 px-4 py-2.5 text-sm transition-colors text-left',
                      isSuperAdmin
                        ? 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                        : 'text-neutral-700 hover:bg-neutral-50'
                    )}
                  >
                    <User size={15} />
                    {t('settings')}
                  </button>

                  <div
                    className={clsx(
                      'px-4 py-1.5 text-[11px] font-medium flex items-center gap-1.5 border-t border-b',
                      isSuperAdmin
                        ? 'border-slate-800 bg-slate-900/40 text-slate-400'
                        : 'border-neutral-100 bg-neutral-50 text-neutral-500'
                    )}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Sessiya xavfsizligi: 15 daqiqa faol</span>
                  </div>

                  <button
                    onClick={() => {
                      signOut()
                      setUserMenuOpen(false)
                    }}
                    className={clsx(
                      'w-full flex items-center gap-2.5 px-4 py-2.5 text-sm transition-colors text-left',
                      isSuperAdmin
                        ? 'text-rose-400 hover:bg-rose-950/30'
                        : 'text-danger-600 hover:bg-danger-50'
                    )}
                  >
                    <LogOut size={15} />
                    {t('sign_out')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Manager Profile & Commissions Modal */}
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

