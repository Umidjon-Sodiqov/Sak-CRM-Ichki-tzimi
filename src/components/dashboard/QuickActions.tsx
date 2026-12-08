import {
  UserPlus,
  FilePlus2,
  CreditCard,
  Briefcase,
  BarChart3,
  ArrowUpRight,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'

interface QuickActionsProps {
  canAccessCashier: boolean
  isCashier: boolean
}

export default function QuickActions({
  canAccessCashier,
  isCashier,
}: QuickActionsProps) {
  const actions = [
    {
      id: 'add-client',
      label: "Yangi mijoz qo'shish",
      subtitle: "Mijoz kartasini yaratish",
      to: '/clients?action=new',
      icon: UserPlus,
      iconTone: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
    },
    {
      id: 'add-app',
      label: 'Yangi ariza yaratish',
      subtitle: 'Xizmat va narx belgilash',
      to: '/clients?action=new&mode=application',
      icon: FilePlus2,
      iconTone: 'bg-indigo-50 text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-400',
    },
    ...(canAccessCashier
      ? [
          {
            id: 'open-cashier',
            label: 'Kassa terminalini ochish',
            subtitle: "To'lovlar va chiqimlar",
            to: '/cashier',
            icon: CreditCard,
            iconTone: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400',
          },
        ]
      : []),
    ...(!isCashier
      ? [
          {
            id: 'open-managers',
            label: "Menejerlar bo'limiga o'tish",
            subtitle: '40% ulush va reytinglar',
            to: '/managers',
            icon: Briefcase,
            iconTone: 'bg-purple-50 text-[#8B5CF6] dark:bg-purple-500/15 dark:text-purple-400',
          },
        ]
      : []),
    {
      id: 'open-reports',
      label: "Hisobotlarni ko'rish",
      subtitle: 'Oylik va yillik tahlillar',
      to: '/reports',
      icon: BarChart3,
      iconTone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
    },
  ]

  return (
    <section aria-label="Tezkor amallar" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-[#151A35] dark:text-white tracking-tight">
          Tezkor Amallar
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {actions.map((action) => {
          const Icon = action.icon
          return (
            <Link
              key={action.id}
              to={action.to}
              className={clsx(
                'group flex items-center justify-between gap-3 rounded-[14px] p-3.5 border transition-all duration-150',
                'bg-white dark:bg-[#0D1527] border-[#E7EAF3] dark:border-slate-800',
                'shadow-[0_2px_8px_-4px_rgba(21,26,53,0.05)]',
                'hover:-translate-y-0.5 hover:border-[#635BFF]/40 hover:shadow-[0_8px_20px_-8px_rgba(99,91,255,0.2)]'
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={clsx(
                    'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105',
                    action.iconTone
                  )}
                >
                  <Icon size={17} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#151A35] dark:text-white truncate">
                    {action.label}
                  </p>
                  <p className="text-[11px] text-[#78819B] dark:text-slate-400 truncate mt-0.5">
                    {action.subtitle}
                  </p>
                </div>
              </div>

              <ArrowUpRight
                size={15}
                className="text-[#94A3B8] group-hover:text-[#635BFF] shrink-0 transition-colors"
              />
            </Link>
          )
        })}
      </div>
    </section>
  )
}
