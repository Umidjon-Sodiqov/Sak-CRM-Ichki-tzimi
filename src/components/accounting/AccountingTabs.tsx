import React from 'react'
import { Calendar, BarChart2, User, Wallet } from 'lucide-react'
import clsx from 'clsx'

export type AccountingTabKey = 'daily' | 'monthly' | 'clients' | 'payouts'

interface AccountingTabsProps {
  activeTab: AccountingTabKey
  onTabChange: (tab: AccountingTabKey) => void
  counts: {
    daily: number
    monthly: number
    clients: number
    payouts: number
  }
}

export default function AccountingTabs({
  activeTab,
  onTabChange,
  counts,
}: AccountingTabsProps) {
  const tabs: {
    key: AccountingTabKey
    label: string
    countLabel: string
    icon: React.ReactNode
  }[] = [
    {
      key: 'daily',
      label: 'Kunlik hisob-kitob',
      countLabel: `${counts.daily} kun`,
      icon: <Calendar size={15} />,
    },
    {
      key: 'monthly',
      label: 'Oylik tahlil',
      countLabel: `${counts.monthly} oy`,
      icon: <BarChart2 size={15} />,
    },
    {
      key: 'clients',
      label: 'Menejer arizalari',
      countLabel: `${counts.clients} ta`,
      icon: <User size={15} />,
    },
    {
      key: 'payouts',
      label: "To'lovlar & Avanslar",
      countLabel: `${counts.payouts} ta`,
      icon: <Wallet size={15} />,
    },
  ]

  return (
    <div className="bg-white rounded-[16px] border border-[#E7EAF3] p-1.5 shadow-[0_2px_8px_-2px_rgba(21,26,53,0.04)] overflow-x-auto no-scrollbar print:hidden">
      <div className="flex items-center gap-1.5 min-w-max">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onTabChange(tab.key)}
              className={clsx(
                'px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all whitespace-nowrap',
                isActive
                  ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white shadow-sm shadow-[#635BFF]/25'
                  : 'text-[#78819B] hover:text-[#151A35] hover:bg-[#F4F6FC]'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className={clsx(
                  'px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums',
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-[#F4F6FC] text-[#78819B]'
                )}
              >
                {tab.countLabel}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
