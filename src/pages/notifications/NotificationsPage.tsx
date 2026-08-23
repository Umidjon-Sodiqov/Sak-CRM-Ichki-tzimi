import { Bell, CheckCheck, Info, AlertTriangle, AlertCircle, CheckCircle, MessageSquare, Clock } from 'lucide-react'
import { useNotifications, useMarkNotificationRead, useMarkAllRead } from '../../hooks/useNotifications'
import { useI18n } from '../../i18n'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/States'
import { formatDistanceToNow } from 'date-fns'
import clsx from 'clsx'
import type { NotificationType } from '../../types'
import toast from 'react-hot-toast'

const typeConfig: Record<NotificationType, { icon: React.ElementType; color: string; bg: string }> = {
  info:             { icon: Info,          color: 'text-primary-500',   bg: 'bg-primary-50' },
  warning:          { icon: AlertTriangle, color: 'text-warning-500',   bg: 'bg-warning-50' },
  error:            { icon: AlertCircle,   color: 'text-danger-500',    bg: 'bg-danger-50' },
  success:          { icon: CheckCircle,   color: 'text-success-500',   bg: 'bg-success-50' },
  sms_alert:        { icon: MessageSquare, color: 'text-accent-500',    bg: 'bg-accent-50' },
  task_due:         { icon: Clock,         color: 'text-warning-500',   bg: 'bg-warning-50' },
  client_expiry:    { icon: AlertTriangle, color: 'text-danger-500',    bg: 'bg-danger-50' },
  new_order:        { icon: Bell,          color: 'text-amber-600',     bg: 'bg-amber-50' },
  payment_received: { icon: CheckCircle,   color: 'text-emerald-600',   bg: 'bg-emerald-50' },
}

export default function NotificationsPage() {
  const { t } = useI18n()
  const { data: notifications, isLoading } = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllRead()

  const unreadCount = notifications?.filter(n => !n.is_read).length ?? 0

  const onMarkAllRead = async () => {
    try {
      await markAllRead.mutateAsync()
      toast.success('Barchasi o\'qilgan deb belgilandi')
    } catch { toast.error('Xatolik') }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">{t('notifications')}</h1>
          <p className="text-sm text-neutral-400 mt-0.5">{unreadCount} ta o'qilmagan</p>
        </div>
        {unreadCount > 0 && (
          <button className="btn-secondary btn-sm" onClick={onMarkAllRead} disabled={markAllRead.isPending}>
            <CheckCheck size={14} />
            {t('mark_all_read')}
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {[1,2,3,4,5].map(i => (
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
          <EmptyState icon={<Bell size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Bildirishnomalar mavjud emas" />
        ) : (
          <div className="divide-y divide-neutral-50">
            {notifications.map(notif => {
              const config = typeConfig[notif.type] || typeConfig.info
              const Icon = config.icon
              return (
                <div
                  key={notif.id}
                  className={clsx(
                    'flex items-start gap-4 px-5 py-4 transition-colors cursor-pointer hover:bg-neutral-50',
                    !notif.is_read && 'bg-primary-50/30'
                  )}
                  onClick={() => !notif.is_read && markRead.mutate(notif.id)}
                >
                  <div className={clsx('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', config.bg)}>
                    <Icon size={16} className={config.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className={clsx('text-sm', !notif.is_read ? 'font-semibold text-neutral-900' : 'font-medium text-neutral-700')}>
                        {notif.title}
                      </p>
                      {!notif.is_read && (
                        <span className="w-2 h-2 rounded-full bg-primary-500 flex-shrink-0 mt-1.5" />
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">{notif.body}</p>
                    <p className="text-xs text-neutral-400 mt-1.5">
                      {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                    </p>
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
