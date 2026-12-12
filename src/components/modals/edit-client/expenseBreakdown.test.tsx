import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import ClientInfoSection from './ClientInfoSection'
import FinancialAccountingSection from './FinancialAccountingSection'
import ApplicationDetailsSection from './ApplicationDetailsSection'
import {
  computeEditModalFinancials,
  createCustomExpenseItem,
  createInitialExpenseItems,
  formatGroupedNumber,
  parseNumericInput,
  sumExpenseItems,
  type ExpenseItem,
} from './expenseBreakdown'
import { SERVICES_LIST } from '../../../lib/services'
import type { Client, Profile } from '../../../types'

const SAMPLE_CLIENT: Client = {
  id: 'client-edit-1',
  first_name: 'Sardor',
  last_name: 'Karimov',
  company: null,
  phone: '+998 90 123 45 67',
  email: null,
  status: 'pending',
  payment_status: 'pending',
  workflow_stage: 'created',
  assigned_to: 'prof_rayxona',
  created_by: 'prof_rayxona',
  service_type: '3x4 rasm',
  service_price: 30000,
  service_cost: 5000,
  amount: 30000,
  net_profit: 25000,
  notes: 'Tezkor ariza',
  tags: [],
  deleted_at: null,
  created_at: '2026-06-01T10:00:00.000Z',
  updated_at: '2026-06-01T10:00:00.000Z',
}

const SAMPLE_PROFILES: Profile[] = [
  {
    id: 'prof_rayxona',
    full_name: 'Rayxona Baxrono',
    avatar_url: null,
    phone: '+998 90 111 22 33',
    email: 'rayxona@crm.uz',
    role: 'manager',
    is_active: true,
    language: 'uz',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
]

describe('EditClientModal — Financial Calculations & Itemized Expense Breakdown', () => {
  it('computes Sof foyda, 40% manager commission, and 60% company share identically to commission.ts', () => {
    const items: ExpenseItem[] = [
      { id: 'base-cost', label: 'Tannarx (asosiy xarajat)', amount: 0, kind: 'base' },
      { id: 'state-duty', label: 'Davlat boji', amount: 5000, kind: 'duty' },
    ]
    const summary = computeEditModalFinancials(30000, items)

    expect(summary.revenue).toBe(30000)
    expect(summary.cost).toBe(5000)
    expect(summary.netProfit).toBe(25000)
    expect(summary.managerCommission).toBe(10000)
    expect(summary.companyShare).toBe(15000)
    expect(summary.isLoss).toBe(false)
  })

  it('prevents negative profit from generating positive commission and sums multiple expense rows', () => {
    const customRow = createCustomExpenseItem(2)
    const items: ExpenseItem[] = [
      { id: 'base-cost', label: 'Tannarx (asosiy xarajat)', amount: 20000, kind: 'base' },
      { id: 'state-duty', label: 'Davlat boji', amount: 11124, kind: 'duty' },
      { ...customRow, label: 'Kuryer yetkazib berish', amount: 15000 },
    ]
    expect(sumExpenseItems(items)).toBe(46124)

    const lossSummary = computeEditModalFinancials(30000, items)
    expect(lossSummary.cost).toBe(46124)
    expect(lossSummary.netProfit).toBe(0)
    expect(lossSummary.managerCommission).toBe(0)
    expect(lossSummary.companyShare).toBe(0)
    expect(lossSummary.isLoss).toBe(true)
    expect(lossSummary.rawDifference).toBe(-16124)
  })

  it('maps known state duty amounts into Davlat boji and preserves odd-number rounding (40% / 60%)', () => {
    const dutyItems = createInitialExpenseItems('client-duty-1', 11124)
    expect(sumExpenseItems(dutyItems)).toBe(11124)
    expect(dutyItems.find((i) => i.kind === 'duty')?.amount).toBe(11124)
    expect(dutyItems.find((i) => i.kind === 'base')?.amount).toBe(0)

    const oddSummary = computeEditModalFinancials(50000, dutyItems)
    const expectedProfit = 50000 - 11124 // 38876
    const expectedManager = Math.round(expectedProfit * 0.4) // 15550
    const expectedCompany = expectedProfit - expectedManager // 23326
    expect(oddSummary.netProfit).toBe(expectedProfit)
    expect(oddSummary.managerCommission).toBe(expectedManager)
    expect(oddSummary.companyShare).toBe(expectedCompany)
    expect(oddSummary.managerCommission + oddSummary.companyShare).toBe(oddSummary.netProfit)
  })

  it('parses and formats numeric inputs cleanly', () => {
    expect(parseNumericInput('30,000 so\'m')).toBe(30000)
    expect(parseNumericInput('11 124')).toBe(11124)
    expect(parseNumericInput('')).toBe(0)
    expect(formatGroupedNumber(500000)).toBe('500,000')
    expect(formatGroupedNumber(-100)).toBe('0')
  })
})

describe('EditClientModal — Redesigned Sections Render & RBAC Guards', () => {
  it('renders ClientInfoSection with generous inputs, icons, and Tarifni yuklash button', () => {
    const matched = SERVICES_LIST.find((s) => s.kirim > 0) || SERVICES_LIST[0]
    const html = renderToStaticMarkup(
      <ClientInfoSection
        sectionRef={{ current: null }}
        firstName="Sardor"
        lastName="Karimov"
        phone="+998 90 123 45 67"
        serviceType={matched.name}
        servicesList={SERVICES_LIST}
        matchedService={matched}
        onFirstNameChange={vi.fn()}
        onLastNameChange={vi.fn()}
        onPhoneChange={vi.fn()}
        onServiceSelect={vi.fn()}
        onApplyDefaultRates={vi.fn()}
      />
    )

    expect(html).toContain('Mijoz ma&#x27;lumotlari')
    expect(html).toContain('Tarifni yuklash')
    expect(html).toContain('py-3')
    expect(html).toContain('Sardor')
    expect(html).toContain('+998 90 123 45 67')
  })

  it('renders FinancialAccountingSection for Super Admin (editable Chiqim + add/remove) and Manager (locked Chiqim)', () => {
    const items: ExpenseItem[] = [
      { id: 'base-cost', label: 'Tannarx (asosiy xarajat)', amount: 0, kind: 'base' },
      { id: 'state-duty', label: 'Davlat boji', amount: 5000, kind: 'duty' },
    ]
    const financials = computeEditModalFinancials(30000, items)

    const superAdminHtml = renderToStaticMarkup(
      <FinancialAccountingSection
        sectionRef={{ current: null }}
        kirimStr="30,000"
        expenseItems={items}
        financials={financials}
        isSuperAdmin={true}
        canEditIncome={true}
        canEditExpenses={true}
        onKirimChange={vi.fn()}
        onAddKirimAmount={vi.fn()}
        onResetKirim={vi.fn()}
        onExpenseAmountChange={vi.fn()}
        onExpenseLabelChange={vi.fn()}
        onAddExpenseItem={vi.fn()}
        onRemoveExpenseItem={vi.fn()}
        onApplyDutyPreset={vi.fn()}
        onResetAllExpenses={vi.fn()}
      />
    )

    expect(superAdminHtml).toContain('+50,000')
    expect(superAdminHtml).toContain('+100,000')
    expect(superAdminHtml).toContain('+500,000')
    expect(superAdminHtml).toContain('Xarajat qo&#x27;shish')
    expect(superAdminHtml).toContain('Sof foyda')
    expect(superAdminHtml).toContain('Menejer ulushi (40%)')
    expect(superAdminHtml).toContain('Firma ulushi (60%)')
    expect(superAdminHtml).toContain('aria-label="Davlat boji xarajatini o&#x27;chirish"')

    const managerHtml = renderToStaticMarkup(
      <FinancialAccountingSection
        sectionRef={{ current: null }}
        kirimStr="30,000"
        expenseItems={items}
        financials={financials}
        isSuperAdmin={false}
        canEditIncome={true}
        canEditExpenses={false}
        onKirimChange={vi.fn()}
        onAddKirimAmount={vi.fn()}
        onResetKirim={vi.fn()}
        onExpenseAmountChange={vi.fn()}
        onExpenseLabelChange={vi.fn()}
        onAddExpenseItem={vi.fn()}
        onRemoveExpenseItem={vi.fn()}
        onApplyDutyPreset={vi.fn()}
        onResetAllExpenses={vi.fn()}
      />
    )

    expect(managerHtml).toContain('Qotirilgan')
    expect(managerHtml).not.toContain('Xarajat qo&#x27;shish')
  })

  it('renders ApplicationDetailsSection with Super Admin payment info banner and notes character counter', () => {
    const html = renderToStaticMarkup(
      <ApplicationDetailsSection
        statusSectionRef={{ current: null }}
        notesSectionRef={{ current: null }}
        client={SAMPLE_CLIENT}
        profiles={SAMPLE_PROFILES}
        isSuperAdmin={true}
        canManage={true}
        alreadyCompleted={false}
        status="pending"
        paymentStatus="pending"
        assignedTo="prof_rayxona"
        notes="Tezkor ariza"
        onStatusChange={vi.fn()}
        onPaymentStatusChange={vi.fn()}
        onAssignedToChange={vi.fn()}
        onNotesChange={vi.fn()}
      />
    )

    expect(html).toContain('Ariza holati')
    expect(html).toContain('To&#x27;lov holati')
    expect(html).toContain('Mas&#x27;ul menejer')
    expect(html).toContain('Rayxona Baxrono')
    expect(html).toContain('To&#x27;lov faqat Super Admin tasdig&#x27;i bilan yakunlanadi.')
    expect(html).toContain('Izohlar / Qo&#x27;shimcha ma&#x27;lumot')
    expect(html).toContain('12 / 500')
  })
})
