import { useEffect } from 'react'
import { collection, onSnapshot, limit, query, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../lib/authAccessControl'

/**
 * useRealtimeSync
 * Subscribes to Firestore in real-time using role-scoped, bounded queries and
 * debounced query invalidation so navigation stays instant and never suffers
 * from urgent re-render storms or permission-denied listener noise.
 */
export function useRealtimeSync() {
  const { user, profile } = useAuth()
  const qc = useQueryClient()

  const userUid = (user as any)?.uid || ''
  const staffId = profile?.id || userUid
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)
  const isPrivilegedFinance = isAdmin || profile?.role === 'cashier'

  useEffect(() => {
    if (!userUid || !staffId) return

    const unsubscribers: Array<() => void> = []
    const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()

    const scheduleInvalidate = (groupKey: string, queryKeys: string[][]) => {
      const existing = pendingTimers.get(groupKey)
      if (existing) clearTimeout(existing)
      const timer = setTimeout(() => {
        pendingTimers.delete(groupKey)
        queryKeys.forEach((qk) => {
          qc.invalidateQueries({ queryKey: qk })
        })
      }, 150)
      pendingTimers.set(groupKey, timer)
    }

    try {
      // 1. Clients Real-time Sync (role-scoped so managers never hit permission-denied)
      let initialClients = true
      const clientsQ = isPrivilegedFinance
        ? query(collection(db, 'clients'), limit(500))
        : query(collection(db, 'clients'), where('assigned_to', '==', staffId), limit(300))

      const unsubClients = onSnapshot(
        clientsQ,
        (snapshot) => {
          if (initialClients) {
            initialClients = false
            return
          }
          if (snapshot.docChanges().length > 0) {
            scheduleInvalidate('clients', [
              ['clients'],
              ['clients-stats'],
              ['dashboard-stats'],
              ['partition_stats'],
            ])
          }
        },
        (err) => console.warn('Realtime clients sync warning:', err)
      )
      unsubscribers.push(unsubClients)

      // 2. Services Catalog Real-time Sync
      let initialServices = true
      const servicesQ = query(collection(db, 'services'), limit(300))
      const unsubServices = onSnapshot(
        servicesQ,
        (snapshot) => {
          if (initialServices) {
            initialServices = false
            return
          }
          if (snapshot.docChanges().length > 0) {
            scheduleInvalidate('services', [['services']])
          }
        },
        (err) => console.warn('Realtime services sync warning:', err)
      )
      unsubscribers.push(unsubServices)

      // 3. Finance-privileged realtime sync (expenses & payouts)
      if (isPrivilegedFinance) {
        let initialExpenses = true
        const expensesQ = query(collection(db, 'expenses'), limit(100))
        const unsubExpenses = onSnapshot(
          expensesQ,
          (snapshot) => {
            if (initialExpenses) {
              initialExpenses = false
              return
            }
            if (snapshot.docChanges().length > 0) {
              scheduleInvalidate('expenses', [['expenses'], ['pl-statement']])
            }
          },
          (err) => console.warn('Realtime expenses sync warning:', err)
        )
        unsubscribers.push(unsubExpenses)

        let initialPayouts = true
        const payoutsQ = query(collection(db, 'manager_payouts'), limit(100))
        const unsubPayouts = onSnapshot(
          payoutsQ,
          (snapshot) => {
            if (initialPayouts) {
              initialPayouts = false
              return
            }
            if (snapshot.docChanges().length > 0) {
              scheduleInvalidate('payouts', [['payouts'], ['manager_payouts'], ['pl-statement']])
            }
          },
          (err) => console.warn('Realtime payouts sync warning:', err)
        )
        unsubscribers.push(unsubPayouts)
      }

      // 4. Admin-only security devices sync (SecurityDashboard subscribes to audit logs when opened)
      if (isAdmin) {
        let initialDevices = true
        const devicesQ = query(collection(db, 'approved_devices'), limit(100))
        const unsubDevices = onSnapshot(
          devicesQ,
          (snapshot) => {
            if (initialDevices) {
              initialDevices = false
              return
            }
            if (snapshot.docChanges().length > 0) {
              scheduleInvalidate('devices', [
                ['security-devices'],
                ['security-stats'],
                ['pending-devices-overview'],
              ])
            }
          },
          (err) => console.warn('Realtime devices sync warning:', err)
        )
        unsubscribers.push(unsubDevices)
      }
    } catch (err) {
      console.warn('Realtime sync initialization error:', err)
    }

    return () => {
      pendingTimers.forEach((timer) => clearTimeout(timer))
      pendingTimers.clear()
      unsubscribers.forEach((unsub) => {
        try {
          unsub()
        } catch {}
      })
    }
  }, [userUid, staffId, isAdmin, isPrivilegedFinance, qc])
}
