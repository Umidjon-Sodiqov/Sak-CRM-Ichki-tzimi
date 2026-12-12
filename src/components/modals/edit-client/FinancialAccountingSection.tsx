import React, { useRef } from 'react'
import {
  Layers,
  TrendingUp,
  TrendingDown,
  Users,
  Info,
  Pencil,
  RotateCcw,
  Building2,
  Shield,
  Receipt,
  Trash2,
  Plus,
  Lock,
  Wallet,
  AlertTriangle,
} from 'lucide-react'
import clsx from 'clsx'
import { formatUzbekCurrency } from '../../../lib/services'
import {
  formatGroupedNumber,
  parseNumericInput,
  type EditModalFinancialSummary,
  type ExpenseItem,
} from './expenseBreakdown'

interface FinancialAccountingSectionProps {
  sectionRef: React.RefObject<HTMLElement>
  kirimStr: string
  expenseItems: ExpenseItem[]
  financials: EditModalFinancialSummary
  isSuperAdmin: boolean
  canEditIncome: boolean
  canEditExpenses: boolean
  onKirimChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  onAddKirimAmount: (delta: number) => void
  onResetKirim: () => void
  onExpenseAmountChange: (id: string, amount: number) => void
  onExpenseLabelChange: (id: string, label: string) => void
  onAddExpenseItem: () => void
  onRemoveExpenseItem: (id: string) => void
  onApplyDutyPreset: (amount: number) => void
  onResetAllExpenses: () => void
}

export default function FinancialAccountingSection({
  sectionRef,
  kirimStr,
  expenseItems,
  financials,
  isSuperAdmin,
  canEditIncome,
  canEditExpenses,
  onKirimChange,
  onAddKirimAmount,
  onResetKirim,
  onExpenseAmountChange,
  onExpenseLabelChange,
  onAddExpenseItem,
  onRemoveExpenseItem,
  onApplyDutyPreset,
  onResetAllExpenses,
}: FinancialAccountingSectionProps) {
  const kirimInputRef = useRef<HTMLInputElement>(null)

  const focusKirimInput = () => {
    if (!canEditIncome) return
    kirimInputRef.current?.focus()
    kirimInputRef.current?.select()
  }

  return (
    <section
      ref={sectionRef}
      id="edit-modal-section-financial"
      data-section-id="financial"
      aria-labelledby="edit-modal-financial-heading"
      className="rounded-2xl border border-indigo-100/90 bg-white p-5 sm:p-6 shadow-[0_2px_12px_-4px_rgba(79,70,229,0.08)] scroll-mt-4"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
            <Layers size={17} strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h3
              id="edit-modal-financial-heading"
              className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-900"
            >
              Kirim &amp; Chiqim (Moliyaviy hisob-kitob)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Ariza bo&apos;yicha kirim, chiqim va sof foyda hisobi
            </p>
          </div>
        </div>

        <div
          title="Sof foyda (Kirim − Chiqim) ning 40% qismi mas'ul menejerga, 60% qismi firmaga taqsimlanadi."
          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/80 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 shrink-0"
        >
          <Users size={13} className="text-indigo-600" />
          <span>Menejer ulushi: 40%</span>
          <Info size={12} className="text-indigo-400" />
        </div>
      </div>

      {/* Two Balanced Financial Cards Side by Side */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch">
        {/* A. INCOME CARD — KIRIM */}
        <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-emerald-200/85 bg-gradient-to-br from-[#F2FDF7] via-[#ECFDF5] to-[#E6FAEF] p-4">
          {/* Card Header + Big Value */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-white shadow-xs shadow-emerald-500/30">
                  <TrendingUp size={14} strokeWidth={2.2} />
                </span>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-emerald-900 leading-tight">
                    Kirim (Mijozdan to&apos;lov)
                  </h4>
                  <p className="text-[10.5px] text-emerald-700/80 leading-snug">
                    Mijoz tomonidan qabul qilingan summa
                  </p>
                </div>
              </div>

              <p
                data-testid="kirim-display-total"
                className="mt-2.5 text-lg sm:text-xl font-extrabold tracking-tight text-emerald-700 tabular-nums"
              >
                {formatUzbekCurrency(financials.revenue)}
              </p>
            </div>

            {/* Subtle clean wallet visual accent matching reference */}
            <div
              aria-hidden="true"
              className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600"
            >
              <Wallet size={22} strokeWidth={1.8} />
            </div>
          </div>

          {/* Editable Amount Input */}
          <div className="space-y-2.5">
            <div className="relative">
              <Layers
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600/70"
              />
              <input
                ref={kirimInputRef}
                id="edit-client-kirim"
                aria-label="Kirim summasi (so'm)"
                type="text"
                inputMode="numeric"
                disabled={!canEditIncome}
                value={kirimStr}
                onChange={onKirimChange}
                placeholder="0"
                className="edit-modal-field min-h-[42px] w-full rounded-xl border border-emerald-200 bg-white py-2 pl-9 pr-12 font-mono text-[13px] font-bold text-slate-900 tabular-nums shadow-2xs transition-all hover:border-emerald-300 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15 disabled:cursor-not-allowed disabled:bg-emerald-50/50 disabled:text-slate-500"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                so&apos;m
              </span>
            </div>

            {/* Quick-Add Buttons + Reset + Edit Focus */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!canEditIncome}
                onClick={() => onAddKirimAmount(50000)}
                className="flex-1 min-w-[64px] rounded-lg border border-emerald-200/90 bg-emerald-100/75 px-2 py-1.5 text-[11px] font-bold text-emerald-800 tabular-nums transition-colors hover:bg-emerald-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                +50,000
              </button>
              <button
                type="button"
                disabled={!canEditIncome}
                onClick={() => onAddKirimAmount(100000)}
                className="flex-1 min-w-[68px] rounded-lg border border-emerald-200/90 bg-emerald-100/75 px-2 py-1.5 text-[11px] font-bold text-emerald-800 tabular-nums transition-colors hover:bg-emerald-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                +100,000
              </button>
              <button
                type="button"
                disabled={!canEditIncome}
                onClick={() => onAddKirimAmount(500000)}
                className="flex-1 min-w-[68px] rounded-lg border border-emerald-200/90 bg-emerald-100/75 px-2 py-1.5 text-[11px] font-bold text-emerald-800 tabular-nums transition-colors hover:bg-emerald-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                +500,000
              </button>
              <button
                type="button"
                disabled={!canEditIncome}
                onClick={onResetKirim}
                title="Kirimni 0 ga qaytarish"
                aria-label="Kirim summasini nolga tushirish"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                disabled={!canEditIncome}
                onClick={focusKirimInput}
                title="Kirim summasini kiritish"
                aria-label="Kirim summasini tahrirlash"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-700 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Pencil size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* B. EXPENSE CARD — CHIQIM */}
        <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-rose-200/85 bg-gradient-to-br from-[#FFF6F7] via-[#FFF1F2] to-[#FFEBEF] p-4">
          {/* Card Header + Total */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white shadow-xs shadow-rose-500/30">
                  <TrendingDown size={14} strokeWidth={2.2} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-xs font-bold text-rose-900 leading-tight">
                      Chiqim (Tannarx / Davlat boji)
                    </h4>
                    {!isSuperAdmin && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-700">
                        <Lock size={10} />
                        Qotirilgan
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] text-rose-700/80 leading-snug">
                    Xizmat bo&apos;yicha barcha xarajatlar
                  </p>
                </div>
              </div>

              <p
                data-testid="chiqim-display-total"
                className="mt-2.5 text-lg sm:text-xl font-extrabold tracking-tight text-rose-600 tabular-nums"
              >
                {formatUzbekCurrency(financials.cost)}
              </p>
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500"
            >
              <Receipt size={22} strokeWidth={1.8} />
            </div>
          </div>

          {/* Itemized Expense List — Expands naturally with zero clipping or horizontal overflow */}
          <div className="space-y-2">
            {expenseItems.map((item) => {
              const IconComponent =
                item.kind === 'base'
                  ? Building2
                  : item.kind === 'duty'
                  ? Shield
                  : Receipt
              const canRemoveRow = canEditExpenses && item.kind !== 'base'

              return (
                <div
                  key={item.id}
                  data-expense-row={item.id}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl border border-rose-200/70 bg-white/90 px-2.5 py-1.5 shadow-2xs"
                >
                  {/* Expense Icon + Name (wraps cleanly on long labels) */}
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <IconComponent
                      size={14}
                      aria-hidden="true"
                      className="shrink-0 text-slate-500"
                    />
                    {item.kind === 'custom' && canEditExpenses ? (
                      <input
                        type="text"
                        aria-label="Xarajat nomi"
                        value={item.label}
                        onChange={(e) => onExpenseLabelChange(item.id, e.target.value)}
                        placeholder="Xarajat nomi..."
                        className="edit-modal-field min-w-0 w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[11.5px] sm:text-xs font-semibold text-slate-800 placeholder:text-slate-400 hover:border-slate-200 focus:border-rose-400 focus:bg-white focus:outline-none"
                      />
                    ) : (
                      <span className="min-w-0 flex-1 break-words whitespace-normal text-[11.5px] sm:text-xs font-semibold leading-snug text-slate-800">
                        {item.label}
                      </span>
                    )}
                  </div>

                  {/* Amount Input + Currency Suffix + Non-Overlapping Remove Button */}
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`${item.label} summasi (so'm)`}
                      disabled={!canEditExpenses}
                      value={formatGroupedNumber(item.amount)}
                      onChange={(e) =>
                        onExpenseAmountChange(item.id, parseNumericInput(e.target.value))
                      }
                      placeholder="0"
                      className={clsx(
                        'edit-modal-field w-[92px] sm:w-[98px] min-h-[34px] rounded-lg border px-2 py-1 text-right font-mono text-xs font-bold tabular-nums transition-all focus:outline-none',
                        canEditExpenses
                          ? 'border-slate-200 bg-white text-slate-900 hover:border-rose-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
                          : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500'
                      )}
                    />
                    <span className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200/80 bg-slate-50 px-1.5 text-[10.5px] font-semibold text-slate-500 select-none">
                      so&apos;m
                    </span>
                    {canRemoveRow && (
                      <button
                        type="button"
                        onClick={() => onRemoveExpenseItem(item.id)}
                        title="Xarajatni o'chirish"
                        aria-label={`${item.label} xarajatini o'chirish`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}

            {/* Super Admin Expense Actions or Non-Admin Lock Banner */}
            {canEditExpenses ? (
              <div className="space-y-2 pt-0.5">
                <button
                  type="button"
                  onClick={onAddExpenseItem}
                  className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-indigo-300 bg-white/85 px-3 py-1.5 text-[11.5px] font-bold text-indigo-600 transition-all hover:border-indigo-500 hover:bg-white hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <Plus size={14} strokeWidth={2.4} />
                  <span>Xarajat qo&apos;shish</span>
                </button>

                {/* Existing Super Admin Duty Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onResetAllExpenses}
                    className="rounded-lg border border-slate-200/90 bg-white/85 px-2 py-1 text-[10.5px] font-semibold text-slate-600 transition-colors hover:bg-white hover:text-slate-900"
                  >
                    0 so&apos;m (Chiqimsiz)
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyDutyPreset(11124)}
                    title="Sudlanmaganlik davlat boji"
                    className="rounded-lg border border-rose-200/85 bg-white/85 px-2 py-1 text-[10.5px] font-semibold text-rose-700 tabular-nums transition-colors hover:bg-rose-50"
                  >
                    11 124 (Sudlanmaganlik)
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyDutyPreset(7416)}
                    title="Narkologiya davlat boji"
                    className="rounded-lg border border-rose-200/85 bg-white/85 px-2 py-1 text-[10.5px] font-semibold text-rose-700 tabular-nums transition-colors hover:bg-rose-50"
                  >
                    7 416 (Narkologiya)
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200/90 bg-amber-50/90 px-3 py-2 text-[10.5px] leading-relaxed text-amber-800">
                <Lock size={12} className="mt-0.5 shrink-0 text-amber-600" />
                <span>
                  Chiqim summasi faqat Super Admin tomonidan kiritiladi va
                  o&apos;zgartirilmaydigan qilib qotirilgan.
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* PROFIT DISTRIBUTION SUMMARY BANNER */}
      <div
        data-testid="profit-summary-banner"
        className="mt-4 rounded-2xl bg-gradient-to-r from-[#4338CA] via-[#5B3FD9] to-[#6D28D9] px-4 py-3.5 sm:px-5 sm:py-4 text-white shadow-md shadow-indigo-600/15"
      >
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-white/20 sm:items-center">
          {/* 1. Sof foyda */}
          <div className="flex items-center gap-3 sm:pr-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-300/35">
              <Wallet size={19} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-indigo-100">Sof foyda</p>
              <p className="text-[10px] text-indigo-200/85">(Kirim &minus; Chiqim)</p>
              <p
                data-testid="summary-net-profit"
                className="mt-0.5 text-base sm:text-[17px] font-extrabold tracking-tight text-white tabular-nums"
              >
                {formatUzbekCurrency(financials.netProfit)}
              </p>
            </div>
          </div>

          {/* 2. Menejer ulushi (40%) */}
          <div className="flex items-center justify-between gap-2.5 border-t border-white/15 pt-3 sm:flex-col sm:items-start sm:justify-center sm:border-t-0 sm:px-4 sm:pt-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-indigo-100">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/15 text-indigo-100">
                <Users size={13} />
              </span>
              <span>Menejer ulushi (40%)</span>
            </div>
            <div
              data-testid="summary-manager-share"
              className="rounded-lg bg-white/18 px-3 py-1 text-xs sm:text-[13px] font-extrabold tracking-tight text-white tabular-nums ring-1 ring-white/20"
            >
              {formatUzbekCurrency(financials.managerCommission)}
            </div>
          </div>

          {/* 3. Firma ulushi (60%) */}
          <div className="flex items-center justify-between gap-2.5 border-t border-white/15 pt-3 sm:flex-col sm:items-start sm:justify-center sm:border-t-0 sm:pl-4 sm:pt-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-indigo-100">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/15 text-indigo-100">
                <Building2 size={13} />
              </span>
              <span>Firma ulushi (60%)</span>
            </div>
            <div
              data-testid="summary-company-share"
              className="rounded-lg bg-white/18 px-3 py-1 text-xs sm:text-[13px] font-extrabold tracking-tight text-white tabular-nums ring-1 ring-white/20"
            >
              {formatUzbekCurrency(financials.companyShare)}
            </div>
          </div>
        </div>

        {financials.isLoss && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-rose-500/25 px-3 py-1.5 text-[11px] font-medium text-rose-100 ring-1 ring-rose-300/35">
            <AlertTriangle size={13} className="shrink-0 text-amber-300" />
            <span>
              Chiqim kirimdan yuqori ({formatUzbekCurrency(Math.abs(financials.rawDifference))} farq).
              Manfiy foydadan komissiya hisoblanmaydi (0 so&apos;m).
            </span>
          </div>
        )}
      </div>
    </section>
  )
}
