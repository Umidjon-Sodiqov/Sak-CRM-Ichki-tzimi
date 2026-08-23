import React from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'
import Modal from './Modal'
import { useI18n } from '../../i18n'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title?: string
  message?: string
  confirmLabel?: string
  loading?: boolean
  variant?: 'danger' | 'warning'
}

export default function ConfirmDialog({
  open, onClose, onConfirm, title, message, confirmLabel, loading, variant = 'danger'
}: ConfirmDialogProps) {
  const { t } = useI18n()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title || t('confirm_delete')}
      size="sm"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={loading}>{t('cancel')}</button>
          <button
            className={variant === 'danger' ? 'btn-danger' : 'btn btn-warning'}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : <Trash2 size={14} />}
            {confirmLabel || t('delete')}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
          variant === 'danger' ? 'bg-danger-50' : 'bg-warning-50'
        }`}>
          <AlertTriangle size={20} className={variant === 'danger' ? 'text-danger-500' : 'text-warning-500'} />
        </div>
        <div>
          <p className="text-sm text-neutral-700">{message || t('delete_warning')}</p>
        </div>
      </div>
    </Modal>
  )
}
