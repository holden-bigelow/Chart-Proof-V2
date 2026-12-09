import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  getDocs,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type User } from '../firebase';
import {
  DEFAULT_CLINIC_SETTINGS,
  DEFAULT_CLINIC_SHADES,
  DEFAULT_SUPPLY_CLOSET,
  DEFAULT_VISIT_MACROS,
  createDefaultDrExamAddendum,
} from '../data/defaults';
import { normalizeClinicSettings } from './storageService';
import type {
  ClinicSettings,
  DrQueueItem,
  SupplyCloset,
} from '../types/clinical';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'holden.bigelow@thebigelowfam.com';
export const PRIMARY_CLINIC_ID = 'primary-clinic';
export const CLINIC_SETTINGS_DOC_ID = 'clinic_settings';

export interface CloudClinicContext {
  clinicId: string;
  ownerUid: string;
  ownerEmail: string;
  clinicName: string;
  role: 'admin' | 'staff';
  userUid: string;
  userEmail: string;
  isBootstrappedAdmin: boolean;
  memberUids: string[];
}

export interface ClinicMemberRecord {
  uid: string;
  clinicId: string;
  clinicOwnerUid: string;
  email: string;
  role: 'admin' | 'staff';
  inviteId?: string;
}

export interface ClinicInviteRecord {
  inviteId: string;
  clinicId: string;
  clinicOwnerUid: string;
  email: string;
  role: 'admin' | 'staff';
  createdByUid: string;
}

const REQUIRED_SUPPLY_CLOSET_KEYS: (keyof SupplyCloset)[] = [
  'topicalAnesthetic',
  'defaultAnesthetic',
  'isolation',
  'hemostaticRetraction',
  'etch',
  'bondingAgent',
  'coreMaterial',
  'pulpLiner',
  'disinfectant',
  'scanner',
  'prelimMatrix',
  'defaultCrownMaterial',
  'tempMaterial',
  'tempCement',
  'finalCement',
  'defaultLab',
  'composite',
  'flowable',
  'matrixSystem',
  'rubberDam',
  'rotarySystem',
  'irrigants',
  'sealer',
  'obturation',
  'intracanalMedicament',
  'tempAccessSeal',
  'boneGraft',
  'membrane',
  'suture',
  'implantSystem',
  'whiteningSystems',
];

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeSupplyClosetForCloud(closet: SupplyCloset): Record<string, unknown> {
  const merged = {
    ...DEFAULT_SUPPLY_CLOSET,
    ...closet,
  };

  const result: Record<string, unknown> = {};
  for (const key of REQUIRED_SUPPLY_CLOSET_KEYS) {
    const raw = merged[key];
    let str = typeof raw === 'string' ? raw : String(DEFAULT_SUPPLY_CLOSET[key] ?? '');
    if (key === 'defaultAnesthetic') str = str.slice(0, 80);
    if (key === 'composite' || key === 'finalCement' || key === 'defaultLab') {
      str = str.slice(0, 120);
    }
    result[key] = str;
  }

  if (merged.supplyOptions && typeof merged.supplyOptions === 'object') {
    const cleanOptions: Record<string, string[]> = {};
    for (const [k, arr] of Object.entries(merged.supplyOptions)) {
      if (Array.isArray(arr)) {
        cleanOptions[k] = arr
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 50);
      }
    }
    result.supplyOptions = cleanOptions;
  }

  const rawShades =
    Array.isArray(merged.shades) && merged.shades.length > 0
      ? merged.shades
      : DEFAULT_CLINIC_SHADES;
  result.shades = rawShades
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .slice(0, 40);

  return result;
}

function sanitizeSettingsPayload(
  ctx: CloudClinicContext,
  settings: ClinicSettings,
  memberUids: string[]
) {
  const normalized = normalizeClinicSettings(settings);
  const validPin = /^[0-9]{4,8}$/.test(normalized.doctorPin)
    ? normalized.doctorPin
    : '1234';
  const providers =
    normalized.providers.length > 0
      ? normalized.providers.slice(0, 30)
      : DEFAULT_CLINIC_SETTINGS.providers;
  const assistants =
    normalized.assistants.length > 0
      ? normalized.assistants.slice(0, 30)
      : DEFAULT_CLINIC_SETTINGS.assistants;
  const rxLibrary = normalized.rxLibrary.slice(0, 60);
  const visitMacros = (normalized.visitMacros ?? DEFAULT_VISIT_MACROS).slice(0, 60);

  const dedupedMembers = Array.from(
    new Set([ctx.ownerUid, ctx.userUid, ...memberUids].filter(Boolean))
  ).slice(0, 25);

  return stripUndefinedDeep({
    clinicId: ctx.clinicId,
    ownerUid: ctx.ownerUid,
    memberUids: dedupedMembers,
    clinicName: (ctx.clinicName || 'ChartProof Clinic').slice(0, 120),
    doctorPin: validPin,
    providers,
    assistants,
    supplyCloset: sanitizeSupplyClosetForCloud(normalized.supplyCloset),
    rxLibrary,
    visitMacros,
    updatedByUid: ctx.userUid,
  });
}

function sanitizeAiAuditForCloud(audit: DrQueueItem['aiAudit']) {
  if (!audit) return undefined;
  return {
    score:
      typeof audit.score === 'number' && Number.isFinite(audit.score)
        ? Math.max(0, Math.min(100, Math.round(audit.score)))
        : null,
    critique: String(audit.critique ?? '').slice(0, 2000),
    auditFlags: Array.isArray(audit.auditFlags)
      ? audit.auditFlags
          .filter((f): f is string => typeof f === 'string')
          .slice(0, 25)
          .map((f) => f.slice(0, 300))
      : [],
    annotations: Array.isArray(audit.annotations)
      ? audit.annotations.slice(0, 15).map((a) => ({
          id: String(a.id ?? '').slice(0, 80),
          severity:
            a.severity === 'critical' || a.severity === 'polish' ? a.severity : 'warning',
          anchorType: a.anchorType === 'highlight' ? 'highlight' : 'missing_section',
          exactQuote: String(a.exactQuote ?? '').slice(0, 400),
          sectionLabel: String(a.sectionLabel ?? '').slice(0, 120),
          marginComment: String(a.marginComment ?? '').slice(0, 500),
          promptQuestion: String(a.promptQuestion ?? '').slice(0, 400),
          quickFixes: Array.isArray(a.quickFixes)
            ? a.quickFixes.slice(0, 6).map((qf) => ({
                label: String(qf.label ?? '').slice(0, 100),
                replacementText: String(qf.replacementText ?? '').slice(0, 500),
              }))
            : [],
          customPlaceholder: String(a.customPlaceholder ?? '').slice(0, 200),
          source: a.source === 'instant' ? 'instant' : 'ai',
        }))
      : [],
    hasRunProfessorAi: Boolean(audit.hasRunProfessorAi),
    updatedAt: typeof audit.updatedAt === 'number' ? audit.updatedAt : Date.now(),
  };
}

function sanitizeQueueItemPayload(
  ctx: CloudClinicContext,
  item: DrQueueItem,
  memberUids: string[]
) {
  const dedupedMembers = Array.from(
    new Set([ctx.ownerUid, ctx.userUid, ...memberUids].filter(Boolean))
  ).slice(0, 25);

  const sanitizedAiAudit = sanitizeAiAuditForCloud(item.aiAudit);

  return stripUndefinedDeep({
    id: item.id,
    clinicId: ctx.clinicId,
    ownerUid: ctx.ownerUid,
    memberUids: dedupedMembers,
    createdByUid: ctx.userUid,
    operatoryId: (item.operatoryId || 'Op 1').slice(0, 40),
    assistantId: (item.assistantId || 'ast-1').slice(0, 80),
    assistantName: (item.assistantName || 'Assistant').slice(0, 80),
    assistantNumber: (item.assistantNumber || '').slice(0, 40),
    createdAtMs: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    label: (item.label || 'Patient Note').slice(0, 160),
    provider: (item.provider || 'Dr. [Primary]').slice(0, 80),
    cdtCodes: Array.isArray(item.cdtCodes)
      ? item.cdtCodes.filter((c): c is string => typeof c === 'string').slice(0, 20)
      : [],
    fullNote: (item.fullNote || '').slice(0, 30000),
    claimNarrative: (item.claimNarrative || '').slice(0, 15000),
    drExamAddendum: {
      ...createDefaultDrExamAddendum(),
      ...(item.drExamAddendum ?? {}),
    },
    drExamNotes: (item.drExamNotes || '').slice(0, 8000),
    status: item.status === 'finalized' ? 'finalized' : 'pending_review',
    sessionSnapshot: item.sessionSnapshot,
    ...(sanitizedAiAudit ? { aiAudit: sanitizedAiAudit } : {}),
  });
}

export async function resolveOrInitClinicForUser(
  user: User
): Promise<CloudClinicContext> {
  if (!user.email || !user.emailVerified) {
    throw new Error('A verified Google email address is required for clinic cloud sync.');
  }

  const userEmail = user.email.trim();
  const emailLower = userEmail.toLowerCase();
  const isBootstrappedAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL;

  if (isBootstrappedAdmin) {
    const clinicPath = `clinics/${PRIMARY_CLINIC_ID}`;
    const clinicRef = doc(db, 'clinics', PRIMARY_CLINIC_ID);
    let clinicSnap;
    try {
      clinicSnap = await getDoc(clinicRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, clinicPath);
    }

    let ownerUid = user.uid;
    let ownerEmail = userEmail;
    let clinicName = 'ChartProof Clinic';

    if (!clinicSnap.exists()) {
      try {
        await setDoc(clinicRef, {
          clinicId: PRIMARY_CLINIC_ID,
          name: clinicName,
          ownerUid: user.uid,
          ownerEmail: userEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, clinicPath);
      }
    } else {
      const data = clinicSnap.data();
      ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : user.uid;
      ownerEmail = typeof data.ownerEmail === 'string' ? data.ownerEmail : userEmail;
      clinicName = typeof data.name === 'string' ? data.name : 'ChartProof Clinic';
    }

    const memberPath = `clinics/${PRIMARY_CLINIC_ID}/members/${user.uid}`;
    const memberRef = doc(db, 'clinics', PRIMARY_CLINIC_ID, 'members', user.uid);
    try {
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          uid: user.uid,
          clinicId: PRIMARY_CLINIC_ID,
          clinicOwnerUid: ownerUid,
          email: userEmail,
          role: 'admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, memberPath);
    }

    return {
      clinicId: PRIMARY_CLINIC_ID,
      ownerUid,
      ownerEmail,
      clinicName,
      role: 'admin',
      userUid: user.uid,
      userEmail,
      isBootstrappedAdmin: true,
      memberUids: Array.from(new Set([ownerUid, user.uid])),
    };
  }

  // Non-bootstrapped user: check if already a member of primary-clinic or invited
  const primaryMemberPath = `clinics/${PRIMARY_CLINIC_ID}/members/${user.uid}`;
  const primaryMemberRef = doc(db, 'clinics', PRIMARY_CLINIC_ID, 'members', user.uid);
  try {
    const memberSnap = await getDoc(primaryMemberRef);
    if (memberSnap.exists()) {
      const mData = memberSnap.data();
      const primaryClinicRef = doc(db, 'clinics', PRIMARY_CLINIC_ID);
      const clinicSnap = await getDoc(primaryClinicRef);
      const cData = clinicSnap.data();
      const ownerUid =
        (typeof cData?.ownerUid === 'string' && cData.ownerUid) ||
        (typeof mData.clinicOwnerUid === 'string' ? mData.clinicOwnerUid : user.uid);
      return {
        clinicId: PRIMARY_CLINIC_ID,
        ownerUid,
        ownerEmail: typeof cData?.ownerEmail === 'string' ? cData.ownerEmail : '',
        clinicName: typeof cData?.name === 'string' ? cData.name : 'ChartProof Clinic',
        role: mData.role === 'admin' ? 'admin' : 'staff',
        userUid: user.uid,
        userEmail,
        isBootstrappedAdmin: false,
        memberUids: Array.from(new Set([ownerUid, user.uid])),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, primaryMemberPath);
  }

  // Check invites for primary-clinic matching user's email
  const invitesPath = `clinics/${PRIMARY_CLINIC_ID}/invites`;
  try {
    const invitesQ = query(
      collection(db, 'clinics', PRIMARY_CLINIC_ID, 'invites'),
      where('email', '==', userEmail)
    );
    const inviteSnaps = await getDocs(invitesQ);
    let matchedInvite = inviteSnaps.docs[0]?.data();

    if (!matchedInvite && userEmail !== emailLower) {
      const lowerQ = query(
        collection(db, 'clinics', PRIMARY_CLINIC_ID, 'invites'),
        where('email', '==', emailLower)
      );
      const lowerSnaps = await getDocs(lowerQ);
      matchedInvite = lowerSnaps.docs[0]?.data();
    }

    if (matchedInvite) {
      const clinicOwnerUid = String(matchedInvite.clinicOwnerUid);
      const inviteId = String(matchedInvite.inviteId);
      const role = matchedInvite.role === 'admin' ? 'admin' : 'staff';

      await setDoc(primaryMemberRef, {
        uid: user.uid,
        clinicId: PRIMARY_CLINIC_ID,
        clinicOwnerUid,
        email: userEmail,
        role,
        inviteId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const clinicSnap = await getDoc(doc(db, 'clinics', PRIMARY_CLINIC_ID));
      const cData = clinicSnap.data();
      return {
        clinicId: PRIMARY_CLINIC_ID,
        ownerUid: clinicOwnerUid,
        ownerEmail: typeof cData?.ownerEmail === 'string' ? cData.ownerEmail : '',
        clinicName: typeof cData?.name === 'string' ? cData.name : 'ChartProof Clinic',
        role,
        userUid: user.uid,
        userEmail,
        isBootstrappedAdmin: false,
        memberUids: Array.from(new Set([clinicOwnerUid, user.uid])),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, invitesPath);
  }

  // Fallback: personal workspace clinic_<uid>
  const personalClinicId = `clinic_${user.uid}`;
  const personalPath = `clinics/${personalClinicId}`;
  const personalRef = doc(db, 'clinics', personalClinicId);

  try {
    const personalSnap = await getDoc(personalRef);
    if (!personalSnap.exists()) {
      await setDoc(personalRef, {
        clinicId: personalClinicId,
        name: 'ChartProof Clinic',
        ownerUid: user.uid,
        ownerEmail: userEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, personalPath);
  }

  const personalMemberPath = `clinics/${personalClinicId}/members/${user.uid}`;
  const personalMemberRef = doc(db, 'clinics', personalClinicId, 'members', user.uid);
  try {
    const mSnap = await getDoc(personalMemberRef);
    if (!mSnap.exists()) {
      await setDoc(personalMemberRef, {
        uid: user.uid,
        clinicId: personalClinicId,
        clinicOwnerUid: user.uid,
        email: userEmail,
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, personalMemberPath);
  }

  return {
    clinicId: personalClinicId,
    ownerUid: user.uid,
    ownerEmail: userEmail,
    clinicName: 'ChartProof Clinic',
    role: 'admin',
    userUid: user.uid,
    userEmail,
    isBootstrappedAdmin: false,
    memberUids: [user.uid],
  };
}

export function subscribeClinicSettings(
  ctx: CloudClinicContext,
  getLocalSettingsFallback: () => ClinicSettings,
  onSettings: (settings: ClinicSettings, meta: { seededFromLocal: boolean }) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const settingsPath = `clinics/${ctx.clinicId}/config/${CLINIC_SETTINGS_DOC_ID}`;
  const settingsRef = doc(db, 'clinics', ctx.clinicId, 'config', CLINIC_SETTINGS_DOC_ID);
  let seedingInProgress = false;

  return onSnapshot(
    settingsRef,
    (snap) => {
      if (!snap.exists()) {
        if (ctx.role === 'admin' && !seedingInProgress) {
          seedingInProgress = true;
          const localBaseline = getLocalSettingsFallback();
          const payload = {
            ...sanitizeSettingsPayload(ctx, localBaseline, ctx.memberUids),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          void setDoc(settingsRef, payload)
            .then(() => {
              onSettings(normalizeClinicSettings(localBaseline), { seededFromLocal: true });
            })
            .catch((err) => {
              try {
                handleFirestoreError(err, OperationType.CREATE, settingsPath);
              } catch (wrapped) {
                onError(wrapped);
              }
            })
            .finally(() => {
              seedingInProgress = false;
            });
        }
        return;
      }

      const data = snap.data() as Partial<ClinicSettings>;
      onSettings(normalizeClinicSettings(data), { seededFromLocal: false });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, settingsPath);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveClinicSettingsToCloud(
  ctx: CloudClinicContext,
  settings: ClinicSettings,
  memberUids: string[] = ctx.memberUids
): Promise<void> {
  const settingsPath = `clinics/${ctx.clinicId}/config/${CLINIC_SETTINGS_DOC_ID}`;
  const settingsRef = doc(db, 'clinics', ctx.clinicId, 'config', CLINIC_SETTINGS_DOC_ID);
  const fullPayload = sanitizeSettingsPayload(ctx, settings, memberUids);

  try {
    const existingSnap = await getDoc(settingsRef);
    if (!existingSnap.exists()) {
      if (ctx.role !== 'admin') return;
      await setDoc(settingsRef, {
        ...fullPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (ctx.role === 'admin') {
      await updateDoc(settingsRef, {
        clinicName: fullPayload.clinicName,
        doctorPin: fullPayload.doctorPin,
        providers: fullPayload.providers,
        assistants: fullPayload.assistants,
        supplyCloset: fullPayload.supplyCloset,
        rxLibrary: fullPayload.rxLibrary,
        visitMacros: fullPayload.visitMacros,
        memberUids: fullPayload.memberUids,
        updatedByUid: ctx.userUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(settingsRef, {
        visitMacros: fullPayload.visitMacros,
        updatedByUid: ctx.userUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, settingsPath);
  }
}

export function subscribeClinicMembers(
  ctx: CloudClinicContext,
  onMembers: (members: ClinicMemberRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const membersPath = `clinics/${ctx.clinicId}/members`;
  const canListAllMembers = ctx.isBootstrappedAdmin || ctx.userUid === ctx.ownerUid;
  const q = canListAllMembers
    ? query(
        collection(db, 'clinics', ctx.clinicId, 'members'),
        where('clinicOwnerUid', '==', ctx.ownerUid)
      )
    : query(
        collection(db, 'clinics', ctx.clinicId, 'members'),
        where('uid', '==', ctx.userUid)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: ClinicMemberRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          clinicId: String(data.clinicId ?? ctx.clinicId),
          clinicOwnerUid: String(data.clinicOwnerUid ?? ctx.ownerUid),
          email: String(data.email ?? ''),
          role: data.role === 'admin' ? 'admin' : 'staff',
          inviteId: typeof data.inviteId === 'string' ? data.inviteId : undefined,
        };
      });
      onMembers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, membersPath);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeClinicInvites(
  ctx: CloudClinicContext,
  onInvites: (invites: ClinicInviteRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const canListAllInvites = ctx.isBootstrappedAdmin || ctx.userUid === ctx.ownerUid;
  if (!canListAllInvites) {
    onInvites([]);
    return () => {};
  }

  const invitesPath = `clinics/${ctx.clinicId}/invites`;
  const q = query(
    collection(db, 'clinics', ctx.clinicId, 'invites'),
    where('clinicOwnerUid', '==', ctx.ownerUid)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: ClinicInviteRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          inviteId: String(data.inviteId ?? d.id),
          clinicId: String(data.clinicId ?? ctx.clinicId),
          clinicOwnerUid: String(data.clinicOwnerUid ?? ctx.ownerUid),
          email: String(data.email ?? ''),
          role: data.role === 'admin' ? 'admin' : 'staff',
          createdByUid: String(data.createdByUid ?? ''),
        };
      });
      onInvites(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, invitesPath);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function addClinicInvite(
  ctx: CloudClinicContext,
  email: string,
  role: 'admin' | 'staff' = 'staff'
): Promise<void> {
  const emailClean = email.trim().toLowerCase();
  if (!emailClean || !emailClean.includes('@')) {
    throw new Error('Enter a valid Google email address.');
  }
  const inviteId = `inv_${emailClean.replace(/[^a-z0-9]/g, '_').slice(0, 80)}`;
  const invitePath = `clinics/${ctx.clinicId}/invites/${inviteId}`;
  const inviteRef = doc(db, 'clinics', ctx.clinicId, 'invites', inviteId);

  try {
    const existingSnap = await getDoc(inviteRef);
    if (!existingSnap.exists()) {
      await setDoc(inviteRef, {
        inviteId,
        clinicId: ctx.clinicId,
        clinicOwnerUid: ctx.ownerUid,
        email: emailClean,
        role,
        createdByUid: ctx.userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(inviteRef, {
        role,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, invitePath);
  }
}

export async function removeClinicInvite(
  ctx: CloudClinicContext,
  inviteId: string
): Promise<void> {
  const invitePath = `clinics/${ctx.clinicId}/invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'clinics', ctx.clinicId, 'invites', inviteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, invitePath);
  }
}

const queueWriteChains = new Map<string, Promise<void>>();
const activeQueueWriteCounts = new Map<string, number>();

export function hasInFlightQueueWrite(queueId: string): boolean {
  return (activeQueueWriteCounts.get(queueId) ?? 0) > 0;
}

function enqueueQueueWrite(queueId: string, task: () => Promise<void>): Promise<void> {
  activeQueueWriteCounts.set(queueId, (activeQueueWriteCounts.get(queueId) ?? 0) + 1);
  const previous = queueWriteChains.get(queueId) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(task)
    .finally(() => {
      const remaining = (activeQueueWriteCounts.get(queueId) ?? 1) - 1;
      if (remaining <= 0) {
        activeQueueWriteCounts.delete(queueId);
      } else {
        activeQueueWriteCounts.set(queueId, remaining);
      }
      if (queueWriteChains.get(queueId) === next) {
        queueWriteChains.delete(queueId);
      }
    });
  queueWriteChains.set(queueId, next);
  return next;
}

export function subscribeClinicQueue(
  ctx: CloudClinicContext,
  onQueue: (items: DrQueueItem[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const queuePath = `clinics/${ctx.clinicId}/queue`;
  const useOwnerFilter = ctx.isBootstrappedAdmin || ctx.userUid === ctx.ownerUid;
  const q = useOwnerFilter
    ? query(
        collection(db, 'clinics', ctx.clinicId, 'queue'),
        where('ownerUid', '==', ctx.ownerUid)
      )
    : query(
        collection(db, 'clinics', ctx.clinicId, 'queue'),
        where('memberUids', 'array-contains', ctx.userUid)
      );

  return onSnapshot(
    q,
    (snap) => {
      // Skip local latency-compensated echoes so optimistic edits/cursor stay stable until server ack
      if (snap.metadata.hasPendingWrites) {
        return;
      }

      const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
      const items: DrQueueItem[] = [];

      snap.docs.forEach((d) => {
        const data = d.data();
        const createdAtMs =
          typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now();
        if (createdAtMs < twentyFourHoursAgo) return;

        items.push({
          id: String(data.id ?? d.id),
          operatoryId: String(data.operatoryId ?? 'Op 1'),
          assistantId: String(data.assistantId ?? 'ast-1'),
          assistantName: String(data.assistantName ?? 'Assistant'),
          assistantNumber: String(data.assistantNumber ?? ''),
          createdAt: createdAtMs,
          label: String(data.label ?? ''),
          provider: String(data.provider ?? ''),
          cdtCodes: Array.isArray(data.cdtCodes) ? data.cdtCodes : [],
          fullNote: String(data.fullNote ?? ''),
          claimNarrative: String(data.claimNarrative ?? ''),
          drExamAddendum: {
            ...createDefaultDrExamAddendum(),
            ...(data.drExamAddendum ?? {}),
          },
          drExamNotes: String(data.drExamNotes ?? ''),
          status: data.status === 'finalized' ? 'finalized' : 'pending_review',
          sessionSnapshot: data.sessionSnapshot,
          ...(data.aiAudit && typeof data.aiAudit === 'object'
            ? { aiAudit: data.aiAudit }
            : {}),
        });
      });

      items.sort((a, b) => b.createdAt - a.createdAt);
      onQueue(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, queuePath);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function patchQueueItemInCloud(
  ctx: CloudClinicContext,
  queueId: string,
  patch: Partial<DrQueueItem>,
  fallbackItem?: DrQueueItem,
  memberUids: string[] = ctx.memberUids
): Promise<void> {
  const itemPath = `clinics/${ctx.clinicId}/queue/${queueId}`;
  return enqueueQueueWrite(queueId, async () => {
    const itemRef = doc(db, 'clinics', ctx.clinicId, 'queue', queueId);
    const updateFields: Record<string, unknown> = {};

    if (typeof patch.operatoryId === 'string') {
      updateFields.operatoryId = (patch.operatoryId || 'Op 1').slice(0, 40);
    }
    if (typeof patch.assistantId === 'string') {
      updateFields.assistantId = (patch.assistantId || 'ast-1').slice(0, 80);
    }
    if (typeof patch.assistantName === 'string') {
      updateFields.assistantName = (patch.assistantName || 'Assistant').slice(0, 80);
    }
    if (typeof patch.assistantNumber === 'string') {
      updateFields.assistantNumber = patch.assistantNumber.slice(0, 40);
    }
    if (typeof patch.label === 'string') {
      updateFields.label = (patch.label || 'Patient Note').slice(0, 160);
    }
    if (typeof patch.provider === 'string') {
      updateFields.provider = (patch.provider || 'Dr. [Primary]').slice(0, 80);
    }
    if (Array.isArray(patch.cdtCodes)) {
      updateFields.cdtCodes = patch.cdtCodes
        .filter((c): c is string => typeof c === 'string')
        .slice(0, 20);
    }
    if (typeof patch.fullNote === 'string') {
      updateFields.fullNote = patch.fullNote.slice(0, 30000);
    }
    if (typeof patch.claimNarrative === 'string') {
      updateFields.claimNarrative = patch.claimNarrative.slice(0, 15000);
    }
    if (patch.sessionSnapshot !== undefined) {
      updateFields.sessionSnapshot = stripUndefinedDeep(patch.sessionSnapshot);
    }

    if (ctx.role === 'admin') {
      if (patch.drExamAddendum !== undefined) {
        updateFields.drExamAddendum = stripUndefinedDeep({
          ...createDefaultDrExamAddendum(),
          ...patch.drExamAddendum,
        });
      }
      if (typeof patch.drExamNotes === 'string') {
        updateFields.drExamNotes = patch.drExamNotes.slice(0, 8000);
      }
      if (patch.status === 'pending_review' || patch.status === 'finalized') {
        updateFields.status = patch.status;
      }
      if (patch.aiAudit !== undefined) {
        const sanitizedAudit = sanitizeAiAuditForCloud(patch.aiAudit);
        if (sanitizedAudit) {
          updateFields.aiAudit = sanitizedAudit;
        }
      }
    }

    if (Object.keys(updateFields).length === 0) return;

    try {
      await updateDoc(itemRef, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'not-found' && fallbackItem) {
        const payload = sanitizeQueueItemPayload(ctx, fallbackItem, memberUids);
        await setDoc(itemRef, {
          ...payload,
          status: 'pending_review',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, itemPath);
    }
  });
}

export async function upsertQueueItemToCloud(
  ctx: CloudClinicContext,
  item: DrQueueItem,
  memberUids: string[] = ctx.memberUids
): Promise<void> {
  const itemPath = `clinics/${ctx.clinicId}/queue/${item.id}`;
  const payload = sanitizeQueueItemPayload(ctx, item, memberUids);

  return enqueueQueueWrite(item.id, async () => {
    const itemRef = doc(db, 'clinics', ctx.clinicId, 'queue', item.id);
    try {
      const existingSnap = await getDoc(itemRef);
      if (!existingSnap.exists()) {
        await setDoc(itemRef, {
          ...payload,
          status: 'pending_review',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const existingData = existingSnap.data();
      if (ctx.role === 'admin') {
        await updateDoc(itemRef, {
          operatoryId: payload.operatoryId,
          assistantId: payload.assistantId,
          assistantName: payload.assistantName,
          assistantNumber: payload.assistantNumber,
          label: payload.label,
          provider: payload.provider,
          cdtCodes: payload.cdtCodes,
          fullNote: payload.fullNote,
          claimNarrative: payload.claimNarrative,
          drExamAddendum: payload.drExamAddendum,
          drExamNotes: payload.drExamNotes,
          status: payload.status,
          sessionSnapshot: payload.sessionSnapshot,
          ...(payload.aiAudit ? { aiAudit: payload.aiAudit } : {}),
          memberUids: payload.memberUids,
          updatedAt: serverTimestamp(),
        });
      } else if (existingData?.status === 'pending_review' && payload.status === 'pending_review') {
        await updateDoc(itemRef, {
          operatoryId: payload.operatoryId,
          assistantId: payload.assistantId,
          assistantName: payload.assistantName,
          assistantNumber: payload.assistantNumber,
          label: payload.label,
          provider: payload.provider,
          cdtCodes: payload.cdtCodes,
          fullNote: payload.fullNote,
          claimNarrative: payload.claimNarrative,
          sessionSnapshot: payload.sessionSnapshot,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, itemPath);
    }
  });
}

export async function syncQueueMembersForClinic(
  ctx: CloudClinicContext,
  memberUids: string[]
): Promise<void> {
  if (ctx.role !== 'admin') return;
  const deduped = Array.from(
    new Set([ctx.ownerUid, ctx.userUid, ...memberUids].filter(Boolean))
  ).slice(0, 25);
  try {
    const snap = await getDocs(
      query(
        collection(db, 'clinics', ctx.clinicId, 'queue'),
        where('ownerUid', '==', ctx.ownerUid)
      )
    );
    const updates: Promise<void>[] = [];
    snap.docs.forEach((d) => {
      const data = d.data();
      const existingUids: string[] = Array.isArray(data.memberUids) ? data.memberUids : [];
      const missingAny = deduped.some((uid) => !existingUids.includes(uid));
      if (missingAny) {
        updates.push(
          updateDoc(doc(db, 'clinics', ctx.clinicId, 'queue', d.id), {
            memberUids: deduped,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (updates.length > 0) {
      await Promise.allSettled(updates);
    }
  } catch (err) {
    console.warn('Queue member backfill skipped:', err);
  }
}

export async function deleteQueueItemFromCloud(
  ctx: CloudClinicContext,
  queueId: string
): Promise<void> {
  const itemPath = `clinics/${ctx.clinicId}/queue/${queueId}`;
  try {
    await deleteDoc(doc(db, 'clinics', ctx.clinicId, 'queue', queueId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, itemPath);
  }
}
