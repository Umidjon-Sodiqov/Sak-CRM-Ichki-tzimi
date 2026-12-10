import { useEffect } from 'react'
import { collection, onSnapshot, query, orderBy, limit, where, doc, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../lib/authAccessControl'
import type { Notification } from '../types'
import toast from 'react-hot-toast'
import { Bell, X } from 'lucide-react'
import { soundNotifier } from '../lib/sound'
import { useNavigate } from 'react-router-dom'

export function useRealtimeNotifications() {
  const { user, profile } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const authUid = (user as any)?.uid || ''
  const staffId = profile?.id || authUid
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)

  useEffect(() => {
    if (!authUid || !staffId) return

    let isFirst = true
    const q = isAdmin
      ? query(collection(db, 'notifications'), orderBy('created_at', 'desc'), limit(25))
      : query(collection(db, 'notifications'), where('user_id', '==', staffId), limit(50))

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isFirst) {
          isFirst = false
          return
        }

        let shouldInvalidate = false

        snapshot.docChanges().forEach((change) => {
          shouldInvalidate = true

          if (change.type === 'added') {
            const notification = { id: change.doc.id, ...change.doc.data() } as Notification
            const targetClientId =
              notification.application_id ||
              (notification.related_table === 'clients' ? notification.related_id : null)
            const displayMessage = notification.message || notification.body

            soundNotifier.playNotificationSound()

            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification(notification.title || 'CRM Bildirishnoma', {
                  body: displayMessage,
                  icon: '/favicon.ico',
                })
              } catch {}
            }

            toast.custom(
              (t) => (
                <div
                  id={`notif-toast-${notification.id}`}
                  onClick={() => {
                    toast.dismiss(t.id)
                    if (!notification.is_read) {
                      updateDoc(doc(db, 'notifications', notification.id), {
                        is_read: true,
                        read_at: new Date().toISOString(),
                      }).catch(() => {})
                    }
                    if (targetClientId) {
                      navigate(`/clients/${targetClientId}`)
                    } else {
                      navigate('/notifications')
                    }
                  }}
                  className={`${
                    t.visible ? 'animate-enter' : 'animate-leave'
                  } max-w-sm w-full bg-white dark:bg-[#111827] shadow-modal rounded-xl border border-neutral-200 dark:border-slate-700 flex items-start gap-3 p-4 pointer-events-auto cursor-pointer hover:border-indigo-300 transition-colors`}
                >
                  <div className="w-8 h-8 rounded-full bg-indigo-50 dark:bg-indigo-500/15 flex items-center justify-center flex-shrink-0">
                    <Bell size={16} className="text-[#635BFF]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-neutral-800 dark:text-white truncate">
                        {notification.title}
                      </p>
                      {notification.application_number && (
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/20 text-[#635BFF] dark:text-indigo-300 shrink-0">
                          {notification.application_number}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-slate-300 mt-0.5 line-clamp-2">
                      {displayMessage}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      toast.dismiss(t.id)
                    }}
                    className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 dark:hover:bg-slate-800 transition-colors shrink-0 -mr-1 -mt-1 cursor-pointer"
                    title="Yopish"
                    aria-label="Yopish"
                  >
                    <X size={15} />
                  </button>
                </div>
              ),
              { duration: 6000 }
            )
          }
        })

        if (shouldInvalidate) {
          qc.invalidateQueries({ queryKey: ['notifications'] })
        }
      },
      (error) => {
        console.warn('Realtime notifications snapshot error:', error)
      }
    )

    return () => {
      unsubscribe()
    }
  }, [authUid, staffId, isAdmin, qc, navigate])
}
