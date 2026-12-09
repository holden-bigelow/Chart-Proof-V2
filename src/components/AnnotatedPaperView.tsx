import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  ClipboardCheck,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Syringe,
  X,
} from 'lucide-react';
import { ANESTHESIA_SIDES, INJECTION_ROUTES } from '../data/defaults';
import type { InjectionRoute, ProfessorAnnotation } from '../types/clinical';
import { deriveQuadrantsFromNoteText } from '../utils/noteGenerator';
import { detectPhiTypes, redactPhiText } from '../utils/phiGuard';
import { InjectionRoutesPicker, QuadrantCrossPicker } from './QuadrantCrossPicker';

interface AnnotatedPaperViewProps {
  noteText: string;
  annotations: ProfessorAnnotation[];
  activeAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onApplyAnnotation: (annotation: ProfessorAnnotation, replacementOrAddition: string) => void;
  onDismissAnnotation: (id: string) => void;
  onChangeRawNote: (nextNote: string) => void;
  onRunDeepReview: () => void;
  onVaryPhrasing?: () => void;
  onCopyNote: () => void;
  onFinalizeAndExport: () => void;
  copied: boolean;
  finalizedExportNotice: boolean;
  reviewingProfessor: boolean;
  varyingPhrasing: boolean;
  isDoctorAdmin: boolean;
  onRequestDoctorUnlock?: () => void;
}

interface PositionedLine {
  lineIndex: number;
  text: string;
  inlineHighlights: {
    annotation: ProfessorAnnotation;
    startCol: number;
    endCol: number;
  }[];
  belowCallouts: ProfessorAnnotation[];
}

function findQuoteLinePosition(
  lines: string[],
  quote: string
): { lineIndex: number; startCol: number; endCol: number } | null {
  const cleanQuote = quote.trim();
  if (!cleanQuote) return null;

  // 1. Exact single-line match
  for (let i = 0; i < lines.length; i += 1) {
    const idx = lines[i].indexOf(cleanQuote);
    if (idx !== -1) {
      return { lineIndex: i, startCol: idx, endCol: idx + cleanQuote.length };
    }
  }

  // 2. Case-insensitive single-line match
  const lowerQ = cleanQuote.toLowerCase();
  for (let i = 0; i < lines.length; i += 1) {
    const idx = lines[i].toLowerCase().indexOf(lowerQ);
    if (idx !== -1) {
      return { lineIndex: i, startCol: idx, endCol: idx + cleanQuote.length };
    }
  }

  // 3. Multi-line quote or partial prefix match (first line of exactQuote)
  const firstLinePart = cleanQuote.split('\n')[0]?.trim();
  if (firstLinePart && firstLinePart.length >= 10) {
    const lowerFirst = firstLinePart.toLowerCase();
    for (let i = 0; i < lines.length; i += 1) {
      const idx = lines[i].toLowerCase().indexOf(lowerFirst);
      if (idx !== -1) {
        return { lineIndex: i, startCol: idx, endCol: idx + firstLinePart.length };
      }
    }
  }

  return null;
}

function findAnchorLineForMissing(
  lines: string[],
  annotation: ProfessorAnnotation
): number {
  const quote = annotation.exactQuote.trim();
  if (quote) {
    const exactIdx = lines.findIndex((l) => l.trim() === quote);
    if (exactIdx !== -1) return exactIdx;

    const lowerQ = quote.toLowerCase();
    const containsIdx = lines.findIndex((l) => l.toLowerCase().includes(lowerQ));
    if (containsIdx !== -1) return containsIdx;
  }

  // Match by tooth number or section keywords
  const toothMatch = `${annotation.sectionLabel} ${annotation.promptQuestion}`.match(
    /#([1-9]|[12]\d|3[0-2]|[A-T])\b/i
  );
  if (toothMatch) {
    const token = `#${toothMatch[1].toUpperCase()}`;
    const headingIdx = lines.findIndex((l) => l.includes(token) && /[A-Z]{4,}/.test(l));
    if (headingIdx !== -1) return headingIdx;
    const anyIdx = lines.findIndex((l) => l.includes(token));
    if (anyIdx !== -1) return anyIdx;
  }

  // Anchor right before PROVIDER: line
  const providerIdx = lines.findIndex((l) => l.trim().startsWith('PROVIDER:'));
  if (providerIdx > 0) return providerIdx - 1;

  return Math.max(0, lines.length - 1);
}

export const AnnotatedPaperView: React.FC<AnnotatedPaperViewProps> = ({
  noteText,
  annotations,
  activeAnnotationId,
  onSelectAnnotation,
  onApplyAnnotation,
  onDismissAnnotation,
  onChangeRawNote,
  onRunDeepReview,
  onVaryPhrasing,
  onCopyNote,
  onFinalizeAndExport,
  copied,
  finalizedExportNotice,
  reviewingProfessor,
  varyingPhrasing,
  isDoctorAdmin,
  onRequestDoctorUnlock,
}) => {
  const [viewMode, setViewMode] = useState<'annotated' | 'raw'>('annotated');
  const [editorText, setEditorText] = useState('');
  const [bpSys, setBpSys] = useState('');
  const [bpDia, setBpDia] = useState('');
  const [hrVal, setHrVal] = useState('');
  const [anesSides, setAnesSides] = useState<string[]>([]);
  const [anesRoutes, setAnesRoutes] = useState<InjectionRoute[]>([]);
  const [editingAnesLineIdx, setEditingAnesLineIdx] = useState<number | null>(null);
  const [lineAnesSides, setLineAnesSides] = useState<string[]>([]);
  const [lineAnesRoutes, setLineAnesRoutes] = useState<InjectionRoute[]>([]);
  const [editingLineIdx, setEditingLineIdx] = useState<number | null>(null);
  const [editingLineText, setEditingLineText] = useState('');
  const activePopoverRef = useRef<HTMLDivElement | null>(null);
  const editorInputRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineLineInputRef = useRef<HTMLTextAreaElement | null>(null);
  const bpSysInputRef = useRef<HTMLInputElement | null>(null);
  const bpDiaInputRef = useRef<HTMLInputElement | null>(null);
  const hrInputRef = useRef<HTMLInputElement | null>(null);

  const noteDerivedQuads = useMemo(
    () => deriveQuadrantsFromNoteText(noteText),
    [noteText]
  );

  const parseSidesText = (raw: string): string[] => {
    if (!raw || /\[side\/quad/i.test(raw)) return [];
    const lookup = new Map(ANESTHESIA_SIDES.map((s) => [s.toLowerCase(), s]));
    return raw
      .split(/[\/,]/)
      .map((part) => lookup.get(part.trim().toLowerCase()))
      .filter((v): v is string => Boolean(v));
  };

  const parseRoutesText = (raw: string): InjectionRoute[] => {
    if (!raw || /\[route/i.test(raw)) return [];
    const lookup = new Map(INJECTION_ROUTES.map((r) => [r.toLowerCase(), r]));
    return raw
      .split(',')
      .map((part) => lookup.get(part.trim().toLowerCase()))
      .filter((v): v is InjectionRoute => Boolean(v));
  };

  const getAnesthesiaEditorMode = (
    ann: ProfessorAnnotation | null
  ): 'quad_only' | 'route_only' | 'quad_and_route' | null => {
    if (!ann || ann.anchorType !== 'highlight') return null;
    const q = ann.exactQuote.trim();
    const label = ann.sectionLabel.toLowerCase();
    if (/\[side\/quad/i.test(q) || (label.includes('anesthetic quadrant') && !/\bvia\b/i.test(q))) {
      return 'quad_only';
    }
    if (/\[route/i.test(q) || label.includes('injection route')) {
      return 'route_only';
    }
    if (
      /\bvia\b/i.test(q) &&
      (label.includes('anesthes') ||
        label.includes('anesthetic') ||
        /^(UR|UL|LR|LL|Upper|Lower|Right|Left|Bilateral)(?:\/(?:UR|UL|LR|LL|Upper|Lower|Right|Left|Bilateral))*\s+via\s+/i.test(q))
    ) {
      return 'quad_and_route';
    }
    return null;
  };

  const isVitalsAnnotation = (ann: ProfessorAnnotation | null): boolean =>
    Boolean(
      ann &&
        ann.anchorType === 'highlight' &&
        (/bp\s*(?:__+|\d+\s*\/\s*__+)|hr\s*__+/i.test(ann.exactQuote) ||
          ann.sectionLabel.toLowerCase().includes('vitals'))
    );

  const buildVitalsString = (sys: string, dia: string, hr: string): string => {
    const s = sys.trim();
    const d = dia.trim();
    const h = hr.trim();
    if (s && d && h) return `BP ${s}/${d} mmHg | HR ${h} bpm`;
    if (s && d) return `BP ${s}/${d} mmHg`;
    if (h) return `HR ${h} bpm`;
    return '';
  };

  const activeAnnotation = useMemo(
    () => annotations.find((a) => a.id === activeAnnotationId) ?? null,
    [annotations, activeAnnotationId]
  );

  // Sync editor box when a highlight/callout is clicked
  useEffect(() => {
    if (!activeAnnotation) {
      setEditorText('');
      setBpSys('');
      setBpDia('');
      setHrVal('');
      setAnesSides([]);
      setAnesRoutes([]);
      return;
    }
    setEditingAnesLineIdx(null);

    if (isVitalsAnnotation(activeAnnotation)) {
      const q = activeAnnotation.exactQuote;
      const bpMatch = q.match(/BP\s*(\d{2,3}|__+)\s*\/\s*(\d{2,3}|__+)/i);
      const hrMatch = q.match(/HR\s*(\d{2,3}|__+)/i);
      const initSys = bpMatch && /^\d+$/.test(bpMatch[1]) ? bpMatch[1] : '';
      const initDia = bpMatch && /^\d+$/.test(bpMatch[2]) ? bpMatch[2] : '';
      const initHr = hrMatch && /^\d+$/.test(hrMatch[1]) ? hrMatch[1] : '';
      setBpSys(initSys);
      setBpDia(initDia);
      setHrVal(initHr);
      setAnesSides([]);
      setAnesRoutes([]);
      setEditorText(buildVitalsString(initSys, initDia, initHr));
      requestAnimationFrame(() => {
        activePopoverRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        if (!initSys) bpSysInputRef.current?.focus();
        else if (!initDia) bpDiaInputRef.current?.focus();
        else hrInputRef.current?.focus();
      });
      return;
    }

    const anesMode = getAnesthesiaEditorMode(activeAnnotation);
    if (anesMode) {
      setBpSys('');
      setBpDia('');
      setHrVal('');
      if (anesMode === 'quad_only') {
        const seeded = noteDerivedQuads.length > 0 ? [...noteDerivedQuads] : [];
        setAnesSides(seeded);
        setAnesRoutes([]);
        setEditorText(seeded.join('/'));
      } else if (anesMode === 'route_only') {
        const matchingLine = noteText
          .split('\n')
          .find((l) => l.includes(activeAnnotation.exactQuote));
        const sideMatch = matchingLine?.match(/—\s*([^\n]+?)\s+via\s+/i);
        const lineSides = sideMatch ? parseSidesText(sideMatch[1]) : [];
        setAnesSides(lineSides);
        setAnesRoutes([]);
        setEditorText('');
      } else {
        const [sidePart = '', routePart = ''] = activeAnnotation.exactQuote.split(/\s+via\s+/i);
        const parsedSides = parseSidesText(sidePart);
        const parsedRoutes = parseRoutesText(routePart);
        setAnesSides(parsedSides);
        setAnesRoutes(parsedRoutes);
        const nextStr =
          parsedSides.length > 0 && parsedRoutes.length > 0
            ? `${parsedSides.join('/')} via ${parsedRoutes.join(', ')}`
            : activeAnnotation.exactQuote;
        setEditorText(nextStr);
      }
      requestAnimationFrame(() => {
        activePopoverRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      return;
    }

    setBpSys('');
    setBpDia('');
    setHrVal('');
    setAnesSides([]);
    setAnesRoutes([]);
    if (activeAnnotation.anchorType === 'highlight') {
      const q = activeAnnotation.exactQuote.trim();
      const hasBlankPlaceholder = (q.startsWith('[') && q.endsWith(']')) || /__+/.test(q);
      setEditorText(hasBlankPlaceholder ? '' : q);
    } else {
      setEditorText('');
    }
    requestAnimationFrame(() => {
      activePopoverRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      editorInputRef.current?.focus();
    });
  }, [activeAnnotation?.id]);

  // Anchor all highlights and missing-section markers onto exact lines of the note
  const positionedLines: PositionedLine[] = useMemo(() => {
    const rawLines = noteText.split('\n');
    const result: PositionedLine[] = rawLines.map((text, lineIndex) => ({
      lineIndex,
      text,
      inlineHighlights: [],
      belowCallouts: [],
    }));

    annotations.forEach((ann) => {
      if (ann.anchorType === 'highlight') {
        const pos = findQuoteLinePosition(rawLines, ann.exactQuote);
        if (pos && result[pos.lineIndex]) {
          // Avoid overlapping spans on the same line
          const overlaps = result[pos.lineIndex].inlineHighlights.some(
            (existing) =>
              pos.startCol < existing.endCol && pos.endCol > existing.startCol
          );
          if (!overlaps) {
            result[pos.lineIndex].inlineHighlights.push({
              annotation: ann,
              startCol: pos.startCol,
              endCol: pos.endCol,
            });
            return;
          }
        }
        // Fallback: attach as callout on best matching section line so nothing is ever lost
        const fallbackIdx = findAnchorLineForMissing(rawLines, ann);
        result[fallbackIdx]?.belowCallouts.push(ann);
      } else {
        let targetIdx = findAnchorLineForMissing(rawLines, ann);
        // Never attach below NV: or PROVIDER: — attach right above the bottom wrap-up lines
        while (
          targetIdx > 0 &&
          (rawLines[targetIdx]?.trim().startsWith('PROVIDER:') ||
            rawLines[targetIdx]?.trim().startsWith('NV:'))
        ) {
          targetIdx -= 1;
        }
        result[targetIdx]?.belowCallouts.push(ann);
      }
    });

    result.forEach((line) => {
      line.inlineHighlights.sort((a, b) => a.startCol - b.startCol);
    });

    return result;
  }, [noteText, annotations]);

  const notePhi = detectPhiTypes(noteText);
  const criticalCount = annotations.filter((a) => a.severity === 'critical').length;
  const warningCount = annotations.filter((a) => a.severity === 'warning').length;

  const handleOpenAnnotation = (annId: string) => {
    if (!isDoctorAdmin) {
      onRequestDoctorUnlock?.();
      return;
    }
    setEditingLineIdx(null);
    onSelectAnnotation(activeAnnotationId === annId ? null : annId);
  };

  const hasNvLine = useMemo(
    () => noteText.split('\n').some((l) => /^NV:\s*/i.test(l.trim())),
    [noteText]
  );

  const commitInlineLineEdit = (lineIdx: number, nextValue: string) => {
    const lines = noteText.split('\n');
    if (lineIdx >= 0 && lineIdx < lines.length && lines[lineIdx] !== nextValue) {
      lines[lineIdx] = nextValue;
      onChangeRawNote(lines.join('\n'));
    }
    setEditingLineIdx(null);
  };

  const handleInsertNvLine = () => {
    if (!isDoctorAdmin) {
      onRequestDoctorUnlock?.();
      return;
    }
    const lines = noteText.split('\n');
    const providerIdx = lines.findIndex((l) => l.trim().startsWith('PROVIDER:'));
    if (providerIdx !== -1) {
      lines.splice(providerIdx, 0, 'NV: ');
      onChangeRawNote(lines.join('\n'));
      setEditingLineIdx(providerIdx);
      setEditingLineText('NV: ');
    } else {
      const nextNote = `${noteText.trimEnd()}\n\nNV: `;
      onChangeRawNote(nextNote);
      const nextLines = nextNote.split('\n');
      setEditingLineIdx(nextLines.length - 1);
      setEditingLineText('NV: ');
    }
    requestAnimationFrame(() => inlineLineInputRef.current?.focus());
  };

  const renderInlinePopover = (ann: ProfessorAnnotation) => {
    const severityTone =
      ann.severity === 'critical'
        ? 'border-red-300 bg-red-50/40'
        : ann.severity === 'warning'
          ? 'border-amber-300 bg-amber-50/40'
          : 'border-teal-300 bg-teal-50/40';
    const severityLabel =
      ann.severity === 'critical'
        ? 'Fix Chart Error'
        : ann.severity === 'warning'
          ? 'Dr. Input Needed'
          : 'Optional Polish';
    const severityTextTone =
      ann.severity === 'critical'
        ? 'text-red-700'
        : ann.severity === 'warning'
          ? 'text-amber-700'
          : 'text-teal-700';

    return (
      <div
        ref={activePopoverRef}
        className={`my-2 p-3.5 rounded-xl border ${severityTone} shadow-sm space-y-2.5 font-sans`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className={`font-bold uppercase tracking-wider ${severityTextTone}`}>
                {severityLabel}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="font-semibold text-slate-700">{ann.sectionLabel}</span>
            </div>
            <p className="text-xs text-slate-800 leading-snug">{ann.marginComment}</p>
          </div>
          <button
            type="button"
            onClick={() => onSelectAnnotation(null)}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
            aria-label="Close markup"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-xs font-semibold text-slate-900">{ann.promptQuestion}</p>

        {(() => {
          const anesMode = getAnesthesiaEditorMode(ann);
          if (
            ann.quickFixes.length === 0 ||
            anesMode === 'quad_only' ||
            anesMode === 'route_only'
          ) {
            return null;
          }
          return (
            <div className="space-y-1">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Quick Fixes (click to populate or replace):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ann.quickFixes.map((fix) => (
                  <button
                    key={fix.label}
                    type="button"
                    onClick={() => {
                      if (isVitalsAnnotation(ann)) {
                        const m = fix.replacementText.match(/BP\s*(\d{2,3})\s*\/\s*(\d{2,3})(?:\s*mmHg)?(?:\s*\|\s*HR\s*(\d{2,3}))?/i);
                        if (m) {
                          setBpSys(m[1]);
                          setBpDia(m[2]);
                          setHrVal(m[3] || '');
                          setEditorText(buildVitalsString(m[1], m[2], m[3] || ''));
                          return;
                        }
                        setBpSys('');
                        setBpDia('');
                        setHrVal('');
                      }
                      if (anesMode === 'quad_and_route') {
                        const [sp = '', rp = ''] = fix.replacementText.split(/\s+via\s+/i);
                        setAnesSides(parseSidesText(sp));
                        setAnesRoutes(parseRoutesText(rp));
                      }
                      setEditorText(fix.replacementText);
                      editorInputRef.current?.focus();
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                      editorText.trim() === fix.replacementText.trim()
                        ? 'bg-teal-600 border-teal-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    {fix.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {isVitalsAnnotation(ann) ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-end gap-2.5 p-2.5 bg-white border border-slate-200 rounded-lg">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  BP Systolic
                </label>
                <input
                  ref={bpSysInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={bpSys}
                  placeholder="120"
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                    setBpSys(digits);
                    setEditorText(buildVitalsString(digits, bpDia, hrVal));
                    if (digits.length === 3) {
                      bpDiaInputRef.current?.focus();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === '/') {
                      e.preventDefault();
                      bpDiaInputRef.current?.focus();
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!bpDia.trim()) bpDiaInputRef.current?.focus();
                      else if (!hrVal.trim()) hrInputRef.current?.focus();
                      else if (editorText.trim()) onApplyAnnotation(ann, editorText);
                    }
                  }}
                  className="w-16 px-2.5 py-1.5 text-xs font-mono font-semibold text-center bg-slate-50 focus:bg-white border border-slate-300 focus:border-teal-500 rounded-md text-slate-900 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <span className="pb-1.5 text-sm font-bold text-slate-400">/</span>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Diastolic
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={bpDiaInputRef}
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={bpDia}
                    placeholder="80"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                      setBpDia(digits);
                      setEditorText(buildVitalsString(bpSys, digits, hrVal));
                      if (digits.length === 3) {
                        hrInputRef.current?.focus();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!hrVal.trim()) hrInputRef.current?.focus();
                        else if (editorText.trim()) onApplyAnnotation(ann, editorText);
                      }
                    }}
                    className="w-16 px-2.5 py-1.5 text-xs font-mono font-semibold text-center bg-slate-50 focus:bg-white border border-slate-300 focus:border-teal-500 rounded-md text-slate-900 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                  />
                  <span className="text-[11px] font-medium text-slate-500">mmHg</span>
                </div>
              </div>
              <div className="pl-2 border-l border-slate-200">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Heart Rate
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={hrInputRef}
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={hrVal}
                    placeholder="72"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                      setHrVal(digits);
                      setEditorText(buildVitalsString(bpSys, bpDia, digits));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (editorText.trim()) onApplyAnnotation(ann, editorText);
                      }
                    }}
                    className="w-16 px-2.5 py-1.5 text-xs font-mono font-semibold text-center bg-slate-50 focus:bg-white border border-slate-300 focus:border-teal-500 rounded-md text-slate-900 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                  />
                  <span className="text-[11px] font-medium text-slate-500">bpm</span>
                </div>
              </div>
            </div>
            {editorText.trim() && (
              <p className="text-[11px] font-mono text-slate-600 px-1">
                Output: <span className="font-semibold text-slate-900">{editorText}</span>
              </p>
            )}
          </div>
        ) : (() => {
          const anesMode = getAnesthesiaEditorMode(ann);
          if (anesMode === 'quad_only') {
            return (
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                <QuadrantCrossPicker
                  compact
                  sides={anesSides}
                  suggestedQuads={noteDerivedQuads}
                  onToggleSide={(side) => {
                    const next = anesSides.includes(side)
                      ? anesSides.filter((s) => s !== side)
                      : [...anesSides, side];
                    setAnesSides(next);
                    setEditorText(next.join('/'));
                  }}
                  onSetSides={(next) => {
                    setAnesSides(next);
                    setEditorText(next.join('/'));
                  }}
                />
                {editorText.trim() && (
                  <p className="text-[11px] font-mono text-slate-600">
                    Output: <span className="font-semibold text-slate-900">{editorText}</span>
                  </p>
                )}
              </div>
            );
          }
          if (anesMode === 'route_only') {
            return (
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                <InjectionRoutesPicker
                  compact
                  sides={anesSides}
                  suggestedQuads={noteDerivedQuads}
                  routes={anesRoutes}
                  onToggleRoute={(route) => {
                    const next = anesRoutes.includes(route)
                      ? anesRoutes.filter((r) => r !== route)
                      : [...anesRoutes, route];
                    setAnesRoutes(next);
                    setEditorText(next.join(', '));
                  }}
                  onAddRoutes={(toAdd) => {
                    const next = Array.from(new Set([...anesRoutes, ...toAdd]));
                    setAnesRoutes(next);
                    setEditorText(next.join(', '));
                  }}
                />
                {editorText.trim() && (
                  <p className="text-[11px] font-mono text-slate-600">
                    Output: <span className="font-semibold text-slate-900">{editorText}</span>
                  </p>
                )}
              </div>
            );
          }
          if (anesMode === 'quad_and_route') {
            const syncCombined = (nextSides: string[], nextRoutes: InjectionRoute[]) => {
              const sTxt = nextSides.join('/');
              const rTxt = nextRoutes.join(', ');
              setEditorText(sTxt && rTxt ? `${sTxt} via ${rTxt}` : '');
            };
            return (
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                  <div className="sm:col-span-5">
                    <QuadrantCrossPicker
                      compact
                      sides={anesSides}
                      suggestedQuads={noteDerivedQuads}
                      onToggleSide={(side) => {
                        const nextSides = anesSides.includes(side)
                          ? anesSides.filter((s) => s !== side)
                          : [...anesSides, side];
                        setAnesSides(nextSides);
                        syncCombined(nextSides, anesRoutes);
                      }}
                      onSetSides={(nextSides) => {
                        setAnesSides(nextSides);
                        syncCombined(nextSides, anesRoutes);
                      }}
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <InjectionRoutesPicker
                      compact
                      sides={anesSides}
                      suggestedQuads={noteDerivedQuads}
                      routes={anesRoutes}
                      onToggleRoute={(route) => {
                        const nextRoutes = anesRoutes.includes(route)
                          ? anesRoutes.filter((r) => r !== route)
                          : [...anesRoutes, route];
                        setAnesRoutes(nextRoutes);
                        syncCombined(anesSides, nextRoutes);
                      }}
                      onAddRoutes={(toAdd) => {
                        const nextRoutes = Array.from(new Set([...anesRoutes, ...toAdd]));
                        setAnesRoutes(nextRoutes);
                        syncCombined(anesSides, nextRoutes);
                      }}
                    />
                  </div>
                </div>
                {editorText.trim() && (
                  <p className="text-[11px] font-mono text-slate-600">
                    Output: <span className="font-semibold text-slate-900">{editorText}</span>
                  </p>
                )}
              </div>
            );
          }
          return (
            <textarea
              ref={editorInputRef}
              rows={2}
              value={editorText}
              onChange={(e) => setEditorText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (editorText.trim()) {
                    onApplyAnnotation(ann, editorText);
                  }
                }
              }}
              placeholder={
                ann.customPlaceholder ||
                (ann.anchorType === 'highlight'
                  ? 'Edit this phrase or click a quick fix above...'
                  : 'Type missing clinical detail to insert at this section...')
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 focus:border-teal-500 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          );
        })()}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onDismissAnnotation(ann.id)}
            className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Dismiss Mark
          </button>

          <button
            type="button"
            disabled={!editorText.trim()}
            onClick={() => onApplyAnnotation(ann, editorText)}
            className="px-3.5 py-1.5 text-xs font-bold bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {ann.anchorType === 'highlight' ? 'Update This Line' : 'Add to This Section'}
            </span>
          </button>
        </div>
      </div>
    );
  };

  const renderLineWithHighlights = (line: PositionedLine) => {
    const isSectionHeader =
      line.text.trim().length > 0 &&
      !line.text.trim().startsWith('-') &&
      !line.text.trim().startsWith('*') &&
      /^[A-Z0-9\s/&()#+,.-]+:/.test(line.text.trim());

    const activeOnThisLine = line.inlineHighlights.find(
      (h) => h.annotation.id === activeAnnotationId
    )?.annotation;

    const isNvLine = /^NV:\s*/i.test(line.text.trim());
    const isProviderLine = line.text.trim().startsWith('PROVIDER:');
    const isEditingThisLine = editingLineIdx === line.lineIndex;
    const anesLineMatch = line.text.match(
      /^(-\s*Administered:.*?\s+—\s+)([^.\n]+?)\s+via\s+([^.\n]+?)(\.?)$/i
    );
    const isEditingAnesThisLine = editingAnesLineIdx === line.lineIndex && Boolean(anesLineMatch);

    const segments: React.ReactNode[] = [];
    if (line.inlineHighlights.length === 0) {
      segments.push(line.text || '\u00A0');
    } else {
      let cursor = 0;
      line.inlineHighlights.forEach((h, idx) => {
        if (h.startCol > cursor) {
          segments.push(line.text.slice(cursor, h.startCol));
        }
        const sliceText = line.text.slice(h.startCol, h.endCol);
        const isSelected = h.annotation.id === activeAnnotationId;
        const markStyle =
          h.annotation.severity === 'critical'
            ? isSelected
              ? 'bg-red-200 text-red-950 underline decoration-red-600 decoration-2 underline-offset-2 ring-2 ring-red-400/50'
              : 'bg-red-100/90 text-red-950 underline decoration-red-500 decoration-2 underline-offset-2 hover:bg-red-200/80'
            : h.annotation.severity === 'warning'
              ? isSelected
                ? 'bg-amber-200 text-amber-950 underline decoration-amber-600 decoration-2 underline-offset-2 ring-2 ring-amber-400/50'
                : 'bg-amber-100/90 text-amber-950 underline decoration-amber-500 decoration-2 underline-offset-2 hover:bg-amber-200/80'
              : isSelected
                ? 'bg-teal-200 text-teal-950 underline decoration-teal-600 decoration-2 underline-offset-2 ring-2 ring-teal-400/50'
                : 'bg-teal-100/80 text-teal-950 underline decoration-teal-500 decoration-2 underline-offset-2 hover:bg-teal-200/80';

        segments.push(
          <button
            key={`${h.annotation.id}-${idx}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenAnnotation(h.annotation.id);
            }}
            title={h.annotation.marginComment}
            className={`inline text-left px-1 py-0.5 rounded transition-colors cursor-pointer ${markStyle}`}
          >
            <span>{sliceText}</span>
            <span className="ml-1.5 text-[10px] font-sans font-bold uppercase tracking-wide opacity-80">
              [{h.annotation.severity === 'critical' ? 'Fix Error' : h.annotation.severity === 'warning' ? 'Dr. Review' : 'Polish'}]
            </span>
          </button>
        );
        cursor = h.endCol;
      });
      if (cursor < line.text.length) {
        segments.push(line.text.slice(cursor));
      }
    }

    return (
      <div key={line.lineIndex} className="space-y-1">
        {isEditingThisLine ? (
          <div className="space-y-1 py-0.5 font-sans">
            <textarea
              ref={inlineLineInputRef}
              rows={Math.max(1, Math.min(5, Math.ceil(Math.max(editingLineText.length, 40) / 72)))}
              value={editingLineText}
              onChange={(e) => setEditingLineText(e.target.value)}
              onBlur={() => commitInlineLineEdit(line.lineIndex, editingLineText)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitInlineLineEdit(line.lineIndex, editingLineText);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingLineIdx(null);
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-teal-400 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
              <span>Press Enter to save · Esc to cancel</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setEditingLineIdx(null)}
                  className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => commitInlineLineEdit(line.lineIndex, editingLineText)}
                  className="font-bold text-teal-600 hover:text-teal-800 cursor-pointer"
                >
                  Save Line
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            onClick={() => {
              if (!line.text.trim() && !isProviderLine) return;
              if (!isDoctorAdmin) {
                onRequestDoctorUnlock?.();
                return;
              }
              onSelectAnnotation(null);
              setEditingAnesLineIdx(null);
              setEditingLineIdx(line.lineIndex);
              setEditingLineText(line.text);
              requestAnimationFrame(() => {
                const el = inlineLineInputRef.current;
                if (el) {
                  el.focus();
                  el.setSelectionRange(el.value.length, el.value.length);
                }
              });
            }}
            title={line.text.trim() ? 'Click to edit this line directly' : undefined}
            className={`leading-relaxed break-words rounded px-1 -mx-1 transition-colors ${
              line.text.trim()
                ? 'hover:bg-white hover:ring-1 hover:ring-slate-300/70 cursor-text'
                : ''
            } ${
              isNvLine
                ? 'font-semibold text-slate-800 pt-2 border-t border-slate-200 mt-2'
                : isProviderLine
                  ? hasNvLine
                    ? 'font-semibold text-slate-700'
                    : 'font-semibold text-slate-700 pt-2 border-t border-slate-200 mt-2'
                  : isSectionHeader
                    ? 'font-bold text-slate-900 pt-1.5'
                    : 'text-slate-800'
            }`}
          >
            {segments}
            {anesLineMatch && isDoctorAdmin && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectAnnotation(null);
                  setEditingLineIdx(null);
                  if (isEditingAnesThisLine) {
                    setEditingAnesLineIdx(null);
                    return;
                  }
                  const parsedSides = parseSidesText(anesLineMatch[2]);
                  const parsedRoutes = parseRoutesText(anesLineMatch[3]);
                  setLineAnesSides(parsedSides);
                  setLineAnesRoutes(parsedRoutes);
                  setEditingAnesLineIdx(line.lineIndex);
                }}
                className={`ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-sans font-bold rounded border transition-colors cursor-pointer align-middle ${
                  isEditingAnesThisLine
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-teal-300 text-teal-800 hover:bg-teal-50'
                }`}
              >
                <Syringe className="w-2.5 h-2.5" />
                <span>{isEditingAnesThisLine ? 'Close Quad/Route' : 'Quad / Route'}</span>
              </button>
            )}
          </div>
        )}

        {isEditingAnesThisLine && anesLineMatch && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="my-2 p-3.5 rounded-xl border border-teal-300 bg-teal-50/40 shadow-xs space-y-3 font-sans"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Syringe className="w-3.5 h-3.5 text-teal-700" />
                <span>Edit Anesthetic Quadrant &amp; Route</span>
              </span>
              <button
                type="button"
                onClick={() => setEditingAnesLineIdx(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Close quadrant editor"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
              <div className="sm:col-span-5">
                <QuadrantCrossPicker
                  compact
                  sides={lineAnesSides}
                  suggestedQuads={noteDerivedQuads}
                  onToggleSide={(side) =>
                    setLineAnesSides((prev) =>
                      prev.includes(side) ? prev.filter((s) => s !== side) : [...prev, side]
                    )
                  }
                  onSetSides={setLineAnesSides}
                />
              </div>
              <div className="sm:col-span-7">
                <InjectionRoutesPicker
                  compact
                  sides={lineAnesSides}
                  suggestedQuads={noteDerivedQuads}
                  routes={lineAnesRoutes}
                  onToggleRoute={(route) =>
                    setLineAnesRoutes((prev) =>
                      prev.includes(route) ? prev.filter((r) => r !== route) : [...prev, route]
                    )
                  }
                  onAddRoutes={(toAdd) =>
                    setLineAnesRoutes((prev) => Array.from(new Set([...prev, ...toAdd])))
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-slate-600">
                {lineAnesSides.length > 0 ? lineAnesSides.join('/') : '[Side/Quad Required]'} via{' '}
                {lineAnesRoutes.length > 0 ? lineAnesRoutes.join(', ') : '[Route Required]'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAnesLineIdx(null)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={lineAnesSides.length === 0 || lineAnesRoutes.length === 0}
                  onClick={() => {
                    const nextLine = `${anesLineMatch[1]}${lineAnesSides.join('/')} via ${lineAnesRoutes.join(', ')}${anesLineMatch[4] || '.'}`;
                    const lines = noteText.split('\n');
                    lines[line.lineIndex] = nextLine;
                    onChangeRawNote(lines.join('\n'));
                    setEditingAnesLineIdx(null);
                  }}
                  className="px-3 py-1.5 text-xs font-bold bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Quad &amp; Route</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {isProviderLine && !hasNvLine && isDoctorAdmin && (
          <div className="pt-0.5 font-sans">
            <button
              type="button"
              onClick={handleInsertNvLine}
              className="text-[11px] font-semibold text-teal-600 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add NV (Next Visit) line above Provider</span>
            </button>
          </div>
        )}

        {activeOnThisLine && renderInlinePopover(activeOnThisLine)}

        {line.belowCallouts.map((callout) => {
          const isOpen = callout.id === activeAnnotationId;
          const badgeColors =
            callout.severity === 'critical'
              ? 'border-red-200 bg-red-50/70 hover:bg-red-50 text-red-900'
              : callout.severity === 'warning'
                ? 'border-amber-200 bg-amber-50/70 hover:bg-amber-50 text-amber-900'
                : 'border-teal-200 bg-teal-50/70 hover:bg-teal-50 text-teal-900';
          return (
            <div key={callout.id} className="my-1.5">
              <button
                type="button"
                onClick={() => handleOpenAnnotation(callout.id)}
                className={`w-full text-left px-3 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer font-sans ${badgeColors}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold truncate">
                    {callout.severity === 'critical'
                      ? `Action Required · ${callout.sectionLabel}:`
                      : callout.severity === 'warning'
                        ? `Dr. To-Add · ${callout.sectionLabel}:`
                        : `Optional · ${callout.sectionLabel}:`}
                  </span>
                  <span className="truncate opacity-85">{callout.promptQuestion}</span>
                </div>
                <span className="text-[11px] font-bold shrink-0 whitespace-nowrap">
                  {isOpen ? 'Close' : 'Add Here'}
                </span>
              </button>
              {isOpen && renderInlinePopover(callout)}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
      {/* Paper Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-teal-600" />
            <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800">
              Clinical Note — Inline Review
            </h3>
            {reviewingProfessor && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Checking chart...</span>
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
            {annotations.length === 0 ? (
              <span className="text-emerald-700 font-medium">
                No open markup flags on this note
              </span>
            ) : (
              <>
                <span>
                  {annotations.length} inline mark{annotations.length === 1 ? '' : 's'}
                </span>
                {criticalCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-red-700 font-semibold">
                      {criticalCount} error{criticalCount === 1 ? '' : 's'} to fix
                    </span>
                  </>
                )}
                {warningCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 font-semibold">
                      {warningCount} Dr. addition{warningCount === 1 ? '' : 's'}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Click any highlight to answer/fix, or click any line to edit directly</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented View Switcher: Markup View vs Edit Full Note */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('annotated')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'annotated'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Markup View</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isDoctorAdmin) {
                  onRequestDoctorUnlock?.();
                  return;
                }
                setEditingLineIdx(null);
                setViewMode('raw');
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'raw'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Edit3 className="w-3 h-3" />
              <span>Edit Full Note</span>
            </button>
          </div>

          {isDoctorAdmin && (
            <button
              type="button"
              disabled={reviewingProfessor || !noteText.trim()}
              onClick={onRunDeepReview}
              className="px-2.5 py-1 text-[11px] font-semibold bg-teal-50 hover:bg-teal-100 disabled:opacity-50 border border-teal-200 text-teal-700 rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              {reviewingProfessor ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              <span>Re-Check Note</span>
            </button>
          )}

          {onVaryPhrasing && noteText.trim() && isDoctorAdmin && (
            <button
              type="button"
              disabled={varyingPhrasing}
              onClick={onVaryPhrasing}
              className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Vary Phrasing</span>
            </button>
          )}

          <button
            type="button"
            disabled={!noteText.trim()}
            onClick={onCopyNote}
            className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 border border-slate-200 rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Zero-PHI Banner */}
      {notePhi.length > 0 && (
        <div
          role="alert"
          className="px-3 py-2 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>Zero-PHI Alert: Possible {notePhi.join(', ')} in clinical note.</span>
          </div>
          <button
            type="button"
            onClick={() => onChangeRawNote(redactPhiText(noteText))}
            className="px-2 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white rounded flex items-center gap-1 cursor-pointer"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Scrub PHI</span>
          </button>
        </div>
      )}

      {/* Paper Canvas */}
      {viewMode === 'annotated' ? (
        <div className="p-4 sm:p-5 bg-slate-50/70 border border-slate-200 rounded-xl font-mono text-xs space-y-1 max-h-[680px] overflow-y-auto">
          {noteText.trim() ? (
            positionedLines.map((line) => renderLineWithHighlights(line))
          ) : (
            <div className="py-10 text-center text-slate-400 font-sans flex flex-col items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              <span>No clinical note text available yet.</span>
            </div>
          )}
        </div>
      ) : (
        <textarea
          rows={18}
          value={noteText}
          readOnly={!isDoctorAdmin}
          onChange={(e) => onChangeRawNote(e.target.value)}
          placeholder="Edit your clinical note directly here..."
          aria-label="Raw Clinical Note Editor"
          className="w-full p-4 bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-xl text-xs font-mono text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
      )}

      {/* Primary Finalize Button */}
      <button
        type="button"
        disabled={!noteText.trim()}
        onClick={onFinalizeAndExport}
        className="w-full py-2.5 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        <CheckCircle2 className="w-4 h-4" />
        <span>
          {finalizedExportNotice
            ? 'Finalized & Copied to Clipboard'
            : 'Finalize & Export Note'}
        </span>
      </button>
    </div>
  );
};
