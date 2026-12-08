import {
  Archive,
  Car,
  CheckCircle2,
  Layers,
  Plane,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import clsx from 'clsx'
import type { PartitionBlockName, PartitionStats } from '../../lib/partitionManager'

interface ClientsPartitionPanelProps {
  selectedBlock: PartitionBlockName
  onSelectBlock: (block: PartitionBlockName) => void
  onNavigateFlights: () => void
  onNavigateArchive: () => void
  partitionStats?: PartitionStats
  blockCounts: {
    all: number
    gov: number
    sim: number
    transport: number
    flights: number
    archived: number
  }
  isOptimizing: boolean
  onOptimizeBlocks: () => void
}

export default function ClientsPartitionPanel({
  selectedBlock,
  onSelectBlock,
  onNavigateFlights,
  onNavigateArchive,
  partitionStats,
  blockCounts,
  isOptimizing,
  onOptimizeBlocks,
}: ClientsPartitionPanelProps) {
  const health = partitionStats?.healthStatus || 'optimal'
  const healthMeta =
    health === 'needs_sweep'
      ? {
          text: 'Optimizatsiya tavsiya etiladi',
          badgeClass:
            'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
        }
      : health === 'good'
      ? {
          text: 'Mustaqil bloklar • Tizim barqaror',
          badgeClass:
            'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
        }
      : {
          text: 'Mustaqil bloklar • Tizim optimal!',
          badgeClass:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
        }

  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-[#635BFF] dark:text-indigo-400 border border-indigo-100 dark:border-indigo-500/30 flex items-center justify-center flex-shrink-0">
            <Layers size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-[#151A35] dark:text-white tracking-tight">
                Ma'lumotlar Bazasi Bloklari (Database Partitioning)
              </h2>
              <span
                className={clsx(
                  'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold',
                  healthMeta.badgeClass
                )}
              >
                <CheckCircle2 size={12} />
                <span>{healthMeta.text}</span>
              </span>
            </div>
            <p className="text-xs text-[#78819B] dark:text-slate-400 mt-0.5">
              Arizalar mustaqil bloklarga ajratilgan. Bitta umumiy bazaga ortiqcha yuklama tushmaydi va tizim 10x tezroq ishlaydi.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOptimizeBlocks}
          disabled={isOptimizing}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 border border-indigo-200/80 dark:border-indigo-500/30 px-3.5 py-2 text-xs font-bold text-[#4F46E5] dark:text-indigo-300 transition-all cursor-pointer disabled:opacity-60 flex-shrink-0"
          title="O'tgan kunlardagi va yakunlangan arizalarni arxiv blokiga o'tkazish"
        >
          <RefreshCw size={14} className={isOptimizing ? 'animate-spin' : ''} />
          <span>{isOptimizing ? 'Optimallashtirilmoqda...' : 'Bloklarni optimallashtirish'}</span>
        </button>
      </div>

      {/* 6 Interactive Partition Blocks */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {/* 1. Barcha arizalar */}
        <button
          type="button"
          onClick={() => onSelectBlock('all')}
          className={clsx(
            'rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer',
            selectedBlock === 'all'
              ? 'bg-[#151A35] text-white border-[#151A35] dark:bg-[#635BFF] dark:border-[#635BFF] shadow-xs'
              : 'bg-[#F8F9FD] hover:bg-slate-100 text-[#151A35] border-slate-200/80 dark:bg-slate-800/60 dark:hover:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Layers size={14} className="shrink-0 opacity-85" />
            <span className="text-xs font-bold truncate">Barcha arizalar</span>
          </div>
          <span
            className={clsx(
              'rounded-md px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums shrink-0',
              selectedBlock === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200/80 text-[#4B5572] dark:bg-slate-700 dark:text-slate-200'
            )}
          >
            {blockCounts.all}
          </span>
        </button>

        {/* 2. Davlat xizmatlari */}
        <button
          type="button"
          onClick={() => onSelectBlock('gov_services')}
          className={clsx(
            'rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer',
            selectedBlock === 'gov_services'
              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
              : 'bg-blue-50/70 hover:bg-blue-100/70 text-blue-900 border-blue-200/80 dark:bg-blue-950/30 dark:hover:bg-blue-950/50 dark:text-blue-200 dark:border-blue-800/50'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck size={14} className={selectedBlock === 'gov_services' ? 'text-white shrink-0' : 'text-blue-600 dark:text-blue-400 shrink-0'} />
            <span className="text-xs font-bold truncate">Davlat xizmatlari</span>
          </div>
          <span
            className={clsx(
              'rounded-md px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums shrink-0',
              selectedBlock === 'gov_services'
                ? 'bg-white/20 text-white'
                : 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200'
            )}
          >
            {blockCounts.gov}
          </span>
        </button>

        {/* 3. SIM Karta & Aloqa */}
        <button
          type="button"
          onClick={() => onSelectBlock('sim_orders')}
          className={clsx(
            'rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer',
            selectedBlock === 'sim_orders'
              ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
              : 'bg-violet-50/70 hover:bg-violet-100/70 text-violet-900 border-violet-200/80 dark:bg-violet-950/30 dark:hover:bg-violet-950/50 dark:text-violet-200 dark:border-violet-800/50'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone size={14} className={selectedBlock === 'sim_orders' ? 'text-white shrink-0' : 'text-violet-600 dark:text-violet-400 shrink-0'} />
            <span className="text-xs font-bold truncate">SIM Karta & Aloqa</span>
          </div>
          <span
            className={clsx(
              'rounded-md px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums shrink-0',
              selectedBlock === 'sim_orders'
                ? 'bg-white/20 text-white'
                : 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200'
            )}
          >
            {blockCounts.sim}
          </span>
        </button>

        {/* 4. Avtotransport */}
        <button
          type="button"
          onClick={() => onSelectBlock('transport_services')}
          className={clsx(
            'rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer',
            selectedBlock === 'transport_services'
              ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
              : 'bg-amber-50/70 hover:bg-amber-100/70 text-amber-900 border-amber-200/80 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/50'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Car size={14} className={selectedBlock === 'transport_services' ? 'text-white shrink-0' : 'text-amber-600 dark:text-amber-400 shrink-0'} />
            <span className="text-xs font-bold truncate">Avtotransport</span>
          </div>
          <span
            className={clsx(
              'rounded-md px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums shrink-0',
              selectedBlock === 'transport_services'
                ? 'bg-white/20 text-white'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
            )}
          >
            {blockCounts.transport}
          </span>
        </button>

        {/* 5. Aviabiletlar */}
        <button
          type="button"
          onClick={onNavigateFlights}
          className="rounded-xl border border-sky-200/80 dark:border-sky-800/50 bg-sky-50/70 hover:bg-sky-100/70 dark:bg-sky-950/30 dark:hover:bg-sky-950/50 text-sky-900 dark:text-sky-200 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer"
          title="Aviabiletlar bo'limiga o'tish"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Plane size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-xs font-bold truncate">Aviabiletlar</span>
          </div>
          <span className="rounded-md bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums shrink-0">
            {blockCounts.flights}
          </span>
        </button>

        {/* 6. Arxiv */}
        <button
          type="button"
          onClick={onNavigateArchive}
          className="rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 text-[#151A35] dark:text-slate-200 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer"
          title="Arxiv bo'limiga o'tish"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Archive size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="text-xs font-bold truncate">Arxiv bloki</span>
          </div>
          <span className="rounded-md bg-slate-200/80 dark:bg-slate-700 text-[#4B5572] dark:text-slate-200 px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums shrink-0">
            {blockCounts.archived}
          </span>
        </button>
      </div>
    </div>
  )
}
