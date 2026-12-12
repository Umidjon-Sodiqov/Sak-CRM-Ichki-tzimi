import { useState, useEffect, useRef } from 'react'
import { Bell, Volume2 } from 'lucide-react'
import { collection, query, orderBy, limit, where, onSnapshot } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../../lib/authAccessControl'
import type { Notification } from '../../types'
import { soundNotifier } from '../../lib/sound'
import { ToastCloseButton } from './GlobalToaster'

export default function TopPushNotificationBanner() {
  const { user, profile } = useAuth()
  const [activeNotification, setActiveNotification] = useState<Notification | null>(null)
  const [permissionPrompt, setPermissionPrompt] = useState(false)
  const dismissedNotificationIdsRef = useRef<Set<string>>(new Set())
  const [isDismissed, setIsDismissed] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)

  const authUid = (user as any)?.uid || ''
  const staffId = profile?.id || authUid
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)

  // Check Web Push Notification permission on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        const dismissedPermission = sessionStorage.getItem('crm_push_prompt_dismissed')
        if (!dismissedPermission) {
          setPermissionPrompt(true)
        }
      }
    }
  }, [])

  // Real-time listener for incoming push notifications at the top (role-scoped, never churns on dismiss)
  useEffect(() => {
    if (!authUid || !staffId) return

    let isInitial = true
    const q = isAdmin
      ? query(collection(db, 'notifications'), orderBy('created_at', 'desc'), limit(3))
      : query(collection(db, 'notifications'), where('user_id', '==', staffId), limit(10))

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isInitial) {
          isInitial = false
          return
        }

        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = { id: change.doc.id, ...change.doc.data() } as Notification
            if (!dismissedNotificationIdsRef.current.has(data.id)) {
              setActiveNotification(data)
              setIsDismissed(false)
              soundNotifier.playNotificationSound()

              // Also trigger native browser notification if allowed
              if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                try {
                  new Notification(data.title || 'CRM Bildirishnoma', {
                    body: data.body,
                    icon: '/favicon.ico',
                  })
                } catch {}
              }
            }
          }
        })
      },
      (error) => {
        console.warn('Top banner notification listener error:', error)
      }
    )

    return () => unsubscribe()
  }, [authUid, staffId, isAdmin])

  // Handle explicit dismissal via 'X' button (does NOT delete persistent Firestore notifications)
  const handleDismiss = () => {
    setIsLeaving(true)
    const closingId = activeNotification?.id
    window.setTimeout(() => {
      setIsDismissed(true)
      setIsLeaving(false)
      if (closingId) {
        dismissedNotificationIdsRef.current.add(closingId)
        setActiveNotification(null)
      }
      if (permissionPrompt) {
        sessionStorage.setItem('crm_push_prompt_dismissed', 'true')
        setPermissionPrompt(false)
      }
    }, 160)
  }

  // Request browser notification permission
  const handleEnablePush = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const permission = await Notification.requestPermission()
        if (permission === 'granted') {
          setPermissionPrompt(false)
          soundNotifier.playPaymentConfirmedSound()
        } else {
          setPermissionPrompt(false)
        }
      } catch (e) {
        setPermissionPrompt(false)
      }
    }
  }

  // If nothing to show or user clicked X
  if (isDismissed || (!activeNotification && !permissionPrompt)) {
    return null
  }

  return (
    <div
      className={`relative z-30 transition-all duration-200 ${
        isLeaving ? 'animate-toast-leave' : 'animate-toast-enter'
      }`}
    >
      {/* Active Push Notification Alert Bar */}
      {activeNotification ? (
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-indigo-900 text-white px-4 py-2.5 shadow-md flex items-center justify-between gap-3 border-b border-amber-500/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0 text-amber-200">
              <Bell size={15} className="animate-bounce" />
            </div>
            <div className="min-w-0 flex items-center gap-2 flex-wrap">
              <span className="font-bold text-xs uppercase tracking-wide text-amber-200 bg-black/20 px-2 py-0.5 rounded">
                Yangi Bildirishnoma
              </span>
              <p className="text-xs font-semibold truncate text-white">
                {activeNotification.title}
              </p>
              <span className="hidden sm:inline text-xs text-amber-100/90 truncate">
                — {activeNotification.body}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ToastCloseButton tone="colored" onDismiss={handleDismiss} />
          </div>
        </div>
      ) : permissionPrompt ? (
        /* Browser Push Permission Banner */
        <div className="bg-gradient-to-r from-neutral-900 via-indigo-950 to-neutral-900 text-white px-4 py-2 shadow-md flex items-center justify-between gap-3 border-b border-indigo-500/30 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-indigo-500/30 flex items-center justify-center shrink-0 text-indigo-300">
              <Volume2 size={13} />
            </div>
            <p className="text-neutral-200 truncate font-medium">
              <strong className="text-white font-bold">Push-bildirishnomalar:</strong> Yangi arizalar, to'lovlar va xavfsizlik ogohlantirishlarini real-vaqtda qabul qilish uchun yoqing.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleEnablePush}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold transition-all shadow-xs"
            >
              Yoqish
            </button>
            <ToastCloseButton tone="dark" onDismiss={handleDismiss} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
