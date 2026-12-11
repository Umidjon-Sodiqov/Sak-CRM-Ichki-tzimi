import React from 'react'
import toast, { Toaster, resolveValue, type Toast } from 'react-hot-toast'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react'
import clsx from 'clsx'

export const NOTIFICATION_CLOSE_ARIA_LABEL = 'Bildirishnomani yopish'

export type NotificationToastVariant = 'success' | 'error' | 'warning' | 'info' | 'loading'

export interface ToastCloseButtonProps {
  onDismiss: () => void
  tone?: 'light' | 'dark' | 'colored'
  className?: string
  ariaLabel?: string
}

/**
 * Reusable accessible close (X) button for all temporary toast notifications and banners.
 * - Stops event propagation so clicking X never triggers an underlying notification action.
 * - Provides generous touch/click area for mobile and desktop accessibility.
 * - Always defaults to aria-label="Bildirishnomani yopish".
 */
export function ToastCloseButton({
  onDismiss,
  tone = 'light',
  className,
  ariaLabel = NOTIFICATION_CLOSE_ARIA_LABEL,
}: ToastCloseButtonProps) {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    onDismiss()
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      data-testid="notification-close-button"
      className={clsx(
        'inline-flex items-center justify-center shrink-0 w-8 h-8 min-w-[32px] min-h-[32px] rounded-lg transition-colors duration-150 cursor-pointer select-none',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1',
        tone === 'light' &&
          'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 active:bg-neutral-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 focus-visible:ring-[#635BFF]',
        tone === 'dark' &&
          'text-slate-400 hover:text-white hover:bg-white/10 active:bg-white/20 focus-visible:ring-indigo-400 focus-visible:ring-offset-slate-900',
        tone === 'colored' &&
          'text-white/85 hover:text-white hover:bg-black/20 active:bg-black/30 focus-visible:ring-white/80 focus-visible:ring-offset-transparent',
        className
      )}
    >
      <X size={16} aria-hidden="true" />
    </button>
  )
}

/**
 * Classifies a react-hot-toast instance into a consistent visual notification variant.
 */
export function resolveToastVariant(t: Pick<Toast, 'type' | 'icon' | 'id'>): NotificationToastVariant {
  if (t.type === 'success') return 'success'
  if (t.type === 'error') return 'error'
  if (t.type === 'loading') return 'loading'

  const iconText = typeof t.icon === 'string' ? t.icon : ''
  const idLower = String(t.id || '').toLowerCase()
  if (
    iconText.includes('⚠') ||
    iconText.includes('⏱') ||
    iconText.includes('🔔') ||
    idLower.includes('warning') ||
    idLower.includes('warn')
  ) {
    return 'warning'
  }

  return 'info'
}

const VARIANT_STYLES: Record<
  NotificationToastVariant,
  {
    container: string
    iconWrap: string
    accentBar: string
    role: 'status' | 'alert'
    ariaLive: 'polite' | 'assertive'
  }
> = {
  success: {
    container:
      'bg-white dark:bg-[#0D1527] border-emerald-200/90 dark:border-emerald-500/35 text-neutral-900 dark:text-slate-100',
    iconWrap: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    accentBar: 'bg-emerald-500',
    role: 'status',
    ariaLive: 'polite',
  },
  error: {
    container:
      'bg-white dark:bg-[#0D1527] border-rose-200/90 dark:border-rose-500/35 text-neutral-900 dark:text-slate-100',
    iconWrap: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400',
    accentBar: 'bg-rose-500',
    role: 'alert',
    ariaLive: 'assertive',
  },
  warning: {
    container:
      'bg-white dark:bg-[#0D1527] border-amber-200/90 dark:border-amber-500/35 text-neutral-900 dark:text-slate-100',
    iconWrap: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400',
    accentBar: 'bg-amber-500',
    role: 'alert',
    ariaLive: 'assertive',
  },
  info: {
    container:
      'bg-white dark:bg-[#0D1527] border-indigo-200/90 dark:border-indigo-500/35 text-neutral-900 dark:text-slate-100',
    iconWrap: 'bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] dark:text-indigo-400',
    accentBar: 'bg-[#635BFF]',
    role: 'status',
    ariaLive: 'polite',
  },
  loading: {
    container:
      'bg-white dark:bg-[#0D1527] border-neutral-200 dark:border-slate-700 text-neutral-900 dark:text-slate-100',
    iconWrap: 'bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] dark:text-indigo-400',
    accentBar: 'bg-[#635BFF]',
    role: 'status',
    ariaLive: 'polite',
  },
}

export interface DismissibleToastItemProps {
  toastItem: Toast
  onDismiss: (toastId: string) => void
}

/**
 * Unified, globally dismissible toast card rendered for all standard CRM notifications
 * (success, error, warning, info, loading) with consistent layout and right-side X button.
 */
export function DismissibleToastItem({ toastItem, onDismiss }: DismissibleToastItemProps) {
  const variant = resolveToastVariant(toastItem)
  const styles = VARIANT_STYLES[variant]
  const content = resolveValue(toastItem.message, toastItem)

  const renderIcon = () => {
    if (toastItem.icon) {
      if (typeof toastItem.icon === 'string') {
        return (
          <span className="text-sm leading-none" aria-hidden="true">
            {toastItem.icon}
          </span>
        )
      }
      return toastItem.icon
    }
    switch (variant) {
      case 'success':
        return <CheckCircle2 size={17} aria-hidden="true" />
      case 'error':
        return <AlertCircle size={17} aria-hidden="true" />
      case 'warning':
        return <AlertTriangle size={17} aria-hidden="true" />
      case 'loading':
        return <Loader2 size={17} className="animate-spin" aria-hidden="true" />
      default:
        return <Info size={17} aria-hidden="true" />
    }
  }

  return (
    <div
      role={styles.role}
      aria-live={styles.ariaLive}
      data-toast-id={toastItem.id}
      data-toast-variant={variant}
      className={clsx(
        toastItem.visible ? 'animate-toast-enter' : 'animate-toast-leave',
        'relative overflow-hidden pointer-events-auto w-[min(calc(100vw-2rem),25rem)] max-w-full rounded-xl border shadow-lg',
        'flex items-center gap-3 pl-3.5 pr-2 py-2.5 transition-all duration-200',
        styles.container,
        toastItem.className
      )}
      style={{
        fontFamily: 'Inter, system-ui, sans-serif',
        ...toastItem.style,
      }}
    >
      {/* Left semantic accent bar */}
      <span
        aria-hidden="true"
        className={clsx('absolute left-0 top-0 bottom-0 w-1', styles.accentBar)}
      />

      {/* Semantic icon */}
      <div
        className={clsx(
          'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ml-0.5',
          styles.iconWrap
        )}
      >
        {renderIcon()}
      </div>

      {/* Notification message */}
      <div className="flex-1 min-w-0 text-[13.5px] font-medium leading-snug break-words">
        {content}
      </div>

      {/* Global right-side X close button */}
      <ToastCloseButton
        tone="light"
        onDismiss={() => onDismiss(toastItem.id)}
      />
    </div>
  )
}

/**
 * Global CRM Toaster mounted once at the application root.
 * Ensures every toast notification across the entire application has an accessible X close button,
 * smooth fade-out animation, mobile responsiveness, and never deletes persistent Firestore records.
 */
export default function GlobalToaster() {
  return (
    <Toaster
      position="top-right"
      gutter={10}
      containerClassName="!z-[9999] !p-3 sm:!p-4"
      toastOptions={{
        duration: 4500,
      }}
    >
      {(t) => {
        if (t.type === 'custom') {
          return <>{resolveValue(t.message, t)}</>
        }
        return <DismissibleToastItem toastItem={t} onDismiss={(id) => toast.dismiss(id)} />
      }}
    </Toaster>
  )
}
