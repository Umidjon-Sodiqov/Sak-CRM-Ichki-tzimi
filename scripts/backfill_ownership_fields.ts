/**
 * Idempotent, backup-first ownership backfill script for SAK PRIME TRAVEL CRM
 * (Phases 2 & 4).
 *
 * Resolves each client's responsible manager (`assigned_to || created_by`) from
 * `clients` and `archived_clients`, then backfills missing `manager_id` fields on:
 *   - payments            (also fixes payments whose manager_id was absent or set to a super_admin)
 *   - client_notes        (missing manager_id)
 *   - client_attachments  (missing manager_id)
 *   - client_users        (missing manager_id)
 *   - activity_logs       (entity_type == 'client' with missing manager_id)
 *
 * Guarantees:
 *   - Defaults to DRY-RUN (`--dry-run`). Pass `--apply` to write changes.
 *   - Writes a timestamped local JSON backup in `scripts/backups/` before any write.
 *   - NEVER deletes documents, NEVER alters document IDs, NEVER changes `created_by`,
 *     amounts, or commission formulas.
 *   - Fully idempotent: re-running skips already-populated records.
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL=superadmin@crm.local SUPER_ADMIN_PASSWORD='...' \
 *     npx tsx scripts/backfill_ownership_fields.ts
 *
 *   SUPER_ADMIN_EMAIL=superadmin@crm.local SUPER_ADMIN_PASSWORD='...' \
 *     npx tsx scripts/backfill_ownership_fields.ts --apply
 */

import fs from 'node:fs'
import path from 'node:path'

interface FirebaseAppletConfig {
  projectId: string
  apiKey: string
  firestoreDatabaseId: string
}

interface FirestoreDoc {
  id: string
  data: Record<string, unknown>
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

function decodeFsValue(val: any): unknown {
  if (!val || typeof val !== 'object') return null
  if ('nullValue' in val) return null
  if ('booleanValue' in val) return Boolean(val.booleanValue)
  if ('integerValue' in val) return Number(val.integerValue)
  if ('doubleValue' in val) return Number(val.doubleValue)
  if ('stringValue' in val) return String(val.stringValue)
  if ('timestampValue' in val) return String(val.timestampValue)
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(decodeFsValue)
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeFsValue(v)
    }
    return out
  }
  return null
}

function decodeDoc(raw: any): FirestoreDoc {
  const name: string = raw?.name || ''
  const id = name.split('/').pop() || ''
  const data: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw?.fields || {})) {
    data[k] = decodeFsValue(v)
  }
  return { id, data }
}

async function signInWithEmailPassword(apiKey: string, email: string, password: string): Promise<string> {
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  )
  const body: any = await resp.json()
  if (!resp.ok || !body?.idToken) {
    throw new Error(`Firebase Auth sign-in failed: ${body?.error?.message || resp.statusText}`)
  }
  return String(body.idToken)
}

async function listAllDocs(baseUrl: string, collectionName: string, headers: Record<string, string>): Promise<FirestoreDoc[]> {
  const docs: FirestoreDoc[] = []
  let pageToken = ''
  while (true) {
    const qs = pageToken ? `?pageSize=500&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=500'
    const resp = await fetch(`${baseUrl}/${encodeURIComponent(collectionName)}${qs}`, { headers })
    if (resp.status === 404) return docs
    if (!resp.ok) {
      throw new Error(`Failed to list ${collectionName} (${resp.status}): ${await resp.text()}`)
    }
    const body: any = await resp.json()
    for (const raw of body.documents || []) {
      docs.push(decodeDoc(raw))
    }
    if (!body.nextPageToken) break
    pageToken = String(body.nextPageToken)
  }
  return docs
}

async function patchManagerId(
  baseUrl: string,
  collectionName: string,
  docId: string,
  managerId: string,
  headers: Record<string, string>
): Promise<void> {
  const url = `${baseUrl}/${encodeURIComponent(collectionName)}/${encodeURIComponent(
    docId
  )}?updateMask.fieldPaths=manager_id`
  const resp = await fetch(url, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      fields: {
        manager_id: { stringValue: managerId },
      },
    }),
  })
  if (!resp.ok) {
    throw new Error(`PATCH ${collectionName}/${docId} failed (${resp.status}): ${await resp.text()}`)
  }
}

interface PlannedPatch {
  collection: string
  docId: string
  clientId: string
  previousManagerId: unknown
  newManagerId: string
}

async function main() {
  const apply = process.argv.includes('--apply')
  const cfg = loadConfig()
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents`

  let bearerToken = process.env.FIREBASE_ID_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN || ''
  if (!bearerToken) {
    const email = process.env.SUPER_ADMIN_EMAIL
    const password = process.env.SUPER_ADMIN_PASSWORD
    if (!email || !password) {
      console.error(
        'Missing credentials. Provide SUPER_ADMIN_EMAIL + SUPER_ADMIN_PASSWORD (or FIREBASE_ID_TOKEN).'
      )
      process.exit(1)
    }
    bearerToken = await signInWithEmailPassword(cfg.apiKey, email, password)
  }

  const headers = {
    Authorization: `Bearer ${bearerToken}`,
    'Content-Type': 'application/json',
  }

  console.log('=== SAK PRIME TRAVEL — OWNERSHIP FIELD BACKFILL ===')
  console.log(`Mode:      ${apply ? 'APPLY (writes enabled)' : 'DRY-RUN (no writes)'}`)
  console.log(`Project:   ${cfg.projectId}`)
  console.log(`Database:  ${cfg.firestoreDatabaseId}\n`)

  // 1. Load super_admin profile IDs so we can detect misattributed payment manager_id values
  const profiles = await listAllDocs(baseUrl, 'profiles', headers)
  const superAdminIds = new Set<string>(
    profiles.filter((p) => p.data.role === 'super_admin').map((p) => p.id)
  )

  // 2. Build authoritative clientId -> responsible managerId map from clients & archived_clients
  const [activeClients, archivedClients] = await Promise.all([
    listAllDocs(baseUrl, 'clients', headers),
    listAllDocs(baseUrl, 'archived_clients', headers),
  ])

  const clientOwnerMap = new Map<string, string>()
  for (const c of [...archivedClients, ...activeClients]) {
    const owner = String(c.data.assigned_to || c.data.created_by || '').trim()
    if (owner) {
      clientOwnerMap.set(c.id, owner)
    }
  }
  console.log(
    `Loaded ${activeClients.length} active clients + ${archivedClients.length} archived clients (${clientOwnerMap.size} mapped to a manager).`
  )

  const patches: PlannedPatch[] = []
  const backupSnapshot: Record<string, FirestoreDoc[]> = {}

  const collectionsToScan: Array<{
    name: string
    resolveClientId: (d: Record<string, unknown>) => string
    resolveFallbackOwner: (d: Record<string, unknown>) => string
    fixSuperAdminMisattribution?: boolean
  }> = [
    {
      name: 'payments',
      resolveClientId: (d) => String(d.client_id || ''),
      resolveFallbackOwner: () => '',
      fixSuperAdminMisattribution: true,
    },
    {
      name: 'client_notes',
      resolveClientId: (d) => String(d.client_id || ''),
      resolveFallbackOwner: (d) => String(d.author_id || ''),
    },
    {
      name: 'client_attachments',
      resolveClientId: (d) => String(d.client_id || ''),
      resolveFallbackOwner: (d) => String(d.uploaded_by || ''),
    },
    {
      name: 'client_users',
      resolveClientId: (d) => String(d.client_id || ''),
      resolveFallbackOwner: () => '',
    },
    {
      name: 'activity_logs',
      resolveClientId: (d) => (d.entity_type === 'client' ? String(d.entity_id || '') : ''),
      resolveFallbackOwner: () => '',
    },
  ]

  for (const spec of collectionsToScan) {
    const docs = await listAllDocs(baseUrl, spec.name, headers)
    backupSnapshot[spec.name] = docs
    let plannedForCol = 0

    for (const item of docs) {
      const clientId = spec.resolveClientId(item.data)
      if (!clientId) continue

      const currentManagerId = typeof item.data.manager_id === 'string' ? item.data.manager_id.trim() : ''
      const expectedManagerId = clientOwnerMap.get(clientId) || spec.resolveFallbackOwner(item.data).trim()
      if (!expectedManagerId) continue

      const needsMissingFix = !currentManagerId
      const needsPaymentOwnerFix =
        Boolean(spec.fixSuperAdminMisattribution) &&
        Boolean(currentManagerId) &&
        superAdminIds.has(currentManagerId) &&
        !superAdminIds.has(expectedManagerId) &&
        currentManagerId !== expectedManagerId

      if (needsMissingFix || needsPaymentOwnerFix) {
        patches.push({
          collection: spec.name,
          docId: item.id,
          clientId,
          previousManagerId: item.data.manager_id ?? null,
          newManagerId: expectedManagerId,
        })
        plannedForCol++
      }
    }

    console.log(`- ${spec.name.padEnd(20)} scanned=${docs.length}, planned_updates=${plannedForCol}`)
  }

  console.log(`\nTotal planned updates: ${patches.length}`)

  if (patches.length === 0) {
    console.log('Database is already up to date. Nothing to do.')
    return
  }

  // Preview first 20 patches
  console.log('\nSample planned updates (up to 20):')
  for (const p of patches.slice(0, 20)) {
    console.log(
      `  ${p.collection}/${p.docId} (client=${p.clientId}): manager_id ${JSON.stringify(
        p.previousManagerId
      )} -> ${JSON.stringify(p.newManagerId)}`
    )
  }

  if (!apply) {
    console.log('\nDry-run complete. Re-run with --apply to write backup and apply updates.')
    return
  }

  // Write local JSON backup BEFORE modifying any document
  const backupDir = path.resolve(process.cwd(), 'scripts', 'backups')
  fs.mkdirSync(backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = path.join(backupDir, `ownership_backfill_${stamp}.json`)
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        created_at: new Date().toISOString(),
        project_id: cfg.projectId,
        database_id: cfg.firestoreDatabaseId,
        planned_patches: patches,
        collections_snapshot: backupSnapshot,
      },
      null,
      2
    ),
    'utf8'
  )
  console.log(`\nBackup written to: ${backupPath}`)

  let applied = 0
  let failed = 0
  for (const p of patches) {
    try {
      await patchManagerId(baseUrl, p.collection, p.docId, p.newManagerId, headers)
      applied++
    } catch (err: any) {
      failed++
      console.error(`  FAILED ${p.collection}/${p.docId}: ${err?.message || err}`)
    }
  }

  console.log(`\nBackfill finished. Applied=${applied}, Failed=${failed}.`)
  if (failed > 0) {
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('Backfill failed:', err?.message || err)
  process.exit(1)
})
