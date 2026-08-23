import React from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      {icon && (
        <div className="w-14 h-14 rounded-full bg-neutral-100 flex items-center justify-center mb-4 text-neutral-400">
          {icon}
        </div>
      )}
      <p className="text-base font-semibold text-neutral-700 mb-1">{title}</p>
      {description && <p className="text-sm text-neutral-400 max-w-xs mb-4">{description}</p>}
      {action}
    </div>
  )
}

interface ErrorStateProps {
  message: string
  onRetry?: () => void
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="w-14 h-14 rounded-full bg-danger-50 flex items-center justify-center mb-4">
        <AlertCircle size={24} className="text-danger-500" />
      </div>
      <p className="text-base font-semibold text-neutral-700 mb-1">Xatolik yuz berdi</p>
      <p className="text-sm text-neutral-400 max-w-xs mb-4">{message}</p>
      {onRetry && (
        <button className="btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} />
          Qayta urinish
        </button>
      )}
    </div>
  )
}
