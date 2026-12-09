# SmartNote Dental — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Clinic Ownership & Membership (Master Gate):** All sub-collections (`/config`, `/queue`, `/members`, `/invites`) belong to a `/clinics/{clinicId}` document. Only the clinic owner, verified members in `/clinics/{clinicId}/members/{uid}`, or the bootstrapped clinic admin (`holden.bigelow@thebigelowfam.com` with `email_verified == true`) can access clinic resources.
2. **Identity & Spoofing Guard:** All mutations require `request.auth != null && request.auth.token.email_verified == true`. Author/owner/member UID fields (`ownerUid`, `createdByUid`, `updatedByUid`, `uid`) must match `request.auth.uid` on creation (or valid clinic owner on member/config sync).
3. **Immutable Ownership & Temporal Integrity:** `createdAt`, `clinicId`, `ownerUid`, and `createdByUid` cannot be modified after creation. `createdAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on both creation and update.
4. **Terminal State Locking on Dr. Queue:** Once a `DrQueueItemDoc` reaches `status == 'finalized'`, non-admin staff cannot modify or delete it; only a clinic admin (`isClinicAdmin(clinicId)`) may update or remove finalized records.
5. **Strict Schema & Boundary Limits:** Every document enforces exact `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on action-based updates, `isValidId()` regex (`^[a-zA-Z0-9_\-]+$`) on path variables, bounded list sizes, and bounded string lengths.
6. **Query Enforcer (No `get()` in `allow list`):** Every `allow list` rule evaluates `resource.data` directly against `request.auth.uid` / `request.auth.token.email` (or `isBootstrappedAdmin()`), preventing unauthorized collection scraping and O(n) read amplification.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write:** Anonymous client reads `/clinics/primary-clinic/config/clinic_settings` -> `PERMISSION_DENIED`.
2. **Email Spoofing (`email_verified: false`):** Token has `email: "holden.bigelow@thebigelowfam.com"` but `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Config Tampering:** Random verified user `uid: "attacker-99"` writes `/clinics/primary-clinic/config/clinic_settings` -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection:** Authenticated user writes `clinic_settings` with extra `"isAdminOverride": true` field -> `PERMISSION_DENIED` (`hasOnly` rejects ghost key).
5. **ID Poisoning (1.5KB Document ID):** Client targets `/clinics/primary-clinic/queue/${'a'.repeat(1500)}` -> `PERMISSION_DENIED` (`isValidId` rejects > 128 chars or invalid chars).
6. **Owner UID Spoofing on Clinic Create:** Attacker creates `/clinics/rogue-clinic` with `ownerUid: "victim-uid"` -> `PERMISSION_DENIED` (`incoming().ownerUid == request.auth.uid`).
7. **Self-Escalation to Clinic Admin Member:** Invited `'staff'` member writes `/clinics/{clinicId}/members/{uid}` with `role: "admin"` -> `PERMISSION_DENIED` (member create requires matching invite email & role).
8. **Backdated / Forged Timestamp:** Client sends `updatedAt: new Date(2020, 0, 1)` instead of `serverTimestamp()` -> `PERMISSION_DENIED` (`incoming().updatedAt == request.time`).
9. **Immutable Owner Overwrite on Update:** Staff updates `clinic_settings` trying to replace `ownerUid` -> `PERMISSION_DENIED` (`affectedKeys().hasOnly` + `ownerUid == existing().ownerUid`).
10. **Terminal State Bypass on Finalized Queue Note:** Non-admin staff updates a `status: 'finalized'` queue item back to `'pending_review'` -> `PERMISSION_DENIED` (`existing().status != 'finalized'`).
11. **Unbounded Array / Resource Exhaustion:** Client attempts to send 500 `providers` or a 100KB `fullNote` -> `PERMISSION_DENIED` (list `.size() <= 30` and string `.size() <= 30000`).
12. **Blanket Query Scraping (`list` without tenant filter):** Attacker runs `getDocs(collection(db, 'clinics/primary-clinic/queue'))` -> `PERMISSION_DENIED` (`resource.data.ownerUid == request.auth.uid || request.auth.uid in resource.data.memberUids` fails).
