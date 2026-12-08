import { useClientAuth } from '../../contexts/ClientAuthContext'
import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { safeFormatDate } from '../../lib/dateUtils'
import { FolderOpen, Download, ExternalLink } from 'lucide-react'
import { TableSkeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/States'
import { downloadStoredFile, openStoredFile } from '../../lib/storage'

function getFileIcon(mimeType: string | null) {
  if (!mimeType) return '📄'
  if (mimeType.startsWith('image/')) return '🖼️'
  if (mimeType === 'application/pdf') return '📕'
  if (mimeType.includes('word')) return '📝'
  if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return '📊'
  return '📄'
}

function formatFileSize(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function ClientFilesPage() {
  const { clientUser } = useClientAuth()

  const { data: attachments, isLoading } = useQuery({
    queryKey: ['client-portal-attachments', clientUser?.client_id],
    queryFn: async () => {
      if (!clientUser?.client_id) return []
      try {
        const snap = await getDocs(query(collection(db, 'client_attachments'), where('client_id', '==', clientUser.client_id)))
        return snap.docs.map((d) => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        return JSON.parse(localStorage.getItem(`crm_attachments_${clientUser.client_id}`) || '[]')
      }
    },
    enabled: !!clientUser?.client_id,
  })

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-neutral-900">Fayllar</h1>

      {/* Info */}
      <div className="card p-4 bg-primary-50 border-primary-100">
        <p className="text-sm text-primary-700">
          Bu yerda sizga biriktirilgan fayllar va hujjatlar ko'rsatilgan. Faylni yuklab olish uchun uni bosing.
        </p>
      </div>

      {/* Files list */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100">
          <h2 className="text-sm font-semibold text-neutral-800">Biriktirilgan fayllar ({attachments?.length ?? 0})</h2>
        </div>
        {isLoading ? (
          <TableSkeleton rows={5} cols={4} />
        ) : !attachments?.length ? (
          <EmptyState icon={<FolderOpen size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Sizga biriktirilgan fayllar mavjud emas" />
        ) : (
          <div className="divide-y divide-neutral-50">
            {attachments.map((att: any) => (
              <div key={att.id} className="flex items-center gap-4 px-5 py-4 hover:bg-neutral-50 transition-colors group">
                <span className="text-2xl flex-shrink-0">{getFileIcon(att.file_type)}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-800 truncate">{att.file_name}</p>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {safeFormatDate(att.created_at, 'dd.MM.yyyy', '-')} · {formatFileSize(att.file_size)}
                  </p>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => openStoredFile('client-files', att.storage_path, att.file_url)}
                    className="p-2 rounded-lg hover:bg-white text-neutral-400 hover:text-primary-500 transition-colors"
                    title="Yangi oynada ochish"
                  >
                    <ExternalLink size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadStoredFile('client-files', att.storage_path, att.file_name, att.file_url)}
                    className="p-2 rounded-lg hover:bg-white text-neutral-400 hover:text-primary-500 transition-colors"
                    title="Yuklab olish"
                  >
                    <Download size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
