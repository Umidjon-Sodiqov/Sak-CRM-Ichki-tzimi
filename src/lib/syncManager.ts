import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'
import { auth, db, sanitizeForFirestore } from './firebase'
import { toSafeTimeMs } from './dateUtils'
import type { Client, Payment } from '../types'
import { getDeletedServiceIds, normalizeServiceName, type ServiceDefinition } from './services'

class CloudSyncManager {
  private hasSynced = false

  public async syncAllToCloud() {
    if (this.hasSynced) return
    if (!auth.currentUser) return
    this.hasSynced = true

    try {
      // Only run global background sync for Super Admin / Admin
      const roleSnap = await getDoc(doc(db, 'user_roles', auth.currentUser.uid)).catch(() => null)
      const role = roleSnap?.exists() ? String(roleSnap.data()?.role || '') : ''
      const isPrimaryAdmin =
        auth.currentUser.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com' &&
        auth.currentUser.emailVerified
      if (!isPrimaryAdmin && role !== 'super_admin' && role !== 'admin') {
        return
      }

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
        const createdMs = toSafeTimeMs(c.created_at)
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
      localStorage.removeItem('crm_local_users')
      localStorage.removeItem('crm_local_staff')
      localStorage.removeItem('crm_passwords_registry')
    } catch {}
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
        const createdMs = toSafeTimeMs(srv.created_at || srv.updated_at)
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
        const createdMs = toSafeTimeMs(p.created_at)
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
