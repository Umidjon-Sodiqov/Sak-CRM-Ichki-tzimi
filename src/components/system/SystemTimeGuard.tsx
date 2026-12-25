import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import {
  getSystemTimeState,
  PERIODIC_VALIDATION_INTERVAL_MS,
  subscribeSystemTimeState,
  validateSystemTimeNow,
  type SystemTimeValidationResult,
} from '../../lib/systemTimeValidation'
import SystemTimeWarningModal from './SystemTimeWarningModal'

interface SystemTimeContextValue {
  validation: SystemTimeValidationResult
  checking: boolean
  revalidate: (force?: boolean) => Promise<SystemTimeValidationResult>
}

const SystemTimeContext = createContext<SystemTimeContextValue | null>(null)

export function useSystemTimeGuard(): SystemTimeContextValue {
  const ctx = useContext(SystemTimeContext)
  if (!ctx) {
    throw new Error('useSystemTimeGuard must be used within SystemTimeGuard')
  }
  return ctx
}

/**
 * Global application-root guard that enforces computer date, time, and time zone accuracy
 * across the entire SAK PRIME TRAVEL CRM.
 *
 * Automatically validates on:
 *  - Initial startup
 *  - Immediately after Firebase authentication
 *  - Browser tab activation (`visibilitychange`)
 *  - Window focus return (e.g., returning from Windows Date & Time Settings)
 *  - Network reconnection (`online`)
 *  - Every route change (prevents URL navigation bypass)
 *  - Periodic background interval while active
 *
 * When invalid:
 *  - Marks the underlying CRM tree `inert` & blurred so no click/keyboard interaction can bypass it.
 *  - Displays the non-dismissible centered `SystemTimeWarningModal` over the entire app.
 *  - Preserves the authenticated Firebase session so correcting the clock restores CRM seamlessly.
 */
export default function SystemTimeGuard({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  const [validation, setValidation] = useState<SystemTimeValidationResult>(() =>
    getSystemTimeState()
  )
  const [checking, setChecking] = useState(false)
  const contentWrapperRef = useRef<HTMLDivElement | null>(null)

  // Keep React state synchronized with centralized validation store
  useEffect(() => {
    const unsubscribe = subscribeSystemTimeState((nextState) => {
      setValidation(nextState)
    })
    return unsubscribe
  }, [])

  const revalidate = useCallback(async (force = true): Promise<SystemTimeValidationResult> => {
    setChecking(true)
    try {
      return await validateSystemTimeNow({ force })
    } finally {
      setChecking(false)
    }
  }, [])

  // 1. Validate on initial mount and immediately whenever Firebase Auth user changes
  useEffect(() => {
    void revalidate(true)
  }, [user?.uid, revalidate])

  // 2. Re-check on route changes so navigating directly to any route while blocked cannot bypass
  useEffect(() => {
    if (validation.status === 'invalid' || validation.status === 'network_error') {
      void revalidate(false)
    }
  }, [location.pathname, location.search, revalidate, validation.status])

  // 3. Revalidate on tab visibility restore, window focus return, online recovery, and periodic interval
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void revalidate(true)
      }
    }

    const handleWindowFocus = () => {
      void revalidate(false)
    }

    const handleOnline = () => {
      void revalidate(true)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', handleWindowFocus)
    window.addEventListener('online', handleOnline)

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void revalidate(true)
      }
    }, PERIODIC_VALIDATION_INTERVAL_MS)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', handleWindowFocus)
      window.removeEventListener('online', handleOnline)
      window.clearInterval(intervalId)
    }
  }, [revalidate])

  const isOverlayBlocking =
    validation.status === 'invalid' || validation.status === 'network_error'

  // Apply native `inert` attribute to the underlying CRM subtree while blocked
  // so keyboard Tab focus, Enter presses, and pointer events cannot reach behind the modal.
  useEffect(() => {
    const el = contentWrapperRef.current
    if (!el) return
    if (isOverlayBlocking) {
      el.setAttribute('inert', '')
      el.setAttribute('aria-hidden', 'true')
    } else {
      el.removeAttribute('inert')
      el.removeAttribute('aria-hidden')
    }
  }, [isOverlayBlocking])

  return (
    <SystemTimeContext.Provider value={{ validation, checking, revalidate }}>
      <div
        ref={contentWrapperRef}
        className={
          isOverlayBlocking
            ? 'select-none pointer-events-none filter blur-[2px] transition-[filter] duration-200'
            : undefined
        }
      >
        {children}
      </div>

      <SystemTimeWarningModal
        validation={validation}
        checking={checking}
        onRecheck={() => revalidate(true)}
      />
    </SystemTimeContext.Provider>
  )
}
