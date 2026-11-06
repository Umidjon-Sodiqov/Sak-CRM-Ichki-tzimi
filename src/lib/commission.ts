import { doc, getDoc, getDocs, updateDoc, setDoc, addDoc, collection } from 'firebase/firestore'
import { db } from './firebase'
import { format, isToday } from 'date-fns'
import { formatUzbekCurrency } from './services'
import { soundNotifier } from './sound'
import toast from 'react-hot-toast'
import type { Client, Profile } from '../types'

export const COMMISSION_RATE = 0.40 // 40% net profit share for managers

export interface ClientFinancials {
  revenue: number
  cost: number
  netProfit: number
  commission: number
  commissionRate: number
}

/**
 * Calculates revenue, expenses (cost), net profit (sof foyda) and 40% commission
 */
export function calculateClientFinancials(client: {
  service_price?: number | null
  service_cost?: number | null
  amount?: number | null
}): ClientFinancials {
  const revenue = Math.max(0, Number(client.service_price || client.amount || 0))
  const cost = Math.max(0, Number(client.service_cost || 0))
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
  try {
    const d = new Date(dateStr)
    const day = d.getDate()
    const month = uzbekMonths[d.getMonth()]
    const year = d.getFullYear()
    return `${day}-${month}, ${year}`
  } catch {
    return dateStr
  }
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
  try {
    const d = new Date(isoStr)
    const day = d.getDate()
    const month = uzbekMonths[d.getMonth()]
    const year = d.getFullYear()
    const hours = String(d.getHours()).padStart(2, '0')
    const mins = String(d.getMinutes()).padStart(2, '0')
    return `${day}-${month}, ${year} • ${hours}:${mins}`
  } catch {
    return isoStr || ''
  }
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
  const managerClients = allClients.filter((c) => {
    if (c.deleted_at) return false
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
    const clientDateObj = client.created_at ? new Date(client.created_at) : new Date()
    const isClientToday = client.created_at ? isToday(clientDateObj) : false
    const dateKey = client.created_at ? format(clientDateObj, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd')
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
    if (client.created_at) {
      currentDay.timestamps.push(new Date(client.created_at).getTime())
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
      const d = new Date(day.date + 'T12:00:00')
      
      const timestamps = [...day.timestamps].sort((a, b) => a - b)
      let timeFormatted = ''
      if (timestamps.length > 0) {
        const first = format(new Date(timestamps[0]), 'HH:mm')
        const last = format(new Date(timestamps[timestamps.length - 1]), 'HH:mm')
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
  if (!managerId) return

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const nowIso = new Date().toISOString()

  try {
    // 1. Fetch current profile from Firestore or local
    let currentProfile: Profile | null = null
    try {
      const profileSnap = await getDoc(doc(db, 'profiles', managerId))
      if (profileSnap.exists()) {
        currentProfile = { id: profileSnap.id, ...profileSnap.data() } as Profile
      }
    } catch (e) {
      console.warn('Could not read profile from Firestore, using local cache:', e)
    }

    if (!currentProfile) {
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      currentProfile = localStaff.find((s: any) => s.id === managerId) ||
                       localUsers.find((u: any) => u.id === managerId) || null
    }

    const prevTotalCommission = Number(currentProfile?.total_commission || 0)
    const prevDailyCommission = currentProfile?.last_commission_date === todayStr
      ? Number(currentProfile?.daily_commission || 0)
      : 0
    const prevDailyClients = currentProfile?.last_commission_date === todayStr
      ? Number(currentProfile?.daily_clients_count || 0)
      : 0
    const prevTotalClients = Number(currentProfile?.clients_count || 0)

    const updatedTotalCommission = prevTotalCommission + clientData.commission
    const updatedDailyCommission = prevDailyCommission + clientData.commission
    const updatedDailyClients = prevDailyClients + 1
    const updatedTotalClients = prevTotalClients + 1

    const updates: Partial<Profile> = {
      total_commission: updatedTotalCommission,
      daily_commission: updatedDailyCommission,
      daily_clients_count: updatedDailyClients,
      clients_count: updatedTotalClients,
      last_commission_date: todayStr,
      commission_rate: 40,
      updated_at: nowIso,
    }

    // Update in Firestore only if profile exists and is active (NEVER resurrect deleted manager)
    try {
      const profSnap = await getDoc(doc(db, 'profiles', managerId))
      if (profSnap.exists()) {
        const pData = profSnap.data()
        if (pData.is_active !== false && !pData.is_deleted && !pData.deleted_at) {
          await updateDoc(doc(db, 'profiles', managerId), updates)
        }
      }
    } catch (e) {
      console.warn('Persist commission in Firestore note:', e)
    }

    // Save individual commission log entry in manager_commissions
    try {
      await addDoc(collection(db, 'manager_commissions'), {
        manager_id: managerId,
        client_id: clientData.clientId,
        client_name: clientData.clientName,
        service_type: clientData.serviceType,
        revenue: clientData.revenue,
        cost: clientData.cost,
        net_profit: clientData.netProfit,
        commission_rate: 40,
        commission_amount: clientData.commission,
        date: todayStr,
        created_at: nowIso,
      })
    } catch (e) {
      console.warn('Save commission log entry in Firestore note:', e)
    }

    // Update local profile & staff cache
    const localProfileStr = localStorage.getItem('crm_local_profile')
    if (localProfileStr) {
      try {
        const lp = JSON.parse(localProfileStr)
        if (lp.id === managerId) {
          localStorage.setItem('crm_local_profile', JSON.stringify({ ...lp, ...updates }))
        }
      } catch (e) {}
    }

    const localStaffStr = localStorage.getItem('crm_local_staff')
    if (localStaffStr) {
      try {
        const staff = JSON.parse(localStaffStr)
        const updated = staff.map((s: any) => s.id === managerId ? { ...s, ...updates } : s)
        localStorage.setItem('crm_local_staff', JSON.stringify(updated))
      } catch (e) {}
    }

    return {
      updatedDailyCommission,
      updatedTotalCommission,
    }
  } catch (error) {
    console.error('persistManagerCommission error:', error)
    return null
  }
}
