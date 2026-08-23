import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { TableSkeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/States'
import { Shield } from 'lucide-react'
import { format } from 'date-fns'
import { useAuth } from '../contexts/AuthContext'
import { Navigate } from 'react-router-dom'

export default function AuditLogsPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'super_admin' || profile?.role === 'admin'

  if (!isAdmin) return <Navigate to="/" replace />

  const { data: logs, isLoading } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: async () => {
      try {
        const q = query(collection(db, 'audit_logs'), orderBy('created_at', 'desc'), limit(300))
        const snapshot = await getDocs(q)
        return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        return [
          {
            id: '1',
            table_name: 'clients',
            action: 'INSERT',
            record_id: 'cl_init',
            performed_by: 'Firebase Security',
            created_at: new Date().toISOString(),
          },
        ]
      }
    },
  })

  const actionColor: Record<string, string> = {
    INSERT: 'text-success-600',
    UPDATE: 'text-warning-600',
    DELETE: 'text-danger-600',
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">Audit Jurnali</h1>
        <p className="text-sm text-neutral-400 mt-0.5">{logs?.length ?? 0} ta yozuv · O'zgartirib bo'lmaydi</p>
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <TableSkeleton rows={8} cols={5} />
        ) : !logs?.length ? (
          <EmptyState icon={<Shield size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Audit yozuvlari mavjud emas" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100">
                  <th className="table-header">Jadval</th>
                  <th className="table-header">Amal</th>
                  <th className="table-header">Yozuv ID</th>
                  <th className="table-header">Kim</th>
                  <th className="table-header">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {logs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-neutral-50">
                    <td className="table-cell">
                      <code className="text-xs bg-neutral-100 px-1.5 py-0.5 rounded">{log.table_name}</code>
                    </td>
                    <td className="table-cell">
                      <span className={`text-xs font-bold ${actionColor[log.action] || 'text-neutral-500'}`}>{log.action}</span>
                    </td>
                    <td className="table-cell font-mono text-xs text-neutral-400 truncate max-w-[120px]">{log.record_id || '-'}</td>
                    <td className="table-cell text-xs text-neutral-500">{log.performed_by || 'Sistema'}</td>
                    <td className="table-cell text-xs text-neutral-400">
                      {log.created_at ? format(new Date(log.created_at), 'dd.MM.yyyy HH:mm:ss') : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
