import React from 'react';
import type { DeliveriesGuardsData, SupplyCloset } from '../../types/clinical';
import { ToothSelector } from '../ToothSelector';
import { computeDeliveriesGuardsCdt } from '../../utils/noteGenerator';
import { getClinicShades, getSupplyOptions } from '../../data/defaults';

interface DeliveriesGuardsBuilderProps {
  data: DeliveriesGuardsData;
  supplyCloset: SupplyCloset;
  onChange: (
    updater: (prev: DeliveriesGuardsData) => DeliveriesGuardsData
  ) => void;
}

export const DeliveriesGuardsBuilder: React.FC<DeliveriesGuardsBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const cdt = computeDeliveriesGuardsCdt(data);
  const materialOptions = getSupplyOptions(
    supplyCloset,
    'defaultCrownMaterial',
    [
      'Monolithic Zirconia',
      'e.max Lithium Disilicate',
      'PFM',
      'Full Cast Gold',
    ],
    data.restorationMaterial
  );
  const cementOptions = getSupplyOptions(
    supplyCloset,
    'finalCement',
    [],
    data.cementOverride
  );
  const shadeOptions = getClinicShades(supplyCloset, data.shade);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg">
          {(
            [
              { id: 'crown_bridge_delivery', label: 'Crown / Bridge Delivery' },
              { id: 'occlusal_guard', label: 'Occlusal / Night Guard (D9944/D9945)' },
              { id: 'athletic_retainer', label: 'Athletic Guard / Retainer' },
            ] as const
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, subtype: sub.id }))}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                data.subtype === sub.id
                  ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                  : 'text-[#57635D] hover:text-[#141E1A] border border-transparent'
              }`}
            >
              {sub.label}
            </button>
          ))}
        </div>

        <span className="px-2.5 py-1 text-xs font-mono font-bold bg-[#EAF3F0] border border-[#C2D9D0] text-[#164238] rounded-md">
          {cdt.code}
        </span>
      </div>

      {data.subtype === 'crown_bridge_delivery' ? (
        <div className="space-y-4">
          <ToothSelector
            selectedTeeth={data.teeth}
            onChangeTeeth={(teeth) => onChange((prev) => ({ ...prev, teeth }))}
            label="Delivered Restoration Tooth / Teeth"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Material
              </label>
              <select
                value={data.restorationMaterial}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    restorationMaterial: e.target.value,
                  }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
              >
                {materialOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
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
                className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
              >
                {shadeOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Cement (Supply Closet)
              </label>
              {cementOptions.length > 1 ? (
                <select
                  value={data.cementOverride || supplyCloset.finalCement}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      cementOverride: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
                >
                  {cementOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={data.cementOverride}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      cementOverride: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
                />
              )}
            </div>
          </div>

          {/* Intaglio Protocol */}
          <div className="space-y-1.5 pt-2 border-t border-[#E6E2D8]">
            <span className="block text-xs font-semibold text-[#141E1A]">
              Intaglio Surface Protocol <span className="text-[#9E2A2B]">*</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  'Ivoclean + Zirconia Primer',
                  'HF Etch + Silane (e.max)',
                  'Air-abraded / Alloy Primer',
                ] as const
              ).map((proto) => (
                <button
                  key={proto}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({ ...prev, intaglioProtocol: proto }))
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                    data.intaglioProtocol === proto
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {proto}
                </button>
              ))}
            </div>
          </div>

          {/* Pre-Cement Margin & Esthetic Checks */}
          <div className="space-y-2 pt-2 border-t border-[#E6E2D8]">
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.preCementPaVerified}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      preCementPaVerified: e.target.checked,
                    }))
                  }
                  className="rounded border-[#D4CEC0] accent-[#164238]"
                />
                <span>
                  Pre-cementation BW/PA radiograph verified closed margins <span className="text-[#9E2A2B]">*</span>
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-[#57635D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.preCementClinicalOnly}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      preCementClinicalOnly: e.target.checked,
                    }))
                  }
                  className="rounded border-[#D4CEC0] accent-[#164238]"
                />
                <span>Or clinically verified equigingival/supragingival</span>
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
              <input
                type="checkbox"
                checked={data.patientEstheticApproved}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    patientEstheticApproved: e.target.checked,
                  }))
                }
                className="rounded border-[#D4CEC0] accent-[#164238]"
              />
              <span>Patient viewed in mirror &amp; approved shade/esthetics prior to cementation</span>
            </label>

            <label
              className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs font-semibold cursor-pointer ${
                data.cementCleanupAttested
                  ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
                  : 'bg-[#FDF6EC] border-[#E6C89B] text-[#7D470B]'
              }`}
            >
              <input
                type="checkbox"
                checked={data.cementCleanupAttested}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    cementCleanupAttested: e.target.checked,
                  }))
                }
                className="rounded border-[#D4CEC0] accent-[#164238] mt-0.5"
              />
              <span>
                Tack-cured &amp; all excess cement removed from sulcus and interproximal contacts verified clear w/ knotted floss; Dr. verified centric/excursive occlusion. <span className="text-[#9E2A2B]">*</span>
              </span>
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#141E1A]">
                Arch <span className="text-[#9E2A2B]">*</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['Upper', 'Lower', 'Both'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, guardArch: a }))}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      data.guardArch === a
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A]'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#141E1A]">
                Appliance Type <span className="text-[#9E2A2B]">*</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(data.subtype === 'occlusal_guard'
                  ? (['Hard Acrylic', 'Hard/Soft Dual Laminate'] as const)
                  : ([
                      'Essix / Vivera Retainer',
                      'Hawley Retainer',
                      'Athletic Mouthguard',
                    ] as const)
                ).map((gt) => (
                  <button
                    key={gt}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, guardType: gt }))}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      data.guardType === gt
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A]'
                    }`}
                  >
                    {gt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label
            className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs font-semibold cursor-pointer ${
              data.guardVerified
                ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#141E1A]'
                : 'bg-[#FDF6EC] border-[#E6C89B] text-[#7D470B]'
            }`}
          >
            <input
              type="checkbox"
              checked={data.guardVerified}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, guardVerified: e.target.checked }))
              }
              className="rounded border-[#D4CEC0] accent-[#164238] mt-0.5"
            />
            <span>
              Retention &amp; comfort verified, bilateral posterior contacts &amp; anterior guidance adjusted, hygiene &amp; wear schedule reviewed (Lab: {supplyCloset.defaultLab}). <span className="text-[#9E2A2B]">*</span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
};
