import { initializeApp } from 'firebase/app'
import { getFirestore, collection, getDocs, doc, getDoc } from 'firebase/firestore'
import fs from 'fs'

const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'))
const app = initializeApp(config)
const db = getFirestore(app, config.firestoreDatabaseId)

async function inspect() {
  console.log('=== PROFILES IN FIRESTORE ===')
  const profilesSnap = await getDocs(collection(db, 'profiles'))
  profilesSnap.docs.forEach(d => {
    const data = d.data()
    console.log(`Doc ID: ${d.id} | Email: ${data.email} | Name: ${data.full_name} | Role: ${data.role} | Active: ${data.is_active} | Deleted: ${data.deleted_at || data.is_deleted}`)
  })

  console.log('\n=== AUTH BANS IN FIRESTORE ===')
  const bansSnap = await getDoc(doc(db, 'system_metadata', 'auth_bans'))
  if (bansSnap.exists()) {
    console.log(JSON.stringify(bansSnap.data(), null, 2))
  } else {
    console.log('system_metadata/auth_bans does NOT exist!')
  }

  console.log('\n=== RECENT ACTIVITY LOGS ===')
  const logsSnap = await getDocs(collection(db, 'activity_logs'))
  const logs = logsSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 15)
  logs.forEach((l: any) => {
    console.log(`[${l.created_at}] Action: ${l.action} | Entity: ${l.entity_type} (${l.entity_id}) | ${l.description}`)
  })

  process.exit(0)
}

inspect().catch(err => {
  console.error('Inspect error:', err)
  process.exit(1)
})
