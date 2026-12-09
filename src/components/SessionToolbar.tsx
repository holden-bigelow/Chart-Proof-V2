import React, { useState } from 'react';
import {
  RotateCcw,
  UserCheck,
  Stethoscope,
  ArrowLeft,
  AlertTriangle,
  Plus,
  X,
  BookmarkPlus,
  PenLine,
  ChevronDown,
  LayoutTemplate,
} from 'lucide-react';
import { DEFAULT_VISIT_MACROS } from '../data/defaults';
import type {
  AssistantProfile,
  ClinicSettings,
  OperatorySession,
  PatientDraftSlot,
  ProcedureCartItem,
  VisitMacro,
} from '../types/clinical';
import {
  formatAssistantSignature,
  summarizeSessionShortLabel,
} from '../utils/noteGenerator';

function hasChartedProcedureData(proc?: ProcedureCartItem): boolean {
  if (!proc) return false;
  if (proc.crownBridge) {
    return (
      proc.crownBridge.teeth.length > 0 ||
      proc.crownBridge.structuralJustifications.length > 0 ||
      proc.crownBridge.coreBuildupEnabled ||
      proc.crownBridge.pulpCapEnabled
    );
  }
  if (proc.directRestorative) {
    return (
      proc.directRestorative.teeth.length > 0 ||
      proc.directRestorative.primaryTeeth.length > 0 ||
      proc.directRestorative.surfaces.length > 0 ||
      Boolean(proc.directRestorative.diagnosis)
    );
  }
  if (proc.endodontics) {
    return (
      proc.endodontics.teeth.length > 0 ||
      Boolean(proc.endodontics.pulpalDiagnosis) ||
      Boolean(proc.endodontics.apicalDiagnosis) ||
      proc.endodontics.canals.some((c) => Boolean(c.workingLengthMm.trim()))
    );
  }
  if (proc.surgicalGrafting) {
    return (
      proc.surgicalGrafting.teeth.length > 0 ||
      Boolean(proc.surgicalGrafting.diagnosis) ||
      Boolean(proc.surgicalGrafting.extractionType)
    );
  }
  if (proc.implants) {
    return (
      proc.implants.teeth.length > 0 ||
      Boolean(proc.implants.diameterLength.trim()) ||
      Boolean(proc.implants.healingAbutmentSize.trim())
    );
  }
  if (proc.removable) {
    return Boolean(proc.removable.arch || proc.removable.prosthesisType);
  }
  if (proc.deliveriesGuards) {
    return (
      proc.deliveriesGuards.teeth.length > 0 ||
      Boolean(proc.deliveriesGuards.guardArch || proc.deliveriesGuards.guardType)
    );
  }
  if (proc.whitening) {
    return Boolean(
      proc.whitening.preOpShade ||
        proc.whitening.postOpShade ||
        proc.whitening.tissueAndConsentVerified
    );
  }
  if (proc.exams) {
    return (
      proc.exams.teeth.length > 0 ||
      Boolean(proc.exams.regionNote.trim()) ||
      proc.exams.chiefComplaints.length > 0 ||
      Boolean(proc.exams.hpiNotes.trim())
    );
  }
  if (proc.scaffold) {
    return (
      proc.scaffold.teeth.length > 0 ||
      Boolean(proc.scaffold.archOrRegion.trim()) ||
      Boolean(proc.scaffold.summaryNotes.trim())
    );
  }
  return false;
}

interface SessionToolbarProps {
  session: OperatorySession;
  settings: ClinicSettings;
  isEditingQueueItem: boolean;
  isDoctorAdmin: boolean;
  patientSlots?: PatientDraftSlot[];
  activeSlotId?: string;
  onSelectSlot?: (slotId: string) => void;
  onAddPatientSlot?: () => void;
  onClosePatientSlot?: (slotId: string) => void;
  onApplyMacro?: (macro: VisitMacro) => void;
  onSaveCurrentAsMacro?: (name: string) => void;
  onDeleteCustomMacro?: (macroId: string) => void;
  onChangeProvider: (provider: string) => void;
  onSelectAssistant: (assistant: AssistantProfile) => void;
  onChangeRoomLabel: (room: string) => void;
  onOpenGuidedDraft?: () => void;
  onSaveAndReturnToQueue: () => void;
  onCancelQueueEdit: () => void;
  onResetPage: () => void;
}

export const SessionToolbar: React.FC<SessionToolbarProps> = ({
  session,
  settings,
  isEditingQueueItem,
  isDoctorAdmin,
  patientSlots = [],
  activeSlotId,
  onSelectSlot,
  onAddPatientSlot,
  onClosePatientSlot,
  onApplyMacro,
  onSaveCurrentAsMacro,
  onDeleteCustomMacro,
  onChangeProvider,
  onSelectAssistant,
  onChangeRoomLabel,
  onOpenGuidedDraft,
  onSaveAndReturnToQueue,
  onCancelQueueEdit,
  onResetPage,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [pendingMacro, setPendingMacro] = useState<VisitMacro | null>(null);
  const [showSaveMacro, setShowSaveMacro] = useState(false);
  const [macroNameDraft, setMacroNameDraft] = useState('');

  const selectedAssistantInList = settings.assistants.some(
    (a) => a.id === session.assistantId
  );
  const macros =
    settings.visitMacros && settings.visitMacros.length > 0
      ? settings.visitMacros
      : DEFAULT_VISIT_MACROS;

  const handleSaveMacroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = macroNameDraft.trim();
    if (!cleaned || !onSaveCurrentAsMacro) return;
    onSaveCurrentAsMacro(cleaned);
    setMacroNameDraft('');
    setShowSaveMacro(false);
  };

  return (
    <div className="space-y-2.5">
      {isEditingQueueItem && (
        <div className="bg-[#164238] text-[#F9F8F5] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium">
            Editing chart from Dr Review — changes sync back when saved.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancelQueueEdit}
              className="px-3 py-1 text-xs font-semibold bg-[#10322A] hover:bg-[#0B251F] text-[#F9F8F5] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSaveAndReturnToQueue}
              className="px-3.5 py-1 text-xs font-semibold bg-[#F9F8F5] text-[#141E1A] hover:bg-white rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Save &amp; Return to Dr Review</span>
            </button>
          </div>
        </div>
      )}

      {/* Single-Surface Operatory Header Card */}
      <div className="studio-card rounded-2xl overflow-hidden">
        {/* Row 1: Patient Slots & Quick Chart Actions */}
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {!isEditingQueueItem && patientSlots.length > 0 && onSelectSlot ? (
              <>
                {patientSlots.map((slot) => {
                  const isActive = slot.slotId === activeSlotId;
                  const shortLabel = summarizeSessionShortLabel(slot.session);
                  return (
                    <div
                      key={slot.slotId}
                      className={`inline-flex items-center rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                          : 'bg-[#F4F2EC] border-[#E6E2D8] text-[#141E1A] hover:bg-[#EAE6DC]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSlot(slot.slotId)}
                        className="px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer tabular-nums"
                      >
                        <span>{slot.slotLabel}</span>
                        <span
                          className={`text-[11px] font-normal max-w-[140px] truncate ${
                            isActive ? 'text-[#D7E6E0]' : 'text-[#57635D]'
                          }`}
                        >
                          · {shortLabel}
                        </span>
                      </button>
                      {patientSlots.length > 1 && onClosePatientSlot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClosePatientSlot(slot.slotId);
                          }}
                          title={`Close ${slot.slotLabel}`}
                          aria-label={`Close ${slot.slotLabel}`}
                          className={`pr-2 pl-0.5 py-1 cursor-pointer ${
                            isActive
                              ? 'text-[#D7E6E0] hover:text-white'
                              : 'text-[#57635D] hover:text-[#9E2A2B]'
                          }`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {onAddPatientSlot && patientSlots.length < 6 && (
                  <button
                    type="button"
                    onClick={onAddPatientSlot}
                    className="px-2.5 py-1 text-xs font-semibold text-[#164238] hover:bg-[#EAF3F0] border border-dashed border-[#C2D9D0] rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Pt</span>
                  </button>
                )}
              </>
            ) : (
              <span className="text-xs font-semibold text-[#141E1A]">
                Chart Staff &amp; Room
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onApplyMacro && (
              <button
                type="button"
                onClick={() => setShowTemplates((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  showTemplates
                    ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#164238]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                <LayoutTemplate className="w-3.5 h-3.5 text-[#164238]" />
                <span>Templates ({macros.length})</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#57635D] transition-transform ${
                    showTemplates ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}

            {!isEditingQueueItem && onOpenGuidedDraft && (
              <button
                type="button"
                onClick={onOpenGuidedDraft}
                title="Write or paste a free-text note draft"
                className="px-2.5 py-1.5 text-xs font-semibold bg-[#EAF3F0] hover:bg-[#DDECE6] border border-[#C2D9D0] text-[#164238] rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Free-Text Draft</span>
              </button>
            )}

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-2.5 py-1.5 text-xs font-semibold text-[#57635D] hover:text-[#9E2A2B] hover:bg-[#FDF2F2] border border-[#E6E2D8] rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Pt</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-[#FDF2F2] border border-[#E9BFC0] rounded-lg px-2.5 py-1">
                <span className="text-xs font-semibold text-[#9E2A2B] whitespace-nowrap">
                  Reset Pt?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetPage();
                    setConfirmReset(false);
                  }}
                  className="px-2 py-0.5 text-xs font-semibold bg-[#9E2A2B] text-white rounded hover:bg-[#822122] cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-0.5 text-xs font-medium text-[#57635D] hover:text-[#141E1A] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Hairline Staff & Room Row (replaces harsh inner gray box) */}
        <div className="px-4 py-2 border-t border-[#E6E2D8] bg-[#F9F8F5]/60 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Stethoscope className="w-3.5 h-3.5 text-[#57635D] shrink-0" />
              <label
                htmlFor="provider-select"
                className="text-xs font-semibold text-[#57635D] whitespace-nowrap"
              >
                Provider
              </label>
              <select
                id="provider-select"
                value={session.provider}
                onChange={(e) => onChangeProvider(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {!settings.providers.includes(session.provider) && session.provider && (
                  <option value={session.provider}>{session.provider}</option>
                )}
                {settings.providers.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden sm:block w-px h-4 bg-[#E6E2D8]" aria-hidden="true" />

            <div className="flex items-center gap-1.5 min-w-0">
              <UserCheck className="w-3.5 h-3.5 text-[#57635D] shrink-0" />
              <label
                htmlFor="assistant-note-select"
                className="text-xs font-semibold text-[#57635D] whitespace-nowrap"
              >
                Assistant
              </label>
              <select
                id="assistant-note-select"
                value={selectedAssistantInList ? session.assistantId : '__custom__'}
                onChange={(e) => {
                  const chosen = settings.assistants.find((a) => a.id === e.target.value);
                  if (chosen) onSelectAssistant(chosen);
                }}
                className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {!selectedAssistantInList && (
                  <option value="__custom__">
                    {formatAssistantSignature(session.assistantName, session.assistantNumber)}
                  </option>
                )}
                {settings.assistants.map((ast) => (
                  <option key={ast.id} value={ast.id}>
                    {formatAssistantSignature(ast.name, ast.number)}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden sm:block w-px h-4 bg-[#E6E2D8]" aria-hidden="true" />

            <div className="flex items-center gap-1.5 min-w-0">
              <label
                htmlFor="chair-room"
                className="text-xs font-medium text-[#57635D] whitespace-nowrap"
              >
                Room
              </label>
              <select
                id="chair-room"
                value={session.operatoryId}
                onChange={(e) => onChangeRoomLabel(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 px-2 py-1 text-xs bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                <option value="Chairside">None</option>
                <option value="Op 1">Op 1</option>
                <option value="Op 2">Op 2</option>
                <option value="Op 3">Op 3</option>
                <option value="Op 4">Op 4</option>
              </select>
            </div>
          </div>

          <span className="text-[11px] text-[#57635D] hidden md:inline">
            Zero-PHI — omit names, DOB &amp; chart IDs
          </span>
        </div>

        {/* Collapsible 1-Tap Visit Templates Drawer */}
        {showTemplates && onApplyMacro && (
          <div className="px-4 py-2.5 border-t border-[#E6E2D8] bg-[#EAF3F0]/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#57635D] mr-1 whitespace-nowrap">
                Templates:
              </span>
              {macros.map((macro) => (
                <div
                  key={macro.id}
                  className="inline-flex items-center rounded-md border border-[#D4CEC0] bg-white hover:border-[#164238] hover:bg-[#EAF3F0] transition-colors"
                >
                  <button
                    type="button"
                    title={macro.description}
                    onClick={() => {
                      if (hasChartedProcedureData(session.procedures[0])) {
                        setPendingMacro(macro);
                      } else {
                        setPendingMacro(null);
                        onApplyMacro(macro);
                        setShowTemplates(false);
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-[#141E1A] whitespace-nowrap cursor-pointer"
                  >
                    {macro.name}
                  </button>
                  {macro.isCustom && isDoctorAdmin && onDeleteCustomMacro && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomMacro(macro.id)}
                      title={`Delete template "${macro.name}"`}
                      className="pr-1.5 py-1 text-[#57635D] hover:text-[#9E2A2B] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {onSaveCurrentAsMacro && session.procedures.length > 0 && (
              showSaveMacro ? (
                <form
                  onSubmit={handleSaveMacroSubmit}
                  className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto"
                >
                  <input
                    type="text"
                    value={macroNameDraft}
                    onChange={(e) => setMacroNameDraft(e.target.value)}
                    placeholder="Template name (e.g. Buildup + Crown)"
                    className="px-2.5 py-1 text-xs bg-white border border-[#D4CEC0] rounded-md flex-1 min-w-0 sm:w-52 focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={!macroNameDraft.trim()}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-[#164238] hover:bg-[#10322A] disabled:opacity-40 text-[#F9F8F5] rounded-md whitespace-nowrap cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSaveMacro(false);
                      setMacroNameDraft('');
                    }}
                    className="px-2 py-1 text-[11px] font-medium text-[#57635D] hover:text-[#141E1A] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSaveMacro(true)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-[#164238] hover:bg-[#DDECE6] rounded-md flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save Current as Template</span>
                </button>
              )
            )}
          </div>
        )}
      </div>

      {pendingMacro && onApplyMacro && (
        <div
          role="alert"
          className="bg-[#FDF6EC] border border-[#E6C89B] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#7D470B]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#9A5B13] shrink-0" />
            <span>
              Apply template <strong>{pendingMacro.name}</strong>? This replaces the current patient&apos;s procedure and anesthesia defaults (keeps vitals).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onApplyMacro(pendingMacro);
                setPendingMacro(null);
                setShowTemplates(false);
              }}
              className="px-3 py-1 font-semibold bg-[#164238] hover:bg-[#10322A] text-[#F9F8F5] rounded-lg cursor-pointer whitespace-nowrap"
            >
              Apply Template
            </button>
            <button
              type="button"
              onClick={() => setPendingMacro(null)}
              className="px-2.5 py-1 font-medium text-[#57635D] hover:text-[#141E1A] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
