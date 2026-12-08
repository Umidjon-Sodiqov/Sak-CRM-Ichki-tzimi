import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { initializeApp, getApps, getApp } from 'firebase/app'
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  runTransaction,
} from 'firebase/firestore'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8')
)
const fbApp = !getApps().length ? initializeApp(firebaseConfig) : getApp()
const db = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId)

const SESSION_COOKIE_NAME = 'sak_session'
const SESSION_TTL_MS = 15 * 60 * 1000
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto
    .createHmac('sha256', 'sak-prime-travel-session-key-v1')
    .update(`${firebaseConfig.projectId}:${firebaseConfig.apiKey}:${firebaseConfig.appId}`)
    .digest('hex')

interface SessionPayload {
  uid: string
  email: string | null
  iat: number
  exp: number
}

interface VerifiedUser {
  id: string
  email: string | null
  full_name: string
  role: 'super_admin' | 'admin' | 'manager' | 'cashier' | 'employee'
}

interface AuthedRequest extends Request {
  verifiedUser?: VerifiedUser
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
    .createHmac('sha256', SESSION_SECRET)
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
    .createHmac('sha256', SESSION_SECRET)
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

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim()
    if (t) return t
  }
  const headerToken = req.headers['x-session-token']
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim()
  }
  const cookies = parseCookies(req.headers.cookie)
  return cookies[SESSION_COOKIE_NAME] || null
}

function cleanDigits(val?: string | null): string {
  return (val || '').replace(/\D/g, '')
}

function normalizeStr(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/[\s_.-]+/g, '')
}

async function isUserBannedOrDeleted(params: {
  id?: string | null
  email?: string | null
  fullName?: string | null
  phone?: string | null
  loginOrEmail?: string | null
}): Promise<{ blocked: boolean; reason?: string }> {
  const emailLower = (params.email || '').trim().toLowerCase()
  const loginLower = (params.loginOrEmail || '').trim().toLowerCase()
  const phoneDigits = cleanDigits(params.phone)
  const normName = normalizeStr(params.fullName)

  try {
    const delSnap = await getDoc(doc(db, 'system_metadata', 'deleted_registry'))
    if (delSnap.exists()) {
      const d = delSnap.data() as Record<string, unknown>
      const ids = Array.isArray(d.ids) ? (d.ids as string[]) : []
      const emails = Array.isArray(d.emails) ? (d.emails as string[]) : []
      const usernames = Array.isArray(d.usernames) ? (d.usernames as string[]) : []
      const phones = Array.isArray(d.phones) ? (d.phones as string[]) : []

      const prefix = emailLower ? emailLower.split('@')[0] : loginLower.split('@')[0]
      if (
        (params.id && ids.includes(params.id)) ||
        (emailLower && emails.includes(emailLower)) ||
        (loginLower && emails.includes(loginLower)) ||
        (prefix && (usernames.includes(prefix) || emails.includes(`${prefix}@crm.uz`) || emails.includes(`${prefix}@crm.local`))) ||
        (phoneDigits.length >= 7 && phones.some((p) => p.endsWith(phoneDigits) || phoneDigits.endsWith(p)))
      ) {
        return {
          blocked: true,
          reason: "Sizning hisobingiz administrator tomonidan tizimdan o'chirilgan.",
        }
      }
    }
  } catch {}

  try {
    const bansSnap = await getDoc(doc(db, 'system_metadata', 'auth_bans'))
    if (bansSnap.exists()) {
      const bans = bansSnap.data() as Record<string, Record<string, { action?: string }>>
      const blockedIds = bans.blocked_ids || {}
      const blockedEmails = bans.blocked_emails || {}
      const blockedUsernames = bans.blocked_usernames || {}
      const blockedPhones = bans.blocked_phones || {}
      const blockedNames = bans.blocked_names || {}

      if (params.id && blockedIds[params.id]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
      if (emailLower) {
        const prefix = emailLower.split('@')[0]
        if (blockedEmails[emailLower] || blockedUsernames[prefix]) {
          return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
        }
      }
      if (loginLower) {
        const prefix = loginLower.split('@')[0]
        if (blockedEmails[loginLower] || blockedUsernames[prefix]) {
          return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
        }
      }
      if (phoneDigits.length >= 7) {
        for (const [bp] of Object.entries(blockedPhones)) {
          const bd = cleanDigits(bp)
          if (bd && (bd === phoneDigits || bd.endsWith(phoneDigits) || phoneDigits.endsWith(bd))) {
            return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
          }
        }
      }
      if (normName && normName.length >= 3 && blockedNames[normName]) {
        return { blocked: true, reason: "Sizning hisobingiz administrator tomonidan bloklangan." }
      }
    }
  } catch {}

  return { blocked: false }
}

async function resolveLiveProfileByIdOrEmail(
  uid: string,
  email?: string | null
): Promise<VerifiedUser | null> {
  const byId = await getDoc(doc(db, 'profiles', uid))
  if (byId.exists()) {
    const data = byId.data() as Record<string, unknown>
    if (data.is_active === false || data.is_deleted === true || data.deleted_at) {
      return null
    }
    const banStatus = await isUserBannedOrDeleted({
      id: byId.id,
      email: (data.email as string) || email,
      fullName: data.full_name as string,
      phone: data.phone as string,
    })
    if (banStatus.blocked) return null
    return {
      id: byId.id,
      email: ((data.email as string) || email || null) as string | null,
      full_name: String(data.full_name || 'Xodim'),
      role: (data.role as VerifiedUser['role']) || 'manager',
    }
  }

  if (email) {
    const cleanEmail = email.trim().toLowerCase()
    const snap = await getDocs(collection(db, 'profiles'))
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>
      if (String(data.email || '').trim().toLowerCase() === cleanEmail) {
        if (data.is_active === false || data.is_deleted === true || data.deleted_at) {
          return null
        }
        const banStatus = await isUserBannedOrDeleted({
          id: d.id,
          email: cleanEmail,
          fullName: data.full_name as string,
          phone: data.phone as string,
        })
        if (banStatus.blocked) return null
        return {
          id: d.id,
          email: cleanEmail,
          full_name: String(data.full_name || 'Xodim'),
          role: (data.role as VerifiedUser['role']) || 'manager',
        }
      }
    }
  }

  return null
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https'
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    maxAge: SESSION_TTL_MS,
    path: '/',
  })
}

async function requireSession(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractSessionToken(req)
    if (!token) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHENTICATED',
        error: "Sessiya topilmadi yoki muddati tugagan. Iltimos, tizimga qaytadan kiring.",
      })
      return
    }

    const payload = verifySessionToken(token)
    if (!payload) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_INVALID',
        error: "Sessiya yaroqsiz yoki muddati tugagan. Qaytadan tizimga kiring.",
      })
      return
    }

    const liveUser = await resolveLiveProfileByIdOrEmail(payload.uid, payload.email)
    if (!liveUser) {
      res.status(403).json({
        ok: false,
        code: 'ACCOUNT_INACTIVE',
        error: "Hisobingiz faol emas, bloklangan yoki tizimdan o'chirilgan.",
      })
      return
    }

    req.verifiedUser = liveUser
    next()
  } catch (err) {
    console.error('Auth verification error:', err)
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
      error: "Ruxsat rad etildi: To'lovni faqat vakolatli Super Admin tasdiqlashi mumkin.",
    })
    return
  }
  next()
}

function matchesStaffRecord(record: Record<string, unknown>, cleanInput: string, inputDigits: string): boolean {
  const rId = String(record.id || '').toLowerCase().trim()
  const rEmail = String(record.email || '').toLowerCase().trim()
  const rPhone = String(record.phone || '').replace(/\D/g, '')
  const rName = String(record.full_name || record.fullName || '').toLowerCase().trim()
  const rUsername = String(record.username || '').toLowerCase().trim()

  if (rId && rId === cleanInput) return true
  if (rEmail && rEmail === cleanInput) return true
  if (rUsername && rUsername === cleanInput) return true
  if (rEmail && rEmail.split('@')[0] === cleanInput.split('@')[0]) return true
  if (rEmail && (rEmail === `${cleanInput}@crm.local` || rEmail === `${cleanInput}@crm.uz`)) return true
  if (inputDigits.length >= 7 && rPhone && (rPhone.endsWith(inputDigits) || inputDigits.endsWith(rPhone))) return true

  const cleanNoSpaces = cleanInput.replace(/[\s_.-]+/g, '')
  const nameNoSpaces = rName.replace(/[\s_.-]+/g, '')
  if (
    nameNoSpaces &&
    cleanNoSpaces.length >= 3 &&
    (nameNoSpaces === cleanNoSpaces || nameNoSpaces.includes(cleanNoSpaces) || cleanNoSpaces.includes(nameNoSpaces))
  ) {
    return true
  }
  return false
}

function verifyStaffPassword(
  record: Record<string, unknown>,
  inputPass: string,
  cloudReg: Record<string, string>,
  cleanInput: string
): boolean {
  const candidates = [
    record.id ? cloudReg[String(record.id)] : undefined,
    record.email ? cloudReg[String(record.email).toLowerCase()] : undefined,
    cloudReg[cleanInput],
    record.full_name ? cloudReg[String(record.full_name).toLowerCase()] : undefined,
  ].filter((v) => v !== undefined && v !== null && String(v).trim() !== '')

  for (const regVal of candidates) {
    if (String(regVal).trim() === inputPass) return true
  }

  const storedPass = record.password ?? record.raw_password ?? record.pass ?? record.pin ?? record.rawPassword
  if (storedPass !== undefined && storedPass !== null && String(storedPass).trim() !== '') {
    return String(storedPass).trim() === inputPass
  }

  // Legacy accounts without stored password field
  return inputPass === '123456' || inputPass === 'admin123' || inputPass === 'password'
}

async function verifyFirebaseIdTokenViaRest(
  idToken: string
): Promise<{ uid: string; email: string | null } | null> {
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
      users?: Array<{ localId?: string; email?: string }>
    }
    const u = data.users?.[0]
    if (!u?.localId) return null
    return { uid: u.localId, email: u.email || null }
  } catch {
    return null
  }
}

async function verifyFirebaseEmailPasswordViaRest(
  email: string,
  password: string
): Promise<{ uid: string; email: string } | null> {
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
    const data = (await resp.json()) as { localId?: string; email?: string }
    if (!data.localId) return null
    return { uid: data.localId, email: data.email || email }
  } catch {
    return null
  }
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
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() })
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

      const liveUser = await resolveLiveProfileByIdOrEmail(fbUser.uid, fbUser.email)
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

  // Issue verified server session from staff credentials (email/username/phone + password)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const rawInput = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : ''
      const cleanInput = rawInput.toLowerCase()
      const cleanPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : ''
      const inputDigits = cleanDigits(cleanInput)

      if (!cleanInput || !cleanPassword) {
        res.status(400).json({ ok: false, error: 'Login va parol kiritilishi shart.' })
        return
      }

      const banCheck = await isUserBannedOrDeleted({
        loginOrEmail: cleanInput,
        email: cleanInput.includes('@') ? cleanInput : undefined,
        phone: inputDigits.length >= 7 ? inputDigits : undefined,
      })
      if (banCheck.blocked) {
        res.status(403).json({ ok: false, error: banCheck.reason || 'Kirish taqiqlangan.' })
        return
      }

      // Check Firebase Auth password directly if email provided
      let fbAuthUser: { uid: string; email: string } | null = null
      if (cleanInput.includes('@')) {
        fbAuthUser = await verifyFirebaseEmailPasswordViaRest(cleanInput, cleanPassword)
      }

      let cloudReg: Record<string, string> = {}
      try {
        const regSnap = await getDoc(doc(db, 'system_metadata', 'passwords_registry'))
        if (regSnap.exists()) {
          cloudReg = regSnap.data() as Record<string, string>
        }
      } catch {}

      const snap = await getDocs(collection(db, 'profiles'))
      const matches: Array<Record<string, unknown> & { id: string }> = []
      snap.forEach((d) => {
        const data = { id: d.id, ...d.data() } as Record<string, unknown> & { id: string }
        if (fbAuthUser && (d.id === fbAuthUser.uid || String(data.email || '').toLowerCase() === fbAuthUser.email.toLowerCase())) {
          matches.push(data)
        } else if (matchesStaffRecord(data, cleanInput, inputDigits)) {
          matches.push(data)
        }
      })

      if (matches.length === 0) {
        res.status(401).json({ ok: false, error: "Bunday login bilan faol xodim topilmadi." })
        return
      }

      const activeMatches = matches.filter(
        (m) => m.is_active !== false && m.is_deleted !== true && !m.deleted_at
      )
      if (activeMatches.length === 0) {
        res.status(403).json({
          ok: false,
          error: "Hisobingiz bloklangan yoki tizimdan o'chirilgan.",
        })
        return
      }

      const rolePriority: Record<string, number> = {
        super_admin: 5,
        admin: 4,
        cashier: 3,
        manager: 2,
        employee: 1,
      }
      const scoreMatch = (m: Record<string, unknown> & { id: string }) => {
        const mId = String(m.id || '').toLowerCase().trim()
        const mEmail = String(m.email || '').toLowerCase().trim()
        const mUsername = String(m.username || '').toLowerCase().trim()
        let score = 0
        if (fbAuthUser && (m.id === fbAuthUser.uid || mEmail === fbAuthUser.email.toLowerCase())) {
          score += 1000
        }
        if (mEmail && mEmail === cleanInput) score += 500
        if (mId && mId === cleanInput) score += 400
        if (mUsername && mUsername === cleanInput) score += 300
        if (fbAuthUser || verifyStaffPassword(m, cleanPassword, cloudReg, cleanInput)) score += 200
        score += rolePriority[String(m.role || 'manager')] || 0
        return score
      }
      activeMatches.sort((a, b) => scoreMatch(b) - scoreMatch(a))

      const fp = activeMatches[0]
      const deepBan = await isUserBannedOrDeleted({
        id: fp.id,
        email: fp.email as string,
        fullName: fp.full_name as string,
        phone: fp.phone as string,
      })
      if (deepBan.blocked) {
        res.status(403).json({ ok: false, error: deepBan.reason || 'Kirish taqiqlangan.' })
        return
      }

      if (!fbAuthUser && !verifyStaffPassword(fp, cleanPassword, cloudReg, cleanInput)) {
        res.status(401).json({ ok: false, error: "Kiritilgan parol noto'g'ri." })
        return
      }

      const verifiedUser: VerifiedUser = {
        id: fp.id,
        email: (fp.email as string) || null,
        full_name: String(fp.full_name || 'Xodim'),
        role: (fp.role as VerifiedUser['role']) || 'manager',
      }

      const now = Date.now()
      const token = signSessionToken({
        uid: verifiedUser.id,
        email: verifiedUser.email,
        iat: now,
        exp: now + SESSION_TTL_MS,
      })
      setSessionCookie(req, res, token)
      res.json({ ok: true, token, user: verifiedUser })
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

  // Advance application review stage ('review' or 'awaiting_payment') — strictly blocks setting 'completed' directly
  app.post('/api/applications/:id/stage', requireSession, async (req: AuthedRequest, res: Response) => {
    try {
      const clientId = String(req.params.id || '').trim()
      const targetStage = String(req.body?.stage || '').trim()
      const caller = req.verifiedUser!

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
          error: "Noto'g'ri bosqich ko'rsatildi. Faqat 'review' yoki 'awaiting_payment' ruxsat etiladi.",
        })
        return
      }

      const activeRef = doc(db, 'clients', clientId)
      const archRef = doc(db, 'archived_clients', clientId)
      let targetRef = activeRef
      let snap = await getDoc(activeRef)
      if (!snap.exists()) {
        snap = await getDoc(archRef)
        targetRef = archRef
      }

      if (!snap.exists()) {
        res.status(404).json({ ok: false, error: 'Ariza topilmadi.' })
        return
      }

      const data = snap.data() as Record<string, unknown>
      if (data.deleted_at) {
        res.status(404).json({ ok: false, error: "Ariza o'chirilgan." })
        return
      }

      // Authorization: super_admin, admin, cashier, or owning/assigned manager
      const isPrivileged =
        caller.role === 'super_admin' || caller.role === 'admin' || caller.role === 'cashier'
      const isOwner =
        String(data.created_by || '') === caller.id ||
        String(data.assigned_to || '') === caller.id

      if (!isPrivileged && !isOwner) {
        res.status(403).json({
          ok: false,
          error: "Sizda ushbu ariza holatini o'zgartirish huquqi yo'q.",
        })
        return
      }

      if (data.status === 'completed' || data.payment_status === 'completed' || data.workflow_stage === 'completed') {
        res.status(409).json({
          ok: false,
          error: "Yakunlangan arizaning bosqichini orqaga qaytarish mumkin emas.",
        })
        return
      }

      if (data.status === 'blocked' || data.status === 'inactive' || data.status === 'expired') {
        res.status(409).json({
          ok: false,
          error: "Nofaol yoki bloklangan arizaning bosqichini o'zgartirib bo'lmaydi.",
        })
        return
      }

      const currentStage = String(data.workflow_stage || 'created')
      if (currentStage === 'awaiting_payment' && targetStage === 'review') {
        res.status(409).json({
          ok: false,
          error: "Ariza allaqachon to'lov kutish bosqichiga o'tgan.",
        })
        return
      }

      const nowIso = new Date().toISOString()
      const updates: Record<string, unknown> = {
        workflow_stage: targetStage,
        updated_at: nowIso,
      }
      if (targetStage === 'awaiting_payment') {
        updates.reviewed_at = nowIso
        updates.reviewed_by = caller.id
        updates.reviewed_by_name = caller.full_name
      }

      await updateDoc(targetRef, updates)

      if (data.partition_block === 'sim_orders' || String(data.service_type || '').toLowerCase().includes('sim')) {
        await updateDoc(doc(db, 'sim_orders', clientId), updates).catch(() => {})
      }

      await addDoc(collection(db, 'activity_logs'), {
        user_id: caller.id,
        action: 'stage_update',
        entity_type: 'client',
        entity_id: clientId,
        description:
          targetStage === 'review'
            ? `Ariza ko'rib chiqish jarayoniga o'tkazildi (${caller.full_name})`
            : `Ariza tekshiruvdan o'tdi va to'lov kutilmoqda bosqichiga o'tkazildi (${caller.full_name})`,
        created_at: nowIso,
      }).catch(() => {})

      res.json({
        ok: true,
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

      // Determine whether the document lives in clients or archived_clients before running transaction
      const activeClientRef = doc(db, 'clients', clientId)
      const archClientRef = doc(db, 'archived_clients', clientId)
      const activeProbe = await getDoc(activeClientRef)
      const targetClientRef = activeProbe.exists() ? activeClientRef : archClientRef

      const txResult = await runTransaction(db, async (tx) => {
        const clientSnap = await tx.get(targetClientRef)
        if (!clientSnap.exists()) {
          throw new HttpError(404, 'Ariza bazadan topilmadi.', 'NOT_FOUND')
        }

        const cData = clientSnap.data() as Record<string, unknown>
        if (cData.deleted_at) {
          throw new HttpError(404, "O'chirilgan ariza uchun to'lovni tasdiqlab bo'lmaydi.", 'DELETED')
        }

        if (cData.status === 'blocked' || cData.status === 'inactive' || cData.status === 'expired') {
          throw new HttpError(409, "Bloklangan yoki muddati o'tgan ariza uchun to'lov tasdiqlanmaydi.", 'INVALID_STATUS')
        }

        const paymentRef = doc(db, 'payments', `pay_${clientId}`)
        const paymentSnap = await tx.get(paymentRef)

        const mgrId = String(cData.assigned_to || cData.created_by || '').trim()
        const commKey = mgrId ? `${mgrId}_${clientId}` : ''
        const commRef = commKey ? doc(db, 'manager_commissions', commKey) : null
        const profRef = mgrId ? doc(db, 'profiles', mgrId) : null

        const existingCommSnap = commRef ? await tx.get(commRef) : null
        const mgrProfSnap = profRef ? await tx.get(profRef) : null

        const amount = Math.max(0, Math.round(Number(cData.service_price ?? cData.amount ?? 0)))
        const cost = Math.max(0, Math.round(Number(cData.service_cost ?? 0)))
        const netProfit = Math.max(0, amount - cost)
        const commissionAmount = Math.round(netProfit * 0.4)

        const alreadyCompleted =
          cData.status === 'completed' ||
          cData.payment_status === 'completed' ||
          cData.workflow_stage === 'completed'

        if (alreadyCompleted) {
          const existingPaymentData = paymentSnap.exists()
            ? { id: paymentSnap.id, ...paymentSnap.data() }
            : null
          return {
            alreadyConfirmed: true,
            client: { id: clientId, ...cData },
            payment: existingPaymentData,
            amount,
            isSimOrder:
              cData.partition_block === 'sim_orders' ||
              String(cData.service_type || '').toLowerCase().includes('sim'),
            clientUpdates: null as Record<string, unknown> | null,
          }
        }

        const clientUpdates: Record<string, unknown> = {
          status: 'completed',
          payment_status: 'completed',
          workflow_stage: 'completed',
          cashier_id: caller.id,
          confirmed_by: caller.id,
          confirmed_by_name: caller.full_name,
          cashier_confirmed_at: nowIso,
          reviewed_at: cData.reviewed_at || nowIso,
          reviewed_by: cData.reviewed_by || caller.id,
          updated_at: nowIso,
        }

        const existingPay = paymentSnap.exists() ? (paymentSnap.data() as Record<string, unknown>) : null
        const paymentPayload: Record<string, unknown> = {
          client_id: clientId,
          amount,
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

        tx.set(targetClientRef, clientUpdates, { merge: true })
        tx.set(paymentRef, paymentPayload, { merge: true })

        if (commRef && profRef && existingCommSnap && !existingCommSnap.exists()) {
          tx.set(commRef, {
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
          })

          if (mgrProfSnap && mgrProfSnap.exists()) {
            const pData = mgrProfSnap.data() as Record<string, unknown>
            if (pData.is_active !== false && !pData.is_deleted && !pData.deleted_at) {
              const prevTotal = Number(pData.total_commission || 0)
              const prevDaily = pData.last_commission_date === todayStr ? Number(pData.daily_commission || 0) : 0
              const prevDailyCount = pData.last_commission_date === todayStr ? Number(pData.daily_clients_count || 0) : 0
              const prevTotalCount = Number(pData.clients_count || 0)

              tx.update(profRef, {
                total_commission: prevTotal + commissionAmount,
                daily_commission: prevDaily + commissionAmount,
                daily_clients_count: prevDailyCount + 1,
                clients_count: prevTotalCount + 1,
                last_commission_date: todayStr,
                commission_rate: 40,
                updated_at: nowIso,
              })
            }
          }
        }

        return {
          alreadyConfirmed: false,
          client: { id: clientId, ...cData, ...clientUpdates },
          payment: { id: paymentRef.id, ...paymentPayload },
          amount,
          isSimOrder:
            cData.partition_block === 'sim_orders' ||
            String(cData.service_type || '').toLowerCase().includes('sim'),
          clientUpdates,
        }
      })

      if (!txResult.alreadyConfirmed && txResult.clientUpdates) {
        if (txResult.isSimOrder) {
          await updateDoc(doc(db, 'sim_orders', clientId), txResult.clientUpdates).catch(() => {})
        }
        await addDoc(collection(db, 'activity_logs'), {
          user_id: caller.id,
          action: 'payment_confirmed',
          entity_type: 'client',
          entity_id: clientId,
          description: `To'lov Super Admin (${caller.full_name}) tomonidan tasdiqlandi (${txResult.amount} so'm). Ariza yakunlandi.`,
          metadata: { payment_type: paymentType, amount: txResult.amount, confirmed_by: caller.id },
          created_at: nowIso,
        }).catch(() => {})
      }

      res.json({
        ok: true,
        alreadyConfirmed: txResult.alreadyConfirmed,
        client: txResult.client,
        payment: txResult.payment,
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
    app.use(express.static(distDir))
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  const port = Number(process.env.PORT || 3000)
  app.listen(port, '0.0.0.0', () => {
    console.log(`SAK PRIME TRAVEL server running on http://0.0.0.0:${port}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
