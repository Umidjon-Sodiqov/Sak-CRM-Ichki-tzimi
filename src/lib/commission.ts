import { doc, getDocs, setDoc, collection, runTransaction } from 'firebase/firestore'
import { db } from './firebase'
import { format } from 'date-fns'
import { toSafeDate, toSafeTimeMs, isSafeToday, safeFormatDate } from './dateUtils'
import type { Client, Profile } from '../types'

export const COMMISSION_RATE = 0.40 // 40% net profit share for managers

export interface ClientFinancials {
  revenue: number
  cost: number
  netProfit: number
  commission: number
  commissionRate: number
}

function toFiniteNonNegative(val: unknown): number {
  const num = Number(val)
  if (!Number.isFinite(num) || num <= 0) return 0
  return Math.round(num)
}

/**
 * Calculates revenue, expenses (cost), net profit (sof foyda) and 40% commission
 */
export function calculateClientFinancials(client: {
  service_price?: number | null
  service_cost?: number | null
  amount?: number | null
}): ClientFinancials {
  const rawPrice = client.service_price !== null && client.service_price !== undefined
    ? client.service_price
    : client.amount
  const revenue = toFiniteNonNegative(rawPrice)
  const cost = toFiniteNonNegative(client.service_cost)
  const netProfit = Math.max(0, revenue - cost)
  const commission = Math.round(netProfit * COMMISSION_RATE)

  return {
    revenue,
    cost,
    netProfit,
    commission,
    commissionRate: 40,
  }
}

export interface DailyCommissionRecord {
  date: string
  dateFormatted: string
  dayOfWeek: string
  timeFormatted: string
  dateTimeFormatted: string
  isToday: boolean
  isYesterday: boolean
  clientCount: number
  revenue: number
  cost: number
  netProfit: number
  commission: number
  isSettled: boolean
  settledAt?: string | null
  settledByName?: string | null
  clients?: (Client & { calculatedCommission: number; calculatedProfit: number })[]
}

export interface DailySettlement {
  id: string // `${managerId}_${date}`
  manager_id: string
  manager_name: string
  date: string // YYYY-MM-DD
  status: 'received' | 'pending' // 'olindi' | 'kutilmoqda'
  settled_at: string
  settled_by_name: string
  settled_by_id?: string
  revenue?: number
  cost?: number
  net_profit?: number
  commission?: number
  client_count?: number
}

export function getLocalDailySettlements(): Record<string, DailySettlement> {
  try {
    return JSON.parse(localStorage.getItem('crm_daily_settlements') || '{}')
  } catch {
    return {}
  }
}

export function saveLocalDailySettlements(data: Record<string, DailySettlement>) {
  try {
    localStorage.setItem('crm_daily_settlements', JSON.stringify(data))
    window.dispatchEvent(new CustomEvent('crm_settlements_changed'))
  } catch {}
}

export async function fetchDailySettlements(): Promise<Record<string, DailySettlement>> {
  const local = getLocalDailySettlements()
  try {
    const snap = await getDocs(collection(db, 'daily_settlements'))
    const result: Record<string, DailySettlement> = { ...local }
    snap.docs.forEach((d) => {
      const data = d.data() as DailySettlement
      result[d.id] = { ...data, id: d.id }
    })
    saveLocalDailySettlements(result)
    return result
  } catch (e) {
    console.warn('fetchDailySettlements Firestore fallback to local:', e)
    return local
  }
}

export async function setDailySettlementStatus(params: {
  managerId: string
  managerName: string
  date: string
  status: 'received' | 'pending'
  adminUser?: { id?: string; name?: string }
  summary?: {
    revenue: number
    cost: number
    netProfit: number
    commission: number
    clientCount: number
  }
}): Promise<DailySettlement> {
  const docId = `${params.managerId}_${params.date}`
  const nowIso = new Date().toISOString()
  const settlement: DailySettlement = {
    id: docId,
    manager_id: params.managerId,
    manager_name: params.managerName,
    date: params.date,
    status: params.status,
    settled_at: nowIso,
    settled_by_name: params.adminUser?.name || 'Super Admin',
    settled_by_id: params.adminUser?.id || '',
    revenue: params.summary?.revenue || 0,
    cost: params.summary?.cost || 0,
    net_profit: params.summary?.netProfit || 0,
    commission: params.summary?.commission || 0,
    client_count: params.summary?.clientCount || 0,
  }

  // Update in Firestore
  try {
    await setDoc(doc(db, 'daily_settlements', docId), settlement, { merge: true })
  } catch (e) {
    console.warn('Save daily settlement to Firestore error:', e)
  }

  // Update in local cache
  const local = getLocalDailySettlements()
  local[docId] = settlement
  saveLocalDailySettlements(local)

  return settlement
}

export interface MonthlyCommissionRecord {
  monthKey: string // "YYYY-MM"
  monthName: string // e.g. "Oktabr 2026"
  year: number
  month: number
  clientCount: number
  workingDaysCount: number
  revenue: number
  cost: number
  netProfit: number
  commission: number
  settledCommission: number
  pendingCommission: number
  dailyRecords: DailyCommissionRecord[]
  clients: (Client & { calculatedCommission: number; calculatedProfit: number })[]
}

export interface ManagerCommissionStats {
  managerId: string
  managerName: string
  totalClientsCount: number
  todayClientsCount: number
  totalRevenue: number
  totalCost: number
  totalNetProfit: number
  totalCommission: number
  todayRevenue: number
  todayCost: number
  todayNetProfit: number
  todayCommission: number
  currentMonthCommission: number
  currentMonthClientsCount: number
  currentMonthNetProfit: number
  currentMonthRevenue: number
  averageMonthlyCommission: number
  bestMonth?: { monthName: string; commission: number } | null
  dailyBreakdown: DailyCommissionRecord[]
  monthlyBreakdown: MonthlyCommissionRecord[]
  clients: (Client & { calculatedCommission: number; calculatedProfit: number })[]
}

const uzbekMonths = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
]

const uzbekMonthsCapitalized = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'
]

const uzbekDays = [
  'Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'
]

export function formatUzDateOnly(dateStr: string): string {
  const d = toSafeDate(dateStr)
  if (!d) return dateStr || '-'
  const day = d.getDate()
  const month = uzbekMonths[d.getMonth()]
  const year = d.getFullYear()
  return `${day}-${month}, ${year}`
}

export function formatUzMonth(monthKey: string): string {
  try {
    const [yearStr, monthStr] = monthKey.split('-')
    const monthIdx = parseInt(monthStr, 10) - 1
    const monthName = uzbekMonthsCapitalized[monthIdx] || monthStr
    return `${monthName} ${yearStr}`
  } catch {
    return monthKey
  }
}

export function formatUzDateTime(isoStr?: string | null): string {
  if (!isoStr) return ''
  const d = toSafeDate(isoStr)
  if (!d) return String(isoStr || '')
  const day = d.getDate()
  const month = uzbekMonths[d.getMonth()]
  const year = d.getFullYear()
  const hours = String(d.getHours()).padStart(2, '0')
  const mins = String(d.getMinutes()).padStart(2, '0')
  return `${day}-${month}, ${year} • ${hours}:${mins}`
}

/**
 * Computes complete dynamic commission statistics for a specific manager from clients list
 */
export function computeManagerCommissions(
  managerId: string,
  managerName: string,
  allClients: Client[],
  settlementsMap?: Record<string, DailySettlement>
): ManagerCommissionStats {
  const settlements = settlementsMap || getLocalDailySettlements()
  const seenClientIds = new Set<string>()
  const managerClients = allClients.filter((c) => {
    if (!c || c.deleted_at) return false
    if (c.id) {
      if (seenClientIds.has(c.id)) return false
      seenClientIds.add(c.id)
    }
    return (
      c.assigned_to === managerId ||
      c.created_by === managerId ||
      (managerName && (
        c.manager_name?.toLowerCase() === managerName.toLowerCase() ||
        c.creator_name?.toLowerCase() === managerName.toLowerCase()
      ))
    )
  })

  let totalRevenue = 0
  let totalCost = 0
  let totalNetProfit = 0
  let totalCommission = 0

  let todayRevenue = 0
  let todayCost = 0
  let todayNetProfit = 0
  let todayCommission = 0
  let todayClientsCount = 0

  const now = new Date()
  const currentMonthKey = format(now, 'yyyy-MM')

  let currentMonthRevenue = 0
  let currentMonthCost = 0
  let currentMonthNetProfit = 0
  let currentMonthCommission = 0
  let currentMonthClientsCount = 0

  const dailyMap = new Map<string, {
    date: string
    clientCount: number
    revenue: number
    cost: number
    netProfit: number
    commission: number
    timestamps: number[]
    clients: (Client & { calculatedCommission: number; calculatedProfit: number })[]
  }>()

  const processedClients = managerClients.map((client) => {
    const financials = calculateClientFinancials(client)
    const isClientToday = isSafeToday(client.created_at)
    const dateKey = safeFormatDate(client.created_at, 'yyyy-MM-dd', format(now, 'yyyy-MM-dd'))
    const monthKey = dateKey.slice(0, 7)

    totalRevenue += financials.revenue
    totalCost += financials.cost
    totalNetProfit += financials.netProfit
    totalCommission += financials.commission

    if (isClientToday) {
      todayClientsCount += 1
      todayRevenue += financials.revenue
      todayCost += financials.cost
      todayNetProfit += financials.netProfit
      todayCommission += financials.commission
    }

    if (monthKey === currentMonthKey) {
      currentMonthClientsCount += 1
      currentMonthRevenue += financials.revenue
      currentMonthCost += financials.cost
      currentMonthNetProfit += financials.netProfit
      currentMonthCommission += financials.commission
    }

    const currentDay = dailyMap.get(dateKey) || {
      date: dateKey,
      clientCount: 0,
      revenue: 0,
      cost: 0,
      netProfit: 0,
      commission: 0,
      timestamps: [],
      clients: [],
    }

    const enrichedClient = {
      ...client,
      calculatedCommission: financials.commission,
      calculatedProfit: financials.netProfit,
    }

    currentDay.clientCount += 1
    currentDay.revenue += financials.revenue
    currentDay.cost += financials.cost
    currentDay.netProfit += financials.netProfit
    currentDay.commission += financials.commission
    currentDay.clients.push(enrichedClient)
    const clientTimeMs = toSafeTimeMs(client.created_at)
    if (clientTimeMs > 0) {
      currentDay.timestamps.push(clientTimeMs)
    }
    dailyMap.set(dateKey, currentDay)

    return enrichedClient
  })

  // Sort daily breakdown descending by date
  const todayKey = format(new Date(), 'yyyy-MM-dd')
  const yesterdayKey = format(new Date(Date.now() - 86400000), 'yyyy-MM-dd')

  const dailyBreakdown: (DailyCommissionRecord & {
    clients: (Client & { calculatedCommission: number; calculatedProfit: number })[]
  })[] = Array.from(dailyMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((day) => {
      const d = toSafeDate(day.date) || new Date()
      
      const timestamps = [...day.timestamps].sort((a, b) => a - b)
      let timeFormatted = ''
      if (timestamps.length > 0) {
        const first = safeFormatDate(timestamps[0], 'HH:mm', '09:00')
        const last = safeFormatDate(timestamps[timestamps.length - 1], 'HH:mm', '18:00')
        timeFormatted = timestamps.length === 1 ? first : `${first} – ${last}`
      } else {
        timeFormatted = '09:00 – 18:00'
      }

      const docId = `${managerId}_${day.date}`
      const settlement = settlements[docId]
      const isSettled = settlement?.status === 'received'

      return {
        ...day,
        dateFormatted: formatUzDateOnly(day.date),
        dayOfWeek: uzbekDays[d.getDay()] || '',
        timeFormatted,
        dateTimeFormatted: `${formatUzDateOnly(day.date)} • ${timeFormatted}`,
        isToday: day.date === todayKey,
        isYesterday: day.date === yesterdayKey,
        isSettled,
        settledAt: settlement?.settled_at || null,
        settledByName: settlement?.settled_by_name || null,
      }
    })

  // Monthly breakdown grouping
  const monthlyMap = new Map<string, {
    monthKey: string
    year: number
    month: number
    clientCount: number
    workingDaysCount: number
    revenue: number
    cost: number
    netProfit: number
    commission: number
    settledCommission: number
    pendingCommission: number
    dailyRecords: DailyCommissionRecord[]
    clients: (Client & { calculatedCommission: number; calculatedProfit: number })[]
  }>()

  dailyBreakdown.forEach((dayRec) => {
    const mKey = dayRec.date.slice(0, 7) // "YYYY-MM"
    const [yStr, mStr] = mKey.split('-')
    const year = parseInt(yStr, 10)
    const month = parseInt(mStr, 10)

    const existing = monthlyMap.get(mKey) || {
      monthKey: mKey,
      year,
      month,
      clientCount: 0,
      workingDaysCount: 0,
      revenue: 0,
      cost: 0,
      netProfit: 0,
      commission: 0,
      settledCommission: 0,
      pendingCommission: 0,
      dailyRecords: [],
      clients: [],
    }

    existing.workingDaysCount += 1
    existing.clientCount += dayRec.clientCount
    existing.revenue += dayRec.revenue
    existing.cost += dayRec.cost
    existing.netProfit += dayRec.netProfit
    existing.commission += dayRec.commission
    if (dayRec.isSettled) {
      existing.settledCommission += dayRec.commission
    } else {
      existing.pendingCommission += dayRec.commission
    }
    existing.dailyRecords.push(dayRec)
    if (dayRec.clients) {
      existing.clients.push(...dayRec.clients)
    }

    monthlyMap.set(mKey, existing)
  })

  const monthlyBreakdown: MonthlyCommissionRecord[] = Array.from(monthlyMap.values())
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    .map((m) => ({
      ...m,
      monthName: formatUzMonth(m.monthKey),
    }))

  let bestMonth: { monthName: string; commission: number } | null = null
  monthlyBreakdown.forEach((m) => {
    if (!bestMonth || m.commission > bestMonth.commission) {
      bestMonth = { monthName: m.monthName, commission: m.commission }
    }
  })

  const activeMonthsCount = monthlyBreakdown.length || 1
  const averageMonthlyCommission = Math.round(totalCommission / activeMonthsCount)

  return {
    managerId,
    managerName,
    totalClientsCount: managerClients.length,
    todayClientsCount,
    totalRevenue,
    totalCost,
    totalNetProfit,
    totalCommission,
    todayRevenue,
    todayCost,
    todayNetProfit,
    todayCommission,
    currentMonthCommission,
    currentMonthClientsCount,
    currentMonthNetProfit,
    currentMonthRevenue,
    averageMonthlyCommission,
    bestMonth,
    dailyBreakdown,
    monthlyBreakdown,
    clients: processedClients,
  }
}

/**
 * Persists the manager's 40% commission to Firestore and local storage profile
 */
export async function persistManagerCommission(
  managerId: string,
  clientData: {
    clientId: string
    clientName: string
    serviceType: string
    revenue: number
    cost: number
    netProfit: number
    commission: number
    dateStr?: string
  }
) {
  if (!managerId || !clientData.clientId) return null

  const commissionKey = `${managerId}_${clientData.clientId}`
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const nowIso = new Date().toISOString()

  // Local idempotency guard to avoid double-crediting even in offline/concurrent triggers
  try {
    const creditedRaw = localStorage.getItem('crm_credited_commission_ids')
    const creditedIds: string[] = creditedRaw ? JSON.parse(creditedRaw) : []
    if (creditedIds.includes(commissionKey)) {
      return null
    }
  } catch {}

  try {
    const commissionAmount = toFiniteNonNegative(clientData.commission)
    const revenueAmount = toFiniteNonNegative(clientData.revenue)
    const costAmount = toFiniteNonNegative(clientData.cost)
    const netProfitAmount = Math.max(0, revenueAmount - costAmount)

    let resultTotals: { updatedDailyCommission: number; updatedTotalCommission: number } | null = null

    // Atomic Firestore transaction: creates deterministic commission log and increments profile once
    try {
      const commRef = doc(db, 'manager_commissions', commissionKey)
      const profRef = doc(db, 'profiles', managerId)

      resultTotals = await runTransaction(db, async (tx) => {
        const existingComm = await tx.get(commRef)
        if (existingComm.exists()) {
          return null
        }

        const profSnap = await tx.get(profRef)
        const pData = profSnap.exists() ? (profSnap.data() as Profile) : null

        const prevTotalCommission = Number(pData?.total_commission || 0)
        const prevDailyCommission = pData?.last_commission_date === todayStr
          ? Number(pData?.daily_commission || 0)
          : 0
        const prevDailyClients = pData?.last_commission_date === todayStr
          ? Number(pData?.daily_clients_count || 0)
          : 0
        const prevTotalClients = Number(pData?.clients_count || 0)

        const updatedTotalCommission = prevTotalCommission + commissionAmount
        const updatedDailyCommission = prevDailyCommission + commissionAmount
        const updatedDailyClients = prevDailyClients + 1
        const updatedTotalClients = prevTotalClients + 1

        tx.set(commRef, {
          manager_id: managerId,
          client_id: clientData.clientId,
          client_name: clientData.clientName,
          service_type: clientData.serviceType,
          revenue: revenueAmount,
          cost: costAmount,
          net_profit: netProfitAmount,
          commission_rate: 40,
          commission_amount: commissionAmount,
          date: clientData.dateStr || todayStr,
          created_at: nowIso,
        })

        if (pData && pData.is_active !== false && !pData.is_deleted && !pData.deleted_at) {
          tx.update(profRef, {
            total_commission: updatedTotalCommission,
            daily_commission: updatedDailyCommission,
            daily_clients_count: updatedDailyClients,
            clients_count: updatedTotalClients,
            last_commission_date: todayStr,
            commission_rate: 40,
            updated_at: nowIso,
          })
        }

        return { updatedDailyCommission, updatedTotalCommission }
      })

      if (resultTotals === null) {
        // Already credited previously
        return null
      }
    } catch (txErr) {
      console.warn('Firestore commission transaction fallback to local:', txErr)
    }

    // Record key locally as credited
    try {
      const creditedRaw = localStorage.getItem('crm_credited_commission_ids')
      const creditedIds: string[] = creditedRaw ? JSON.parse(creditedRaw) : []
      if (!creditedIds.includes(commissionKey)) {
        const nextIds = [commissionKey, ...creditedIds].slice(0, 1000)
        localStorage.setItem('crm_credited_commission_ids', JSON.stringify(nextIds))
      }
    } catch {}

    // Fallback calculation if Firestore transaction could not run (offline)
    let fallbackTotals = resultTotals
    if (!fallbackTotals) {
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const currentProfile: Profile | null =
        localStaff.find((s: any) => s.id === managerId) ||
        localUsers.find((u: any) => u.id === managerId) ||
        null

      const prevTotalCommission = Number(currentProfile?.total_commission || 0)
      const prevDailyCommission = currentProfile?.last_commission_date === todayStr
        ? Number(currentProfile?.daily_commission || 0)
        : 0
      fallbackTotals = {
        updatedDailyCommission: prevDailyCommission + commissionAmount,
        updatedTotalCommission: prevTotalCommission + commissionAmount,
      }
    }

    // Update local profile & staff cache
    const localProfileStr = localStorage.getItem('crm_local_profile')
    if (localProfileStr) {
      try {
        const lp = JSON.parse(localProfileStr)
        if (lp.id === managerId) {
          localStorage.setItem(
            'crm_local_profile',
            JSON.stringify({
              ...lp,
              total_commission: fallbackTotals.updatedTotalCommission,
              daily_commission: fallbackTotals.updatedDailyCommission,
              last_commission_date: todayStr,
              updated_at: nowIso,
            })
          )
        }
      } catch (e) {}
    }

    const localStaffStr = localStorage.getItem('crm_local_staff')
    if (localStaffStr) {
      try {
        const staff = JSON.parse(localStaffStr)
        const updated = staff.map((s: any) =>
          s.id === managerId
            ? {
                ...s,
                total_commission: fallbackTotals!.updatedTotalCommission,
                daily_commission: fallbackTotals!.updatedDailyCommission,
                last_commission_date: todayStr,
                updated_at: nowIso,
              }
            : s
        )
        localStorage.setItem('crm_local_staff', JSON.stringify(updated))
      } catch (e) {}
    }

    return fallbackTotals
  } catch (error) {
    console.error('persistManagerCommission error:', error)
    return null
  }
}
