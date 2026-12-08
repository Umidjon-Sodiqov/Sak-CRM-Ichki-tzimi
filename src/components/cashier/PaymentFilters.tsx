import { Clock, CheckCircle2, Layers, History, Search, Download } from 'lucide-react'
import clsx from 'clsx'

export type PaymentFilterTab = 'pending' | 'completed' | 'all' | 'history'

interface PaymentFiltersProps {
  activeTab: PaymentFilterTab
  onChangeTab: (tab: PaymentFilterTab) => void
  pendingCount: number
  todayCompletedCount: number
  todayAllCount: number
  search: string
  onSearchChange: (val: string) => void
  onExportCsv?: () => void
}

export default function PaymentFilters({
  activeTab,
  onChangeTab,
  pendingCount,
  todayCompletedCount,
  todayAllCount,
  search,
  onSearchChange,
  onExportCsv,
}: PaymentFiltersProps) {
  return (
    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
      {/* Horizontal Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => onChangeTab('pending')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer whitespace-nowrap border',
            activeTab === 'pending'
              ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white border-transparent shadow-[0_8px_18px_-6px_rgba(99,91,255,0.55)]'
              : 'bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-slate-200 border-[#E7EAF3] dark:border-slate-800 hover:bg-[#F8FAFD]'
          )}
        >
          <Clock size={14} />
          <span>To&apos;lov kutilmoqda (Kunlik)</span>
          <span
            className={clsx(
              'min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold flex items-center justify-center tabular-nums',
              activeTab === 'pending'
                ? 'bg-white text-[#635BFF]'
                : 'bg-[#F59E0B] text-white'
            )}
          >
            {pendingCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('completed')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer whitespace-nowrap border',
            activeTab === 'completed'
              ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white border-transparent shadow-[0_8px_18px_-6px_rgba(99,91,255,0.55)]'
              : 'bg-white dark:bg-[#0D1527] text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-[#F8FAFD] hover:text-[#151A35]'
          )}
        >
          <CheckCircle2 size={14} className={activeTab === 'completed' ? 'text-white' : 'text-[#10B981]'} />
          <span>Bugun to&apos;langan ({todayCompletedCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('all')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer whitespace-nowrap border',
            activeTab === 'all'
              ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white border-transparent shadow-[0_8px_18px_-6px_rgba(99,91,255,0.55)]'
              : 'bg-white dark:bg-[#0D1527] text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-[#F8FAFD] hover:text-[#151A35]'
          )}
        >
          <Layers size={14} />
          <span>Bugungi barchasi ({todayAllCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('history')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer whitespace-nowrap border',
            activeTab === 'history'
              ? 'bg-gradient-to-r from-[#635BFF] to-[#8B5CF6] text-white border-transparent shadow-[0_8px_18px_-6px_rgba(99,91,255,0.55)]'
              : 'bg-white dark:bg-[#0D1527] text-[#5B647D] dark:text-slate-300 border-[#E7EAF3] dark:border-slate-800 hover:bg-[#F8FAFD] hover:text-[#151A35]'
          )}
          title="Barcha to'langanlar tarixi (chekni qayta chiqarish uchun)"
        >
          <History size={14} />
          <span>Barcha to&apos;langanlar (Tarix)</span>
        </button>
      </div>

      {/* Search & Export */}
      <div className="flex items-center gap-2 w-full xl:w-auto xl:min-w-[320px]">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78819B] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Mijoz, xizmat yoki menejer qidirish..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-white dark:bg-[#0D1527] text-xs font-medium text-[#151A35] dark:text-white placeholder-[#78819B] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/20 focus:border-[#635BFF] transition-all"
          />
        </div>

        {onExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            className="h-9 px-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-white dark:bg-[#0D1527] text-[#5B647D] dark:text-slate-300 hover:text-[#635BFF] hover:border-[#635BFF]/40 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Ro'yxatni CSV faylga yuklab olish"
          >
            <Download size={14} />
            <span className="hidden sm:inline">CSV</span>
          </button>
        )}
      </div>
    </div>
  )
}
