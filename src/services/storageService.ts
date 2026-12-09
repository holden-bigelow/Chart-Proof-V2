import {
  DEFAULT_ASSISTANTS,
  DEFAULT_CLINIC_SETTINGS,
  createDefaultAssistantSession,
  createDefaultAssistantWorkspace,
  createDefaultDrExamAddendum,
} from '../data/defaults';
import type {
  AssistantProfile,
  AssistantWorkspaceState,
  ClinicSettings,
  DrQueueItem,
  OperatorySession,
  PatientDraftSlot,
} from '../types/clinical';

const STORAGE_KEYS = {
  SETTINGS: 'smartnote_dental_settings_v2',
  ASSISTANT_SESSIONS: 'smartnote_dental_assistant_sessions_v2',
  DR_QUEUE: 'smartnote_dental_dr_queue_v2',
  AUTH_SESSION: 'smartnote_dental_clinic_unlocked_v1',
  AUTH_IDENTITY: 'smartnote_dental_auth_identity_v1',
} as const;

export interface AuthSessionState {
  unlocked: boolean;
  role: 'assistant' | 'doctor';
  assistantId: string | null;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const CONTROLLED_NAME_RE =
  /percocet|oxycodone|hydrocodone|vicodin|norco|codeine|tramadol|morphine|tylenol\s*#?3/i;

export function normalizeClinicSettings(
  stored: Partial<ClinicSettings> | null | undefined
): ClinicSettings {
  const safeStored = stored ?? {};

  const rawAssistants: AssistantProfile[] =
    Array.isArray(safeStored.assistants) && safeStored.assistants.length > 0
      ? safeStored.assistants
      : DEFAULT_ASSISTANTS;

  const assistants: AssistantProfile[] = rawAssistants.map((ast, idx) => ({
    ...ast,
    pin:
      ast.pin && ast.pin.trim().length > 0
        ? ast.pin
        : DEFAULT_ASSISTANTS[idx]?.pin ?? String(1001 + idx),
  }));

  const rawRxLibrary =
    Array.isArray(safeStored.rxLibrary) && safeStored.rxLibrary.length > 0
      ? safeStored.rxLibrary
      : DEFAULT_CLINIC_SETTINGS.rxLibrary;

  const normalizedRx = rawRxLibrary.map((rx) => ({
    ...rx,
    isControlled:
      typeof rx.isControlled === 'boolean'
        ? rx.isControlled
        : CONTROLLED_NAME_RE.test(`${rx.shortLabel} ${rx.medication}`),
  }));

  const existingIds = new Set(normalizedRx.map((r) => r.id));
  const existingLabels = new Set(
    normalizedRx.map((r) => r.shortLabel.trim().toLowerCase())
  );
  const missingBuiltInRx = DEFAULT_CLINIC_SETTINGS.rxLibrary.filter(
    (defRx) =>
      !existingIds.has(defRx.id) &&
      !existingLabels.has(defRx.shortLabel.trim().toLowerCase())
  );

  return {
    ...DEFAULT_CLINIC_SETTINGS,
    ...safeStored,
    assistants,
    supplyCloset: {
      ...DEFAULT_CLINIC_SETTINGS.supplyCloset,
      ...(safeStored.supplyCloset ?? {}),
      supplyOptions: {
        ...(DEFAULT_CLINIC_SETTINGS.supplyCloset.supplyOptions ?? {}),
        ...(safeStored.supplyCloset?.supplyOptions ?? {}),
      },
      shades:
        Array.isArray(safeStored.supplyCloset?.shades) &&
        safeStored.supplyCloset.shades.length > 0
          ? safeStored.supplyCloset.shades
          : DEFAULT_CLINIC_SETTINGS.supplyCloset.shades,
    },
    rxLibrary: [...normalizedRx, ...missingBuiltInRx],
    providers:
      Array.isArray(safeStored.providers) && safeStored.providers.length > 0
        ? safeStored.providers
        : DEFAULT_CLINIC_SETTINGS.providers,
    visitMacros:
      Array.isArray(safeStored.visitMacros) && safeStored.visitMacros.length > 0
        ? safeStored.visitMacros
        : DEFAULT_CLINIC_SETTINGS.visitMacros,
  };
}

export const storageService = {
  loadAuthSession(): AuthSessionState {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.AUTH_IDENTITY);
      if (raw) {
        const parsed = safeParseJson<Partial<AuthSessionState>>(raw, {});
        if (parsed.unlocked) {
          return {
            unlocked: true,
            role: parsed.role === 'doctor' ? 'doctor' : 'assistant',
            assistantId: parsed.assistantId ?? null,
          };
        }
      }
      if (sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION) === 'true') {
        return { unlocked: true, role: 'assistant', assistantId: null };
      }
      return { unlocked: false, role: 'assistant', assistantId: null };
    } catch {
      return { unlocked: false, role: 'assistant', assistantId: null };
    }
  },

  saveAuthSession(state: AuthSessionState): void {
    try {
      if (state.unlocked) {
        sessionStorage.setItem(STORAGE_KEYS.AUTH_SESSION, 'true');
        sessionStorage.setItem(STORAGE_KEYS.AUTH_IDENTITY, JSON.stringify(state));
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
        sessionStorage.removeItem(STORAGE_KEYS.AUTH_IDENTITY);
      }
    } catch {
      // Ignore storage errors
    }
  },

  isClinicSessionUnlocked(): boolean {
    return this.loadAuthSession().unlocked;
  },

  setClinicSessionUnlocked(unlocked: boolean): void {
    if (!unlocked) {
      this.saveAuthSession({ unlocked: false, role: 'assistant', assistantId: null });
    }
  },

  loadSettings(): ClinicSettings {
    const stored = safeParseJson<Partial<ClinicSettings>>(
      localStorage.getItem(STORAGE_KEYS.SETTINGS),
      {}
    );
    return normalizeClinicSettings(stored);
  },

  saveSettings(settings: ClinicSettings): void {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  },

  loadAssistantWorkspaces(settings: ClinicSettings): {
    workspaces: Record<string, AssistantWorkspaceState>;
    purgedCount: number;
  } {
    const rawMap = safeParseJson<
      Record<string, AssistantWorkspaceState | OperatorySession>
    >(localStorage.getItem(STORAGE_KEYS.ASSISTANT_SESSIONS), {});
    const now = Date.now();
    let purgedCount = 0;
    const workspaces: Record<string, AssistantWorkspaceState> = {};

    for (const assistant of settings.assistants) {
      const entry = rawMap[assistant.id];
      const resolveMatchedAssistant = (sessionAstId?: string) =>
        settings.assistants.find((a) => a.id === sessionAstId) ?? assistant;

      if (entry && 'slots' in entry && Array.isArray(entry.slots)) {
        const freshSlots: PatientDraftSlot[] = [];
        for (const slot of entry.slots) {
          if (slot?.session && typeof slot.session.updatedAt === 'number') {
            if (now - slot.session.updatedAt > TWENTY_FOUR_HOURS_MS) {
              purgedCount += 1;
            } else {
              const matchedAst = resolveMatchedAssistant(slot.session.assistantId);
              freshSlots.push({
                slotId: slot.slotId || `pt-${freshSlots.length + 1}`,
                slotLabel: slot.slotLabel || `Pt ${freshSlots.length + 1}`,
                session: {
                  ...slot.session,
                  assistantId: matchedAst.id,
                  assistantName: matchedAst.name,
                  assistantNumber: matchedAst.number,
                },
              });
            }
          }
        }
        if (freshSlots.length === 0) {
          workspaces[assistant.id] = createDefaultAssistantWorkspace(assistant, settings);
        } else {
          const activeExists = freshSlots.some((s) => s.slotId === entry.activeSlotId);
          workspaces[assistant.id] = {
            activeSlotId: activeExists ? entry.activeSlotId : freshSlots[0].slotId,
            slots: freshSlots,
          };
        }
      } else if (entry && 'updatedAt' in entry && typeof entry.updatedAt === 'number') {
        if (now - entry.updatedAt > TWENTY_FOUR_HOURS_MS) {
          purgedCount += 1;
          workspaces[assistant.id] = createDefaultAssistantWorkspace(assistant, settings);
        } else {
          const matchedAst = resolveMatchedAssistant(entry.assistantId);
          workspaces[assistant.id] = {
            activeSlotId: 'pt-1',
            slots: [
              {
                slotId: 'pt-1',
                slotLabel: 'Pt 1',
                session: {
                  ...entry,
                  assistantId: matchedAst.id,
                  assistantName: matchedAst.name,
                  assistantNumber: matchedAst.number,
                },
              },
            ],
          };
        }
      } else {
        workspaces[assistant.id] = createDefaultAssistantWorkspace(assistant, settings);
      }
    }

    if (purgedCount > 0) {
      localStorage.setItem(STORAGE_KEYS.ASSISTANT_SESSIONS, JSON.stringify(workspaces));
    }

    return { workspaces, purgedCount };
  },

  saveAssistantWorkspaces(workspaces: Record<string, AssistantWorkspaceState>): void {
    localStorage.setItem(STORAGE_KEYS.ASSISTANT_SESSIONS, JSON.stringify(workspaces));
  },

  loadDrQueue(): DrQueueItem[] {
    const items = safeParseJson<DrQueueItem[]>(
      localStorage.getItem(STORAGE_KEYS.DR_QUEUE),
      []
    );
    const now = Date.now();
    const fresh = Array.isArray(items)
      ? items
          .filter((item) => now - item.createdAt <= TWENTY_FOUR_HOURS_MS)
          .map((item) => ({
            ...item,
            drExamAddendum: item.drExamAddendum ?? createDefaultDrExamAddendum(),
          }))
      : [];
    if (fresh.length !== items.length) {
      localStorage.setItem(STORAGE_KEYS.DR_QUEUE, JSON.stringify(fresh));
    }
    return fresh;
  },

  saveDrQueue(items: DrQueueItem[]): void {
    localStorage.setItem(STORAGE_KEYS.DR_QUEUE, JSON.stringify(items));
  },
};
