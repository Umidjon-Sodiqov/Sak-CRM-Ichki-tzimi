import {
  Bell,
  Check,
  CheckCheck,
  Info,
  AlertTriangle,
  AlertCircle,
  CheckCircle,
  CheckCircle2,
  MessageSquare,
  Clock,
  FileCheck,
  ExternalLink,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useNotifications, useMarkNotificationRead, useMarkAllRead } from '../../hooks/useNotifications'
import { useI18n } from '../../i18n'
import { EmptyState } from '../../components/ui/States'
import { formatDistanceToNow } from 'date-fns'
import { toSafeDate } from '../../lib/dateUtils'
import clsx from 'clsx'
import type { Notification, NotificationType } from '../../types'
import toast from 'react-hot-toast'

const typeConfig: Record<NotificationType, { icon: React.ElementType; color: string; bg: string }> = {
  info:                         { icon: Info,          color: 'text-primary-500',   bg: 'bg-primary-50 dark:bg-indigo-500/15' },
  warning:                      { icon: AlertTriangle, color: 'text-warning-500',   bg: 'bg-warning-50 dark:bg-amber-500/15' },
  error:                        { icon: AlertCircle,   color: 'text-danger-500',    bg: 'bg-danger-50 dark:bg-rose-500/15' },
  success:                      { icon: CheckCircle,   color: 'text-success-500',   bg: 'bg-success-50 dark:bg-emerald-500/15' },
  sms_alert:                    { icon: MessageSquare, color: 'text-accent-500',    bg: 'bg-accent-50 dark:bg-sky-500/15' },
  task_due:                     { icon: Clock,         color: 'text-warning-500',   bg: 'bg-warning-50 dark:bg-amber-500/15' },
  client_expiry:                { icon: AlertTriangle, color: 'text-danger-500',    bg: 'bg-danger-50 dark:bg-rose-500/15' },
  new_order:                    { icon: Bell,          color: 'text-amber-600',     bg: 'bg-amber-50 dark:bg-amber-500/15' },
  payment_received:             { icon: CheckCircle,   color: 'text-emerald-600',   bg: 'bg-emerald-50 dark:bg-emerald-500/15' },
  application_review:           { icon: FileCheck,     color: 'text-[#635BFF]',     bg: 'bg-indigo-50 dark:bg-indigo-500/15' },
  application_awaiting_payment: { icon: Clock,         color: 'text-amber-600',     bg: 'bg-amber-50 dark:bg-amber-500/15' },
  application_completed:        { icon: CheckCircle2,  color: 'text-emerald-600',   bg: 'bg-emerald-50 dark:bg-emerald-500/15' },
}

export default function NotificationsPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { data: notifications, isLoading } = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllRead()

  const unreadCount = notifications?.filter((n) => !n.is_read).length ?? 0

  const onMarkAllRead = async () => {
    try {
      await markAllRead.mutateAsync()
      toast.success("Barchasi o'qilgan deb belgilandi")
    } catch {
      toast.error('Xatolik')
    }
  }

  const handleOpenNotification = (notif: Notification) => {
    if (!notif.is_read) {
      markRead.mutate(notif.id)
    }
    const targetClientId =
      notif.application_id || (notif.related_table === 'clients' ? notif.related_id : null)
    if (targetClientId) {
      navigate(`/clients/${targetClientId}`)
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-white">{t('notifications')}</h1>
          <p className="text-sm text-neutral-500 dark:text-slate-400 mt-0.5">
            {unreadCount} ta o&apos;qilmagan
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            className="btn-secondary btn-sm cursor-pointer"
            onClick={onMarkAllRead}
            disabled={markAllRead.isPending}
          >
            <CheckCheck size={14} />
            {t('mark_all_read')}
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex gap-3">
                <div className="skeleton w-9 h-9 rounded-xl flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-3/4 rounded" />
                  <div className="skeleton h-3 w-full rounded" />
                  <div className="skeleton h-3 w-24 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : !notifications?.length ? (
          <EmptyState
            icon={<Bell size={24} />}
            title="Hali bildirishnomalar yo'q"
            description="Ariza holati o'zgarganda bildirishnomalar shu yerda avtomatik paydo bo'ladi"
          />
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-slate-800">
            {notifications.map((notif) => {
              const config = typeConfig[notif.type] || typeConfig.info
              const Icon = config.icon
              const targetClientId =
                notif.application_id || (notif.related_table === 'clients' ? notif.related_id : null)
              const safeDate = toSafeDate(notif.created_at)

              return (
                <div
                  key={notif.id}
                  className={clsx(
                    'flex items-start gap-4 px-5 py-4 transition-colors cursor-pointer hover:bg-neutral-50 dark:hover:bg-slate-800/60',
                    !notif.is_read && 'bg-indigo-50/40 dark:bg-indigo-500/10'
                  )}
                  onClick={() => handleOpenNotification(notif)}
                >
                  <div className={clsx('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', config.bg)}>
                    <Icon size={16} className={config.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={clsx(
                            'text-sm',
                            !notif.is_read
                              ? 'font-bold text-neutral-900 dark:text-white'
                              : 'font-medium text-neutral-700 dark:text-slate-300'
                          )}
                        >
                          {notif.title}
                        </p>
                        {notif.application_number && (
                          <span className="inline-flex items-center rounded-md bg-indigo-50 dark:bg-indigo-500/20 px-2 py-0.5 text-[11px] font-mono font-bold text-[#635BFF] dark:text-indigo-300">
                            {notif.application_number}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!notif.is_read && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              markRead.mutate(notif.id)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#635BFF] hover:bg-indigo-100/70 dark:hover:bg-indigo-500/20 transition-colors cursor-pointer"
                            title="O'qilgan deb belgilash"
                          >
                            <Check size={12} />
                            <span>O&apos;qildi</span>
                          </button>
                        )}
                        {!notif.is_read && (
                          <span className="w-2 h-2 rounded-full bg-[#635BFF] flex-shrink-0" />
                        )}
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {notif.message || notif.body}
                    </p>

                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-xs text-neutral-400 dark:text-slate-500">
                        {safeDate ? formatDistanceToNow(safeDate, { addSuffix: true }) : ''}
                      </p>
                      {targetClientId && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#635BFF] dark:text-indigo-400">
                          <span>Arizani ochish</span>
                          <ExternalLink size={11} />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
