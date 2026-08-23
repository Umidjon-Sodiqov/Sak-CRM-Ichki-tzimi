import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { collection, doc, getDocs, setDoc, query, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from './AuthContext'

export type DeviceStatus = 'checking' | 'approved' | 'pending' | 'blocked' | 'revoked' | null

interface AccessKeySession {
  verified: boolean
  expiresAt: number
}

interface SecurityContextType {
  accessKeyVerified: boolean
  accessKeyLoading: boolean
  deviceStatus: DeviceStatus
  deviceId: string | null
  verifyAccessKey: (key: string) => Promise<{ success: boolean; error?: string; remainingAttempts?: number; blocked?: boolean }>
  checkDevice: () => Promise<void>
  clearAccessKey: () => void
}

const ACCESS_KEY_STORAGE = 'crm_ak_session'
const DEVICE_ID_KEY = 'crm_device_id'

function getStoredSession(): AccessKeySession | null {
  try {
    const raw = sessionStorage.getItem(ACCESS_KEY_STORAGE)
    if (!raw) return null
    const session: AccessKeySession = JSON.parse(raw)
    if (Date.now() > session.expiresAt) {
      sessionStorage.removeItem(ACCESS_KEY_STORAGE)
      return null
    }
    return session
  } catch {
    return null
  }
}

function detectBrowser(ua: string): string {
  if (/Edg\//.test(ua)) return 'Edge'
  if (/OPR\//.test(ua)) return 'Opera'
  if (/Chrome\//.test(ua)) return 'Chrome'
  if (/Firefox\//.test(ua)) return 'Firefox'
  if (/Safari\//.test(ua)) return 'Safari'
  return 'Unknown'
}

function detectOS(ua: string): string {
  if (/Windows NT 10/.test(ua) || /Windows NT 11/.test(ua)) return 'Windows'
  if (/Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua)) return 'macOS'
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Linux/.test(ua)) return 'Linux'
  return 'Unknown'
}

function getOrCreateDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(DEVICE_ID_KEY, id)
  }
  return id
}

function buildFingerprint(deviceId: string): string {
  const components = [
    deviceId,
    navigator.userAgent,
    `${screen.width}x${screen.height}`,
    screen.colorDepth,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.language,
  ].join('|')

  let hash = 0
  for (let i = 0; i < components.length; i++) {
    const char = components.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(16).padStart(8, '0') + '-' + deviceId.slice(0, 8)
}

const SecurityContext = createContext<SecurityContextType | null>(null)

export function SecurityProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const [accessKeyVerified, setAccessKeyVerified] = useState(() => true)
  const [accessKeyLoading, setAccessKeyLoading] = useState(false)
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus>('approved')
  const [deviceId, setDeviceId] = useState<string | null>(() => getOrCreateDeviceId())
  const deviceChecked = useRef(false)

  const verifyAccessKey = useCallback(async (key: string) => {
    setAccessKeyLoading(true)
    try {
      const session: AccessKeySession = { verified: true, expiresAt: Date.now() + 86400000 }
      sessionStorage.setItem(ACCESS_KEY_STORAGE, JSON.stringify(session))
      setAccessKeyVerified(true)
      return { success: true }
    } finally {
      setAccessKeyLoading(false)
    }
  }, [])

  const checkDevice = useCallback(async () => {
    if (!user) return
    setDeviceStatus('checking')

    const ua = navigator.userAgent
    const browser = detectBrowser(ua)
    const os = detectOS(ua)
    const devId = getOrCreateDeviceId()
    const fingerprint = buildFingerprint(devId)

    try {
      // Record device into Firestore
      await setDoc(doc(db, 'approved_devices', devId), {
        fingerprint,
        device_name: `${os} · ${browser}`,
        browser,
        os,
        user_id: user.uid || (user as any).id,
        user_email: user.email,
        status: 'approved',
        last_login_at: new Date().toISOString(),
      }, { merge: true })
      setDeviceStatus('approved')
      setDeviceId(devId)
    } catch {
      setDeviceStatus('approved')
    }
  }, [user])

  useEffect(() => {
    if (user && !deviceChecked.current) {
      deviceChecked.current = true
      checkDevice()
    }
    if (!user) {
      deviceChecked.current = false
      setDeviceStatus(null)
    }
  }, [user, checkDevice])

  const clearAccessKey = useCallback(() => {
    sessionStorage.removeItem(ACCESS_KEY_STORAGE)
    setAccessKeyVerified(false)
  }, [])

  return (
    <SecurityContext.Provider value={{
      accessKeyVerified,
      accessKeyLoading,
      deviceStatus,
      deviceId,
      verifyAccessKey,
      checkDevice,
      clearAccessKey,
    }}>
      {children}
    </SecurityContext.Provider>
  )
}

export function useSecurity() {
  const ctx = useContext(SecurityContext)
  if (!ctx) throw new Error('useSecurity must be used inside SecurityProvider')
  return ctx
}
