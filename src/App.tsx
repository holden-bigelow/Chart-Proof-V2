import { useEffect, useRef, useState } from 'react';
import {
  auth,
  googleProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  testConnection,
  type User,
} from './firebase';
import {
  addClinicInvite,
  deleteQueueItemFromCloud,
  hasInFlightQueueWrite,
  patchQueueItemInCloud,
  removeClinicInvite,
  resolveOrInitClinicForUser,
  saveClinicSettingsToCloud,
  subscribeClinicInvites,
  subscribeClinicMembers,
  subscribeClinicQueue,
  subscribeClinicSettings,
  syncQueueMembersForClinic,
  upsertQueueItemToCloud,
  type ClinicInviteRecord,
  type ClinicMemberRecord,
  type CloudClinicContext,
} from './services/clinicCloudService';
import {
  DEFAULT_VISIT_MACROS,
  applyVisitMacroToSession,
  createDefaultAssistantSession,
  createDefaultAssistantWorkspace,
  createDefaultDrExamAddendum,
} from './data/defaults';
import { storageService } from './services/storageService';
import type {
  ActiveTab,
  AssistantProfile,
  AssistantWorkspaceState,
  ClinicSettings,
  DrQueueItem,
  OperatorySession,
  VisitMacro,
} from './types/clinical';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileEdit,
  Lock,
  PenLine,
  Send,
} from 'lucide-react';
import {
  collectSuggestedCdtCodes,
  computeDefaultPresentsFor,
  deriveQuadrantsFromSession,
  evaluateGuardrails,
  formatAssistantSignature,
  generateClaimNarrative,
  generateClinicalNote,
  summarizeSessionShortLabel,
} from './utils/noteGenerator';
import { ClinicAccessGate } from './components/ClinicAccessGate';
import { TopNavBar } from './components/TopNavBar';
import { SessionToolbar } from './components/SessionToolbar';
import { PatientBaselineCard } from './components/PatientBaselineCard';
import { GlobalBlocksPanel } from './components/GlobalBlocksPanel';
import { ProcedureCart } from './components/ProcedureCart';
import { RightPreviewColumn } from './components/RightPreviewColumn';
import { DoctorPinModal } from './components/DoctorPinModal';
import { SupplyClosetModal } from './components/SupplyClosetModal';
import { DrQueueView } from './components/DrQueueView';
import { GuidedAutoNoteView } from './components/GuidedAutoNoteView';
import { NoteRemindersModal } from './components/NoteRemindersModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  evaluateRemindersTick,
  getActionablePendingNotes,
  isDoctorCreatedQueueItem,
  loadReminderSettings,
  saveReminderSettings,
  updateAppBadges,
  type ReminderSettings,
} from './services/reminderService';

function buildQueueLabel(session: OperatorySession): string {
  const summary =
    session.procedures.length > 0
      ? summarizeSessionShortLabel(session)
      : 'Consult / Shield';
  const assistantSig = formatAssistantSignature(
    session.assistantName,
    session.assistantNumber
  );
  return `${assistantSig} · ${summary}`;
}

function patchNextVisitInCustomNote(note: string, nextVisit: string): string {
  const cleanNv = nextVisit.trim();
  const hasNvLine = /^NV:.*$/m.test(note);
  if (!cleanNv) {
    if (!hasNvLine) return note;
    return note.replace(/^NV:.*(?:\r?\n)?/m, '').replace(/\n{3,}/g, '\n\n');
  }
  const replacementLine = `NV: ${cleanNv}`;
  if (hasNvLine) {
    return note.replace(/^NV:.*$/m, replacementLine);
  }
  if (/^PROVIDER:/m.test(note)) {
    return note.replace(/^PROVIDER:/m, `${replacementLine}\nPROVIDER:`);
  }
  return `${note.trimEnd()}\n${replacementLine}`;
}

function patchStaffFooterInCustomNote(
  note: string,
  provider: string,
  assistantDisplay: string,
  _operatoryId?: string
): string {
  const replacementUpper = `PROVIDER: ${provider} | ASSISTANT: ${assistantDisplay}`;
  if (/^PROVIDER:.*$/m.test(note)) {
    return note.replace(/^PROVIDER:.*$/m, replacementUpper);
  }
  if (/^Provider:.*$/m.test(note)) {
    return note.replace(
      /^Provider:.*$/m,
      `Provider: ${provider} | Assistant: ${assistantDisplay}`
    );
  }
  return note;
}

function resolveUpdatedProvider(
  currentProvider: string,
  oldProviders: string[],
  nextProviders: string[],
  isEmptyFreshSlot = false
): string {
  if (!nextProviders || nextProviders.length === 0) return currentProvider;
  if (isEmptyFreshSlot || currentProvider === 'Dr. [Primary]') {
    return nextProviders[0];
  }
  if (!nextProviders.includes(currentProvider)) {
    const oldIdx = oldProviders.indexOf(currentProvider);
    if (oldIdx >= 0 && nextProviders[oldIdx]) {
      return nextProviders[oldIdx];
    }
    return nextProviders[0];
  }
  return currentProvider;
}

const ANESTHESIA_DEFAULT_ON_CATEGORIES = new Set([
  'crown_bridge',
  'direct_restorative',
  'endodontics',
  'surgical_grafting',
  'implants',
]);

export default function App() {
  const [settings, setSettings] = useState<ClinicSettings>(() =>
    storageService.loadSettings()
  );
  const [initialAuth] = useState(() => storageService.loadAuthSession());
  const [clinicUnlocked, setClinicUnlocked] = useState<boolean>(initialAuth.unlocked);
  const [isDoctorAdmin, setIsDoctorAdmin] = useState<boolean>(
    initialAuth.unlocked && initialAuth.role === 'doctor'
  );
  const [loggedInAssistantId, setLoggedInAssistantId] = useState<string>(
    () => initialAuth.assistantId ?? settings.assistants[0]?.id ?? 'ast-1'
  );
  const [showPinModal, setShowPinModal] = useState(false);
  const [showSupplyModal, setShowSupplyModal] = useState(false);
  const [showRemindersModal, setShowRemindersModal] = useState(false);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() =>
    loadReminderSettings()
  );

  const [initialData] = useState(() =>
    storageService.loadAssistantWorkspaces(settings)
  );
  const [workspaces, setWorkspaces] = useState<
    Record<string, AssistantWorkspaceState>
  >(initialData.workspaces);
  const [drQueue, setDrQueue] = useState<DrQueueItem[]>(() =>
    storageService.loadDrQueue()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    initialAuth.role === 'doctor' ? 'Dr. Queue' : 'builder'
  );

  // Back-and-forth editing state for a queued item from Dr. Queue
  const [editingQueueItemId, setEditingQueueItemId] = useState<string | null>(null);
  const [queueEditDraft, setQueueEditDraft] = useState<OperatorySession | null>(null);
  const [showGuidedDraft, setShowGuidedDraft] = useState(false);
  const [mobileBuilderPane, setMobileBuilderPane] = useState<'inputs' | 'preview'>('inputs');

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudContext, setCloudContext] = useState<CloudClinicContext | null>(null);
  const [cloudMembers, setCloudMembers] = useState<ClinicMemberRecord[]>([]);
  const [cloudInvites, setCloudInvites] = useState<ClinicInviteRecord[]>([]);
  const [cloudSyncing, setCloudSyncing] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const drQueueRef = useRef(drQueue);
  drQueueRef.current = drQueue;
  const memberUidsRef = useRef<string[]>([]);

  const [toastMessage, setToastMessage] = useState<string | null>(
    initialData.purgedCount > 0
      ? `Auto-purged ${initialData.purgedCount} stale draft(s) older than 24 hours.`
      : null
  );

  useEffect(() => {
    storageService.saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    storageService.saveAssistantWorkspaces(workspaces);
  }, [workspaces]);

  useEffect(() => {
    storageService.saveDrQueue(drQueue);
  }, [drQueue]);

  const localQueueProtectRef = useRef<
    Map<
      string,
      {
        fullNote?: string;
        fullNoteUntil: number;
        status?: DrQueueItem['status'];
        statusUntil: number;
        aiAudit?: DrQueueItem['aiAudit'];
        aiAuditUntil: number;
      }
    >
  >(new Map());

  const recordQueueLocalProtection = (id: string, patch: Partial<DrQueueItem>) => {
    const now = Date.now();
    const prevGuard = localQueueProtectRef.current.get(id) ?? {
      fullNoteUntil: 0,
      statusUntil: 0,
      aiAuditUntil: 0,
    };
    localQueueProtectRef.current.set(id, {
      ...prevGuard,
      ...(typeof patch.fullNote === 'string'
        ? { fullNote: patch.fullNote, fullNoteUntil: now + 8000 }
        : {}),
      ...(patch.status !== undefined
        ? { status: patch.status, statusUntil: now + 8000 }
        : {}),
      ...(patch.aiAudit !== undefined
        ? { aiAudit: patch.aiAudit, aiAuditUntil: now + 8000 }
        : {}),
    });
  };

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const actionablePendingNotes = getActionablePendingNotes(
    drQueue,
    reminderSettings.ignoreDoctorCreated
  );
  const ignoredDoctorPendingCount = drQueue.filter(
    (item) => item.status === 'pending_review' && isDoctorCreatedQueueItem(item)
  ).length;

  useEffect(() => {
    updateAppBadges(reminderSettings.enabled ? actionablePendingNotes.length : 0);
  }, [actionablePendingNotes.length, reminderSettings.enabled]);

  useEffect(() => {
    const isDoctorDevice = isDoctorAdmin || cloudContext?.role === 'admin';
    if (!isDoctorDevice || !reminderSettings.enabled) return;

    const runCheck = () => {
      void evaluateRemindersTick(drQueueRef.current, reminderSettings, true).then(
        (triggered) => {
          if (triggered) {
            setToastMessage(`${triggered.title} — ${triggered.body}`);
          }
        }
      );
    };

    runCheck();
    const timer = window.setInterval(runCheck, 60_000);
    return () => window.clearInterval(timer);
  }, [isDoctorAdmin, cloudContext?.role, reminderSettings, drQueue.length]);

  const [showOptionalBlocksWhenEmpty, setShowOptionalBlocksWhenEmpty] = useState(false);
  const [confirmBottomSend, setConfirmBottomSend] = useState(false);

  const applySyncedSettingsLocally = (synced: ClinicSettings) => {
    const prevProviders = settingsRef.current.providers;
    setSettings(synced);
    setWorkspaces((prev) => {
      const next = { ...prev };
      for (const ast of synced.assistants) {
        if (!next[ast.id]) {
          next[ast.id] = createDefaultAssistantWorkspace(ast, synced);
        } else {
          next[ast.id] = {
            ...next[ast.id],
            slots: next[ast.id].slots.map((slot) => {
              const matchedAst =
                synced.assistants.find((a) => a.id === slot.session.assistantId) ?? ast;
              const isFreshEmpty =
                slot.session.procedures.length === 0 && !slot.session.customNoteOverride;
              const nextProvider = resolveUpdatedProvider(
                slot.session.provider,
                prevProviders,
                synced.providers,
                isFreshEmpty
              );
              const nextAstId = matchedAst.id;
              const nextAstName = matchedAst.name;
              const nextAstNum = matchedAst.number;
              const changed =
                nextProvider !== slot.session.provider ||
                nextAstId !== slot.session.assistantId ||
                nextAstName !== slot.session.assistantName ||
                nextAstNum !== slot.session.assistantNumber;
              if (!changed) return slot;
              const astDisplay = formatAssistantSignature(nextAstName, nextAstNum);
              return {
                ...slot,
                session: {
                  ...slot.session,
                  assistantId: nextAstId,
                  assistantName: nextAstName,
                  assistantNumber: nextAstNum,
                  provider: nextProvider,
                  ...(typeof slot.session.customNoteOverride === 'string' &&
                  slot.session.customNoteOverride.trim().length > 0
                    ? {
                        customNoteOverride: patchStaffFooterInCustomNote(
                          slot.session.customNoteOverride,
                          nextProvider,
                          astDisplay,
                          slot.session.operatoryId
                        ),
                      }
                    : {}),
                },
              };
            }),
          };
        }
      }
      return next;
    });
    setDrQueue((prev) =>
      prev.map((item) => {
        if (item.status !== 'pending_review') return item;
        const matchedAst = synced.assistants.find((a) => a.id === item.assistantId);
        if (!matchedAst) return item;
        if (
          matchedAst.name === item.assistantName &&
          matchedAst.number === item.assistantNumber
        ) {
          return item;
        }
        const astDisplay = formatAssistantSignature(matchedAst.name, matchedAst.number);
        return {
          ...item,
          assistantName: matchedAst.name,
          assistantNumber: matchedAst.number,
          fullNote: patchStaffFooterInCustomNote(
            item.fullNote,
            item.provider,
            astDisplay,
            item.operatoryId
          ),
          sessionSnapshot: {
            ...item.sessionSnapshot,
            assistantName: matchedAst.name,
            assistantNumber: matchedAst.number,
          },
        };
      })
    );
    setLoggedInAssistantId((prevId) =>
      synced.assistants.some((a) => a.id === prevId)
        ? prevId
        : synced.assistants[0]?.id ?? 'ast-1'
    );
  };

  useEffect(() => {
    let active = true;
    const unsubs: (() => void)[] = [];

    const authUnsub = onAuthStateChanged(auth, async (user) => {
      while (unsubs.length > 0) {
        unsubs.pop()?.();
      }

      if (!user) {
        if (!active) return;
        setCloudUser(null);
        setCloudContext(null);
        setCloudMembers([]);
        setCloudInvites([]);
        memberUidsRef.current = [];
        setCloudSyncing(false);
        setCloudError(null);
        return;
      }

      if (!active) return;
      setCloudUser(user);
      setCloudSyncing(true);
      setCloudError(null);
      void testConnection();

      try {
        const ctx = await resolveOrInitClinicForUser(user);
        if (!active) return;
        setCloudContext(ctx);
        memberUidsRef.current = ctx.memberUids;

        const handleSubError = (err: unknown) => {
          const msg =
            err instanceof Error ? err.message : 'Cloud sync encountered an error.';
          setCloudError('Cloud sync error. Check permissions or network connection.');
          setToastMessage('Cloud sync error — changes remain saved locally.');
          console.error(msg);
        };

        unsubs.push(
          subscribeClinicMembers(
            ctx,
            (members) => {
              setCloudMembers(members);
              const uids = Array.from(
                new Set([ctx.ownerUid, ctx.userUid, ...members.map((m) => m.uid)])
              );
              memberUidsRef.current = uids;
              setCloudContext((prev) => (prev ? { ...prev, memberUids: uids } : prev));
              if (ctx.role === 'admin') {
                void syncQueueMembersForClinic(ctx, uids);
              }
            },
            handleSubError
          )
        );

        unsubs.push(
          subscribeClinicInvites(
            ctx,
            (invites) => setCloudInvites(invites),
            handleSubError
          )
        );

        unsubs.push(
          subscribeClinicSettings(
            ctx,
            () => settingsRef.current,
            (cloudSettings, meta) => {
              applySyncedSettingsLocally(cloudSettings);
              setCloudSyncing(false);
              if (meta.seededFromLocal) {
                setToastMessage('Uploaded clinic Supply Closet & Settings to Cloud Sync.');
              }
            },
            handleSubError
          )
        );

        let initialQueueSynced = false;
        unsubs.push(
          subscribeClinicQueue(
            ctx,
            (cloudItems) => {
              if (!initialQueueSynced) {
                initialQueueSynced = true;
                const cloudIds = new Set(cloudItems.map((i) => i.id));
                const localPendingToUpload = drQueueRef.current.filter(
                  (localItem) =>
                    !cloudIds.has(localItem.id) && localItem.status === 'pending_review'
                );
                if (localPendingToUpload.length > 0) {
                  localPendingToUpload.forEach((item) => {
                    void upsertQueueItemToCloud(ctx, item, memberUidsRef.current).catch(
                      (err) => console.error('Failed initial queue upload:', err)
                    );
                  });
                }
              }
              setDrQueue((prev) => {
                const prevById = new Map(prev.map((q) => [q.id, q]));
                const now = Date.now();
                return cloudItems.map((cloudItem) => {
                  const localItem = prevById.get(cloudItem.id);
                  const guard = localQueueProtectRef.current.get(cloudItem.id);
                  const writeActive = hasInFlightQueueWrite(cloudItem.id);
                  if (!localItem || (!guard && !writeActive)) {
                    return cloudItem;
                  }
                  const keepFullNote =
                    guard?.fullNote !== undefined &&
                    (writeActive || now < guard.fullNoteUntil) &&
                    cloudItem.fullNote !== guard.fullNote;
                  const keepStatus =
                    guard?.status !== undefined &&
                    (writeActive || now < guard.statusUntil) &&
                    cloudItem.status !== guard.status;
                  const keepAiAudit =
                    guard?.aiAudit !== undefined &&
                    (writeActive || now < guard.aiAuditUntil) &&
                    cloudItem.aiAudit?.updatedAt !== guard.aiAudit?.updatedAt;

                  if (!keepFullNote && !keepStatus && !keepAiAudit) {
                    return cloudItem;
                  }
                  return {
                    ...cloudItem,
                    ...(keepFullNote ? { fullNote: localItem.fullNote } : {}),
                    ...(keepStatus ? { status: localItem.status } : {}),
                    ...(keepAiAudit ? { aiAudit: localItem.aiAudit } : {}),
                  };
                });
              });
              setCloudSyncing(false);
            },
            handleSubError
          )
        );
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Failed to connect to clinic cloud.';
        setCloudError(msg);
        setCloudSyncing(false);
      }
    });

    return () => {
      active = false;
      authUnsub();
      while (unsubs.length > 0) {
        unsubs.pop()?.();
      }
    };
  }, []);

  const handleSignInGoogle = async () => {
    setCloudError(null);
    setCloudSyncing(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setToastMessage('Signed in with Google — Clinic Cloud Sync enabled.');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const rawMsg = err instanceof Error ? err.message : '';
      let msg = 'Could not complete Google sign-in.';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        rawMsg.includes('popup-closed-by-user')
      ) {
        msg = 'Google sign-in was cancelled.';
      } else if (
        code === 'auth/popup-blocked' ||
        rawMsg.includes('popup-blocked')
      ) {
        msg = 'Popups were blocked by your browser. Allow popups for this site and try again.';
      } else if (
        code === 'auth/unauthorized-domain' ||
        rawMsg.includes('unauthorized-domain')
      ) {
        msg =
          'This URL is not authorized in Firebase Auth yet. Complete Firebase setup for this applet or add this domain in Firebase Console -> Authentication -> Settings -> Authorized domains.';
      } else if (code) {
        msg = `Google sign-in failed (${code}).`;
      }
      setCloudError(msg);
      setCloudSyncing(false);
    }
  };

  const handleSignOutGoogle = async () => {
    try {
      await signOut(auth);
      setToastMessage('Signed out of Google Cloud Sync.');
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const syncSettingsToCloud = (nextSettings: ClinicSettings) => {
    if (!cloudContext) return;
    void saveClinicSettingsToCloud(
      cloudContext,
      nextSettings,
      memberUidsRef.current
    ).catch((err) => {
      console.error('Cloud settings sync failed:', err);
      setToastMessage('Saved locally, but cloud sync failed. Check Google account role.');
    });
  };

  const syncQueueItemToCloud = (item: DrQueueItem) => {
    if (!cloudContext) return;
    void upsertQueueItemToCloud(cloudContext, item, memberUidsRef.current).catch((err) => {
      console.error('Cloud queue sync failed:', err);
      setToastMessage('Updated locally, but Dr Review cloud sync failed.');
    });
  };

  const patchQueueItemCloud = (
    id: string,
    patch: Partial<DrQueueItem>,
    fallbackItem?: DrQueueItem
  ) => {
    if (!cloudContext) return;
    void patchQueueItemInCloud(
      cloudContext,
      id,
      patch,
      fallbackItem,
      memberUidsRef.current
    ).catch((err) => {
      console.error('Cloud queue patch failed:', err);
      setToastMessage('Updated locally, but Dr Review cloud sync failed.');
    });
  };

  const removeQueueItemInCloud = (queueId: string) => {
    if (!cloudContext) return;
    void deleteQueueItemFromCloud(cloudContext, queueId).catch((err) => {
      console.error('Cloud queue delete failed:', err);
      setToastMessage('Removed locally, but Dr Review cloud delete failed.');
    });
  };

  if (!clinicUnlocked) {
    return (
      <>
        <ClinicAccessGate
          expectedDoctorPin={settings.doctorPin}
          assistants={settings.assistants}
          pendingAssistantCount={actionablePendingNotes.length}
          cloudUserEmail={cloudUser?.email ?? null}
          cloudSyncing={cloudSyncing}
          cloudError={cloudError}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onUnlockAssistant={(assistantId) => {
            storageService.saveAuthSession({
              unlocked: true,
              role: 'assistant',
              assistantId,
            });
            setLoggedInAssistantId(assistantId);
            setClinicUnlocked(true);
            setIsDoctorAdmin(false);
            setActiveTab('builder');
          }}
          onUnlockDoctor={() => {
            storageService.saveAuthSession({
              unlocked: true,
              role: 'doctor',
              assistantId: null,
            });
            setClinicUnlocked(true);
            setIsDoctorAdmin(true);
            setActiveTab(drQueue.length > 0 ? 'Dr. Queue' : 'builder');
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const fallbackAssistant = settings.assistants[0];
  const currentAssistant =
    settings.assistants.find((a) => a.id === loggedInAssistantId) ?? fallbackAssistant;

  const isEditingQueueItem = Boolean(editingQueueItemId && queueEditDraft);
  const currentWorkspace =
    workspaces[currentAssistant.id] ??
    createDefaultAssistantWorkspace(currentAssistant, settings);
  const activeSlot =
    currentWorkspace.slots.find((s) => s.slotId === currentWorkspace.activeSlotId) ??
    currentWorkspace.slots[0];
  const activeSession: OperatorySession =
    isEditingQueueItem && queueEditDraft ? queueEditDraft : activeSlot.session;

  const updateCurrentSession = (
    updater: (prev: OperatorySession) => OperatorySession
  ) => {
    if (isEditingQueueItem && queueEditDraft) {
      setQueueEditDraft((prev) =>
        prev ? { ...updater(prev), updatedAt: Date.now() } : prev
      );
      return;
    }

    setWorkspaces((prev) => {
      const ws =
        prev[currentAssistant.id] ??
        createDefaultAssistantWorkspace(currentAssistant, settings);
      const targetSlotId =
        ws.slots.some((s) => s.slotId === ws.activeSlotId)
          ? ws.activeSlotId
          : ws.slots[0].slotId;
      return {
        ...prev,
        [currentAssistant.id]: {
          ...ws,
          activeSlotId: targetSlotId,
          slots: ws.slots.map((slot) =>
            slot.slotId === targetSlotId
              ? {
                  ...slot,
                  session: {
                    ...updater(slot.session),
                    updatedAt: Date.now(),
                  },
                }
              : slot
          ),
        },
      };
    });
  };

  const areSideSetsEqual = (a: string[], b: string[]) => {
    const sa = Array.from(new Set(a)).sort();
    const sb = Array.from(new Set(b)).sort();
    if (sa.length !== sb.length) return false;
    return sa.every((val, i) => val === sb[i]);
  };

  const updateStructuredSession = (
    updater: (prev: OperatorySession) => OperatorySession
  ) => {
    updateCurrentSession((prev) => {
      const next = updater(prev);
      const prevSides = prev.anesthesia.sides ?? [];
      const nextSides = next.anesthesia.sides ?? [];
      const sidesEditedDirectly = !areSideSetsEqual(prevSides, nextSides);
      const prevQuads = deriveQuadrantsFromSession(prev);
      const nextQuads = deriveQuadrantsFromSession(next);

      let syncedAnesthesia = next.anesthesia;
      if (!sidesEditedDirectly) {
        const wasEmptyOrAuto =
          prevSides.length === 0 || areSideSetsEqual(prevSides, prevQuads);
        if (!areSideSetsEqual(prevQuads, nextQuads) && wasEmptyOrAuto) {
          syncedAnesthesia = {
            ...syncedAnesthesia,
            sides: nextQuads,
          };
        } else if (
          !prev.anesthesia.enabled &&
          next.anesthesia.enabled &&
          nextSides.length === 0 &&
          nextQuads.length > 0
        ) {
          syncedAnesthesia = {
            ...syncedAnesthesia,
            sides: nextQuads,
          };
        }
      }

      const hasCustomOverride =
        typeof prev.customNoteOverride === 'string' &&
        prev.customNoteOverride.trim().length > 0;
      return {
        ...next,
        anesthesia: syncedAnesthesia,
        customNoteStale: hasCustomOverride ? true : false,
      };
    });
  };

  const handleSelectSlot = (slotId: string) => {
    setConfirmBottomSend(false);
    setWorkspaces((prev) => {
      const ws =
        prev[currentAssistant.id] ??
        createDefaultAssistantWorkspace(currentAssistant, settings);
      if (!ws.slots.some((s) => s.slotId === slotId)) return prev;
      return {
        ...prev,
        [currentAssistant.id]: {
          ...ws,
          activeSlotId: slotId,
        },
      };
    });
  };

  const handleAddPatientSlot = () => {
    setConfirmBottomSend(false);
    setWorkspaces((prev) => {
      const ws =
        prev[currentAssistant.id] ??
        createDefaultAssistantWorkspace(currentAssistant, settings);
      if (ws.slots.length >= 6) return prev;
      const usedNums = new Set(
        ws.slots.map((s) => {
          const m = /^Pt\s+(\d+)$/i.exec(s.slotLabel);
          return m ? Number(m[1]) : 0;
        })
      );
      let nextNum = 1;
      while (usedNums.has(nextNum) && nextNum <= 6) {
        nextNum += 1;
      }
      const newSlotId = `pt-${Date.now()}`;
      const newSlot = {
        slotId: newSlotId,
        slotLabel: `Pt ${nextNum}`,
        session: createDefaultAssistantSession(currentAssistant, settings),
      };
      return {
        ...prev,
        [currentAssistant.id]: {
          activeSlotId: newSlotId,
          slots: [...ws.slots, newSlot],
        },
      };
    });
  };

  const handleClosePatientSlot = (slotId: string) => {
    setWorkspaces((prev) => {
      const ws =
        prev[currentAssistant.id] ??
        createDefaultAssistantWorkspace(currentAssistant, settings);
      if (ws.slots.length <= 1) return prev;
      const remaining = ws.slots.filter((s) => s.slotId !== slotId);
      const nextActive =
        ws.activeSlotId === slotId ? remaining[0].slotId : ws.activeSlotId;
      return {
        ...prev,
        [currentAssistant.id]: {
          activeSlotId: nextActive,
          slots: remaining,
        },
      };
    });
  };

  const handleApplyMacro = (macro: VisitMacro) => {
    updateCurrentSession((prev) => ({
      ...applyVisitMacroToSession(prev, macro, settings.supplyCloset),
      customNoteStale: false,
    }));
    setToastMessage(`Applied template: ${macro.name}.`);
  };

  const handleSaveCurrentAsMacro = (name: string) => {
    const primary = activeSession.procedures[0];
    if (!primary) return;

    const newMacro: VisitMacro = {
      id: `macro-custom-${Date.now()}`,
      name,
      description: summarizeSessionShortLabel(activeSession),
      category: primary.category,
      anesthesiaEnabled: activeSession.anesthesia.enabled,
      primaryAnesthetic: activeSession.anesthesia.primaryAnesthetic,
      primaryCarpules: activeSession.anesthesia.primaryCarpules,
      routes: [...activeSession.anesthesia.routes],
      isCustom: true,
    };

    if (primary.crownBridge) {
      newMacro.coreBuildupEnabled = primary.crownBridge.coreBuildupEnabled;
      newMacro.coreBuildupIndication = primary.crownBridge.coreBuildupIndication;
    } else if (primary.directRestorative) {
      newMacro.defaultSurfaces = [...primary.directRestorative.surfaces];
      newMacro.defaultDiagnosis = primary.directRestorative.diagnosis || undefined;
      newMacro.flowableLiner = primary.directRestorative.flowableLiner;
      newMacro.wedgeAndRingVerified = primary.directRestorative.wedgeAndRingVerified;
      newMacro.compositeCount = Math.max(
        1,
        primary.directRestorative.compositeLayers?.length ?? 1
      );
    } else if (primary.surgicalGrafting) {
      newMacro.boneGraftEnabled = primary.surgicalGrafting.boneGraftEnabled;
      newMacro.membraneEnabled = primary.surgicalGrafting.membraneEnabled;
    } else if (primary.exams) {
      newMacro.examSubtype = primary.exams.subtype;
    }

    const nextSettings: ClinicSettings = {
      ...settings,
      visitMacros: [...(settings.visitMacros ?? DEFAULT_VISIT_MACROS), newMacro],
    };
    setSettings(nextSettings);
    syncSettingsToCloud(nextSettings);
    setToastMessage(`Saved template "${name}".`);
  };

  const handleDeleteCustomMacro = (macroId: string) => {
    const nextSettings: ClinicSettings = {
      ...settings,
      visitMacros: (settings.visitMacros ?? DEFAULT_VISIT_MACROS).filter(
        (m) => m.id !== macroId
      ),
    };
    setSettings(nextSettings);
    syncSettingsToCloud(nextSettings);
    setToastMessage('Removed custom template.');
  };

  const handleResetPage = (assistantId: string = currentAssistant.id) => {
    const ast =
      settings.assistants.find((a) => a.id === assistantId) ?? currentAssistant;
    if (isEditingQueueItem) {
      setQueueEditDraft(createDefaultAssistantSession(ast, settings));
      setToastMessage('Queued note draft reset.');
      return;
    }
    setWorkspaces((prev) => {
      const ws =
        prev[ast.id] ?? createDefaultAssistantWorkspace(ast, settings);
      const targetSlotId =
        ws.slots.some((s) => s.slotId === ws.activeSlotId)
          ? ws.activeSlotId
          : ws.slots[0].slotId;
      return {
        ...prev,
        [ast.id]: {
          ...ws,
          slots: ws.slots.map((slot) =>
            slot.slotId === targetSlotId
              ? { ...slot, session: createDefaultAssistantSession(ast, settings) }
              : slot
          ),
        },
      };
    });
    setToastMessage(`${activeSlot.slotLabel} cleared and ready for next patient.`);
  };

  const getEffectiveNote = (session: OperatorySession): string =>
    typeof session.customNoteOverride === 'string'
      ? session.customNoteOverride
      : generateClinicalNote(session, settings);

  const handleSendToDrQueue = () => {
    const cdtCodes = collectSuggestedCdtCodes(activeSession).map((c) => c.code);
    const fullNote = getEffectiveNote(activeSession);
    const claimNarrative = generateClaimNarrative(activeSession, settings);
    const snapshotWithCreator: OperatorySession = {
      ...activeSession,
      createdByRole: isDoctorAdmin ? 'doctor' : 'assistant',
    };

    const newItem: DrQueueItem = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      operatoryId: activeSession.operatoryId,
      assistantId: activeSession.assistantId,
      assistantName: activeSession.assistantName,
      assistantNumber: activeSession.assistantNumber,
      createdAt: Date.now(),
      label: buildQueueLabel(activeSession),
      provider: activeSession.provider,
      cdtCodes,
      fullNote,
      claimNarrative,
      drExamAddendum: createDefaultDrExamAddendum(),
      drExamNotes: '',
      status: 'pending_review',
      sessionSnapshot: snapshotWithCreator,
    };

    setDrQueue((prev) => [newItem, ...prev]);
    syncQueueItemToCloud(newItem);
    setWorkspaces((prev) => {
      const ws =
        prev[currentAssistant.id] ??
        createDefaultAssistantWorkspace(currentAssistant, settings);
      if (ws.slots.length > 1) {
        const remaining = ws.slots.filter((s) => s.slotId !== activeSlot.slotId);
        return {
          ...prev,
          [currentAssistant.id]: {
            activeSlotId: remaining[0].slotId,
            slots: remaining,
          },
        };
      }
      return {
        ...prev,
        [currentAssistant.id]: {
          activeSlotId: ws.slots[0].slotId,
          slots: [
            {
              ...ws.slots[0],
              session: createDefaultAssistantSession(currentAssistant, settings),
            },
          ],
        },
      };
    });
    setMobileBuilderPane('inputs');
    setToastMessage(
      `Sent ${newItem.label} (${activeSlot.slotLabel}) to Dr Review.`
    );
  };

  const handleSendGuidedNoteToQueue = (payload: {
    label: string;
    provider: string;
    assistant: AssistantProfile;
    note: string;
  }) => {
    const baseSnapshot = createDefaultAssistantSession(payload.assistant, settings);
    baseSnapshot.provider = payload.provider;
    baseSnapshot.customNoteOverride = payload.note;
    baseSnapshot.createdByRole = isDoctorAdmin ? 'doctor' : 'assistant';

    const newItem: DrQueueItem = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      operatoryId: 'Free-Text Draft',
      assistantId: payload.assistant.id,
      assistantName: payload.assistant.name,
      assistantNumber: payload.assistant.number,
      createdAt: Date.now(),
      label: payload.label,
      provider: payload.provider,
      cdtCodes: [],
      fullNote: payload.note,
      claimNarrative: '',
      drExamAddendum: createDefaultDrExamAddendum(),
      drExamNotes: '',
      status: 'pending_review',
      sessionSnapshot: baseSnapshot,
    };

    setDrQueue((prev) => [newItem, ...prev]);
    syncQueueItemToCloud(newItem);
    setToastMessage(`Sent Free-Text Draft to Dr Review.`);
  };

  const handleEditQueueItemInBuilder = (item: DrQueueItem) => {
    setEditingQueueItemId(item.id);
    const matchedAst = settings.assistants.find((a) => a.id === item.assistantId);
    const syncedSnapshot: OperatorySession = matchedAst
      ? {
          ...item.sessionSnapshot,
          assistantId: matchedAst.id,
          assistantName: matchedAst.name,
          assistantNumber: matchedAst.number,
        }
      : item.sessionSnapshot;
    const isFreeTextQueue =
      item.operatoryId === 'Guided Auto-Note' || item.operatoryId === 'Free-Text Draft';
    const generated = generateClinicalNote(syncedSnapshot, settings);
    const normalizeFooter = (text: string) =>
      text.replace(/\s*\|\s*(?:ROOM|Op):[^\r\n]*/gi, '').trim();
    const hasCustomText =
      isFreeTextQueue || normalizeFooter(item.fullNote) !== normalizeFooter(generated);

    setQueueEditDraft({
      ...syncedSnapshot,
      customNoteOverride: hasCustomText ? item.fullNote : null,
      customNoteStale: false,
      updatedAt: Date.now(),
    });
    const targetAssistantId =
      matchedAst?.id ?? settings.assistants[0]?.id ?? loggedInAssistantId;
    setLoggedInAssistantId(targetAssistantId);
    setActiveTab('builder');
  };

  const handleSaveAndReturnToQueue = () => {
    if (!editingQueueItemId || !queueEditDraft) return;
    const existingTarget = drQueue.find((q) => q.id === editingQueueItemId);
    const isFreeTextQueue =
      existingTarget?.operatoryId === 'Guided Auto-Note' ||
      existingTarget?.operatoryId === 'Free-Text Draft';

    const shouldRegenerateFromClicks =
      !isFreeTextQueue &&
      (Boolean(queueEditDraft.customNoteStale) ||
        typeof queueEditDraft.customNoteOverride !== 'string');

    const cleanedSnapshot: OperatorySession = shouldRegenerateFromClicks
      ? {
          ...queueEditDraft,
          customNoteOverride: null,
          customNoteStale: false,
          updatedAt: Date.now(),
        }
      : {
          ...queueEditDraft,
          updatedAt: Date.now(),
        };

    const cdtCodes = collectSuggestedCdtCodes(cleanedSnapshot).map((c) => c.code);
    const fullNote = shouldRegenerateFromClicks
      ? generateClinicalNote(cleanedSnapshot, settings)
      : getEffectiveNote(cleanedSnapshot);
    const claimNarrative = generateClaimNarrative(cleanedSnapshot, settings);

    const updatedItem: DrQueueItem | null = existingTarget
      ? {
          ...existingTarget,
          operatoryId: cleanedSnapshot.operatoryId,
          assistantId: cleanedSnapshot.assistantId,
          assistantName: cleanedSnapshot.assistantName,
          assistantNumber: cleanedSnapshot.assistantNumber,
          provider: cleanedSnapshot.provider,
          label: buildQueueLabel(cleanedSnapshot),
          cdtCodes,
          fullNote,
          claimNarrative,
          sessionSnapshot: cleanedSnapshot,
        }
      : null;

    setDrQueue((prev) =>
      prev.map((q) => (q.id === editingQueueItemId && updatedItem ? updatedItem : q))
    );
    if (updatedItem) {
      recordQueueLocalProtection(updatedItem.id, { fullNote: updatedItem.fullNote });
      syncQueueItemToCloud(updatedItem);
    }

    setEditingQueueItemId(null);
    setQueueEditDraft(null);
    setActiveTab('Dr. Queue');
    setToastMessage('Updated chart and returned to Dr Review.');
  };

  const handleCancelQueueEdit = () => {
    setEditingQueueItemId(null);
    setQueueEditDraft(null);
    setActiveTab('Dr. Queue');
  };

  const handleSaveSettings = (updated: ClinicSettings) => {
    const oldProviders = settings.providers;
    setSettings(updated);
    setWorkspaces((prev) => {
      const next = { ...prev };
      for (const ast of updated.assistants) {
        if (!next[ast.id]) {
          next[ast.id] = createDefaultAssistantWorkspace(ast, updated);
        } else {
          next[ast.id] = {
            ...next[ast.id],
            slots: next[ast.id].slots.map((slot) => {
              const matchedAst =
                updated.assistants.find((a) => a.id === slot.session.assistantId) ?? ast;
              const nextAstId = matchedAst.id;
              const nextAstName = matchedAst.name;
              const nextAstNum = matchedAst.number;
              const isFreshEmpty =
                slot.session.procedures.length === 0 && !slot.session.customNoteOverride;
              const nextProvider = resolveUpdatedProvider(
                slot.session.provider,
                oldProviders,
                updated.providers,
                isFreshEmpty
              );
              const astDisplay = formatAssistantSignature(nextAstName, nextAstNum);
              return {
                ...slot,
                session: {
                  ...slot.session,
                  assistantId: nextAstId,
                  assistantName: nextAstName,
                  assistantNumber: nextAstNum,
                  provider: nextProvider,
                  ...(typeof slot.session.customNoteOverride === 'string' &&
                  slot.session.customNoteOverride.trim().length > 0
                    ? {
                        customNoteOverride: patchStaffFooterInCustomNote(
                          slot.session.customNoteOverride,
                          nextProvider,
                          astDisplay,
                          slot.session.operatoryId
                        ),
                      }
                    : {}),
                },
              };
            }),
          };
        }
      }
      return next;
    });

    if (queueEditDraft) {
      const nextQueueDraftProvider = resolveUpdatedProvider(
        queueEditDraft.provider,
        oldProviders,
        updated.providers,
        false
      );
      const matchedDraftAst = updated.assistants.find(
        (a) => a.id === queueEditDraft.assistantId
      );
      const nextDraftAstName = matchedDraftAst?.name ?? queueEditDraft.assistantName;
      const nextDraftAstNum = matchedDraftAst?.number ?? queueEditDraft.assistantNumber;
      if (
        nextQueueDraftProvider !== queueEditDraft.provider ||
        nextDraftAstName !== queueEditDraft.assistantName ||
        nextDraftAstNum !== queueEditDraft.assistantNumber
      ) {
        const astDisplay = formatAssistantSignature(nextDraftAstName, nextDraftAstNum);
        setQueueEditDraft((prev) =>
          prev
            ? {
                ...prev,
                provider: nextQueueDraftProvider,
                assistantName: nextDraftAstName,
                assistantNumber: nextDraftAstNum,
                ...(typeof prev.customNoteOverride === 'string' &&
                prev.customNoteOverride.trim().length > 0
                  ? {
                      customNoteOverride: patchStaffFooterInCustomNote(
                        prev.customNoteOverride,
                        nextQueueDraftProvider,
                        astDisplay,
                        prev.operatoryId
                      ),
                    }
                  : {}),
              }
            : prev
        );
      }
    }

    const updatedQueueItemsToSync: DrQueueItem[] = [];
    setDrQueue((prev) =>
      prev.map((item) => {
        if (item.status !== 'pending_review') return item;
        const nextProvider = resolveUpdatedProvider(
          item.provider,
          oldProviders,
          updated.providers,
          false
        );
        const matchedAst = updated.assistants.find((a) => a.id === item.assistantId);
        const nextAstName = matchedAst?.name ?? item.assistantName;
        const nextAstNum = matchedAst?.number ?? item.assistantNumber;
        if (
          nextProvider === item.provider &&
          nextAstName === item.assistantName &&
          nextAstNum === item.assistantNumber
        ) {
          return item;
        }
        const astDisplay = formatAssistantSignature(nextAstName, nextAstNum);
        const patchedNote = patchStaffFooterInCustomNote(
          item.fullNote,
          nextProvider,
          astDisplay,
          item.operatoryId
        );
        const nextItem: DrQueueItem = {
          ...item,
          provider: nextProvider,
          assistantName: nextAstName,
          assistantNumber: nextAstNum,
          fullNote: patchedNote,
          sessionSnapshot: {
            ...item.sessionSnapshot,
            provider: nextProvider,
            assistantName: nextAstName,
            assistantNumber: nextAstNum,
          },
        };
        updatedQueueItemsToSync.push(nextItem);
        return nextItem;
      })
    );
    updatedQueueItemsToSync.forEach((item) => syncQueueItemToCloud(item));

    if (!updated.assistants.some((a) => a.id === loggedInAssistantId)) {
      setLoggedInAssistantId(updated.assistants[0]?.id ?? 'ast-1');
    }

    syncSettingsToCloud(updated);
    setToastMessage(
      cloudContext
        ? 'Supply Closet, Assistants & Clinic Settings synced to Cloud.'
        : 'Supply Closet, Assistants & Clinic Settings saved locally.'
    );
  };

  return (
    <div className="min-h-screen bg-[#F9F8F5] text-[#141E1A] flex flex-col">
      <TopNavBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'Dr. Queue' && isEditingQueueItem) {
            setEditingQueueItemId(null);
            setQueueEditDraft(null);
          }
          setShowGuidedDraft(false);
          setActiveTab(tab);
        }}
        loggedInAssistant={isDoctorAdmin ? null : currentAssistant}
        drQueueCount={drQueue.length}
        pendingAssistantCount={actionablePendingNotes.length}
        isDoctorAdmin={isDoctorAdmin}
        cloudUserEmail={cloudUser?.email ?? null}
        cloudSyncing={cloudSyncing}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
        onToggleDoctorAdmin={() => {
          if (isDoctorAdmin) {
            setIsDoctorAdmin(false);
            setShowSupplyModal(false);
            if (activeTab === 'Dr. Queue') {
              setActiveTab('builder');
            }
            storageService.saveAuthSession({
              unlocked: true,
              role: 'assistant',
              assistantId: currentAssistant.id,
            });
          } else {
            setShowPinModal(true);
          }
        }}
        onOpenSupplyCloset={() => setShowSupplyModal(true)}
        onOpenReminders={() => setShowRemindersModal(true)}
        onLockClinic={() => {
          storageService.setClinicSessionUnlocked(false);
          setClinicUnlocked(false);
          setIsDoctorAdmin(false);
          setEditingQueueItemId(null);
          setQueueEditDraft(null);
          setShowGuidedDraft(false);
        }}
      />

      {toastMessage && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="px-4 py-2.5 bg-[#164238] text-[#F9F8F5] text-xs font-medium rounded-xl flex items-center justify-between shadow-sm">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-[#D7E6E0] hover:text-white ml-4 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-5 pb-24 md:pb-5 flex-1">
        {activeTab === 'Dr. Queue' && isDoctorAdmin ? (
          <DrQueueView
            queue={drQueue}
            settings={settings}
            isDoctorAdmin={isDoctorAdmin}
            onRequestDoctorUnlock={() => setShowPinModal(true)}
            onOpenReminders={() => setShowRemindersModal(true)}
            onUpdateQueueItem={(id, patch) => {
              recordQueueLocalProtection(id, patch);
              const existingTarget = drQueueRef.current.find((q) => q.id === id);
              const mergedFallback = existingTarget
                ? { ...existingTarget, ...patch }
                : undefined;
              setDrQueue((prev) => {
                const updated = prev.map((q) => (q.id === id ? { ...q, ...patch } : q));
                drQueueRef.current = updated;
                return updated;
              });
              patchQueueItemCloud(id, patch, mergedFallback);
            }}
            onRemoveQueueItem={(id) => {
              setDrQueue((prev) => prev.filter((q) => q.id !== id));
              removeQueueItemInCloud(id);
            }}
            onClearFinalized={() => {
              const finalizedIds = drQueue
                .filter((q) => q.status === 'finalized')
                .map((q) => q.id);
              setDrQueue((prev) => prev.filter((q) => q.status !== 'finalized'));
              finalizedIds.forEach((fid) => removeQueueItemInCloud(fid));
              setToastMessage('Cleared finalized charts from Dr Review.');
            }}
            onEditInBuilder={(item) => {
              setShowGuidedDraft(false);
              handleEditQueueItemInBuilder(item);
            }}
          />
        ) : showGuidedDraft && !isEditingQueueItem ? (
          <div className="space-y-4">
            <div className="studio-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#57635D]">
                <strong className="text-[#141E1A]">Free-Text Draft</strong> — Type or paste a visit summary or radiograph to build a clinical note interactively.
              </div>
              <button
                type="button"
                onClick={() => setShowGuidedDraft(false)}
                className="px-3 py-1.5 text-xs font-semibold bg-[#F4F2EC] hover:bg-[#EAE6DC] border border-[#D4CEC0] text-[#141E1A] rounded-lg cursor-pointer whitespace-nowrap"
              >
                &larr; Back to Chart Builder
              </button>
            </div>
            <GuidedAutoNoteView
              settings={settings}
              defaultAssistant={currentAssistant}
              onSendNoteToQueue={(payload) => {
                handleSendGuidedNoteToQueue(payload);
                setShowGuidedDraft(false);
              }}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <SessionToolbar
              session={activeSession}
              settings={settings}
              isEditingQueueItem={isEditingQueueItem}
              isDoctorAdmin={isDoctorAdmin}
              patientSlots={currentWorkspace.slots}
              activeSlotId={activeSlot.slotId}
              onSelectSlot={handleSelectSlot}
              onAddPatientSlot={handleAddPatientSlot}
              onClosePatientSlot={handleClosePatientSlot}
              onApplyMacro={handleApplyMacro}
              onSaveCurrentAsMacro={handleSaveCurrentAsMacro}
              onDeleteCustomMacro={handleDeleteCustomMacro}
              onChangeProvider={(provider) =>
                updateCurrentSession((prev) => ({
                  ...prev,
                  provider,
                  ...(typeof prev.customNoteOverride === 'string' &&
                  prev.customNoteOverride.trim().length > 0
                    ? {
                        customNoteOverride: patchStaffFooterInCustomNote(
                          prev.customNoteOverride,
                          provider,
                          formatAssistantSignature(prev.assistantName, prev.assistantNumber),
                          prev.operatoryId
                        ),
                      }
                    : {}),
                }))
              }
              onSelectAssistant={(assistant) =>
                updateCurrentSession((prev) => ({
                  ...prev,
                  assistantId: assistant.id,
                  assistantName: assistant.name,
                  assistantNumber: assistant.number,
                  ...(typeof prev.customNoteOverride === 'string' &&
                  prev.customNoteOverride.trim().length > 0
                    ? {
                        customNoteOverride: patchStaffFooterInCustomNote(
                          prev.customNoteOverride,
                          prev.provider,
                          formatAssistantSignature(assistant.name, assistant.number),
                          prev.operatoryId
                        ),
                      }
                    : {}),
                }))
              }
              onChangeRoomLabel={(operatoryId) =>
                updateCurrentSession((prev) => ({
                  ...prev,
                  operatoryId,
                  ...(typeof prev.customNoteOverride === 'string' &&
                  prev.customNoteOverride.trim().length > 0
                    ? {
                        customNoteOverride: patchStaffFooterInCustomNote(
                          prev.customNoteOverride,
                          prev.provider,
                          formatAssistantSignature(prev.assistantName, prev.assistantNumber),
                          operatoryId
                        ),
                      }
                    : {}),
                }))
              }
              onOpenGuidedDraft={() => setShowGuidedDraft(true)}
              onSaveAndReturnToQueue={handleSaveAndReturnToQueue}
              onCancelQueueEdit={handleCancelQueueEdit}
              onResetPage={() => handleResetPage(currentAssistant.id)}
            />

            {(() => {
              const isStartLauncherState =
                activeSession.procedures.length === 0 && !activeSession.compromisedTx.enabled;
              const baselineCardNode = (
                <PatientBaselineCard
                  baseline={activeSession.baseline}
                  presentsFor={activeSession.presentsFor ?? ''}
                  defaultPresentsFor={computeDefaultPresentsFor(activeSession)}
                  onChangePresentsFor={(presentsFor) =>
                    updateStructuredSession((prev) => ({ ...prev, presentsFor }))
                  }
                  onChangeBaseline={(updater) =>
                    updateStructuredSession((prev) => {
                      const nextBaseline = updater(prev.baseline);
                      let nextSmartRx = prev.smartRx;

                      if (nextBaseline.alerts.penicillinAllergy) {
                        const filteredIds = prev.smartRx.selectedPresetIds.filter(
                          (id) => {
                            const preset = settings.rxLibrary.find((r) => r.id === id);
                            return preset ? !preset.isPenicillinClass : true;
                          }
                        );
                        if (filteredIds.length !== prev.smartRx.selectedPresetIds.length) {
                          nextSmartRx = {
                            ...prev.smartRx,
                            selectedPresetIds: filteredIds,
                            aiNotice:
                              'Removed penicillin-class medication due to active PCN allergy flag.',
                          };
                        }
                        if (nextBaseline.preMedRegimen.startsWith('Amoxicillin')) {
                          nextBaseline.preMedRegimen = 'Azithromycin 500mg PO 1hr prior';
                        }
                      }

                      return {
                        ...prev,
                        baseline: nextBaseline,
                        smartRx: nextSmartRx,
                      };
                    })
                  }
                />
              );

              const procedureCartNode = (
                <ProcedureCart
                  procedures={activeSession.procedures}
                  supplyCloset={settings.supplyCloset}
                  baselineChiefComplaint={activeSession.baseline.chiefComplaint ?? ''}
                  baselineXraysTaken={activeSession.baseline.xraysTakenToday ?? []}
                  onOpenGuidedDraft={
                    !isEditingQueueItem ? () => setShowGuidedDraft(true) : undefined
                  }
                  onChangeProcedures={(updater) =>
                    updateStructuredSession((prev) => {
                      const nextProcedures = updater(prev.procedures);
                      const wasEmpty = prev.procedures.length === 0;
                      const nowHasProcs = nextProcedures.length > 0;
                      const autoEnableAnesthesia =
                        wasEmpty &&
                        nowHasProcs &&
                        !prev.anesthesia.declinedAnesthesia &&
                        nextProcedures.some((p) =>
                          ANESTHESIA_DEFAULT_ON_CATEGORIES.has(p.category)
                        );
                      return {
                        ...prev,
                        procedures: nextProcedures,
                        ...(wasEmpty && nowHasProcs
                          ? {
                              anesthesia: {
                                ...prev.anesthesia,
                                enabled: autoEnableAnesthesia,
                              },
                            }
                          : {}),
                      };
                    })
                  }
                />
              );

              const globalBlocksNode = (
                <GlobalBlocksPanel
                  session={activeSession}
                  settings={settings}
                  onChangeAnesthesia={(updater) =>
                    updateStructuredSession((prev) => ({
                      ...prev,
                      anesthesia: updater(prev.anesthesia),
                    }))
                  }
                  onChangeNitrous={(updater) =>
                    updateStructuredSession((prev) => ({
                      ...prev,
                      nitrous: updater(prev.nitrous),
                    }))
                  }
                  onChangeSmartRx={(updater) =>
                    updateStructuredSession((prev) => ({
                      ...prev,
                      smartRx: updater(prev.smartRx),
                    }))
                  }
                  onChangeCompromisedTx={(updater) =>
                    updateStructuredSession((prev) => ({
                      ...prev,
                      compromisedTx: updater(prev.compromisedTx),
                    }))
                  }
                />
              );

              const builderGuardrail = evaluateGuardrails(activeSession, settings.rxLibrary);
              const builderBlockingCount = builderGuardrail.issues.filter(
                (i) => i.severity === 'blocking'
              ).length;
              const builderCdtCount = collectSuggestedCdtCodes(activeSession).length;

              return (
                <div className="space-y-3 lg:space-y-0">
                  {/* Mobile Builder View Switcher (< lg): Inputs vs Live Note & CDT */}
                  <div className="lg:hidden grid grid-cols-2 gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-xl">
                    <button
                      type="button"
                      onClick={() => setMobileBuilderPane('inputs')}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        mobileBuilderPane === 'inputs'
                          ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                          : 'text-[#57635D] border border-transparent'
                      }`}
                    >
                      <FileEdit className="w-3.5 h-3.5 text-[#164238]" />
                      <span>Chart Inputs</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMobileBuilderPane('preview')}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer tabular-nums ${
                        mobileBuilderPane === 'preview'
                          ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                          : 'text-[#57635D] border border-transparent'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5 text-[#164238]" />
                      <span>Live Note</span>
                      {builderCdtCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#EAF3F0] text-[#164238] text-[10px] font-mono font-bold">
                          {builderCdtCount} CDT
                        </span>
                      )}
                      {builderBlockingCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FDF6EC] text-[#9A5B13] text-[10px] font-mono font-semibold">
                          {builderBlockingCount} open
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left Column: Clinical Builder */}
                    <div
                      className={`${
                        mobileBuilderPane === 'inputs' ? 'block' : 'hidden lg:block'
                      } lg:col-span-7 space-y-4`}
                    >
                    {isStartLauncherState ? (
                      <>
                        {procedureCartNode}
                        {baselineCardNode}
                        {showOptionalBlocksWhenEmpty ? (
                          globalBlocksNode
                        ) : (
                          <div className="flex justify-start">
                            <button
                              type="button"
                              onClick={() => setShowOptionalBlocksWhenEmpty(true)}
                              className="text-xs font-semibold text-[#164238] hover:text-[#10322A] underline cursor-pointer"
                            >
                              + Add Anesthesia, Nitrous, Prescriptions, or Declined Tx Shield before picking a visit
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {baselineCardNode}
                        {procedureCartNode}
                        {globalBlocksNode}

                        {/* Prominent Next Visit (NV) Card */}
                        <section
                          className={`studio-card rounded-2xl p-4 space-y-2.5 transition-colors ${
                            !(activeSession.nextVisit ?? '').trim()
                              ? 'border-[#E6C89B] bg-[#FFFDF9]'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-medium text-[#141E1A]">
                              4. Next Visit (NV)
                            </span>
                            {(activeSession.nextVisit ?? '').trim() ? (
                              <button
                                type="button"
                                onClick={() =>
                                  updateCurrentSession((prev) => ({ ...prev, nextVisit: '' }))
                                }
                                className="text-[11px] font-medium text-[#57635D] hover:text-[#141E1A] cursor-pointer"
                              >
                                Clear NV
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#9A5B13]">
                                Select before sending to Dr
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              'Crown/bridge delivery (~2 wks)',
                              'Continue scheduled tx plan',
                              '6-mo recall / hygiene',
                              'Post-op / suture check (1 wk)',
                              'Complete RCT / crown prep',
                              'PRN',
                            ].map((preset) => {
                              const active = activeSession.nextVisit === preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() =>
                                    updateCurrentSession((prev) => ({
                                      ...prev,
                                      nextVisit: active ? '' : preset,
                                      ...(typeof prev.customNoteOverride === 'string' &&
                                      prev.customNoteOverride.trim().length > 0
                                        ? {
                                            customNoteOverride: patchNextVisitInCustomNote(
                                              prev.customNoteOverride,
                                              active ? '' : preset
                                            ),
                                          }
                                        : {}),
                                    }))
                                  }
                                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                                  }`}
                                >
                                  {preset}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            type="text"
                            value={activeSession.nextVisit ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateCurrentSession((prev) => ({
                                ...prev,
                                nextVisit: val,
                                ...(typeof prev.customNoteOverride === 'string' &&
                                prev.customNoteOverride.trim().length > 0
                                  ? {
                                      customNoteOverride: patchNextVisitInCustomNote(
                                        prev.customNoteOverride,
                                        val
                                      ),
                                    }
                                  : {}),
                              }));
                            }}
                            placeholder="Or type custom Next Visit (e.g., RTC 2 wks for #14 crown seat)..."
                            className="w-full px-3 py-1.5 text-xs bg-[#F9F8F5] border border-[#E6E2D8] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:border-[#164238]"
                          />
                        </section>

                        {/* Sticky Bottom Assistant Handoff Bar */}
                        {(() => {
                          const g = evaluateGuardrails(activeSession, settings.rxLibrary);
                          const blockingCount = g.issues.filter(
                            (i) => i.severity === 'blocking'
                          ).length;
                          const handleBottomSendClick = () => {
                            if (!isEditingQueueItem && blockingCount > 0) {
                              setConfirmBottomSend(true);
                              return;
                            }
                            setConfirmBottomSend(false);
                            if (isEditingQueueItem) {
                              handleSaveAndReturnToQueue();
                            } else {
                              handleSendToDrQueue();
                            }
                          };
                          return (
                            <div className="sticky bottom-20 md:bottom-3 z-20 bg-white/95 backdrop-blur border border-[#C2D9D0] rounded-2xl px-4 py-3 shadow-md space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  {blockingCount === 0 ? (
                                    <CheckCircle2 className="w-4 h-4 text-[#1A654A] shrink-0" />
                                  ) : (
                                    <AlertTriangle className="w-4 h-4 text-[#9A5B13] shrink-0" />
                                  )}
                                  <div className="text-xs leading-tight">
                                    <span className="font-semibold text-[#141E1A]">
                                      {blockingCount === 0
                                        ? 'Chart checklist complete'
                                        : `${blockingCount} required item${blockingCount === 1 ? '' : 's'} still open`}
                                    </span>
                                    <span className="block text-[11px] text-[#57635D]">
                                      {isEditingQueueItem
                                        ? 'Save changes and return this chart to Dr Review'
                                        : 'Ready to hand off to Dr Review and clear this slot'}
                                    </span>
                                  </div>
                                </div>

                                {!confirmBottomSend && (
                                  <button
                                    type="button"
                                    onClick={handleBottomSendClick}
                                    className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-[#164238] hover:bg-[#10322A] text-[#F9F8F5] flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                                  >
                                    <Send className="w-4 h-4" />
                                    <span>
                                      {isEditingQueueItem
                                        ? 'Save & Return to Dr Review'
                                        : 'Send to Dr Review'}
                                    </span>
                                  </button>
                                )}
                              </div>

                              {confirmBottomSend && (
                                  <div
                                    id="bottom-send-anyway-bar"
                                    ref={(el) => {
                                      if (el) {
                                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                      }
                                    }}
                                    className="p-3 bg-[#FDF6EC] border border-[#E6C89B] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-[#7D470B]"
                                  >
                                  <span className="font-semibold">
                                    {blockingCount} required item(s) open. Send anyway and clear this operatory slot?
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmBottomSend(false)}
                                      className="px-3 py-1.5 font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC] rounded-lg cursor-pointer"
                                    >
                                      Stay &amp; Finish
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmBottomSend(false);
                                        handleSendToDrQueue();
                                      }}
                                      className="px-3 py-1.5 font-semibold bg-[#164238] hover:bg-[#10322A] text-[#F9F8F5] rounded-lg cursor-pointer"
                                    >
                                      Send Anyway
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>

              {/* Right Column: Sticky Audit-Proof Preview, CDT & Guardrail Coach */}
              <div
                className={`${
                  mobileBuilderPane === 'preview' ? 'block' : 'hidden lg:block'
                } lg:col-span-5 lg:sticky lg:top-20`}
              >
                <RightPreviewColumn
                  session={activeSession}
                  settings={settings}
                  isEditingQueueItem={isEditingQueueItem}
                  onChangeNextVisit={(nextVisit) =>
                    updateCurrentSession((prev) => ({
                      ...prev,
                      nextVisit,
                      ...(typeof prev.customNoteOverride === 'string' &&
                      prev.customNoteOverride.trim().length > 0
                        ? {
                            customNoteOverride: patchNextVisitInCustomNote(
                              prev.customNoteOverride,
                              nextVisit
                            ),
                          }
                        : {}),
                    }))
                  }
                  onChangeCustomNoteOverride={(customNoteOverride) =>
                    updateCurrentSession((prev) => ({
                      ...prev,
                      customNoteOverride,
                      customNoteStale: false,
                    }))
                  }
                  onSendToDrQueueAndClear={
                    isEditingQueueItem ? handleSaveAndReturnToQueue : handleSendToDrQueue
                  }
                  onResetOp={() => handleResetPage(currentAssistant.id)}
                />
              </div>
            </div>
                </div>
              );
            })()}
          </div>
        )}
      </main>

      {showPinModal && (
        <DoctorPinModal
          expectedPin={settings.doctorPin}
          onSuccess={() => {
            setIsDoctorAdmin(true);
            setShowPinModal(false);
            setToastMessage('Doctor Admin unlocked.');
          }}
          onClose={() => setShowPinModal(false)}
        />
      )}

      {showSupplyModal && isDoctorAdmin && (
        <SupplyClosetModal
          settings={settings}
          onSaveSettings={handleSaveSettings}
          onClose={() => setShowSupplyModal(false)}
          cloudUserEmail={cloudUser?.email ?? null}
          cloudRole={cloudContext?.role ?? null}
          cloudClinicId={cloudContext?.clinicId ?? null}
          cloudMembers={cloudMembers}
          cloudInvites={cloudInvites}
          cloudSyncing={cloudSyncing}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onAddClinicInvite={
            cloudContext
              ? (email, role) => addClinicInvite(cloudContext, email, role)
              : undefined
          }
          onRemoveClinicInvite={
            cloudContext
              ? (inviteId) => removeClinicInvite(cloudContext, inviteId)
              : undefined
          }
        />
      )}

      {showRemindersModal && isDoctorAdmin && (
        <NoteRemindersModal
          settings={reminderSettings}
          pendingAssistantCount={actionablePendingNotes.length}
          ignoredDoctorCount={ignoredDoctorPendingCount}
          onChangeSettings={(next) => {
            setReminderSettings(next);
            saveReminderSettings(next);
          }}
          onClose={() => setShowRemindersModal(false)}
        />
      )}

      {/* Mobile / iPhone Bottom App Tab Bar (< md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#F9F8F5]/95 backdrop-blur-md border-t border-[#E6E2D8] safe-bottom"
      >
        <div className="grid grid-cols-4 h-16">
          <button
            type="button"
            onClick={() => {
              setActiveTab('builder');
              setShowGuidedDraft(false);
              setMobileBuilderPane('inputs');
            }}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'builder' && !showGuidedDraft && mobileBuilderPane === 'inputs'
                ? 'text-[#164238]'
                : 'text-[#57635D]'
            }`}
          >
            <FileEdit className="w-5 h-5" />
            <span>Build</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('builder');
              setShowGuidedDraft(false);
              setMobileBuilderPane('preview');
            }}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'builder' && !showGuidedDraft && mobileBuilderPane === 'preview'
                ? 'text-[#164238]'
                : 'text-[#57635D]'
            }`}
          >
            <Eye className="w-5 h-5" />
            <span>Live Note</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isEditingQueueItem) {
                setEditingQueueItemId(null);
                setQueueEditDraft(null);
              }
              setActiveTab('builder');
              setShowGuidedDraft(true);
            }}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'builder' && showGuidedDraft
                ? 'text-[#164238]'
                : 'text-[#57635D]'
            }`}
          >
            <PenLine className="w-5 h-5" />
            <span>Free-Text</span>
          </button>

          {isDoctorAdmin ? (
            <button
              type="button"
              onClick={() => {
                if (isEditingQueueItem) {
                  setEditingQueueItemId(null);
                  setQueueEditDraft(null);
                }
                setShowGuidedDraft(false);
                setActiveTab('Dr. Queue');
              }}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                activeTab === 'Dr. Queue' ? 'text-[#164238]' : 'text-[#57635D]'
              }`}
            >
              <div className="relative">
                <ClipboardList className="w-5 h-5" />
                {drQueue.length > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded text-[9px] font-bold flex items-center justify-center tabular-nums text-white ${
                      actionablePendingNotes.length > 0 ? 'bg-[#9A5B13]' : 'bg-[#164238]'
                    }`}
                  >
                    {drQueue.length}
                  </span>
                )}
              </div>
              <span>Dr Review</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#57635D] cursor-pointer transition-colors"
            >
              <Lock className="w-5 h-5" />
              <span>Dr PIN</span>
            </button>
          )}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
