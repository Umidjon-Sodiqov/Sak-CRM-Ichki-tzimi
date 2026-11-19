import { collection, doc, getDocs, setDoc, addDoc } from 'firebase/firestore'
import { db, sanitizeForFirestore } from './firebase'
import { getAuthBansFromCloud, isUserMatchedInBans } from './authAccessControl'
import type { Client, Profile, Payment } from '../types'
import { getDeletedServiceIds, normalizeServiceName, type ServiceDefinition } from './services'

/**
 * Auto-synchronization service between local storage backups and Firestore
 * Ensures that any data entered locally or on client-side gets uploaded to Cloud Firestore
 * and made available across all browsers, public preview links, and devices.
 */
class CloudSyncManager {
  private hasSynced = false

  public async syncAllToCloud() {
    if (this.hasSynced) return
    this.hasSynced = true

    try {
      await Promise.allSettled([
        this.syncClientsToFirestore(),
        this.syncStaffToFirestore(),
        this.syncServicesToFirestore(),
        this.syncPaymentsToFirestore(),
      ])
    } catch (err) {
      console.warn('Sync to cloud background note:', err)
    }
  }

  private async syncClientsToFirestore() {
    try {
      const snap = await getDocs(collection(db, 'clients'))
      const cloudIds = new Set(snap.docs.map((d) => d.id))

      const localClients: Client[] = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      if (!localClients.length) return

      const now = Date.now()
      // Only keep local clients that exist in cloud or were explicitly created offline in last 15 minutes
      const validLocalClients = localClients.filter((c) => {
        if (!c.id) return false
        if (cloudIds.has(c.id)) return true
        const createdMs = new Date(c.created_at || 0).getTime()
        return (now - createdMs < 15 * 60 * 1000) && (c.id.startsWith('client_') || (c as any).offline_created)
      })

      // Update local storage to get rid of zombie deleted clients
      localStorage.setItem('crm_local_clients', JSON.stringify(validLocalClients))

      // Only push new offline clients
      for (const client of validLocalClients) {
        if (!cloudIds.has(client.id)) {
          const clientData = {
            ...client,
            updated_at: new Date().toISOString(),
          }
          await setDoc(doc(db, 'clients', client.id), clientData, { merge: true })
        }
      }
    } catch (e) {
      console.warn('Could not sync local clients to firestore:', e)
    }
  }

  private async syncStaffToFirestore() {
    try {
      const bans = await getAuthBansFromCloud()
      const rawUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const rawStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')

      // 1. Purge any banned or deleted users from local storage
      const localUsers = rawUsers.filter((u: any) => !isUserMatchedInBans(u, bans).banned)
      const localStaff = rawStaff.filter((s: any) => !isUserMatchedInBans(s, bans).banned)

      if (localUsers.length !== rawUsers.length) {
        localStorage.setItem('crm_local_users', JSON.stringify(localUsers))
      }
      if (localStaff.length !== rawStaff.length) {
        localStorage.setItem('crm_local_staff', JSON.stringify(localStaff))
      }

      // 2. Read cloud profiles
      const snap = await getDocs(collection(db, 'profiles'))
      const cloudMap = new Map<string, any>()
      snap.docs.forEach((d) => cloudMap.set(d.id, d.data()))

      // 3. Keep local in sync with cloud - Purge any users deleted in cloud
      const activeCloudUsers = localUsers.filter((user: any) => {
        if (!user.id) return false
        const cloudProf = cloudMap.get(user.id)
        if (!cloudProf) return false
        if (cloudProf.is_active === false || cloudProf.deleted_at || cloudProf.is_deleted) return false
        return true
      })

      const activeCloudStaff = localStaff.filter((staff: any) => {
        if (!staff.id) return false
        const cloudProf = cloudMap.get(staff.id)
        if (!cloudProf) return false
        if (cloudProf.is_active === false || cloudProf.deleted_at || cloudProf.is_deleted) return false
        return true
      })

      if (activeCloudUsers.length !== localUsers.length) {
        localStorage.setItem('crm_local_users', JSON.stringify(activeCloudUsers))
      }
      if (activeCloudStaff.length !== localStaff.length) {
        localStorage.setItem('crm_local_staff', JSON.stringify(activeCloudStaff))
      }
    } catch (e) {
      console.warn('Could not sync staff to firestore:', e)
    }
  }

  private async syncServicesToFirestore() {
    const localCustom: ServiceDefinition[] = JSON.parse(localStorage.getItem('crm_custom_services') || '[]')
    if (!localCustom.length) return

    try {
      const snap = await getDocs(collection(db, 'services'))
      const cloudIds = new Set(snap.docs.map((d) => d.id))
      const cloudNames = new Set(
        snap.docs.map((d) => normalizeServiceName((d.data() as any)?.name)).filter(Boolean)
      )
      const deletedIds = new Set(getDeletedServiceIds().map((k) => k.toLowerCase()))

      // Only push recently created offline services that aren't deleted and don't already exist in cloud
      const now = Date.now()
      for (const srv of localCustom) {
        if (!srv?.id || !srv?.name) continue
        const norm = normalizeServiceName(srv.name)
        if (srv.is_deleted || deletedIds.has(srv.id.toLowerCase()) || deletedIds.has(norm)) continue
        if (cloudIds.has(srv.id) || cloudNames.has(norm)) continue
        const createdMs = new Date(srv.created_at || srv.updated_at || 0).getTime()
        if (now - createdMs < 30 * 60 * 1000) {
          await setDoc(
            doc(db, 'services', srv.id),
            sanitizeForFirestore({
              ...srv,
              is_deleted: false,
              deleted_at: null,
              updated_at: srv.updated_at || new Date().toISOString(),
            }),
            { merge: true }
          )
        }
      }
    } catch (e) {
      console.warn('Could not sync custom services to firestore:', e)
    }
  }

  private async syncPaymentsToFirestore() {
    try {
      const snap = await getDocs(collection(db, 'payments'))
      const cloudIds = new Set(snap.docs.map((d) => d.id))

      const localPayments: Payment[] = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      if (!localPayments.length) return

      const now = Date.now()
      const validLocalPayments = localPayments.filter((p) => {
        if (!p.id) return false
        if (cloudIds.has(p.id)) return true
        const createdMs = new Date(p.created_at || 0).getTime()
        return (now - createdMs < 15 * 60 * 1000) && (p.id.startsWith('pay_') || (p as any).offline_created)
      })

      localStorage.setItem('crm_local_payments', JSON.stringify(validLocalPayments))

      for (const pay of validLocalPayments) {
        if (!cloudIds.has(pay.id)) {
          await setDoc(doc(db, 'payments', pay.id), pay, { merge: true })
        }
      }
    } catch (e) {
      console.warn('Could not sync local payments to firestore:', e)
    }
  }
}

export const cloudSyncManager = new CloudSyncManager()
