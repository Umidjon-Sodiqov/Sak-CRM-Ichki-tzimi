import { useMemo } from 'react'
import {
  Activity,
  UserPlus,
  FilePlus2,
  CheckCircle2,
  Receipt,
  Wallet,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import type { ActivityLog, Client, Expense, ManagerPayout, Payment, Profile } from '../../types'
import { toSafeTimeMs } from '../../lib/dateUtils'
import { formatUzbekCurrency } from '../../lib/services'
import { formatSafeDateTime } from './dashboardUtils'

interface RecentActivitiesProps {
  activityLogs: ActivityLog[]
  clients: Client[]
  payments: Payment[]
  expenses: Expense[]
  payouts: ManagerPayout[]
  profiles: Profile[]
  isLoading: boolean
  isAdmin: boolean
}

interface TimelineEvent {
  id: string
  category: 'client' | 'application' | 'payment' | 'expense' | 'payout' | 'system'
  actor: string
  description: string
  timestamp: number
  dateStr: string
  statusLabel: string
  statusColor: string
}

export default function RecentActivities({
  activityLogs,
  clients,
  payments,
  expenses,
  payouts,
  profiles,
  isLoading,
  isAdmin,
}: RecentActivitiesProps) {
  const profileNameMap = useMemo(() => {
    const map = new Map<string, string>()
    profiles.forEach((p) => {
      if (p.id && p.full_name) map.set(p.id, p.full_name)
    })
    return map
  }, [profiles])

  const events = useMemo<TimelineEvent[]>(() => {
    const list: TimelineEvent[] = []
    const clientNameMap = new Map<string, string>()
    clients.forEach((c) => {
      clientNameMap.set(c.id, `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Mijoz')
    })

    // 1. Real system activity logs
    activityLogs.slice(0, 12).forEach((log) => {
      const ts = toSafeTimeMs(log.created_at)
      const actor =
        (log.user as any)?.full_name ||
        (log.user_id ? profileNameMap.get(log.user_id) : undefined) ||
        'Tizim'
      list.push({
        id: `log_${log.id}`,
        category: 'system',
        actor,
        description: log.description || `${log.action} — ${log.entity_type}`,
        timestamp: ts,
        dateStr: log.created_at,
        statusLabel: 'Tizim',
        statusColor: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300',
      })
    })

    // 2. Recent clients / applications added
    clients
      .filter((c) => !c.deleted_at)
      .slice(0, 8)
      .forEach((c) => {
        const ts = toSafeTimeMs(c.created_at)
        const fullName = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Mijoz'
        const actor =
          c.manager_name ||
          c.creator_name ||
          (c.assigned_to ? profileNameMap.get(c.assigned_to) : undefined) ||
          'Menejer'

        list.push({
          id: `client_${c.id}`,
          category: c.service_type ? 'application' : 'client',
          actor,
          description: c.service_type
            ? `Yangi ariza yaratildi: ${fullName} (${c.service_type})`
            : `Yangi mijoz qo'shildi: ${fullName}`,
          timestamp: ts,
          dateStr: c.created_at,
          statusLabel:
            c.status === 'completed' || c.status === 'active' ? 'Tasdiqlandi' : 'Yangi',
          statusColor:
            c.status === 'completed' || c.status === 'active'
              ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'text-amber-700 bg-amber-50 dark:bg-amber-500/15 dark:text-amber-300',
        })
      })

    // 3. Confirmed payments
    payments
      .filter((p) => !p.deleted_at && p.payment_status === 'paid')
      .slice(0, 8)
      .forEach((p) => {
        const dateVal = p.payment_date || p.created_at
        const ts = toSafeTimeMs(dateVal)
        const cName =
          p.client
            ? `${p.client.first_name || ''} ${p.client.last_name || ''}`.trim()
            : p.client_id
            ? clientNameMap.get(p.client_id)
            : undefined
        const actor =
          p.creator?.full_name ||
          (p.created_by ? profileNameMap.get(p.created_by) : undefined) ||
          'Kassa'
        list.push({
          id: `pay_${p.id}`,
          category: 'payment',
          actor,
          description: `To'lov tasdiqlandi: ${formatUzbekCurrency(p.amount)}${cName ? ` — ${cName}` : ''}`,
          timestamp: ts,
          dateStr: dateVal,
          statusLabel: "To'landi",
          statusColor: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300',
        })
      })

    // 4. Cash register office expenses
    expenses.slice(0, 6).forEach((e) => {
      const dateVal = e.created_at || e.date
      const ts = toSafeTimeMs(dateVal)
      list.push({
        id: `exp_${e.id}`,
        category: 'expense',
        actor: e.created_by_name || e.locked_by_name || 'Kassa',
        description: `Kassa operatsiyasi bajarildi: ${e.title} (-${formatUzbekCurrency(e.amount)})`,
        timestamp: ts,
        dateStr: dateVal,
        statusLabel: 'Chiqim',
        statusColor: 'text-rose-700 bg-rose-50 dark:bg-rose-500/15 dark:text-rose-300',
      })
    })

    // 5. Manager payouts
    payouts.slice(0, 6).forEach((po) => {
      const dateVal = po.created_at || po.date
      const ts = toSafeTimeMs(dateVal)
      list.push({
        id: `payout_${po.id}`,
        category: 'payout',
        actor: po.created_by_name || 'Super Admin',
        description: `Menejerga to'lov amalga oshirildi: ${po.manager_name} (${formatUzbekCurrency(po.amount)})`,
        timestamp: ts,
        dateStr: dateVal,
        statusLabel: 'Ulush',
        statusColor: 'text-purple-700 bg-purple-50 dark:bg-purple-500/15 dark:text-purple-300',
      })
    })

    return list
      .filter((e) => e.timestamp > 0)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 8)
  }, [activityLogs, clients, payments, expenses, payouts, profileNameMap])

  const getIconConfig = (cat: TimelineEvent['category']) => {
    switch (cat) {
      case 'client':
        return { Icon: UserPlus, bg: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400' }
      case 'application':
        return { Icon: FilePlus2, bg: 'bg-indigo-50 text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-400' }
      case 'payment':
        return { Icon: CheckCircle2, bg: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400' }
      case 'expense':
        return { Icon: Receipt, bg: 'bg-rose-50 text-[#EF4444] dark:bg-rose-500/15 dark:text-rose-400' }
      case 'payout':
        return { Icon: Wallet, bg: 'bg-purple-50 text-[#8B5CF6] dark:bg-purple-500/15 dark:text-purple-400' }
      default:
        return { Icon: ShieldAlert, bg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400' }
    }
  }

  return (
    <div className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] overflow-hidden flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E7EAF3] dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-500/15 text-[#8B5CF6] flex items-center justify-center shrink-0">
            <Activity size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
              So&apos;nggi Faoliyatlar
            </h3>
            <p className="text-[11px] text-[#78819B] dark:text-slate-400">
              Tizimdagi eng so&apos;nggi amallar jurnali
            </p>
          </div>
        </div>

        <Link
          to={isAdmin ? '/audit-logs' : '/notifications'}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BFF] hover:text-[#5249F5] whitespace-nowrap shrink-0"
        >
          <span>Barchasi</span>
          <ArrowRight size={13} />
        </Link>
      </div>

      {isLoading ? (
        <div className="p-5 space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex gap-3 animate-pulse">
              <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="p-10 text-center text-xs text-[#78819B] dark:text-slate-400 my-auto">
          So&apos;nggi faoliyatlar hali qayd etilmagan
        </div>
      ) : (
        <div className="divide-y divide-[#F1F3F9] dark:divide-slate-800/80 overflow-y-auto">
          {events.map((ev) => {
            const { Icon, bg } = getIconConfig(ev.category)
            return (
              <div
                key={ev.id}
                className="flex items-start gap-3 px-5 py-3.5 hover:bg-[#F8F9FD] dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className={clsx('w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5', bg)}>
                  <Icon size={15} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#151A35] dark:text-slate-100 leading-snug">
                      {ev.description}
                    </p>
                    <span
                      className={clsx(
                        'px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0',
                        ev.statusColor
                      )}
                    >
                      {ev.statusLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#78819B] dark:text-slate-400 tabular-nums">
                    <span className="font-medium text-[#5B647D] dark:text-slate-300">
                      {ev.actor}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatSafeDateTime(ev.dateStr)}</span>
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
