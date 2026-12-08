import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts'
import {
  X, Phone, Mail, Calendar, Layers, TrendingUp, FileText,
  Wallet, Copy, Check, Eye, EyeOff, Edit2, Key, Ban, CheckCircle2, Trash2,
  ArrowUpRight, UserPlus, CreditCard, Sparkles, Clock, Download, CheckCircle
} from 'lucide-react'
import { format, subDays } from 'date-fns'
import { db } from '../../lib/firebase'
import { formatUzbekCurrency } from '../../lib/services'
import { calculateClientFinancials } from '../../lib/commission'
import { useManagerPayouts } from '../../hooks/useManagerPayouts'
import {
  ROLE_LABELS,
  toSafeDate,
  type ManagerRowData,
} from './managerTypes'
import type { Profile } from '../../types'
import toast from 'react-hot-toast'
import clsx from 'clsx'

type DrawerTab = 'umumiy' | 'statistika' | 'arizalar' | 'amallar'

interface ManagerDetailDrawerProps {
  manager: ManagerRowData | null
  variant?: 'docked' | 'overlay'
  onClose: () => void
  isSuperAdmin: boolean
  currentUserId?: string
  onOpenFinancialReport: (managerId: string) => void
  onEdit: (profile: Profile) => void
  onChangePassword: (profile: Profile) => void
  onToggleBlock: (profile: Profile) => void
  onDelete: (profile: Profile) => void
  onCopyCredentials: (email: string, pass: string, name: string, id: string) => void
}

export default function ManagerDetailDrawer({
  manager,
  variant = 'overlay',
  onClose,
  isSuperAdmin,
  currentUserId,
  onOpenFinancialReport,
  onEdit,
  onChangePassword,
  onToggleBlock,
  onDelete,
  onCopyCredentials,
}: ManagerDetailDrawerProps) {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<DrawerTab>('umumiy')
  const [showPass, setShowPass] = useState(false)
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null)
  const [appSearch, setAppSearch] = useState('')
  const { payouts = [], getManagerPayoutStats } = useManagerPayouts()

  useEffect(() => {
    setActiveTab('umumiy')
    setShowPass(false)
    setAppSearch('')
  }, [manager?.profile.id])

  useEffect(() => {
    if (!manager || variant !== 'overlay') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [manager, variant, onClose])

  const { data: activityLogs = [] } = useQuery({
    queryKey: ['manager-activity-logs', manager?.profile.id],
    enabled: !!manager?.profile.id,
    staleTime: 30_000,
    queryFn: async () => {
      try {
        const q = query(collection(db, 'activity_logs'), orderBy('created_at', 'desc'), limit(150))
        const snap = await getDocs(q)
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
      } catch {
        return []
      }
    },
  })

  const sevenDayData = useMemo(() => {
    if (!manager) return []
    const buckets = new Map<string, { revenue: number; commission: number; count: number }>()
    for (let i = 6; i >= 0; i--) {
      const key = format(subDays(new Date(), i), 'yyyy-MM-dd')
      buckets.set(key, { revenue: 0, commission: 0, count: 0 })
    }

    manager.stats.clients.forEach((c) => {
      const dt = toSafeDate(c.created_at)
      if (!dt) return
      const key = format(dt, 'yyyy-MM-dd')
      const bucket = buckets.get(key)
      if (!bucket) return
      const fin = calculateClientFinancials(c)
      bucket.revenue += fin.revenue
      bucket.commission += fin.commission
      bucket.count += 1
    })

    return Array.from(buckets.entries()).map(([dateKey, vals]) => {
      const dt = new Date(`${dateKey}T12:00:00`)
      return {
        dateKey,
        label: format(dt, 'dd.MM'),
        fullDate: format(dt, 'dd.MM.yyyy'),
        revenue: vals.revenue,
        commission: vals.commission,
        count: vals.count,
      }
    })
  }, [manager])

  const sevenDayGrowth = useMemo(() => {
    if (sevenDayData.length < 7) return 0
    const firstHalf = sevenDayData.slice(0, 3).reduce((s, d) => s + d.revenue, 0)
    const secondHalf = sevenDayData.slice(3).reduce((s, d) => s + d.revenue, 0)
    if (firstHalf === 0) return secondHalf > 0 ? 100 : 0
    return Math.round(((secondHalf - firstHalf) / firstHalf) * 100)
  }, [sevenDayData])

  const payoutStats = useMemo(() => {
    if (!manager) return { managerPayouts: [], totalPaid: 0, unpaidBalance: 0, payoutCount: 0 }
    return getManagerPayoutStats(manager.profile.id, manager.stats.totalCommission)
  }, [manager, getManagerPayoutStats])

  const recentActivity = useMemo(() => {
    if (!manager) return []
    const items: {
      id: string
      type: 'application' | 'payment' | 'customer' | 'payout' | 'system'
      title: string
      subtitle: string
      timestamp: string
    }[] = []

    manager.stats.clients.slice(0, 15).forEach((c) => {
      const clientFullName = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Mijoz'
      if (c.created_at) {
        items.push({
          id: `app-${c.id}`,
          type: 'application',
          title: 'Yangi ariza qabul qilindi',
          subtitle: `${clientFullName} · ${formatUzbekCurrency(Number(c.service_price || c.amount || 0))}`,
          timestamp: c.created_at,
        })
      }
      if (c.cashier_confirmed_at || c.payment_status === 'paid') {
        items.push({
          id: `pay-${c.id}`,
          type: 'payment',
          title: "To'lov tasdiqlandi",
          subtitle: `${clientFullName} · +${formatUzbekCurrency(c.calculatedCommission)}`,
          timestamp: c.cashier_confirmed_at || c.updated_at || c.created_at,
        })
      }
    })

    payouts
      .filter((p) => p.manager_id === manager.profile.id)
      .slice(0, 5)
      .forEach((p) => {
        items.push({
          id: `po-${p.id}`,
          type: 'payout',
          title: `Kassadan to'lov: ${formatUzbekCurrency(p.amount)}`,
          subtitle: `#${p.receipt_number} · ${p.created_by_name || 'Kassir'}`,
          timestamp: p.created_at,
        })
      })

    activityLogs
      .filter(
        (l: any) =>
          l.entity_id === manager.profile.id ||
          l.user_id === manager.profile.id ||
          (manager.profile.full_name &&
            typeof l.description === 'string' &&
            l.description.toLowerCase().includes(manager.profile.full_name.toLowerCase()))
      )
      .slice(0, 5)
      .forEach((l: any) => {
        items.push({
          id: `log-${l.id}`,
          type: 'system',
          title: l.description || `${l.action} (${l.entity_type})`,
          subtitle: 'Tizim jurnali',
          timestamp: l.created_at,
        })
      })

    if (manager.profile.created_at) {
      items.push({
        id: `reg-${manager.profile.id}`,
        type: 'customer',
        title: "Mijoz/xodim ro'yxatga olindi",
        subtitle: manager.profile.full_name,
        timestamp: manager.profile.created_at,
      })
    }

    return items
      .map((item) => ({ item, dt: toSafeDate(item.timestamp) }))
      .filter((entry): entry is { item: (typeof items)[number]; dt: Date } => entry.dt !== null)
      .sort((a, b) => b.dt.getTime() - a.dt.getTime())
      .slice(0, 5)
      .map((entry) => entry.item)
  }, [manager, payouts, activityLogs])

  const filteredApplications = useMemo(() => {
    if (!manager) return []
    const q = appSearch.trim().toLowerCase()
    if (!q) return manager.stats.clients
    return manager.stats.clients.filter(
      (c) =>
        `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.service_type?.toLowerCase().includes(q)
    )
  }, [manager, appSearch])

  if (!manager) return null

  const { profile, stats, statusCategory, commissionRate, displayEmail, displayPassword } = manager
  const isCurrent = profile.id === currentUserId

  const copySingle = (field: 'phone' | 'email', val: string) => {
    navigator.clipboard.writeText(val)
    setCopiedField(field)
    toast.success('Nusxalandi')
    setTimeout(() => setCopiedField(null), 1800)
  }

  const handleExportCsv = () => {
    if (stats.dailyBreakdown.length === 0) {
      toast.error("Eksport qilish uchun ma'lumot yo'q")
      return
    }
    const headers = ['Sana', 'Arizalar', 'Kirim', 'Chiqim', 'Sof Foyda', 'Ulush 40%']
    const csvRows = stats.dailyBreakdown.map((d) => [
      d.date,
      d.clientCount,
      d.revenue,
      d.cost,
      d.netProfit,
      d.commission,
    ])
    const csv = '\uFEFF' + [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${profile.full_name.replace(/\s+/g, '_')}_hisobot.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success('Hisobot CSV formatda yuklab olindi')
  }

  const panelBody = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0D1527]">
      {/* Purple Gradient Profile Header Banner matching reference */}
      <div className="relative bg-gradient-to-br from-[#6D5DF6] via-[#635BFF] to-[#7C69EF] px-5 pt-5 pb-5 text-white shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors"
          aria-label="Yopish"
          title="Panelni yopish"
        >
          <X size={16} />
        </button>

        <div className="flex items-center gap-3.5 pr-6">
          <div className="w-14 h-14 rounded-full bg-white/20 ring-4 ring-white/25 flex items-center justify-center text-xl font-extrabold text-white shrink-0 shadow-md">
            {profile.full_name?.charAt(0)?.toUpperCase() || '?'}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold text-white tracking-tight truncate">
                {profile.full_name}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-white/20 text-white text-[10.5px] font-semibold">
                {profile.role === 'super_admin' ? 'Super' : ROLE_LABELS[profile.role] || profile.role}
              </span>
            </div>

            <p className="text-[11.5px] text-indigo-100/90 mt-0.5 truncate">
              {ROLE_LABELS[profile.role] || 'Menejer'} • ID: {profile.id.slice(0, 8)}
            </p>

            <div className="mt-2">
              <span
                className={clsx(
                  'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
                  statusCategory === 'active'
                    ? 'bg-emerald-400/25 text-emerald-50 border border-emerald-300/30'
                    : statusCategory === 'pending'
                    ? 'bg-amber-400/25 text-amber-50 border border-amber-300/30'
                    : 'bg-rose-400/25 text-rose-50 border border-rose-300/30'
                )}
              >
                <span
                  className={clsx(
                    'w-1.5 h-1.5 rounded-full',
                    statusCategory === 'active'
                      ? 'bg-[#34D399]'
                      : statusCategory === 'pending'
                      ? 'bg-amber-300'
                      : 'bg-rose-300'
                  )}
                />
                {statusCategory === 'active'
                  ? 'Faol'
                  : statusCategory === 'pending'
                  ? 'Kutilayotgan'
                  : 'Bloklangan'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="px-4 pt-3 pb-2.5 border-b border-[#F0F2F8] dark:border-slate-800 shrink-0">
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { key: 'umumiy', label: 'Umumiy' },
              { key: 'statistika', label: 'Statistika' },
              { key: 'arizalar', label: 'Arizalar' },
              { key: 'amallar', label: 'Amallar' },
            ] as { key: DrawerTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={clsx(
                'py-1.5 px-2 rounded-lg text-xs font-semibold transition-all text-center',
                activeTab === tab.key
                  ? 'bg-[#635BFF] text-white shadow-sm'
                  : 'text-[#78819B] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white hover:bg-[#F4F6FC] dark:hover:bg-slate-800'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {activeTab === 'umumiy' && (
          <>
            {/* Contact Info Rows */}
            <div className="divide-y divide-[#F0F2F8] dark:divide-slate-800/80 text-xs">
              <div className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Phone size={14} className="text-[#78819B] shrink-0" />
                  <span className="font-semibold text-[#151A35] dark:text-white tabular-nums truncate">
                    {profile.phone || 'Telefon kiritilmagan'}
                  </span>
                </div>
                {profile.phone && (
                  <button
                    type="button"
                    onClick={() => copySingle('phone', profile.phone || '')}
                    className="p-1 rounded text-[#78819B] hover:text-[#635BFF]"
                    title="Nusxalash"
                  >
                    {copiedField === 'phone' ? <Check size={13} className="text-[#10B981]" /> : <Copy size={13} />}
                  </button>
                )}
              </div>

              <div className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail size={14} className="text-[#78819B] shrink-0" />
                  <span className="font-semibold text-[#151A35] dark:text-white truncate">
                    {displayEmail}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copySingle('email', displayEmail)}
                  className="p-1 rounded text-[#78819B] hover:text-[#635BFF]"
                  title="Nusxalash"
                >
                  {copiedField === 'email' ? <Check size={13} className="text-[#10B981]" /> : <Copy size={13} />}
                </button>
              </div>

              <div className="py-2 flex items-center gap-2.5">
                <Calendar size={14} className="text-[#78819B] shrink-0" />
                <span className="text-[#78819B]">Ishga qabul:</span>
                <span className="font-semibold text-[#151A35] dark:text-white tabular-nums">
                  {(() => {
                    const dt = toSafeDate(profile.created_at)
                    return dt ? format(dt, 'dd MMM yyyy') : '—'
                  })()}
                </span>
              </div>

              <div className="py-2 flex items-center gap-2.5">
                <Layers size={14} className="text-[#78819B] shrink-0" />
                <span className="text-[#78819B]">Ulush:</span>
                <span className="font-bold text-[#151A35] dark:text-white tabular-nums">
                  {commissionRate}%
                </span>
              </div>
            </div>

            {/* 2x2 Compact Stat Cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-xl bg-[#F8F9FD] dark:bg-slate-900/70 border border-[#E7EAF3] dark:border-slate-800 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100/80 dark:bg-emerald-500/15 text-[#10B981] flex items-center justify-center shrink-0">
                  <TrendingUp size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[#78819B] block truncate">Bugungi tushum</span>
                  <span className="text-xs font-extrabold text-[#151A35] dark:text-white tabular-nums truncate block">
                    {formatUzbekCurrency(stats.todayRevenue)}
                  </span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#F8F9FD] dark:bg-slate-900/70 border border-[#E7EAF3] dark:border-slate-800 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#EEF0FF] dark:bg-[#635BFF]/15 text-[#635BFF] flex items-center justify-center shrink-0">
                  <Layers size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[#78819B] block truncate">Oylik tushum</span>
                  <span className="text-xs font-extrabold text-[#151A35] dark:text-white tabular-nums truncate block">
                    {formatUzbekCurrency(stats.currentMonthRevenue)}
                  </span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#F8F9FD] dark:bg-slate-900/70 border border-[#E7EAF3] dark:border-slate-800 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-violet-100/80 dark:bg-violet-500/15 text-[#7C3AED] flex items-center justify-center shrink-0">
                  <FileText size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[#78819B] block truncate">Jami ariza</span>
                  <span className="text-xs font-extrabold text-[#151A35] dark:text-white tabular-nums truncate block">
                    {stats.totalClientsCount} ta
                  </span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#F8F9FD] dark:bg-slate-900/70 border border-[#E7EAF3] dark:border-slate-800 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100/80 dark:bg-emerald-500/15 text-[#10B981] flex items-center justify-center shrink-0">
                  <Wallet size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[#78819B] block truncate">Menejer ulushi</span>
                  <span className="text-xs font-extrabold text-[#151A35] dark:text-white tabular-nums truncate block">
                    {formatUzbekCurrency(stats.totalCommission)}
                  </span>
                </div>
              </div>
            </div>

            {/* Compact 7-Day Revenue Line Chart */}
            <div className="p-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-[#F9FAFD] dark:bg-slate-900/50">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold text-[#151A35] dark:text-white">
                  So'nggi 7 kunlik tushum
                </span>
                <span
                  className={clsx(
                    'text-[10.5px] font-bold px-1.5 py-0.5 rounded tabular-nums',
                    sevenDayGrowth >= 0
                      ? 'bg-emerald-50 text-[#10B981]'
                      : 'bg-rose-50 text-[#F43F5E]'
                  )}
                >
                  {sevenDayGrowth >= 0 ? '+' : ''}
                  {sevenDayGrowth}%
                </span>
              </div>
              <div className="h-[88px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sevenDayData} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="drawerMiniGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#635BFF" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="#8B5CF6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#78819B', fontSize: 9.5 }}
                      interval={1}
                    />
                    <YAxis hide />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const d = payload[0].payload
                        return (
                          <div className="bg-[#151A35] text-white px-2.5 py-1.5 rounded-lg shadow-lg text-[11px]">
                            <p className="font-semibold text-indigo-200">{d.fullDate}</p>
                            <p className="tabular-nums font-bold">{formatUzbekCurrency(d.revenue)}</p>
                          </div>
                        )
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#635BFF"
                      strokeWidth={2}
                      fill="url(#drawerMiniGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* So'nggi faoliyat */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-bold text-[#151A35] dark:text-white">
                  So'nggi faoliyat
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('arizalar')}
                  className="text-[11px] font-semibold text-[#635BFF] hover:underline flex items-center gap-0.5"
                >
                  <span>Barchasini ko'rish</span>
                  <span>→</span>
                </button>
              </div>

              {recentActivity.length === 0 ? (
                <div className="py-4 text-center text-xs text-[#78819B]">
                  Hozircha faoliyat yozuvlari yo'q
                </div>
              ) : (
                <div className="space-y-2">
                  {recentActivity.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-start justify-between gap-2.5 py-1.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={clsx(
                            'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
                            act.type === 'application' && 'bg-emerald-50 text-[#10B981]',
                            act.type === 'payment' && 'bg-[#EEF0FF] text-[#635BFF]',
                            act.type === 'payout' && 'bg-amber-50 text-[#F59E0B]',
                            act.type === 'customer' && 'bg-violet-50 text-[#8B5CF6]',
                            act.type === 'system' && 'bg-slate-100 text-slate-600'
                          )}
                        >
                          {act.type === 'application' && <CheckCircle size={14} />}
                          {act.type === 'payment' && <CreditCard size={14} />}
                          {act.type === 'payout' && <Wallet size={14} />}
                          {act.type === 'customer' && <UserPlus size={14} />}
                          {act.type === 'system' && <Clock size={14} />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#151A35] dark:text-white truncate">
                            {act.title}
                          </p>
                          <p className="text-[11px] text-[#78819B] dark:text-slate-400 truncate">
                            {act.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10.5px] font-medium text-[#78819B] whitespace-nowrap tabular-nums">
                        {(() => {
                          const dt = toSafeDate(act.timestamp)
                          return dt ? format(dt, 'HH:mm') : '—'
                        })()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'statistika' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl p-4 bg-[#10152D] text-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-indigo-200 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-[#10B981]" />
                  <span>40% Ulush va Kassa balansi</span>
                </span>
                <button
                  type="button"
                  onClick={() => onOpenFinancialReport(profile.id)}
                  className="px-2.5 py-1 rounded-lg bg-[#635BFF] hover:bg-[#5249F5] text-white text-[10.5px] font-bold"
                >
                  To'liq hisobot
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="p-2 rounded-xl bg-white/[0.06]">
                  <span className="text-[10px] text-slate-400 block">Jami ulush</span>
                  <span className="font-bold text-white tabular-nums">
                    {formatUzbekCurrency(stats.totalCommission)}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white/[0.06]">
                  <span className="text-[10px] text-slate-400 block">To'langan</span>
                  <span className="font-bold text-[#10B981] tabular-nums">
                    {formatUzbekCurrency(payoutStats.totalPaid)}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white/[0.06]">
                  <span className="text-[10px] text-slate-400 block">Qoldiq</span>
                  <span className="font-bold text-[#F59E0B] tabular-nums">
                    {formatUzbekCurrency(payoutStats.unpaidBalance)}
                  </span>
                </div>
              </div>
            </div>

            {stats.monthlyBreakdown.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-[#E7EAF3] text-center text-xs text-[#78819B]">
                Oylik statistika hali shakllanmagan
              </div>
            ) : (
              stats.monthlyBreakdown.map((m) => (
                <div
                  key={m.monthKey}
                  className="p-3.5 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-[#F9FAFD] dark:bg-slate-900/50 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-[#151A35] dark:text-white">{m.monthName}</p>
                      <p className="text-[10.5px] text-[#78819B]">
                        {m.workingDaysCount} ish kuni · {m.clientCount} ta ariza
                      </p>
                    </div>
                    <span className="text-xs font-extrabold text-[#10B981] tabular-nums">
                      +{formatUzbekCurrency(m.commission)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'arizalar' && (
          <div className="space-y-2.5">
            <input
              type="text"
              value={appSearch}
              onChange={(e) => setAppSearch(e.target.value)}
              placeholder="Mijoz yoki xizmat bo'yicha qidirish..."
              className="w-full h-9 px-3 rounded-xl border border-[#E7EAF3] dark:border-slate-700 bg-[#F4F6FC] dark:bg-slate-900 text-xs text-[#151A35] dark:text-white focus:outline-none focus:border-[#635BFF]"
            />

            {filteredApplications.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-[#E7EAF3] text-center text-xs text-[#78819B]">
                Biriktirilgan arizalar topilmadi
              </div>
            ) : (
              <div className="space-y-2">
                {filteredApplications.slice(0, 30).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/clients/${c.id}`)}
                    className="w-full text-left p-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-[#F9FAFD] dark:bg-slate-900/50 hover:border-[#635BFF]/40 transition-all flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#151A35] dark:text-white truncate">
                        {c.first_name} {c.last_name || ''}
                      </p>
                      <p className="text-[10.5px] text-[#78819B] truncate">
                        {c.service_type || 'Xizmat'} {c.phone ? `· ${c.phone}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-[#151A35] dark:text-white tabular-nums">
                        {formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                      </p>
                      <p className="text-[10px] font-semibold text-[#10B981] tabular-nums">
                        +{formatUzbekCurrency(c.calculatedCommission)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'amallar' && (
          <div className="space-y-3">
            {isSuperAdmin && (
              <div className="p-3.5 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-[#F9FAFD] dark:bg-slate-900/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#151A35] dark:text-white">
                    Login & Parol
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-[#E7EAF3] text-[10.5px] font-semibold flex items-center gap-1"
                    >
                      {showPass ? <EyeOff size={11} /> : <Eye size={11} />}
                      <span>{showPass ? 'Yashirish' : "Ko'rish"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCopyCredentials(displayEmail, displayPassword, profile.full_name, profile.id)
                      }
                      className="px-2 py-1 rounded-lg bg-[#635BFF] text-white text-[10.5px] font-semibold flex items-center gap-1"
                    >
                      <Copy size={11} />
                      <span>Nusxalash</span>
                    </button>
                  </div>
                </div>
                <div className="text-[11px] space-y-1">
                  <p className="text-[#78819B]">
                    Login: <code className="font-mono font-bold text-[#151A35] dark:text-white">{displayEmail}</code>
                  </p>
                  <p className="text-[#78819B]">
                    Parol:{' '}
                    <code className="font-mono font-bold text-[#151A35] dark:text-white">
                      {showPass ? displayPassword : '••••••••'}
                    </code>
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => onOpenFinancialReport(profile.id)}
              className="w-full flex items-center justify-between p-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 hover:border-[#635BFF]/40 text-left text-xs font-semibold"
            >
              <span className="flex items-center gap-2.5">
                <Wallet size={15} className="text-[#10B981]" />
                <span>40% Ulush & Kassa To'lovlari</span>
              </span>
              <ArrowUpRight size={14} className="text-[#78819B]" />
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full flex items-center justify-between p-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 hover:border-[#635BFF]/40 text-left text-xs font-semibold"
            >
              <span className="flex items-center gap-2.5">
                <Download size={15} className="text-[#635BFF]" />
                <span>CSV hisobot yuklab olish</span>
              </span>
              <ArrowUpRight size={14} className="text-[#78819B]" />
            </button>

            {isSuperAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => onEdit(profile)}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 hover:border-[#635BFF]/40 text-left text-xs font-semibold"
                >
                  <span className="flex items-center gap-2.5">
                    <Edit2 size={15} className="text-[#8B5CF6]" />
                    <span>Ma'lumot va rolni tahrirlash</span>
                  </span>
                  <ArrowUpRight size={14} className="text-[#78819B]" />
                </button>

                <button
                  type="button"
                  onClick={() => onChangePassword(profile)}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 hover:border-[#635BFF]/40 text-left text-xs font-semibold"
                >
                  <span className="flex items-center gap-2.5">
                    <Key size={15} className="text-[#F59E0B]" />
                    <span>Parolni o'zgartirish</span>
                  </span>
                  <ArrowUpRight size={14} className="text-[#78819B]" />
                </button>

                {!isCurrent && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onToggleBlock(profile)}
                      className={clsx(
                        'p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border',
                        profile.is_active !== false
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-[#10B981] border-emerald-200'
                      )}
                    >
                      {profile.is_active !== false ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                      <span>{profile.is_active !== false ? 'Bloklash' : 'Faollashtirish'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDelete(profile)}
                      className="p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 bg-rose-50 text-[#F43F5E] border border-rose-200"
                    >
                      <Trash2 size={14} />
                      <span>O'chirish</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )

  if (variant === 'docked') {
    return (
      <aside className="w-[300px] xl:w-[325px] 2xl:w-[360px] shrink-0 rounded-2xl border border-[#E7EAF3] dark:border-slate-800 shadow-[0_4px_20px_-4px_rgba(21,26,53,0.08)] overflow-hidden sticky top-4 max-h-[calc(100vh-110px)] flex flex-col">
        {panelBody}
      </aside>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#10152D]/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-[400px] h-full border-l border-[#E7EAF3] dark:border-slate-800 shadow-2xl overflow-hidden animate-drawer-in">
        {panelBody}
      </aside>
    </div>
  )
}
