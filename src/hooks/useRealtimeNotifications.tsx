import { useEffect } from 'react'
import { collection, onSnapshot, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import type { Notification } from '../types'
import toast from 'react-hot-toast'
import { Bell, X } from 'lucide-react'
import { soundNotifier } from '../lib/sound'

export function useRealtimeNotifications() {
  const { user } = useAuth()
  const qc = useQueryClient()

  useEffect(() => {
    if (!user) return

    let isFirst = true
    const q = query(collection(db, 'notifications'), orderBy('created_at', 'desc'), limit(5))

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isFirst) {
          isFirst = false
          return
        }

        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const notification = { id: change.doc.id, ...change.doc.data() } as Notification
            qc.invalidateQueries({ queryKey: ['notifications'] })
            qc.invalidateQueries({ queryKey: ['notifications', 'unread-count'] })
            soundNotifier.playNotificationSound()

            // Trigger native browser notification if permission granted
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification(notification.title || 'CRM Bildirishnoma', {
                  body: notification.body,
                  icon: '/favicon.ico',
                })
              } catch (e) {}
            }

            toast.custom(
              (t) => (
                <div
                  id={`notif-toast-${notification.id}`}
                  className={`${
                    t.visible ? 'animate-enter' : 'animate-leave'
                  } max-w-sm w-full bg-white shadow-modal rounded-xl border border-neutral-200 flex items-start gap-3 p-4 pointer-events-auto`}
                >
                  <div className="w-8 h-8 rounded-full bg-primary-50 flex items-center justify-center flex-shrink-0">
                    <Bell size={16} className="text-primary-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-neutral-800">{notification.title}</p>
                    <p className="text-xs text-neutral-500 mt-0.5 line-clamp-2">{notification.body}</p>
                  </div>
                  {/* Explicit X Close Button */}
                  <button
                    type="button"
                    onClick={() => toast.dismiss(t.id)}
                    className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors shrink-0 -mr-1 -mt-1 cursor-pointer"
                    title="Yopish (X)"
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
      },
      (error) => {
        console.warn('Realtime notifications snapshot error:', error)
      }
    )

    return () => unsubscribe()
  }, [user, qc])
}
