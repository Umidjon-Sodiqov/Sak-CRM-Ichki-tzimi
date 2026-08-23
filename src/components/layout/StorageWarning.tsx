import { AlertTriangle, HardDrive } from 'lucide-react'
import { formatBytes, useStorageUsage } from '../../hooks/useStorageUsage'

export default function StorageWarning() {
  const { data } = useStorageUsage()

  if (!data?.isLow) return null

  return (
    <div className="mx-4 mt-3 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-warning-100 flex items-center justify-center flex-shrink-0">
          <AlertTriangle size={17} className="text-warning-600" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-warning-800">Supabase xotirasi kamaymoqda</p>
          <p className="text-xs text-warning-700 mt-0.5">
            Database va storage uchun taxminan {formatBytes(data.remainingBytes)} joy qoldi.
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-warning-700">
          <HardDrive size={14} />
          {data.usedPercent.toFixed(0)}% band
        </div>
      </div>
    </div>
  )
}
