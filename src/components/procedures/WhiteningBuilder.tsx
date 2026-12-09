import React from 'react';
import type { SupplyCloset, WhiteningData } from '../../types/clinical';
import { computeWhiteningCdt } from '../../utils/noteGenerator';
import { getClinicShades, getSupplyOptions } from '../../data/defaults';

interface WhiteningBuilderProps {
  data: WhiteningData;
  supplyCloset: SupplyCloset;
  onChange: (updater: (prev: WhiteningData) => WhiteningData) => void;
}

export const WhiteningBuilder: React.FC<WhiteningBuilderProps> = ({
  data,
  supplyCloset,
  onChange,
}) => {
  const cdt = computeWhiteningCdt(data);
  const isInOffice = data.subtype === 'in_office_whitening';
  const systemOptions = getSupplyOptions(
    supplyCloset,
    'whiteningSystems',
    [],
    data.systemBrand
  );
  const shadeOptions = getClinicShades(
    supplyCloset,
    data.preOpShade || data.postOpShade
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg">
          {(
            [
              { id: 'in_office_whitening', label: 'In-Office (KöR / Zoom)' },
              { id: 'kor_takehome_scan', label: 'KöR / Take-Home Scan' },
              { id: 'take_home_delivery', label: 'Take-Home Kit Delivery' },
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

      {/* System & Pre/Post Shade */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
            Whitening System (Supply Closet)
          </label>
          {systemOptions.length > 1 ? (
            <select
              value={data.systemBrand || supplyCloset.whiteningSystems}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, systemBrand: e.target.value }))
              }
              className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
            >
              {systemOptions.map((sys) => (
                <option key={sys} value={sys}>
                  {sys}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={data.systemBrand}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, systemBrand: e.target.value }))
              }
              placeholder={supplyCloset.whiteningSystems}
              className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
            />
          )}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
            Pre-Op Shade {isInOffice && <span className="text-[#9E2A2B]">*</span>}
          </label>
          <select
            value={data.preOpShade}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, preOpShade: e.target.value }))
            }
            className="w-full px-3 py-1.5 text-xs font-mono font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
          >
            <option value="">Select Pre-Op Shade</option>
            {shadeOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {isInOffice && (
          <div>
            <label className="block text-[11px] font-semibold text-[#57635D] mb-1">
              Post-Op Shade <span className="text-[#9E2A2B]">*</span>
            </label>
            <select
              value={data.postOpShade}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, postOpShade: e.target.value }))
              }
              className="w-full px-3 py-1.5 text-xs font-mono font-semibold bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A]"
            >
              <option value="">Select Post-Op Shade</option>
              {shadeOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Healthy Tissue & Informed Consent */}
      <label className="p-3 bg-[#F4F2EC]/75 rounded-xl flex items-start gap-2.5 text-xs font-semibold text-[#141E1A] cursor-pointer">
        <input
          type="checkbox"
          checked={data.tissueAndConsentVerified}
          onChange={(e) =>
            onChange((prev) => ({
              ...prev,
              tissueAndConsentVerified: e.target.checked,
            }))
          }
          className="rounded border-[#D4CEC0] accent-[#164238] mt-0.5"
        />
        <span>
          Healthy gingival tissue &amp; caries-free anterior clearance verified; informed consent reviewed regarding transient thermal sensitivity (&ldquo;zingers&rdquo;) and existing restorations not changing color. <span className="text-[#9E2A2B]">*</span>
        </span>
      </label>

      {/* In-Office Specifics */}
      {isInOffice && (
        <div className="p-3.5 bg-[#F4F2EC]/75 rounded-xl space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Cycles (x {data.minutesPerCycle} mins)
              </span>
              <div className="flex gap-1.5">
                {(['2', '3', '4'] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({ ...prev, cyclesCount: cnt }))
                    }
                    className={`px-3 py-1.5 text-xs font-mono font-bold rounded-md border cursor-pointer ${
                      data.cyclesCount === cnt
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A]'
                    }`}
                  >
                    {cnt} cycles
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-[#57635D] mb-1">
                Desensitizer Applied
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    'KöR Desensitizer',
                    'Potassium Nitrate',
                    'Sodium Fluoride Varnish',
                  ] as const
                ).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({ ...prev, desensitizer: d }))
                    }
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                      data.desensitizer === d
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#141E1A]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#141E1A] cursor-pointer">
            <input
              type="checkbox"
              checked={data.postOpDietReviewed}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  postOpDietReviewed: e.target.checked,
                }))
              }
              className="rounded border-[#D4CEC0] accent-[#164238]"
            />
            <span>
              Lip/cheek retraction + liquid dam gingival barrier cured with zero leaks; 48-hour white diet &amp; sensitivity instructions reviewed.
            </span>
          </label>
        </div>
      )}
    </div>
  );
};
