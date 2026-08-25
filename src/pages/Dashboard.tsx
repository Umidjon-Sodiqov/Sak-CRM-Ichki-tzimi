import {
  Users, CheckSquare, Clock, TrendingUp, AlertCircle, Calendar,
  DollarSign, BarChart2, CreditCard, Sparkles
} from 'lucide-react'
import { useI18n } from '../i18n'
import { useAuth } from '../contexts/AuthContext'
import { useDashboardStats, useExpiringClients, useRecentActivity, useTodayTasks } from '../hooks/useDashboard'
import { useRevenueStats, useRevenueChart, useRecentPayments } from '../hooks/usePayments'
import { useClients } from '../hooks/useClients'
import { CardSkeleton, TableSkeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/States'
import Badge from '../components/ui/Badge'
import { formatDistanceToNow, format, differenceInDays } from 'date-fns'
import { Link } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import clsx from 'clsx'

function formatCurrency(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} mlrd so'm`
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} mln so'm`
  return new Intl.NumberFormat('uz-UZ').format(amount) + ' so\'m'
}

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  sublabel,
  to,
}: {
  icon: React.ElementType
  label: string
  value: number | string
  color: string
  sublabel?: string
  to?: string
}) {
  const inner = (
    <div className="card p-5 hover:shadow-card-hover transition-shadow">
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-neutral-500 font-medium truncate">{label}</p>
          <p className="text-2xl font-bold text-neutral-900 mt-1">{value}</p>
          {sublabel && <p className="text-xs text-neutral-400 mt-1">{sublabel}</p>}
        </div>
        <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', color)}>
          <Icon size={20} className="text-white" />
        </div>
      </div>
    </div>
  )
  return to ? <Link to={to}>{inner}</Link> : inner
}

function RevenueCard({
  label, amount, count, color, icon: Icon,
}: { label: string; amount: number; count: number; color: string; icon: React.ElementType }) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between mb-3">
        <p className="text-sm text-neutral-500 font-medium">{label}</p>
        <div className={clsx('w-8 h-8 rounded-lg flex items-center justify-center', color)}>
          <Icon size={16} className="text-white" />
        </div>
      </div>
      <p className="text-xl font-bold text-neutral-900">{formatCurrency(amount)}</p>
      <p className="text-xs text-neutral-400 mt-1">{count} ta to'lov</p>
    </div>
  )
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload?.length) {
    return (
      <div className="bg-white border border-neutral-200 rounded-xl shadow-modal px-4 py-3 text-sm">
        <p className="text-neutral-500 text-xs mb-1">{label}</p>
        <p className="font-semibold text-neutral-900">{formatCurrency(payload[0].value)}</p>
      </div>
    )
  }
  return null
}

export default function Dashboard() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const { data: stats, isLoading: statsLoading } = useDashboardStats()
  const { data: revenue, isLoading: revenueLoading } = useRevenueStats()
  const { data: chartData, isLoading: chartLoading } = useRevenueChart()
  const { data: expiring, isLoading: expiringLoading } = useExpiringClients()
  const { data: recentActivity, isLoading: activityLoading } = useRecentActivity()
  const { data: todayTasks, isLoading: tasksLoading } = useTodayTasks()
  const { data: recentPayments, isLoading: paymentsLoading } = useRecentPayments(15)
  const { data: allClients } = useClients()

  const isAdmin = profile?.role === 'super_admin' || profile?.role === 'admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isAdmin

  const pendingCashierCount = (allClients || []).filter(c => c.status === 'pending' || c.payment_status === 'pending').length

  const chartRows = chartData ?? []
  const maxChartValue = Math.max(...(chartRows.map(d => d.amount) ?? [1]))

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{t('dashboard')}</h1>
        <p className="text-sm text-neutral-400 mt-0.5">{format(new Date(), 'dd MMMM yyyy, dddd')}</p>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading ? (
          [1,2,3,4].map(i => <CardSkeleton key={i} />)
        ) : (
          <>
            <StatCard icon={Users} label="Jami mijozlar" value={stats?.total_clients ?? 0} color="bg-primary-600" sublabel={`${stats?.active_clients} faol`} to="/clients" />
            <StatCard icon={CreditCard} label="Kassada kutilmoqda" value={pendingCashierCount} color="bg-amber-500" sublabel="To'lov kutilmoqda" to={canAccessCashier ? "/cashier" : "/clients"} />
            <StatCard icon={CheckSquare} label="Kutilayotgan vazifalar" value={stats?.pending_tasks ?? 0} color="bg-secondary-600" sublabel={`${stats?.overdue_tasks} muddati o'tgan`} to="/tasks" />
            <StatCard icon={AlertCircle} label="Muddati yaqin" value={stats?.expiring_soon ?? 0} color="bg-warning-500" sublabel="7 kun ichida" to="/clients" />
          </>
        )}
      </div>

      {/* Revenue cards */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <DollarSign size={16} className="text-neutral-400" />
          <h2 className="text-sm font-semibold text-neutral-700">Tushumlar</h2>
          <Link to="/reports" className="ml-auto text-xs text-primary-600 hover:text-primary-700 font-medium">Hisobot →</Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {revenueLoading ? (
            [1,2,3].map(i => <CardSkeleton key={i} />)
          ) : (
            <>
              <RevenueCard label="Bugungi tushum" amount={revenue?.daily ?? 0} count={revenue?.daily_count ?? 0} color="bg-success-600" icon={TrendingUp} />
              <RevenueCard label="Haftalik tushum" amount={revenue?.weekly ?? 0} count={revenue?.weekly_count ?? 0} color="bg-primary-600" icon={BarChart2} />
              <RevenueCard label="Oylik tushum" amount={revenue?.monthly ?? 0} count={revenue?.monthly_count ?? 0} color="bg-accent-500" icon={DollarSign} />
            </>
          )}
        </div>
      </div>

      {/* Revenue chart — last 30 days */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-sm font-semibold text-neutral-800">So'nggi 30 kun tushumlari</h2>
            <p className="text-xs text-neutral-400 mt-0.5">Kunlik to'lovlar grafigi</p>
          </div>
          <Link to="/reports" className="btn-secondary btn-sm">
            <BarChart2 size={13} />To'liq hisobot
          </Link>
        </div>
        {chartLoading ? (
          <div className="h-48 flex items-center justify-center">
            <div className="skeleton h-40 w-full rounded-xl" />
          </div>
        ) : chartRows.every(d => d.amount === 0) ? (
          <div className="h-48 flex flex-col items-center justify-center text-sm text-neutral-400">
            <BarChart2 size={24} className="mb-2 opacity-30" />
            Hali bu bo'limda ma'lumot yo'q
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartRows} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barSize={6}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={false}
                interval={4}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(0)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : v}
                width={48}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f1f5f9', radius: 4 }} />
              <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                {chartRows.map((entry, idx) => (
                  <Cell
                    key={idx}
                    fill={entry.amount === maxChartValue ? '#2563eb' : entry.amount > 0 ? '#93c5fd' : '#e2e8f0'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Expiring clients */}
        <div className="lg:col-span-2 card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">{t('expiring_clients')}</h2>
            <Link to="/clients" className="text-xs text-primary-600 hover:text-primary-700 font-medium">{t('view')} →</Link>
          </div>
          {expiringLoading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : !expiring?.length ? (
            <EmptyState icon={<Clock size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Muddati yaqin mijozlar mavjud emas" />
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100">
                  <th className="table-header">Mijoz</th>
                  <th className="table-header">Telefon</th>
                  <th className="table-header">Tugash vaqti</th>
                  <th className="table-header">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {expiring.map((client: any) => {
                  const daysLeft = client.end_time ? differenceInDays(new Date(client.end_time), new Date()) : null
                  return (
                    <tr key={client.id} className="hover:bg-neutral-50 transition-colors">
                      <td className="table-cell">
                        <Link to={`/clients/${client.id}`} className="font-medium text-neutral-900 hover:text-primary-600">
                          {client.first_name} {client.last_name}
                        </Link>
                        {client.company && <p className="text-xs text-neutral-400">{client.company}</p>}
                      </td>
                      <td className="table-cell text-neutral-500 text-xs">{client.phone}</td>
                      <td className="table-cell text-xs">
                        {client.end_time ? format(new Date(client.end_time), 'dd.MM.yyyy') : '-'}
                      </td>
                      <td className="table-cell">
                        <span className={clsx('badge text-xs', daysLeft === 0 ? 'bg-danger-100 text-danger-700' : 'bg-warning-50 text-warning-700')}>
                          {daysLeft === 0 ? t('expires_today') : daysLeft !== null ? t('days_left', { days: daysLeft }) : '-'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Today's tasks */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">{t('todays_tasks')}</h2>
            <Link to="/tasks" className="text-xs text-primary-600 font-medium">{t('view')} →</Link>
          </div>
          <div className="divide-y divide-neutral-50">
            {tasksLoading ? (
              <div className="p-4 space-y-3">
                {[1,2,3].map(i => <div key={i} className="flex gap-3"><div className="skeleton h-4 w-4 rounded-full mt-0.5" /><div className="flex-1 space-y-1.5"><div className="skeleton h-3.5 w-full rounded" /><div className="skeleton h-3 w-20 rounded" /></div></div>)}
              </div>
            ) : !todayTasks?.length ? (
              <EmptyState icon={<CheckSquare size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Bugungi vazifalar mavjud emas" />
            ) : todayTasks.map((task) => (
              <div key={task.id} className="flex items-start gap-3 px-5 py-3.5 hover:bg-neutral-50">
                <div className={clsx('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', {
                  'bg-primary-500': task.status === 'new',
                  'bg-warning-500': task.status === 'in_progress',
                  'bg-danger-500': task.status === 'overdue',
                })} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-800 truncate">{task.title}</p>
                  {task.deadline && <p className="text-xs text-neutral-400 mt-0.5">{format(new Date(task.deadline), 'HH:mm')}</p>}
                </div>
                <Badge value={task.priority} type="task_priority" lang={language} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent payments feed */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
          <div>
            <h2 className="text-sm font-semibold text-neutral-800">Kunlik tushumlar</h2>
            <p className="text-xs text-neutral-400 mt-0.5">To'langan to'lovlar ro'yxati</p>
          </div>
          <Link to="/reports" className="text-xs text-primary-600 hover:text-primary-700 font-medium">Barchasi →</Link>
        </div>
        {paymentsLoading ? (
          <TableSkeleton rows={5} cols={3} />
        ) : !recentPayments?.length ? (
          <EmptyState icon={<DollarSign size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="To'lovlar mavjud emas" />
        ) : (
          <div className="divide-y divide-neutral-50">
            {recentPayments.map((pay) => {
              const client = pay.client as { first_name: string; last_name: string; id: string } | null
              return (
                <div key={pay.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-neutral-50 transition-colors">
                  <div className="w-9 h-9 rounded-xl bg-success-50 flex items-center justify-center flex-shrink-0">
                    <DollarSign size={16} className="text-success-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    {client ? (
                      <Link to={`/clients/${client.id}`} className="text-sm font-semibold text-neutral-900 hover:text-primary-600 block truncate">
                        {client.first_name} {client.last_name}
                      </Link>
                    ) : (
                      <p className="text-sm font-semibold text-neutral-900 truncate">—</p>
                    )}
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {format(new Date(pay.payment_date), 'dd.MM.yyyy · HH:mm')}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-success-600">+{formatCurrency(pay.amount)}</p>
                    <p className="text-xs text-neutral-400 capitalize">{
                      pay.payment_type === 'cash' ? 'Naqd' :
                      pay.payment_type === 'card' ? 'Karta' :
                      pay.payment_type === 'transfer' ? "O'tkazma" : 'Boshqa'
                    }</p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Recent activity */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100">
          <h2 className="text-sm font-semibold text-neutral-800">{t('recent_activity')}</h2>
        </div>
        <div className="divide-y divide-neutral-50">
          {activityLoading ? (
            <TableSkeleton rows={5} cols={3} />
          ) : !recentActivity?.length ? (
            <EmptyState icon={<Clock size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="So'nggi faoliyat mavjud emas" />
          ) : recentActivity.map((log) => (
            <div key={log.id} className="flex items-start gap-3 px-5 py-3.5">
              <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0 text-primary-600 text-xs font-bold">
                {(log.user as any)?.full_name?.charAt(0) ?? '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-neutral-700">{log.description || `${log.action} — ${log.entity_type}`}</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {(log.user as any)?.full_name} · {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
