import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  CompositeMaterialEntry,
  DirectRestorativeData,
  DirectRestorativeToothEntry,
  MatrixSystemOption,
  SupplyCloset,
  SurfaceCode,
} from '../../types/clinical';
import { ToothSelector } from '../ToothSelector';
import {
  computeDirectRestorativeCdt,
  computeSingleToothRestorativeCdt,
  formatSurfaceForTooth,
  formatSurfacesForTooth,
} from '../../utils/noteGenerator';
import {
  getClinicShades,
  getSupplyOptions,
  MATRIX_SYSTEM_OPTIONS,
} from '../../data/defaults';

interface DirectRestorativeBuilderProps {
  data: DirectRestorativeData;
  supplyCloset: SupplyCloset;
  onChange: (
    updater: (prev: DirectRestorativeData) => DirectRestorativeData
  ) => void;
}

const SURFACES: SurfaceCode[] = ['M', 'O', 'I', 'D', 'B/F', 'L'];
const DIAGNOSES: DirectRestorativeData['diagnosis'][] = [
  'Primary Caries',
  'Recurrent Caries',
  'Fractured Restoration',
  'Fractured Cusp/Incisal Edge',
  'Non-carious Cervical Lesion / Abfraction',
];

export const DirectRestorativeBuilder: React.FC<DirectRestorativeBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const cdt = computeDirectRestorativeCdt(data);
  const allToothIds = [
    ...data.teeth.map((t) => String(t)),
    ...data.primaryTeeth.map((p) => p.toUpperCase()),
  ];
  const isMultiTooth = allToothIds.length > 1;
  const singleToothId = allToothIds.length === 1 ? allToothIds[0] : undefined;

  const activeComposite = data.compositeUsed || supplyCloset.composite;
  const activeFlowable = data.flowableUsed || supplyCloset.flowable;
  const activeBond = data.bondingAgentUsed || supplyCloset.bondingAgent;
  const compositeOptions = getSupplyOptions(supplyCloset, 'composite', [], activeComposite);
  const flowableOptions = getSupplyOptions(supplyCloset, 'flowable', [], activeFlowable);
  const bondOptions = getSupplyOptions(supplyCloset, 'bondingAgent', [], activeBond);
  const shadeOptions = getClinicShades(supplyCloset, data.shade);

  const layers: CompositeMaterialEntry[] =
    data.compositeLayers && data.compositeLayers.length > 0
      ? data.compositeLayers
      : [
          {
            id: 'comp-1',
            composite: activeComposite,
            shade: data.shade || shadeOptions[0] || 'A2',
            layerNote: '',
          },
        ];

  const commitLayers = (nextLayers: CompositeMaterialEntry[]) => {
    onChange((prev) => ({
      ...prev,
      compositeLayers: nextLayers,
      compositeUsed: nextLayers[0]?.composite || supplyCloset.composite,
      shade: nextLayers[0]?.shade || prev.shade,
    }));
  };

  const handleAddCompositeLayer = () => {
    const nextIdx = layers.length;
    const nextComposite =
      compositeOptions[nextIdx] ?? compositeOptions[0] ?? supplyCloset.composite;
    const defaultShade = layers[layers.length - 1]?.shade || shadeOptions[0] || 'A2';
    commitLayers([
      ...layers,
      {
        id: `comp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        composite: nextComposite,
        shade: defaultShade,
        layerNote: '',
      },
    ]);
  };

  const handleUpdateLayer = (
    id: string,
    patch: Partial<CompositeMaterialEntry>
  ) => {
    commitLayers(
      layers.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
    );
  };

  const handleRemoveLayer = (id: string) => {
    if (layers.length <= 1) return;
    commitLayers(layers.filter((entry) => entry.id !== id));
  };

  const toggleSurface = (surf: SurfaceCode) => {
    onChange((prev) => {
      const exists = prev.surfaces.includes(surf);
      return {
        ...prev,
        surfaces: exists
          ? prev.surfaces.filter((s) => s !== surf)
          : [...prev.surfaces, surf],
      };
    });
  };

  const getToothEntry = (toothId: string): DirectRestorativeToothEntry => {
    const existing = data.perToothDetails?.[toothId];
    if (existing) return existing;
    return {
      toothId,
      surfaces: [],
      shade: data.shade || shadeOptions[0] || 'A2',
      composite: activeComposite,
      matrixSystem: data.matrixSystemUsed || 'None / Freehand',
      diagnosis: data.diagnosis || 'Primary Caries',
      cariesDepth: data.cariesDepth || 'Moderate Dentin',
      pulpCapChoice: data.pulpCapChoice || 'None',
    };
  };

  const handleTeethSelectionChange = (
    nextTeeth: number[],
    nextPrimaryTeeth: string[]
  ) => {
    onChange((prev) => {
      const prevIds = [
        ...prev.teeth.map((t) => String(t)),
        ...prev.primaryTeeth.map((p) => p.toUpperCase()),
      ];
      const nextIds = [
        ...nextTeeth.map((t) => String(t)),
        ...nextPrimaryTeeth.map((p) => p.toUpperCase()),
      ];
      const nextMap: Record<string, DirectRestorativeToothEntry> = {
        ...(prev.perToothDetails ?? {}),
      };

      if (prevIds.length === 1 && nextIds.length > 1) {
        const firstId = prevIds[0];
        if (!nextMap[firstId]) {
          nextMap[firstId] = {
            toothId: firstId,
            surfaces: [...prev.surfaces],
            shade: prev.shade || shadeOptions[0] || 'A2',
            composite: prev.compositeUsed || supplyCloset.composite,
            matrixSystem: prev.matrixSystemUsed || 'None / Freehand',
            diagnosis: prev.diagnosis || 'Primary Caries',
            cariesDepth: prev.cariesDepth || 'Moderate Dentin',
            pulpCapChoice: prev.pulpCapChoice || 'None',
          };
        }
      }

      if (nextIds.length > 1) {
        nextIds.forEach((tid) => {
          if (!nextMap[tid]) {
            nextMap[tid] = {
              toothId: tid,
              surfaces: [],
              shade: prev.shade || shadeOptions[0] || 'A2',
              composite: prev.compositeUsed || supplyCloset.composite,
              matrixSystem: 'None / Freehand',
              diagnosis: 'Primary Caries',
              cariesDepth: 'Moderate Dentin',
              pulpCapChoice: 'None',
            };
          }
        });
      }

      return {
        ...prev,
        teeth: nextTeeth,
        primaryTeeth: nextPrimaryTeeth,
        perToothDetails: nextIds.length > 1 ? nextMap : prev.perToothDetails,
      };
    });
  };

  const updateToothEntry = (
    toothId: string,
    updater: (prevEntry: DirectRestorativeToothEntry) => DirectRestorativeToothEntry
  ) => {
    onChange((prev) => {
      const currentMap = prev.perToothDetails ?? {};
      const baseEntry: DirectRestorativeToothEntry = currentMap[toothId] ?? {
        toothId,
        surfaces: [...prev.surfaces],
        shade: prev.shade || shadeOptions[0] || 'A2',
        composite: prev.compositeUsed || supplyCloset.composite,
        matrixSystem: prev.matrixSystemUsed || 'None / Freehand',
        diagnosis: prev.diagnosis || 'Primary Caries',
        cariesDepth: prev.cariesDepth || 'Moderate Dentin',
        pulpCapChoice: prev.pulpCapChoice || 'None',
      };
      return {
        ...prev,
        perToothDetails: {
          ...currentMap,
          [toothId]: updater(baseEntry),
        },
      };
    });
  };

  const activeMatrix: MatrixSystemOption =
    data.matrixSystemUsed ??
    (data.wedgeAndRingVerified ? 'Garrison Sectional' : 'None / Freehand');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#141E1A]">
          Restorative Code:
        </span>
        <span className="px-2.5 py-1 text-xs font-mono font-bold bg-[#EAF3F0] border border-[#C2D9D0] text-[#164238] rounded-md tabular-nums">
          {cdt.code} · {cdt.desc}
        </span>
      </div>

      {/* Tooth Selector (#1-32 or Primary A-T) — supports multi-tooth combined fillings */}
      <ToothSelector
        selectedTeeth={data.teeth}
        onChangeTeeth={(teeth) => handleTeethSelectionChange(teeth, data.primaryTeeth)}
        primaryTeeth={data.primaryTeeth}
        onChangePrimaryTeeth={(primaryTeeth) =>
          handleTeethSelectionChange(data.teeth, primaryTeeth)
        }
        label="Tooth Selector (Select 1 or multiple teeth to combine)"
      />

      {/* MULTI-TOOTH COMBINED BREAKDOWN vs SINGLE-TOOTH SURFACES */}
      {isMultiTooth ? (
        <div className="space-y-2.5 pt-2 border-t border-[#E6E2D8]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#141E1A]">
              Combined Multi-Tooth Fillings ({allToothIds.length} Teeth) — Surfaces, Shade &amp; Matrix
            </span>
          </div>

          <div className="space-y-2.5">
            {allToothIds.map((tid) => {
              const entry = getToothEntry(tid);
              const tCdt = computeSingleToothRestorativeCdt(tid, entry.surfaces.length);
              const tSurfLabel =
                entry.surfaces.length > 0
                  ? formatSurfacesForTooth(entry.surfaces, tid)
                  : 'Select surfaces';
              const rowShades = getClinicShades(supplyCloset, entry.shade);
              const rowComps = getSupplyOptions(
                supplyCloset,
                'composite',
                [],
                entry.composite || activeComposite
              );

              return (
                <div
                  key={tid}
                  className="p-3.5 rounded-xl bg-[#F4F2EC]/75 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#164238] text-[#F9F8F5] font-mono text-xs font-bold tabular-nums">
                        #{tid}
                      </span>
                      <span className="font-mono text-xs font-bold text-[#141E1A]">
                        {tSurfLabel}
                      </span>
                      <span className="text-[11px] font-mono text-[#164238] bg-[#EAF3F0] border border-[#C2D9D0] px-2 py-0.5 rounded tabular-nums">
                        {tCdt.code}
                      </span>
                    </div>

                    {/* Per-tooth Surface Buttons (smart B vs F) */}
                    <div className="flex flex-wrap gap-1">
                      {SURFACES.map((s) => {
                        const active = entry.surfaces.includes(s);
                        const label = formatSurfaceForTooth(s, tid);
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() =>
                              updateToothEntry(tid, (prevEntry) => {
                                const exists = prevEntry.surfaces.includes(s);
                                return {
                                  ...prevEntry,
                                  surfaces: exists
                                    ? prevEntry.surfaces.filter((x) => x !== s)
                                    : [...prevEntry.surfaces, s],
                                };
                              })
                            }
                            className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                                : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Per-tooth Clinical Diagnosis & Caries Depth */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        Diagnosis (Tooth #{tid})
                      </label>
                      <select
                        value={entry.diagnosis || data.diagnosis || 'Primary Caries'}
                        onChange={(e) =>
                          updateToothEntry(tid, (prevEntry) => ({
                            ...prevEntry,
                            diagnosis: e.target.value as DirectRestorativeData['diagnosis'],
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        {DIAGNOSES.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        Caries Depth (Tooth #{tid})
                      </label>
                      <select
                        value={entry.cariesDepth || data.cariesDepth || 'Moderate Dentin'}
                        onChange={(e) =>
                          updateToothEntry(tid, (prevEntry) => ({
                            ...prevEntry,
                            cariesDepth: e.target.value as DirectRestorativeData['cariesDepth'],
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        <option value="Moderate Dentin">Moderate Dentin</option>
                        <option value="Deep Dentin (Near Pulp)">Deep Dentin (Near Pulp)</option>
                      </select>
                    </div>
                  </div>

                  {/* Per-tooth Restoration Materials: Composite, Shade & Matrix */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#E6E2D8]">
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        Composite Material
                      </label>
                      <select
                        value={entry.composite || activeComposite}
                        onChange={(e) =>
                          updateToothEntry(tid, (prevEntry) => ({
                            ...prevEntry,
                            composite: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        {rowComps.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        Composite Shade
                      </label>
                      <select
                        value={entry.shade}
                        onChange={(e) =>
                          updateToothEntry(tid, (prevEntry) => ({
                            ...prevEntry,
                            shade: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        {rowShades.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        Matrix (Optional)
                      </label>
                      <select
                        value={entry.matrixSystem || 'None / Freehand'}
                        onChange={(e) =>
                          updateToothEntry(tid, (prevEntry) => ({
                            ...prevEntry,
                            matrixSystem: e.target.value as MatrixSystemOption,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        {MATRIX_SYSTEM_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(entry.cariesDepth || data.cariesDepth) === 'Deep Dentin (Near Pulp)' && (
                    <div className="p-2.5 rounded-lg bg-[#FDF6EC] border border-[#E6C89B] flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-[#7D470B]">
                        #{tid} Pulp Cap:
                      </span>
                      {(
                        [
                          'None',
                          'Indirect Pulp Cap — No Exposure',
                          'Direct Pulp Cap — Pinpoint Exposure (D3110)',
                        ] as const
                      ).map((cap) => (
                        <button
                          key={cap}
                          type="button"
                          onClick={() =>
                            updateToothEntry(tid, (prevEntry) => ({
                              ...prevEntry,
                              pulpCapChoice: cap,
                            }))
                          }
                          className={`px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                            (entry.pulpCapChoice || 'None') === cap
                              ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                              : 'bg-white border-[#E6C89B] text-[#7D470B] hover:bg-[#FDF6EC]'
                          }`}
                        >
                          {cap}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Single-Tooth Surface Multi-Select (Smart B vs F) */
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#141E1A]">
              Restored Surfaces <span className="text-[#9E2A2B]">*</span>
            </span>
            <span className="text-[11px] font-mono text-[#57635D] tabular-nums">
              {data.surfaces.length > 0
                ? `${formatSurfacesForTooth(data.surfaces, singleToothId)} (${data.surfaces.length} surface${
                    data.surfaces.length > 1 ? 's' : ''
                  })`
                : 'Select surfaces'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SURFACES.map((s) => {
              const active = data.surfaces.includes(s);
              const label = formatSurfaceForTooth(s, singleToothId);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSurface(s)}
                  className={`px-3.5 py-1.5 text-xs font-mono font-bold rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Diagnosis / Justification (Single-Tooth Only — multi-tooth has per-tooth Diagnosis & Depth above) */}
      {!isMultiTooth ? (
        <>
          <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
            <span className="block text-xs font-bold text-[#141E1A]">
              Diagnosis / Clinical Reasoning{' '}
              <span className="font-normal text-[#57635D]">(Optional — Dr confirms in Review)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DIAGNOSES.map((diag) => {
                const active = data.diagnosis === diag;
                return (
                  <button
                    key={diag}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        diagnosis: prev.diagnosis === diag ? '' : diag,
                      }))
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {diag}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
          </div>

          {/* Caries Depth & Conditional Pulp Cap */}
          <div className="space-y-2.5 pt-2 border-t border-[#E6E2D8]">
            <span className="block text-xs font-bold text-[#141E1A]">
              Caries Depth <span className="text-[#9E2A2B]">*</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {(['Moderate Dentin', 'Deep Dentin (Near Pulp)'] as const).map((depth) => (
                <button
                  key={depth}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      cariesDepth: depth,
                      pulpCapChoice:
                        depth === 'Moderate Dentin' ? 'None' : prev.pulpCapChoice,
                    }))
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    data.cariesDepth === depth
                      ? depth.startsWith('Deep')
                        ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                        : 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {depth}
                </button>
              ))}
            </div>

            {data.cariesDepth === 'Deep Dentin (Near Pulp)' && (
              <div className="p-3 bg-[#FDF6EC] border border-[#E6C89B] rounded-xl space-y-2">
                <span className="block text-xs font-bold text-[#7D470B]">
                  Deep Excavation — Pulp Cap Protocol ({supplyCloset.disinfectant} +{' '}
                  {supplyCloset.pulpLiner}) <span className="text-[#9E2A2B]">*</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      'Indirect Pulp Cap — No Exposure',
                      'Direct Pulp Cap — Pinpoint Exposure (D3110)',
                    ] as const
                  ).map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({ ...prev, pulpCapChoice: cap }))
                      }
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        data.pulpCapChoice === cap
                          ? 'bg-[#9A5B13] border-[#9A5B13] text-white'
                          : 'bg-white border-[#E6C89B] text-[#7D470B] hover:bg-[#FDF6EC]'
                      }`}
                    >
                      {cap}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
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

      {/* Matrix System Options (Optional — Never Forced) */}
      {!isMultiTooth && (
        <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#141E1A]">
              Matrix System <span className="text-[11px] font-normal text-[#57635D]">(Optional)</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MATRIX_SYSTEM_OPTIONS.map((matrix) => {
              const active = activeMatrix === matrix;
              return (
                <button
                  key={matrix}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      matrixSystemUsed: matrix,
                      wedgeAndRingVerified: matrix !== 'None / Freehand',
                    }))
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {matrix}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Protocol & Supply Closet Materials */}
      <div className="p-4 bg-[#F4F2EC]/75 rounded-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-[#57635D] leading-relaxed">
            <strong className="text-[#141E1A]">Office Protocol:</strong>{' '}
            {supplyCloset.isolation} ·{' '}
            <span className="font-semibold text-[#164238]">Selective Enamel Etch</span>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-[#57635D] whitespace-nowrap">
              Bonding Agent:
            </label>
            <select
              value={activeBond}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, bondingAgentUsed: e.target.value }))
              }
              className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            >
              {bondOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Single-Tooth Multi-Composite + Shade Rows */}
        {!isMultiTooth && (
          <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#141E1A]">
                  Composites &amp; Shades Used
                </span>
                {layers.length > 1 && (
                  <span className="text-[11px] font-mono font-semibold text-[#164238] tabular-nums">
                    · {layers.length} composites
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddCompositeLayer}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#164238] hover:bg-[#10322A] text-[#F9F8F5] rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Composite</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {layers.map((entry, idx) => {
                const rowCompositeOptions = getSupplyOptions(
                  supplyCloset,
                  'composite',
                  [],
                  entry.composite
                );
                const rowShadeOptions = getClinicShades(supplyCloset, entry.shade);
                return (
                  <div
                    key={entry.id}
                    className="p-2.5 bg-white border border-[#E6E2D8] rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <div className={layers.length > 1 ? 'sm:col-span-7' : 'sm:col-span-8'}>
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        {layers.length > 1 ? `Composite #${idx + 1}` : 'Composite'}
                      </label>
                      <select
                        value={entry.composite}
                        onChange={(e) =>
                          handleUpdateLayer(entry.id, { composite: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-[#F9F8F5] border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        {rowCompositeOptions.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-[#57635D] mb-0.5">
                        Shade
                      </label>
                      <select
                        value={entry.shade}
                        onChange={(e) =>
                          handleUpdateLayer(entry.id, { shade: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-[#F9F8F5] border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
                      >
                        {rowShadeOptions.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                      </select>
                    </div>

                    {layers.length > 1 && (
                      <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-4">
                        <button
                          type="button"
                          onClick={() => handleRemoveLayer(entry.id)}
                          title={`Remove composite #${idx + 1}`}
                          className="p-1.5 text-[#57635D] hover:text-[#9E2A2B] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
            <input
              type="checkbox"
              checked={data.flowableLiner}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, flowableLiner: e.target.checked }))
              }
              className="rounded border-[#D4CEC0] accent-[#164238]"
            />
            <span>Flowable Liner</span>
          </label>

          {data.flowableLiner && (
            <select
              value={activeFlowable}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, flowableUsed: e.target.value }))
              }
              className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4CEC0] text-[#141E1A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            >
              {flowableOptions.map((fl) => (
                <option key={fl} value={fl}>
                  {fl}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Mandatory Contact & Occlusion Attestation */}
      <label
        className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-semibold cursor-pointer transition-colors ${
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
          className="rounded border-[#D4CEC0] accent-[#164238]"
        />
        <span>
          Interproximal contacts verified w/ floss; margins smooth; centric &amp; excursive occlusion checked/adjusted by Dr. <span className="text-[#9E2A2B]">*</span>
        </span>
      </label>
    </div>
  );
};
