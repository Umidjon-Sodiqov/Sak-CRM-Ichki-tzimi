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

const SAFE_DATA_MIME_PREFIXES = [
  'data:image/png;',
  'data:image/jpeg;',
  'data:image/jpg;',
  'data:image/webp;',
  'data:image/gif;',
  'data:application/pdf;',
]

export function isSafeFileUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false
  const trimmed = rawUrl.trim()
  const lower = trimmed.toLowerCase()
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('blob:')) {
    return true
  }
  if (lower.startsWith('data:')) {
    return SAFE_DATA_MIME_PREFIXES.some((prefix) => lower.startsWith(prefix))
  }
  return false
}

export async function getFileAccessUrl(_bucket: StorageBucket, storagePath: string | null, fallbackUrl?: string | null) {
  if (isSafeFileUrl(storagePath)) {
    return storagePath!.trim()
  }
  if (isSafeFileUrl(fallbackUrl)) {
    return fallbackUrl!.trim()
  }
  return ''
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
  a.download = sanitizeFileName(fileName || 'document')
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  a.click()
}
