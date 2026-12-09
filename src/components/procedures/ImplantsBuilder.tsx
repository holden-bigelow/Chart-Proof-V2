import React from 'react';
import type { ImplantsData, SupplyCloset } from '../../types/clinical';
import { ToothSelector } from '../ToothSelector';
import { computeImplantsCdt } from '../../utils/noteGenerator';
import { getClinicShades, getSupplyOptions } from '../../data/defaults';

interface ImplantsBuilderProps {
  data: ImplantsData;
  supplyCloset: SupplyCloset;
  onChange: (updater: (prev: ImplantsData) => ImplantsData) => void;
}

export const ImplantsBuilder: React.FC<ImplantsBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const cdt = computeImplantsCdt(data);
  const activeImplantSystem = data.implantSystemUsed || supplyCloset.implantSystem;
  const implantSystems = getSupplyOptions(
    supplyCloset,
    'implantSystem',
    [],
    activeImplantSystem
  );
  const shadeOptions = getClinicShades(supplyCloset, data.shade);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg">
          {(
            [
              { id: 'stage1_placement', label: 'Stage 1: Placement (D6010)' },
              { id: 'stage2_uncover', label: 'Stage 2: Uncover (D6011)' },
              { id: 'scanbody_impression', label: 'Scanbody Imp.' },
              { id: 'implant_crown_delivery', label: 'Crown Delivery' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, stage: st.id }))}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                data.stage === st.id
                  ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                  : 'text-[#57635D] hover:text-[#141E1A] border border-transparent'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <span className="px-2.5 py-1 text-xs font-mono font-bold bg-[#EAF3F0] border border-[#C2D9D0] text-[#164238] rounded-md tabular-nums">
          {cdt.code}
        </span>
      </div>

      {/* Site Selector */}
      <ToothSelector
        selectedTeeth={data.teeth}
        onChangeTeeth={(teeth) => onChange((prev) => ({ ...prev, teeth }))}
        label="Implant Site #"
      />

      {data.stage === 'stage1_placement' && (
        <div className="space-y-3 pt-2 border-t border-[#E6E2D8]">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
            <input
              type="checkbox"
              checked={data.cbctVerified}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, cbctVerified: e.target.checked }))
              }
              className="rounded border-[#D4CEC0] accent-[#164238]"
            />
            <span>CBCT &amp; Prosthetic Planning Verified <span className="text-[#9E2A2B]">*</span></span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold text-[#141E1A]">
                Guide <span className="text-[#9E2A2B]">*</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['Surgical Guide Used', 'Freehand'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, guideType: g }))}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      data.guideType === g
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold text-[#141E1A]">
                Flap Design <span className="text-[#9E2A2B]">*</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['Full-thickness Flap', 'Tissue Punch'] as const).map((fl) => (
                  <button
                    key={fl}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, flapType: fl }))}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      data.flapType === fl
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {fl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold text-[#141E1A]">
                Closure <span className="text-[#9E2A2B]">*</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['Cover Screw', 'Healing Abutment'] as const).map((cl) => (
                  <button
                    key={cl}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({ ...prev, closureType: cl }))
                    }
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      data.closureType === cl
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {cl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {implantSystems.length > 1 && (
            <div>
              <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Implant System
              </label>
              <select
                value={activeImplantSystem}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    implantSystemUsed: e.target.value,
                  }))
                }
                className="w-full sm:w-72 px-3 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {implantSystems.map((sys) => (
                  <option key={sys} value={sys}>
                    {sys}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                {activeImplantSystem} — Diameter x Length <span className="text-[#9E2A2B]">*</span>
              </label>
              <input
                type="text"
                value={data.diameterLength}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, diameterLength: e.target.value }))
                }
                placeholder="e.g. 4.3 x 10mm"
                className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Primary Stability Insertion Torque (Ncm) <span className="text-[#9E2A2B]">*</span>
              </label>
              <input
                type="text"
                value={data.insertionTorqueNcm}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    insertionTorqueNcm: e.target.value,
                  }))
                }
                placeholder="e.g. 35 Ncm"
                className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
            <input
              type="checkbox"
              checked={data.postOpPaVerified}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  postOpPaVerified: e.target.checked,
                }))
              }
              className="rounded border-[#D4CEC0] accent-[#164238]"
            />
            <span>Post-op PA radiograph verified fixture position &amp; clearance <span className="text-[#9E2A2B]">*</span></span>
          </label>
        </div>
      )}

      {data.stage === 'stage2_uncover' && (
        <div className="space-y-3 pt-2 border-t border-[#E6E2D8]">
          <div>
            <label className="block text-xs font-semibold text-[#141E1A] mb-1">
              Healing Abutment Collar / Height Placed <span className="text-[#9E2A2B]">*</span>
            </label>
            <input
              type="text"
              value={data.healingAbutmentSize}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  healingAbutmentSize: e.target.value,
                }))
              }
              placeholder="e.g. 4.5mm diameter x 4mm cuff height"
              className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            />
          </div>
          <p className="text-xs text-[#57635D]">
            Documents tissue exposure, {activeImplantSystem} healing abutment hand-tightening, and gingival cuff contour check.
          </p>
        </div>
      )}

      {data.stage === 'scanbody_impression' && (
        <div className="space-y-3 pt-2 border-t border-[#E6E2D8]">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Scanner
              </span>
              <span className="text-xs font-bold text-[#141E1A]">
                {supplyCloset.scanner}
              </span>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Verified Shade
              </label>
              <select
                value={data.shade}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, shade: e.target.value }))
                }
                className="px-2.5 py-1 text-xs font-mono font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
              >
                {shadeOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label
            className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs font-semibold cursor-pointer transition-colors ${
              data.scanbodyPaVerified
                ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
                : 'bg-[#FDF6EC] border-[#E6C89B] text-[#7D470B]'
            }`}
          >
            <input
              type="checkbox"
              checked={data.scanbodyPaVerified}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  scanbodyPaVerified: e.target.checked,
                }))
              }
              className="rounded border-[#D4CEC0] accent-[#164238]"
            />
            <span>
              Scanbody seated &amp; verification PA confirmed complete seating; healing abutment replaced <span className="text-[#9E2A2B]">*</span>
            </span>
          </label>
        </div>
      )}

      {data.stage === 'implant_crown_delivery' && (
        <div className="space-y-3 pt-2 border-t border-[#E6E2D8]">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#141E1A]">
              Retention Type <span className="text-[#9E2A2B]">*</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {(['Screw-retained (D6058/D6065)', 'Cement-retained'] as const).map(
                (ret) => (
                  <button
                    key={ret}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({ ...prev, retentionType: ret }))
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      data.retentionType === ret
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {ret}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#141E1A]">
              Final Abutment / Crown Torque (Ncm) <span className="text-[#9E2A2B]">*</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(['20', '25', '30', '35'] as const).map((tq) => (
                <button
                  key={tq}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({ ...prev, finalTorqueNcm: tq }))
                  }
                  className={`px-3 py-1.5 text-xs font-mono font-bold rounded-lg border tabular-nums transition-colors cursor-pointer ${
                    data.finalTorqueNcm === tq
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {tq} Ncm
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
              <input
                type="checkbox"
                checked={data.seatingPaVerified}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    seatingPaVerified: e.target.checked,
                  }))
                }
                className="rounded border-[#D4CEC0] accent-[#164238]"
              />
              <span>Seating PA radiograph verified passive seat &amp; proximal contacts <span className="text-[#9E2A2B]">*</span></span>
            </label>

            {data.retentionType === 'Screw-retained (D6058/D6065)' && (
              <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.screwAccessSealed}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      screwAccessSealed: e.target.checked,
                    }))
                  }
                  className="rounded border-[#D4CEC0] accent-[#164238]"
                />
                <span>Screw access sealed with PTFE tape + {supplyCloset.composite}</span>
              </label>
            )}

            <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
              <input
                type="checkbox"
                checked={data.occlusionVerified}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    occlusionVerified: e.target.checked,
                  }))
                }
                className="rounded border-[#D4CEC0] accent-[#164238]"
              />
              <span>Light centric &amp; zero lateral interference occlusion verified <span className="text-[#9E2A2B]">*</span></span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
