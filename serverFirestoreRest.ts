export interface FirestoreRestDoc {
  exists: boolean
  id: string
  data: Record<string, unknown>
  updateTime?: string
  name?: string
}

export interface FirestoreRestWriteOp {
  type: 'set' | 'patch'
  collection: string
  docId: string
  data: Record<string, unknown>
  updateMaskFields?: string[]
  preconditionUpdateTime?: string
  preconditionExists?: boolean
}

function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null }
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val }
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 }
    if (Number.isInteger(val)) return { integerValue: String(val) }
    return { doubleValue: val }
  }
  if (typeof val === 'string') {
    return { stringValue: val }
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item)),
      },
    }
  }
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {}
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v)
      }
    }
    return { mapValue: { fields } }
  }
  return { stringValue: String(val) }
}

function decodeFirestoreValue(raw: Record<string, unknown> | undefined): unknown {
  if (!raw) return null
  if ('nullValue' in raw) return null
  if ('booleanValue' in raw) return Boolean(raw.booleanValue)
  if ('integerValue' in raw) return Number(raw.integerValue)
  if ('doubleValue' in raw) return Number(raw.doubleValue)
  if ('stringValue' in raw) return String(raw.stringValue)
  if ('timestampValue' in raw) return String(raw.timestampValue)
  if ('arrayValue' in raw) {
    const arr = (raw.arrayValue as { values?: Array<Record<string, unknown>> })?.values || []
    return arr.map((item) => decodeFirestoreValue(item))
  }
  if ('mapValue' in raw) {
    const fields =
      (raw.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {}
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v)
    }
    return out
  }
  return null
}

function encodeFieldsMap(obj: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const fields: Record<string, Record<string, unknown>> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v)
    }
  }
  return fields
}

function decodeFieldsMap(
  fields?: Record<string, Record<string, unknown>>
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!fields) return out
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v)
  }
  return out
}

export class FirestoreRestClient {
  private readonly projectId: string
  private readonly databaseId: string

  constructor(projectId: string, databaseId: string) {
    this.projectId = projectId
    this.databaseId = databaseId
  }

  private get dbRoot(): string {
    return `projects/${this.projectId}/databases/${this.databaseId}/documents`
  }

  private get baseUrl(): string {
    return `https://firestore.googleapis.com/v1/${this.dbRoot}`
  }

  docName(collection: string, docId: string): string {
    return `${this.dbRoot}/${collection}/${docId}`
  }

  async getDoc(collection: string, docId: string, idToken: string): Promise<FirestoreRestDoc> {
    const url = `${this.baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    })

    if (resp.status === 404) {
      return { exists: false, id: docId, data: {} }
    }

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      throw new Error(`Firestore REST getDoc(${collection}/${docId}) failed (${resp.status}): ${errText}`)
    }

    const raw = (await resp.json()) as {
      name?: string
      fields?: Record<string, Record<string, unknown>>
      updateTime?: string
    }
    return {
      exists: true,
      id: docId,
      name: raw.name,
      updateTime: raw.updateTime,
      data: decodeFieldsMap(raw.fields),
    }
  }

  async listCollection(collection: string, idToken: string, pageSize = 500): Promise<FirestoreRestDoc[]> {
    const results: FirestoreRestDoc[] = []
    let pageToken: string | undefined
    const maxPages = 20

    for (let page = 0; page < maxPages; page++) {
      const qs = new URLSearchParams({ pageSize: String(pageSize) })
      if (pageToken) qs.set('pageToken', pageToken)
      const url = `${this.baseUrl}/${encodeURIComponent(collection)}?${qs.toString()}`
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      })

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '')
        throw new Error(`Firestore REST listCollection(${collection}) failed (${resp.status}): ${errText}`)
      }

      const json = (await resp.json()) as {
        documents?: Array<{
          name: string
          fields?: Record<string, Record<string, unknown>>
          updateTime?: string
        }>
        nextPageToken?: string
      }

      for (const d of json.documents || []) {
        const segments = d.name.split('/')
        const id = segments[segments.length - 1] || ''
        results.push({
          exists: true,
          id,
          name: d.name,
          updateTime: d.updateTime,
          data: decodeFieldsMap(d.fields),
        })
      }

      if (!json.nextPageToken) break
      pageToken = json.nextPageToken
    }

    return results
  }

  async patchDoc(
    collection: string,
    docId: string,
    updates: Record<string, unknown>,
    idToken: string,
    preconditionUpdateTime?: string
  ): Promise<void> {
    const keys = Object.keys(updates).filter((k) => updates[k] !== undefined)
    if (keys.length === 0) return

    const params = new URLSearchParams()
    for (const k of keys) {
      params.append('updateMask.fieldPaths', k)
    }
    if (preconditionUpdateTime) {
      params.set('currentDocument.updateTime', preconditionUpdateTime)
    }

    const url = `${this.baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}?${params.toString()}`
    const resp = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: encodeFieldsMap(updates),
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      throw new Error(`Firestore REST patchDoc(${collection}/${docId}) failed (${resp.status}): ${errText}`)
    }
  }

  async addDoc(
    collection: string,
    data: Record<string, unknown>,
    idToken: string
  ): Promise<string> {
    const url = `${this.baseUrl}/${encodeURIComponent(collection)}`
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: encodeFieldsMap(data),
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      throw new Error(`Firestore REST addDoc(${collection}) failed (${resp.status}): ${errText}`)
    }

    const json = (await resp.json()) as { name?: string }
    const segments = String(json.name || '').split('/')
    return segments[segments.length - 1] || ''
  }

  async commitWrites(writes: FirestoreRestWriteOp[], idToken: string): Promise<void> {
    if (writes.length === 0) return

    const formattedWrites = writes.map((w) => {
      const writeObj: Record<string, unknown> = {
        update: {
          name: this.docName(w.collection, w.docId),
          fields: encodeFieldsMap(w.data),
        },
      }
      if (w.type === 'patch') {
        const mask =
          w.updateMaskFields && w.updateMaskFields.length > 0
            ? w.updateMaskFields
            : Object.keys(w.data).filter((k) => w.data[k] !== undefined)
        writeObj.updateMask = { fieldPaths: mask }
      }
      if (w.preconditionUpdateTime) {
        writeObj.currentDocument = { updateTime: w.preconditionUpdateTime }
      } else if (typeof w.preconditionExists === 'boolean') {
        writeObj.currentDocument = { exists: w.preconditionExists }
      }
      return writeObj
    })

    const url = `https://firestore.googleapis.com/v1/${this.dbRoot}:commit`
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: formattedWrites }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      throw new Error(`Firestore REST commitWrites failed (${resp.status}): ${errText}`)
    }
  }

  async runStructuredQuery(
    collectionId: string,
    fieldPath: string,
    value: string,
    idToken: string,
    limit = 25
  ): Promise<{ ok: boolean; status: number; count: number }> {
    const url = `https://firestore.googleapis.com/v1/${this.dbRoot}:runQuery`
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: value },
            },
          },
          limit,
        },
      }),
    })
    if (!resp.ok) {
      return { ok: false, status: resp.status, count: 0 }
    }
    const rows = (await resp.json().catch(() => [])) as Array<{ document?: unknown }>
    const count = rows.filter((r) => Boolean(r?.document)).length
    return { ok: true, status: resp.status, count }
  }
}
