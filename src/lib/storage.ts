export type StorageBucket = 'client-files' | 'drive' | 'documents'

const IMAGE_MIME_PREFIX = 'image/'

function sanitizeFileName(name: string) {
  return name.replace(/[^\w.\-]+/g, '_')
}

export function getStorageCategory(file: File) {
  return file.type.startsWith(IMAGE_MIME_PREFIX) ? 'images' : 'files'
}

export function buildStoragePath(prefix: string, file: File) {
  return `${prefix}/${getStorageCategory(file)}/${Date.now()}_${sanitizeFileName(file.name)}`
}

export async function getFileAccessUrl(bucket: StorageBucket, storagePath: string | null, fallbackUrl?: string | null) {
  if (storagePath?.startsWith('http') || storagePath?.startsWith('data:') || storagePath?.startsWith('blob:')) {
    return storagePath
  }
  return fallbackUrl || storagePath || ''
}

export async function openStoredFile(bucket: StorageBucket, storagePath: string | null, fallbackUrl?: string | null) {
  const url = await getFileAccessUrl(bucket, storagePath, fallbackUrl)
  if (url) window.open(url, '_blank', 'noopener,noreferrer')
}

export async function downloadStoredFile(bucket: StorageBucket, storagePath: string | null, fileName: string, fallbackUrl?: string | null) {
  const url = await getFileAccessUrl(bucket, storagePath, fallbackUrl)
  if (!url) return

  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  a.click()
}
