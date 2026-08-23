import { useState } from 'react'
import { Menu, Search, Bell, Globe, LogOut, User, ChevronDown } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useI18n } from '../../i18n'
import { useUnreadCount } from '../../hooks/useNotifications'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'

interface TopbarProps {
  onMenuClick: () => void
}

export default function Topbar({ onMenuClick }: TopbarProps) {
  const { profile, signOut } = useAuth()
  const { t, language, setLanguage } = useI18n()
  const { data: unreadCount } = useUnreadCount()
  const navigate = useNavigate()
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const roleLabels: Record<string, string> = {
    super_admin: t('role_super_admin'),
    admin: t('role_admin'),
    manager: t('role_manager'),
    employee: t('role_employee'),
  }

  return (
    <header className="h-14 bg-white border-b border-neutral-200 flex items-center px-4 gap-3 flex-shrink-0 z-20">
      <button
        onClick={onMenuClick}
        className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 transition-colors"
      >
        <Menu size={20} />
      </button>

      <div className="flex-1 max-w-md">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder={t('search') + '...'}
            className="w-full pl-9 pr-4 py-1.5 text-sm bg-neutral-100 rounded-lg border-transparent focus:outline-none focus:ring-2 focus:ring-primary-500 focus:bg-white transition-all"
          />
        </div>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {/* Language toggle */}
        <button
          onClick={() => setLanguage(language === 'uz' ? 'ru' : 'uz')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 rounded-lg transition-colors"
        >
          <Globe size={15} />
          <span className="uppercase font-semibold">{language}</span>
        </button>

        {/* Notifications */}
        <button
          onClick={() => navigate('/notifications')}
          className="relative p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 transition-colors"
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
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-neutral-100 transition-colors"
          >
            <div className="w-7 h-7 rounded-full bg-primary-600 flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
              {profile?.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div className="hidden sm:block text-left min-w-0">
              <p className="text-xs font-semibold text-neutral-800 truncate max-w-[120px]">{profile?.full_name}</p>
              <p className="text-[10px] text-neutral-400 truncate">{roleLabels[profile?.role || 'employee']}</p>
            </div>
            <ChevronDown size={14} className="text-neutral-400 hidden sm:block" />
          </button>

          {userMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl shadow-modal border border-neutral-200 py-1 z-50">
                <button
                  onClick={() => { navigate('/settings'); setUserMenuOpen(false) }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-neutral-700 hover:bg-neutral-50 transition-colors"
                >
                  <User size={15} />
                  {t('settings')}
                </button>
                <hr className="my-1 border-neutral-100" />
                <button
                  onClick={() => { signOut(); setUserMenuOpen(false) }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-danger-600 hover:bg-danger-50 transition-colors"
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
  )
}
