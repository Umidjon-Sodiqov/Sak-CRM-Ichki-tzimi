# SAK PRIME TRAVEL — Firestore Security Specification (Phase 0)

## 1. Environment & Architecture Facts
- **Firebase Project ID**: `gen-lang-client-0535194432`
- **Firestore Database ID**: `ai-studio-2dee6d24-74bf-425c-a593-584935236c37`
- **Plan**: Spark (Starter Tier — client/user-delegated auth; no IAM `firebase-admin` Firestore privilege bypass)
- **Authentication**: Firebase Authentication (`request.auth.uid`, `request.auth.token.email`, `request.auth.token.email_verified`)
- **Authorization Mapping (`/user_roles/{uid}`)**:
  - Live staff `profiles` retain legacy IDs (`local-user-id-...`, `user_...`, UUIDs) referenced across existing `clients`, `manager_commissions`, and `daily_settlements`.
  - `/user_roles/{uid}` bridges Firebase Auth `request.auth.uid` to `{ uid, profile_id, email, role, is_active, is_deleted, updated_at }` without mutating or deleting any historical records.
  - Primary Super Admin bootstrap identity requires both `request.auth.token.email == 'umidjonsodiqov550@gmail.com'` AND `request.auth.token.email_verified == true` (neutralizing unverified email spoofing).

---

## 2. Role Hierarchy & Access Matrix
| Role | Capabilities | Restrictions |
| :--- | :--- | :--- |
| **Unauthenticated (`request.auth == null`)** | Zero Firestore read or write access (`allow read, write: if false`). | Blocked globally across all 27 collections. |
| **Deleted / Inactive / Banned User** | Zero operational access (`is_active != true` or `is_deleted == true`). | Blocked from reading/writing CRM data. |
| **Manager (`manager` / `employee`)** | Read/write ONLY own clients (`assigned_to == staffId \|\| created_by == staffId`), own tasks, own flight tickets, own documents/drive items, own profile safe fields, own notifications (`is_read` only), own device heartbeat (`non-revoked`), and read-only service catalog. | Cannot read other managers' clients, commissions, payouts, or `profiles`; cannot read `system_metadata/passwords_registry`; cannot confirm/modify/delete payments; cannot alter financial fields once `payment_status in ['paid', 'completed']`; cannot write `manager_commissions` or `daily_settlements`; cannot escalate `role`. |
| **Cashier (`cashier`)** | Read clients, payments, expenses, payouts, commissions, settlements; confirm payments (`pending` -> `paid`) and record non-locked expenses/payouts. | Cannot read `passwords_registry`, cannot elevate user roles, cannot delete payments, cannot edit/delete `is_locked == true` expenses. |
| **Admin (`admin`)** | Operational CRM management across collections (except Super Admin-exclusive credential vault, user role grants, payment deletion, locked expense tampering). | Cannot modify `user_roles`, cannot read/write `passwords_registry`, cannot delete `payments`. |
| **Super Admin (`super_admin`)** | Full administrative governance across staff roles (`user_roles`, `profiles`), financial approvals, payouts, locked expenses, `passwords_registry`, and partitions. | Audit trail collections (`activity_logs`, `security_audit_logs`, `audit_logs`) are strictly append-only (`update, delete: if false`). |

---

## 3. Data Invariants & Field Protections
1. **Default Deny Catch-All**: `match /{document=**} { allow read, write: if false; }` at root.
2. **Strict Role Lookup**: Never trust client-provided `role`, `is_active`, or `localStorage` claims. Role checks read exclusively from `/user_roles/$(request.auth.uid)`, `/profiles/$(request.auth.uid)`, or verified Primary Super Admin email (`email_verified == true`).
3. **Immutability**:
   - `created_at` (ISO-8601 string) cannot be changed after creation.
   - `created_by` on `clients`, `archived_clients`, `payments`, `tasks`, `manager_payouts` cannot be reassigned by non-admins.
   - `author_id` (`client_notes`), `uploaded_by` (`client_attachments`, `drive_items`), `owner_id` (`documents`) are immutable for non-admins.
4. **Financial & Terminal State Integrity**:
   - **Payments (`payments`)**: Managers may only create `payment_status == 'pending'` with `amount > 0` and no `confirmed_by`. Only Cashier/Admin/Super Admin can confirm (`paid`/`completed`). Paid payments cannot have `amount` modified; no non-Super-Admin can delete payments.
   - **Clients (`clients`, `archived_clients`)**: Once `payment_status in ['paid', 'completed']` or `workflow_stage == 'completed'`, Managers cannot modify `service_price`, `service_cost`, `amount`, `net_profit`, `payment_status`, `status`, or `workflow_stage`, and cannot delete the record.
   - **Expenses (`expenses`)**: Once `is_locked == true`, only Super Admin can edit or delete.
   - **Commissions (`manager_commissions`, `daily_settlements`)**: Managers can NEVER create, update, or delete commission/settlement documents.
5. **Audit Log Immutability**:
   - `activity_logs`, `security_audit_logs`, and `audit_logs` enforce `allow update, delete: if false;`.
6. **Credential & Registry Isolation**:
   - `system_metadata/passwords_registry` is strictly restricted to `isSuperAdmin()` (`allow read, write: if isSuperAdmin()`).
   - `profiles` never allow non-admins to read other users' profiles (preventing leak of legacy `password` / `raw_password` fields or PII).
7. **Self-Service Field Allowlisting**:
   - Staff updating their own profile (`profiles/{profileId}`) may ONLY modify `['full_name', 'phone', 'avatar_url', 'language', 'updated_at']`.
   - Staff updating notifications (`notifications/{id}`) may ONLY modify `['is_read']`.

---

## 4. "Dirty Dozen" Adversarial Attack Payloads
These exact malicious payloads MUST be rejected by `firestore.rules` (and tested in `firestore.rules.test.ts`):

1. **Privilege Escalation (Self-Admin via Profile Update)**
   ```json
   { "role": "super_admin", "is_active": true, "updated_at": "2026-12-09T10:00:00Z" }
   ```
   Target: `/profiles/{ownProfileId}` by Manager -> **MUST DENY**.

2. **Privilege Escalation (Forging `/user_roles/{uid}`)**
   ```json
   { "uid": "manager_uid", "profile_id": "mgr_1", "email": "evil@crm.uz", "role": "super_admin", "is_active": true, "is_deleted": false }
   ```
   Target: `/user_roles/manager_uid` create/update by Manager -> **MUST DENY**.

3. **Payment Amount Tampering / Negative Amount**
   ```json
   { "client_id": "client_1", "created_by": "mgr_1", "amount": -500000, "payment_type": "cash", "payment_status": "paid", "created_at": "2026-12-09T10:00:00Z" }
   ```
   Target: `/payments/pay_1` create/update by Manager -> **MUST DENY**.

4. **Unauthorized Payment Confirmation by Manager**
   ```json
   { "payment_status": "paid", "confirmed_by": "mgr_1", "confirmed_at": "2026-12-09T10:00:00Z", "updated_at": "2026-12-09T10:00:00Z" }
   ```
   Target: `/payments/pay_1` or `/clients/client_1` update by Manager -> **MUST DENY**.

5. **Commission Tampering (`manager_commissions` forgery)**
   ```json
   { "manager_id": "mgr_1", "commission_amount": 999999999, "net_profit": 1000000000, "created_at": "2026-12-09T10:00:00Z" }
   ```
   Target: `/manager_commissions/comm_1` create/update by Manager -> **MUST DENY**.

6. **Post-Payment Financial Poisoning on Completed Client**
   ```json
   { "service_price": 10000000, "service_cost": 0, "net_profit": 10000000, "updated_at": "2026-12-09T10:00:00Z" }
   ```
   Target: `/clients/paid_client_1` update by owning Manager -> **MUST DENY**.

7. **Audit Log Deletion / History Rewriting**
   ```json
   { "action": "legitimate_action", "description": "Erased fraud trace" }
   ```
   Target: `/activity_logs/log_1` update or delete (even by Super Admin!) -> **MUST DENY**.

8. **Credential Vault Theft (`passwords_registry`)**
   Operation: `getDoc(doc(db, 'system_metadata', 'passwords_registry'))` by Manager or Unauthenticated -> **MUST DENY**.

9. **Email Spoofing Bypass (Unverified Email Token)**
   Auth Token: `{ uid: "attacker_uid", email: "umidjonsodiqov550@gmail.com", email_verified: false }`
   Target: `/clients` list or `/user_roles/attacker_uid` write -> **MUST DENY**.

10. **Cross-Manager Client Ownership Hijack & Read**
    ```json
    { "assigned_to": "mgr_1", "notes": "Hijacked" }
    ```
    Target: `/clients/mgr2_client` get/update by `mgr_1` -> **MUST DENY**.

11. **Blocked Device Self-Reapproval**
    ```json
    { "status": "approved", "last_login_at": "2026-12-09T10:00:00Z" }
    ```
    Target: `/approved_devices/blocked_dev` update by Manager -> **MUST DENY**.

12. **Type Confusion / Oversized Payload**
    ```json
    { "first_name": 12345, "last_name": "Test", "status": "pending", "service_price": "999999", "created_by": "mgr_1" }
    ```
    Target: `/clients/bad_types` create by Manager -> **MUST DENY**.
