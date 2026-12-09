import React, { useRef, useState } from 'react';
import {
  X,
  Package,
  Pill,
  Shield,
  Plus,
  Trash2,
  Check,
  Users,
  ClipboardPaste,
  Palette,
  Download,
  Upload,
  Cloud,
  CloudOff,
  MailPlus,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  DEFAULT_CLINIC_SHADES,
  getClinicShades,
  getSupplyOptions,
} from '../data/defaults';
import type {
  ClinicInviteRecord,
  ClinicMemberRecord,
} from '../services/clinicCloudService';
import type {
  AnestheticKey,
  AssistantProfile,
  ClinicSettings,
  RxPreset,
  SupplyCloset,
  SupplyOptionKey,
} from '../types/clinical';

interface SupplyClosetModalProps {
  settings: ClinicSettings;
  onSaveSettings: (updated: ClinicSettings) => void;
  onClose: () => void;
  cloudUserEmail?: string | null;
  cloudRole?: 'admin' | 'staff' | null;
  cloudClinicId?: string | null;
  cloudMembers?: ClinicMemberRecord[];
  cloudInvites?: ClinicInviteRecord[];
  cloudSyncing?: boolean;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onAddClinicInvite?: (email: string, role: 'admin' | 'staff') => Promise<void>;
  onRemoveClinicInvite?: (inviteId: string) => Promise<void>;
}

type ModalSection = 'supply' | 'rx' | 'team_security';

const SUPPLY_CATEGORY_LABELS: { key: SupplyOptionKey; label: string }[] = [
  { key: 'composite', label: 'Composite (Direct Restorative)' },
  { key: 'flowable', label: 'Flowable Composite' },
  { key: 'bondingAgent', label: 'Bonding Agent' },
  { key: 'etch', label: 'Etch' },
  { key: 'coreMaterial', label: 'Core Material' },
  { key: 'pulpLiner', label: 'Pulp Liner' },
  { key: 'disinfectant', label: 'Cavity Disinfectant' },
  { key: 'defaultCrownMaterial', label: 'Crown Material' },
  { key: 'tempMaterial', label: 'Temp Crown Material' },
  { key: 'tempCement', label: 'Temp Cement' },
  { key: 'finalCement', label: 'Final Cement' },
  { key: 'defaultLab', label: 'Dental Lab' },
  { key: 'matrixSystem', label: 'Matrix System' },
  { key: 'scanner', label: 'Digital Scanner' },
  { key: 'prelimMatrix', label: 'Prelim Matrix / PVS' },
  { key: 'topicalAnesthetic', label: 'Topical Anesthetic' },
  { key: 'isolation', label: 'Isolation System' },
  { key: 'hemostaticRetraction', label: 'Hemostatic / Retraction' },
  { key: 'rubberDam', label: 'Rubber Dam' },
  { key: 'rotarySystem', label: 'Endo Rotary System' },
  { key: 'irrigants', label: 'Endo Irrigants' },
  { key: 'sealer', label: 'Endo Sealer' },
  { key: 'obturation', label: 'Endo Obturation' },
  { key: 'intracanalMedicament', label: 'Intracanal Medicament' },
  { key: 'tempAccessSeal', label: 'Temp Access Seal' },
  { key: 'boneGraft', label: 'Bone Graft' },
  { key: 'membrane', label: 'Membrane' },
  { key: 'suture', label: 'Suture' },
  { key: 'implantSystem', label: 'Implant System' },
  { key: 'whiteningSystems', label: 'Whitening Systems' },
];

function parseBulkItems(raw: string): string[] {
  return raw
    .split(/[\n,;]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

export const SupplyClosetModal: React.FC<SupplyClosetModalProps> = ({
  settings,
  onSaveSettings,
  onClose,
  cloudUserEmail,
  cloudRole,
  cloudClinicId,
  cloudMembers = [],
  cloudInvites = [],
  cloudSyncing,
  onSignInGoogle,
  onSignOutGoogle,
  onAddClinicInvite,
  onRemoveClinicInvite,
}) => {
  const [section, setSection] = useState<ModalSection>('supply');
  const [draft, setDraft] = useState<ClinicSettings>(settings);
  const [newProvider, setNewProvider] = useState('');
  const [newAssistantName, setNewAssistantName] = useState('');
  const [newAssistantNumber, setNewAssistantNumber] = useState('');
  const [newAssistantPin, setNewAssistantPin] = useState('');
  const [codeError, setCodeError] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'staff' | 'admin'>('staff');
  const [inviteError, setInviteError] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);

  // Per-category transient inputs
  const [itemInputs, setItemInputs] = useState<Partial<Record<SupplyOptionKey, string>>>({});
  const [pasteOpenKey, setPasteOpenKey] = useState<SupplyOptionKey | null>(null);
  const [pasteDraft, setPasteDraft] = useState('');

  // Quick Bulk Importer at top of Supply Closet
  const [showQuickImporter, setShowQuickImporter] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<SupplyOptionKey | 'shades'>('composite');
  const [bulkText, setBulkText] = useState('');
  const [bulkNotice, setBulkNotice] = useState('');

  // Shade catalog inputs
  const [newShade, setNewShade] = useState('');
  const [showShadePaste, setShowShadePaste] = useState(false);
  const [shadePasteText, setShadePasteText] = useState('');

  // Office setup JSON backup / transfer
  const setupImportInputRef = useRef<HTMLInputElement | null>(null);
  const [transferNotice, setTransferNotice] = useState('');
  const [transferError, setTransferError] = useState('');

  const handleExportClinicSetup = () => {
    setTransferError('');
    const exportPayload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      providers: draft.providers,
      assistants: draft.assistants.map((a) => ({
        id: a.id,
        name: a.name,
        number: a.number,
      })),
      supplyCloset: draft.supplyCloset,
      rxLibrary: draft.rxLibrary,
      visitMacros: draft.visitMacros ?? [],
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'chartproof-clinic-setup.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setTransferNotice('Exported Supply Closet, Rx Library, Macros & Providers (security PINs excluded).');
  };

  const handleImportClinicSetup = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTransferError('');
    setTransferNotice('');

    if (file.size > 1024 * 1024) {
      setTransferError('Setup file exceeds 1 MB limit.');
      return;
    }

    try {
      const text = await file.text();
      const rawParsed = JSON.parse(text) as unknown;
      if (
        !rawParsed ||
        typeof rawParsed !== 'object' ||
        Array.isArray(rawParsed) ||
        !('supplyCloset' in rawParsed) ||
        !rawParsed.supplyCloset ||
        typeof rawParsed.supplyCloset !== 'object' ||
        Array.isArray(rawParsed.supplyCloset)
      ) {
        setTransferError('Invalid setup JSON file (missing supplyCloset configuration).');
        return;
      }

      const parsed = rawParsed as Record<string, unknown>;
      const rawCloset = parsed.supplyCloset as Record<string, unknown>;

      const cleanStr = (val: unknown, maxLen = 120): string | null =>
        typeof val === 'string' && val.trim().length > 0 ? val.trim().slice(0, maxLen) : null;

      const ALLOWED_ANESTHETICS = new Set([
        '4% Septocaine 1:100k',
        '2% Lidocaine 1:100k',
        '3% Carbocaine Plain',
        '0.5% Marcaine 1:200k',
      ]);

      const SUPPLY_SCALAR_KEYS = [
        'topicalAnesthetic',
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
      ] as const;

      const ALLOWED_SUPPLY_OPTION_KEYS = new Set<string>(SUPPLY_SCALAR_KEYS);
      const ALLOWED_MACRO_CATEGORIES = new Set([
        'crown_bridge',
        'direct_restorative',
        'endodontics',
        'surgical_grafting',
        'implants',
        'removable',
        'deliveries_guards',
        'whitening',
        'exams',
        'custom_other',
      ]);

      const mergedProviders =
        Array.isArray(parsed.providers) && parsed.providers.length > 0
          ? parsed.providers
              .map((p) => cleanStr(p, 100))
              .filter((p): p is string => p !== null)
              .slice(0, 30)
          : draft.providers;

      const mergedRx: RxPreset[] =
        Array.isArray(parsed.rxLibrary) && parsed.rxLibrary.length > 0
          ? parsed.rxLibrary
              .slice(0, 60)
              .flatMap((raw) => {
                if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
                const r = raw as Record<string, unknown>;
                const id = cleanStr(r.id, 60);
                const medication = cleanStr(r.medication, 160);
                if (!id || !medication) return [];
                return [
                  {
                    id,
                    shortLabel: cleanStr(r.shortLabel, 60) || medication.slice(0, 40),
                    medication,
                    disp: cleanStr(r.disp, 60) || '#1',
                    sig: cleanStr(r.sig, 240) || 'Take as directed.',
                    ...(cleanStr(r.pediatricAlert, 200)
                      ? { pediatricAlert: cleanStr(r.pediatricAlert, 200)! }
                      : {}),
                    isPenicillinClass: Boolean(r.isPenicillinClass),
                    isPcnAlternative: Boolean(r.isPcnAlternative),
                    isControlled: Boolean(r.isControlled),
                    defaultIndication: cleanStr(r.defaultIndication, 120) || 'Dental infection / pain',
                    keywords: Array.isArray(r.keywords)
                      ? r.keywords
                          .map((k) => cleanStr(k, 40))
                          .filter((k): k is string => k !== null)
                          .slice(0, 15)
                      : [],
                  },
                ];
              })
          : draft.rxLibrary;

      const mergedMacros: ClinicSettings['visitMacros'] = Array.isArray(parsed.visitMacros)
        ? parsed.visitMacros
            .slice(0, 60)
            .flatMap((raw) => {
              if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
              const m = raw as Record<string, unknown>;
              const id = cleanStr(m.id, 60);
              const name = cleanStr(m.name, 100);
              const category = cleanStr(m.category, 40);
              if (!id || !name || !category || !ALLOWED_MACRO_CATEGORIES.has(category)) {
                return [];
              }
              return [
                {
                  id,
                  name,
                  description: cleanStr(m.description, 160) || name,
                  category: category as NonNullable<ClinicSettings['visitMacros']>[number]['category'],
                  anesthesiaEnabled: Boolean(m.anesthesiaEnabled),
                  ...(typeof m.primaryAnesthetic === 'string' &&
                  ALLOWED_ANESTHETICS.has(m.primaryAnesthetic)
                    ? { primaryAnesthetic: m.primaryAnesthetic as SupplyCloset['defaultAnesthetic'] }
                    : {}),
                  ...(typeof m.primaryCarpules === 'number' && Number.isFinite(m.primaryCarpules)
                    ? { primaryCarpules: Math.max(0.5, Math.min(10, m.primaryCarpules)) }
                    : {}),
                  ...(typeof m.coreBuildupEnabled === 'boolean'
                    ? { coreBuildupEnabled: m.coreBuildupEnabled }
                    : {}),
                  ...(typeof m.boneGraftEnabled === 'boolean'
                    ? { boneGraftEnabled: m.boneGraftEnabled }
                    : {}),
                  ...(typeof m.membraneEnabled === 'boolean'
                    ? { membraneEnabled: m.membraneEnabled }
                    : {}),
                  ...(typeof m.flowableLiner === 'boolean'
                    ? { flowableLiner: m.flowableLiner }
                    : {}),
                  ...(typeof m.wedgeAndRingVerified === 'boolean'
                    ? { wedgeAndRingVerified: m.wedgeAndRingVerified }
                    : {}),
                  ...(typeof m.isCustom === 'boolean' ? { isCustom: m.isCustom } : {}),
                },
              ];
            })
        : draft.visitMacros;

      let mergedAssistants = draft.assistants;
      if (Array.isArray(parsed.assistants) && parsed.assistants.length > 0) {
        const sanitizedAssistants: AssistantProfile[] = [];
        parsed.assistants.slice(0, 30).forEach((raw, idx) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
          const obj = raw as Record<string, unknown>;
          const astName = cleanStr(obj.name, 80);
          if (!astName) return;
          const objId = cleanStr(obj.id, 60);
          const existing = draft.assistants.find(
            (a) => a.id === objId || a.name.toLowerCase() === astName.toLowerCase()
          );
          sanitizedAssistants.push({
            id: objId && /^[a-zA-Z0-9_-]+$/.test(objId) ? objId : `ast-imp-${idx + 1}`,
            name: astName,
            number: cleanStr(obj.number, 40) || `DA #${101 + idx}`,
            pin: existing?.pin || String(1001 + idx),
          });
        });
        if (sanitizedAssistants.length > 0) {
          mergedAssistants = sanitizedAssistants;
        }
      }

      setDraft((prev) => {
        const nextCloset: SupplyCloset = { ...prev.supplyCloset };
        for (const key of SUPPLY_SCALAR_KEYS) {
          if (Object.prototype.hasOwnProperty.call(rawCloset, key)) {
            const cleaned = cleanStr(rawCloset[key], 120);
            if (cleaned !== null) {
              nextCloset[key] = cleaned;
            }
          }
        }
        if (
          typeof rawCloset.defaultAnesthetic === 'string' &&
          ALLOWED_ANESTHETICS.has(rawCloset.defaultAnesthetic)
        ) {
          nextCloset.defaultAnesthetic = rawCloset.defaultAnesthetic as SupplyCloset['defaultAnesthetic'];
        }

        const mergedOptions: Partial<Record<SupplyOptionKey, string[]>> = {
          ...(prev.supplyCloset.supplyOptions ?? {}),
        };
        if (
          rawCloset.supplyOptions &&
          typeof rawCloset.supplyOptions === 'object' &&
          !Array.isArray(rawCloset.supplyOptions)
        ) {
          const rawOpts = rawCloset.supplyOptions as Record<string, unknown>;
          for (const key of ALLOWED_SUPPLY_OPTION_KEYS) {
            if (!Object.prototype.hasOwnProperty.call(rawOpts, key)) continue;
            const list = rawOpts[key];
            if (Array.isArray(list)) {
              const cleanedList = list
                .map((item) => cleanStr(item, 120))
                .filter((item): item is string => item !== null)
                .slice(0, 40);
              if (cleanedList.length > 0) {
                mergedOptions[key as SupplyOptionKey] = cleanedList;
              }
            }
          }
        }
        nextCloset.supplyOptions = mergedOptions;

        if (Array.isArray(rawCloset.shades) && rawCloset.shades.length > 0) {
          const cleanedShades = rawCloset.shades
            .map((s) => cleanStr(s, 40))
            .filter((s): s is string => s !== null)
            .slice(0, 40);
          if (cleanedShades.length > 0) {
            nextCloset.shades = cleanedShades;
          }
        }

        return {
          ...prev,
          providers: mergedProviders.length > 0 ? mergedProviders : prev.providers,
          assistants: mergedAssistants,
          rxLibrary: mergedRx.length > 0 ? mergedRx : prev.rxLibrary,
          visitMacros:
            mergedMacros && mergedMacros.length > 0 ? mergedMacros : prev.visitMacros,
          supplyCloset: nextCloset,
        };
      });
      setTransferNotice('Imported setup into draft. Click "Save Changes" below to apply.');
    } catch {
      setTransferError('Could not parse JSON setup file.');
    }
  };

  const updateCloset = <K extends keyof SupplyCloset>(key: K, value: SupplyCloset[K]) => {
    setDraft((prev) => ({
      ...prev,
      supplyCloset: {
        ...prev.supplyCloset,
        [key]: value,
      },
    }));
  };

  const addSupplyItems = (key: SupplyOptionKey, rawItems: string[], setFirstAsDefault = false) => {
    const cleaned = rawItems.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length === 0) return;

    setDraft((prev) => {
      const existing = getSupplyOptions(prev.supplyCloset, key);
      const merged = [...existing];
      for (const item of cleaned) {
        if (!merged.some((m) => m.toLowerCase() === item.toLowerCase())) {
          merged.push(item);
        }
      }
      const nextDefault =
        setFirstAsDefault || !prev.supplyCloset[key].trim()
          ? merged[0] || cleaned[0]
          : prev.supplyCloset[key];

      return {
        ...prev,
        supplyCloset: {
          ...prev.supplyCloset,
          [key]: nextDefault,
          supplyOptions: {
            ...(prev.supplyCloset.supplyOptions ?? {}),
            [key]: merged,
          },
        },
      };
    });
  };

  const setDefaultSupplyItem = (key: SupplyOptionKey, value: string) => {
    setDraft((prev) => {
      const existing = getSupplyOptions(prev.supplyCloset, key);
      const nextList = [value, ...existing.filter((item) => item !== value)];
      return {
        ...prev,
        supplyCloset: {
          ...prev.supplyCloset,
          [key]: value,
          supplyOptions: {
            ...(prev.supplyCloset.supplyOptions ?? {}),
            [key]: nextList,
          },
        },
      };
    });
  };

  const removeSupplyItem = (key: SupplyOptionKey, value: string) => {
    setDraft((prev) => {
      const existing = getSupplyOptions(prev.supplyCloset, key);
      const nextList = existing.filter((item) => item !== value);
      if (nextList.length === 0) return prev;
      const nextDefault =
        prev.supplyCloset[key] === value ? nextList[0] : prev.supplyCloset[key];
      return {
        ...prev,
        supplyCloset: {
          ...prev.supplyCloset,
          [key]: nextDefault,
          supplyOptions: {
            ...(prev.supplyCloset.supplyOptions ?? {}),
            [key]: nextList,
          },
        },
      };
    });
  };

  const addShades = (rawItems: string[]) => {
    const cleaned = rawItems.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setDraft((prev) => {
      const existing = getClinicShades(prev.supplyCloset);
      const next = [...existing];
      for (const sh of cleaned) {
        if (!next.some((s) => s.toLowerCase() === sh.toLowerCase())) {
          next.push(sh);
        }
      }
      return {
        ...prev,
        supplyCloset: {
          ...prev.supplyCloset,
          shades: next,
        },
      };
    });
  };

  const removeShade = (shade: string) => {
    setDraft((prev) => {
      const existing = getClinicShades(prev.supplyCloset);
      if (existing.length <= 1) return prev;
      return {
        ...prev,
        supplyCloset: {
          ...prev.supplyCloset,
          shades: existing.filter((s) => s !== shade),
        },
      };
    });
  };

  const handleQuickBulkImport = () => {
    const items = parseBulkItems(bulkText);
    if (items.length === 0) return;
    if (bulkCategory === 'shades') {
      addShades(items);
      setBulkNotice(`Added ${items.length} shade(s) to Clinic Shade Catalog.`);
    } else {
      addSupplyItems(bulkCategory, items);
      const catLabel =
        SUPPLY_CATEGORY_LABELS.find((c) => c.key === bulkCategory)?.label || bulkCategory;
      setBulkNotice(`Imported ${items.length} item(s) into ${catLabel}.`);
    }
    setBulkText('');
  };

  const updateRx = (id: string, patch: Partial<RxPreset>) => {
    setDraft((prev) => ({
      ...prev,
      rxLibrary: prev.rxLibrary.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const addRxPreset = () => {
    const newId = `rx-${Date.now()}`;
    setDraft((prev) => ({
      ...prev,
      rxLibrary: [
        ...prev.rxLibrary,
        {
          id: newId,
          shortLabel: 'New Rx',
          medication: 'Medication Name & Strength',
          disp: '#14',
          sig: '1 tab PO q12h',
          isPenicillinClass: false,
          isControlled: false,
          defaultIndication: 'Odontogenic infection',
          keywords: ['custom'],
        },
      ],
    }));
  };

  const removeRxPreset = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      rxLibrary: prev.rxLibrary.filter((r) => r.id !== id),
    }));
  };

  const updateAssistant = (id: string, patch: Partial<AssistantProfile>) => {
    setCodeError('');
    setDraft((prev) => ({
      ...prev,
      assistants: prev.assistants.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const addAssistant = () => {
    if (!newAssistantName.trim()) return;
    const nextPin =
      newAssistantPin.replace(/\D/g, '').slice(0, 4) ||
      String(1001 + draft.assistants.length);
    const id = `ast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setDraft((prev) => ({
      ...prev,
      assistants: [
        ...prev.assistants,
        {
          id,
          name: newAssistantName.trim(),
          number: newAssistantNumber.trim(),
          pin: nextPin,
        },
      ],
    }));
    setNewAssistantName('');
    setNewAssistantNumber('');
    setNewAssistantPin('');
    setCodeError('');
  };

  const removeAssistant = (id: string) => {
    if (draft.assistants.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      assistants: prev.assistants.filter((a) => a.id !== id),
    }));
  };

  const handleSave = () => {
    const seen = new Set<string>();
    if (draft.doctorPin.length !== 4) {
      setCodeError('Doctor PIN must be exactly 4 digits.');
      setSection('team_security');
      return;
    }
    seen.add(draft.doctorPin);
    for (const ast of draft.assistants) {
      if (ast.pin.length !== 4) {
        setCodeError(`Assistant "${ast.name}" needs a 4-digit login code.`);
        setSection('team_security');
        return;
      }
      if (seen.has(ast.pin)) {
        setCodeError(`Duplicate 4-digit code (${ast.pin}) found. Each assistant and doctor must have a unique code.`);
        setSection('team_security');
        return;
      }
      seen.add(ast.pin);
    }

    const pendingProvider = newProvider.trim();
    let finalProviders = draft.providers
      .map((p) => p.trim())
      .filter(Boolean);
    if (
      pendingProvider &&
      !finalProviders.some((p) => p.toLowerCase() === pendingProvider.toLowerCase())
    ) {
      if (finalProviders.length === 1 && finalProviders[0] === 'Dr. [Primary]') {
        finalProviders = [pendingProvider];
      } else {
        finalProviders = [...finalProviders, pendingProvider];
      }
      setNewProvider('');
    }
    if (finalProviders.length === 0) {
      finalProviders = ['Dr. [Primary]'];
    }

    const cleanedAssistants = draft.assistants.map((ast) => ({
      ...ast,
      name: ast.name.trim(),
      number: ast.number.trim(),
    }));
    const nextDraft: ClinicSettings = {
      ...draft,
      assistants: cleanedAssistants,
      providers: finalProviders,
    };
    setDraft(nextDraft);
    setCodeError('');
    onSaveSettings(nextDraft);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2000);
  };

  const renderSupplyField = (label: string, key: SupplyOptionKey) => {
    const options = getSupplyOptions(draft.supplyCloset, key);
    const inputVal = itemInputs[key] ?? '';
    const isPasting = pasteOpenKey === key;

    return (
      <div
        key={key}
        className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold text-slate-700">
            {label}
            {options.length > 1 && (
              <span className="ml-1.5 font-mono text-[10px] font-semibold text-teal-700 tabular-nums">
                ({options.length} saved)
              </span>
            )}
          </label>
          <button
            type="button"
            onClick={() => {
              setPasteOpenKey(isPasting ? null : key);
              setPasteDraft('');
            }}
            className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <ClipboardPaste className="w-3 h-3" />
            <span>{isPasting ? 'Close' : 'Paste List'}</span>
          </button>
        </div>

        {/* Active Default input */}
        <input
          type="text"
          value={draft.supplyCloset[key]}
          onChange={(e) => updateCloset(key, e.target.value)}
          placeholder="Primary default..."
          className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
        />

        {/* Multi-item chips (click to make default, × to remove) */}
        {options.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {options.map((item) => {
              const isDefault = draft.supplyCloset[key] === item;
              return (
                <div
                  key={item}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                    isDefault
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setDefaultSupplyItem(key, item)}
                    title={isDefault ? 'Primary default' : 'Click to set as default'}
                    className="cursor-pointer text-left"
                  >
                    {isDefault ? `${item} (Default)` : item}
                  </button>
                  {options.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSupplyItem(key, item)}
                      title="Remove item"
                      className={`ml-0.5 cursor-pointer ${
                        isDefault
                          ? 'text-teal-200 hover:text-white'
                          : 'text-slate-400 hover:text-red-600'
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Inline Add another option */}
        <div className="flex gap-1.5">
          <input
            type="text"
            value={inputVal}
            onChange={(e) =>
              setItemInputs((prev) => ({ ...prev, [key]: e.target.value }))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' && inputVal.trim()) {
                e.preventDefault();
                addSupplyItems(key, [inputVal]);
                setItemInputs((prev) => ({ ...prev, [key]: '' }));
              }
            }}
            placeholder={`+ Add another ${label.toLowerCase()}...`}
            className="flex-1 min-w-0 px-2.5 py-1 text-[11px] bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={() => {
              if (!inputVal.trim()) return;
              addSupplyItems(key, [inputVal]);
              setItemInputs((prev) => ({ ...prev, [key]: '' }));
            }}
            className="px-2.5 py-1 text-[11px] font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md whitespace-nowrap cursor-pointer"
          >
            + Add
          </button>
        </div>

        {/* Inline Bulk Paste Box */}
        {isPasting && (
          <div className="p-2.5 bg-white border border-teal-200 rounded-md space-y-2">
            <textarea
              rows={3}
              value={pasteDraft}
              onChange={(e) => setPasteDraft(e.target.value)}
              placeholder="Paste items (one per line or comma-separated)..."
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPasteOpenKey(null);
                  setPasteDraft('');
                }}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const parsed = parseBulkItems(pasteDraft);
                  addSupplyItems(key, parsed);
                  setPasteOpenKey(null);
                  setPasteDraft('');
                }}
                className="px-2.5 py-1 text-[11px] font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md whitespace-nowrap cursor-pointer"
              >
                Import Items
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Clinic Settings &amp; Supplies
            </h2>
            <p className="text-xs text-slate-500">
              Customize clinic materials, shades, Rx favorites, team codes, and multi-PC cloud sync.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Nav */}
        <div className="px-6 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-white">
          <button
            type="button"
            onClick={() => setSection('supply')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              section === 'supply'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Supply Closet &amp; Shades</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('rx')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              section === 'rx'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Pill className="w-3.5 h-3.5" />
            <span>Rx Favorites</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('team_security')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              section === 'team_security'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Assistants, Providers &amp; Security</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {section === 'supply' && (
            <div className="space-y-6">
              {/* Cloud Persistence Banner */}
              <div
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                  cloudUserEmail
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-amber-50/80 border-amber-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {cloudUserEmail ? (
                    <Cloud className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-amber-700 shrink-0" />
                  )}
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {cloudUserEmail
                        ? `Cloud Sync Active (${cloudUserEmail})`
                        : 'Local Browser Only — Sign in to Persist Across Updates & Computers'}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {cloudUserEmail
                        ? 'Synced across clinic computers.'
                        : 'Sign in with Google to sync supplies across clinic computers.'}
                    </div>
                  </div>
                </div>
                {!cloudUserEmail && onSignInGoogle && (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    disabled={cloudSyncing}
                    className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {cloudSyncing ? 'Connecting...' : 'Sign in with Google'}
                  </button>
                )}
              </div>

              {/* Bulk Supply List Importer Bar */}
              <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-teal-950">
                      Multi-Supply Inventory &amp; Bulk List Importer
                    </h3>
                    <p className="text-[11px] text-teal-900">
                      Add multiple composites, bonding agents, cements, crown materials, or shades — then choose any saved item right inside each procedure card.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickImporter((v) => !v);
                      setBulkNotice('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>{showQuickImporter ? 'Hide Bulk Importer' : 'Bulk Paste Supply List'}</span>
                  </button>
                </div>

                {showQuickImporter && (
                  <div className="p-3 bg-white border border-teal-200 rounded-lg space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Target Category
                        </label>
                        <select
                          value={bulkCategory}
                          onChange={(e) =>
                            setBulkCategory(e.target.value as SupplyOptionKey | 'shades')
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                        >
                          {SUPPLY_CATEGORY_LABELS.map((cat) => (
                            <option key={cat.key} value={cat.key}>
                              {cat.label}
                            </option>
                          ))}
                          <option value="shades">Clinical Shade Catalog</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2 text-[11px] text-slate-500">
                        Paste one item per line or comma-separated (e.g. <span className="font-mono">Filtek Supreme Ultra, Estelite Sigma Quick, Harmonize</span>).
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder="Paste your list of materials or shades here..."
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-700">
                        {bulkNotice}
                      </span>
                      <button
                        type="button"
                        onClick={handleQuickBulkImport}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        Import into Selected Category
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Clinical Shade Catalog */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Palette className="w-4 h-4 text-teal-700" />
                    <h3 className="text-xs font-bold text-slate-900">
                      Clinic Shade Catalog ({getClinicShades(draft.supplyCloset).length} shades)
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowShadePaste((v) => !v)}
                      className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <ClipboardPaste className="w-3 h-3" />
                      <span>{showShadePaste ? 'Close Paste' : 'Paste Shades'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          supplyCloset: {
                            ...prev.supplyCloset,
                            shades: DEFAULT_CLINIC_SHADES,
                          },
                        }))
                      }
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                    >
                      Reset Defaults
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {getClinicShades(draft.supplyCloset).map((sh) => (
                    <span
                      key={sh}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-md text-slate-800"
                    >
                      <span>{sh}</span>
                      {getClinicShades(draft.supplyCloset).length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeShade(sh)}
                          title={`Remove shade ${sh}`}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newShade}
                    onChange={(e) => setNewShade(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newShade.trim()) {
                        e.preventDefault();
                        addShades(parseBulkItems(newShade));
                        setNewShade('');
                      }
                    }}
                    placeholder="Add shade(s) e.g. A2B, B1, Bleach XL, 2M1..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newShade.trim()) return;
                      addShades(parseBulkItems(newShade));
                      setNewShade('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    + Add Shade
                  </button>
                </div>

                {showShadePaste && (
                  <div className="p-3 bg-white border border-teal-200 rounded-lg space-y-2">
                    <textarea
                      rows={2}
                      value={shadePasteText}
                      onChange={(e) => setShadePasteText(e.target.value)}
                      placeholder="Paste shades separated by commas or new lines (e.g. A1, A2, A3, B1, C2, BL1, 1M1, 2M2)..."
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          addShades(parseBulkItems(shadePasteText));
                          setShadePasteText('');
                          setShowShadePaste(false);
                        }}
                        className="px-3 py-1 text-xs font-semibold bg-teal-700 text-white rounded-md cursor-pointer"
                      >
                        Import Shades
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Anesthesia & Isolation */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                  Anesthesia &amp; Isolation
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderSupplyField('Topical Anesthetic', 'topicalAnesthetic')}
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Default Local Anesthetic
                    </label>
                    <select
                      value={draft.supplyCloset.defaultAnesthetic}
                      onChange={(e) =>
                        updateCloset('defaultAnesthetic', e.target.value as AnestheticKey)
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                    >
                      <option value="4% Septocaine 1:100k">4% Septocaine 1:100k</option>
                      <option value="2% Lidocaine 1:100k">2% Lidocaine 1:100k</option>
                      <option value="3% Carbocaine Plain">3% Carbocaine Plain</option>
                      <option value="0.5% Marcaine 1:200k">0.5% Marcaine 1:200k</option>
                    </select>
                  </div>
                  {renderSupplyField('Isolation System', 'isolation')}
                  {renderSupplyField('Hemostatic / Retraction', 'hemostaticRetraction')}
                </div>
              </div>

              {/* Direct Restorative */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                  Direct Restorative (Composites, Flowables &amp; Matrices)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderSupplyField('Composite', 'composite')}
                  {renderSupplyField('Flowable', 'flowable')}
                  {renderSupplyField('Matrix System', 'matrixSystem')}
                </div>
              </div>

              {/* Crown, Bridge & Bonding */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                  Crown, Bridge &amp; Bonding
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderSupplyField('Etch', 'etch')}
                  {renderSupplyField('Bonding Agent', 'bondingAgent')}
                  {renderSupplyField('Core Material', 'coreMaterial')}
                  {renderSupplyField('Pulp Liner', 'pulpLiner')}
                  {renderSupplyField('Cavity Disinfectant', 'disinfectant')}
                  {renderSupplyField('Digital Scanner', 'scanner')}
                  {renderSupplyField('Prelim Matrix / PVS', 'prelimMatrix')}
                  {renderSupplyField('Crown Material', 'defaultCrownMaterial')}
                  {renderSupplyField('Temp Material', 'tempMaterial')}
                  {renderSupplyField('Temp Cement', 'tempCement')}
                  {renderSupplyField('Final Cement', 'finalCement')}
                  {renderSupplyField('Dental Lab', 'defaultLab')}
                </div>
              </div>

              {/* Endodontics */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                  Endodontics
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderSupplyField('Rubber Dam', 'rubberDam')}
                  {renderSupplyField('Rotary System', 'rotarySystem')}
                  {renderSupplyField('Irrigants', 'irrigants')}
                  {renderSupplyField('Sealer', 'sealer')}
                  {renderSupplyField('Obturation', 'obturation')}
                  {renderSupplyField('Intracanal Medicament', 'intracanalMedicament')}
                  {renderSupplyField('Temp Access Seal', 'tempAccessSeal')}
                </div>
              </div>

              {/* Surgical, Grafting & Implants */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                  Surgical, Grafting &amp; Implants
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderSupplyField('Bone Graft', 'boneGraft')}
                  {renderSupplyField('Membrane', 'membrane')}
                  {renderSupplyField('Suture', 'suture')}
                  {renderSupplyField('Implant System', 'implantSystem')}
                </div>
              </div>

              {/* Whitening */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                  Whitening
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderSupplyField('Whitening Systems', 'whiteningSystems')}
                </div>
              </div>
            </div>
          )}

          {section === 'rx' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-600">
                  Manage saved office prescriptions.
                </p>
                <button
                  type="button"
                  onClick={addRxPreset}
                  className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Rx Preset</span>
                </button>
              </div>

              <div className="space-y-3">
                {draft.rxLibrary.map((rx) => (
                  <div
                    key={rx.id}
                    className="p-4 border border-slate-200 rounded-lg bg-slate-50 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Button Label
                        </label>
                        <input
                          type="text"
                          value={rx.shortLabel}
                          onChange={(e) => updateRx(rx.id, { shortLabel: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Medication &amp; Strength
                        </label>
                        <input
                          type="text"
                          value={rx.medication}
                          onChange={(e) => updateRx(rx.id, { medication: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Dispense
                        </label>
                        <input
                          type="text"
                          value={rx.disp}
                          onChange={(e) => updateRx(rx.id, { disp: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Sig Instructions
                        </label>
                        <input
                          type="text"
                          value={rx.sig}
                          onChange={(e) => updateRx(rx.id, { sig: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rx.isPenicillinClass}
                              onChange={(e) =>
                                updateRx(rx.id, { isPenicillinClass: e.target.checked })
                              }
                            />
                            <span>PCN Class</span>
                          </label>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-amber-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(rx.isControlled)}
                              onChange={(e) =>
                                updateRx(rx.id, { isControlled: e.target.checked })
                              }
                            />
                            <span>Controlled / PMP</span>
                          </label>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeRxPreset(rx.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Delete Rx"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'team_security' && (() => {
            const hasCustomDoctorPin =
              draft.doctorPin.trim().length >= 4 && draft.doctorPin !== '1234';
            const hasCustomAssistantPins =
              draft.assistants.length > 0 &&
              !draft.assistants.some((a) =>
                ['1001', '1002', '1003', '1004'].includes(a.pin)
              );
            const hasCustomProviders =
              draft.providers.length > 0 &&
              !draft.providers.some((p) => p.includes('[Primary]'));
            const hasCloudSync = Boolean(cloudUserEmail);
            const readinessChecks = [
              {
                id: 'doctor-pin',
                label: 'Doctor Admin PIN changed from default (1234)',
                passed: hasCustomDoctorPin,
              },
              {
                id: 'assistant-pins',
                label: 'Assistant login codes customized (no 1001–1004 defaults)',
                passed: hasCustomAssistantPins,
              },
              {
                id: 'providers',
                label: 'Clinic Provider name(s) customized (no [Primary] placeholder)',
                passed: hasCustomProviders,
              },
              {
                id: 'cloud-sync',
                label: 'Google Cloud Sync active for multi-computer queue',
                passed: hasCloudSync,
              },
            ];
            const passedCount = readinessChecks.filter((c) => c.passed).length;
            const allReady = passedCount === readinessChecks.length;

            return (
            <div className="space-y-7 max-w-2xl">
              {/* Pilot Readiness Checklist */}
              <div
                className={`p-3.5 rounded-xl border space-y-2 ${
                  allReady
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50/70 border-amber-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {allReady ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-900">
                      Clinic Rollout Readiness Check
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold tabular-nums ${
                      allReady ? 'text-emerald-800' : 'text-amber-900'
                    }`}
                  >
                    {passedCount}/{readinessChecks.length} Ready
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {readinessChecks.map((chk) => (
                    <div
                      key={chk.id}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                        chk.passed
                          ? 'bg-white/90 border-emerald-200 text-emerald-950'
                          : 'bg-white/90 border-amber-200 text-amber-950'
                      }`}
                    >
                      {chk.passed ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span>{chk.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Assistants Roster (Individual 4-digit quick login + Name & # on notes) */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Dental Assistants Roster
                  </h3>
                </div>

                {codeError && (
                  <p className="text-xs font-semibold text-red-600" role="alert">
                    {codeError}
                  </p>
                )}

                <div className="space-y-2">
                  {draft.assistants.map((ast) => (
                    <div
                      key={ast.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <div className="sm:col-span-5">
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Assistant Name
                        </label>
                        <input
                          type="text"
                          value={ast.name}
                          onChange={(e) => updateAssistant(ast.id, { name: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Credentials / # (Optional)
                        </label>
                        <input
                          type="text"
                          value={ast.number}
                          onChange={(e) => updateAssistant(ast.id, { number: e.target.value })}
                          placeholder="e.g. RDA #101"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          4-Digit Code
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={ast.pin}
                          onChange={(e) =>
                            updateAssistant(ast.id, {
                              pin: e.target.value.replace(/\D/g, '').slice(0, 4),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono text-center bg-white border border-slate-300 rounded-md tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-0">
                        {draft.assistants.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeAssistant(ast.id)}
                            title="Remove assistant"
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    value={newAssistantName}
                    onChange={(e) => setNewAssistantName(e.target.value)}
                    placeholder="New Assistant Name (e.g. Jordan L.)"
                    className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={newAssistantNumber}
                    onChange={(e) => setNewAssistantNumber(e.target.value)}
                    placeholder="# / License (e.g. RDA #105)"
                    className="w-36 px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={newAssistantPin}
                    onChange={(e) =>
                      setNewAssistantPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="4-digit code"
                    className="w-28 px-3 py-1.5 text-xs font-mono text-center bg-white border border-slate-300 rounded-lg tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={addAssistant}
                    className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Assistant</span>
                  </button>
                </div>
              </div>

              {/* Providers */}
              <div className="space-y-2.5 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-900">
                    Providers List
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Edit name directly or click Set Default for new patient charts
                  </span>
                </div>
                <div className="space-y-2">
                  {draft.providers.map((p, idx) => (
                    <div
                      key={`provider-row-${idx}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input
                        type="text"
                        value={p}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => ({
                            ...prev,
                            providers: prev.providers.map((item, i) =>
                              i === idx ? val : item
                            ),
                          }));
                        }}
                        placeholder="Provider name (e.g. Dr. Smith)"
                        className="flex-1 min-w-[180px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      {idx === 0 ? (
                        <span className="px-2.5 py-1 text-[11px] font-bold bg-teal-50 border border-teal-200 text-teal-800 rounded-md whitespace-nowrap">
                          Primary Default
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => {
                              const picked = prev.providers[idx];
                              const rest = prev.providers.filter((_, i) => i !== idx);
                              return {
                                ...prev,
                                providers: [picked, ...rest],
                              };
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-teal-50 border border-slate-300 text-slate-700 hover:text-teal-800 rounded-md cursor-pointer whitespace-nowrap"
                        >
                          Set Default
                        </button>
                      )}
                      {draft.providers.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              providers: prev.providers.filter((_, i) => i !== idx),
                            }))
                          }
                          title="Remove provider"
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newProvider}
                    onChange={(e) => setNewProvider(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const trimmed = newProvider.trim();
                        if (!trimmed) return;
                        setDraft((prev) => ({
                          ...prev,
                          providers:
                            prev.providers.length === 1 && prev.providers[0] === 'Dr. [Primary]'
                              ? [trimmed]
                              : prev.providers.some((p) => p.toLowerCase() === trimmed.toLowerCase())
                                ? prev.providers
                                : [...prev.providers, trimmed],
                        }));
                        setNewProvider('');
                      }
                    }}
                    placeholder="Add another provider (e.g. Dr. Smith)"
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = newProvider.trim();
                      if (!trimmed) return;
                      setDraft((prev) => ({
                        ...prev,
                        providers:
                          prev.providers.length === 1 && prev.providers[0] === 'Dr. [Primary]'
                            ? [trimmed]
                            : prev.providers.some((p) => p.toLowerCase() === trimmed.toLowerCase())
                              ? prev.providers
                              : [...prev.providers, trimmed],
                      }));
                      setNewProvider('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Doctor Admin PIN */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Shield className="w-3.5 h-3.5 text-teal-700" />
                  <span>Doctor Access Security</span>
                </div>
                <div className="max-w-xs">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Doctor Admin 4-Digit PIN
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={draft.doctorPin}
                    onChange={(e) => {
                      setCodeError('');
                      setDraft((prev) => ({
                        ...prev,
                        doctorPin: e.target.value.replace(/\D/g, '').slice(0, 4),
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              {/* Multi-Computer Cloud Sync & Team Google Access */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-teal-700" />
                      <span>Multi-Computer Cloud Sync &amp; Team Google Access</span>
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Sign in with your clinic Google account on each operatory PC, or authorize additional staff Google emails to share this clinic&apos;s supplies and Dr Review queue.
                    </p>
                  </div>
                  {cloudUserEmail ? (
                    onSignOutGoogle && (
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
                      >
                        Sign Out ({cloudUserEmail})
                      </button>
                    )
                  ) : (
                    onSignInGoogle && (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        disabled={cloudSyncing}
                        className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        {cloudSyncing ? 'Connecting...' : 'Sign in with Google'}
                      </button>
                    )
                  )}
                </div>

                {cloudUserEmail && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-3">
                      <span>
                        <strong className="text-slate-800">Workspace:</strong>{' '}
                        <span className="font-mono">{cloudClinicId || 'primary-clinic'}</span>
                      </span>
                      <span>
                        <strong className="text-slate-800">Cloud Role:</strong>{' '}
                        <span className="uppercase font-semibold text-teal-800">
                          {cloudRole || 'admin'}
                        </span>
                      </span>
                    </div>

                    {cloudRole === 'admin' && onAddClinicInvite && (
                      <div className="space-y-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Authorize Another Staff Google Email
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="email"
                            value={inviteEmail}
                            onChange={(e) => {
                              setInviteEmail(e.target.value);
                              setInviteError('');
                            }}
                            placeholder="e.g. operatory2@clinic.com"
                            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                          <select
                            value={inviteRole}
                            onChange={(e) =>
                              setInviteRole(e.target.value === 'admin' ? 'admin' : 'staff')
                            }
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="staff">Staff (Queue &amp; Macros)</option>
                            <option value="admin">Doctor Admin (Full)</option>
                          </select>
                          <button
                            type="button"
                            disabled={inviteBusy || !inviteEmail.trim()}
                            onClick={async () => {
                              setInviteError('');
                              setInviteBusy(true);
                              try {
                                await onAddClinicInvite(inviteEmail, inviteRole);
                                setInviteEmail('');
                              } catch (err) {
                                setInviteError(
                                  err instanceof Error ? err.message : 'Could not add invite.'
                                );
                              } finally {
                                setInviteBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <MailPlus className="w-3.5 h-3.5" />
                            <span>{inviteBusy ? 'Adding...' : 'Authorize Email'}</span>
                          </button>
                        </div>
                        {inviteError && (
                          <p className="text-[11px] font-medium text-red-600">{inviteError}</p>
                        )}
                      </div>
                    )}

                    {cloudInvites.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Authorized Staff Emails ({cloudInvites.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {cloudInvites.map((inv) => (
                            <span
                              key={inv.inviteId}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-300 rounded-md text-[11px] text-slate-700"
                            >
                              <span>{inv.email}</span>
                              <span className="text-[10px] font-semibold uppercase text-slate-400">
                                {inv.role}
                              </span>
                              {cloudRole === 'admin' && onRemoveClinicInvite && (
                                <button
                                  type="button"
                                  onClick={() => void onRemoveClinicInvite(inv.inviteId)}
                                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="Revoke email access"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {cloudMembers.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Connected Google Accounts ({cloudMembers.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {cloudMembers.map((m) => (
                            <span
                              key={m.uid}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-emerald-50 border border-emerald-200 rounded-md text-[11px] text-emerald-900"
                            >
                              <span>{m.email}</span>
                              <span className="text-[10px] uppercase font-semibold text-emerald-700">
                                {m.role}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Backup & Transfer Office Setup (JSON) */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Backup &amp; Transfer Office Setup (JSON)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Export your Supply Closet, shades, Rx library, providers, and saved Visit Macros to copy between operatory PCs (security PINs are never exported).
                  </p>
                </div>

                <input
                  ref={setupImportInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportClinicSetup}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportClinicSetup}
                    className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700" />
                    <span>Export Setup JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setupImportInputRef.current?.click()}
                    className="px-3.5 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Setup JSON</span>
                  </button>
                </div>

                {transferNotice && (
                  <p className="text-xs font-medium text-emerald-700">{transferNotice}</p>
                )}
                {transferError && (
                  <p className="text-xs font-medium text-red-600" role="alert">
                    {transferError}
                  </p>
                )}
              </div>
            </div>
            );
          })()}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            {savedBanner && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>Settings saved &amp; synced to assistant pages</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
