import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  HeartPulse,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { PatientBaselineState } from '../types/clinical';
import { detectPhiTypes, redactPhiText } from '../utils/phiGuard';

interface PatientBaselineCardProps {
  baseline: PatientBaselineState;
  presentsFor: string;
  defaultPresentsFor: string;
  onChangePresentsFor: (val: string) => void;
  onChangeBaseline: (updater: (prev: PatientBaselineState) => PatientBaselineState) => void;
}

const cleanDigits = (raw: string) => raw.replace(/\D/g, '').slice(0, 3);

const QUICK_CHIEF_COMPLAINTS = [
  'Asymptomatic / Scheduled Tx',
  'Toothache / Spontaneous Pain',
  'Cold / Sweet Sensitivity',
  'Pain on Biting',
  'Broken Tooth / Lost Filling',
  'Loose Crown',
  'Swelling / Gum Boil',
] as const;

export const PatientBaselineCard: React.FC<PatientBaselineCardProps> = ({
  baseline,
  presentsFor,
  defaultPresentsFor,
  onChangePresentsFor,
  onChangeBaseline,
}) => {
  const [editingPresentsFor, setEditingPresentsFor] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const chiefComplaintText = baseline.chiefComplaint ?? '';

  const phiMatches = Array.from(
    new Set([
      ...detectPhiTypes(presentsFor),
      ...detectPhiTypes(chiefComplaintText),
      ...detectPhiTypes(baseline.medHxNote),
      ...detectPhiTypes(baseline.otherDrugAllergy ?? ''),
    ])
  );

  const hasCustomPresentsFor = presentsFor.trim().length > 0;

  const activeChiefComplaintParts = chiefComplaintText
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  const toggleQuickChiefComplaint = (label: string) => {
    onChangeBaseline((prev) => {
      const current = (prev.chiefComplaint ?? '').trim();
      const parts = current
        ? current
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
        : [];
      const exists = parts.some((p) => p.toLowerCase() === label.toLowerCase());
      const nextParts = exists
        ? parts.filter((p) => p.toLowerCase() !== label.toLowerCase())
        : [...parts, label];
      return {
        ...prev,
        chiefComplaint: nextParts.join(', '),
      };
    });
  };

  const activeAlerts: string[] = [];
  if (baseline.alerts.penicillinAllergy) activeAlerts.push('PCN Allergy');
  if ((baseline.otherDrugAllergy ?? '').trim()) {
    activeAlerts.push(`Allergy: ${(baseline.otherDrugAllergy ?? '').trim()}`);
  }
  if (
    baseline.nkdaConfirmed &&
    !baseline.alerts.penicillinAllergy &&
    !(baseline.otherDrugAllergy ?? '').trim()
  ) {
    activeAlerts.push('NKDA');
  }
  if (baseline.informedConsentSigned) activeAlerts.push('Consent Signed');
  if (baseline.alerts.anticoagulants) activeAlerts.push('Anticoagulants');
  if (baseline.alerts.bisphosphonates) activeAlerts.push('Bisphosphonates');
  if (baseline.alerts.preMedTaken) activeAlerts.push('Pre-Med');

  const vitalsSummary = baseline.bpNotRequired
    ? 'BP not obtained'
    : baseline.systolic && baseline.diastolic
      ? `BP ${baseline.systolic}/${baseline.diastolic}${baseline.heartRate ? ` · HR ${baseline.heartRate}` : ''}`
      : 'Vitals pending';

  return (
    <section className="studio-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          className="flex items-center gap-2 text-left cursor-pointer group"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4 text-[#57635D] group-hover:text-[#164238] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#57635D] group-hover:text-[#164238] shrink-0" />
          )}
          <HeartPulse className="w-4 h-4 text-[#164238] shrink-0" />
          <h2 className="font-display text-base font-medium text-[#141E1A] group-hover:text-[#164238]">
            1. Patient Baseline, Med Alerts &amp; Vitals
          </h2>
        </button>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#57635D] min-w-0">
          {!collapsed && !editingPresentsFor && (
            <>
              {hasCustomPresentsFor ? (
                <span
                  className="px-2 py-0.5 bg-[#EAF3F0] border border-[#C2D9D0] rounded text-[11px] text-[#164238] truncate max-w-[230px]"
                  title={presentsFor}
                >
                  Header: {presentsFor}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setEditingPresentsFor(true)}
                className="text-[11px] font-medium text-[#57635D] hover:text-[#164238] cursor-pointer shrink-0"
              >
                {hasCustomPresentsFor ? 'Edit Header' : 'Custom Visit Header'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#F4F2EC] hover:bg-[#EAE6DC] text-[#141E1A] rounded-md cursor-pointer shrink-0 transition-colors"
          >
            {collapsed ? 'Expand' : 'Collapse'}
          </button>
        </div>
      </div>

      {collapsed && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#57635D] pt-2 border-t border-[#E6E2D8]">
          <span className="px-2 py-0.5 bg-[#F4F2EC] rounded font-mono text-[11px] text-[#141E1A] tabular-nums">
            {vitalsSummary}
          </span>
          <span className="px-2 py-0.5 bg-[#F4F2EC] rounded text-[11px] text-[#141E1A]">
            {baseline.medHxChanged ? 'Med Hx Updated' : 'No Med Hx Changes'}
          </span>
          {chiefComplaintText.trim() && (
            <span className="px-2 py-0.5 bg-[#EAF3F0] border border-[#C2D9D0] rounded text-[11px] text-[#164238] truncate max-w-[300px]">
              CC: {chiefComplaintText.trim()}
            </span>
          )}
          {activeAlerts.map((alert) => (
            <span
              key={alert}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                alert === 'PCN Allergy' || alert.startsWith('Allergy:')
                  ? 'bg-[#FDF2F2] text-[#9E2A2B] border border-[#E9BFC0]'
                  : alert === 'Consent Signed' || alert === 'NKDA'
                    ? 'bg-[#EAF3F0] text-[#1A654A] border border-[#C2D9D0]'
                    : 'bg-[#FDF6EC] text-[#9A5B13] border border-[#E6C89B]'
              }`}
            >
              {alert}
            </span>
          ))}
        </div>
      )}

      {!collapsed && (
        <>
          {editingPresentsFor && (
            <div className="p-3 bg-[#F4F2EC]/80 rounded-xl flex flex-col sm:flex-row sm:items-center gap-2">
              <label
                htmlFor="patient-presents-for"
                className="text-xs font-semibold text-[#141E1A] whitespace-nowrap"
              >
                Custom Visit Header:
              </label>
              <input
                id="patient-presents-for"
                type="text"
                autoFocus
                value={presentsFor}
                onChange={(e) => onChangePresentsFor(e.target.value)}
                placeholder={`Default: ${defaultPresentsFor}`}
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                {hasCustomPresentsFor && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangePresentsFor('');
                      setEditingPresentsFor(false);
                    }}
                    className="px-2 py-1 text-xs font-medium text-[#57635D] hover:text-[#141E1A] cursor-pointer"
                  >
                    Use Auto
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingPresentsFor(false)}
                  className="px-2.5 py-1 text-xs font-semibold bg-[#164238] text-[#F9F8F5] rounded-md hover:bg-[#10322A] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {phiMatches.length > 0 && (
            <div
              role="alert"
              className="px-3.5 py-2.5 bg-[#FDF2F2] border border-[#E9BFC0] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-[#9E2A2B]"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#9E2A2B] shrink-0" />
                <span>
                  <strong>Zero-PHI Alert:</strong> Possible {phiMatches.join(', ')} detected. Remove patient identifiers before saving.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (presentsFor) onChangePresentsFor(redactPhiText(presentsFor));
                  if (baseline.chiefComplaint || baseline.medHxNote) {
                    onChangeBaseline((prev) => ({
                      ...prev,
                      chiefComplaint: prev.chiefComplaint ? redactPhiText(prev.chiefComplaint) : prev.chiefComplaint,
                      medHxNote: prev.medHxNote ? redactPhiText(prev.medHxNote) : prev.medHxNote,
                    }));
                  }
                }}
                className="px-2.5 py-1 text-xs font-semibold bg-[#9E2A2B] hover:bg-[#822122] text-white rounded-md flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Scrub PHI</span>
              </button>
            </div>
          )}

          {/* Chief Complaint (CC) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="patient-chief-complaint"
                className="text-xs font-semibold text-[#141E1A]"
              >
                Chief Complaint (CC) / Reason for Visit
              </label>
              {chiefComplaintText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeBaseline((prev) => ({ ...prev, chiefComplaint: '' }))
                  }
                  className="text-[11px] font-medium text-[#57635D] hover:text-[#141E1A] underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              id="patient-chief-complaint"
              type="text"
              value={chiefComplaintText}
              onChange={(e) =>
                onChangeBaseline((prev) => ({ ...prev, chiefComplaint: e.target.value }))
              }
              placeholder="e.g., Cold sensitivity #19 for 3 days, broken cusp #14, or asymptomatic for scheduled crown"
              className="w-full px-3 py-2 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHIEF_COMPLAINTS.map((chip) => {
                const isSelected = activeChiefComplaintParts.some(
                  (p) => p.toLowerCase() === chip.toLowerCase()
                );
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleQuickChiefComplaint(chip)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-[#F4F2EC]/80 border-[#E6E2D8] text-[#141E1A] hover:bg-[#EAE6DC]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Medical Hx + Vitals Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-[#E6E2D8]">
            <div className="lg:col-span-5 space-y-2">
              <span className="block text-xs font-semibold text-[#57635D]">
                Medical History Status
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onChangeBaseline((prev) => ({ ...prev, medHxChanged: false }))
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    !baseline.medHxChanged
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  No Med Hx Changes
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeBaseline((prev) => ({ ...prev, medHxChanged: true }))
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    baseline.medHxChanged
                      ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  Med Hx Updated
                </button>
              </div>
              {baseline.medHxChanged && (
                <input
                  type="text"
                  value={baseline.medHxNote}
                  onChange={(e) =>
                    onChangeBaseline((prev) => ({ ...prev, medHxNote: e.target.value }))
                  }
                  placeholder="Brief non-PHI update (e.g., started Eliquis 5mg BID; NKDA)"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6C89B] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:ring-2 focus:ring-[#9A5B13]/25"
                />
              )}
            </div>

            <div className="lg:col-span-7 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#57635D]">
                  Pre-Op Vitals (BP &amp; HR)
                </span>
                <div className="flex items-center gap-1.5">
                  {!baseline.bpNotRequired && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeBaseline((prev) => ({
                          ...prev,
                          bpRecheckEnabled: !prev.bpRecheckEnabled,
                        }))
                      }
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                        baseline.bpRecheckEnabled
                          ? 'bg-[#EAF3F0] border-[#164238] text-[#164238]'
                          : 'bg-white border-[#D4CEC0] text-[#57635D] hover:bg-[#F4F2EC]'
                      }`}
                    >
                      {baseline.bpRecheckEnabled ? 'BP Recheck (ON)' : '+ Recheck BP'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onChangeBaseline((prev) => ({
                        ...prev,
                        bpNotRequired: !prev.bpNotRequired,
                        bpDeferredReason: !prev.bpNotRequired
                          ? prev.bpDeferredReason ?? 'non_invasive'
                          : prev.bpDeferredReason,
                      }))
                    }
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                      baseline.bpNotRequired
                        ? 'bg-[#EAF3F0] border-[#164238] text-[#164238]'
                        : 'bg-white border-[#D4CEC0] text-[#57635D] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    BP Not Taken / Non-Invasive
                  </button>
                </div>
              </div>

              {baseline.bpNotRequired && (
                <div className="p-2.5 bg-[#F4F2EC]/80 rounded-xl space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'non_invasive', label: 'Non-Invasive (No Anesthetic)' },
                        { id: 'consult_only', label: 'Exam / Consult Only' },
                        { id: 'patient_declined', label: 'Patient Declined BP' },
                        { id: 'recent_wnl', label: 'Recent Baseline WNL' },
                      ] as const
                    ).map((opt) => {
                      const active = (baseline.bpDeferredReason ?? 'non_invasive') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChangeBaseline((prev) => ({
                              ...prev,
                              bpDeferredReason: opt.id,
                            }))
                          }
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#EAE6DC]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!baseline.bpNotRequired && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2.5 p-2.5 bg-[#F4F2EC]/80 rounded-xl">
                    <div className="flex items-center gap-1.5">
                      <label htmlFor="bp-sys" className="text-xs font-semibold text-[#57635D]">
                        BP
                      </label>
                      <input
                        id="bp-sys"
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        aria-label="Systolic BP"
                        value={baseline.systolic}
                        onChange={(e) =>
                          onChangeBaseline((prev) => ({
                            ...prev,
                            systolic: cleanDigits(e.target.value),
                          }))
                        }
                        placeholder="120"
                        className="w-16 px-2 py-1 text-center text-sm font-mono tabular-nums bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      />
                      <span className="text-sm font-mono text-[#57635D]">/</span>
                      <input
                        id="bp-dia"
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        aria-label="Diastolic BP"
                        value={baseline.diastolic}
                        onChange={(e) =>
                          onChangeBaseline((prev) => ({
                            ...prev,
                            diastolic: cleanDigits(e.target.value),
                          }))
                        }
                        placeholder="78"
                        className="w-16 px-2 py-1 text-center text-sm font-mono tabular-nums bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      />
                      <span className="text-xs text-[#57635D]">mmHg</span>
                    </div>

                    <div className="hidden sm:block w-px h-5 bg-[#E6E2D8]" aria-hidden="true" />

                    <div className="flex items-center gap-1.5">
                      <label htmlFor="hr-bpm" className="text-xs font-semibold text-[#57635D]">
                        HR
                      </label>
                      <input
                        id="hr-bpm"
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        aria-label="Heart Rate"
                        value={baseline.heartRate}
                        onChange={(e) =>
                          onChangeBaseline((prev) => ({
                            ...prev,
                            heartRate: cleanDigits(e.target.value),
                          }))
                        }
                        placeholder="72"
                        className="w-16 px-2 py-1 text-center text-sm font-mono tabular-nums bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      />
                      <span className="text-xs text-[#57635D]">bpm</span>
                    </div>
                  </div>

                  {/* Pop-up BP Recheck Recording */}
                  {baseline.bpRecheckEnabled && (
                    <div className="p-3 bg-[#EAF3F0]/65 border border-[#C2D9D0] rounded-xl space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#141E1A]">
                          Recheck Vitals (Post-Rest Repeat BP)
                        </span>
                        {(() => {
                          const rSys = Number(baseline.recheckSystolic ?? '');
                          const rDia = Number(baseline.recheckDiastolic ?? '');
                          const hasBoth =
                            Boolean(baseline.recheckSystolic?.trim()) &&
                            Boolean(baseline.recheckDiastolic?.trim()) &&
                            !Number.isNaN(rSys) &&
                            !Number.isNaN(rDia);
                          if (!hasBoth) return null;
                          if (rSys >= 180 || rDia >= 120) {
                            return (
                              <span className="text-[11px] font-semibold text-[#9E2A2B] bg-[#FDF2F2] border border-[#E9BFC0] px-2 py-0.5 rounded">
                                &ge;180/120: Defer Elective Care &amp; Urgent MD Eval (911 if symptomatic)
                              </span>
                            );
                          }
                          if (rSys >= 160 || rDia >= 100) {
                            return (
                              <span className="text-[11px] font-semibold text-[#7D470B] bg-[#FDF6EC] border border-[#E6C89B] px-2 py-0.5 rounded">
                                160–179 / 100–119: Proceed w/ Caution, Stress Reduction &amp; &le;0.04 mg Epi
                              </span>
                            );
                          }
                          return (
                            <span className="text-[11px] font-semibold text-[#1A654A] bg-white border border-[#C2D9D0] px-2 py-0.5 rounded">
                              Lowered &lt;160/100
                            </span>
                          );
                        })()}
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label htmlFor="bp-recheck-sys" className="block text-[11px] font-medium text-[#164238] mb-1">
                            Recheck Systolic
                          </label>
                          <input
                            id="bp-recheck-sys"
                            type="text"
                            inputMode="numeric"
                            maxLength={3}
                            value={baseline.recheckSystolic ?? ''}
                            onChange={(e) =>
                              onChangeBaseline((prev) => ({
                                ...prev,
                                recheckSystolic: cleanDigits(e.target.value),
                              }))
                            }
                            placeholder="136"
                            className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#C2D9D0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                          />
                        </div>
                        <div>
                          <label htmlFor="bp-recheck-dia" className="block text-[11px] font-medium text-[#164238] mb-1">
                            Recheck Diastolic
                          </label>
                          <input
                            id="bp-recheck-dia"
                            type="text"
                            inputMode="numeric"
                            maxLength={3}
                            value={baseline.recheckDiastolic ?? ''}
                            onChange={(e) =>
                              onChangeBaseline((prev) => ({
                                ...prev,
                                recheckDiastolic: cleanDigits(e.target.value),
                              }))
                            }
                            placeholder="82"
                            className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#C2D9D0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                          />
                        </div>
                        <div>
                          <label htmlFor="hr-recheck-bpm" className="block text-[11px] font-medium text-[#164238] mb-1">
                            Recheck HR (opt)
                          </label>
                          <input
                            id="hr-recheck-bpm"
                            type="text"
                            inputMode="numeric"
                            maxLength={3}
                            value={baseline.recheckHeartRate ?? ''}
                            onChange={(e) =>
                              onChangeBaseline((prev) => ({
                                ...prev,
                                recheckHeartRate: cleanDigits(e.target.value),
                              }))
                            }
                            placeholder="70"
                            className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#C2D9D0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ADA/AHA >=160/100 or >=180/120 Prompt when not yet rechecked */}
          {!baseline.bpNotRequired &&
            ((Number(baseline.systolic) >= 160 && !Number.isNaN(Number(baseline.systolic))) ||
              (Number(baseline.diastolic) >= 100 && !Number.isNaN(Number(baseline.diastolic)))) &&
            !baseline.bpRecheckEnabled && (() => {
              const sysVal = Number(baseline.systolic);
              const diaVal = Number(baseline.diastolic);
              const isCrisis =
                (!Number.isNaN(sysVal) && sysVal >= 180) ||
                (!Number.isNaN(diaVal) && diaVal >= 120);
              return (
                <div
                  role="alert"
                  className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                    isCrisis
                      ? 'bg-[#FDF2F2] border-[#E9BFC0]'
                      : 'bg-[#FDF6EC] border-[#E6C89B]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isCrisis ? 'text-[#9E2A2B]' : 'text-[#9A5B13]'
                      }`}
                    />
                    <div className={`text-xs ${isCrisis ? 'text-[#731D1E]' : 'text-[#7D470B]'}`}>
                      {isCrisis ? (
                        <>
                          <strong className="font-semibold">
                            ADA/AHA Hypertensive Crisis Threshold (&ge;180/120 mmHg):
                          </strong>{' '}
                          Allow patient to rest 5–10 min and repeat BP. If confirmed &ge;180/120, defer elective care, avoid vasoconstrictors, and refer for prompt medical evaluation (911/EMS if chest pain, neuro deficits, or shortness of breath).
                        </>
                      ) : (
                        <>
                          <strong className="font-semibold">
                            ADA/AHA Stage 2 Hypertension (160–179 / 100–119 mmHg):
                          </strong>{' '}
                          Repeat BP after 5 min quiet rest. If asymptomatic and confirmed &lt;180/120, elective care may proceed with caution using stress reduction, physician follow-up referral, and limiting epinephrine to &le;0.04 mg (max 2 carpules 1:100k).
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeBaseline((prev) => ({ ...prev, bpRecheckEnabled: true }))
                    }
                    className={`px-3 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer shrink-0 ${
                      isCrisis
                        ? 'bg-[#9E2A2B] hover:bg-[#822122]'
                        : 'bg-[#9A5B13] hover:bg-[#7D470B]'
                    }`}
                  >
                    Record Repeat BP
                  </button>
                </div>
              );
            })()}

          {/* Consent & Drug Allergies */}
          <div className="pt-3 border-t border-[#E6E2D8] space-y-2.5">
            <span className="block text-xs font-semibold text-[#141E1A]">
              Informed Consent &amp; Drug Allergies
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                  baseline.informedConsentSigned
                    ? 'bg-[#EAF3F0] border-[#164238] text-[#141E1A]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(baseline.informedConsentSigned)}
                  onChange={(e) =>
                    onChangeBaseline((prev) => ({
                      ...prev,
                      informedConsentSigned: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[#164238] rounded cursor-pointer shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block font-semibold">Informed Consent Signed / Given</strong>
                  <span className="text-[11px] text-[#57635D]">
                    Written consent signed &amp; PARQ risks/benefits/alternatives reviewed
                  </span>
                </span>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                  baseline.nkdaConfirmed &&
                  !baseline.alerts.penicillinAllergy &&
                  !(baseline.otherDrugAllergy ?? '').trim()
                    ? 'bg-[#EAF3F0] border-[#164238] text-[#141E1A]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(
                    baseline.nkdaConfirmed &&
                      !baseline.alerts.penicillinAllergy &&
                      !(baseline.otherDrugAllergy ?? '').trim()
                  )}
                  onChange={(e) =>
                    onChangeBaseline((prev) => ({
                      ...prev,
                      nkdaConfirmed: e.target.checked,
                      ...(e.target.checked
                        ? {
                            otherDrugAllergy: '',
                            alerts: { ...prev.alerts, penicillinAllergy: false },
                          }
                        : {}),
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[#164238] rounded cursor-pointer shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block font-semibold">No Known Drug Allergies (NKDA)</strong>
                  <span className="text-[11px] text-[#57635D]">
                    Verified no medication allergies
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <label
                htmlFor="other-drug-allergy"
                className="text-[11px] font-semibold text-[#57635D] whitespace-nowrap"
              >
                Other Drug Allergies:
              </label>
              <input
                id="other-drug-allergy"
                type="text"
                value={baseline.otherDrugAllergy ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onChangeBaseline((prev) => ({
                    ...prev,
                    otherDrugAllergy: val,
                    ...(val.trim() ? { nkdaConfirmed: false } : {}),
                  }));
                }}
                placeholder="e.g., Sulfa, Codeine, Latex, Lidocaine (leave blank if NKDA)"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              />
            </div>
          </div>

          {/* High-Risk Medical Alert Flags */}
          <div className="pt-3 border-t border-[#E6E2D8] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#57635D]">
              <ShieldAlert className="w-3.5 h-3.5 text-[#57635D]" />
              <span>High-Risk Medical Alert Flags</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeBaseline((prev) => {
                    const nextPcn = !prev.alerts.penicillinAllergy;
                    return {
                      ...prev,
                      ...(nextPcn ? { nkdaConfirmed: false } : {}),
                      alerts: {
                        ...prev.alerts,
                        penicillinAllergy: nextPcn,
                      },
                    };
                  })
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  baseline.alerts.penicillinAllergy
                    ? 'bg-[#9E2A2B] border-[#9E2A2B] text-white'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                Penicillin / Amox Allergy
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeBaseline((prev) => ({
                    ...prev,
                    alerts: {
                      ...prev.alerts,
                      anticoagulants: !prev.alerts.anticoagulants,
                    },
                  }))
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  baseline.alerts.anticoagulants
                    ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                Anticoagulants / Blood Thinners
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeBaseline((prev) => ({
                    ...prev,
                    alerts: {
                      ...prev.alerts,
                      bisphosphonates: !prev.alerts.bisphosphonates,
                    },
                  }))
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  baseline.alerts.bisphosphonates
                    ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                Bisphosphonates / Prolia
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeBaseline((prev) => ({
                    ...prev,
                    alerts: {
                      ...prev.alerts,
                      preMedTaken: !prev.alerts.preMedTaken,
                    },
                    ...(prev.alerts.preMedTaken ? { preMedDispensedInOffice: false } : {}),
                  }))
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  baseline.alerts.preMedTaken && !baseline.preMedDispensedInOffice
                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                Pre-Med Taken
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeBaseline((prev) => {
                    const nextDispensed = !prev.preMedDispensedInOffice;
                    return {
                      ...prev,
                      alerts: {
                        ...prev.alerts,
                        preMedTaken: nextDispensed ? true : prev.alerts.preMedTaken,
                      },
                      preMedDispensedInOffice: nextDispensed,
                    };
                  })
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  baseline.preMedDispensedInOffice
                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                    : 'bg-[#EAF3F0] border-[#C2D9D0] text-[#164238] hover:bg-[#DDECE6]'
                }`}
              >
                {baseline.preMedDispensedInOffice ? '✓ Pre-Med Dispensed In-Office' : '+ Dispensed Pre-Med In-Office'}
              </button>
            </div>

            {baseline.alerts.preMedTaken && (
              <div className="p-3 bg-[#F4F2EC]/80 rounded-xl flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#57635D] mr-1">Regimen:</span>
                  {(
                    [
                      'Amoxicillin 2g PO 1hr prior',
                      'Azithromycin 500mg PO 1hr prior',
                    ] as const
                  ).map((reg) => {
                    const disabled =
                      baseline.alerts.penicillinAllergy && reg.startsWith('Amoxicillin');
                    return (
                      <button
                        key={reg}
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          onChangeBaseline((prev) => ({ ...prev, preMedRegimen: reg }))
                        }
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                          disabled
                            ? 'bg-[#FDF2F2] border-[#E9BFC0] text-[#9E2A2B]/60 line-through cursor-not-allowed'
                            : baseline.preMedRegimen === reg
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5] cursor-pointer'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#EAE6DC] cursor-pointer'
                        }`}
                      >
                        {reg}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#57635D] mr-1">Indication:</span>
                  {(['Prosthetic Joint', 'Cardiac'] as const).map((ind) => (
                    <button
                      key={ind}
                      type="button"
                      onClick={() =>
                        onChangeBaseline((prev) => ({ ...prev, preMedIndication: ind }))
                      }
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        baseline.preMedIndication === ind
                          ? 'bg-[#EAF3F0] border-[#164238] text-[#164238]'
                          : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#EAE6DC]'
                      }`}
                    >
                      {ind}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* X-rays Taken Today */}
          <div className="pt-3 border-t border-[#E6E2D8] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141E1A]">
                X-rays Taken Today
              </span>
              {(baseline.xraysTakenToday?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeBaseline((prev) => ({
                      ...prev,
                      xraysTakenToday: [],
                      xraysNote: '',
                    }))
                  }
                  className="text-[11px] font-medium text-[#57635D] hover:text-[#141E1A] cursor-pointer"
                >
                  Clear X-rays
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  'PA (D0220)',
                  'BW (D0270)',
                  '4 BWX (D0274)',
                  'FMX (D0210)',
                  'Pano (D0330)',
                  'CBCT (D0367)',
                ] as const
              ).map((xray) => {
                const active = (baseline.xraysTakenToday ?? []).includes(xray);
                return (
                  <button
                    key={xray}
                    type="button"
                    onClick={() =>
                      onChangeBaseline((prev) => {
                        const current = prev.xraysTakenToday ?? [];
                        const next = current.includes(xray)
                          ? current.filter((x) => x !== xray)
                          : [...current, xray];
                        return { ...prev, xraysTakenToday: next };
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {xray}
                  </button>
                );
              })}
            </div>
            {(baseline.xraysTakenToday?.length ?? 0) > 0 && (
              <input
                type="text"
                value={baseline.xraysNote ?? ''}
                onChange={(e) =>
                  onChangeBaseline((prev) => ({ ...prev, xraysNote: e.target.value }))
                }
                placeholder="Optional tooth/site or quick note (e.g., #14 PA — no PARL, #19 BW)..."
                className="w-full px-3 py-1.5 text-xs bg-[#F4F2EC]/70 border border-[#E6E2D8] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:border-[#164238]"
              />
            )}
          </div>
        </>
      )}
    </section>
  );
};
