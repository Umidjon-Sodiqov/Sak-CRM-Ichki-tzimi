import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Server } from 'node:http'
import { FirestoreRestClient, type FirestoreRestDoc, type FirestoreRestWriteOp } from './serverFirestoreRest.js'
import {
  buildManagerStageNotification,
  buildStatusHistoryPayload,
  formatApplicationNumber,
  resolveApplicationStage,
  validateStageTransition,
} from './src/lib/applicationWorkflow.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8')
) as {
  projectId: string
  appId: string
  apiKey: string
  authDomain?: string
  firestoreDatabaseId: string
}

const restDb = new FirestoreRestClient(firebaseConfig.projectId, firebaseConfig.firestoreDatabaseId)
const PRIMARY_SUPER_ADMIN_EMAIL = 'umidjonsodiqov550@gmail.com'
const IS_PRODUCTION = process.env.NODE_ENV === 'production'

const SESSION_COOKIE_NAME = 'sak_session'
const SESSION_TTL_MS = 15 * 60 * 1000
// Ephemeral per-process HMAC signing key — Firebase ID tokens remain the primary verified credential.
const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex')

const EXACT_ALLOWED_ORIGINS = new Set<string>([
  'https://sak-crm-ichki-tzimi.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
])

function isAllowedOrigin(origin: string): boolean {
  const clean = origin.trim().replace(/\/+$/, '')
  if (!clean) return false
  if (EXACT_ALLOWED_ORIGINS.has(clean)) return true
  if (!IS_PRODUCTION) {
    try {
      const parsed = new URL(clean)
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname.endsWith('.run.app') ||
          parsed.hostname.endsWith('.web.app') ||
          parsed.hostname.endsWith('.firebaseapp.com'))
      ) {
        return true
      }
    } catch {
      return false
    }
  }
  return false
}

interface SessionPayload {
  uid: string
  email: string | null
  iat: number
  exp: number
}

interface VerifiedUser {
  id: string
  uid: string
  email: string | null
  full_name: string
  role: 'super_admin' | 'admin' | 'manager' | 'cashier' | 'employee'
}

interface AuthedRequest extends Request {
  verifiedUser?: VerifiedUser
  firebaseIdToken?: string
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url')
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8')
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = base64UrlEncode(JSON.stringify(payload))
  const sig = crypto
    .createHmac('sha256', EPHEMERAL_SIGNING_KEY)
    .update(encoded)
    .digest('base64url')
  return `${encoded}.${sig}`
}

function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null

  const expectedSig = crypto
    .createHmac('sha256', EPHEMERAL_SIGNING_KEY)
    .update(encoded)
    .digest('base64url')

  const sigBuf = Buffer.from(sig)
  const expectedBuf = Buffer.from(expectedSig)
  if (sigBuf.length !== expectedBuf.length) return null
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as SessionPayload
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {}
  if (!cookieHeader) return result
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k) result[k] = decodeURIComponent(v)
  }
  return result
}

function extractTokens(req: Request): { sessionToken: string | null; firebaseIdToken: string | null } {
  const fbHeader = req.headers['x-firebase-id-token']
  let firebaseIdToken = typeof fbHeader === 'string' && fbHeader.trim() ? fbHeader.trim() : null

  let bearerToken: string | null = null
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim()
    if (t) bearerToken = t
  }

  const headerSession = req.headers['x-session-token']
  const cookies = parseCookies(req.headers.cookie)
  const cookieSession = cookies[SESSION_COOKIE_NAME] || null

  // Firebase Auth ID tokens are 3-segment JWTs; HMAC session tokens are 2-segment strings
  if (!firebaseIdToken && bearerToken && bearerToken.split('.').length === 3) {
    firebaseIdToken = bearerToken
  }

  const sessionToken =
    (typeof headerSession === 'string' && headerSession.trim() ? headerSession.trim() : null) ||
    (bearerToken && bearerToken.split('.').length === 2 ? bearerToken : null) ||
    cookieSession

  return { sessionToken, firebaseIdToken }
}

function cleanDigits(val?: string | null): string {
  return (val || '').replace(/\D/g, '')
}

function normalizeStr(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/[\s_.-]+/g, '')
}

async function isUserBannedOrDeleted(
  params: {
    id?: string | null
    email?: string | null
    fullName?: string | null
    phone?: string | null
    loginOrEmail?: string | null
  },
  idToken: string
): Promise<{ blocked: boolean; reason?: string }> {
  const emailLower = (params.email || '').trim().toLowerCase()
  const loginLower = (params.loginOrEmail || '').trim().toLowerCase()
  const phoneDigits = cleanDigits(params.phone)
  const normName = normalizeStr(params.fullName)

  try {
    const delSnap = await restDb.getDoc('system_metadata', 'deleted_registry', idToken)
    if (delSnap.exists) {
      const d = delSnap.data
      const ids = Array.isArray(d.ids) ? (d.ids as string[]) : []
      const emails = Array.isArray(d.emails) ? (d.emails as string[]).map((e) => e.toLowerCase()) : []
      const usernames = Array.isArray(d.usernames) ? (d.usernames as string[]).map((u) => u.toLowerCase()) : []
      const phones = Array.isArray(d.phones) ? (d.phones as string[]) : []

      // Strict exact matching only — never block one email domain (e.g. rayxona@crm.uz)
      // because another record with a different domain (e.g. rayxona@sak) shared the local prefix.
      const bareLoginOnly = !emailLower && loginLower && !loginLower.includes('@')
      if (
        (params.id && ids.includes(params.id)) ||
        (emailLower && emails.includes(emailLower)) ||
        (loginLower && loginLower.includes('@') && emails.includes(loginLower)) ||
        (bareLoginOnly && usernames.includes(loginLower)) ||
        (phoneDigits.length >= 7 && phones.some((p) => {
          const pd = cleanDigits(p)
          return pd.length >= 7 && (pd === phoneDigits || pd.endsWith(phoneDigits) || phoneDigits.endsWith(pd))
        }))
      ) {
        return {
          blocked: true,
          reason: "Sizning hisobingiz administrator tomonidan tizimdan o'chirilgan.",
        }
      }
    }
  } catch {}

  try {
    const bansSnap = await restDb.getDoc('system_metadata', 'auth_bans', idToken)
    if (bansSnap.exists) {
      const bans = bansSnap.data as Record<string, Record<string, { id?: string; email?: string; action?: string }>>
      const blockedIds = bans.blocked_ids || {}
      const blockedEmails = bans.blocked_emails || {}
      const blockedUsernames = bans.blocked_usernames || {}
      const blockedPhones = bans.blocked_phones || {}
      const blockedNames = bans.blocked_names || {}

      if (params.id && blockedIds[params.id]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
      if (emailLower && blockedEmails[emailLower]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
      if (loginLower && loginLower.includes('@') && blockedEmails[loginLower]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
      if (!emailLower && loginLower && !loginLower.includes('@') && blockedUsernames[loginLower]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
      if (phoneDigits.length >= 7) {
        for (const [bp] of Object.entries(blockedPhones)) {
          const bd = cleanDigits(bp)
          if (bd.length >= 7 && (bd === phoneDigits || bd.endsWith(phoneDigits) || phoneDigits.endsWith(bd))) {
            return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
          }
        }
      }
      if (!emailLower && !params.id && normName && normName.length >= 3 && blockedNames[normName]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
    }
  } catch {}

  return { blocked: false }
}

interface ProfileResolutionOutcome {
  user: VerifiedUser | null
  failureCode?:
    | 'ROLE_DOC_INACTIVE'
    | 'PROFILE_INACTIVE_OR_DELETED'
    | 'ACCOUNT_BANNED_OR_DELETED'
    | 'FIRESTORE_RULES_DENIED'
    | 'ROLE_NOT_LINKED'
  failureMessage?: string
}

async function resolveLiveProfileDetailed(
  uid: string,
  email: string | null,
  emailVerified: boolean,
  idToken: string
): Promise<ProfileResolutionOutcome> {
  const cleanEmail = (email || '').trim().toLowerCase()
  const isPrimarySuperAdmin = emailVerified && cleanEmail === PRIMARY_SUPER_ADMIN_EMAIL
  let sawFirestore403 = false

  // 1. Check authoritative UID-keyed role doc first
  try {
    const roleDoc = await restDb.getDoc('user_roles', uid, idToken)
    if (roleDoc.exists) {
      const rData = roleDoc.data
      if (rData.is_active !== true || rData.is_deleted === true) {
        return {
          user: null,
          failureCode: 'ROLE_DOC_INACTIVE',
          failureMessage: "Foydalanuvchi roli faol emas yoki o'chirilgan.",
        }
      }
      const staffId = String(rData.profile_id || uid).trim() || uid
      const profDoc = await restDb.getDoc('profiles', staffId, idToken).catch((err) => {
        if (err instanceof Error && err.message.includes('(403)')) sawFirestore403 = true
        return null
      })
      if (profDoc && profDoc.exists) {
        const pData = profDoc.data
        if (pData.is_active === false || pData.is_deleted === true || pData.deleted_at) {
          return {
            user: null,
            failureCode: 'PROFILE_INACTIVE_OR_DELETED',
            failureMessage: "Xodim profili nofaol yoki o'chirilgan.",
          }
        }
        const banStatus = await isUserBannedOrDeleted(
          {
            id: staffId,
            email: (pData.email as string) || email,
            fullName: pData.full_name as string,
            phone: pData.phone as string,
          },
          idToken
        )
        if (banStatus.blocked) {
          return {
            user: null,
            failureCode: 'ACCOUNT_BANNED_OR_DELETED',
            failureMessage: banStatus.reason,
          }
        }
        return {
          user: {
            id: staffId,
            uid,
            email: ((pData.email as string) || email || null) as string | null,
            full_name: String(pData.full_name || 'Xodim'),
            role: (rData.role as VerifiedUser['role']) || (pData.role as VerifiedUser['role']) || 'manager',
          },
        }
      }

      const banStatus = await isUserBannedOrDeleted({ id: staffId, email }, idToken)
      if (banStatus.blocked) {
        return {
          user: null,
          failureCode: 'ACCOUNT_BANNED_OR_DELETED',
          failureMessage: banStatus.reason,
        }
      }
      return {
        user: {
          id: staffId,
          uid,
          email,
          full_name: isPrimarySuperAdmin ? 'Super Admin' : 'Xodim',
          role: (rData.role as VerifiedUser['role']) || 'manager',
        },
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('(403)')) sawFirestore403 = true
  }

  // 2. Fallback to profiles/{uid}
  try {
    const byId = await restDb.getDoc('profiles', uid, idToken)
    if (byId.exists) {
      const data = byId.data
      if (data.is_active === false || data.is_deleted === true || data.deleted_at) {
        return {
          user: null,
          failureCode: 'PROFILE_INACTIVE_OR_DELETED',
          failureMessage: "Xodim profili nofaol yoki o'chirilgan.",
        }
      }
      const banStatus = await isUserBannedOrDeleted(
        {
          id: byId.id,
          email: (data.email as string) || email,
          fullName: data.full_name as string,
          phone: data.phone as string,
        },
        idToken
      )
      if (banStatus.blocked) {
        return {
          user: null,
          failureCode: 'ACCOUNT_BANNED_OR_DELETED',
          failureMessage: banStatus.reason,
        }
      }
      return {
        user: {
          id: byId.id,
          uid,
          email: ((data.email as string) || email || null) as string | null,
          full_name: String(data.full_name || 'Xodim'),
          role: (data.role as VerifiedUser['role']) || 'manager',
        },
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('(403)')) sawFirestore403 = true
  }

  // 3. Verified Primary Super Admin bootstrap lookup (permitted under rules via email_verified == true)
  if (isPrimarySuperAdmin) {
    try {
      const docs = await restDb.listCollection('profiles', idToken)
      const matched = docs.find(
        (d) =>
          String(d.data.email || '').trim().toLowerCase() === cleanEmail &&
          d.data.is_active !== false &&
          d.data.is_deleted !== true
      )
      if (matched) {
        return {
          user: {
            id: matched.id,
            uid,
            email: cleanEmail,
            full_name: String(matched.data.full_name || 'Super Admin'),
            role: 'super_admin',
          },
        }
      }
    } catch {}
    return {
      user: {
        id: uid,
        uid,
        email: cleanEmail,
        full_name: 'Super Admin',
        role: 'super_admin',
      },
    }
  }

  return {
    user: null,
    failureCode: sawFirestore403 ? 'FIRESTORE_RULES_DENIED' : 'ROLE_NOT_LINKED',
    failureMessage: sawFirestore403
      ? "Firestore Security Rules ushbu UID uchun profil/rol o'qishni rad etdi (user_roles/{uid} biriktirilganini tekshiring)."
      : "Ushbu Firebase Auth hisobi Firestore user_roles/{uid} bilan bog'lanmagan.",
  }
}

async function resolveLiveProfileWithToken(
  uid: string,
  email: string | null,
  emailVerified: boolean,
  idToken: string
): Promise<VerifiedUser | null> {
  const outcome = await resolveLiveProfileDetailed(uid, email, emailVerified, idToken)
  return outcome.user
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https'
  const cookieAttrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    'HttpOnly',
    ...(isHttps ? ['Secure', 'SameSite=None', 'Partitioned'] : ['SameSite=Lax']),
  ]
  res.setHeader('Set-Cookie', cookieAttrs.join('; '))
}

async function verifyFirebaseIdTokenViaRest(
  idToken: string
): Promise<{ uid: string; email: string | null; emailVerified: boolean } | null> {
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    )
    if (!resp.ok) return null
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>
    }
    const u = data.users?.[0]
    if (!u?.localId) return null
    return {
      uid: u.localId,
      email: u.email || null,
      emailVerified: Boolean(u.emailVerified),
    }
  } catch {
    return null
  }
}

async function verifyFirebaseEmailPasswordViaRest(
  email: string,
  password: string
): Promise<{ uid: string; email: string; idToken: string; emailVerified: boolean } | null> {
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${firebaseConfig.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    )
    if (!resp.ok) return null
    const data = (await resp.json()) as { localId?: string; email?: string; idToken?: string }
    if (!data.localId || !data.idToken) return null
    const lookup = await verifyFirebaseIdTokenViaRest(data.idToken)
    return {
      uid: data.localId,
      email: data.email || email,
      idToken: data.idToken,
      emailVerified: Boolean(lookup?.emailVerified),
    }
  } catch {
    return null
  }
}

async function requireSession(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { sessionToken, firebaseIdToken } = extractTokens(req)
    if (!firebaseIdToken) {
      res.status(401).json({
        ok: false,
        code: 'FIREBASE_TOKEN_REQUIRED',
        error: "Firebase autentifikatsiyasi talab qilinadi. Iltimos, tizimga qaytadan kiring.",
      })
      return
    }

    const fbUser = await verifyFirebaseIdTokenViaRest(firebaseIdToken)
    if (!fbUser) {
      res.status(401).json({
        ok: false,
        code: 'FIREBASE_TOKEN_INVALID_OR_EXPIRED',
        error: "Firebase ID tokeni yaroqsiz yoki muddati tugagan. Qaytadan tizimga kiring.",
      })
      return
    }

    const resolution = await resolveLiveProfileDetailed(
      fbUser.uid,
      fbUser.email,
      fbUser.emailVerified,
      firebaseIdToken
    )
    if (!resolution.user) {
      res.status(403).json({
        ok: false,
        code: resolution.failureCode || 'ACCOUNT_INACTIVE',
        error:
          resolution.failureMessage ||
          "Hisobingiz faol emas, bloklangan yoki tizimdan o'chirilgan.",
      })
      return
    }

    if (sessionToken) {
      const payload = verifySessionToken(sessionToken)
      if (payload && payload.uid !== resolution.user.id && payload.uid !== fbUser.uid) {
        res.status(401).json({
          ok: false,
          code: 'SESSION_USER_MISMATCH',
          error: "Sessiya foydalanuvchisi mos kelmadi. Iltimos, qaytadan kiring.",
        })
        return
      }
    }

    req.verifiedUser = resolution.user
    req.firebaseIdToken = firebaseIdToken
    next()
  } catch (err) {
    console.error('Auth verification error:', err instanceof Error ? err.message : 'unknown')
    res.status(500).json({
      ok: false,
      error: "Foydalanuvchi huquqlarini tekshirishda server xatosi yuz berdi.",
    })
  }
}

function requireSuperAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.verifiedUser) {
    res.status(401).json({ ok: false, error: "Avtorizatsiya talab qilinadi." })
    return
  }
  if (req.verifiedUser.role !== 'super_admin') {
    res.status(403).json({
      ok: false,
      code: 'FORBIDDEN_SUPER_ADMIN_ONLY',
      error: "Ruxsat rad etildi: Ushbu amalni faqat vakolatli Super Admin bajarishi mumkin.",
    })
    return
  }
  next()
}

class HttpError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function startServer() {
  const app = express()
  app.set('trust proxy', 1)

  // Secret-safe structured access logger for /api/* routes (never logs headers, tokens, or bodies)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next()
      return
    }
    const startMs = Date.now()
    res.on('finish', () => {
      const durationMs = Date.now() - startMs
      console.log(
        JSON.stringify({
          type: 'api_request',
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs,
          timestamp: new Date().toISOString(),
        })
      )
    })
    next()
  })

  app.use((req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.headers.origin
    res.setHeader('Vary', 'Origin')

    if (typeof originHeader === 'string' && originHeader.trim()) {
      const cleanOrigin = originHeader.trim()
      if (!isAllowedOrigin(cleanOrigin)) {
        if (
          req.path.startsWith('/api') &&
          (req.method === 'OPTIONS' ||
            req.method === 'POST' ||
            req.method === 'PUT' ||
            req.method === 'PATCH' ||
            req.method === 'DELETE')
        ) {
          res.status(403).json({ ok: false, code: 'CORS_ORIGIN_FORBIDDEN', error: 'Origin ruxsat etilmagan.' })
          return
        }
        next()
        return
      }
      res.setHeader('Access-Control-Allow-Origin', cleanOrigin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-session-token, x-firebase-id-token'
      )
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    }

    if (req.method === 'OPTIONS' && req.path.startsWith('/api')) {
      res.status(204).end()
      return
    }

    next()
  })

  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'healthy',
      runtime: 'node-express',
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      env: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    })
  })

  // Trusted server-side clock endpoint for global workstation date/time validation
  app.get('/api/system-time', (_req, res) => {
    const nowMs = Date.now()
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Expires', '0')
    res.json({
      ok: true,
      serverTimeMs: nowMs,
      serverIso: new Date(nowMs).toISOString(),
      expectedTimeZone: 'Asia/Tashkent',
      expectedUtcOffsetMinutes: 300,
    })
  })

  app.head('/api/system-time', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Expires', '0')
    res.status(204).end()
  })

  // Issue verified server session from Firebase Auth ID token
  app.post('/api/auth/firebase-session', async (req: Request, res: Response) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : ''
      if (!idToken) {
        res.status(400).json({ ok: false, error: 'idToken talab qilinadi.' })
        return
      }
      const fbUser = await verifyFirebaseIdTokenViaRest(idToken)
      if (!fbUser) {
        res.status(401).json({ ok: false, error: 'Firebase tokeni yaroqsiz.' })
        return
      }

      const liveUser = await resolveLiveProfileWithToken(
        fbUser.uid,
        fbUser.email,
        fbUser.emailVerified,
        idToken
      )
      if (!liveUser) {
        res.status(403).json({
          ok: false,
          error: "Hisob topilmadi, bloklangan yoki o'chirilgan.",
        })
        return
      }

      const now = Date.now()
      const token = signSessionToken({
        uid: liveUser.id,
        email: liveUser.email,
        iat: now,
        exp: now + SESSION_TTL_MS,
      })
      setSessionCookie(req, res, token)
      res.json({ ok: true, token, user: liveUser })
    } catch (err) {
      console.error('/api/auth/firebase-session error:', err)
      res.status(500).json({ ok: false, error: 'Sessiya yaratishda xatolik.' })
    }
  })

  // Issue verified server session via Firebase Auth email/username + password
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const rawInput = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : ''
      const cleanInput = rawInput.toLowerCase()
      const cleanPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : ''

      if (!cleanInput || !cleanPassword) {
        res.status(400).json({ ok: false, error: 'Login va parol kiritilishi shart.' })
        return
      }

      const candidateEmails = cleanInput.includes('@')
        ? [cleanInput]
        : [`${cleanInput}@crm.uz`, `${cleanInput}@crm.local`]

      let fbAuthResult: { uid: string; email: string; idToken: string; emailVerified: boolean } | null = null
      for (const candidateEmail of candidateEmails) {
        fbAuthResult = await verifyFirebaseEmailPasswordViaRest(candidateEmail, cleanPassword)
        if (fbAuthResult) break
      }

      if (!fbAuthResult) {
        res.status(401).json({ ok: false, error: "Login yoki parol noto'g'ri." })
        return
      }

      const liveUser = await resolveLiveProfileWithToken(
        fbAuthResult.uid,
        fbAuthResult.email,
        fbAuthResult.emailVerified,
        fbAuthResult.idToken
      )
      if (!liveUser) {
        res.status(403).json({
          ok: false,
          error: "Hisobingiz faol emas, bloklangan yoki tizimdan o'chirilgan.",
        })
        return
      }

      const now = Date.now()
      const token = signSessionToken({
        uid: liveUser.id,
        email: liveUser.email,
        iat: now,
        exp: now + SESSION_TTL_MS,
      })
      setSessionCookie(req, res, token)
      res.json({ ok: true, token, user: liveUser })
    } catch (err) {
      console.error('/api/auth/login error:', err)
      res.status(500).json({ ok: false, error: 'Autentifikatsiya xatosi yuz berdi.' })
    }
  })

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
    res.json({ ok: true })
  })

  app.post('/api/auth/refresh', requireSession, (req: AuthedRequest, res: Response) => {
    const user = req.verifiedUser!
    const now = Date.now()
    const token = signSessionToken({
      uid: user.id,
      email: user.email,
      iat: now,
      exp: now + SESSION_TTL_MS,
    })
    setSessionCookie(req, res, token)
    res.json({ ok: true, token, user })
  })

  app.get('/api/auth/me', requireSession, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, user: req.verifiedUser })
  })

  // Super Admin ONLY: Advance application workflow stage ('review' or 'awaiting_payment')
  app.post('/api/applications/:id/stage', requireSession, requireSuperAdmin, async (req: AuthedRequest, res: Response) => {
    try {
      const clientId = String(req.params.id || '').trim()
      const targetStage = String(req.body?.stage || '').trim()
      const caller = req.verifiedUser!
      const idToken = req.firebaseIdToken!

      if (caller.role !== 'super_admin') {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN_SUPER_ADMIN_ONLY',
          error: "Ruxsat rad etildi: Ariza holatini faqat Super Admin o'zgartira oladi.",
        })
        return
      }

      if (!clientId) {
        res.status(400).json({ ok: false, error: 'Ariza ID ko‘rsatilmagan.' })
        return
      }

      if (targetStage === 'completed') {
        res.status(403).json({
          ok: false,
          code: 'PAYMENT_CONFIRMATION_REQUIRED',
          error: "Ariza faqat Super Admin to'lovni tasdiqlaganidan so'ng yakunlanadi.",
        })
        return
      }

      if (targetStage !== 'review' && targetStage !== 'awaiting_payment') {
        res.status(400).json({
          ok: false,
          code: 'INVALID_STAGE',
          error: "Noto'g'ri bosqich ko'rsatildi. Faqat 'review' yoki 'awaiting_payment' ruxsat etiladi.",
        })
        return
      }

      let targetCollection: 'clients' | 'archived_clients' = 'clients'
      let snap = await restDb.getDoc('clients', clientId, idToken)
      if (!snap.exists) {
        snap = await restDb.getDoc('archived_clients', clientId, idToken)
        targetCollection = 'archived_clients'
      }

      if (!snap.exists) {
        res.status(404).json({ ok: false, error: 'Ariza topilmadi.' })
        return
      }

      const data = snap.data
      if (data.deleted_at) {
        res.status(404).json({ ok: false, error: "Ariza o'chirilgan." })
        return
      }

      if (data.status === 'blocked' || data.status === 'inactive' || data.status === 'expired') {
        res.status(409).json({
          ok: false,
          code: 'INVALID_APPLICATION_STATUS',
          error: "Nofaol yoki bloklangan arizaning bosqichini o'zgartirib bo'lmaydi.",
        })
        return
      }

      const currentStage = resolveApplicationStage(data)
      const validation = validateStageTransition(currentStage, targetStage)
      if (!validation.ok) {
        res.status(validation.status || 409).json({
          ok: false,
          code: validation.code || 'INVALID_TRANSITION',
          error: validation.error || "Ariza bosqichini o'zgartirib bo'lmaydi.",
        })
        return
      }

      if (validation.idempotent) {
        res.json({
          ok: true,
          alreadyInStage: true,
          notificationCreated: false,
          client: { id: clientId, ...data },
        })
        return
      }

      const nowIso = new Date().toISOString()
      const appNumber = formatApplicationNumber(clientId)
      const updates: Record<string, unknown> = {
        workflow_stage: targetStage,
        updated_at: nowIso,
      }

      if (targetStage === 'review') {
        updates.review_started_at = nowIso
        updates.review_started_by = caller.id
        updates.review_started_by_name = caller.full_name
      } else if (targetStage === 'awaiting_payment') {
        updates.reviewed_at = nowIso
        updates.reviewed_by = caller.id
        updates.reviewed_by_name = caller.full_name
      }

      const recipientManagerId = String(data.assigned_to || data.created_by || '').trim()

      const historyEntry = buildStatusHistoryPayload({
        clientId,
        previousStatus: currentStage,
        newStatus: targetStage,
        actorId: caller.id,
        actorRole: caller.role,
        actorName: caller.full_name,
        managerId: recipientManagerId || null,
        createdAt: nowIso,
        description:
          targetStage === 'review'
            ? `Ariza ${appNumber} ko'rib chiqishga qabul qilindi (${caller.full_name})`
            : `Ariza ${appNumber} ko'rib chiqildi. To'lov kutilmoqda (${caller.full_name})`,
      })

      const notifEntry = recipientManagerId
        ? buildManagerStageNotification({
            clientId,
            recipientManagerId,
            stage: targetStage,
            createdAt: nowIso,
          })
        : null

      const [existingHistorySnap, existingNotifSnap] = await Promise.all([
        restDb.getDoc('activity_logs', historyEntry.docId, idToken),
        notifEntry ? restDb.getDoc('notifications', notifEntry.docId, idToken) : Promise.resolve(null),
      ])

      const writes: FirestoreRestWriteOp[] = [
        {
          type: 'patch',
          collection: targetCollection,
          docId: clientId,
          data: updates,
          preconditionUpdateTime: snap.updateTime,
        },
      ]

      if (!existingHistorySnap.exists) {
        writes.push({
          type: 'set',
          collection: 'activity_logs',
          docId: historyEntry.docId,
          data: historyEntry.payload,
          preconditionExists: false,
        })
      }

      let notificationCreated = false
      if (notifEntry && existingNotifSnap && !existingNotifSnap.exists) {
        writes.push({
          type: 'set',
          collection: 'notifications',
          docId: notifEntry.docId,
          data: notifEntry.payload,
          preconditionExists: false,
        })
        notificationCreated = true
      }

      await restDb.commitWrites(writes, idToken)

      if (data.partition_block === 'sim_orders' || String(data.service_type || '').toLowerCase().includes('sim')) {
        await restDb.patchDoc('sim_orders', clientId, updates, idToken).catch(() => {})
      }

      res.json({
        ok: true,
        alreadyInStage: false,
        notificationCreated,
        client: { id: clientId, ...data, ...updates },
      })
    } catch (err) {
      console.error('/api/applications/:id/stage error:', err)
      res.status(500).json({ ok: false, error: "Ariza bosqichini yangilashda xatolik yuz berdi." })
    }
  })

  // Super Admin ONLY: Atomic & idempotent payment confirmation + application completion
  const handleConfirmPayment = async (req: AuthedRequest, res: Response) => {
    const caller = req.verifiedUser!
    const idToken = req.firebaseIdToken!
    const clientId = String(req.params.id || req.body?.clientId || '').trim()
    const rawPaymentType = String(req.body?.paymentType || 'cash').trim()
    const paymentType = (['cash', 'card', 'transfer', 'other'].includes(rawPaymentType)
      ? rawPaymentType
      : 'cash') as 'cash' | 'card' | 'transfer' | 'other'

    if (!clientId) {
      res.status(400).json({ ok: false, error: 'Ariza ID ko‘rsatilmagan.' })
      return
    }

    try {
      const nowIso = new Date().toISOString()
      const todayStr = nowIso.slice(0, 10)

      let targetCollection: 'clients' | 'archived_clients' = 'clients'
      let clientSnap: FirestoreRestDoc = await restDb.getDoc('clients', clientId, idToken)
      if (!clientSnap.exists) {
        clientSnap = await restDb.getDoc('archived_clients', clientId, idToken)
        targetCollection = 'archived_clients'
      }

      if (!clientSnap.exists) {
        throw new HttpError(404, 'Ariza bazadan topilmadi.', 'NOT_FOUND')
      }

      const cData = clientSnap.data
      if (cData.deleted_at) {
        throw new HttpError(404, "O'chirilgan ariza uchun to'lovni tasdiqlab bo'lmaydi.", 'DELETED')
      }

      if (cData.status === 'blocked' || cData.status === 'inactive' || cData.status === 'expired') {
        throw new HttpError(409, "Bloklangan yoki muddati o'tgan ariza uchun to'lov tasdiqlanmaydi.", 'INVALID_STATUS')
      }

      const paymentDocId = `pay_${clientId}`
      const paymentSnap = await restDb.getDoc('payments', paymentDocId, idToken)

      const alreadyCompleted =
        cData.status === 'completed' ||
        cData.payment_status === 'completed' ||
        cData.workflow_stage === 'completed'

      if (alreadyCompleted) {
        const existingPaymentData = paymentSnap.exists
          ? { id: paymentSnap.id, ...paymentSnap.data }
          : null
        res.json({
          ok: true,
          alreadyConfirmed: true,
          client: { id: clientId, ...cData },
          payment: existingPaymentData,
        })
        return
      }

      const mgrId = String(cData.assigned_to || cData.created_by || '').trim()
      const commKey = mgrId ? `${mgrId}_${clientId}` : ''
      const existingCommSnap = commKey
        ? await restDb.getDoc('manager_commissions', commKey, idToken)
        : null
      const mgrProfSnap = mgrId ? await restDb.getDoc('profiles', mgrId, idToken) : null

      const amount = Math.max(0, Math.round(Number(cData.service_price ?? cData.amount ?? 0)))
      const cost = Math.max(0, Math.round(Number(cData.service_cost ?? 0)))
      const netProfit = Math.max(0, amount - cost)
      const commissionAmount = Math.round(netProfit * 0.4)

      const existingPay = paymentSnap.exists ? paymentSnap.data : null
      if (existingPay?.client_id && String(existingPay.client_id) !== clientId) {
        throw new HttpError(409, "To'lov yozuvi ushbu arizaga tegishli emas.", 'PAYMENT_CLIENT_MISMATCH')
      }

      const previousStage = resolveApplicationStage(cData)
      const appNumber = formatApplicationNumber(clientId)

      const clientUpdates: Record<string, unknown> = {
        status: 'completed',
        payment_status: 'completed',
        workflow_stage: 'completed',
        payment_reference: paymentDocId,
        cashier_id: caller.id,
        confirmed_by: caller.id,
        confirmed_by_name: caller.full_name,
        cashier_confirmed_at: nowIso,
        completed_at: nowIso,
        reviewed_at: cData.reviewed_at || nowIso,
        reviewed_by: cData.reviewed_by || caller.id,
        updated_at: nowIso,
      }

      const paymentPayload: Record<string, unknown> = {
        client_id: clientId,
        manager_id: mgrId || null,
        amount: Math.max(1, amount),
        payment_type: paymentType,
        payment_status: 'paid',
        payment_date: nowIso,
        description: `Kassa to'lovi: ${String(cData.service_type || 'Xizmat')} (${String(cData.first_name || '')} ${String(cData.last_name || '')})`.trim(),
        confirmed_by: caller.id,
        confirmed_by_name: caller.full_name,
        confirmed_at: nowIso,
        created_by: caller.id,
        deleted_at: null,
        created_at: existingPay?.created_at || nowIso,
        updated_at: nowIso,
      }

      const historyEntry = buildStatusHistoryPayload({
        clientId,
        previousStatus: previousStage,
        newStatus: 'completed',
        actorId: caller.id,
        actorRole: caller.role,
        actorName: caller.full_name,
        managerId: mgrId || null,
        createdAt: nowIso,
        description: `To'lov Super Admin (${caller.full_name}) tomonidan tasdiqlandi (${amount} so'm). Ariza ${appNumber} yakunlandi.`,
        extraMetadata: {
          payment_type: paymentType,
          payment_reference: paymentDocId,
          amount,
          confirmed_by: caller.id,
        },
      })

      const notifEntry = mgrId
        ? buildManagerStageNotification({
            clientId,
            recipientManagerId: mgrId,
            stage: 'completed',
            createdAt: nowIso,
          })
        : null

      const [existingHistorySnap, existingNotifSnap] = await Promise.all([
        restDb.getDoc('activity_logs', historyEntry.docId, idToken),
        notifEntry ? restDb.getDoc('notifications', notifEntry.docId, idToken) : Promise.resolve(null),
      ])

      const writes: FirestoreRestWriteOp[] = [
        {
          type: 'patch',
          collection: targetCollection,
          docId: clientId,
          data: clientUpdates,
          preconditionUpdateTime: clientSnap.updateTime,
        },
        {
          type: paymentSnap.exists ? 'patch' : 'set',
          collection: 'payments',
          docId: paymentDocId,
          data: paymentPayload,
        },
      ]

      if (commKey && existingCommSnap && !existingCommSnap.exists) {
        writes.push({
          type: 'set',
          collection: 'manager_commissions',
          docId: commKey,
          data: {
            manager_id: mgrId,
            client_id: clientId,
            client_name: `${String(cData.first_name || '')} ${String(cData.last_name || '')}`.trim(),
            service_type: String(cData.service_type || 'Xizmat'),
            revenue: amount,
            cost,
            net_profit: netProfit,
            commission_rate: 40,
            commission_amount: commissionAmount,
            date: todayStr,
            created_at: nowIso,
          },
          preconditionExists: false,
        })

        if (mgrProfSnap && mgrProfSnap.exists) {
          const pData = mgrProfSnap.data
          if (pData.is_active !== false && !pData.is_deleted && !pData.deleted_at) {
            const prevTotal = Number(pData.total_commission || 0)
            const prevDaily =
              pData.last_commission_date === todayStr ? Number(pData.daily_commission || 0) : 0
            const prevDailyCount =
              pData.last_commission_date === todayStr ? Number(pData.daily_clients_count || 0) : 0
            const prevTotalCount = Number(pData.clients_count || 0)

            writes.push({
              type: 'patch',
              collection: 'profiles',
              docId: mgrId,
              data: {
                total_commission: prevTotal + commissionAmount,
                daily_commission: prevDaily + commissionAmount,
                daily_clients_count: prevDailyCount + 1,
                clients_count: prevTotalCount + 1,
                last_commission_date: todayStr,
                commission_rate: 40,
                updated_at: nowIso,
              },
              preconditionUpdateTime: mgrProfSnap.updateTime,
            })
          }
        }
      }

      if (!existingHistorySnap.exists) {
        writes.push({
          type: 'set',
          collection: 'activity_logs',
          docId: historyEntry.docId,
          data: historyEntry.payload,
          preconditionExists: false,
        })
      }

      let notificationCreated = false
      if (notifEntry && existingNotifSnap && !existingNotifSnap.exists) {
        writes.push({
          type: 'set',
          collection: 'notifications',
          docId: notifEntry.docId,
          data: notifEntry.payload,
          preconditionExists: false,
        })
        notificationCreated = true
      }

      await restDb.commitWrites(writes, idToken)

      const isSimOrder =
        cData.partition_block === 'sim_orders' ||
        String(cData.service_type || '').toLowerCase().includes('sim')
      if (isSimOrder) {
        await restDb.patchDoc('sim_orders', clientId, clientUpdates, idToken).catch(() => {})
      }

      res.json({
        ok: true,
        alreadyConfirmed: false,
        notificationCreated,
        client: { id: clientId, ...cData, ...clientUpdates },
        payment: { id: paymentDocId, ...paymentPayload },
      })
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ ok: false, code: err.code, error: err.message })
        return
      }
      console.error('Payment confirm transaction failed:', err)
      res.status(500).json({
        ok: false,
        code: 'PAYMENT_CONFIRM_FAILED',
        error: "To'lovni tasdiqlashda server xatosi yuz berdi. Ariza holati o'zgarmadi, qayta urinib ko'ring.",
      })
    }
  }

  app.post('/api/payments/confirm', requireSession, requireSuperAdmin, handleConfirmPayment)
  app.post('/api/applications/:id/confirm-payment', requireSession, requireSuperAdmin, handleConfirmPayment)

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, code: 'API_NOT_FOUND', error: 'API route topilmadi.' })
  })

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('Unhandled API error:', err)
      res.status(500).json({ ok: false, error: "Serverda kutilmagan xatolik yuz berdi." })
      return
    }
    next(err)
  })

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    const distDir = path.resolve(__dirname, 'dist')
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir))
      app.use((_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'))
      })
    } else {
      app.get('/', (_req, res) => {
        res.json({ ok: true, service: 'sak-prime-travel-crm-api', health: '/api/health' })
      })
    }
  }

  const parsedPort = Number.parseInt(String(process.env.PORT || '3000').trim(), 10)
  const port = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 3000
  const server: Server = app.listen(port, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        type: 'server_started',
        host: '0.0.0.0',
        port,
        env: process.env.NODE_ENV || 'development',
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
      })
    )
  })

  server.keepAliveTimeout = 65_000
  server.headersTimeout = 66_000

  let shuttingDown = false
  const handleShutdown = (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
    server.close(() => {
      process.exit(0)
    })
    setTimeout(() => {
      process.exit(1)
    }, 10_000).unref()
  }

  process.on('SIGTERM', () => handleShutdown('SIGTERM'))
  process.on('SIGINT', () => handleShutdown('SIGINT'))
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'unknown')
  process.exit(1)
})
