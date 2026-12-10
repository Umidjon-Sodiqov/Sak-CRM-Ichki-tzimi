import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import type { Client } from '../types'
import { isToday, parseISO } from 'date-fns'

export type PartitionBlockName =
  | 'all'
  | 'active_clients'
  | 'archived_clients'
  | 'flight_tickets'
  | 'sim_orders'
  | 'gov_services'
  | 'transport_services'

export interface PartitionStats {
  activeCount: number
  archivedCount: number
  flightsCount: number
  simCount: number
  settlementsCount: number
  paymentsCount: number
  logsCount: number
  lastPartitionRun: string | null
  healthStatus: 'optimal' | 'good' | 'needs_sweep'
  totalRecordsAcrossBlocks: number
}

/**
 * Determine the specific database block for a service / client
 */
export function determineClientPartitionBlock(
  serviceName?: string | null,
  serviceKind?: string | null,
  isArchived?: boolean
): PartitionBlockName {
  if (isArchived) return 'archived_clients'

  const s = (serviceName || '').toLowerCase()
  const kind = (serviceKind || '').toLowerCase()

  if (kind === 'flight' || s.includes('avia') || s.includes('chipta') || s.includes('reys')) {
    return 'flight_tickets'
  }
  if (kind === 'sim' || s.includes('sim ') || s.includes('sim-') || s.includes('simkarta') || s.includes('stc') || s.includes('mobily')) {
    return 'sim_orders'
  }
  if (s.includes('tonirovka') || s.includes('transport') || s.includes('yhh') || s.includes('avto') || s.includes('litsenziya')) {
    return 'transport_services'
  }
  if (s.includes('sudlanmagan') || s.includes('narkologiya') || s.includes('bogcha') || s.includes('ma\'lumot') || s.includes('diplom')) {
    return 'gov_services'
  }

  return 'active_clients'
}

/**
 * Get human-readable Uzbek label and icon metadata for partition blocks
 */
export const PARTITION_BLOCKS_META: Record<
  PartitionBlockName,
  { label: string; shortName: string; color: string; bg: string; border: string; desc: string }
> = {
  all: {
    label: 'Barcha faol arizalar',
    shortName: 'Hammasi',
    color: 'text-neutral-700',
    bg: 'bg-neutral-100',
    border: 'border-neutral-200',
    desc: 'Barcha joriy bo\'limlar',
  },
  active_clients: {
    label: 'Joriy arizalar bloki',
    shortName: 'Faol arizalar',
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    desc: 'Bugungi va jarayondagi tezkor arizalar',
  },
  gov_services: {
    label: 'Davlat xizmatlari bloki',
    shortName: 'Davlat xizmatlari',
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    desc: 'Sudlanmaganlik, narkologiya va rasmiy arizalar',
  },
  sim_orders: {
    label: 'SIM Karta & Aloqa bloki',
    shortName: 'SIM Karta',
    color: 'text-purple-700',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    desc: 'Saudiya, Turkiya va xalqaro SIM kartalar',
  },
  transport_services: {
    label: 'Avtotransport bloki',
    shortName: 'Avtotransport',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    desc: 'Tonirovka, litsenziyalar va transport arizalari',
  },
  flight_tickets: {
    label: 'Aviabiletlar maxsus bloki',
    shortName: 'Aviabiletlar',
    color: 'text-sky-700',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
    desc: 'Reyslar, yo\'lovchilar va mustaqil aviabiletlar',
  },
  archived_clients: {
    label: 'Arxiv arizalar bloki',
    shortName: 'Arxiv bloki',
    color: 'text-slate-700',
    bg: 'bg-slate-100',
    border: 'border-slate-300',
    desc: 'O\'tgan sanalar va yakunlangan tarixiy arizalar',
  },
}

/**
 * Smart Database Partition Manager
 * Separates data into isolated, modular collections (blocks):
 * - Block 1: `clients` (Active & in-progress orders - kept lightweight for max speed)
 * - Block 2: `archived_clients` (Historical & archived records - loaded only when opening Archive)
 * - Block 3: `flight_tickets` (Specialized flight tickets & passengers)
 * - Block 4: `sim_orders` (SIM card orders & foreign numbers)
 * - Block 5: `daily_settlements` (Cashier & shift closures)
 * - Block 6: `payments` (Financial payment transactions)
 * - Block 7: `activity_logs` (Audit monitoring & employee activity)
 */
export class DatabasePartitionManager {
  private static isRunning = false

  /**
   * Run smart partitioning sweep:
   * Migrates completed / past-day records from `clients` to `archived_clients` block,
   * synchronizes SIM orders into dedicated `sim_orders` block.
   */
  public static async runPartitionSweep(options?: {
    staffId?: string
    isPrivileged?: boolean
  }): Promise<{
    migrated: number
    simSynced: number
    activeRemaining: number
    totalArchived: number
  }> {
    if (this.isRunning) {
      return { migrated: 0, simSynced: 0, activeRemaining: 0, totalArchived: 0 }
    }
    this.isRunning = true

    try {
      const staffId = options?.staffId || ''
      const isPrivileged = options?.isPrivileged ?? false
      const activeRef = collection(db, 'clients')
      const archiveRef = collection(db, 'archived_clients')

      let docsToSweep: Array<{ id: string; ref: any; data: Client }> = []
      if (isPrivileged || !staffId) {
        const snapshot = await getDocs(activeRef)
        docsToSweep = snapshot.docs.map((d) => ({ id: d.id, ref: d.ref, data: d.data() as Client }))
      } else {
        const [assignedSnap, createdSnap] = await Promise.all([
          getDocs(query(activeRef, where('assigned_to', '==', staffId))),
          getDocs(query(activeRef, where('created_by', '==', staffId))),
        ])
        const seen = new Set<string>()
        ;[...assignedSnap.docs, ...createdSnap.docs].forEach((d) => {
          if (!seen.has(d.id)) {
            seen.add(d.id)
            docsToSweep.push({ id: d.id, ref: d.ref, data: d.data() as Client })
          }
        })
      }

      let migratedCount = 0
      let simSyncedCount = 0

      // Batch processing (up to 300 per batch for safe Firestore limits)
      let batch = writeBatch(db)
      let batchCount = 0

      for (const docSnap of docsToSweep) {
        const data = docSnap.data
        const id = docSnap.id

        const isExplicitlyArchived = data.is_archived === true
        const isPastDay = data.created_at ? !isToday(parseISO(data.created_at)) : false
        const isCompleted = (data.status as string) === 'completed' || (data.status as string) === 'archived'

        // Check if SIM service
        const isSim =
          data.service_type?.toLowerCase().includes('sim') ||
          Boolean(data.sim_details?.operator)

        if (isSim) {
          // Mirror to sim_orders partition collection
          const simDocRef = doc(db, 'sim_orders', id)
          batch.set(
            simDocRef,
            {
              ...data,
              id,
              partition_block: 'sim_orders',
              updated_at: new Date().toISOString(),
            },
            { merge: true }
          )
          simSyncedCount++
          batchCount++
        }

        // If the client is archived or from a past date and completed, partition into archive block
        if (isExplicitlyArchived || (isPastDay && isCompleted)) {
          const archiveDocRef = doc(db, 'archived_clients', id)
          const archivedData = {
            ...data,
            id,
            is_archived: true,
            archived_at: data.archived_at || new Date().toISOString(),
            partition_block: 'archived_clients',
            updated_at: new Date().toISOString(),
          }

          batch.set(archiveDocRef, archivedData, { merge: true })

          // Delete from active clients collection to keep active workspace fast
          batch.delete(docSnap.ref)

          migratedCount++
          batchCount++
        }

        if (batchCount >= 250) {
          await batch.commit()
          batch = writeBatch(db)
          batchCount = 0
        }
      }

      if (batchCount > 0) {
        await batch.commit()
      }

      // Record partition run timestamp in localStorage and system_metadata (admins only)
      const nowStr = new Date().toISOString()
      try {
        localStorage.setItem('crm_last_partition_run', nowStr)
        if (isPrivileged) {
          await setDoc(
            doc(db, 'system_metadata', 'partition_stats'),
            {
              last_sweep: nowStr,
              migrated_last_sweep: migratedCount,
              sim_synced_last_sweep: simSyncedCount,
            },
            { merge: true }
          )
        }
      } catch (e) {}

      // Get updated counts
      const stats = await this.getPartitionStats({ staffId, isPrivileged })

      return {
        migrated: migratedCount,
        simSynced: simSyncedCount,
        activeRemaining: stats.activeCount,
        totalArchived: stats.archivedCount,
      }
    } catch (error) {
      console.warn('Partition sweep warning:', error)
      return { migrated: 0, simSynced: 0, activeRemaining: 0, totalArchived: 0 }
    } finally {
      this.isRunning = false
    }
  }

  /**
   * Get stats for all database partition blocks
   */
  public static async getPartitionStats(options?: {
    staffId?: string
    isPrivileged?: boolean
  }): Promise<PartitionStats> {
    try {
      const staffId = options?.staffId || ''
      const isPrivileged = options?.isPrivileged ?? false

      if (!isPrivileged && !staffId) {
        return {
          activeCount: 0,
          archivedCount: 0,
          flightsCount: 0,
          simCount: 0,
          settlementsCount: 0,
          paymentsCount: 0,
          logsCount: 0,
          lastPartitionRun: null,
          healthStatus: 'optimal',
          totalRecordsAcrossBlocks: 0,
        }
      }

      if (isPrivileged) {
        const [
          activeSnap,
          archiveSnap,
          flightsSnap,
          simSnap,
          settleSnap,
          paySnap,
          logsSnap,
        ] = await Promise.all([
          getDocs(collection(db, 'clients')),
          getDocs(collection(db, 'archived_clients')),
          getDocs(collection(db, 'flight_tickets')),
          getDocs(collection(db, 'sim_orders')).catch(() => ({ size: 0 })),
          getDocs(collection(db, 'daily_settlements')),
          getDocs(collection(db, 'payments')),
          getDocs(collection(db, 'activity_logs')).catch(() => ({ size: 0 })),
        ])

        const activeCount = activeSnap.size
        const archivedCount = archiveSnap.size
        const flightsCount = flightsSnap.size
        const simCount = simSnap.size
        const settlementsCount = settleSnap.size
        const paymentsCount = paySnap.size
        const logsCount = logsSnap.size

        const totalRecordsAcrossBlocks =
          activeCount +
          archivedCount +
          flightsCount +
          simCount +
          settlementsCount +
          paymentsCount +
          logsCount

        let healthStatus: 'optimal' | 'good' | 'needs_sweep' = 'optimal'
        if (activeCount > 100) healthStatus = 'needs_sweep'
        else if (activeCount > 50) healthStatus = 'good'

        return {
          activeCount,
          archivedCount,
          flightsCount,
          simCount,
          settlementsCount,
          paymentsCount,
          logsCount,
          lastPartitionRun: localStorage.getItem('crm_last_partition_run') || null,
          healthStatus,
          totalRecordsAcrossBlocks,
        }
      }

      // Scoped queries for Manager role
      const countMerged = async (colName: string, fields: string[]) => {
        try {
          const snaps = await Promise.all(
            fields.map((f) => getDocs(query(collection(db, colName), where(f, '==', staffId))))
          )
          const ids = new Set<string>()
          snaps.forEach((s) => s.docs.forEach((d) => ids.add(d.id)))
          return ids.size
        } catch {
          return 0
        }
      }

      const [
        activeCount,
        archivedCount,
        flightsCount,
        simCount,
        settlementsCount,
        paymentsCount,
        logsCount,
      ] = await Promise.all([
        countMerged('clients', ['assigned_to', 'created_by']),
        countMerged('archived_clients', ['assigned_to', 'created_by']),
        countMerged('flight_tickets', ['manager_id']),
        countMerged('sim_orders', ['assigned_to', 'created_by']),
        countMerged('daily_settlements', ['manager_id']),
        countMerged('payments', ['created_by', 'manager_id']),
        countMerged('activity_logs', ['user_id']),
      ])

      const totalRecordsAcrossBlocks =
        activeCount +
        archivedCount +
        flightsCount +
        simCount +
        settlementsCount +
        paymentsCount +
        logsCount

      // Health status: if active count is high (> 150) and archive is small, sweep is recommended
      let healthStatus: 'optimal' | 'good' | 'needs_sweep' = 'optimal'
      if (activeCount > 100) {
        healthStatus = 'needs_sweep'
      } else if (activeCount > 50) {
        healthStatus = 'good'
      }

      return {
        activeCount,
        archivedCount,
        flightsCount,
        simCount,
        settlementsCount,
        paymentsCount,
        logsCount,
        lastPartitionRun: localStorage.getItem('crm_last_partition_run') || null,
        healthStatus,
        totalRecordsAcrossBlocks,
      }
    } catch (e) {
      return {
        activeCount: 0,
        archivedCount: 0,
        flightsCount: 0,
        simCount: 0,
        settlementsCount: 0,
        paymentsCount: 0,
        logsCount: 0,
        lastPartitionRun: null,
        healthStatus: 'optimal',
        totalRecordsAcrossBlocks: 0,
      }
    }
  }
}

