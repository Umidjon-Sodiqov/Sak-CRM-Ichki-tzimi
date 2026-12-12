import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Save,
  Loader2,
  User,
  Layers,
  FileText,
  Paperclip,
  AlertCircle,
  SquarePen,
  X,
  type LucideIcon,
} from 'lucide-react'
import { collection, addDoc } from 'firebase/firestore'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { useAuth } from '../../contexts/AuthContext'
import { canUserManageClient, isSuperAdminOrAdmin } from '../../lib/authAccessControl'
import { useServices } from '../../hooks/useServices'
import { useUpdateClient } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { formatUzbekCurrency, SERVICES_LIST } from '../../lib/services'
import { db } from '../../lib/firebase'
import type { Client, ClientStatus, PaymentStatus } from '../../types'
import ClientInfoSection from './edit-client/ClientInfoSection'
import FinancialAccountingSection from './edit-client/FinancialAccountingSection'
import ApplicationDetailsSection from './edit-client/ApplicationDetailsSection'
import {
  computeEditModalFinancials,
  createCustomExpenseItem,
  createInitialExpenseItems,
  formatGroupedNumber,
  parseNumericInput,
  saveExpenseBreakdownCache,
  type EditModalSectionId,
  type ExpenseItem,
} from './edit-client/expenseBreakdown'

interface EditClientModalProps {
  open: boolean
  onClose: () => void
  client: Client | null
  onSaved?: (client: Client) => void
}

const SECTION_TABS: Array<{
  id: EditModalSectionId
  step: number
  label: string
  fullLabel: string
  Icon: LucideIcon
}> = [
  {
    id: 'client',
    step: 1,
    label: "Mijoz ma'lumotlari",
    fullLabel: "1. Mijoz ma'lumotlari",
    Icon: User,
  },
  {
    id: 'financial',
    step: 2,
    label: 'Moliyaviy hisob-kitob',
    fullLabel: '2. Moliyaviy hisob-kitob',
    Icon: Layers,
  },
  {
    id: 'status',
    step: 3,
    label: 'Ariza holati',
    fullLabel: '3. Ariza holati',
    Icon: FileText,
  },
  {
    id: 'notes',
    step: 4,
    label: "Qo'shimcha",
    fullLabel: "4. Qo'shimcha ma'lumot",
    Icon: Paperclip,
  },
]

export default function EditClientModal({
  open,
  onClose,
  client,
  onSaved,
}: EditClientModalProps) {
  const { profile, user } = useAuth()
  const { data: servicesList = SERVICES_LIST } = useServices()
  const { data: profiles = [] } = useProfiles()
  const updateClientMutation = useUpdateClient()

  const isSuperAdmin = isSuperAdminOrAdmin(profile, user?.email)
  const canManage = canUserManageClient(profile, client, user?.email)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [serviceType, setServiceType] = useState('')
  const [kirimStr, setKirimStr] = useState('0')
  const [expenseItems, setExpenseItems] = useState<ExpenseItem[]>([])
  const [status, setStatus] = useState<ClientStatus>('pending')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending')
  const [assignedTo, setAssignedTo] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [activeSection, setActiveSection] = useState<EditModalSectionId>('client')

  // Section refs for smooth-scroll jump navigation and passive scroll spy
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const clientSectionRef = useRef<HTMLElement>(null)
  const financialSectionRef = useRef<HTMLElement>(null)
  const statusSectionRef = useRef<HTMLElement>(null)
  const notesSectionRef = useRef<HTMLDivElement>(null)
  const programmaticScrollUntilRef = useRef<number>(0)

  // Hydrate controlled form state when modal opens or active client changes
  useEffect(() => {
    if (!open || !client) return

    setFirstName(client.first_name || '')
    setLastName(client.last_name || '')
    setPhone(client.phone || '')
    setServiceType(client.service_type || '')

    const priceVal =
      client.service_price !== undefined && client.service_price !== null
        ? Number(client.service_price)
        : Number(client.amount) || 0
    const costVal = Number(client.service_cost || 0)

    setKirimStr(formatGroupedNumber(priceVal))
    setExpenseItems(createInitialExpenseItems(client.id, costVal))
    setStatus(client.status || 'pending')
    setPaymentStatus(
      client.payment_status === 'paid' || client.payment_status === 'completed'
        ? 'paid'
        : 'pending'
    )
    setAssignedTo(client.assigned_to || client.created_by || '')
    setNotes(client.notes || '')
    setActiveSection('client')
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0
    }
  }, [open, client])

  // Escape-key dismissal (disabled while saving to prevent accidental loss)
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, saving, onClose])

  const scrollToSection = useCallback((sectionId: EditModalSectionId) => {
    setActiveSection(sectionId)
    programmaticScrollUntilRef.current = Date.now() + 550

    const targetMap: Record<EditModalSectionId, HTMLElement | null> = {
      client: clientSectionRef.current,
      financial: financialSectionRef.current,
      status: statusSectionRef.current,
      notes: notesSectionRef.current,
    }
    const targetEl = targetMap[sectionId]
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  const handleBodyScroll = useCallback(() => {
    if (Date.now() < programmaticScrollUntilRef.current) return
    const container = scrollContainerRef.current
    if (!container) return

    const containerTop = container.getBoundingClientRect().top
    const candidates: Array<{ id: EditModalSectionId; el: HTMLElement | null }> = [
      { id: 'client', el: clientSectionRef.current },
      { id: 'financial', el: financialSectionRef.current },
      { id: 'status', el: statusSectionRef.current },
      { id: 'notes', el: notesSectionRef.current },
    ]

    // If scrolled right to the bottom, highlight "Qo'shimcha"
    const nearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 24
    if (nearBottom) {
      setActiveSection('notes')
      return
    }

    let current: EditModalSectionId = 'client'
    for (const item of candidates) {
      if (!item.el) continue
      const offset = item.el.getBoundingClientRect().top - containerTop
      if (offset <= 96) {
        current = item.id
      }
    }
    setActiveSection(current)
  }, [])

  if (!open || !client) return null

  const alreadyCompleted =
    client.status === 'completed' ||
    client.payment_status === 'completed' ||
    client.payment_status === 'paid' ||
    client.workflow_stage === 'completed'

  const canEditIncome = canManage && (isSuperAdmin || !alreadyCompleted)
  const canEditExpenses = canManage && isSuperAdmin

  // Centralized financial calculations (single source of truth via commission.ts)
  const rawKirim = parseNumericInput(kirimStr)
  const financials = computeEditModalFinancials(rawKirim, expenseItems)

  const handleKirimChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const numeric = parseNumericInput(e.target.value)
    setKirimStr(formatGroupedNumber(numeric))
  }

  const addKirimAmount = (delta: number) => {
    const next = Math.max(0, rawKirim + delta)
    setKirimStr(formatGroupedNumber(next))
  }

  const resetKirim = () => {
    setKirimStr('0')
  }

  const handleExpenseAmountChange = (id: string, amount: number) => {
    setExpenseItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, amount } : item))
    )
  }

  const handleExpenseLabelChange = (id: string, label: string) => {
    setExpenseItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, label } : item))
    )
  }

  const handleAddExpenseItem = () => {
    setExpenseItems((prev) => [...prev, createCustomExpenseItem(prev.length)])
  }

  const handleRemoveExpenseItem = (id: string) => {
    setExpenseItems((prev) => {
      const remaining = prev.filter((item) => item.id !== id)
      return remaining.length > 0 ? remaining : prev
    })
  }

  const handleApplyDutyPreset = (dutyAmount: number) => {
    setExpenseItems((prev) => {
      const hasDuty = prev.some((item) => item.kind === 'duty')
      if (hasDuty) {
        return prev.map((item) =>
          item.kind === 'duty' ? { ...item, amount: dutyAmount } : item
        )
      }
      return [
        ...prev,
        { id: 'state-duty', label: 'Davlat boji', amount: dutyAmount, kind: 'duty' },
      ]
    })
  }

  const handleResetAllExpenses = () => {
    setExpenseItems([
      { id: 'base-cost', label: 'Tannarx (asosiy xarajat)', amount: 0, kind: 'base' },
      { id: 'state-duty', label: 'Davlat boji', amount: 0, kind: 'duty' },
    ])
  }

  const handleServiceSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedName = e.target.value
    setServiceType(selectedName)
    const match = servicesList.find((s) => s.name === selectedName)
    if (match) {
      if (canEditIncome && rawKirim === 0 && match.kirim > 0) {
        setKirimStr(formatGroupedNumber(match.kirim))
      }
      if (canEditExpenses && financials.cost === 0 && match.chiqim > 0) {
        setExpenseItems((prev) =>
          prev.map((item) =>
            item.kind === 'base' ? { ...item, amount: match.chiqim } : item
          )
        )
      }
    }
  }

  const applyDefaultServiceRates = () => {
    const match = servicesList.find((s) => s.name === serviceType)
    if (!match) return

    if (canEditIncome) {
      setKirimStr(formatGroupedNumber(match.kirim || 0))
    }
    if (canEditExpenses) {
      setExpenseItems([
        {
          id: 'base-cost',
          label: 'Tannarx (asosiy xarajat)',
          amount: match.chiqim || 0,
          kind: 'base',
        },
        { id: 'state-duty', label: 'Davlat boji', amount: 0, kind: 'duty' },
      ])
    }
    toast.success(`"${match.name}" xizmati rasmiy tariflari yuklandi`)
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (saving) return

    if (!canManage) {
      toast.error("Siz faqat o'zingiz biriktirilgan arizalarni tahrirlay olasiz!")
      return
    }

    if (!firstName.trim()) {
      toast.error('Mijoz ismini kiritish majburiy!')
      scrollToSection('client')
      return
    }

    setSaving(true)
    try {
      const finalKirim = canEditIncome
        ? financials.revenue
        : Number(client.service_price ?? client.amount ?? 0)
      const finalChiqim = isSuperAdmin
        ? financials.cost
        : Number(client.service_cost || 0)

      const verifiedSummary = computeEditModalFinancials(finalKirim, [
        { id: 'total', label: 'Total', amount: finalChiqim, kind: 'base' },
      ])

      const safeStatus: ClientStatus = alreadyCompleted
        ? 'completed'
        : status === 'completed'
        ? client.status === 'completed'
          ? 'pending'
          : client.status
        : status

      const safePaymentStatus: PaymentStatus = alreadyCompleted
        ? 'paid'
        : paymentStatus === 'paid'
        ? 'pending'
        : paymentStatus

      const financialPayload: Partial<Client> =
        isSuperAdmin || !alreadyCompleted
          ? {
              service_price: verifiedSummary.revenue,
              amount: verifiedSummary.revenue,
              service_cost: verifiedSummary.cost,
              net_profit: verifiedSummary.netProfit,
              ...(isSuperAdmin
                ? {
                    manager_commission_amount: verifiedSummary.managerCommission,
                    manager_commission_rate: 40,
                  }
                : {}),
            }
          : {}

      const cleanData: Partial<Client> = {
        first_name: firstName.trim(),
        last_name: lastName.trim() || '',
        phone: phone.trim() || null,
        service_type: serviceType.trim() || null,
        ...financialPayload,
        ...(isSuperAdmin
          ? {
              status: safeStatus,
              payment_status: alreadyCompleted ? 'completed' : safePaymentStatus,
              assigned_to: assignedTo || null,
            }
          : {}),
        notes: notes.trim() || null,
      }

      const updated = await updateClientMutation.mutateAsync({
        id: client.id,
        data: cleanData,
      })

      // Persist itemized expense labels locally once Firestore save succeeds
      if (isSuperAdmin) {
        saveExpenseBreakdownCache(client.id, expenseItems)
      }

      // Log activity in Firestore
      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: profile?.id || (user as any)?.uid || '',
          manager_id:
            (isSuperAdmin ? assignedTo : client.assigned_to) || client.created_by || null,
          action: 'update',
          entity_type: 'client',
          entity_id: client.id,
          description: `Ariza moliyaviy ma'lumotlari tahrirlandi: ${firstName.trim()} ${lastName.trim()} (Kirim: ${formatUzbekCurrency(verifiedSummary.revenue)}, Chiqim: ${formatUzbekCurrency(verifiedSummary.cost)})`,
          created_at: new Date().toISOString(),
        })
      } catch {
        // Non-blocking audit log write
      }

      toast.success(
        `Ariza muvaffaqiyatli saqlandi! Kirim: ${formatUzbekCurrency(verifiedSummary.revenue)}, Chiqim: ${formatUzbekCurrency(verifiedSummary.cost)}`
      )

      if (onSaved) {
        onSaved(updated)
      }
      onClose()
    } catch (err: any) {
      toast.error(err?.message || "Arizani saqlashda xatolik ro'y berdi")
    } finally {
      setSaving(false)
    }
  }

  const matchedService = servicesList.find((s) => s.name === serviceType)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-application-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6"
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[3px] transition-opacity"
        onClick={() => {
          if (!saving) onClose()
        }}
      />

      {/* Modal Container */}
      <div className="edit-application-modal-root relative flex max-h-[94vh] sm:max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[22px] border border-indigo-100/90 bg-[#F5F6FC] text-slate-900 shadow-[0_24px_64px_-16px_rgba(30,27,75,0.35)]">
        {/* STICKY HEADER */}
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-indigo-100/80 bg-white px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
              <SquarePen size={20} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h2
                id="edit-application-modal-title"
                className="truncate text-base sm:text-lg font-extrabold tracking-tight text-slate-900"
              >
                Arizani Tahrirlash
              </h2>
              <p className="truncate text-xs sm:text-[13px] text-slate-500">
                Kirim, chiqim, foyda va ariza ma&apos;lumotlarini yangilash
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Modalni yopish"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </header>

        {/* PINNED 4-SECTION NAVIGATION BAR */}
        <nav
          aria-label="Ariza bo'limlari"
          className="shrink-0 border-b border-indigo-100/75 bg-[#F5F6FC] px-4 py-3 sm:px-6"
        >
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-2.5">
            {SECTION_TABS.map(({ id, step, label, fullLabel, Icon }) => {
              const isActive = activeSection === id
              return (
                <button
                  key={id}
                  type="button"
                  title={fullLabel}
                  aria-current={isActive ? 'step' : undefined}
                  onClick={() => scrollToSection(id)}
                  className={clsx(
                    'flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-[13px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                    isActive
                      ? 'border-transparent bg-gradient-to-r from-[#5B47E0] to-[#6D28D9] text-white shadow-sm shadow-indigo-500/25'
                      : 'border-slate-200/90 bg-white text-slate-700 shadow-2xs hover:border-indigo-300 hover:text-indigo-700'
                  )}
                >
                  <Icon
                    size={15}
                    className={clsx(
                      'shrink-0',
                      isActive ? 'text-white' : 'text-slate-500'
                    )}
                  />
                  <span className="truncate">
                    {step}. {label}
                  </span>
                </button>
              )
            })}
          </div>
        </nav>

        {/* SCROLLABLE FORM CONTENT */}
        <div
          ref={scrollContainerRef}
          onScroll={handleBodyScroll}
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5"
        >
          <form
            id="edit-application-form"
            onSubmit={handleSubmit}
            className="space-y-5"
          >
            {/* Permission warning if user cannot manage this record */}
            {!canManage && (
              <div
                role="alert"
                className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-700"
              >
                <AlertCircle size={17} className="shrink-0 text-rose-600" />
                <span>
                  Siz faqat o&apos;zingiz kiritgan yoki sizga biriktirilgan arizalarni
                  tahrirlay olasiz.
                </span>
              </div>
            )}

            {/* Section 1: Client Information */}
            <ClientInfoSection
              sectionRef={clientSectionRef}
              firstName={firstName}
              lastName={lastName}
              phone={phone}
              serviceType={serviceType}
              servicesList={servicesList}
              matchedService={matchedService}
              disabled={!canManage}
              onFirstNameChange={setFirstName}
              onLastNameChange={setLastName}
              onPhoneChange={setPhone}
              onServiceSelect={handleServiceSelect}
              onApplyDefaultRates={applyDefaultServiceRates}
            />

            {/* Section 2: Financial Accounting (Kirim, Chiqim, Profit Distribution) */}
            <FinancialAccountingSection
              sectionRef={financialSectionRef}
              kirimStr={kirimStr}
              expenseItems={expenseItems}
              financials={financials}
              isSuperAdmin={isSuperAdmin}
              canEditIncome={canEditIncome}
              canEditExpenses={canEditExpenses}
              onKirimChange={handleKirimChange}
              onAddKirimAmount={addKirimAmount}
              onResetKirim={resetKirim}
              onExpenseAmountChange={handleExpenseAmountChange}
              onExpenseLabelChange={handleExpenseLabelChange}
              onAddExpenseItem={handleAddExpenseItem}
              onRemoveExpenseItem={handleRemoveExpenseItem}
              onApplyDutyPreset={handleApplyDutyPreset}
              onResetAllExpenses={handleResetAllExpenses}
            />

            {/* Sections 3 & 4: Application Status, Assignment & Additional Notes */}
            <ApplicationDetailsSection
              statusSectionRef={statusSectionRef}
              notesSectionRef={notesSectionRef}
              client={client}
              profiles={profiles}
              isSuperAdmin={isSuperAdmin}
              canManage={canManage}
              alreadyCompleted={alreadyCompleted}
              status={status}
              paymentStatus={paymentStatus}
              assignedTo={assignedTo}
              notes={notes}
              onStatusChange={setStatus}
              onPaymentStatusChange={setPaymentStatus}
              onAssignedToChange={setAssignedTo}
              onNotesChange={setNotes}
            />
          </form>
        </div>

        {/* STICKY VISUALLY SEPARATED FOOTER */}
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-indigo-100/90 bg-white px-5 py-3.5 sm:px-6 sm:py-4">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200/95 bg-white px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={16} />
            <span>Bekor qilish</span>
          </button>

          <button
            type="submit"
            form="edit-application-form"
            disabled={saving || !canManage}
            className={clsx(
              'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2',
              saving || !canManage
                ? 'cursor-not-allowed bg-slate-400 shadow-none'
                : 'bg-emerald-600 shadow-emerald-600/25 hover:bg-emerald-700 active:scale-[0.98]'
            )}
          >
            {saving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Save size={16} />
            )}
            <span>{saving ? 'Saqlanmoqda...' : 'Bazaga Saqlash'}</span>
          </button>
        </footer>
      </div>
    </div>
  )
}
