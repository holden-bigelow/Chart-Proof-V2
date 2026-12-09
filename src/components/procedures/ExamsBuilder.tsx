import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Stethoscope, Trash2 } from 'lucide-react';
import type {
  BiteTestResult,
  ColdTestResult,
  ExamToothTestRow,
  ExamsData,
  PalpationTestResult,
  PercussionTestResult,
} from '../../types/clinical';
import { ToothSelector } from '../ToothSelector';
import {
  computeExamsCdt,
  seedDiagnosticTestsWithControls,
} from '../../utils/noteGenerator';

interface ExamsBuilderProps {
  data: ExamsData;
  baselineChiefComplaint?: string;
  baselineXraysTaken?: string[];
  onChange: (updater: (prev: ExamsData) => ExamsData) => void;
}

const CHIEF_COMPLAINT_OPTIONS = [
  'Toothache / Spontaneous pain',
  'Cold / Sweet sensitivity',
  'Pain on biting / chewing',
  'Broken tooth / Lost filling',
  'Loose / Debonded crown',
  'Facial / Gingival swelling',
  'Post-op concern / Dry socket',
  'Trauma / Chipped tooth',
];

const RADIOGRAPHS_LIMITED = [
  'Periapical (PA) — D0220',
  'Bitewing (BW) — D0270',
  'Panoramic — D0330',
  'Limited CBCT — D0367',
  'No new radiographs (existing reviewed)',
];

const RADIOGRAPHS_ROUTINE = [
  'FMX — D0210',
  '4 Bitewings (BWX) — D0274',
  'Panoramic — D0330',
  'Periapical(s) — D0220',
  'No radiographs taken today',
];

const RADIOGRAPHIC_FINDINGS = [
  'No PARL / Intact lamina dura',
  'Periapical radiolucency (PARL) noted',
  'Widened PDL space',
  'Deep caries approaching pulp',
  'Recurrent decay under margin',
  'Vertical / horizontal bone loss',
  'Root fracture / vertical bone defect suspected',
  'Impacted / partially erupted tooth',
];

const CLINICAL_FINDINGS = [
  'Gross caries / open lesion',
  'Fractured cusp / cracked restoration',
  'Localized swelling / fluctuance',
  'Sinus tract / fistula present',
  'Mobility (Class I–III)',
  'Deep isolated periodontal pocket',
  'Crown / Temp debonded intact',
  'Soft tissue WNL',
];

const EO_IO_ROUTINE = [
  'EO/IO soft tissues WNL; oral cancer screening negative',
  'TMJ WNL; no clicking or crepitus',
  'Localized gingival inflammation / plaque',
  'Wear facets / bruxism / abfraction noted',
];

const WORKING_DIAGNOSES_LIMITED = [
  'Symptomatic Irreversible Pulpitis',
  'Reversible Pulpitis',
  'Pulp Necrosis w/ Apical Periodontitis',
  'Acute Apical Abscess',
  'Cracked Tooth Syndrome / Fractured Cusp',
  'Non-Restorable Tooth',
  'Recementable / Debonded Crown',
  'Localized Periodontitis / Pericoronitis',
  'Structural Compromise — Needs Full-Coverage Crown',
];

const TX_PLANS_LIMITED = [
  'Scheduled Root Canal Therapy (or Endo referral)',
  'Scheduled Extraction (+/- Socket Bone Graft)',
  'Scheduled Crown Prep & Core Buildup',
  'Scheduled Direct Composite Restoration',
  'Re-cemented Crown / Placed Sedative Temporary',
  'Prescribed Antibiotic / Analgesic (see Prescriptions)',
  'Patient elected observation / declined immediate tx',
  'Treatment options, risks & prognosis reviewed',
];

const TX_PLANS_ROUTINE = [
  'No active caries; routine 6-month recare',
  'Restorative / crown treatment needs reviewed & phased',
  'Periodontal therapy (SRP / Perio Maint) recommended',
  'Endo / surgical / specialist referral discussed',
  'Oral hygiene & preventive care reinforced',
];

const COLD_OPTIONS: ColdTestResult[] = [
  'Not Tested',
  'Normal (+)',
  'Lingering Pain (++)',
  'No Response (-)',
];

const PERCUSSION_OPTIONS: PercussionTestResult[] = [
  'Not Tested',
  'WNL (-)',
  'Tender (+)',
  'Severely Tender (++)',
];

const PALPATION_OPTIONS: PalpationTestResult[] = [
  'Not Tested',
  'WNL (-)',
  'Tender (+)',
  'Swelling / Fluctuance',
];

const BITE_OPTIONS: BiteTestResult[] = [
  'Not Tested',
  'WNL (-)',
  'Pain on Release (+)',
];

const LIMITED_EXAM_PATHWAYS = [
  {
    id: 'pulpitis_rct',
    label: 'Symptomatic Pulpitis / RCT',
    radiographicFindings: ['Deep caries approaching pulp'],
    clinicalFindings: ['Gross caries / open lesion'],
    diagnoses: ['Symptomatic Irreversible Pulpitis'],
    txPlanItems: [
      'Scheduled Root Canal Therapy (or Endo referral)',
      'Treatment options, risks & prognosis reviewed',
    ],
  },
  {
    id: 'fractured_crown',
    label: 'Fractured Cusp / Needs Crown',
    radiographicFindings: ['No PARL / Intact lamina dura'],
    clinicalFindings: ['Fractured cusp / cracked restoration'],
    diagnoses: [
      'Cracked Tooth Syndrome / Fractured Cusp',
      'Structural Compromise — Needs Full-Coverage Crown',
    ],
    txPlanItems: [
      'Scheduled Crown Prep & Core Buildup',
      'Treatment options, risks & prognosis reviewed',
    ],
  },
  {
    id: 'debonded_recement',
    label: 'Loose Crown / Recement',
    radiographicFindings: ['No PARL / Intact lamina dura'],
    clinicalFindings: ['Crown / Temp debonded intact'],
    diagnoses: ['Recementable / Debonded Crown'],
    txPlanItems: [
      'Re-cemented Crown / Placed Sedative Temporary',
      'Treatment options, risks & prognosis reviewed',
    ],
  },
  {
    id: 'nonrestorable_ext',
    label: 'Non-Restorable / Extraction',
    radiographicFindings: ['Deep caries approaching pulp'],
    clinicalFindings: ['Gross caries / open lesion'],
    diagnoses: ['Non-Restorable Tooth'],
    txPlanItems: [
      'Scheduled Extraction (+/- Socket Bone Graft)',
      'Treatment options, risks & prognosis reviewed',
    ],
  },
  {
    id: 'abscess_swelling',
    label: 'Abscess / Swelling + Rx',
    radiographicFindings: ['Periapical radiolucency (PARL) noted'],
    clinicalFindings: ['Localized swelling / fluctuance'],
    diagnoses: [
      'Pulp Necrosis w/ Apical Periodontitis',
      'Acute Apical Abscess',
    ],
    txPlanItems: [
      'Scheduled Root Canal Therapy (or Endo referral)',
      'Prescribed Antibiotic / Analgesic (see Prescriptions)',
      'Treatment options, risks & prognosis reviewed',
    ],
  },
] as const;

export const ExamsBuilder: React.FC<ExamsBuilderProps> = ({
  data,
  baselineChiefComplaint = '',
  baselineXraysTaken = [],
  onChange,
}) => {
  const cleanBaselineCC = baselineChiefComplaint.trim();
  const hasDrContent =
    (data.diagnosticTests?.length ?? 0) > 0 ||
    data.radiographicFindings.length > 0 ||
    data.clinicalFindings.length > 0 ||
    data.eoIoFindings.length > 0 ||
    Boolean(data.perioScreening) ||
    data.diagnoses.length > 0 ||
    data.txPlanItems.length > 0 ||
    Boolean(data.customPlanNotes.trim()) ||
    data.examDiscussedVerified;

  const [doctorSectionOpen, setDoctorSectionOpen] = useState<boolean>(hasDrContent);
  const [vitalityTestingOpen, setVitalityTestingOpen] = useState<boolean>(
    (data.diagnosticTests?.length ?? 0) > 0
  );
  const [showExtraSymptomChips, setShowExtraSymptomChips] = useState<boolean>(
    data.chiefComplaints.length > 0
  );

  const cdt = computeExamsCdt(data);
  const isProblemFocused =
    data.subtype === 'limited_d0140' || data.subtype === 'detailed_d0160';

  const diagnosticRows = data.diagnosticTests ?? [];

  const applyLimitedPathway = (
    pathway: (typeof LIMITED_EXAM_PATHWAYS)[number]
  ) => {
    onChange((prev) => ({
      ...prev,
      radiographicFindings: [...pathway.radiographicFindings],
      clinicalFindings: [...pathway.clinicalFindings],
      diagnoses: [...pathway.diagnoses],
      txPlanItems: [...pathway.txPlanItems],
      examDiscussedVerified: true,
    }));
  };

  const toggleItem = (
    field:
      | 'chiefComplaints'
      | 'radiographsTaken'
      | 'radiographicFindings'
      | 'clinicalFindings'
      | 'eoIoFindings'
      | 'diagnoses'
      | 'txPlanItems',
    value: string
  ) => {
    onChange((prev) => {
      const list = prev[field];
      const exists = list.includes(value);
      return {
        ...prev,
        [field]: exists ? list.filter((i) => i !== value) : [...list, value],
      };
    });
  };

  const addBlankDiagnosticRow = () => {
    const newRow: ExamToothTestRow = {
      id: `test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      toothLabel: '',
      isControl: false,
      cold: 'Not Tested',
      percussion: 'Not Tested',
      palpation: 'Not Tested',
      bite: 'Not Tested',
    };
    onChange((prev) => ({
      ...prev,
      diagnosticTests: [...(prev.diagnosticTests ?? []), newRow],
    }));
  };

  const seedControlsFromTeeth = () => {
    onChange((prev) => ({
      ...prev,
      diagnosticTests: seedDiagnosticTestsWithControls(
        prev.teeth,
        prev.diagnosticTests ?? []
      ),
    }));
  };

  const updateDiagnosticRow = (
    id: string,
    patch: Partial<ExamToothTestRow>
  ) => {
    onChange((prev) => ({
      ...prev,
      diagnosticTests: (prev.diagnosticTests ?? []).map((row) =>
        row.id === id ? { ...row, ...patch } : row
      ),
    }));
  };

  const removeDiagnosticRow = (id: string) => {
    onChange((prev) => ({
      ...prev,
      diagnosticTests: (prev.diagnosticTests ?? []).filter((row) => row.id !== id),
    }));
  };

  return (
    <div className="space-y-4">
      {/* Exam Type Subtype + Live CDT */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg">
          {(
            [
              { id: 'limited_d0140', label: 'Limited Exam (D0140)' },
              { id: 'comp_d0150', label: 'Comprehensive (D0150)' },
              { id: 'periodic_d0120', label: 'Periodic (D0120)' },
              { id: 'detailed_d0160', label: 'Detailed / Ext. (D0160)' },
            ] as const
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, subtype: sub.id }))}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                data.subtype === sub.id
                  ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                  : 'text-[#57635D] hover:text-[#141E1A] border border-transparent'
              }`}
            >
              {sub.label}
            </button>
          ))}
        </div>

        <span className="px-2.5 py-1 text-xs font-mono font-bold bg-[#EAF3F0] border border-[#C2D9D0] text-[#164238] rounded-md tabular-nums">
          {cdt.code} · {cdt.desc}
        </span>
      </div>

      {/* 1-CLICK STANDALONE PERIODIC EXAM PRESETS (Doctor Exam Separate From Hygiene) */}
      {data.subtype === 'periodic_d0120' && (
        <div className="p-4 bg-[#F4F2EC]/75 rounded-xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-editorial text-sm font-medium text-[#164238]">
                Quick Standalone Doctor Periodic Exam (D0120)
              </span>
              <p className="text-[11px] text-[#57635D]">
                One tap fills a clean, standalone Dr. periodic exam note — completely separate from hygiene.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  label: 'Healthy Recall WNL (6-Mo)',
                  rads: ['4 Bitewings (BWX) — D0274'],
                  radFindings: ['No PARL / Intact lamina dura'],
                  clinFindings: ['Soft tissue WNL'],
                  eoIo: [
                    'EO/IO soft tissues WNL; oral cancer screening negative',
                    'TMJ WNL; no clicking or crepitus',
                  ],
                  perio: 'Generalized 1–3mm; minimal BOP',
                  tx: [
                    'No active caries; routine 6-month recare',
                    'Oral hygiene & preventive care reinforced',
                  ],
                },
                {
                  label: 'Recall WNL (No New X-Rays)',
                  rads: ['No radiographs taken today'],
                  radFindings: ['No PARL / Intact lamina dura'],
                  clinFindings: ['Soft tissue WNL'],
                  eoIo: [
                    'EO/IO soft tissues WNL; oral cancer screening negative',
                    'TMJ WNL; no clicking or crepitus',
                  ],
                  perio: 'Generalized 1–3mm; minimal BOP',
                  tx: [
                    'No active caries; routine 6-month recare',
                    'Oral hygiene & preventive care reinforced',
                  ],
                },
                {
                  label: 'Recall + Decay / Restorative Needed',
                  rads: ['4 Bitewings (BWX) — D0274'],
                  radFindings: ['Recurrent decay under margin'],
                  clinFindings: ['Soft tissue WNL'],
                  eoIo: ['EO/IO soft tissues WNL; oral cancer screening negative'],
                  perio: 'Generalized 1–3mm; minimal BOP',
                  tx: [
                    'Restorative / crown treatment needs reviewed & phased',
                    'Oral hygiene & preventive care reinforced',
                  ],
                },
                {
                  label: 'Perio Maintenance Stable',
                  rads: ['No radiographs taken today'],
                  radFindings: ['Vertical / horizontal bone loss'],
                  clinFindings: ['Soft tissue WNL'],
                  eoIo: ['EO/IO soft tissues WNL; oral cancer screening negative'],
                  perio: 'Localized 4–5mm w/ mild BOP',
                  tx: [
                    'Periodontal therapy (SRP / Perio Maint) recommended',
                    'Oral hygiene & preventive care reinforced',
                  ],
                },
              ] as const
            ).map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setDoctorSectionOpen(true);
                  onChange((prev) => ({
                    ...prev,
                    radiographsTaken: [...preset.rads],
                    radiographicFindings: [...preset.radFindings],
                    clinicalFindings: [...preset.clinFindings],
                    eoIoFindings: [...preset.eoIo],
                    perioScreening: preset.perio,
                    txPlanItems: [...preset.tx],
                    examDiscussedVerified: true,
                  }));
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-[#D4CEC0] text-[#141E1A] hover:bg-[#164238] hover:text-[#F9F8F5] hover:border-[#164238] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 1: ASSISTANT INTAKE */}
      <div className="p-3.5 bg-[#F4F2EC]/75 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#141E1A] uppercase tracking-wide">
            1. Assistant Intake
          </span>
          <span className="text-[11px] font-medium text-[#57635D]">
            Capture site, complaint &amp; X-rays, then send to Dr Review for Doctor exam
          </span>
        </div>

        {/* Tooth / Region Selector */}
        <div className="space-y-2.5">
          <ToothSelector
            selectedTeeth={data.teeth}
            onChangeTeeth={(teeth) => onChange((prev) => ({ ...prev, teeth }))}
            multiSelect
            label={
              isProblemFocused
                ? 'Tooth / Teeth of Concern (or enter Region below)'
                : 'Focus Tooth / Teeth (Optional)'
            }
          />
          <div>
            <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
              Or Region / Arch Note (e.g. UR Quadrant, Full Mouth, Gingiva)
            </label>
            <input
              type="text"
              value={data.regionNote}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, regionNote: e.target.value }))
              }
              placeholder={
                isProblemFocused
                  ? 'e.g. UR Posterior / Mandibular Anterior'
                  : 'e.g. Full Mouth / Routine Recare'
              }
              className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            />
          </div>
        </div>

        {/* HPI Details / Chief Complaint for problem-focused */}
        {isProblemFocused && (
          <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#141E1A]">
                {cleanBaselineCC
                  ? 'HPI Onset / Triggers (Optional)'
                  : 'Chief Complaint (CC) & HPI'}{' '}
                {!cleanBaselineCC && data.chiefComplaints.length === 0 && (
                  <span className="text-[#9E2A2B]">*</span>
                )}
              </span>
              {cleanBaselineCC && (
                <button
                  type="button"
                  onClick={() => setShowExtraSymptomChips((prev) => !prev)}
                  className="text-[11px] font-semibold text-[#164238] hover:text-[#10322A] cursor-pointer"
                >
                  {showExtraSymptomChips ? 'Hide Symptom Tags' : '+ Add Symptom Tags'}
                </button>
              )}
            </div>

            {cleanBaselineCC && (
              <div className="px-2.5 py-1.5 bg-[#EAF3F0] border border-[#C2D9D0] rounded-lg text-[11px] text-[#141E1A]">
                <strong className="font-semibold text-[#164238]">Baseline CC:</strong>{' '}
                &ldquo;{cleanBaselineCC}&rdquo;
              </div>
            )}

            {(!cleanBaselineCC || showExtraSymptomChips) && (
              <div className="flex flex-wrap gap-1.5">
                {CHIEF_COMPLAINT_OPTIONS.map((cc) => {
                  const active = data.chiefComplaints.includes(cc);
                  return (
                    <button
                      key={cc}
                      type="button"
                      onClick={() => toggleItem('chiefComplaints', cc)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                          : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                      }`}
                    >
                      {cc}
                    </button>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              value={data.hpiNotes}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, hpiNotes: e.target.value }))
              }
              placeholder="Onset / duration / triggers (e.g., Started 3 days ago; lingering pain to cold)"
              className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            />
          </div>
        )}

        {/* Radiographs Taken */}
        <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
          <span className="block text-xs font-bold text-[#141E1A]">
            Radiographs Taken Today
          </span>
          {baselineXraysTaken.length > 0 && (
            <div className="px-2.5 py-1.5 bg-[#EAF3F0] border border-[#C2D9D0] rounded-lg text-[11px] text-[#141E1A]">
              <strong className="font-semibold text-[#164238]">Baseline X-rays:</strong>{' '}
              {baselineXraysTaken.join(', ')}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {(isProblemFocused ? RADIOGRAPHS_LIMITED : RADIOGRAPHS_ROUTINE).map(
              (rad) => {
                const active = data.radiographsTaken.includes(rad);
                return (
                  <button
                    key={rad}
                    type="button"
                    onClick={() => toggleItem('radiographsTaken', rad)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {rad}
                  </button>
                );
              }
            )}
          </div>
        </div>
      </div>

      {/* SECTION 2: DOCTOR EXAM, MULTI-TOOTH TESTING & PLAN (OPTIONAL FOR ASSISTANT) */}
      <div className="border border-[#E6E2D8] rounded-xl bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setDoctorSectionOpen((prev) => !prev)}
          className="w-full px-4 py-3 bg-[#F4F2EC] hover:bg-[#EDEAE0] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            {doctorSectionOpen ? (
              <ChevronDown className="w-4 h-4 text-[#57635D]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#57635D]" />
            )}
            <Stethoscope className="w-4 h-4 text-[#164238]" />
            <span className="text-xs font-bold text-[#141E1A]">
              2. Doctor Clinical Exam, Multi-Tooth Testing &amp; Plan
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#57635D]">
            Optional for Assistant · Completed Chairside or in Dr Review
          </span>
        </button>

        {doctorSectionOpen && (
          <div className="p-4 space-y-4 border-t border-[#E6E2D8]">
            {isProblemFocused ? (
              <>
                {/* 1-Tap Limited Exam Clinical Pathways */}
                <div className="p-3 bg-[#EAF3F0]/65 border border-[#C2D9D0] rounded-xl space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#141E1A]">
                      1-Tap Limited Exam Scenarios
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {LIMITED_EXAM_PATHWAYS.map((pathway) => (
                      <button
                        key={pathway.id}
                        type="button"
                        onClick={() => applyLimitedPathway(pathway)}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-white hover:bg-[#164238] hover:text-[#F9F8F5] hover:border-[#164238] border border-[#C2D9D0] text-[#141E1A] rounded-lg transition-colors cursor-pointer"
                      >
                        {pathway.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Multi-Tooth Diagnostic & Cold Testing (Expandable) */}
                <div className="border border-[#E6E2D8] rounded-xl bg-[#F4F2EC]/75 overflow-hidden">
                  <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setVitalityTestingOpen((prev) => !prev)}
                      className="flex items-center gap-1.5 text-left cursor-pointer"
                    >
                      {vitalityTestingOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#57635D]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#57635D]" />
                      )}
                      <span className="text-xs font-bold text-[#141E1A]">
                        Cold / Percussion / Vitality Testing
                      </span>
                      <span className="text-[11px] text-[#57635D] tabular-nums">
                        ({diagnosticRows.length > 0 ? `${diagnosticRows.length} tooth row(s)` : 'Optional · Expand if Endo/Pain eval'})
                      </span>
                    </button>
                    <div className="flex flex-wrap gap-1.5">
                      {data.teeth.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setVitalityTestingOpen(true);
                            seedControlsFromTeeth();
                          }}
                          className="px-2 py-1 text-[11px] font-semibold bg-[#EAF3F0] border border-[#C2D9D0] text-[#164238] hover:bg-[#DCEBE5] rounded-md cursor-pointer transition-colors"
                        >
                          + Load w/ Controls
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setVitalityTestingOpen(true);
                          addBlankDiagnosticRow();
                        }}
                        className="px-2 py-1 text-[11px] font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC] rounded-md flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Tooth</span>
                      </button>
                    </div>
                  </div>

                  {vitalityTestingOpen && (
                    <div className="p-3 border-t border-[#E6E2D8] bg-white">
                  {diagnosticRows.length === 0 ? (
                    <div className="p-3 bg-[#F4F2EC]/60 border border-dashed border-[#D4CEC0] rounded-lg text-xs text-[#57635D] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        No diagnostic test teeth added yet. Click &ldquo;Add Tooth&rdquo; or &ldquo;+ Load w/ Controls&rdquo; when vitality testing is performed.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {diagnosticRows.map((row) => (
                        <div
                          key={row.id}
                          className="p-3 bg-[#F4F2EC]/75 rounded-xl space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={row.toothLabel}
                                onChange={(e) =>
                                  updateDiagnosticRow(row.id, {
                                    toothLabel: e.target.value,
                                  })
                                }
                                placeholder="Tooth # (e.g. #19)"
                                className="w-28 px-2.5 py-1 text-xs font-mono font-bold bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateDiagnosticRow(row.id, {
                                    isControl: !row.isControl,
                                  })
                                }
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                                  row.isControl
                                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                    : 'bg-white border-[#D4CEC0] text-[#57635D] hover:bg-[#F4F2EC]'
                                }`}
                              >
                                {row.isControl ? 'Control Tooth' : 'Mark as Control'}
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeDiagnosticRow(row.id)}
                              title="Remove tooth row"
                              className="p-1 text-[#57635D] hover:text-[#9E2A2B] cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <div>
                              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                                Cold (Endo-Ice)
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {COLD_OPTIONS.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      updateDiagnosticRow(row.id, { cold: opt })
                                    }
                                    className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                                      row.cold === opt
                                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                                Percussion
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {PERCUSSION_OPTIONS.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      updateDiagnosticRow(row.id, { percussion: opt })
                                    }
                                    className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                                      row.percussion === opt
                                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                                Palpation
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {PALPATION_OPTIONS.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      updateDiagnosticRow(row.id, { palpation: opt })
                                    }
                                    className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                                      row.palpation === opt
                                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                                Bite / Tooth Sleuth
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {BITE_OPTIONS.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      updateDiagnosticRow(row.id, { bite: opt })
                                    }
                                    className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                                      row.bite === opt
                                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                    </div>
                  )}
                </div>

                {/* Radiographic Interpretation */}
                <div className="space-y-2 pt-3 border-t border-[#E6E2D8]">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    Radiographic Interpretation
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {RADIOGRAPHIC_FINDINGS.map((finding) => {
                      const active = data.radiographicFindings.includes(finding);
                      return (
                        <button
                          key={finding}
                          type="button"
                          onClick={() => toggleItem('radiographicFindings', finding)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                          }`}
                        >
                          {finding}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Clinical Observations */}
                <div className="space-y-2 pt-3 border-t border-[#E6E2D8]">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    Clinical Observations
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {CLINICAL_FINDINGS.map((cf) => {
                      const active = data.clinicalFindings.includes(cf);
                      return (
                        <button
                          key={cf}
                          type="button"
                          onClick={() => toggleItem('clinicalFindings', cf)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                          }`}
                        >
                          {cf}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Assessment / Working Diagnosis */}
                <div className="space-y-2 pt-3 border-t border-[#E6E2D8]">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    Assessment / Working Diagnosis
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WORKING_DIAGNOSES_LIMITED.map((dx) => {
                      const active = data.diagnoses.includes(dx);
                      return (
                        <button
                          key={dx}
                          type="button"
                          onClick={() => toggleItem('diagnoses', dx)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                          }`}
                        >
                          {dx}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Plan & Immediate Action */}
                <div className="space-y-2 pt-3 border-t border-[#E6E2D8]">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    Treatment Plan &amp; Next Steps
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {TX_PLANS_LIMITED.map((plan) => {
                      const active = data.txPlanItems.includes(plan);
                      return (
                        <button
                          key={plan}
                          type="button"
                          onClick={() => toggleItem('txPlanItems', plan)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                          }`}
                        >
                          {plan}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={data.customPlanNotes}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        customPlanNotes: e.target.value,
                      }))
                    }
                    placeholder="Optional custom plan notes (e.g., Temp recemented w/ TempBond NE; advised crown ASAP)..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    EO/IO &amp; Oral Cancer Screening
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {EO_IO_ROUTINE.map((item) => {
                      const active = data.eoIoFindings.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleItem('eoIoFindings', item)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-[#E6E2D8]">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    Periodontal Screening
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        'Generalized 1–3mm; minimal BOP',
                        'Localized 4–5mm w/ mild BOP',
                        'Generalized periodontitis (5mm+ pockets)',
                      ] as const
                    ).map((perio) => (
                      <button
                        key={perio}
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({ ...prev, perioScreening: perio }))
                        }
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          data.perioScreening === perio
                            ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                            : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                        }`}
                      >
                        {perio}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-[#E6E2D8]">
                  <span className="block text-xs font-bold text-[#141E1A]">
                    Findings, Treatment Plan &amp; Recall
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {TX_PLANS_ROUTINE.map((plan) => {
                      const active = data.txPlanItems.includes(plan);
                      return (
                        <button
                          key={plan}
                          type="button"
                          onClick={() => toggleItem('txPlanItems', plan)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                              : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                          }`}
                        >
                          {plan}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={data.customPlanNotes}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        customPlanNotes: e.target.value,
                      }))
                    }
                    placeholder="Optional findings or treatment plan notes..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                  />
                </div>
              </>
            )}

            {/* Doctor Discussion & Red-Flag Attestation */}
            <label
              className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                data.examDiscussedVerified
                  ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
                  : 'bg-[#F4F2EC]/75 border-[#E6E2D8] text-[#57635D]'
              }`}
            >
              <input
                type="checkbox"
                checked={data.examDiscussedVerified}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    examDiscussedVerified: e.target.checked,
                  }))
                }
                className="rounded border-[#D4CEC0] accent-[#164238] mt-0.5"
              />
              <span>
                {isProblemFocused
                  ? 'Clinical findings, radiographic interpretation, diagnosis, treatment options/risks, and urgent red flags (fever, spreading facial swelling, difficulty swallowing/breathing) reviewed with patient by Doctor.'
                  : 'Exam findings, radiographic review, periodontal status, and recommended treatment/recare interval reviewed with patient by Doctor.'}
              </span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
