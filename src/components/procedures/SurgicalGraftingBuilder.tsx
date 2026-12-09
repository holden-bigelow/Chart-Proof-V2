import React from 'react';
import type { SupplyCloset, SurgicalGraftingData } from '../../types/clinical';
import { ToothSelector } from '../ToothSelector';
import { computeSurgicalCdt } from '../../utils/noteGenerator';
import { getSupplyOptions } from '../../data/defaults';

interface SurgicalGraftingBuilderProps {
  data: SurgicalGraftingData;
  supplyCloset: SupplyCloset;
  onChange: (
    updater: (prev: SurgicalGraftingData) => SurgicalGraftingData
  ) => void;
}

const NON_RESTORABILITY_DIAGNOSES: SurgicalGraftingData['diagnosis'][] = [
  'Non-restorable subgingival caries',
  'Vertical root fracture',
  'Severe periodontal bone loss / mobility',
  'Pericoronal pathology / impaction',
  'Failed endodontic therapy',
];

const SURGICAL_CRITERIA = [
  'Full-thickness mucoperiosteal flap elevated',
  'Buccal/interradicular bone removal/troughing w/ surgical handpiece & sterile irrigation',
  'Tooth/root sectioning performed',
];

export const SurgicalGraftingBuilder: React.FC<SurgicalGraftingBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const cdtList = computeSurgicalCdt(data);
  const activeGraft = data.boneGraftUsed || supplyCloset.boneGraft;
  const activeMembrane = data.membraneUsed || supplyCloset.membrane;
  const activeSuture = data.sutureUsed ?? '';
  const graftOptions = getSupplyOptions(supplyCloset, 'boneGraft', [], activeGraft);
  const membraneOptions = getSupplyOptions(supplyCloset, 'membrane', [], activeMembrane);
  const sutureOptions = getSupplyOptions(supplyCloset, 'suture', [], activeSuture || undefined);
  const hasUpperPosterior = data.teeth.some(
    (t) => (t >= 1 && t <= 5) || (t >= 12 && t <= 16)
  );
  const hasLowerPosterior = data.teeth.some(
    (t) => (t >= 17 && t <= 21) || (t >= 28 && t <= 32)
  );

  const parqRiskSummary = [
    'root tip fracture, dry socket, bleeding, infection, adjacent restoration trauma',
    hasUpperPosterior ? 'sinus communication/perforation' : '',
    hasLowerPosterior ? 'IAN/lingual nerve paresthesia' : '',
  ]
    .filter(Boolean)
    .join('; ');

  const toggleCriteria = (item: string) => {
    onChange((prev) => {
      const exists = prev.surgicalCriteria.includes(item);
      return {
        ...prev,
        surgicalCriteria: exists
          ? prev.surgicalCriteria.filter((c) => c !== item)
          : [...prev.surgicalCriteria, item],
      };
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#141E1A]">
          Triggered CDT Code(s):
        </span>
        <div className="flex flex-wrap gap-1.5">
          {cdtList.map((c) => (
            <span
              key={c.code}
              className="px-2.5 py-1 text-xs font-mono font-bold bg-[#EAF3F0] border border-[#C2D9D0] text-[#164238] rounded-md tabular-nums"
            >
              {c.code}
            </span>
          ))}
        </div>
      </div>

      {/* Multi-Tooth Extraction Selector */}
      <ToothSelector
        selectedTeeth={data.teeth}
        onChangeTeeth={(teeth) => onChange((prev) => ({ ...prev, teeth }))}
        multiSelect
        label="Extraction Tooth / Site(s)"
      />

      {/* Diagnosis / Non-Restorability */}
      <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
        <span className="block text-xs font-bold text-[#141E1A]">
          Diagnosis / Clinical Reasoning{' '}
          <span className="font-normal text-[#57635D]">(Optional — Dr confirms in Review)</span>
        </span>
        <div className="flex flex-wrap gap-1.5">
          {NON_RESTORABILITY_DIAGNOSES.map((diag) => (
            <button
              key={diag}
              type="button"
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  diagnosis: prev.diagnosis === diag ? '' : diag,
                }))
              }
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                data.diagnosis === diag
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              {diag}
            </button>
          ))}
        </div>
      </div>

      {/* Arch-Adaptive Surgical PARQ */}
      <label className="p-3 bg-[#F4F2EC]/75 rounded-xl flex items-start gap-2.5 text-xs text-[#57635D] cursor-pointer">
        <input
          type="checkbox"
          checked={data.parqReviewed}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, parqReviewed: e.target.checked }))
          }
          className="rounded border-[#D4CEC0] accent-[#164238] mt-0.5"
        />
        <span>
          <strong className="text-[#141E1A]">Surgical PARQ Consent Reviewed:</strong>{' '}
          {parqRiskSummary}.
        </span>
      </label>

      {/* Extraction Type */}
      <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
        <span className="block text-xs font-bold text-[#141E1A]">
          Extraction Type <span className="text-[#9E2A2B]">*</span>
        </span>
        <div className="flex flex-wrap gap-2">
          {(
            [
              'Simple Elevation & Forceps (D7140)',
              'Surgical Extraction (D7210)',
            ] as const
          ).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, extractionType: type }))}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                data.extractionType === type
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        {/* Conditional D7210 Audit Criteria */}
        {data.extractionType === 'Surgical Extraction (D7210)' && (
          <div className="p-3 bg-[#EAF3F0]/65 border border-[#C2D9D0] rounded-xl space-y-2">
            <span className="block text-xs font-bold text-[#141E1A]">
              D7210 Insurance Audit Criteria (Select &gt;= 1) <span className="text-[#9E2A2B]">*</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SURGICAL_CRITERIA.map((crit) => {
                const active = data.surgicalCriteria.includes(crit);
                return (
                  <button
                    key={crit}
                    type="button"
                    onClick={() => toggleCriteria(crit)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#C2D9D0] text-[#141E1A] hover:bg-[#EAF3F0]'
                    }`}
                  >
                    {crit}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Conditional Socket Preservation Graft */}
      <div className="p-3.5 bg-[#F4F2EC]/75 rounded-xl space-y-3">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-xs font-bold text-[#141E1A]">
            + Socket Preservation Bone Graft (D7953)
          </span>
          <input
            type="checkbox"
            checked={data.boneGraftEnabled}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                boneGraftEnabled: e.target.checked,
              }))
            }
            className="rounded border-[#D4CEC0] accent-[#164238]"
          />
        </label>

        {data.boneGraftEnabled && (
          <div className="space-y-3 pt-2 border-t border-[#E6E2D8]">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
              <input
                type="checkbox"
                checked={data.curettageVerified}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    curettageVerified: e.target.checked,
                  }))
                }
                className="rounded border-[#D4CEC0] accent-[#164238]"
              />
              <span>
                Socket debrided, curettage &amp; granulation tissue removal verified
              </span>
            </label>

            {graftOptions.length > 1 && (
              <div>
                <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                  Bone Graft Material
                </label>
                <select
                  value={activeGraft}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, boneGraftUsed: e.target.value }))
                  }
                  className="w-full sm:w-80 px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                >
                  {graftOptions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#141E1A]">
                {activeGraft} Volume <span className="text-[#9E2A2B]">*</span>:
              </span>
              {(['0.25cc', '0.5cc', '1.0cc'] as const).map((vol) => (
                <button
                  key={vol}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({ ...prev, graftAmountCc: vol }))
                  }
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md border tabular-nums transition-colors cursor-pointer ${
                    data.graftAmountCc === vol
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {vol}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.membraneEnabled}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      membraneEnabled: e.target.checked,
                    }))
                  }
                  className="rounded border-[#D4CEC0] accent-[#164238]"
                />
                <span>
                  + Resorbable Membrane ({activeMembrane}) · D4266
                </span>
              </label>

              {data.membraneEnabled && membraneOptions.length > 1 && (
                <select
                  value={activeMembrane}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, membraneUsed: e.target.value }))
                  }
                  className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                >
                  {membraneOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#57635D]">
                  Suture Count &amp; Type <span className="font-normal text-[#57635D]">(Dr confirms)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={data.sutureCount}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, sutureCount: e.target.value }))
                    }
                    placeholder="e.g. 2"
                    className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                  />
                  <select
                    value={activeSuture}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, sutureUsed: e.target.value }))
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                  >
                    <option value="">Dr to confirm in Review</option>
                    {sutureOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                  Suture Technique
                </span>
                <div className="flex gap-1.5">
                  {(['Figure-8', 'Interrupted', 'Cruciate'] as const).map((tech) => (
                    <button
                      key={tech}
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({ ...prev, sutureTechnique: tech }))
                      }
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        data.sutureTechnique === tech
                          ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                          : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                      }`}
                    >
                      {tech}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mandatory Hemostasis & Dismissal Check */}
      <label
        className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs font-semibold cursor-pointer transition-colors ${
          data.hemostasisDismissalChecked
            ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
            : 'bg-[#FDF6EC] border-[#E6C89B] text-[#7D470B]'
        }`}
      >
        <input
          type="checkbox"
          checked={data.hemostasisDismissalChecked}
          onChange={(e) =>
            onChange((prev) => ({
              ...prev,
              hemostasisDismissalChecked: e.target.checked,
            }))
          }
          className="rounded border-[#D4CEC0] accent-[#164238]"
        />
        <span>
          Primary hemostasis confirmed prior to dismissal; bite gauze + verbal/written post-op surgical instructions provided. <span className="text-[#9E2A2B]">*</span>
        </span>
      </label>
    </div>
  );
};
