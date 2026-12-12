import { calculateClientFinancials } from '../../../lib/commission'

export type EditModalSectionId = 'client' | 'financial' | 'status' | 'notes'

export type ExpenseItemKind = 'base' | 'duty' | 'custom'

export interface ExpenseItem {
  id: string
  label: string
  amount: number
  kind: ExpenseItemKind
}

export interface EditModalFinancialSummary {
  revenue: number
  cost: number
  netProfit: number
  managerCommission: number
  companyShare: number
  isLoss: boolean
  rawDifference: number
}

const EXPENSE_BREAKDOWN_STORAGE_KEY = 'crm_client_expense_breakdown_v1'
const KNOWN_DUTY_AMOUNTS = new Set([11124, 7416])

/**
 * Strips non-digit characters and parses a safe non-negative integer amount.
 */
export function parseNumericInput(value: string): number {
  const digits = String(value || '').replace(/\D/g, '')
  if (!digits) return 0
  const parsed = parseInt(digits, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

/**
 * Formats integer amounts with clear comma/space grouping for editable financial inputs.
 */
export function formatGroupedNumber(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0
  return safe.toLocaleString('en-US')
}

/**
 * Sums all expense item amounts into the single authoritative Chiqim (service_cost) total.
 */
export function sumExpenseItems(items: ExpenseItem[]): number {
  return items.reduce((total, item) => {
    const val = Number.isFinite(item.amount) && item.amount > 0 ? Math.round(item.amount) : 0
    return total + val
  }, 0)
}

/**
 * Centralized financial calculation for the Edit Application modal.
 * Delegates strictly to calculateClientFinancials() so the 40% manager commission
 * and 60% company share match Firestore, Cashier, and Commission Ledgers identically.
 */
export function computeEditModalFinancials(
  income: number,
  expenseItems: ExpenseItem[]
): EditModalFinancialSummary {
  const safeIncome = Number.isFinite(income) && income > 0 ? Math.round(income) : 0
  const totalCost = sumExpenseItems(expenseItems)
  const financials = calculateClientFinancials({
    service_price: safeIncome,
    service_cost: totalCost,
  })
  const companyShare = financials.netProfit - financials.commission
  const rawDifference = financials.revenue - financials.cost

  return {
    revenue: financials.revenue,
    cost: financials.cost,
    netProfit: financials.netProfit,
    managerCommission: financials.commission,
    companyShare,
    isLoss: rawDifference < 0,
    rawDifference,
  }
}

function readBreakdownCache(): Record<string, ExpenseItem[]> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {}
    const raw = window.localStorage.getItem(EXPENSE_BREAKDOWN_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function saveExpenseBreakdownCache(clientId: string, items: ExpenseItem[]): void {
  if (!clientId) return
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    const cache = readBreakdownCache()
    const sanitized: ExpenseItem[] = items.map((item) => ({
      id: item.id,
      label: item.label.trim() || 'Qo\'shimcha xarajat',
      amount: Math.max(0, Math.round(Number(item.amount) || 0)),
      kind: item.kind,
    }))
    cache[clientId] = sanitized
    // Keep cache compact (latest 300 clients)
    const keys = Object.keys(cache)
    if (keys.length > 300) {
      keys.slice(0, keys.length - 300).forEach((oldKey) => {
        delete cache[oldKey]
      })
    }
    window.localStorage.setItem(EXPENSE_BREAKDOWN_STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

/**
 * Creates the initial itemized Chiqim rows reconciled against Firestore's authoritative `service_cost`.
 * If a cached breakdown exists for this client and its sum matches Firestore `service_cost`,
 * restores the exact saved line items; otherwise initializes clean default rows summing to `service_cost`.
 */
export function createInitialExpenseItems(
  clientId: string,
  firestoreServiceCost: number
): ExpenseItem[] {
  const authoritativeCost =
    Number.isFinite(firestoreServiceCost) && firestoreServiceCost > 0
      ? Math.round(firestoreServiceCost)
      : 0

  const cache = readBreakdownCache()
  const cached = clientId ? cache[clientId] : undefined
  if (Array.isArray(cached) && cached.length > 0) {
    const validRows = cached.filter(
      (row) =>
        row &&
        typeof row.id === 'string' &&
        typeof row.label === 'string' &&
        typeof row.amount === 'number' &&
        Number.isFinite(row.amount) &&
        row.amount >= 0
    )
    if (validRows.length > 0 && sumExpenseItems(validRows) === authoritativeCost) {
      return validRows.map((row) => ({ ...row }))
    }
  }

  if (KNOWN_DUTY_AMOUNTS.has(authoritativeCost)) {
    return [
      { id: 'base-cost', label: 'Tannarx (asosiy xarajat)', amount: 0, kind: 'base' },
      { id: 'state-duty', label: 'Davlat boji', amount: authoritativeCost, kind: 'duty' },
    ]
  }

  return [
    { id: 'base-cost', label: 'Tannarx (asosiy xarajat)', amount: authoritativeCost, kind: 'base' },
    { id: 'state-duty', label: 'Davlat boji', amount: 0, kind: 'duty' },
  ]
}

/**
 * Generates a unique custom expense row appended when the user clicks "Xarajat qo'shish".
 */
export function createCustomExpenseItem(existingCount: number): ExpenseItem {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: `Qo'shimcha xarajat #${Math.max(1, existingCount - 1)}`,
    amount: 0,
    kind: 'custom',
  }
}
