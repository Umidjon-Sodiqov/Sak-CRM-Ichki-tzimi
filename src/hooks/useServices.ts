import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { collection, getDocs, doc, setDoc, deleteDoc } from 'firebase/firestore'
import { db, sanitizeForFirestore } from '../lib/firebase'
import {
  SERVICES_LIST,
  ServiceDefinition,
  getCustomServicesFromStorage,
  saveCustomServiceToStorage,
  deleteServiceFromStorage,
  getDeletedServiceIds,
  normalizeServiceName,
  formatUzbekCurrency,
} from '../lib/services'
import toast from 'react-hot-toast'

export function useServices() {
  return useQuery({
    queryKey: ['services'],
    queryFn: async () => {
      const deletedIds = new Set(getDeletedServiceIds().map((k) => k.toLowerCase()))
      try {
        const snap = await getDocs(collection(db, 'services'))
        const firestoreServices: ServiceDefinition[] = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        } as ServiceDefinition))

        // Also get local custom services
        const localCustom = getCustomServicesFromStorage()
        const localMap = new Map<string, ServiceDefinition>()
        localCustom.forEach((s) => {
          localMap.set(normalizeServiceName(s.name), s)
          localMap.set(s.id.toLowerCase(), s)
        })

        // Merge into map
        const serviceMap = new Map<string, ServiceDefinition>()

        // 1. Built-in defaults (if not deleted)
        SERVICES_LIST.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
            serviceMap.set(norm, s)
          }
        })

        // 2. Local custom (if not deleted)
        localCustom.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
            serviceMap.set(norm, s)
          }
        })

        // 3. Firestore services (server authoritative, but preserve non-zero edits against stale zero docs)
        firestoreServices.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
            const existing = serviceMap.get(norm)
            if (existing) {
              const existingTime = new Date((existing as any).updated_at || (existing as any).created_at || 0).getTime()
              const newTime = new Date((s as any).updated_at || (s as any).created_at || 0).getTime()
              // Keep newer one, or if existing has non-zero values while new has 0
              if (newTime >= existingTime || (Number(s.kirim) > 0 && Number(existing.kirim) === 0)) {
                serviceMap.set(norm, s)
              }
            } else {
              serviceMap.set(norm, s)
            }
            saveCustomServiceToStorage(s)
          }
        })

        return Array.from(serviceMap.values())
      } catch (err) {
        console.warn('Could not load services from Firestore, loading local list:', err)
        const localCustom = getCustomServicesFromStorage()
        const serviceMap = new Map<string, ServiceDefinition>()
        SERVICES_LIST.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
            serviceMap.set(norm, s)
          }
        })
        localCustom.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
            serviceMap.set(norm, s)
          }
        })
        return Array.from(serviceMap.values())
      }
    },
    staleTime: 30 * 1000,
  })
}

export function useCreateService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Omit<ServiceDefinition, 'id'> & { id?: string }) => {
      const id = data.id || `srv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      const now = new Date().toISOString()
      const newService: ServiceDefinition = sanitizeForFirestore({
        id,
        name: data.name.trim(),
        category: data.category?.trim() || 'Boshqa xizmatlar',
        kirim: Number(data.kirim) || 0,
        chiqim: Number(data.chiqim) || 0,
        description: data.description?.trim() || null,
        isCustom: true,
        isDynamic: data.isDynamic ?? false,
        isGov: data.isGov ?? false,
        serviceKind: data.serviceKind || 'standard',
        created_at: now,
        updated_at: now,
      })

      // 1. Save to localStorage immediately
      saveCustomServiceToStorage(newService)

      // 2. Save to Firestore
      await setDoc(doc(db, 'services', id), newService)

      return newService
    },
    onSuccess: (newService) => {
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(`"${newService.name}" xizmat turi muvaffaqiyatli saqlandi!`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Xizmat turini saqlashda xatolik yuz berdi')
    },
  })
}

export function useDeleteService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (target: ServiceDefinition | string) => {
      const id = typeof target === 'string' ? target : target.id
      const name = typeof target === 'string' ? target : target.name

      // 1. Delete from local storage / register in deleted list
      deleteServiceFromStorage(id)
      if (name) {
        deleteServiceFromStorage(name)
      }

      // 2. Delete from Firestore if exists
      try {
        await deleteDoc(doc(db, 'services', id))
        if (name) {
          const snap = await getDocs(collection(db, 'services'))
          const targetNorm = normalizeServiceName(name)
          for (const d of snap.docs) {
            const dData = d.data() as any
            if (normalizeServiceName(dData.name) === targetNorm) {
              await deleteDoc(doc(db, 'services', d.id))
            }
          }
        }
      } catch (err) {
        console.warn('Could not delete service doc from Firestore:', err)
      }

      return typeof target === 'string' ? { id, name } : target
    },
    onSuccess: (deleted) => {
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(`"${deleted.name || 'Xizmat'}" muvaffaqiyatli o'chirildi`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Xizmatni o\'chirishda xatolik yuz berdi')
    },
  })
}

export function useUpdateService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (updatedService: ServiceDefinition) => {
      const now = new Date().toISOString()
      const cleanService = sanitizeForFirestore({
        ...updatedService,
        name: updatedService.name.trim(),
        category: updatedService.category?.trim() || 'Boshqa xizmatlar',
        kirim: Number(updatedService.kirim) || 0,
        chiqim: Number(updatedService.chiqim) || 0,
        description: updatedService.description?.trim() || null,
        isGov: updatedService.isGov ?? true,
        updated_at: now,
      })

      // 1. Save to local storage override immediately
      saveCustomServiceToStorage(cleanService)

      // 2. Write to Firestore 'services' collection
      await setDoc(doc(db, 'services', cleanService.id), cleanService, { merge: true })

      // 3. Also check if there are duplicate docs in Firestore with the same name and sync all of them!
      try {
        const snap = await getDocs(collection(db, 'services'))
        const targetNorm = normalizeServiceName(cleanService.name)
        const syncPromises: Promise<any>[] = []
        for (const d of snap.docs) {
          if (d.id !== cleanService.id) {
            const dData = d.data() as any
            if (normalizeServiceName(dData.name) === targetNorm) {
              syncPromises.push(
                setDoc(doc(db, 'services', d.id), {
                  ...cleanService,
                  id: d.id,
                }, { merge: true })
              )
            }
          }
        }
        if (syncPromises.length > 0) {
          await Promise.allSettled(syncPromises)
        }
      } catch (e) {
        console.warn('Duplicate service sync notice:', e)
      }

      return cleanService
    },
    onSuccess: (updated) => {
      const targetNorm = normalizeServiceName(updated.name)
      // Synchronously update in-memory React Query cache so UI reflects change in 0ms!
      qc.setQueriesData({ queryKey: ['services'] }, (old: any) => {
        if (!old || !Array.isArray(old)) return old
        return old.map((s: any) =>
          s.id === updated.id || normalizeServiceName(s.name) === targetNorm
            ? { ...s, ...updated }
            : s
        )
      })
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(
        `"${updated.name}" xizmati muvaffaqiyatli saqlandi! (Kirim: ${formatUzbekCurrency(updated.kirim)}, Chiqim: ${formatUzbekCurrency(updated.chiqim)})`
      )
    },
    onError: (err: any) => {
      console.error('Service update error:', err)
      toast.error(err.message || 'Xizmatni tahrirlashda xatolik yuz berdi')
    },
  })
}

