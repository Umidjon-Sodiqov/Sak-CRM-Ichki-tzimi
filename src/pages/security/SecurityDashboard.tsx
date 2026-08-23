import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Shield, Monitor, Clock, CheckCircle, XCircle, Ban, RotateCcw,
  AlertTriangle, Search, RefreshCw, Activity, Users, Key, FileText,
} from 'lucide-react'
import { collection, doc, getDocs, updateDoc, query, orderBy, limit, where } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { format, formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { EmptyState } from '../../components/ui/States'

type DeviceStatus = 'pending' | 'approved' | 'blocked' | 'revoked'

const STATUS_CONFIG: Record<DeviceStatus, { label: string; color: string; icon: React.ElementType }> = {
  pending: { label: 'Kutilmoqda', color: 'bg-warning-50 text-warning-700 border border-warning-200', icon: Clock },
  approved: { label: 'Tasdiqlangan', color: 'bg-success-50 text-success-700 border border-success-200', icon: CheckCircle },
  blocked: { label: 'Bloklangan', color: 'bg-danger-50 text-danger-700 border border-danger-200', icon: Ban },
  revoked: { label: 'Bekor qilingan', color: 'bg-neutral-100 text-neutral-600 border border-neutral-200', icon: XCircle },
}

function StatusBadge({ status }: { status: DeviceStatus }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.blocked
  const Icon = cfg.icon
  return (
    <span className={clsx('inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium', cfg.color)}>
      <Icon size={11} />
      {cfg.label}
    </span>
  )
}

function StatCard({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: number | string; color: string }) {
  return (
    <div className="card p-5 flex items-center gap-4">
      <div className={clsx('w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0', color)}>
        <Icon size={20} className="text-white" />
      </div>
      <div>
        <p className="text-2xl font-bold text-neutral-900">{value}</p>
        <p className="text-xs text-neutral-500 mt-0.5">{label}</p>
      </div>
    </div>
  )
}

// ── Hooks ──────────────────────────────────────────────────────────────
function useDevices(statusFilter: string, search: string) {
  return useQuery({
    queryKey: ['security-devices', statusFilter, search],
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'approved_devices'), limit(200)))
        let data = snap.docs.map(d => ({ id: d.id, ...d.data() } as any))
        if (statusFilter !== 'all') {
          data = data.filter(d => d.status === statusFilter)
        }
        if (search) {
          data = data.filter(d =>
            d.device_name?.toLowerCase().includes(search.toLowerCase()) ||
            d.browser?.toLowerCase().includes(search.toLowerCase()) ||
            d.os?.toLowerCase().includes(search.toLowerCase()) ||
            d.user_email?.toLowerCase().includes(search.toLowerCase())
          )
        }
        return data
      } catch (e) {
        return []
      }
    },
    refetchInterval: 15000,
  })
}

function useSecurityStats() {
  return useQuery({
    queryKey: ['security-stats'],
    queryFn: async () => {
      try {
        const [devicesSnap, profilesSnap] = await Promise.all([
          getDocs(collection(db, 'approved_devices')),
          getDocs(collection(db, 'profiles')),
        ])
        const devices = devicesSnap.docs.map(d => d.data())
        const pending = devices.filter(d => d.status === 'pending').length
        const approved = devices.filter(d => d.status === 'approved').length
        const blocked = devices.filter(d => d.status === 'blocked').length
        const totalUsers = profilesSnap.docs.filter(d => d.data().is_active !== false).length

        return {
          pending,
          approved,
          blocked,
          failedKeys: 0,
          totalUsers: totalUsers || 1,
        }
      } catch (e) {
        return {
          pending: 0,
          approved: 1,
          blocked: 0,
          failedKeys: 0,
          totalUsers: 1,
        }
      }
    },
    refetchInterval: 15000,
  })
}

function useAuditLogs(search: string) {
  return useQuery({
    queryKey: ['security-audit', search],
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'security_audit_logs'), limit(100)))
        let data = snap.docs.map(d => ({ id: d.id, ...d.data() } as any))
        if (search) {
          data = data.filter(l =>
            l.action?.toLowerCase().includes(search.toLowerCase()) ||
            l.user_email?.toLowerCase().includes(search.toLowerCase()) ||
            l.ip_address?.includes(search)
          )
        }
        return data
      } catch (e) {
        return []
      }
    },
  })
}

function useUpdateDeviceStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: DeviceStatus }) => {
      await updateDoc(doc(db, 'approved_devices', id), {
        status,
        updated_at: new Date().toISOString(),
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['security-devices'] })
      qc.invalidateQueries({ queryKey: ['security-stats'] })
    },
  })
}

// ── Devices Tab ────────────────────────────────────────────────────────
function DevicesTab() {
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const { data: devices, isLoading, refetch } = useDevices(statusFilter, search)
  const updateStatus = useUpdateDeviceStatus()

  const handleStatus = async (id: string, status: DeviceStatus, label: string) => {
    try {
      await updateStatus.mutateAsync({ id, status })
      toast.success(`Qurilma ${label}`)
    } catch {
      toast.error('Xatolik yuz berdi')
    }
  }

  const tabs = [
    { value: 'all', label: 'Barchasi' },
    { value: 'pending', label: 'Kutilmoqda' },
    { value: 'approved', label: 'Tasdiqlangan' },
    { value: 'blocked', label: 'Bloklangan' },
    { value: 'revoked', label: 'Bekor qilingan' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            className="input pl-9 text-sm"
            placeholder="Qurilma, foydalanuvchi, OS..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {tabs.map(t => (
            <button
              key={t.value}
              onClick={() => setStatusFilter(t.value)}
              className={clsx(
                'px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors',
                statusFilter === t.value
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'bg-white text-neutral-600 border-neutral-200 hover:border-primary-300'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button className="btn-ghost btn-sm ml-auto" onClick={() => refetch()}>
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-neutral-400">Yuklanmoqda...</div>
        ) : !devices?.length ? (
          <EmptyState icon={<Monitor size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Qurilmalar mavjud emas" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/50">
                  <th className="table-header">Qurilma</th>
                  <th className="table-header">Foydalanuvchi</th>
                  <th className="table-header">IP</th>
                  <th className="table-header">Birinchi kirish</th>
                  <th className="table-header">So'nggi kirish</th>
                  <th className="table-header">Holat</th>
                  <th className="table-header w-40">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {devices.map(device => (
                  <tr key={device.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="table-cell">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center flex-shrink-0">
                          <Monitor size={14} className="text-neutral-500" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-neutral-900">{device.device_name || '—'}</p>
                          <p className="text-xs text-neutral-400">{device.browser} · {device.os}</p>
                        </div>
                      </div>
                    </td>
                    <td className="table-cell text-sm text-neutral-600">{device.user_email || (device.user as any)?.email || '—'}</td>
                    <td className="table-cell font-mono text-xs text-neutral-500">{device.ip_address || '—'}</td>
                    <td className="table-cell text-xs text-neutral-500">
                      {device.first_login_at ? format(new Date(device.first_login_at), 'dd.MM.yy HH:mm') : '—'}
                    </td>
                    <td className="table-cell text-xs text-neutral-500">
                      {device.last_login_at ? formatDistanceToNow(new Date(device.last_login_at), { addSuffix: true }) : '—'}
                    </td>
                    <td className="table-cell">
                      <StatusBadge status={device.status as DeviceStatus} />
                    </td>
                    <td className="table-cell">
                      <div className="flex items-center gap-1">
                        {device.status !== 'approved' && (
                          <button
                            onClick={() => handleStatus(device.id, 'approved', 'tasdiqlandi')}
                            className="px-2 py-1 rounded text-xs bg-success-50 text-success-700 hover:bg-success-100 border border-success-200 transition-colors font-medium"
                            disabled={updateStatus.isPending}
                          >
                            Tasdiqlash
                          </button>
                        )}
                        {device.status !== 'blocked' && (
                          <button
                            onClick={() => handleStatus(device.id, 'blocked', 'bloklandi')}
                            className="px-2 py-1 rounded text-xs bg-danger-50 text-danger-700 hover:bg-danger-100 border border-danger-200 transition-colors font-medium"
                            disabled={updateStatus.isPending}
                          >
                            Bloklash
                          </button>
                        )}
                        {device.status === 'approved' && (
                          <button
                            onClick={() => handleStatus(device.id, 'revoked', 'bekor qilindi')}
                            className="px-2 py-1 rounded text-xs bg-neutral-50 text-neutral-600 hover:bg-neutral-100 border border-neutral-200 transition-colors font-medium"
                            disabled={updateStatus.isPending}
                          >
                            Bekor
                          </button>
                        )}
                      </div>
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

// ── Audit Logs Tab ─────────────────────────────────────────────────────
const ACTION_COLORS: Record<string, string> = {
  access_key_success: 'bg-success-100 text-success-700',
  access_key_failed: 'bg-danger-100 text-danger-700',
  access_key_blocked: 'bg-danger-100 text-danger-700',
  new_device_registered: 'bg-warning-100 text-warning-700',
  device_login: 'bg-primary-100 text-primary-700',
}

const ACTION_LABELS: Record<string, string> = {
  access_key_success: 'Kalit tasdiqlandi',
  access_key_failed: 'Kalit rad etildi',
  access_key_blocked: 'Kalit bloklandi',
  new_device_registered: 'Yangi qurilma',
  device_login: 'Qurilma kirish',
}

function AuditLogsTab() {
  const [search, setSearch] = useState('')
  const { data: logs, isLoading, refetch } = useAuditLogs(search)

  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            className="input pl-9 text-sm"
            placeholder="Amal, foydalanuvchi, IP..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <button className="btn-ghost btn-sm" onClick={() => refetch()}>
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-neutral-400">Yuklanmoqda...</div>
        ) : !logs?.length ? (
          <EmptyState icon={<FileText size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Security jurnali mavjud emas" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/50">
                  <th className="table-header">Vaqt</th>
                  <th className="table-header">Amal</th>
                  <th className="table-header">Foydalanuvchi</th>
                  <th className="table-header">IP manzil</th>
                  <th className="table-header">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {logs.map(log => (
                  <tr key={log.id} className="hover:bg-neutral-50">
                    <td className="table-cell text-xs text-neutral-500 whitespace-nowrap">
                      {log.created_at ? format(new Date(log.created_at), 'dd.MM.yy HH:mm:ss') : '—'}
                    </td>
                    <td className="table-cell">
                      <span className={clsx(
                        'inline-block px-2 py-0.5 rounded text-xs font-medium',
                        ACTION_COLORS[log.action] || 'bg-neutral-100 text-neutral-600'
                      )}>
                        {ACTION_LABELS[log.action] || log.action}
                      </span>
                    </td>
                    <td className="table-cell text-sm text-neutral-600">
                      {log.user_email || (log.user as any)?.email || <span className="text-neutral-400">—</span>}
                    </td>
                    <td className="table-cell font-mono text-xs text-neutral-500">{log.ip_address || '—'}</td>
                    <td className="table-cell">
                      {log.status && (
                        <span className={clsx(
                          'inline-block px-2 py-0.5 rounded text-xs font-medium',
                          log.status === 'success' ? 'bg-success-50 text-success-700' :
                          log.status === 'failed' ? 'bg-danger-50 text-danger-700' :
                          'bg-neutral-100 text-neutral-600'
                        )}>
                          {log.status}
                        </span>
                      )}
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

// ── Access Key Attempts ────────────────────────────────────────────────
function AccessKeyTab() {
  const { data: attempts, isLoading } = useQuery({
    queryKey: ['access-key-attempts'],
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'access_key_attempts'), limit(100)))
        return snap.docs.map(d => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        return []
      }
    },
    refetchInterval: 15000,
  })

  return (
    <div className="card overflow-hidden">
      {isLoading ? (
        <div className="p-8 text-center text-sm text-neutral-400">Yuklanmoqda...</div>
      ) : !attempts?.length ? (
        <EmptyState icon={<Key size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Kirish urinishlari mavjud emas" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-100 bg-neutral-50/50">
                <th className="table-header">Vaqt</th>
                <th className="table-header">IP manzil</th>
                <th className="table-header">Natija</th>
                <th className="table-header">User Agent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-50">
              {attempts.map(a => (
                <tr key={a.id} className="hover:bg-neutral-50">
                  <td className="table-cell text-xs text-neutral-500 whitespace-nowrap">
                    {a.attempted_at ? format(new Date(a.attempted_at), 'dd.MM.yy HH:mm:ss') : '—'}
                  </td>
                  <td className="table-cell font-mono text-xs text-neutral-600">{a.ip_address}</td>
                  <td className="table-cell">
                    <span className={clsx(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium',
                      a.success ? 'bg-success-50 text-success-700' : 'bg-danger-50 text-danger-700'
                    )}>
                      {a.success ? <CheckCircle size={10} /> : <XCircle size={10} />}
                      {a.success ? 'Muvaffaqiyatli' : 'Muvaffaqiyatsiz'}
                    </span>
                  </td>
                  <td className="table-cell text-xs text-neutral-400 max-w-xs truncate">{a.user_agent || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── Main Dashboard ─────────────────────────────────────────────────────
const TABS = [
  { id: 'overview', label: 'Umumiy', icon: Activity },
  { id: 'devices', label: 'Qurilmalar', icon: Monitor },
  { id: 'audit', label: 'Jurnal', icon: FileText },
  { id: 'keys', label: 'Kalit urinishlari', icon: Key },
] as const

type TabId = typeof TABS[number]['id']

export default function SecurityDashboard() {
  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const { data: stats } = useSecurityStats()

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary-600 flex items-center justify-center">
          <Shield size={18} className="text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-neutral-900">Xavfsizlik markazi</h1>
          <p className="text-sm text-neutral-400 mt-0.5">Qurilmalar va kirishlarni boshqarish</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard icon={Users} label="Faol foydalanuvchilar" value={stats?.totalUsers ?? '—'} color="bg-primary-600" />
        <StatCard icon={CheckCircle} label="Tasdiqlangan qurilmalar" value={stats?.approved ?? '—'} color="bg-success-600" />
        <StatCard icon={Clock} label="Kutilmoqda" value={stats?.pending ?? '—'} color="bg-warning-500" />
        <StatCard icon={Ban} label="Bloklangan" value={stats?.blocked ?? '—'} color="bg-danger-600" />
        <StatCard icon={AlertTriangle} label="Bugungi muvaffaqiyatsiz kalit" value={stats?.failedKeys ?? '—'} color="bg-neutral-700" />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-neutral-200 pb-0">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={clsx(
              'flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-lg border-b-2 transition-colors -mb-px',
              activeTab === tab.id
                ? 'border-primary-600 text-primary-700 bg-primary-50'
                : 'border-transparent text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50'
            )}
          >
            <tab.icon size={15} />
            {tab.label}
            {tab.id === 'devices' && (stats?.pending ?? 0) > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-xs bg-warning-500 text-white font-bold">
                {stats!.pending}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Pending devices */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
              <h2 className="text-sm font-semibold text-neutral-800">Tasdiqlash kutilmoqda</h2>
              <button onClick={() => setActiveTab('devices')} className="text-xs text-primary-600 hover:text-primary-700 font-medium">Barchasi →</button>
            </div>
            <PendingDevicesList onApprove={() => setActiveTab('devices')} />
          </div>

          {/* Recent audit events */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
              <h2 className="text-sm font-semibold text-neutral-800">So'nggi xavfsizlik hodisalari</h2>
              <button onClick={() => setActiveTab('audit')} className="text-xs text-primary-600 hover:text-primary-700 font-medium">Barchasi →</button>
            </div>
            <RecentAuditEvents />
          </div>
        </div>
      )}
      {activeTab === 'devices' && <DevicesTab />}
      {activeTab === 'audit' && <AuditLogsTab />}
      {activeTab === 'keys' && <AccessKeyTab />}
    </div>
  )
}

// ── Small sub-components for Overview ─────────────────────────────────
function PendingDevicesList({ onApprove }: { onApprove: () => void }) {
  const { data: devices, isLoading } = useQuery({
    queryKey: ['pending-devices-overview'],
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'approved_devices'), where('status', '==', 'pending'), limit(5)))
        return snap.docs.map(d => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        return []
      }
    },
    refetchInterval: 15000,
  })

  const updateStatus = useUpdateDeviceStatus()
  const qc = useQueryClient()

  const approve = async (id: string) => {
    try {
      await updateStatus.mutateAsync({ id, status: 'approved' })
      qc.invalidateQueries({ queryKey: ['pending-devices-overview'] })
      toast.success('Qurilma tasdiqlandi')
    } catch {
      toast.error('Xatolik')
    }
  }

  if (isLoading) return <div className="p-6 text-center text-sm text-neutral-400">Yuklanmoqda...</div>
  if (!devices?.length) return <EmptyState icon={<Monitor size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Kutilayotgan qurilmalar mavjud emas" />

  return (
    <div className="divide-y divide-neutral-50">
      {devices.map(d => (
        <div key={d.id} className="flex items-center gap-3 px-5 py-3.5">
          <div className="w-8 h-8 rounded-lg bg-warning-50 flex items-center justify-center flex-shrink-0">
            <Monitor size={14} className="text-warning-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-neutral-800 truncate">{d.device_name}</p>
            <p className="text-xs text-neutral-400">{d.user_email || (d.user as any)?.email}</p>
          </div>
          <button
            onClick={() => approve(d.id)}
            className="px-2.5 py-1 rounded-lg text-xs bg-success-50 text-success-700 hover:bg-success-100 border border-success-200 font-medium transition-colors"
          >
            Tasdiqlash
          </button>
        </div>
      ))}
    </div>
  )
}

function RecentAuditEvents() {
  const { data: logs, isLoading } = useQuery({
    queryKey: ['recent-audit-overview'],
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'security_audit_logs'), limit(8)))
        return snap.docs.map(d => ({ id: d.id, ...d.data() } as any))
      } catch (e) {
        return []
      }
    },
    refetchInterval: 15000,
  })

  if (isLoading) return <div className="p-6 text-center text-sm text-neutral-400">Yuklanmoqda...</div>
  if (!logs?.length) return <EmptyState icon={<Activity size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Xavfsizlik hodisalari mavjud emas" />

  return (
    <div className="divide-y divide-neutral-50">
      {logs.map(log => (
        <div key={log.id} className="flex items-center justify-between px-5 py-3">
          <div>
            <p className="text-xs font-medium text-neutral-800">{ACTION_LABELS[log.action] || log.action}</p>
            <p className="text-xs text-neutral-400 mt-0.5">{log.user_email || (log.user as any)?.email || 'Sistema'} · {log.ip_address || '—'}</p>
          </div>
          <span className="text-xs text-neutral-400">{log.created_at ? formatDistanceToNow(new Date(log.created_at), { addSuffix: true }) : '—'}</span>
        </div>
      ))}
    </div>
  )
}
