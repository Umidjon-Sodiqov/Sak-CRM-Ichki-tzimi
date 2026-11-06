import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { collection, getDocs, doc, setDoc, deleteDoc, addDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import {
  SERVICES_LIST,
  ServiceDefinition,
  getCustomServicesFromStorage,
  saveCustomServiceToStorage,
  deleteServiceFromStorage,
  getDeletedServiceIds,
  CUSTOM_SERVICES_KEY,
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
        
        // Merge into map
        const serviceMap = new Map<string, ServiceDefinition>()

        // 1. Built-in defaults (if not deleted)
        SERVICES_LIST.forEach((s) => {
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(s.name.toLowerCase())) {
            serviceMap.set(s.name.toLowerCase(), s)
          }
        })

        // 2. Local custom (if not deleted)
        localCustom.forEach((s) => {
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(s.name.toLowerCase())) {
            serviceMap.set(s.name.toLowerCase(), s)
          }
        })

        // 3. Firestore services (server authoritative)
        firestoreServices.forEach((s) => {
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(s.name.toLowerCase())) {
            serviceMap.set(s.name.toLowerCase(), s)
            saveCustomServiceToStorage(s)
          }
        })

        return Array.from(serviceMap.values())
      } catch (err) {
        console.warn('Could not load services from Firestore, loading local list:', err)
        const localCustom = getCustomServicesFromStorage()
        const serviceMap = new Map<string, ServiceDefinition>()
        SERVICES_LIST.forEach((s) => {
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(s.name.toLowerCase())) {
            serviceMap.set(s.name.toLowerCase(), s)
          }
        })
        localCustom.forEach((s) => {
          if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(s.name.toLowerCase())) {
            serviceMap.set(s.name.toLowerCase(), s)
          }
        })
        return Array.from(serviceMap.values())
      }
    },
    staleTime: 60 * 1000,
  })
}

export function useCreateService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Omit<ServiceDefinition, 'id'> & { id?: string }) => {
      const id = data.id || `srv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      const newService: ServiceDefinition = {
        id,
        name: data.name.trim(),
        category: data.category?.trim() || 'Boshqa xizmatlar',
        kirim: Number(data.kirim) || 0,
        chiqim: Number(data.chiqim) || 0,
        description: data.description?.trim() || '',
        isCustom: true,
        isDynamic: data.isDynamic ?? false,
        isGov: data.isGov ?? false,
        serviceKind: data.serviceKind || 'standard',
        created_at: new Date().toISOString(),
      }

      // 1. Save to localStorage immediately
      saveCustomServiceToStorage(newService)

      // 2. Save to Firestore
      try {
        await setDoc(doc(db, 'services', id), newService)
      } catch (err) {
        console.warn('Firestore service save error, saved locally:', err)
      }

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

      // 2. Try deleting from Firestore if exists
      try {
        await deleteDoc(doc(db, 'services', id))
      } catch (err) {
        console.warn('Could not delete service doc from Firestore (might be built-in):', err)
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
      // 1. Save to local storage override
      saveCustomServiceToStorage(updatedService)

      // 2. Save to Firestore
      try {
        await setDoc(doc(db, 'services', updatedService.id), updatedService, { merge: true })
      } catch (err) {
        console.warn('Firestore service update warning, saved locally:', err)
      }

      return updatedService
    },
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(`"${updated.name}" xizmati muvaffaqiyatli tahrirlandi!`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Xizmatni tahrirlashda xatolik yuz berdi')
    },
  })
}
