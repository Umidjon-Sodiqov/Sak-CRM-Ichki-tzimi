import { doc, getDoc, updateDoc, setDoc, addDoc, collection } from 'firebase/firestore'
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
  isToday: boolean
  isYesterday: boolean
  clientCount: number
  revenue: number
  cost: number
  netProfit: number
  commission: number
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
  dailyBreakdown: DailyCommissionRecord[]
  clients: (Client & { calculatedCommission: number; calculatedProfit: number })[]
}

const uzbekMonths = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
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

/**
 * Computes complete dynamic commission statistics for a specific manager from clients list
 */
export function computeManagerCommissions(
  managerId: string,
  managerName: string,
  allClients: Client[]
): ManagerCommissionStats {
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

  const dailyMap = new Map<string, {
    date: string
    clientCount: number
    revenue: number
    cost: number
    netProfit: number
    commission: number
  }>()

  const processedClients = managerClients.map((client) => {
    const financials = calculateClientFinancials(client)
    const isClientToday = client.created_at ? isToday(new Date(client.created_at)) : false
    const dateKey = client.created_at ? format(new Date(client.created_at), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd')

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

    const currentDay = dailyMap.get(dateKey) || {
      date: dateKey,
      clientCount: 0,
      revenue: 0,
      cost: 0,
      netProfit: 0,
      commission: 0,
    }

    currentDay.clientCount += 1
    currentDay.revenue += financials.revenue
    currentDay.cost += financials.cost
    currentDay.netProfit += financials.netProfit
    currentDay.commission += financials.commission
    dailyMap.set(dateKey, currentDay)

    return {
      ...client,
      calculatedCommission: financials.commission,
      calculatedProfit: financials.netProfit,
    }
  })

  // Sort daily breakdown descending by date
  const todayKey = format(new Date(), 'yyyy-MM-dd')
  const yesterdayKey = format(new Date(Date.now() - 86400000), 'yyyy-MM-dd')

  const dailyBreakdown: DailyCommissionRecord[] = Array.from(dailyMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((day) => {
      const d = new Date(day.date + 'T12:00:00')
      return {
        ...day,
        dateFormatted: formatUzDateOnly(day.date),
        dayOfWeek: uzbekDays[d.getDay()] || '',
        isToday: day.date === todayKey,
        isYesterday: day.date === yesterdayKey,
      }
    })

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
    dailyBreakdown,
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

    // Update in Firestore
    try {
      await updateDoc(doc(db, 'profiles', managerId), updates)
    } catch (e) {
      // If doc does not exist, use setDoc with merge
      try {
        await setDoc(doc(db, 'profiles', managerId), updates, { merge: true })
      } catch (err) {
        console.warn('Persist commission in Firestore fallback:', err)
      }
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
