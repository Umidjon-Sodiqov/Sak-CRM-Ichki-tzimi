import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  fetchDailySettlements,
  setDailySettlementStatus,
  getLocalDailySettlements,
  DailySettlement
} from '../lib/commission'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../lib/authAccessControl'
import toast from 'react-hot-toast'
import { soundNotifier } from '../lib/sound'
import { assertSystemTimeValidForWrite } from '../lib/systemTimeValidation'

let activeListenersCount = 0
let sharedUnsubscribe: (() => void) | null = null
let activeListenerKey = ''

export function useDailySettlements() {
  const { user, profile } = useAuth()
  const queryClient = useQueryClient()
  const [localSettlements, setLocalSettlements] = useState<Record<string, DailySettlement>>(getLocalDailySettlements)
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'
  const hasSession = Boolean(user && profile)

  // Listen to Firestore real-time updates and custom window events
  useEffect(() => {
    const handleLocalChange = () => {
      setLocalSettlements(getLocalDailySettlements())
      queryClient.invalidateQueries({ queryKey: ['daily_settlements'] })
    }

    window.addEventListener('crm_settlements_changed', handleLocalChange)

    if (!hasSession) {
      return () => {
        window.removeEventListener('crm_settlements_changed', handleLocalChange)
      }
    }

    const listenerKey = `${isPrivileged ? 'priv' : staffId}`
    if (sharedUnsubscribe && activeListenerKey !== listenerKey) {
      sharedUnsubscribe()
      sharedUnsubscribe = null
      activeListenersCount = 0
    }

    activeListenersCount++
    if (activeListenersCount === 1) {
      activeListenerKey = listenerKey
      try {
        const q = isPrivileged
          ? collection(db, 'daily_settlements')
          : query(collection(db, 'daily_settlements'), where('manager_id', '==', staffId))
        sharedUnsubscribe = onSnapshot(
          q,
          (snapshot) => {
            const map: Record<string, DailySettlement> = { ...getLocalDailySettlements() }
            snapshot.docs.forEach((docSnap) => {
              map[docSnap.id] = { id: docSnap.id, ...(docSnap.data() as any) }
            })
            try {
              localStorage.setItem('crm_daily_settlements', JSON.stringify(map))
            } catch {}
            setLocalSettlements(map)
            queryClient.setQueryData(['daily_settlements', staffId, isPrivileged], map)
          },
          (error) => {
            console.warn('Real-time daily_settlements error (using local cache):', error)
          }
        )
      } catch (e) {
        console.warn('onSnapshot daily_settlements failed:', e)
      }
    }

    return () => {
      window.removeEventListener('crm_settlements_changed', handleLocalChange)
      activeListenersCount--
      if (activeListenersCount <= 0) {
        activeListenersCount = 0
        activeListenerKey = ''
        if (sharedUnsubscribe) {
          sharedUnsubscribe()
          sharedUnsubscribe = null
        }
      }
    }
  }, [queryClient, hasSession, staffId, isPrivileged])

  const { data: settlements = localSettlements, isLoading, refetch } = useQuery({
    queryKey: ['daily_settlements', staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: () => fetchDailySettlements({ staffId, isPrivileged }),
    initialData: localSettlements,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })

  const markSettlementMutation = useMutation({
    mutationFn: async (params: Parameters<typeof setDailySettlementStatus>[0]) => {
      await assertSystemTimeValidForWrite('setDailySettlementStatus')
      return setDailySettlementStatus(params)
    },
    onSuccess: (settlement) => {
      queryClient.invalidateQueries({ queryKey: ['daily_settlements'] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
      if (settlement.status === 'received') {
        soundNotifier.playSuccessSound()
        toast.success(`${settlement.manager_name}ning ${settlement.date} sanasidagi tushumi 'Olindi' deb belgilandi va yopildi!`, {
          icon: '✅',
          duration: 4000,
        })
      } else {
        toast.success(`${settlement.manager_name}ning ${settlement.date} sanasidagi tushumi qayta ochildi.`)
      }
    },
    onError: (err: any) => {
      toast.error(err.message || 'Xatolik yuz berdi')
    },
  })

  return {
    settlements: settlements || localSettlements,
    isLoading,
    refetch,
    markSettlement: markSettlementMutation.mutateAsync,
    isMarking: markSettlementMutation.isPending,
  }
}
