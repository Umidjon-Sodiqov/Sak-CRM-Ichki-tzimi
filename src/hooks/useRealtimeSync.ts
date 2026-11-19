import { useEffect, useRef } from 'react'
import { collection, onSnapshot, limit, query, orderBy } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'

/**
 * useRealtimeSync
 * Subscribes to Firestore database in real-time.
 * Automatically invalidates and updates TanStack Query caches whenever
 * clients, expenses, payouts, security devices, or audit logs change.
 */
export function useRealtimeSync() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const initialized = useRef(false)

  useEffect(() => {
    if (!user) return

    const unsubscribers: (() => void)[] = []

    try {
      // 1. Clients Real-time Sync (Up to 1000 active clients)
      let initialClients = true
      const clientsQ = query(collection(db, 'clients'), limit(1000))
      const unsubClients = onSnapshot(
        clientsQ,
        (snapshot) => {
          if (initialClients) {
            initialClients = false
            return
          }
          if (snapshot.docChanges().length > 0) {
            qc.invalidateQueries({ queryKey: ['clients'] })
            qc.invalidateQueries({ queryKey: ['clients-stats'] })
            qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
            qc.invalidateQueries({ queryKey: ['partition_stats'] })
          }
        },
        (err) => console.warn('Realtime clients sync warning:', err)
      )
      unsubscribers.push(unsubClients)

      // 1b. Archived Clients Real-time Sync
      let initialArch = true
      const archQ = query(collection(db, 'archived_clients'), limit(1000))
      const unsubArch = onSnapshot(
        archQ,
        (snapshot) => {
          if (initialArch) {
            initialArch = false
            return
          }
          if (snapshot.docChanges().length > 0) {
            qc.invalidateQueries({ queryKey: ['archived_clients'] })
            qc.invalidateQueries({ queryKey: ['partition_stats'] })
          }
        },
        (err) => console.warn('Realtime archived sync warning:', err)
      )
      unsubscribers.push(unsubArch)

      // 2. Expenses Real-time Sync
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
            qc.invalidateQueries({ queryKey: ['expenses'] })
            qc.invalidateQueries({ queryKey: ['pl-statement'] })
          }
        },
        (err) => console.warn('Realtime expenses sync warning:', err)
      )
      unsubscribers.push(unsubExpenses)

      // 3. Manager Payouts Real-time Sync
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
            qc.invalidateQueries({ queryKey: ['payouts'] })
            qc.invalidateQueries({ queryKey: ['manager_payouts'] })
            qc.invalidateQueries({ queryKey: ['pl-statement'] })
          }
        },
        (err) => console.warn('Realtime payouts sync warning:', err)
      )
      unsubscribers.push(unsubPayouts)

      // 4. Approved Devices & Active Sessions Real-time Sync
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
            qc.invalidateQueries({ queryKey: ['security-devices'] })
            qc.invalidateQueries({ queryKey: ['security-stats'] })
            qc.invalidateQueries({ queryKey: ['pending-devices-overview'] })
          }
        },
        (err) => console.warn('Realtime devices sync warning:', err)
      )
      unsubscribers.push(unsubDevices)

      // 5. Security Audit Logs Real-time Sync
      let initialAudit = true
      const auditQ = query(collection(db, 'security_audit_logs'), limit(50))
      const unsubAudit = onSnapshot(
        auditQ,
        (snapshot) => {
          if (initialAudit) {
            initialAudit = false
            return
          }
          if (snapshot.docChanges().length > 0) {
            qc.invalidateQueries({ queryKey: ['security-audit'] })
            qc.invalidateQueries({ queryKey: ['recent-audit-overview'] })
          }
        },
        (err) => console.warn('Realtime audit sync warning:', err)
      )
      unsubscribers.push(unsubAudit)

      // 6. Services Catalog Real-time Sync (immediately propagates Super Admin service additions/edits to all staff)
      let initialServices = true
      const servicesQ = query(collection(db, 'services'), limit(500))
      const unsubServices = onSnapshot(
        servicesQ,
        (snapshot) => {
          if (initialServices) {
            initialServices = false
            return
          }
          if (snapshot.docChanges().length > 0) {
            qc.invalidateQueries({ queryKey: ['services'] })
          }
        },
        (err) => console.warn('Realtime services sync warning:', err)
      )
      unsubscribers.push(unsubServices)
    } catch (err) {
      console.warn('Realtime sync initialization error:', err)
    }

    return () => {
      unsubscribers.forEach((unsub) => {
        try {
          unsub()
        } catch (e) {}
      })
    }
  }, [user, qc])
}
