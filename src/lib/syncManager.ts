import { collection, doc, getDocs, setDoc, addDoc } from 'firebase/firestore'
import { db } from './firebase'
import type { Client, Profile, Payment } from '../types'
import type { ServiceDefinition } from './services'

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
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
    const registry = JSON.parse(localStorage.getItem('crm_passwords_registry') || '{}')

    try {
      const snap = await getDocs(collection(db, 'profiles'))
      const cloudMap = new Map<string, any>()
      snap.docs.forEach((d) => cloudMap.set(d.id, d.data()))

      let localUsersChanged = false
      for (const user of localUsers) {
        if (!user.id && !user.email) continue
        const userId = user.id || `user_${Date.now()}`
        const cloudProf = cloudMap.get(userId)

        const regPass = registry[userId] || (user.email && registry[user.email.toLowerCase()])
        const effectivePassword = cloudProf?.password || cloudProf?.raw_password || regPass || user.password || '123456'

        if (user.password !== effectivePassword) {
          user.password = effectivePassword
          user.raw_password = effectivePassword
          localUsersChanged = true
        }

        const payload: any = {
          full_name: user.fullName || user.email?.split('@')[0] || 'Xodim',
          role: user.role || 'manager',
          phone: user.phone || null,
          email: user.email?.toLowerCase(),
          password: effectivePassword,
          raw_password: effectivePassword,
          is_active: user.is_active !== false,
          language: 'uz',
          created_at: cloudProf?.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }

        await setDoc(doc(db, 'profiles', userId), payload, { merge: true })
      }

      if (localUsersChanged) {
        localStorage.setItem('crm_local_users', JSON.stringify(localUsers))
      }

      for (const staff of localStaff) {
        if (!staff.id) continue
        const cloudProf = cloudMap.get(staff.id)
        if (!cloudProf) {
          await setDoc(doc(db, 'profiles', staff.id), {
            ...staff,
            updated_at: new Date().toISOString(),
          }, { merge: true })
        }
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

      for (const srv of localCustom) {
        if (!cloudIds.has(srv.id)) {
          await setDoc(doc(db, 'services', srv.id), srv, { merge: true })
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
