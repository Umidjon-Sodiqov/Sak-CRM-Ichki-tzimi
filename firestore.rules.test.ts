import fs from 'node:fs'
import path from 'node:path'
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest'
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
} from 'firebase/firestore'

const PROJECT_ID = 'gen-lang-client-0535194432'
const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules')

let testEnv: RulesTestEnvironment

const SUPER_ADMIN_UID = 'uid_super_admin'
const LOCAL_SUPER_ADMIN_UID = 'uid_super_admin_local'
const LOCAL_SUPER_ADMIN_PROFILE_ID = 'legacy_super_admin_profile'
const ADMIN_UID = 'uid_admin'
const CASHIER_UID = 'uid_cashier'
const MGR1_UID = 'uid_mgr_1'
const MGR1_PROFILE_ID = 'local-user-id-mgr-1'
const MGR2_UID = 'uid_mgr_2'
const MGR2_PROFILE_ID = 'local-user-id-mgr-2'
const BLOCKED_UID = 'uid_blocked'
const SPOOF_UID = 'uid_spoof_super'

const NOW = '2026-12-09T10:00:00.000Z'

async function seedBaselineData() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()

    // Authoritative role mappings
    await setDoc(doc(db, 'user_roles', SUPER_ADMIN_UID), {
      uid: SUPER_ADMIN_UID,
      profile_id: SUPER_ADMIN_UID,
      email: 'umidjonsodiqov550@gmail.com',
      role: 'super_admin',
      is_active: true,
      is_deleted: false,
      updated_at: NOW,
    })

    // Phase 1: Email/Password Super Admin (superadmin@crm.local) mapped via user_roles/{uid}
    await setDoc(doc(db, 'user_roles', LOCAL_SUPER_ADMIN_UID), {
      uid: LOCAL_SUPER_ADMIN_UID,
      profile_id: LOCAL_SUPER_ADMIN_PROFILE_ID,
      email: 'superadmin@crm.local',
      role: 'super_admin',
      is_active: true,
      is_deleted: false,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'user_roles', ADMIN_UID), {
      uid: ADMIN_UID,
      profile_id: ADMIN_UID,
      email: 'admin@crm.uz',
      role: 'admin',
      is_active: true,
      is_deleted: false,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'user_roles', CASHIER_UID), {
      uid: CASHIER_UID,
      profile_id: CASHIER_UID,
      email: 'cashier@crm.uz',
      role: 'cashier',
      is_active: true,
      is_deleted: false,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'user_roles', MGR1_UID), {
      uid: MGR1_UID,
      profile_id: MGR1_PROFILE_ID,
      email: 'mgr1@crm.uz',
      role: 'manager',
      is_active: true,
      is_deleted: false,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'user_roles', MGR2_UID), {
      uid: MGR2_UID,
      profile_id: MGR2_PROFILE_ID,
      email: 'mgr2@crm.uz',
      role: 'manager',
      is_active: true,
      is_deleted: false,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'user_roles', BLOCKED_UID), {
      uid: BLOCKED_UID,
      profile_id: BLOCKED_UID,
      email: 'blocked@crm.uz',
      role: 'manager',
      is_active: false,
      is_deleted: false,
      updated_at: NOW,
    })

    // Profiles (legacy IDs for managers + UID-keyed for others)
    await setDoc(doc(db, 'profiles', SUPER_ADMIN_UID), {
      id: SUPER_ADMIN_UID,
      full_name: 'Umidjon Sodiqov',
      email: 'umidjonsodiqov550@gmail.com',
      role: 'super_admin',
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    })

    // Phase 5: Legacy Super Admin profile without explicit is_active field
    await setDoc(doc(db, 'profiles', LOCAL_SUPER_ADMIN_PROFILE_ID), {
      id: LOCAL_SUPER_ADMIN_PROFILE_ID,
      full_name: 'CRM Super Admin',
      email: 'superadmin@crm.local',
      role: 'super_admin',
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'profiles', ADMIN_UID), {
      id: ADMIN_UID,
      full_name: 'Office Admin',
      email: 'admin@crm.uz',
      role: 'admin',
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'profiles', CASHIER_UID), {
      id: CASHIER_UID,
      full_name: 'Kassir',
      email: 'cashier@crm.uz',
      role: 'cashier',
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'profiles', MGR1_PROFILE_ID), {
      id: MGR1_PROFILE_ID,
      full_name: 'Manager One',
      email: 'mgr1@crm.uz',
      role: 'manager',
      is_active: true,
      daily_commission: 0,
      total_commission: 0,
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'profiles', MGR2_PROFILE_ID), {
      id: MGR2_PROFILE_ID,
      full_name: 'Manager Two',
      email: 'mgr2@crm.uz',
      role: 'manager',
      is_active: true,
      daily_commission: 0,
      total_commission: 0,
      created_at: NOW,
      updated_at: NOW,
    })

    // Clients: pending & paid for Manager 1, plus pending for Manager 2
    await setDoc(doc(db, 'clients', 'client_mgr1_pending'), {
      first_name: 'Ali',
      last_name: 'Valiyev',
      phone: '+998901112233',
      status: 'pending',
      workflow_stage: 'awaiting_payment',
      payment_status: 'pending',
      service_type: 'Viza',
      service_price: 500000,
      service_cost: 100000,
      amount: 500000,
      net_profit: 400000,
      assigned_to: MGR1_PROFILE_ID,
      created_by: MGR1_PROFILE_ID,
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'clients', 'client_mgr1_paid'), {
      first_name: 'Jasur',
      last_name: 'Karimov',
      phone: '+998902223344',
      status: 'completed',
      workflow_stage: 'completed',
      payment_status: 'paid',
      service_type: 'Aviachipta',
      service_price: 1000000,
      service_cost: 600000,
      amount: 1000000,
      net_profit: 400000,
      assigned_to: MGR1_PROFILE_ID,
      created_by: MGR1_PROFILE_ID,
      confirmed_by: CASHIER_UID,
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'clients', 'client_mgr2_pending'), {
      first_name: 'Dilshod',
      last_name: 'Rustamov',
      phone: '+998903334455',
      status: 'pending',
      workflow_stage: 'created',
      payment_status: 'pending',
      service_type: 'SIM',
      service_price: 200000,
      service_cost: 50000,
      amount: 200000,
      net_profit: 150000,
      assigned_to: MGR2_PROFILE_ID,
      created_by: MGR2_PROFILE_ID,
      created_at: NOW,
      updated_at: NOW,
    })

    // Phase 5: Legacy client document missing optional fields (service_cost, workflow_stage)
    await setDoc(doc(db, 'clients', 'client_legacy_no_cost'), {
      first_name: 'Legacy',
      last_name: 'Client',
      status: 'pending',
      payment_status: 'pending',
      service_price: 350000,
      assigned_to: MGR1_PROFILE_ID,
      created_by: MGR1_PROFILE_ID,
      created_at: NOW,
    })

    // Phase 2: Manager-owned child collections with denormalized manager_id
    await setDoc(doc(db, 'client_notes', 'note_mgr1_seed'), {
      client_id: 'client_mgr1_pending',
      author_id: MGR1_PROFILE_ID,
      manager_id: MGR1_PROFILE_ID,
      content: 'Manager 1 seeded note',
      created_at: NOW,
    })
    await setDoc(doc(db, 'client_notes', 'note_mgr2_seed'), {
      client_id: 'client_mgr2_pending',
      author_id: MGR2_PROFILE_ID,
      manager_id: MGR2_PROFILE_ID,
      content: 'Manager 2 seeded note',
      created_at: NOW,
    })
    await setDoc(doc(db, 'client_attachments', 'att_mgr1_seed'), {
      client_id: 'client_mgr1_pending',
      uploaded_by: MGR1_PROFILE_ID,
      manager_id: MGR1_PROFILE_ID,
      file_name: 'passport.pdf',
      file_url: 'clients/client_mgr1_pending/passport.pdf',
      created_at: NOW,
    })
    await setDoc(doc(db, 'client_attachments', 'att_mgr2_seed'), {
      client_id: 'client_mgr2_pending',
      uploaded_by: MGR2_PROFILE_ID,
      manager_id: MGR2_PROFILE_ID,
      file_name: 'ticket.pdf',
      file_url: 'clients/client_mgr2_pending/ticket.pdf',
      created_at: NOW,
    })
    await setDoc(doc(db, 'client_users', 'cu_mgr1_seed'), {
      client_id: 'client_mgr1_pending',
      manager_id: MGR1_PROFILE_ID,
      active: true,
      created_at: NOW,
    })
    await setDoc(doc(db, 'client_users', 'cu_mgr2_seed'), {
      client_id: 'client_mgr2_pending',
      manager_id: MGR2_PROFILE_ID,
      active: true,
      created_at: NOW,
    })

    // Payments
    await setDoc(doc(db, 'payments', 'pay_pending_1'), {
      client_id: 'client_mgr1_pending',
      created_by: MGR1_PROFILE_ID,
      manager_id: MGR1_PROFILE_ID,
      amount: 500000,
      payment_type: 'cash',
      payment_status: 'pending',
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'payments', 'pay_paid_1'), {
      client_id: 'client_mgr1_paid',
      created_by: MGR1_PROFILE_ID,
      manager_id: MGR1_PROFILE_ID,
      confirmed_by: CASHIER_UID,
      amount: 1000000,
      payment_type: 'card',
      payment_status: 'paid',
      created_at: NOW,
      updated_at: NOW,
    })

    // Expenses (unlocked + locked)
    await setDoc(doc(db, 'expenses', 'exp_unlocked_1'), {
      title: 'Kantselyariya',
      category: 'stationery',
      amount: 120000,
      date: '2026-12-09',
      payment_method: 'cash',
      is_locked: false,
      created_at: NOW,
      updated_at: NOW,
    })

    await setDoc(doc(db, 'expenses', 'exp_locked_1'), {
      title: 'Ofis ijarasi',
      category: 'rent',
      amount: 5000000,
      date: '2026-12-09',
      payment_method: 'transfer',
      is_locked: true,
      created_at: NOW,
      updated_at: NOW,
    })

    // Commissions & payouts
    await setDoc(doc(db, 'manager_commissions', 'comm_mgr2_1'), {
      manager_id: MGR2_PROFILE_ID,
      client_id: 'client_mgr2_pending',
      commission_amount: 60000,
      created_at: NOW,
    })

    await setDoc(doc(db, 'daily_settlements', `${MGR2_PROFILE_ID}_2026-12-09`), {
      manager_id: MGR2_PROFILE_ID,
      date: '2026-12-09',
      total_commission: 60000,
      status: 'pending',
      created_at: NOW,
    })

    await setDoc(doc(db, 'manager_payouts', 'payout_mgr2_1'), {
      manager_id: MGR2_PROFILE_ID,
      amount: 50000,
      payout_type: 'commission',
      receipt_number: 'PO-001',
      created_by: SUPER_ADMIN_UID,
      created_at: NOW,
    })

    // Devices
    await setDoc(doc(db, 'approved_devices', 'dev_mgr1_blocked'), {
      user_id: MGR1_UID,
      device_name: 'Old Browser',
      status: 'blocked',
      last_login_at: NOW,
    })

    await setDoc(doc(db, 'approved_devices', 'dev_mgr1_approved'), {
      user_id: MGR1_UID,
      device_name: 'Work Chrome',
      status: 'approved',
      last_login_at: NOW,
    })

    // Audit & Activity Logs
    await setDoc(doc(db, 'activity_logs', 'act_mgr1_client'), {
      user_id: MGR1_PROFILE_ID,
      manager_id: MGR1_PROFILE_ID,
      action: 'create',
      entity_type: 'client',
      entity_id: 'client_mgr1_pending',
      description: 'Created pending client',
      created_at: NOW,
    })

    await setDoc(doc(db, 'activity_logs', 'act_mgr2_client'), {
      user_id: MGR2_PROFILE_ID,
      manager_id: MGR2_PROFILE_ID,
      action: 'create',
      entity_type: 'client',
      entity_id: 'client_mgr2_pending',
      description: 'Manager 2 created client',
      created_at: NOW,
    })

    await setDoc(doc(db, 'security_audit_logs', 'sec_log_1'), {
      action: 'login_success',
      user_id: SUPER_ADMIN_UID,
      created_at: NOW,
    })

    await setDoc(doc(db, 'audit_logs', 'aud_log_1'), {
      table_name: 'clients',
      action: 'INSERT',
      created_at: NOW,
    })

    // System Metadata & Settings
    await setDoc(doc(db, 'system_metadata', 'passwords_registry'), {
      [MGR1_PROFILE_ID]: { password: 'SecretPassword123!' },
    })

    await setDoc(doc(db, 'system_metadata', 'auth_bans'), {
      blocked_ids: {},
      blocked_emails: {},
    })

    await setDoc(doc(db, 'system_settings', 'company'), {
      company_name: 'SAK PRIME TRAVEL',
    })
  })
}

describe('SAK PRIME TRAVEL — Firestore Security Rules Audit Tests', () => {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: fs.readFileSync(RULES_PATH, 'utf8'),
      },
    })
  })

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup()
    }
  })

  beforeEach(async () => {
    await testEnv.clearFirestore()
    await seedBaselineData()
  })

  const getUnauthDb = () => testEnv.unauthenticatedContext().firestore()
  const getSuperAdminDb = () =>
    testEnv
      .authenticatedContext(SUPER_ADMIN_UID, {
        email: 'umidjonsodiqov550@gmail.com',
        email_verified: true,
      })
      .firestore()
  const getLocalSuperAdminDb = () =>
    testEnv
      .authenticatedContext(LOCAL_SUPER_ADMIN_UID, {
        email: 'superadmin@crm.local',
        email_verified: false,
      })
      .firestore()
  const getAdminDb = () =>
    testEnv
      .authenticatedContext(ADMIN_UID, {
        email: 'admin@crm.uz',
        email_verified: false,
      })
      .firestore()
  const getCashierDb = () =>
    testEnv
      .authenticatedContext(CASHIER_UID, {
        email: 'cashier@crm.uz',
        email_verified: false,
      })
      .firestore()
  const getMgr1Db = () =>
    testEnv
      .authenticatedContext(MGR1_UID, {
        email: 'mgr1@crm.uz',
        email_verified: false,
      })
      .firestore()
  const getMgr2Db = () =>
    testEnv
      .authenticatedContext(MGR2_UID, {
        email: 'mgr2@crm.uz',
        email_verified: false,
      })
      .firestore()

  // 1. Unauthenticated access denied
  it('denies all unauthenticated reads and writes across sensitive collections', async () => {
    const db = getUnauthDb()
    await assertFails(getDoc(doc(db, 'clients', 'client_mgr1_pending')))
    await assertFails(getDocs(collection(db, 'clients')))
    await assertFails(getDoc(doc(db, 'profiles', MGR1_PROFILE_ID)))
    await assertFails(getDoc(doc(db, 'user_roles', MGR1_UID)))
    await assertFails(getDoc(doc(db, 'payments', 'pay_pending_1')))
    await assertFails(getDoc(doc(db, 'expenses', 'exp_unlocked_1')))
    await assertFails(getDoc(doc(db, 'manager_commissions', 'comm_mgr2_1')))
    await assertFails(getDoc(doc(db, 'activity_logs', 'act_mgr1_client')))
    await assertFails(getDoc(doc(db, 'system_metadata', 'passwords_registry')))
    await assertFails(getDoc(doc(db, 'system_settings', 'company')))
    await assertFails(
      setDoc(doc(db, 'clients', 'unauth_client'), {
        first_name: 'Evil',
        status: 'pending',
        created_by: 'hacker',
      })
    )
    await assertFails(setDoc(doc(db, 'unknown_collection', 'x'), { foo: 'bar' }))
  })

  // 2. Super Admin and Manager authorized reads/writes
  it('allows verified Super Admin full governance and Manager scoped operations on own records', async () => {
    const saDb = getSuperAdminDb()
    const mgr1Db = getMgr1Db()

    // Super Admin reads all clients, while deprecated passwords_registry is completely blocked for reads
    await assertSucceeds(getDocs(collection(saDb, 'clients')))
    await assertFails(getDoc(doc(saDb, 'system_metadata', 'passwords_registry')))

    // Manager 1 creates an unpaid pending client assigned to self
    await assertSucceeds(
      setDoc(doc(mgr1Db, 'clients', 'client_mgr1_new'), {
        first_name: 'Sardor',
        last_name: 'Tursunov',
        phone: '+998901234567',
        status: 'pending',
        workflow_stage: 'created',
        payment_status: 'pending',
        service_price: 300000,
        service_cost: 50000,
        amount: 300000,
        net_profit: 250000,
        created_by: MGR1_PROFILE_ID,
        assigned_to: MGR1_PROFILE_ID,
        created_at: NOW,
        updated_at: NOW,
      })
    )

    // Manager 1 reads own scoped clients and updates non-workflow notes
    await assertSucceeds(
      getDocs(query(collection(mgr1Db, 'clients'), where('assigned_to', '==', MGR1_PROFILE_ID)))
    )
    await assertSucceeds(
      updateDoc(doc(mgr1Db, 'clients', 'client_mgr1_pending'), {
        notes: 'Updated client contact note',
        updated_at: NOW,
      })
    )

    // Manager 1 CANNOT change workflow_stage, status, or payment_status directly
    await assertFails(
      updateDoc(doc(mgr1Db, 'clients', 'client_mgr1_pending'), {
        workflow_stage: 'review',
        updated_at: NOW,
      })
    )
    await assertFails(
      updateDoc(doc(mgr1Db, 'clients', 'client_mgr1_pending'), {
        status: 'active',
        updated_at: NOW,
      })
    )

    // Manager 1 CANNOT forge workflow notifications or stage_update audit logs
    await assertFails(
      setDoc(doc(mgr1Db, 'notifications', 'notif_forged_review'), {
        user_id: MGR1_PROFILE_ID,
        recipient_manager_id: MGR1_PROFILE_ID,
        title: "Ariza ko'rib chiqilmoqda",
        body: 'Forged status notification',
        type: 'application_review',
        is_read: false,
        created_at: NOW,
      })
    )
    await assertFails(
      setDoc(doc(mgr1Db, 'activity_logs', 'stage_forged_review'), {
        user_id: MGR1_PROFILE_ID,
        action: 'stage_update',
        entity_type: 'client',
        entity_id: 'client_mgr1_pending',
        created_at: NOW,
      })
    )

    // Super Admin CAN advance stage and write status notification + stage_update audit log
    await assertSucceeds(
      updateDoc(doc(saDb, 'clients', 'client_mgr1_pending'), {
        workflow_stage: 'awaiting_payment',
        reviewed_at: NOW,
        reviewed_by: SUPER_ADMIN_UID,
        updated_at: NOW,
      })
    )
    await assertSucceeds(
      setDoc(doc(saDb, 'notifications', 'notif_client_mgr1_pending_awaiting_payment'), {
        user_id: MGR1_PROFILE_ID,
        recipient_manager_id: MGR1_PROFILE_ID,
        application_id: 'client_mgr1_pending',
        application_number: '#C-12345',
        title: "To'lov kutilmoqda",
        body: "Sizning #C-12345 raqamli arizangiz ko'rib chiqildi. To'lov kutilmoqda.",
        type: 'application_awaiting_payment',
        is_read: false,
        related_status: 'awaiting_payment',
        created_at: NOW,
      })
    )
    // Manager 1 CAN read and mark own notification as read (with read_at)
    await assertSucceeds(
      updateDoc(doc(mgr1Db, 'notifications', 'notif_client_mgr1_pending_awaiting_payment'), {
        is_read: true,
        read_at: NOW,
      })
    )

    // Manager 1 creates a note on own client
    await assertSucceeds(
      setDoc(doc(mgr1Db, 'client_notes', 'note_mgr1_1'), {
        client_id: 'client_mgr1_pending',
        author_id: MGR1_PROFILE_ID,
        content: 'Client requested morning call',
        created_at: NOW,
      })
    )

    // Manager 1 updates own safe profile fields (name/phone)
    await assertSucceeds(
      updateDoc(doc(mgr1Db, 'profiles', MGR1_PROFILE_ID), {
        full_name: 'Manager One Updated',
        phone: '+998991112233',
        updated_at: NOW,
      })
    )
  })

  // 3. Unauthorized payment creation / modification / deletion (Phase 3: Super Admin ONLY)
  it('locks financial mutations (payments, commissions, settlements, payouts) to Super Admin ONLY while preserving read access', async () => {
    const mgr1Db = getMgr1Db()
    const cashierDb = getCashierDb()
    const adminDb = getAdminDb()
    const saDb = getSuperAdminDb()
    const localSaDb = getLocalSuperAdminDb()

    // Manager cannot create a payment pre-marked as paid
    await assertFails(
      setDoc(doc(mgr1Db, 'payments', 'pay_forged_paid'), {
        client_id: 'client_mgr1_pending',
        created_by: MGR1_PROFILE_ID,
        manager_id: MGR1_PROFILE_ID,
        amount: 500000,
        payment_type: 'cash',
        payment_status: 'paid',
        created_at: NOW,
        updated_at: NOW,
      })
    )

    // Negative amount tampering denied
    await assertFails(
      setDoc(doc(mgr1Db, 'payments', 'pay_negative'), {
        client_id: 'client_mgr1_pending',
        created_by: MGR1_PROFILE_ID,
        amount: -500000,
        payment_type: 'cash',
        payment_status: 'pending',
        created_at: NOW,
      })
    )

    // Manager cannot update payment to paid or mark client completed/paid
    await assertFails(
      updateDoc(doc(mgr1Db, 'payments', 'pay_pending_1'), {
        payment_status: 'paid',
        confirmed_by: MGR1_PROFILE_ID,
        updated_at: NOW,
      })
    )
    await assertFails(
      updateDoc(doc(mgr1Db, 'clients', 'client_mgr1_pending'), {
        payment_status: 'paid',
        workflow_stage: 'completed',
        updated_at: NOW,
      })
    )
    await assertFails(deleteDoc(doc(mgr1Db, 'payments', 'pay_pending_1')))

    // Phase 3: Cashier and Admin CAN read financial records, but CANNOT confirm payments or mutate commissions/settlements/payouts
    await assertSucceeds(getDoc(doc(cashierDb, 'payments', 'pay_pending_1')))
    await assertSucceeds(getDoc(doc(adminDb, 'payments', 'pay_pending_1')))
    await assertSucceeds(getDoc(doc(cashierDb, 'manager_commissions', 'comm_mgr2_1')))
    await assertSucceeds(getDoc(doc(adminDb, 'daily_settlements', `${MGR2_PROFILE_ID}_2026-12-09`)))
    await assertSucceeds(getDoc(doc(cashierDb, 'manager_payouts', 'payout_mgr2_1')))

    for (const nonSaDb of [cashierDb, adminDb]) {
      await assertFails(
        setDoc(doc(nonSaDb, 'payments', 'pay_non_sa_paid'), {
          client_id: 'client_mgr1_pending',
          created_by: CASHIER_UID,
          manager_id: MGR1_PROFILE_ID,
          amount: 500000,
          payment_type: 'cash',
          payment_status: 'paid',
          created_at: NOW,
          updated_at: NOW,
        })
      )
      await assertFails(
        updateDoc(doc(nonSaDb, 'payments', 'pay_pending_1'), {
          payment_status: 'paid',
          confirmed_by: CASHIER_UID,
          updated_at: NOW,
        })
      )
      await assertFails(deleteDoc(doc(nonSaDb, 'payments', 'pay_pending_1')))
      await assertFails(
        setDoc(doc(nonSaDb, 'manager_commissions', 'comm_non_sa'), {
          manager_id: MGR1_PROFILE_ID,
          client_id: 'client_mgr1_pending',
          commission_amount: 160000,
          created_at: NOW,
        })
      )
      await assertFails(
        setDoc(doc(nonSaDb, 'daily_settlements', `${MGR1_PROFILE_ID}_2026-12-09`), {
          manager_id: MGR1_PROFILE_ID,
          date: '2026-12-09',
          total_commission: 160000,
          status: 'received',
        })
      )
      await assertFails(
        setDoc(doc(nonSaDb, 'manager_payouts', 'payout_non_sa'), {
          manager_id: MGR1_PROFILE_ID,
          amount: 100000,
          payout_type: 'commission',
          receipt_number: 'PO-999',
          created_by: CASHIER_UID,
        })
      )
      await assertFails(
        updateDoc(doc(nonSaDb, 'profiles', MGR1_PROFILE_ID), {
          total_commission: 160000,
          daily_commission: 160000,
          updated_at: NOW,
        })
      )
    }

    // Phase 1 & 3: Unverified superadmin@crm.local (via user_roles/{uid}) CAN confirm payment, write commissions/payouts, and update profile counters
    await assertSucceeds(
      updateDoc(doc(localSaDb, 'payments', 'pay_pending_1'), {
        payment_status: 'paid',
        confirmed_by: LOCAL_SUPER_ADMIN_PROFILE_ID,
        updated_at: NOW,
      })
    )
    await assertSucceeds(
      setDoc(doc(localSaDb, 'manager_commissions', `${MGR1_PROFILE_ID}_client_mgr1_pending`), {
        manager_id: MGR1_PROFILE_ID,
        client_id: 'client_mgr1_pending',
        commission_amount: 160000,
        created_at: NOW,
      })
    )
    await assertSucceeds(
      setDoc(doc(localSaDb, 'daily_settlements', `${MGR1_PROFILE_ID}_2026-12-09`), {
        manager_id: MGR1_PROFILE_ID,
        date: '2026-12-09',
        total_commission: 160000,
        status: 'received',
      })
    )
    await assertSucceeds(
      setDoc(doc(localSaDb, 'manager_payouts', 'payout_sa_1'), {
        manager_id: MGR1_PROFILE_ID,
        amount: 160000,
        payout_type: 'commission',
        receipt_number: 'PO-SA-001',
        created_by: LOCAL_SUPER_ADMIN_PROFILE_ID,
      })
    )
    await assertSucceeds(
      updateDoc(doc(localSaDb, 'profiles', MGR1_PROFILE_ID), {
        total_commission: 160000,
        daily_commission: 160000,
        updated_at: NOW,
      })
    )

    // Primary Super Admin can delete payments
    await assertSucceeds(deleteDoc(doc(saDb, 'payments', 'pay_pending_1')))
  })

  // 4. Commission & financial post-payment tampering
  it('blocks commission forgery, daily settlement tampering, and post-payment financial modification', async () => {
    const mgr1Db = getMgr1Db()

    // Dirty Dozen #5: Manager cannot write manager_commissions
    await assertFails(
      setDoc(doc(mgr1Db, 'manager_commissions', 'comm_forged'), {
        client_id: 'client_mgr1_paid',
        manager_id: MGR1_PROFILE_ID,
        commission_amount: 999999999,
        created_at: NOW,
      })
    )
    await assertFails(
      setDoc(doc(mgr1Db, 'daily_settlements', `${MGR1_PROFILE_ID}_2026-12-09`), {
        manager_id: MGR1_PROFILE_ID,
        date: '2026-12-09',
        total_commission: 999999999,
        status: 'received',
      })
    )
    await assertFails(
      setDoc(doc(mgr1Db, 'manager_payouts', 'PO-FORGED'), {
        manager_id: MGR1_PROFILE_ID,
        amount: 1000000,
        payout_type: 'commission',
        receipt_number: 'PO-FORGED',
        created_by: MGR1_PROFILE_ID,
      })
    )

    // Dirty Dozen #6: Owning manager cannot inflate price/profit after payment is completed
    await assertFails(
      updateDoc(doc(mgr1Db, 'clients', 'client_mgr1_paid'), {
        service_price: 10000000,
        service_cost: 0,
        net_profit: 10000000,
        updated_at: NOW,
      })
    )
    await assertFails(deleteDoc(doc(mgr1Db, 'clients', 'client_mgr1_paid')))
  })

  // 5. Role escalation attempts
  it('prevents privilege escalation on profiles, user_roles, and Admin usurpation', async () => {
    const mgr1Db = getMgr1Db()
    const adminDb = getAdminDb()

    // Dirty Dozen #1: Manager cannot update own profile role or commission counters
    await assertFails(
      updateDoc(doc(mgr1Db, 'profiles', MGR1_PROFILE_ID), {
        role: 'super_admin',
        updated_at: NOW,
      })
    )
    await assertFails(
      updateDoc(doc(mgr1Db, 'profiles', MGR1_PROFILE_ID), {
        total_commission: 999999999,
        updated_at: NOW,
      })
    )

    // Dirty Dozen #2: Manager cannot create or elevate /user_roles/{uid}
    await assertFails(
      setDoc(doc(mgr1Db, 'user_roles', MGR1_UID), {
        uid: MGR1_UID,
        profile_id: MGR1_PROFILE_ID,
        email: 'mgr1@crm.uz',
        role: 'super_admin',
        is_active: true,
        is_deleted: false,
      })
    )

    // Regular Admin cannot grant user_roles either (Super Admin exclusive)
    await assertFails(
      setDoc(doc(adminDb, 'user_roles', MGR1_UID), {
        uid: MGR1_UID,
        profile_id: MGR1_PROFILE_ID,
        email: 'mgr1@crm.uz',
        role: 'super_admin',
        is_active: true,
        is_deleted: false,
      })
    )
  })

  // 6. Cross-manager reads, list queries, and writes (Phase 2)
  it('supports manager_id-scoped list queries without cross-document get() and isolates records across managers', async () => {
    const mgr1Db = getMgr1Db()
    const saDb = getSuperAdminDb()

    // Phase 2: Manager 1 scoped list queries MUST SUCCEED
    await assertSucceeds(
      getDocs(query(collection(mgr1Db, 'client_notes'), where('manager_id', '==', MGR1_PROFILE_ID)))
    )
    await assertSucceeds(
      getDocs(query(collection(mgr1Db, 'client_attachments'), where('manager_id', '==', MGR1_PROFILE_ID)))
    )
    await assertSucceeds(
      getDocs(query(collection(mgr1Db, 'client_users'), where('manager_id', '==', MGR1_PROFILE_ID)))
    )
    await assertSucceeds(
      getDocs(
        query(
          collection(mgr1Db, 'activity_logs'),
          where('entity_type', '==', 'client'),
          where('entity_id', '==', 'client_mgr1_pending'),
          where('manager_id', '==', MGR1_PROFILE_ID)
        )
      )
    )

    // Unscoped or cross-manager list queries by Manager 1 MUST FAIL
    await assertFails(getDocs(collection(mgr1Db, 'client_notes')))
    await assertFails(getDocs(collection(mgr1Db, 'client_attachments')))
    await assertFails(getDocs(collection(mgr1Db, 'client_users')))
    await assertFails(
      getDocs(query(collection(mgr1Db, 'client_notes'), where('manager_id', '==', MGR2_PROFILE_ID)))
    )
    await assertFails(
      getDocs(query(collection(mgr1Db, 'activity_logs'), where('manager_id', '==', MGR2_PROFILE_ID)))
    )

    // Super Admin unscoped list queries succeed
    await assertSucceeds(getDocs(collection(saDb, 'client_notes')))
    await assertSucceeds(getDocs(collection(saDb, 'client_attachments')))
    await assertSucceeds(getDocs(collection(saDb, 'client_users')))
    await assertSucceeds(getDocs(collection(saDb, 'activity_logs')))

    // Manager 1 cannot read or hijack Manager 2's client
    await assertFails(getDoc(doc(mgr1Db, 'clients', 'client_mgr2_pending')))
    await assertFails(
      updateDoc(doc(mgr1Db, 'clients', 'client_mgr2_pending'), {
        assigned_to: MGR1_PROFILE_ID,
        notes: 'Hijacked',
      })
    )
    await assertFails(deleteDoc(doc(mgr1Db, 'clients', 'client_mgr2_pending')))

    // Manager 1 cannot attach notes or portal credentials to Manager 2's client
    await assertFails(
      setDoc(doc(mgr1Db, 'client_notes', 'note_cross_mgr'), {
        client_id: 'client_mgr2_pending',
        author_id: MGR1_PROFILE_ID,
        manager_id: MGR1_PROFILE_ID,
        content: 'Unauthorized note',
        created_at: NOW,
      })
    )

    // Manager 1 cannot read Manager 2's profile, payouts, commissions, or activity logs
    await assertFails(getDoc(doc(mgr1Db, 'profiles', MGR2_PROFILE_ID)))
    await assertFails(getDoc(doc(mgr1Db, 'manager_payouts', 'payout_mgr2_1')))
    await assertFails(getDoc(doc(mgr1Db, 'manager_commissions', 'comm_mgr2_1')))
    await assertFails(getDoc(doc(mgr1Db, 'activity_logs', 'act_mgr2_client')))

    // Manager 1 CAN read activity log linked to Manager 1's own client
    await assertSucceeds(getDoc(doc(mgr1Db, 'activity_logs', 'act_mgr1_client')))
  })

  // 7. Audit log immutability
  it('enforces strict append-only immutability on activity_logs, security_audit_logs, and audit_logs even for Super Admin', async () => {
    const saDb = getSuperAdminDb()
    const mgr1Db = getMgr1Db()

    // Dirty Dozen #7
    await assertFails(
      updateDoc(doc(saDb, 'activity_logs', 'act_mgr1_client'), {
        description: 'Erased fraud trace',
      })
    )
    await assertFails(deleteDoc(doc(saDb, 'activity_logs', 'act_mgr1_client')))
    await assertFails(
      updateDoc(doc(saDb, 'security_audit_logs', 'sec_log_1'), {
        action: 'tampered',
      })
    )
    await assertFails(deleteDoc(doc(saDb, 'security_audit_logs', 'sec_log_1')))
    await assertFails(
      updateDoc(doc(saDb, 'audit_logs', 'aud_log_1'), {
        action: 'tampered',
      })
    )
    await assertFails(deleteDoc(doc(saDb, 'audit_logs', 'aud_log_1')))

    // Managers cannot read or create security_audit_logs or audit_logs
    await assertFails(getDoc(doc(mgr1Db, 'security_audit_logs', 'sec_log_1')))
    await assertFails(getDoc(doc(mgr1Db, 'audit_logs', 'aud_log_1')))
  })

  // 8. Credential vault & locked expense restrictions
  it('restricts system_metadata/passwords_registry and locked expenses to Super Admin only', async () => {
    const mgr1Db = getMgr1Db()
    const adminDb = getAdminDb()
    const cashierDb = getCashierDb()
    const saDb = getSuperAdminDb()

    // Dirty Dozen #8: Legacy passwords_registry is permanently blocked for reads/writes; Super Admin can only delete it
    await assertFails(getDoc(doc(mgr1Db, 'system_metadata', 'passwords_registry')))
    await assertFails(getDoc(doc(cashierDb, 'system_metadata', 'passwords_registry')))
    await assertFails(getDoc(doc(adminDb, 'system_metadata', 'passwords_registry')))
    await assertFails(getDoc(doc(saDb, 'system_metadata', 'passwords_registry')))
    await assertFails(
      setDoc(doc(adminDb, 'system_metadata', 'passwords_registry'), { hacked: true })
    )
    await assertFails(
      setDoc(doc(saDb, 'system_metadata', 'passwords_registry'), { hacked: true })
    )
    await assertSucceeds(deleteDoc(doc(saDb, 'system_metadata', 'passwords_registry')))

    // Profiles cannot store plaintext password fields even by Super Admin
    await assertFails(
      updateDoc(doc(saDb, 'profiles', MGR1_PROFILE_ID), {
        password: 'PlaintextPassword123!',
        updated_at: NOW,
      })
    )

    // Expenses: Managers cannot read/write; Admin/Cashier cannot edit/delete locked expenses
    await assertFails(getDoc(doc(mgr1Db, 'expenses', 'exp_unlocked_1')))
    await assertFails(
      updateDoc(doc(cashierDb, 'expenses', 'exp_locked_1'), {
        amount: 100,
        updated_at: NOW,
      })
    )
    await assertFails(deleteDoc(doc(adminDb, 'expenses', 'exp_locked_1')))
    await assertSucceeds(deleteDoc(doc(saDb, 'expenses', 'exp_locked_1')))
  })

  // 9. Email spoofing, blocked accounts, blocked devices, and type confusion (Dirty Dozen #9, #11, #12)
  it('neutralizes email spoofing, inactive/blocked accounts, device self-reapproval, and type confusion payloads', async () => {
    const spoofDb = testEnv
      .authenticatedContext(SPOOF_UID, {
        email: 'umidjonsodiqov550@gmail.com',
        email_verified: false,
      })
      .firestore()

    // Dirty Dozen #9: Unverified Super Admin email claim MUST FAIL
    await assertFails(getDocs(collection(spoofDb, 'clients')))
    await assertFails(getDoc(doc(spoofDb, 'system_metadata', 'passwords_registry')))

    // Blocked user account MUST FAIL even on own client query
    const blockedDb = testEnv
      .authenticatedContext(BLOCKED_UID, {
        email: 'blocked@crm.uz',
        email_verified: true,
      })
      .firestore()
    await assertFails(
      setDoc(doc(blockedDb, 'clients', 'blocked_try'), {
        first_name: 'Blocked',
        status: 'pending',
        created_by: BLOCKED_UID,
      })
    )

    // Dirty Dozen #11: Blocked device cannot self-reapprove
    const mgr1Db = getMgr1Db()
    await assertFails(
      updateDoc(doc(mgr1Db, 'approved_devices', 'dev_mgr1_blocked'), {
        status: 'approved',
        last_login_at: NOW,
      })
    )
    // Approved device heartbeat update (status unchanged) succeeds
    await assertSucceeds(
      updateDoc(doc(mgr1Db, 'approved_devices', 'dev_mgr1_approved'), {
        last_login_at: '2026-12-09T11:00:00.000Z',
      })
    )

    // Type confusion payload rejected
    await assertFails(
      setDoc(doc(mgr1Db, 'clients', 'bad_types'), {
        first_name: 12345 as any,
        last_name: 'Test',
        status: 'pending',
        service_price: '999999' as any,
        created_by: MGR1_PROFILE_ID,
      })
    )
  })

  // 10. Phase 5: Legacy document schema compatibility on partial updates
  it('allows legitimate partial updates on legacy profiles and clients missing optional fields while rejecting invalid types', async () => {
    const mgr1Db = getMgr1Db()
    const localSaDb = getLocalSuperAdminDb()

    // Legacy Super Admin profile without is_active works and can update safe fields
    await assertSucceeds(
      updateDoc(doc(localSaDb, 'profiles', LOCAL_SUPER_ADMIN_PROFILE_ID), {
        phone: '+998901110000',
        updated_at: NOW,
      })
    )

    // Legacy client without service_cost or workflow_stage can be updated on notes by owning manager
    await assertSucceeds(
      updateDoc(doc(mgr1Db, 'clients', 'client_legacy_no_cost'), {
        notes: 'Legacy client note update',
        updated_at: NOW,
      })
    )

    // Super Admin can advance workflow_stage on legacy client without service_cost
    await assertSucceeds(
      updateDoc(doc(localSaDb, 'clients', 'client_legacy_no_cost'), {
        workflow_stage: 'review',
        updated_at: NOW,
      })
    )

    // Invalid types on update are still strictly rejected
    await assertFails(
      updateDoc(doc(localSaDb, 'clients', 'client_legacy_no_cost'), {
        service_cost: -500,
        updated_at: NOW,
      })
    )
    await assertFails(
      updateDoc(doc(localSaDb, 'clients', 'client_legacy_no_cost'), {
        status: 'invalid_status',
        updated_at: NOW,
      })
    )
    await assertFails(
      updateDoc(doc(localSaDb, 'payments', 'pay_pending_1'), {
        amount: '500000' as any,
        updated_at: NOW,
      })
    )
  })
})
