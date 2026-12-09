import React, { useState } from 'react';

interface ToothSelectorProps {
  selectedTeeth: number[];
  onChangeTeeth: (teeth: number[]) => void;
  multiSelect?: boolean;
  primaryTeeth?: string[];
  onChangePrimaryTeeth?: (primary: string[]) => void;
  label?: string;
}

const UPPER_TEETH = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const LOWER_TEETH = [32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17];

const UPPER_PRIMARY = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const LOWER_PRIMARY = ['T', 'S', 'R', 'Q', 'P', 'O', 'N', 'M', 'L', 'K'];

export const ToothSelector: React.FC<ToothSelectorProps> = ({
  selectedTeeth,
  onChangeTeeth,
  multiSelect = true,
  primaryTeeth,
  onChangePrimaryTeeth,
  label = 'Universal Tooth Selector',
}) => {
  const supportsPrimary = Boolean(onChangePrimaryTeeth);
  const [dentition, setDentition] = useState<'permanent' | 'primary'>(
    primaryTeeth && primaryTeeth.length > 0 && selectedTeeth.length === 0
      ? 'primary'
      : 'permanent'
  );
  const [quickInput, setQuickInput] = useState('');

  const applyQuickInput = () => {
    const tokens = quickInput
      .toUpperCase()
      .split(/[\s,;]+/)
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const parsedPerm: number[] = [];
    const parsedPrim: string[] = [];

    for (const token of tokens) {
      if (/^\d+$/.test(token)) {
        const num = Number(token);
        if (num >= 1 && num <= 32) {
          parsedPerm.push(num);
        }
      } else if (supportsPrimary && /^[A-T]$/.test(token)) {
        parsedPrim.push(token);
      }
    }

    if (parsedPerm.length > 0) {
      if (multiSelect) {
        const merged = Array.from(new Set([...selectedTeeth, ...parsedPerm])).sort(
          (a, b) => a - b
        );
        onChangeTeeth(merged);
      } else {
        onChangeTeeth([parsedPerm[0]]);
        if (supportsPrimary) onChangePrimaryTeeth?.([]);
      }
      setDentition('permanent');
    }

    if (parsedPrim.length > 0 && supportsPrimary && onChangePrimaryTeeth) {
      if (multiSelect) {
        const mergedPrim = Array.from(
          new Set([...(primaryTeeth ?? []), ...parsedPrim])
        ).sort();
        onChangePrimaryTeeth(mergedPrim);
      } else {
        onChangePrimaryTeeth([parsedPrim[0]]);
        if (parsedPerm.length === 0) onChangeTeeth([]);
      }
      if (parsedPerm.length === 0) setDentition('primary');
    }

    if (parsedPerm.length > 0 || parsedPrim.length > 0) {
      setQuickInput('');
    }
  };

  const toggleTooth = (tooth: number) => {
    const exists = selectedTeeth.includes(tooth);
    if (multiSelect) {
      onChangeTeeth(
        exists
          ? selectedTeeth.filter((t) => t !== tooth)
          : [...selectedTeeth, tooth].sort((a, b) => a - b)
      );
    } else {
      onChangeTeeth(exists ? [] : [tooth]);
    }
  };

  const togglePrimary = (letter: string) => {
    if (!onChangePrimaryTeeth) return;
    const current = primaryTeeth ?? [];
    const exists = current.includes(letter);
    if (multiSelect) {
      onChangePrimaryTeeth(
        exists ? current.filter((l) => l !== letter) : [...current, letter].sort()
      );
    } else {
      onChangePrimaryTeeth(exists ? [] : [letter]);
    }
  };

  const renderPermanentRow = (teeth: number[], rowLabel: string) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] font-medium text-[#57635D]">
        <span>{rowLabel}</span>
        <span>Right → Left</span>
      </div>
      <div className="grid grid-cols-8 sm:grid-cols-16 gap-1">
        {teeth.map((t) => {
          const active = selectedTeeth.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleTooth(t)}
              className={`h-8 text-xs font-mono font-semibold rounded-md border tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                active
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5] shadow-2xs'
                  : 'bg-white border-[#E6E2D8] text-[#141E1A] hover:border-[#164238] hover:bg-[#EAF3F0]'
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderPrimaryRow = (letters: string[], rowLabel: string) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] font-medium text-[#57635D]">
        <span>{rowLabel}</span>
        <span>Right → Left</span>
      </div>
      <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
        {letters.map((l) => {
          const active = (primaryTeeth ?? []).includes(l);
          return (
            <button
              key={l}
              type="button"
              onClick={() => togglePrimary(l)}
              className={`h-8 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer flex items-center justify-center ${
                active
                  ? 'bg-[#164238] border-[#164238] text-[#F9F8F5] shadow-2xs'
                  : 'bg-white border-[#E6E2D8] text-[#141E1A] hover:border-[#164238] hover:bg-[#EAF3F0]'
              }`}
            >
              {l}
            </button>
          );
        })}
      </div>
    </div>
  );

  const combinedSelection = [
    ...selectedTeeth.map((t) => `#${t}`),
    ...(primaryTeeth ?? []).map((p) => `#${p}`),
  ];

  return (
    <div className="p-3.5 bg-[#F4F2EC]/75 rounded-xl space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#141E1A]">
            {label} {supportsPrimary ? '(#1–#32 / A–T)' : '(#1–#32)'}
          </span>
          {supportsPrimary && (
            <div className="flex items-center gap-1 p-0.5 bg-[#E6E2D8] rounded-md">
              <button
                type="button"
                onClick={() => setDentition('permanent')}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                  dentition === 'permanent'
                    ? 'bg-white text-[#141E1A] shadow-2xs'
                    : 'text-[#57635D]'
                }`}
              >
                Permanent (#1–32)
              </button>
              <button
                type="button"
                onClick={() => setDentition('primary')}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                  dentition === 'primary'
                    ? 'bg-white text-[#141E1A] shadow-2xs'
                    : 'text-[#57635D]'
                }`}
              >
                Primary (A–T)
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyQuickInput();
                }
              }}
              aria-label="Type tooth number"
              placeholder={
                multiSelect
                  ? supportsPrimary
                    ? 'Type # (e.g. 19 or 3, 14, A)'
                    : 'Type # (e.g. 19 or 3, 14)'
                  : 'Type # (e.g. 19)'
              }
              className="w-36 sm:w-44 px-2 py-1 text-xs font-mono bg-white border border-[#D4CEC0] rounded-md text-[#141E1A] placeholder:text-[#57635D]/70 focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238]"
            />
            <button
              type="button"
              onClick={applyQuickInput}
              disabled={!quickInput.trim()}
              className="px-2 py-1 text-[11px] font-semibold bg-[#164238] hover:bg-[#10322A] disabled:bg-[#E6E2D8] disabled:text-[#57635D] text-[#F9F8F5] rounded-md cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              Add
            </button>
          </div>

          <span className="text-xs font-mono text-[#164238] font-semibold tabular-nums">
            {combinedSelection.length > 0
              ? `Selected: ${combinedSelection.join(', ')}`
              : 'Tap or type #'}
          </span>
          {combinedSelection.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeTeeth([]);
                onChangePrimaryTeeth?.([]);
              }}
              className="text-xs text-[#57635D] hover:text-[#141E1A] underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {dentition === 'permanent' ? (
        <>
          {renderPermanentRow(UPPER_TEETH, 'Maxillary Arch (#1–#16)')}
          {renderPermanentRow(LOWER_TEETH, 'Mandibular Arch (#32–#17)')}
        </>
      ) : (
        <>
          {renderPrimaryRow(UPPER_PRIMARY, 'Maxillary Primary (A–J)')}
          {renderPrimaryRow(LOWER_PRIMARY, 'Mandibular Primary (T–K)')}
        </>
      )}
    </div>
  );
};
