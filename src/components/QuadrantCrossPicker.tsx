import React, { useEffect, useState } from 'react';
import { Check, CornerDownRight } from 'lucide-react';
import { INJECTION_ROUTES } from '../data/defaults';
import type { InjectionRoute } from '../types/clinical';

export const ARCH_BROAD_SIDES = ['Upper', 'Lower', 'Right', 'Left', 'Bilateral'] as const;

const QUADRANT_CELLS: {
  code: 'UR' | 'UL' | 'LR' | 'LL';
  sublabel: string;
  borderClass: string;
}[] = [
  { code: 'UR', sublabel: 'Upper R', borderClass: 'border-r border-b border-[#E6E2D8]' },
  { code: 'UL', sublabel: 'Upper L', borderClass: 'border-b border-[#E6E2D8]' },
  { code: 'LR', sublabel: 'Lower R', borderClass: 'border-r border-[#E6E2D8]' },
  { code: 'LL', sublabel: 'Lower L', borderClass: '' },
];

const UPPER_FIRST_ROUTES: InjectionRoute[] = [
  'Buccal Infil',
  'Lingual/Palatal Infil',
  'PSA',
  'MSA',
  'ASA',
  'PDL / Intraosseous',
];

const LOWER_FIRST_ROUTES: InjectionRoute[] = [
  'IANB',
  'Long Buccal',
  'Mental Block',
  'Buccal Infil',
  'Lingual/Palatal Infil',
  'Gow-Gates',
  'PDL / Intraosseous',
];

function setsMatch(a: string[], b: string[]): boolean {
  const sa = Array.from(new Set(a)).sort();
  const sb = Array.from(new Set(b)).sort();
  if (sa.length !== sb.length) return false;
  return sa.every((val, i) => val === sb[i]);
}

interface QuadrantCrossPickerProps {
  sides: string[];
  suggestedQuads?: string[];
  onToggleSide: (side: string) => void;
  onSetSides: (sides: string[]) => void;
  compact?: boolean;
}

export const QuadrantCrossPicker: React.FC<QuadrantCrossPickerProps> = ({
  sides,
  suggestedQuads = [],
  onToggleSide,
  onSetSides,
  compact = false,
}) => {
  const hasBroadSelected = sides.some((s) =>
    (ARCH_BROAD_SIDES as readonly string[]).includes(s)
  );
  const [showBroad, setShowBroad] = useState(hasBroadSelected);

  useEffect(() => {
    if (hasBroadSelected) setShowBroad(true);
  }, [hasBroadSelected]);

  const matchesTeeth =
    suggestedQuads.length > 0 && setsMatch(sides, suggestedQuads);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span
          className={`${
            compact ? 'text-[11px]' : 'text-xs'
          } font-semibold text-[#141E1A]`}
        >
          1. Where (Side / Quadrant)
        </span>

        {suggestedQuads.length > 0 &&
          (matchesTeeth ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#164238] bg-[#EAF3F0] border border-[#C2D9D0] px-1.5 py-0.5 rounded">
              <Check className="w-2.5 h-2.5" />
              <span>Matches Teeth</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onSetSides(suggestedQuads)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#164238] bg-[#EAF3F0] hover:bg-[#DDECE6] border border-[#C2D9D0] px-2 py-0.5 rounded transition-colors cursor-pointer"
            >
              <CornerDownRight className="w-2.5 h-2.5" />
              <span>Match {suggestedQuads.join('/')}</span>
            </button>
          ))}
      </div>

      {/* 2x2 Dental Quadrant Cross (Patient Orientation: UR | UL over LR | LL) */}
      <div className="inline-grid grid-cols-2 w-full max-w-[216px] border border-[#D4CEC0] rounded-lg overflow-hidden bg-white">
        {QUADRANT_CELLS.map((cell) => {
          const active = sides.includes(cell.code);
          const isSuggested = suggestedQuads.includes(cell.code);
          return (
            <button
              key={cell.code}
              type="button"
              onClick={() => onToggleSide(cell.code)}
              aria-pressed={active}
              className={`${cell.borderClass} ${
                compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
              } flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#164238] text-[#F9F8F5]'
                  : isSuggested
                    ? 'bg-[#EAF3F0]/65 text-[#164238] hover:bg-[#EAF3F0]'
                    : 'bg-white text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              <span className="text-xs font-bold tracking-tight">{cell.code}</span>
              <span
                className={`text-[9px] font-medium whitespace-nowrap ${
                  active ? 'text-[#D7E6E0]' : 'text-[#57635D]'
                }`}
              >
                {cell.sublabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Broad Arch / Bilateral Options */}
      <div>
        <button
          type="button"
          onClick={() => setShowBroad((v) => !v)}
          className="text-[11px] font-semibold text-[#57635D] hover:text-[#164238] cursor-pointer"
        >
          {showBroad ? 'Hide Full Arch / Bilateral' : '+ Full Arch / Bilateral'}
        </button>

        {showBroad && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {ARCH_BROAD_SIDES.map((side) => {
              const active = sides.includes(side);
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => onToggleSide(side)}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                      : 'bg-white border-[#D4CEC0] text-[#57635D] hover:bg-[#F4F2EC]'
                  }`}
                >
                  {side}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface InjectionRoutesPickerProps {
  sides: string[];
  suggestedQuads?: string[];
  routes: InjectionRoute[];
  onToggleRoute: (route: InjectionRoute) => void;
  onAddRoutes?: (routesToAdd: InjectionRoute[]) => void;
  compact?: boolean;
}

export const InjectionRoutesPicker: React.FC<InjectionRoutesPickerProps> = ({
  sides,
  suggestedQuads = [],
  routes,
  onToggleRoute,
  onAddRoutes,
  compact = false,
}) => {
  const effectiveSides = sides.length > 0 ? sides : suggestedQuads;
  const hasUpper = effectiveSides.some((s) => s === 'UR' || s === 'UL' || s === 'Upper');
  const hasLower = effectiveSides.some((s) => s === 'LR' || s === 'LL' || s === 'Lower');
  const isUpperOnly = hasUpper && !hasLower;
  const isLowerOnly = hasLower && !hasUpper;

  const primaryRoutes: InjectionRoute[] = isUpperOnly
    ? UPPER_FIRST_ROUTES
    : isLowerOnly
      ? LOWER_FIRST_ROUTES
      : INJECTION_ROUTES;

  const secondaryRoutes: InjectionRoute[] = isUpperOnly
    ? INJECTION_ROUTES.filter((r) => !UPPER_FIRST_ROUTES.includes(r))
    : isLowerOnly
      ? INJECTION_ROUTES.filter((r) => !LOWER_FIRST_ROUTES.includes(r))
      : [];

  const hasSecondarySelected = secondaryRoutes.some((r) => routes.includes(r));
  const [showAllRoutes, setShowAllRoutes] = useState(hasSecondarySelected);

  useEffect(() => {
    if (hasSecondarySelected) setShowAllRoutes(true);
  }, [hasSecondarySelected]);

  const showIabCombo =
    isLowerOnly &&
    Boolean(onAddRoutes) &&
    !(routes.includes('IANB') && routes.includes('Long Buccal'));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`${
            compact ? 'text-[11px]' : 'text-xs'
          } font-semibold text-[#141E1A]`}
        >
          2. Injection Technique
          {isUpperOnly && (
            <span className="ml-1.5 text-[10px] font-medium text-[#164238]">
              (Upper Arch)
            </span>
          )}
          {isLowerOnly && (
            <span className="ml-1.5 text-[10px] font-medium text-[#164238]">
              (Lower Arch)
            </span>
          )}
          {routes.length === 0 && (
            <span className="ml-1.5 text-[10px] font-normal text-[#57635D]">
              (Optional — Dr confirms)
            </span>
          )}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {onAddRoutes && !routes.includes('Buccal Infil') && (
            <button
              type="button"
              onClick={() => onAddRoutes(['Buccal Infil'])}
              className="text-[10px] font-semibold text-[#164238] bg-[#EAF3F0] hover:bg-[#DDECE6] border border-[#C2D9D0] px-2 py-0.5 rounded-md transition-colors cursor-pointer"
            >
              + Local Buccal Infil
            </button>
          )}
          {onAddRoutes &&
            !(routes.includes('Buccal Infil') && routes.includes('Lingual/Palatal Infil')) && (
              <button
                type="button"
                onClick={() => onAddRoutes(['Buccal Infil', 'Lingual/Palatal Infil'])}
                className="text-[10px] font-semibold text-[#164238] bg-[#EAF3F0] hover:bg-[#DDECE6] border border-[#C2D9D0] px-2 py-0.5 rounded-md transition-colors cursor-pointer"
              >
                + Buccal + Lingual/Palatal
              </button>
            )}
          {showIabCombo && onAddRoutes && (
            <button
              type="button"
              onClick={() => onAddRoutes(['IANB', 'Long Buccal'])}
              className="text-[10px] font-semibold text-[#164238] bg-[#EAF3F0] hover:bg-[#DDECE6] border border-[#C2D9D0] px-2 py-0.5 rounded-md transition-colors cursor-pointer"
            >
              + IANB &amp; Long Buccal
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {primaryRoutes.map((route) => {
          const active = routes.includes(route);
          return (
            <button
              key={route}
              type="button"
              onClick={() => onToggleRoute(route)}
              className={`${
                compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
              } font-semibold rounded-md border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                  : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              {route}
            </button>
          );
        })}
      </div>

      {secondaryRoutes.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowAllRoutes((v) => !v)}
            className="text-[11px] font-semibold text-[#57635D] hover:text-[#164238] cursor-pointer"
          >
            {showAllRoutes
              ? `Hide ${isUpperOnly ? 'Lower' : 'Upper'} Routes`
              : `+ ${isUpperOnly ? 'Lower' : 'Upper'} Routes (${secondaryRoutes.length})`}
          </button>

          {showAllRoutes && (
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {secondaryRoutes.map((route) => {
                const active = routes.includes(route);
                return (
                  <button
                    key={route}
                    type="button"
                    onClick={() => onToggleRoute(route)}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#164238] border-[#164238] text-[#F9F8F5]'
                        : 'bg-white border-[#D4CEC0] text-[#57635D] hover:bg-[#F4F2EC]'
                    }`}
                  >
                    {route}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
