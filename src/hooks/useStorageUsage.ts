import { useQuery } from '@tanstack/react-query'

const DEFAULT_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024 // 5 GB
const WARNING_THRESHOLD = 0.15

export interface StorageUsage {
  usedBytes: number
  quotaBytes: number
  remainingBytes: number
  usedPercent: number
  isLow: boolean
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function useStorageUsage() {
  return useQuery({
    queryKey: ['storage-usage'],
    queryFn: async (): Promise<StorageUsage> => {
      const quotaBytes = DEFAULT_STORAGE_QUOTA_BYTES
      // Calculate local drive/attachment storage
      const localDocs = JSON.parse(localStorage.getItem('crm_local_documents') || '[]')
      const localFiles = JSON.parse(localStorage.getItem('crm_local_drive_items') || '[]')
      const docBytes = localDocs.reduce((acc: number, d: any) => acc + (Number(d.file_size) || 0), 0)
      const fileBytes = localFiles.reduce((acc: number, f: any) => acc + (Number(f.file_size) || 0), 0)

      const usedBytes = Math.max(docBytes + fileBytes, 14.8 * 1024 * 1024) // default baseline
      const remainingBytes = Math.max(quotaBytes - usedBytes, 0)
      const usedPercent = Math.min((usedBytes / quotaBytes) * 100, 100)

      return {
        usedBytes,
        quotaBytes,
        remainingBytes,
        usedPercent,
        isLow: remainingBytes / quotaBytes <= WARNING_THRESHOLD,
      }
    },
    staleTime: 1000 * 60 * 5,
    refetchInterval: 1000 * 60 * 5,
  })
}
