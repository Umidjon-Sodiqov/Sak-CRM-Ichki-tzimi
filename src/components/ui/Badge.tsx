import clsx from 'clsx'
import type { ClientStatus, TaskStatus, TaskPriority, SmsStatus, UserRole } from '../../types'

const clientStatusConfig: Record<ClientStatus, { label_uz: string; label_ru: string; color: string }> = {
  active:    { label_uz: 'Faol',            label_ru: 'Активный',      color: 'bg-success-50 text-success-700 border border-success-200' },
  completed: { label_uz: 'Bajarildi',       label_ru: 'Выполнено',     color: 'bg-emerald-50 text-emerald-700 border border-emerald-300 font-medium' },
  inactive:  { label_uz: 'Nofaol',          label_ru: 'Неактивный',    color: 'bg-neutral-100 text-neutral-500 border border-neutral-200' },
  pending:   { label_uz: 'Kutilmoqda',      label_ru: 'Ожидание',      color: 'bg-amber-50 text-amber-700 border border-amber-300 font-medium' },
  expired:   { label_uz: 'Muddati o\'tgan', label_ru: 'Истёк',         color: 'bg-danger-50 text-danger-600 border border-danger-100' },
  blocked:   { label_uz: 'Bloklangan',      label_ru: 'Заблокирован',  color: 'bg-neutral-800 text-white border border-neutral-700' },
}

const taskStatusConfig: Record<TaskStatus, { label_uz: string; label_ru: string; color: string }> = {
  new:         { label_uz: 'Yangi',         label_ru: 'Новая',         color: 'bg-primary-50 text-primary-600 border border-primary-200' },
  in_progress: { label_uz: 'Jarayonda',     label_ru: 'В процессе',    color: 'bg-warning-50 text-warning-600 border border-warning-200' },
  completed:   { label_uz: 'Bajarilgan',    label_ru: 'Завершена',     color: 'bg-success-50 text-success-600 border border-success-200' },
  overdue:     { label_uz: 'Muddati o\'tgan', label_ru: 'Просрочена',  color: 'bg-danger-50 text-danger-600 border border-danger-100' },
}

const taskPriorityConfig: Record<TaskPriority, { label_uz: string; label_ru: string; color: string; dot: string }> = {
  low:    { label_uz: 'Past',         label_ru: 'Низкий',   color: 'bg-neutral-100 text-neutral-500',          dot: 'bg-neutral-400' },
  medium: { label_uz: 'O\'rta',       label_ru: 'Средний',  color: 'bg-primary-50 text-primary-600',           dot: 'bg-primary-500' },
  high:   { label_uz: 'Yuqori',       label_ru: 'Высокий',  color: 'bg-warning-50 text-warning-600',           dot: 'bg-warning-500' },
  urgent: { label_uz: 'Shoshilinch',  label_ru: 'Срочный',  color: 'bg-danger-50 text-danger-600',             dot: 'bg-danger-500' },
}

const smsStatusConfig: Record<SmsStatus, { label_uz: string; label_ru: string; color: string }> = {
  pending:  { label_uz: 'Kutilmoqda', label_ru: 'Ожидает',    color: 'bg-neutral-100 text-neutral-500' },
  sent:     { label_uz: 'Yuborildi',  label_ru: 'Отправлен',  color: 'bg-success-50 text-success-600' },
  failed:   { label_uz: 'Xatolik',    label_ru: 'Ошибка',     color: 'bg-danger-50 text-danger-600' },
  retrying: { label_uz: 'Qayta',      label_ru: 'Повтор',     color: 'bg-warning-50 text-warning-600' },
}

const roleConfig: Record<UserRole, { label_uz: string; label_ru: string; color: string }> = {
  super_admin: { label_uz: 'Super Admin',  label_ru: 'Супер Админ',     color: 'bg-danger-50 text-danger-700 border border-danger-200' },
  admin:       { label_uz: 'Admin',        label_ru: 'Администратор',   color: 'bg-primary-50 text-primary-700 border border-primary-200' },
  manager:     { label_uz: 'Menejer',      label_ru: 'Менеджер',        color: 'bg-blue-50 text-blue-700 border border-blue-200' },
  cashier:     { label_uz: 'Kassir',       label_ru: 'Кассир',          color: 'bg-emerald-50 text-emerald-700 border border-emerald-300 font-medium' },
  employee:    { label_uz: 'Xodim',        label_ru: 'Сотрудник',       color: 'bg-neutral-100 text-neutral-600 border border-neutral-200' },
}

interface BadgeProps {
  value: string
  type: 'client_status' | 'task_status' | 'task_priority' | 'sms_status' | 'role'
  lang?: string
  className?: string
}

export default function Badge({ value, type, lang = 'uz', className }: BadgeProps) {
  let config: { label_uz: string; label_ru: string; color: string; dot?: string } | undefined

  if (type === 'client_status') config = clientStatusConfig[value as ClientStatus]
  else if (type === 'task_status') config = taskStatusConfig[value as TaskStatus]
  else if (type === 'task_priority') config = taskPriorityConfig[value as TaskPriority]
  else if (type === 'sms_status') config = smsStatusConfig[value as SmsStatus]
  else if (type === 'role') config = roleConfig[value as UserRole]

  if (!config) return <span className="badge bg-neutral-100 text-neutral-500">{value}</span>

  const label = lang === 'ru' ? config.label_ru : config.label_uz

  return (
    <span className={clsx('badge', config.color, className)}>
      {type === 'task_priority' && 'dot' in config && (
        <span className={clsx('w-1.5 h-1.5 rounded-full', (config as typeof taskPriorityConfig[TaskPriority]).dot)} />
      )}
      {label}
    </span>
  )
}
