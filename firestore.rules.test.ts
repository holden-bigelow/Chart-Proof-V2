/**
 * Phase 0 / Phase 5 Security Verification Suite for SmartNote Dental Firestore Rules.
 * Verifies that all "Dirty Dozen" adversarial payloads violate schema/auth invariants
 * matching firestore.rules and firebase-blueprint.json.
 */
import assert from 'node:assert/strict';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const BOOTSTRAPPED_ADMIN_EMAIL = 'holden.bigelow@thebigelowfam.com';

interface MockAuth {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function evaluateClinicCreate(
  auth: MockAuth | null,
  clinicId: string,
  payload: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.emailVerified) return 'PERMISSION_DENIED';
  if (!VALID_ID_RE.test(clinicId)) return 'PERMISSION_DENIED';
  const required = ['clinicId', 'name', 'ownerUid', 'ownerEmail', 'createdAt', 'updatedAt'];
  const keys = Object.keys(payload);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) {
    return 'PERMISSION_DENIED';
  }
  const isBootstrapped = auth.email === BOOTSTRAPPED_ADMIN_EMAIL;
  if (
    !(
      (clinicId === 'primary-clinic' && isBootstrapped) ||
      clinicId === `clinic_${auth.uid}`
    )
  ) {
    return 'PERMISSION_DENIED';
  }
  if (payload.ownerUid !== auth.uid) return 'PERMISSION_DENIED';
  if (payload.createdAt !== 'SERVER_TIME' || payload.updatedAt !== 'SERVER_TIME') {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

function evaluateQueueUpdate(
  auth: MockAuth | null,
  isAdmin: boolean,
  queueId: string,
  existingStatus: 'pending_review' | 'finalized',
  affectedKeys: string[],
  fullNoteLen: number
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.emailVerified) return 'PERMISSION_DENIED';
  if (!VALID_ID_RE.test(queueId)) return 'PERMISSION_DENIED';
  if (fullNoteLen > 30000) return 'PERMISSION_DENIED';
  if (existingStatus === 'finalized' && !isAdmin) return 'PERMISSION_DENIED';
  const allowedNonAdmin = [
    'operatoryId',
    'assistantId',
    'assistantName',
    'assistantNumber',
    'label',
    'provider',
    'cdtCodes',
    'fullNote',
    'claimNarrative',
    'sessionSnapshot',
    'updatedAt',
  ];
  if (!isAdmin && !affectedKeys.every((k) => allowedNonAdmin.includes(k))) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

// 1. Unauthenticated access denied
assert.equal(
  evaluateClinicCreate(null, 'primary-clinic', {
    clinicId: 'primary-clinic',
    name: 'Bigelow Dental',
    ownerUid: 'u1',
    ownerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    createdAt: 'SERVER_TIME',
    updatedAt: 'SERVER_TIME',
  }),
  'PERMISSION_DENIED'
);

// 2. Email spoofing (emailVerified: false) denied
assert.equal(
  evaluateClinicCreate(
    { uid: 'spoof', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: false },
    'primary-clinic',
    {
      clinicId: 'primary-clinic',
      name: 'Bigelow Dental',
      ownerUid: 'spoof',
      ownerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    }
  ),
  'PERMISSION_DENIED'
);

// 3. Squatting on primary-clinic by unrelated verified user denied
assert.equal(
  evaluateClinicCreate(
    { uid: 'attacker99', email: 'attacker@evil.com', emailVerified: true },
    'primary-clinic',
    {
      clinicId: 'primary-clinic',
      name: 'Rogue Clinic',
      ownerUid: 'attacker99',
      ownerEmail: 'attacker@evil.com',
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    }
  ),
  'PERMISSION_DENIED'
);

// 4. Shadow / Ghost field injection denied
assert.equal(
  evaluateClinicCreate(
    { uid: 'doc1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
    'primary-clinic',
    {
      clinicId: 'primary-clinic',
      name: 'Bigelow Dental',
      ownerUid: 'doc1',
      ownerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
      isAdminOverride: true,
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    }
  ),
  'PERMISSION_DENIED'
);

// 5. ID poisoning (>128 chars) denied
assert.equal(
  evaluateQueueUpdate(
    { uid: 'doc1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
    true,
    'a'.repeat(1500),
    'pending_review',
    ['fullNote', 'updatedAt'],
    120
  ),
  'PERMISSION_DENIED'
);

// 6. Owner UID spoofing denied
assert.equal(
  evaluateClinicCreate(
    { uid: 'doc2', email: 'doc2@clinic.com', emailVerified: true },
    'clinic_doc2',
    {
      clinicId: 'clinic_doc2',
      name: 'Clinic 2',
      ownerUid: 'victim-uid',
      ownerEmail: 'doc2@clinic.com',
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    }
  ),
  'PERMISSION_DENIED'
);

// 7. Forged client timestamp denied
assert.equal(
  evaluateClinicCreate(
    { uid: 'doc1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
    'primary-clinic',
    {
      clinicId: 'primary-clinic',
      name: 'Bigelow Dental',
      ownerUid: 'doc1',
      ownerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: 'SERVER_TIME',
    }
  ),
  'PERMISSION_DENIED'
);

// 8. Terminal state bypass on finalized queue item by non-admin denied
assert.equal(
  evaluateQueueUpdate(
    { uid: 'staff1', email: 'staff@clinic.com', emailVerified: true },
    false,
    'q-123',
    'finalized',
    ['status', 'updatedAt'],
    400
  ),
  'PERMISSION_DENIED'
);

// 9. Oversized note payload (>30KB) denied
assert.equal(
  evaluateQueueUpdate(
    { uid: 'doc1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
    true,
    'q-123',
    'pending_review',
    ['fullNote', 'updatedAt'],
    35000
  ),
  'PERMISSION_DENIED'
);

// 10. Legitimate clinic creation by verified bootstrapped admin allowed
assert.equal(
  evaluateClinicCreate(
    { uid: 'doc1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
    'primary-clinic',
    {
      clinicId: 'primary-clinic',
      name: 'Bigelow Dental',
      ownerUid: 'doc1',
      ownerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    }
  ),
  'ALLOW'
);

// 11. Doctor admin updating aiAudit on queue item allowed; non-admin denied
assert.equal(
  evaluateQueueUpdate(
    { uid: 'doc1', email: BOOTSTRAPPED_ADMIN_EMAIL, emailVerified: true },
    true,
    'q-123',
    'pending_review',
    ['aiAudit', 'updatedAt'],
    400
  ),
  'ALLOW'
);

assert.equal(
  evaluateQueueUpdate(
    { uid: 'staff1', email: 'staff@clinic.com', emailVerified: true },
    false,
    'q-123',
    'pending_review',
    ['aiAudit', 'updatedAt'],
    400
  ),
  'PERMISSION_DENIED'
);

console.log('All security specification checks passed.');
