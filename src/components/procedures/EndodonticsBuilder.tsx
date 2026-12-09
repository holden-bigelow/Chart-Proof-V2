import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  EndoCanalName,
  EndoCanalRow,
  EndodonticsData,
  SupplyCloset,
} from '../../types/clinical';
import { ToothSelector } from '../ToothSelector';
import { computeEndodonticsCdt } from '../../utils/noteGenerator';
import { getSupplyOptions } from '../../data/defaults';

interface EndodonticsBuilderProps {
  data: EndodonticsData;
  supplyCloset: SupplyCloset;
  onChange: (updater: (prev: EndodonticsData) => EndodonticsData) => void;
}

const PULPAL_DIAGNOSES: EndodonticsData['pulpalDiagnosis'][] = [
  'Symptomatic Irreversible Pulpitis',
  'Asymptomatic Irreversible Pulpitis',
  'Pulp Necrosis',
  'Previously Initiated',
];

const APICAL_DIAGNOSES: EndodonticsData['apicalDiagnosis'][] = [
  'Normal Apical Tissues',
  'Symptomatic Apical Periodontitis',
  'Asymptomatic Apical Periodontitis',
  'Acute Apical Abscess',
  'Chronic Apical Abscess',
];

const CANAL_NAMES: EndoCanalName[] = ['MB', 'MB2', 'DB', 'P', 'M', 'D', 'Single'];

export const EndodonticsBuilder: React.FC<EndodonticsBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const cdt = computeEndodonticsCdt(data);
  const needsObturationCheck =
    data.subtype === 'completed_rct' || data.subtype === 'step2_obturation';
  const activeRotary = data.rotarySystemUsed || supplyCloset.rotarySystem;
  const activeSealer = data.sealerUsed || supplyCloset.sealer;
  const activeObturation = data.obturationUsed || supplyCloset.obturation;
  const rotaryOptions = getSupplyOptions(supplyCloset, 'rotarySystem', [], activeRotary);
  const sealerOptions = getSupplyOptions(supplyCloset, 'sealer', [], activeSealer);
  const obturationOptions = getSupplyOptions(supplyCloset, 'obturation', [], activeObturation);

  const addCanal = (presetName: EndoCanalName = 'MB') => {
    const newRow: EndoCanalRow = {
      id: `canal-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: presetName,
      workingLengthMm: '',
      referencePoint: 'Cusp tip',
      masterApicalFile: '25/.06',
    };
    onChange((prev) => ({ ...prev, canals: [...prev.canals, newRow] }));
  };

  const updateCanal = (id: string, patch: Partial<EndoCanalRow>) => {
    onChange((prev) => ({
      ...prev,
      canals: prev.canals.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const removeCanal = (id: string) => {
    if (data.canals.length <= 1) return;
    onChange((prev) => ({
      ...prev,
      canals: prev.canals.filter((c) => c.id !== id),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg">
          {(
            [
              { id: 'completed_rct', label: 'Completed RCT' },
              { id: 'pulpal_debridement', label: 'Pulpal Debridement (D3221)' },
              { id: 'step1_instrumentation', label: '2-Visit: Step 1 (Ca(OH)2)' },
              { id: 'step2_obturation', label: '2-Visit: Step 2 (Obturation)' },
            ] as const
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, subtype: sub.id }))}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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

      {/* Tooth Selector */}
      <ToothSelector
        selectedTeeth={data.teeth}
        onChangeTeeth={(teeth) => onChange((prev) => ({ ...prev, teeth }))}
        multiSelect={false}
        label="Endodontic Tooth #"
      />

      {/* Mandatory Pulpal & Apical Diagnoses */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#E6E2D8]">
        <div className="space-y-1.5">
          <span className="block text-xs font-bold text-[#141E1A]">
            Pulpal Diagnosis{' '}
            <span className="font-normal text-[#57635D]">(Dr confirms if unsure)</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {PULPAL_DIAGNOSES.map((diag) => (
              <button
                key={diag}
                type="button"
                onClick={() =>
                  onChange((prev) => ({
                    ...prev,
                    pulpalDiagnosis: prev.pulpalDiagnosis === diag ? '' : diag,
                  }))
                }
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                  data.pulpalDiagnosis === diag
                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                {diag}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-bold text-[#141E1A]">
            Apical Diagnosis{' '}
            <span className="font-normal text-[#57635D]">(Dr confirms if unsure)</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {APICAL_DIAGNOSES.map((diag) => (
              <button
                key={diag}
                type="button"
                onClick={() =>
                  onChange((prev) => ({
                    ...prev,
                    apicalDiagnosis: prev.apicalDiagnosis === diag ? '' : diag,
                  }))
                }
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                  data.apicalDiagnosis === diag
                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                {diag}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mandatory Rubber Dam Check */}
      <label
        className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs font-semibold cursor-pointer transition-colors ${
          data.rubberDamPlaced
            ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
            : 'bg-[#FDF6EC] border-[#E6C89B] text-[#7D470B]'
        }`}
      >
        <input
          type="checkbox"
          checked={data.rubberDamPlaced}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, rubberDamPlaced: e.target.checked }))
          }
          className="rounded border-[#D4CEC0] accent-[#164238]"
        />
        <span>
          {supplyCloset.rubberDam} isolation placed (mandatory standard of care) <span className="text-[#9E2A2B]">*</span>
        </span>
      </label>

      {/* Dynamic Canal Grid */}
      <div className="space-y-2.5 pt-2 border-t border-[#E6E2D8]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#141E1A]">
            Canal Working Lengths &amp; Master Apical File (EAL + WL PA)
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(['MB', 'MB2', 'DB', 'P', 'M', 'D'] as EndoCanalName[]).map((cName) => (
              <button
                key={cName}
                type="button"
                onClick={() => addCanal(cName)}
                className="px-2 py-1 text-[11px] font-mono font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC] rounded-md cursor-pointer flex items-center gap-0.5 transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>{cName}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {data.canals.map((canal) => (
            <div
              key={canal.id}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 bg-[#F4F2EC]/75 rounded-xl"
            >
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                  Canal
                </label>
                <select
                  value={canal.name}
                  onChange={(e) =>
                    updateCanal(canal.id, { name: e.target.value as EndoCanalName })
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                >
                  {CANAL_NAMES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                  WL (mm)
                </label>
                <input
                  type="text"
                  value={canal.workingLengthMm}
                  onChange={(e) =>
                    updateCanal(canal.id, { workingLengthMm: e.target.value })
                  }
                  placeholder="e.g. 21.0"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                  Reference Point
                </label>
                <input
                  type="text"
                  value={canal.referencePoint}
                  onChange={(e) =>
                    updateCanal(canal.id, { referencePoint: e.target.value })
                  }
                  placeholder="Cusp tip"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                  MAF / Taper
                </label>
                <input
                  type="text"
                  value={canal.masterApicalFile}
                  onChange={(e) =>
                    updateCanal(canal.id, { masterApicalFile: e.target.value })
                  }
                  placeholder="25/.06"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-0">
                {data.canals.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeCanal(canal.id)}
                    className="p-1.5 text-[#57635D] hover:text-[#9E2A2B] cursor-pointer transition-colors"
                    title="Remove canal"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Supply Closet Protocol */}
      <div className="p-3.5 bg-[#F4F2EC]/75 rounded-xl text-xs text-[#57635D] space-y-2">
        <div className="leading-relaxed">
          <strong className="text-[#141E1A]">Endo Supply Protocol:</strong>{' '}
          {activeRotary} · Irrigants: {supplyCloset.irrigants} ·{' '}
          {needsObturationCheck
            ? `Obturation: ${activeSealer} + ${activeObturation} · Seal: ${supplyCloset.tempAccessSeal}`
            : `Medicament: ${supplyCloset.intracanalMedicament} + PTFE/cotton pellet + ${supplyCloset.tempAccessSeal}`}
        </div>
        {(rotaryOptions.length > 1 ||
          (needsObturationCheck &&
            (sealerOptions.length > 1 || obturationOptions.length > 1))) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            {rotaryOptions.length > 1 && (
              <select
                value={activeRotary}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, rotarySystemUsed: e.target.value }))
                }
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {rotaryOptions.map((r) => (
                  <option key={r} value={r}>
                    Rotary: {r}
                  </option>
                ))}
              </select>
            )}
            {needsObturationCheck && sealerOptions.length > 1 && (
              <select
                value={activeSealer}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, sealerUsed: e.target.value }))
                }
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {sealerOptions.map((s) => (
                  <option key={s} value={s}>
                    Sealer: {s}
                  </option>
                ))}
              </select>
            )}
            {needsObturationCheck && obturationOptions.length > 1 && (
              <select
                value={activeObturation}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, obturationUsed: e.target.value }))
                }
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {obturationOptions.map((o) => (
                  <option key={o} value={o}>
                    Obturation: {o}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Mandatory Post-Op Verification */}
      {needsObturationCheck && (
        <label
          className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs font-semibold cursor-pointer transition-colors ${
            data.postOpVerified
              ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
              : 'bg-[#FDF6EC] border-[#E6C89B] text-[#7D470B]'
          }`}
        >
          <input
            type="checkbox"
            checked={data.postOpVerified}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, postOpVerified: e.target.checked }))
            }
            className="rounded border-[#D4CEC0] accent-[#164238] mt-0.5"
          />
          <span>
            Post-op PA verified dense 3D obturation w/in 0–1mm of radiographic apex; occlusion reduced out of heavy contact; patient advised full-coverage crown required promptly to prevent root fracture. <span className="text-[#9E2A2B]">*</span>
          </span>
        </label>
      )}
    </div>
  );
};
