import React from 'react';
import { Crown } from 'lucide-react';
import type { CrownBridgeProcedureData, SupplyCloset } from '../types/clinical';
import { ToothSelector } from './ToothSelector';
import { getClinicShades, getSupplyOptions, STRUCTURAL_JUSTIFICATIONS } from '../data/defaults';

interface CrownBridgeBuilderProps {
  data: CrownBridgeProcedureData;
  supplyCloset: SupplyCloset;
  onChange: (updater: (prev: CrownBridgeProcedureData) => CrownBridgeProcedureData) => void;
}

export const CrownBridgeBuilder: React.FC<CrownBridgeBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const shadeOptions = getClinicShades(supplyCloset, data.shade);
  const crownMaterials = getSupplyOptions(
    supplyCloset,
    'defaultCrownMaterial',
    [
      'Monolithic Zirconia',
      'e.max Lithium Disilicate',
      'Porcelain Fused to Metal (PFM)',
      'Full Cast Gold',
    ],
    data.crownMaterial
  );
  const labOptions = getSupplyOptions(supplyCloset, 'defaultLab', [], data.labName);
  const activeCore = data.coreMaterialUsed || supplyCloset.coreMaterial;
  const activeBond = data.bondingAgentUsed || supplyCloset.bondingAgent;
  const activeCement = data.cementUsed || supplyCloset.finalCement;
  const coreOptions = getSupplyOptions(supplyCloset, 'coreMaterial', [], activeCore);
  const bondOptions = getSupplyOptions(supplyCloset, 'bondingAgent', [], activeBond);
  const cementOptions = getSupplyOptions(supplyCloset, 'finalCement', [], activeCement);

  return (
    <div className="space-y-4">
      {/* Subtype & CDT Selection */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg">
          {(
            [
              { id: 'crown_prep', label: 'Crown Prep' },
              { id: 'crown_delivery', label: 'Crown Delivery' },
              { id: 'bridge_prep', label: 'Bridge Prep' },
            ] as const
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  subtype: sub.id,
                  cdtCode:
                    sub.id === 'bridge_prep'
                      ? 'D6240/D6740'
                      : prev.cdtCode === 'D6240/D6740'
                        ? 'D2740'
                        : prev.cdtCode,
                }))
              }
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                data.subtype === sub.id
                  ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                  : 'text-[#57635D] hover:text-[#141E1A] border border-transparent'
              }`}
            >
              {sub.label}
            </button>
          ))}
        </div>

        {data.subtype !== 'bridge_prep' && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[#57635D]">CDT:</span>
            {(['D2740', 'D2750', 'D2790'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChange((prev) => ({ ...prev, cdtCode: code }))}
                className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer ${
                  data.cdtCode === code
                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Universal Tooth Selector */}
      <ToothSelector
        selectedTeeth={data.teeth}
        onChangeTeeth={(teeth) => onChange((prev) => ({ ...prev, teeth }))}
      />

      {/* Multi-Tooth Crown Per-Tooth Diagnosis, Caries Depth & Shade */}
      {data.teeth.length > 1 && data.subtype !== 'crown_delivery' && (
        <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
          <span className="block text-xs font-semibold text-[#141E1A]">
            Per-Tooth Crown Diagnosis, Caries Depth &amp; Shade ({data.teeth.length} Teeth)
          </span>
          <div className="space-y-2">
            {data.teeth.map((t) => {
              const key = String(t);
              const entry = data.perToothDetails?.[key];
              const updateCrownTooth = (
                patch: Partial<{
                  justification: string;
                  cariesDepth: '' | 'Moderate Dentin' | 'Deep Dentin (Near Pulp)';
                  shade: string;
                }>
              ) =>
                onChange((prev) => ({
                  ...prev,
                  perToothDetails: {
                    ...(prev.perToothDetails ?? {}),
                    [key]: {
                      toothId: t,
                      justification:
                        prev.perToothDetails?.[key]?.justification ??
                        prev.structuralJustifications[0] ??
                        STRUCTURAL_JUSTIFICATIONS[0],
                      cariesDepth:
                        prev.perToothDetails?.[key]?.cariesDepth ?? 'Moderate Dentin',
                      shade: prev.perToothDetails?.[key]?.shade ?? prev.shade,
                      ...patch,
                    },
                  },
                }));

              return (
                <div
                  key={t}
                  className="p-3 rounded-xl bg-[#F4F2EC]/75 space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-2">
                      <span className="inline-flex px-2.5 py-1 rounded-md bg-[#164238] text-[#F9F8F5] font-mono text-xs font-bold tabular-nums">
                        #{t}
                      </span>
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-semibold text-[#5A635E] mb-0.5">
                        Diagnosis / Justification
                      </label>
                      <select
                        value={
                          entry?.justification ??
                          data.structuralJustifications[0] ??
                          STRUCTURAL_JUSTIFICATIONS[0]
                        }
                        onChange={(e) => updateCrownTooth({ justification: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CCBC] rounded-lg"
                      >
                        {STRUCTURAL_JUSTIFICATIONS.map((j) => (
                          <option key={j} value={j}>
                            {j}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-[#5A635E] mb-0.5">
                        Caries Depth
                      </label>
                      <select
                        value={entry?.cariesDepth ?? 'Moderate Dentin'}
                        onChange={(e) =>
                          updateCrownTooth({
                            cariesDepth: e.target.value as
                              | 'Moderate Dentin'
                              | 'Deep Dentin (Near Pulp)',
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CCBC] rounded-lg"
                      >
                        <option value="Moderate Dentin">Moderate Dentin</option>
                        <option value="Deep Dentin (Near Pulp)">Deep Dentin (Near Pulp)</option>
                      </select>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#EFECE4] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-[#5A635E] mb-0.5">
                        Restoration Shade (Tooth #{t})
                      </label>
                      <select
                        value={entry?.shade ?? data.shade}
                        onChange={(e) => updateCrownTooth({ shade: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-[#D4CCBC] rounded-lg"
                      >
                        {shadeOptions.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pre-Op Radiograph Type */}
      <div className="space-y-2 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#141E1A]">
            Pre-Op Radiographs Reviewed:
          </span>
          <div className="flex items-center gap-1.5">
            {(['PA & BW', 'PA only', 'FMX / CBCT'] as const).map((rad) => (
              <button
                key={rad}
                type="button"
                onClick={() => onChange((prev) => ({ ...prev, radiographType: rad }))}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  data.radiographType === rad
                    ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                    : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                }`}
              >
                {rad}
              </button>
            ))}
          </div>
        </div>

        {data.subtype !== 'crown_delivery' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#57635D] mr-1">
              Confirmation:
            </span>
            <button
              type="button"
              aria-pressed={Boolean(data.bwCariesConfirmed)}
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  bwCariesConfirmed: !prev.bwCariesConfirmed,
                }))
              }
              className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                data.bwCariesConfirmed
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              X-rays Reviewed
            </button>
            <button
              type="button"
              aria-pressed={Boolean(data.clinicallyConfirmed)}
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  clinicallyConfirmed: !prev.clinicallyConfirmed,
                }))
              }
              className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                data.clinicallyConfirmed
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              Clinically confirmed
            </button>
          </div>
        )}
      </div>

      {data.subtype !== 'crown_delivery' && (
        <>
          {/* Conditional Core Buildup (D2950) & Pulp Cap (D3110/D3120) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#E6E2D8]">
            {/* Core Buildup */}
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                data.coreBuildupEnabled
                  ? 'bg-[#EAF3F0] border-[#C2D9D0]'
                  : 'bg-[#F4F2EC]/75 border-transparent'
              }`}
            >
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-semibold text-[#141E1A]">
                  Core Buildup (D2950)
                </span>
                <input
                  type="checkbox"
                  checked={data.coreBuildupEnabled}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      coreBuildupEnabled: e.target.checked,
                    }))
                  }
                  className="rounded border-[#D4CEC0] accent-[#164238]"
                />
              </label>
              {data.coreBuildupEnabled ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <select
                      value={activeBond}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          bondingAgentUsed: e.target.value,
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold bg-white border border-[#C2D9D0] rounded-md text-[#141E1A]"
                    >
                      {bondOptions.map((b) => (
                        <option key={b} value={b}>
                          Bond: {b}
                        </option>
                      ))}
                    </select>
                    <select
                      value={activeCore}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          coreMaterialUsed: e.target.value,
                        }))
                      }
                      className="px-2 py-1 text-[11px] font-semibold bg-white border border-[#C2D9D0] rounded-md text-[#141E1A]"
                    >
                      {coreOptions.map((c) => (
                        <option key={c} value={c}>
                          Core: {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={data.coreBuildupIndication}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        coreBuildupIndication: e.target.value,
                      }))
                    }
                    placeholder="D2950 clinical indication..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#C2D9D0] rounded-md text-[#141E1A]"
                  />
                </div>
              ) : null}
            </div>

            {/* Deep Caries Pulp Cap */}
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                data.pulpCapEnabled
                  ? 'bg-[#FDF6EC] border-[#E6C89B]'
                  : 'bg-[#F4F2EC]/75 border-transparent'
              }`}
            >
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-semibold text-[#141E1A]">
                  Deep Caries Pulp Cap (D3110/D3120)
                </span>
                <input
                  type="checkbox"
                  checked={data.pulpCapEnabled}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      pulpCapEnabled: e.target.checked,
                    }))
                  }
                  className="rounded border-[#D4CEC0] accent-[#9A5B13]"
                />
              </label>
              {data.pulpCapEnabled ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      ['Indirect Pulp Cap (D3120)', 'Direct Pulp Cap (D3110)'] as const
                    ).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({ ...prev, pulpCapType: type }))
                        }
                        className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                          data.pulpCapType === type
                            ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                            : 'bg-white border-[#E6C89B] text-[#7D470B]'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#7D470B]">
                    Liner: <strong>{supplyCloset.pulpLiner}</strong> · Guarded pulpal prognosis &amp; endo risk disclosed.
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          {/* Margin, Impression, Material, Shade & Lab */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#E6E2D8]">
            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Margin Design
              </span>
              <select
                value={data.marginDesign}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    marginDesign: e.target.value as CrownBridgeProcedureData['marginDesign'],
                  }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
              >
                <option value="Chamfer">Chamfer</option>
                <option value="Shoulder">Shoulder</option>
                <option value="Feather / Knife-edge">Feather / Knife-edge</option>
              </select>
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Impression / Scan
              </span>
              <select
                value={data.impressionMethod}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    impressionMethod: e.target.value as CrownBridgeProcedureData['impressionMethod'],
                  }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
              >
                <option value="Digital Scan">Digital Scan ({supplyCloset.scanner})</option>
                <option value="PVS Impression">PVS ({supplyCloset.prelimMatrix})</option>
              </select>
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Final Crown Material
              </span>
              <select
                value={data.crownMaterial}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, crownMaterial: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
              >
                {crownMaterials.map((mat) => (
                  <option key={mat} value={mat}>
                    {mat === supplyCloset.defaultCrownMaterial ? `${mat} (Default)` : mat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Shade &amp; Lab
              </span>
              <div className="flex gap-1.5">
                <select
                  value={data.shade}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, shade: e.target.value }))
                  }
                  className="w-20 px-2 py-1.5 text-xs font-mono font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
                >
                  {shadeOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {labOptions.length > 1 ? (
                  <select
                    value={data.labName}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, labName: e.target.value }))
                    }
                    className="flex-1 min-w-0 px-2 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
                  >
                    {labOptions.map((lab) => (
                      <option key={lab} value={lab}>
                        {lab}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={data.labName}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, labName: e.target.value }))
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Clinical Options (Quick Toggles) */}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  retractionUsed: !prev.retractionUsed,
                }))
              }
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                data.retractionUsed
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              Retraction ({supplyCloset.hemostaticRetraction})
            </button>

            <button
              type="button"
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  provisionalPlaced: !prev.provisionalPlaced,
                }))
              }
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                data.provisionalPlaced
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              Provisional ({supplyCloset.tempMaterial} + {supplyCloset.tempCement})
            </button>
          </div>
        </>
      )}

      {data.subtype === 'crown_delivery' && (
        <div className="p-3.5 bg-[#F4F2EC]/75 rounded-xl text-xs text-[#57635D] space-y-2.5">
          <div className="flex items-center gap-2 font-semibold text-[#141E1A]">
            <Crown className="w-4 h-4 text-[#164238]" />
            <span>
              Delivery Protocol Synced with Supply Closet ({supplyCloset.finalCement})
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Material
              </span>
              <select
                value={data.crownMaterial}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, crownMaterial: e.target.value }))
                }
                className="w-full px-2 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-md text-[#141E1A]"
              >
                {crownMaterials.map((mat) => (
                  <option key={mat} value={mat}>
                    {mat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Final Cement
              </span>
              <select
                value={activeCement}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, cementUsed: e.target.value }))
                }
                className="w-full px-2 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-md text-[#141E1A]"
              >
                {cementOptions.map((cem) => (
                  <option key={cem} value={cem}>
                    {cem}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Verified Shade
              </span>
              <select
                value={data.shade}
                onChange={(e) => onChange((prev) => ({ ...prev, shade: e.target.value }))}
                className="w-full px-2 py-1 text-xs font-mono bg-white border border-[#D4CEC0] rounded-md text-[#141E1A]"
              >
                {shadeOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
