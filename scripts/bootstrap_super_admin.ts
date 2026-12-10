/**
 * Trusted administrative bootstrap script for SAK PRIME TRAVEL CRM (Phase 1).
 *
 * Links an existing Firebase Authentication Super Admin UID (such as
 * `superadmin@crm.local` or `umidjonsodiqov550@gmail.com`) to their existing
 * Firestore `profiles/{profile_id}` document via `user_roles/{uid}`.
 *
 * - Defaults to DRY-RUN mode (`--dry-run`). Pass `--apply` to write changes.
 * - Never modifies or deletes existing `profiles` document IDs or CRM data.
 * - Authenticates via Firebase Auth REST API (`SUPER_ADMIN_EMAIL` +
 *   `SUPER_ADMIN_PASSWORD`) or a provided `FIREBASE_ID_TOKEN` / OAuth access token.
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL=superadmin@crm.local SUPER_ADMIN_PASSWORD='...' \
 *     npx tsx scripts/bootstrap_super_admin.ts --profile-id=<EXISTING_PROFILE_ID>
 *
 *   SUPER_ADMIN_EMAIL=superadmin@crm.local SUPER_ADMIN_PASSWORD='...' \
 *     npx tsx scripts/bootstrap_super_admin.ts --profile-id=<EXISTING_PROFILE_ID> --apply
 */

import fs from 'node:fs'
import path from 'node:path'

interface FirebaseAppletConfig {
  projectId: string
  apiKey: string
  firestoreDatabaseId: string
}

function loadConfig(): FirebaseAppletConfig {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json')
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || raw.projectId,
    apiKey: process.env.FIREBASE_WEB_API_KEY || raw.apiKey,
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || raw.firestoreDatabaseId || '(default)',
  }
}

function parseArg(flag: string): string | undefined {
  const prefix = `${flag}=`
  const match = process.argv.find((arg) => arg.startsWith(prefix))
  return match ? match.slice(prefix.length).trim() : undefined
}

function encodeFsValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  }
  if (typeof value === 'string') return { stringValue: value }
  return { stringValue: String(value) }
}

function decodeFsValue(val: any): unknown {
  if (!val || typeof val !== 'object') return null
  if ('nullValue' in val) return null
  if ('booleanValue' in val) return Boolean(val.booleanValue)
  if ('integerValue' in val) return Number(val.integerValue)
  if ('doubleValue' in val) return Number(val.doubleValue)
  if ('stringValue' in val) return String(val.stringValue)
  return null
}

function decodeDoc(raw: any): { id: string; data: Record<string, unknown> } {
  const name: string = raw?.name || ''
  const id = name.split('/').pop() || ''
  const data: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw?.fields || {})) {
    data[k] = decodeFsValue(v)
  }
  return { id, data }
}

async function signInWithEmailPassword(apiKey: string, email: string, password: string) {
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  )
  const body: any = await resp.json()
  if (!resp.ok || !body?.idToken || !body?.localId) {
    throw new Error(`Firebase Auth sign-in failed: ${body?.error?.message || resp.statusText}`)
  }
  return {
    uid: String(body.localId),
    email: String(body.email || email).toLowerCase(),
    idToken: String(body.idToken),
  }
}

async function main() {
  const apply = process.argv.includes('--apply')
  const explicitUid = parseArg('--uid')
  const explicitEmail = parseArg('--email') || process.env.SUPER_ADMIN_EMAIL
  const explicitProfileId = parseArg('--profile-id') || process.env.SUPER_ADMIN_PROFILE_ID
  const password = process.env.SUPER_ADMIN_PASSWORD
  const providedToken = process.env.FIREBASE_ID_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN

  const cfg = loadConfig()
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents`

  let uid = explicitUid || ''
  let email = (explicitEmail || '').toLowerCase()
  let bearerToken = providedToken || ''

  if (!bearerToken) {
    if (!email || !password) {
      console.error(
        'Missing credentials. Provide SUPER_ADMIN_EMAIL + SUPER_ADMIN_PASSWORD (or FIREBASE_ID_TOKEN + --uid + --email).'
      )
      process.exit(1)
    }
    const authRes = await signInWithEmailPassword(cfg.apiKey, email, password)
    uid = uid || authRes.uid
    email = authRes.email
    bearerToken = authRes.idToken
  }

  if (!uid || !email) {
    console.error('Could not determine Super Admin UID and email. Pass --uid=... and --email=...')
    process.exit(1)
  }

  const headers = {
    Authorization: `Bearer ${bearerToken}`,
    'Content-Type': 'application/json',
  }

  // Resolve target profile ID (either explicitly passed or auto-matched by email/role)
  let profileId = explicitProfileId || ''
  if (!profileId) {
    const profListResp = await fetch(`${baseUrl}/profiles?pageSize=200`, { headers })
    if (!profListResp.ok) {
      throw new Error(
        `Failed to read profiles (${profListResp.status}). Pass --profile-id=<EXISTING_PROFILE_ID> explicitly or run with an authorized token.`
      )
    }
    const profListBody: any = await profListResp.json()
    const profiles = (profListBody.documents || []).map(decodeDoc)
    const matched =
      profiles.find(
        (p: { id: string; data: Record<string, unknown> }) =>
          String(p.data.email || '').toLowerCase() === email && p.data.role === 'super_admin'
      ) ||
      profiles.find(
        (p: { id: string; data: Record<string, unknown> }) =>
          p.data.role === 'super_admin' && p.data.is_deleted !== true
      )

    if (!matched) {
      throw new Error(
        'No existing active super_admin profile found in Firestore. Pass --profile-id=<EXISTING_PROFILE_ID> explicitly.'
      )
    }
    profileId = matched.id
  }

  // Verify the target profile exists and is super_admin
  const profResp = await fetch(`${baseUrl}/profiles/${encodeURIComponent(profileId)}`, { headers })
  if (!profResp.ok) {
    throw new Error(`Target profile profiles/${profileId} could not be fetched (${profResp.status}).`)
  }
  const profDoc = decodeDoc(await profResp.json())
  if (profDoc.data.role !== 'super_admin') {
    throw new Error(
      `Refusing to link: profiles/${profileId} has role="${String(profDoc.data.role)}", expected "super_admin".`
    )
  }
  if (profDoc.data.is_deleted === true || profDoc.data.is_active === false) {
    throw new Error(`Refusing to link: profiles/${profileId} is inactive or deleted.`)
  }

  const now = new Date().toISOString()
  const roleDocPayload = {
    uid,
    profile_id: profileId,
    email,
    role: 'super_admin',
    is_active: true,
    is_deleted: false,
    updated_at: now,
  }

  console.log('=== SAK PRIME TRAVEL — SUPER ADMIN BOOTSTRAP ===')
  console.log(`Mode:            ${apply ? 'APPLY (writes enabled)' : 'DRY-RUN (no writes)'}`)
  console.log(`Project:         ${cfg.projectId}`)
  console.log(`Database:        ${cfg.firestoreDatabaseId}`)
  console.log(`Auth UID:        ${uid}`)
  console.log(`Auth Email:      ${email}`)
  console.log(`Linked Profile:  profiles/${profileId} (${String(profDoc.data.full_name || 'Super Admin')})`)
  console.log(`Target Doc:      user_roles/${uid}`)
  console.log('Payload:', JSON.stringify(roleDocPayload, null, 2))

  if (!apply) {
    console.log('\nDry-run complete. Re-run with --apply to commit user_roles/{uid}.')
    return
  }

  const fields: Record<string, Record<string, unknown>> = {}
  for (const [k, v] of Object.entries(roleDocPayload)) {
    fields[k] = encodeFsValue(v)
  }

  const patchResp = await fetch(`${baseUrl}/user_roles/${encodeURIComponent(uid)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields }),
  })
  if (!patchResp.ok) {
    const errText = await patchResp.text()
    throw new Error(`Failed to write user_roles/${uid} (${patchResp.status}): ${errText}`)
  }

  console.log(`\nSUCCESS: user_roles/${uid} linked to profiles/${profileId}.`)
}

main().catch((err) => {
  console.error('Bootstrap failed:', err?.message || err)
  process.exit(1)
})
