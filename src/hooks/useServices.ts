import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { collection, getDocs, getDocsFromServer, doc, setDoc, deleteDoc } from 'firebase/firestore'
import { db, sanitizeForFirestore } from '../lib/firebase'
import { assertSystemTimeValidForWrite } from '../lib/systemTimeValidation'
import {
  SERVICES_LIST,
  ServiceDefinition,
  getCustomServicesFromStorage,
  saveCustomServiceToStorage,
  setCustomServicesStorage,
  deleteServiceFromStorage,
  getDeletedServiceIds,
  removeDeletedServiceId,
  normalizeServiceName,
  formatUzbekCurrency,
} from '../lib/services'
import toast from 'react-hot-toast'

const BUILTIN_IDS = new Set(SERVICES_LIST.map((s) => s.id.toLowerCase()))
const BUILTIN_NAMES = new Set(SERVICES_LIST.map((s) => normalizeServiceName(s.name)))

function isBuiltInService(s: ServiceDefinition): boolean {
  return BUILTIN_IDS.has(s.id.toLowerCase()) || BUILTIN_NAMES.has(normalizeServiceName(s.name))
}

function getTimestampMs(s: ServiceDefinition): number {
  const raw = (s as any).updated_at || (s as any).created_at
  if (!raw) return 0
  if (typeof raw === 'number') return raw
  if (typeof raw?.toMillis === 'function') return raw.toMillis()
  const parsed = new Date(raw).getTime()
  return isNaN(parsed) ? 0 : parsed
}

function sortServicesForDisplay(services: ServiceDefinition[]): ServiceDefinition[] {
  const customOnly: ServiceDefinition[] = []
  const builtIns: ServiceDefinition[] = []

  services.forEach((s) => {
    if (s.isCustom && !isBuiltInService(s)) {
      customOnly.push(s)
    } else if (!isBuiltInService(s)) {
      customOnly.push({ ...s, isCustom: true })
    } else {
      builtIns.push(s)
    }
  })

  // Show newly created custom services FIRST (newest created_at / updated_at at the top)
  customOnly.sort((a, b) => {
    const tA = new Date(a.created_at || a.updated_at || 0).getTime() || 0
    const tB = new Date(b.created_at || b.updated_at || 0).getTime() || 0
    return tB - tA
  })

  return [...customOnly, ...builtIns]
}

async function fetchServicesSnapshot() {
  try {
    return await getDocsFromServer(collection(db, 'services'))
  } catch (serverErr) {
    // Fallback to default getDocs (includes Firestore offline cache) if offline
    return await getDocs(collection(db, 'services'))
  }
}

export function useServices() {
  return useQuery({
    queryKey: ['services'],
    queryFn: async () => {
      const localDeletedIds = new Set(getDeletedServiceIds().map((k) => k.toLowerCase()))
      try {
        const snap = await fetchServicesSnapshot()
        const cloudDeletedKeys = new Set<string>()
        const activeCloudDocs: ServiceDefinition[] = []

        snap.docs.forEach((d) => {
          const data = d.data() as any
          const name = typeof data?.name === 'string' ? data.name.trim() : ''
          const norm = normalizeServiceName(name)
          const isDeletedDoc = data?.is_deleted === true || Boolean(data?.deleted_at)

          if (isDeletedDoc) {
            cloudDeletedKeys.add(d.id.toLowerCase())
            if (norm) cloudDeletedKeys.add(norm)
            return
          }

          if (!name) return

          const srv: ServiceDefinition = {
            id: d.id,
            name,
            category: data.category || 'Boshqa xizmatlar',
            chiqim: Number(data.chiqim) || 0,
            kirim: Number(data.kirim) || 0,
            description: data.description ?? null,
            isCustom: data.isCustom ?? !BUILTIN_IDS.has(d.id.toLowerCase()),
            isDynamic: Boolean(data.isDynamic),
            isGov: data.isGov ?? true,
            serviceKind: data.serviceKind || 'standard',
            created_at: data.created_at,
            updated_at: data.updated_at,
          }
          activeCloudDocs.push(srv)
        })

        // Deduplicate active cloud docs by normalized name (keep newest / non-zero)
        const cloudMap = new Map<string, ServiceDefinition>()
        activeCloudDocs.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!norm) return
          // Active document in Firestore overrides any stale local deletedId entry
          removeDeletedServiceId(s.id)
          removeDeletedServiceId(s.name)

          const existing = cloudMap.get(norm)
          if (!existing) {
            cloudMap.set(norm, s)
          } else {
            const existingTime = getTimestampMs(existing)
            const newTime = getTimestampMs(s)
            if (newTime > existingTime || (newTime === existingTime && Number(s.kirim) > Number(existing.kirim))) {
              cloudMap.set(norm, s)
            }
          }
        })

        // Keep localStorage cache synchronized with active Firestore services
        const activeCloudList = Array.from(cloudMap.values())
        setCustomServicesStorage(activeCloudList)

        // Merge with built-in defaults (cloud overrides built-in rates; deleted built-ins stay hidden)
        const serviceMap = new Map<string, ServiceDefinition>()

        // 1. Built-in defaults first so their base order is preserved
        SERVICES_LIST.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          const idLower = s.id.toLowerCase()
          const isCloudDeleted = cloudDeletedKeys.has(idLower) || cloudDeletedKeys.has(norm)
          const isLocalDeleted = localDeletedIds.has(idLower) || localDeletedIds.has(norm)
          const hasActiveCloudOverride = cloudMap.has(norm)

          if (hasActiveCloudOverride) {
            serviceMap.set(norm, cloudMap.get(norm)!)
          } else if (!isCloudDeleted && !isLocalDeleted) {
            serviceMap.set(norm, s)
          }
        })

        // 2. All active cloud custom services (guaranteed visible regardless of localStorage)
        cloudMap.forEach((s, norm) => {
          if (!serviceMap.has(norm)) {
            serviceMap.set(norm, s)
          }
        })

        return sortServicesForDisplay(Array.from(serviceMap.values()))
      } catch (err) {
        console.warn('Could not load services from Firestore, loading local list:', err)
        const localCustom = getCustomServicesFromStorage()
        const serviceMap = new Map<string, ServiceDefinition>()
        SERVICES_LIST.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (!localDeletedIds.has(s.id.toLowerCase()) && !localDeletedIds.has(norm)) {
            serviceMap.set(norm, s)
          }
        })
        localCustom.forEach((s) => {
          const norm = normalizeServiceName(s.name)
          if (norm && !s.is_deleted && !localDeletedIds.has(s.id.toLowerCase()) && !localDeletedIds.has(norm)) {
            serviceMap.set(norm, s)
          }
        })
        return sortServicesForDisplay(Array.from(serviceMap.values()))
      }
    },
    staleTime: 10 * 1000,
    refetchOnWindowFocus: true,
  })
}

export function useCreateService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Omit<ServiceDefinition, 'id'> & { id?: string }) => {
      const cleanName = data.name.trim()
      if (!cleanName) {
        throw new Error('Xizmat nomi kiritilishi shart')
      }

      const targetNorm = normalizeServiceName(cleanName)
      const { serverIso: now } = await assertSystemTimeValidForWrite('createService')

      // Check if a service with the exact same normalized name already exists in Firestore
      // (including previously soft-deleted docs) so we cleanly reactivate/update it instead of creating conflicts
      let targetId = data.id || `srv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      const duplicateIdsToClean: string[] = []
      try {
        const snap = await getDocs(collection(db, 'services'))
        for (const d of snap.docs) {
          const dData = d.data() as any
          if (normalizeServiceName(dData?.name) === targetNorm) {
            if (!data.id && duplicateIdsToClean.length === 0) {
              targetId = d.id
            } else if (d.id !== targetId) {
              duplicateIdsToClean.push(d.id)
            }
          }
        }
      } catch (lookupErr) {
        console.warn('Service duplicate lookup notice:', lookupErr)
      }

      const newService: ServiceDefinition = sanitizeForFirestore({
        id: targetId,
        name: cleanName,
        category: data.category?.trim() || 'Davlat xizmatlari',
        kirim: Math.max(0, Number(data.kirim) || 0),
        chiqim: Math.max(0, Number(data.chiqim) || 0),
        description: data.description?.trim() || null,
        isCustom: !BUILTIN_IDS.has(targetId.toLowerCase()),
        isDynamic: data.isDynamic ?? false,
        isGov: data.isGov ?? true,
        serviceKind: data.serviceKind || 'standard',
        is_deleted: false,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      })

      // 1. Write to Firestore FIRST so database persistence is strictly guaranteed
      try {
        await setDoc(doc(db, 'services', targetId), newService, { merge: true })
      } catch (firestoreErr: any) {
        console.error('Firestore service create error:', firestoreErr)
        throw new Error(
          firestoreErr?.message
            ? `Bazaga yozishda xatolik: ${firestoreErr.message}`
            : 'Yangi xizmatni bazaga saqlashda xatolik yuz berdi'
        )
      }

      // 2. Clean up any stale duplicate docs with the same name in Firestore
      if (duplicateIdsToClean.length > 0) {
        await Promise.allSettled(
          duplicateIdsToClean.map((dupId) => deleteDoc(doc(db, 'services', dupId)))
        )
      }

      // 3. Remove from deleted list & persist to localStorage cache
      removeDeletedServiceId(targetId)
      removeDeletedServiceId(cleanName)
      saveCustomServiceToStorage(newService)

      return newService
    },
    onSuccess: (newService) => {
      const targetNorm = normalizeServiceName(newService.name)
      // Synchronously update React Query cache so UI reflects the newly added service in 0ms
      qc.setQueriesData({ queryKey: ['services'] }, (old: ServiceDefinition[] | undefined) => {
        const list = Array.isArray(old) ? old : []
        const filtered = list.filter(
          (s) => s.id !== newService.id && normalizeServiceName(s.name) !== targetNorm
        )
        return sortServicesForDisplay([newService, ...filtered])
      })
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(`"${newService.name}" xizmat turi bazaga muvaffaqiyatli saqlandi!`)
    },
    onError: (err: any) => {
      console.error('useCreateService error:', err)
      toast.error(err?.message || 'Xizmat turini saqlashda xatolik yuz berdi')
    },
  })
}

export function useDeleteService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (target: ServiceDefinition | string) => {
      const id = typeof target === 'string' ? target : target.id
      const name = typeof target === 'string' ? target : target.name
      const targetNorm = normalizeServiceName(name)
      const isBuiltIn = BUILTIN_IDS.has(id.toLowerCase()) || BUILTIN_NAMES.has(targetNorm)
      const { serverIso: now } = await assertSystemTimeValidForWrite('deleteService')

      // 1. Delete from local storage / register in deleted list
      deleteServiceFromStorage(id)
      if (name) {
        deleteServiceFromStorage(name)
      }

      // 2. Delete (or soft-delete tombstone for built-in defaults) in Firestore so ALL users stay in sync
      try {
        if (isBuiltIn) {
          await setDoc(
            doc(db, 'services', id),
            sanitizeForFirestore({
              id,
              name: name || id,
              is_deleted: true,
              deleted_at: now,
              updated_at: now,
            }),
            { merge: true }
          )
        } else {
          await deleteDoc(doc(db, 'services', id))
        }

        if (name) {
          const snap = await getDocs(collection(db, 'services'))
          for (const d of snap.docs) {
            if (d.id === id) continue
            const dData = d.data() as any
            if (normalizeServiceName(dData?.name) === targetNorm) {
              await deleteDoc(doc(db, 'services', d.id))
            }
          }
        }
      } catch (err) {
        console.warn('Could not delete service doc from Firestore:', err)
        throw new Error("Xizmatni bazadan o'chirishda xatolik yuz berdi")
      }

      return typeof target === 'string' ? { id, name } : target
    },
    onSuccess: (deleted) => {
      const targetNorm = normalizeServiceName(deleted.name)
      qc.setQueriesData({ queryKey: ['services'] }, (old: ServiceDefinition[] | undefined) => {
        if (!Array.isArray(old)) return old
        return old.filter(
          (s) => s.id !== deleted.id && (!targetNorm || normalizeServiceName(s.name) !== targetNorm)
        )
      })
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(`"${deleted.name || 'Xizmat'}" muvaffaqiyatli o'chirildi`)
    },
    onError: (err: any) => {
      toast.error(err?.message || "Xizmatni o'chirishda xatolik yuz berdi")
    },
  })
}

export function useUpdateService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (updatedService: ServiceDefinition) => {
      const { serverIso: now } = await assertSystemTimeValidForWrite('updateService')
      const cleanService: ServiceDefinition = sanitizeForFirestore({
        ...updatedService,
        name: updatedService.name.trim(),
        category: updatedService.category?.trim() || 'Boshqa xizmatlar',
        kirim: Math.max(0, Number(updatedService.kirim) || 0),
        chiqim: Math.max(0, Number(updatedService.chiqim) || 0),
        description: updatedService.description?.trim() || null,
        isGov: updatedService.isGov ?? true,
        is_deleted: false,
        deleted_at: null,
        updated_at: now,
      })

      // 1. Write to Firestore 'services' collection first
      await setDoc(doc(db, 'services', cleanService.id), cleanService, { merge: true })

      // 2. Save to local storage override & ensure not in deleted list
      removeDeletedServiceId(cleanService.id)
      removeDeletedServiceId(cleanService.name)
      saveCustomServiceToStorage(cleanService)

      // 3. Also check if there are duplicate docs in Firestore with the same name and sync all of them!
      try {
        const snap = await getDocs(collection(db, 'services'))
        const targetNorm = normalizeServiceName(cleanService.name)
        const syncPromises: Promise<any>[] = []
        for (const d of snap.docs) {
          if (d.id !== cleanService.id) {
            const dData = d.data() as any
            if (normalizeServiceName(dData?.name) === targetNorm) {
              syncPromises.push(
                setDoc(
                  doc(db, 'services', d.id),
                  {
                    ...cleanService,
                    id: d.id,
                  },
                  { merge: true }
                )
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
      qc.setQueriesData({ queryKey: ['services'] }, (old: ServiceDefinition[] | undefined) => {
        if (!old || !Array.isArray(old)) return old
        const next = old.map((s) =>
          s.id === updated.id || normalizeServiceName(s.name) === targetNorm
            ? { ...s, ...updated }
            : s
        )
        return sortServicesForDisplay(next)
      })
      qc.invalidateQueries({ queryKey: ['services'] })
      toast.success(
        `"${updated.name}" xizmati muvaffaqiyatli saqlandi! (Kirim: ${formatUzbekCurrency(updated.kirim)}, Chiqim: ${formatUzbekCurrency(updated.chiqim)})`
      )
    },
    onError: (err: any) => {
      console.error('Service update error:', err)
      toast.error(err?.message || 'Xizmatni tahrirlashda xatolik yuz berdi')
    },
  })
}

