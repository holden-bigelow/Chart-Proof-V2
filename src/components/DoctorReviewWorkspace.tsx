import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wand2,
  FileText,
  X,
} from 'lucide-react';
import type { ClinicSettings, DrQueueItem } from '../types/clinical';
import { formatAssistantSignature } from '../utils/noteGenerator';
import { detectPhiTypes } from '../utils/phiGuard';

export interface DoctorAuditGap {
  id: string;
  pillar: 'diagnostics' | 'consent' | 'procedure' | 'postOp';
  severity: 'critical' | 'recommended' | 'polish';
  title: string;
  whyItMatters: string;
  question: string;
  quickPicks: string[];
  allowMulti: boolean;
}

export interface DoctorAuditResult {
  defensibilityScore: number;
  verdictSummary: string;
  pillarScores: {
    diagnostics: number;
    consent: number;
    procedure: number;
    postOp: number;
  };
  gaps: DoctorAuditGap[];
  consistencyWarnings: string[];
  alreadyStrong: string[];
}

interface DoctorReviewWorkspaceProps {
  queueItem: DrQueueItem;
  settings: ClinicSettings;
  isDoctorAdmin: boolean;
  onRequestDoctorUnlock: () => void;
  onUpdateQueueNote: (newNote: string) => void;
  onUpdateAuditScore: (score: number, critique: string) => void;
  onToggleQueueFinalized: () => void;
  onEditInBuilder: () => void;
}

const STYLE_LABELS = [
  'Crisp Operative Narrative',
  'Structured Charting Flow',
  'Medicolegal Precision',
  'Chairside Conversational Pro',
  'Executive Clinical Summary',
];

const doctorAuditCache = new Map<string, DoctorAuditResult>();
const chartAddressedTopicsMap = new Map<string, string[]>();
const chartDismissedGapIdsMap = new Map<string, Record<string, boolean>>();

function getAuditCacheKey(chartId: string, noteText: string): string {
  return `${chartId}::${noteText}`;
}

function setCachedAudit(chartId: string, noteText: string, result: DoctorAuditResult) {
  if (doctorAuditCache.size >= 50) {
    const oldestKey = doctorAuditCache.keys().next().value;
    if (oldestKey) doctorAuditCache.delete(oldestKey);
  }
  doctorAuditCache.set(getAuditCacheKey(chartId, noteText), result);
}

export const DoctorReviewWorkspace: React.FC<DoctorReviewWorkspaceProps> = ({
  queueItem,
  settings,
  isDoctorAdmin,
  onRequestDoctorUnlock,
  onUpdateQueueNote,
  onUpdateAuditScore,
  onToggleQueueFinalized,
  onEditInBuilder,
}) => {
  const [noteDraft, setNoteDraft] = useState(queueItem.fullNote);
  const [audit, setAudit] = useState<DoctorAuditResult | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [hasDoctorRevised, setHasDoctorRevised] = useState(false);

  // Hole Finder tracking (prevents asking the same question repeatedly)
  const [gapAnswers, setGapAnswers] = useState<Record<string, string[]>>({});
  const [customGapInputs, setCustomGapInputs] = useState<Record<string, string>>({});
  const [dismissedGapIds, setDismissedGapIds] = useState<Record<string, boolean>>(
    () => chartDismissedGapIdsMap.get(queueItem.id) ?? {}
  );
  const [addressedTopics, setAddressedTopics] = useState<string[]>(
    () => chartAddressedTopicsMap.get(queueItem.id) ?? []
  );
  const [doctorAddendum, setDoctorAddendum] = useState('');

  const [isCompiling, setIsCompiling] = useState(false);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [styleIndex, setStyleIndex] = useState(0);
  const [activeStyleName, setActiveStyleName] = useState<string | null>(null);
  const [remainingWarnings, setRemainingWarnings] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'note' | 'audit'>('note');

  const isFinalized = queueItem.status === 'finalized';
  const autoAuditedKeyRef = useRef<string | null>(null);
  const latestAuditRequestIdRef = useRef<number>(0);
  const activeChartIdRef = useRef<string>(queueItem.id);
  const lastCommittedNoteRef = useRef<string>(queueItem.fullNote);
  const lastSnapshotUpdatedAtRef = useRef<number | undefined>(
    queueItem.sessionSnapshot?.updatedAt
  );
  const noteDraftRef = useRef<string>(queueItem.fullNote);
  noteDraftRef.current = noteDraft;
  const isTextareaFocusedRef = useRef<boolean>(false);
  const hasPendingLocalNoteRef = useRef<boolean>(false);
  const lastLocalCommitAtRef = useRef<number>(0);
  const noteSyncTimerRef = useRef<number | null>(null);
  const onUpdateQueueNoteRef = useRef(onUpdateQueueNote);
  onUpdateQueueNoteRef.current = onUpdateQueueNote;
  const addressedTopicsRef = useRef<string[]>(addressedTopics);
  addressedTopicsRef.current = addressedTopics;

  const flushPendingNoteSync = () => {
    if (noteSyncTimerRef.current !== null) {
      window.clearTimeout(noteSyncTimerRef.current);
      noteSyncTimerRef.current = null;
    }
    if (hasPendingLocalNoteRef.current) {
      const latest = noteDraftRef.current;
      hasPendingLocalNoteRef.current = false;
      lastCommittedNoteRef.current = latest;
      lastLocalCommitAtRef.current = Date.now();
      onUpdateQueueNoteRef.current(latest);
    }
  };

  useEffect(() => {
    return () => {
      if (noteSyncTimerRef.current !== null) {
        window.clearTimeout(noteSyncTimerRef.current);
        noteSyncTimerRef.current = null;
      }
      if (hasPendingLocalNoteRef.current) {
        hasPendingLocalNoteRef.current = false;
        onUpdateQueueNoteRef.current(noteDraftRef.current);
      }
    };
  }, []);

  const handleManualNoteChange = (nextNote: string) => {
    noteDraftRef.current = nextNote;
    setNoteDraft(nextNote);
    setHasDoctorRevised(true);
    hasPendingLocalNoteRef.current = true;
    lastCommittedNoteRef.current = nextNote;
    lastLocalCommitAtRef.current = Date.now();

    if (noteSyncTimerRef.current !== null) {
      window.clearTimeout(noteSyncTimerRef.current);
    }
    noteSyncTimerRef.current = window.setTimeout(() => {
      noteSyncTimerRef.current = null;
      if (hasPendingLocalNoteRef.current) {
        const latest = noteDraftRef.current;
        hasPendingLocalNoteRef.current = false;
        lastCommittedNoteRef.current = latest;
        lastLocalCommitAtRef.current = Date.now();
        onUpdateQueueNoteRef.current(latest);
      }
    }, 900);
  };

  const commitNoteUpdateImmediate = (nextNote: string) => {
    if (noteSyncTimerRef.current !== null) {
      window.clearTimeout(noteSyncTimerRef.current);
      noteSyncTimerRef.current = null;
    }
    hasPendingLocalNoteRef.current = false;
    noteDraftRef.current = nextNote;
    lastCommittedNoteRef.current = nextNote;
    lastLocalCommitAtRef.current = Date.now();
    setNoteDraft(nextNote);
    setHasDoctorRevised(true);
    onUpdateQueueNoteRef.current(nextNote);
  };

  const recordAddressedTopics = (topics: string[]) => {
    const clean = topics.map((t) => t.trim()).filter(Boolean);
    if (clean.length === 0) return addressedTopicsRef.current;
    const merged = Array.from(new Set([...addressedTopicsRef.current, ...clean]));
    addressedTopicsRef.current = merged;
    chartAddressedTopicsMap.set(queueItem.id, merged);
    setAddressedTopics(merged);
    return merged;
  };

  // Sync local draft ONLY when switching queued charts OR when returning from "Edit Assistant Clicks"
  useEffect(() => {
    const isNewChart = activeChartIdRef.current !== queueItem.id;
    const snapshotUpdatedAt = queueItem.sessionSnapshot?.updatedAt;
    const builderSnapshotChanged =
      !isNewChart &&
      typeof snapshotUpdatedAt === 'number' &&
      snapshotUpdatedAt !== lastSnapshotUpdatedAtRef.current;
    const externalNoteChanged =
      queueItem.fullNote !== lastCommittedNoteRef.current &&
      !isTextareaFocusedRef.current &&
      !hasPendingLocalNoteRef.current &&
      (builderSnapshotChanged || Date.now() - lastLocalCommitAtRef.current > 6000);

    if (!isNewChart && !externalNoteChanged) return;

    activeChartIdRef.current = queueItem.id;
    lastSnapshotUpdatedAtRef.current = snapshotUpdatedAt;
    lastCommittedNoteRef.current = queueItem.fullNote;
    noteDraftRef.current = queueItem.fullNote;
    hasPendingLocalNoteRef.current = false;
    if (noteSyncTimerRef.current !== null) {
      window.clearTimeout(noteSyncTimerRef.current);
      noteSyncTimerRef.current = null;
    }
    setNoteDraft(queueItem.fullNote);

    if (isNewChart) {
      setGapAnswers({});
      setCustomGapInputs({});
      setDoctorAddendum('');
      setCompileError(null);
      setRemainingWarnings([]);
      setActiveStyleName(null);
      setHasDoctorRevised(false);
      setMobileTab('note');
      setDismissedGapIds(chartDismissedGapIdsMap.get(queueItem.id) ?? {});
      const savedTopics = chartAddressedTopicsMap.get(queueItem.id) ?? [];
      addressedTopicsRef.current = savedTopics;
      setAddressedTopics(savedTopics);
    } else if (externalNoteChanged) {
      // Returned from Edit Assistant Clicks — allow auto-audit for refreshed builder note
      setHasDoctorRevised(false);
      autoAuditedKeyRef.current = null;
    }

    const cached = doctorAuditCache.get(getAuditCacheKey(queueItem.id, queueItem.fullNote)) ?? null;
    setAudit(cached);
    setAuditError(null);

    if (!isFinalized && !cached) {
      const cacheKey = getAuditCacheKey(queueItem.id, queueItem.fullNote);
      if (autoAuditedKeyRef.current !== cacheKey) {
        autoAuditedKeyRef.current = cacheKey;
        void runDoctorAudit(queueItem.fullNote, false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueItem.id, queueItem.fullNote, queueItem.sessionSnapshot?.updatedAt, isFinalized]);

  const resolvedAssistantSig = useMemo(() => {
    const matchedAst = settings.assistants.find((a) => a.id === queueItem.assistantId);
    return formatAssistantSignature(
      matchedAst?.name ?? queueItem.assistantName,
      matchedAst?.number ?? queueItem.assistantNumber
    );
  }, [settings.assistants, queueItem.assistantId, queueItem.assistantName, queueItem.assistantNumber]);

  const phiFindings = useMemo(
    () =>
      detectPhiTypes(
        [
          noteDraft,
          doctorAddendum,
          ...Object.values(customGapInputs),
        ].join('\n')
      ),
    [noteDraft, doctorAddendum, customGapInputs]
  );

  const runDoctorAudit = async (
    targetNote: string,
    doctorRevised = hasDoctorRevised,
    overrideTopics?: string[]
  ) => {
    const requestChartId = queueItem.id;
    const requestSeq = ++latestAuditRequestIdRef.current;
    setIsAuditing(true);
    setAuditError(null);
    try {
      const resp = await fetch('/api/gemini/doctor-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          noteText: targetNote,
          sessionSnapshot: doctorRevised ? null : queueItem.sessionSnapshot,
          provider: queueItem.provider,
          alreadyAddressedTopics: overrideTopics ?? addressedTopicsRef.current,
        }),
      });
      const data = await resp.json();
      if (
        activeChartIdRef.current !== requestChartId ||
        latestAuditRequestIdRef.current !== requestSeq
      ) {
        return;
      }
      if (!resp.ok) {
        throw new Error(data?.error || 'Medico-legal audit failed.');
      }
      const result = data as DoctorAuditResult;
      setCachedAudit(requestChartId, targetNote, result);
      setAudit(result);
      onUpdateAuditScore(data.defensibilityScore, data.verdictSummary);
    } catch (err) {
      if (
        activeChartIdRef.current !== requestChartId ||
        latestAuditRequestIdRef.current !== requestSeq
      ) {
        return;
      }
      setAuditError(
        err instanceof Error ? err.message : 'Unable to run chart audit right now.'
      );
    } finally {
      if (
        activeChartIdRef.current === requestChartId &&
        latestAuditRequestIdRef.current === requestSeq
      ) {
        setIsAuditing(false);
      }
    }
  };

  // Run initial Hole Finder once on mount for a pending chart if not already cached
  useEffect(() => {
    if (isFinalized) return;
    const cacheKey = getAuditCacheKey(queueItem.id, queueItem.fullNote);
    if (doctorAuditCache.has(cacheKey)) return;
    if (autoAuditedKeyRef.current === cacheKey) return;
    autoAuditedKeyRef.current = cacheKey;
    void runDoctorAudit(queueItem.fullNote, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueItem.id, isFinalized]);

  const toggleQuickPick = (gap: DoctorAuditGap, pick: string) => {
    if (isFinalized) return;
    setGapAnswers((prev) => {
      const existing = prev[gap.id] ?? [];
      if (gap.allowMulti) {
        const next = existing.includes(pick)
          ? existing.filter((p) => p !== pick)
          : [...existing, pick];
        return { ...prev, [gap.id]: next };
      }
      return {
        ...prev,
        [gap.id]: existing[0] === pick ? [] : [pick],
      };
    });
  };

  const handleDismissGap = (gap: DoctorAuditGap) => {
    const nextDismissed = { ...dismissedGapIds, [gap.id]: true };
    chartDismissedGapIdsMap.set(queueItem.id, nextDismissed);
    setDismissedGapIds(nextDismissed);
    recordAddressedTopics([gap.title, gap.question]);
  };

  const visibleGaps = useMemo(() => {
    if (!audit) return [];
    const addressedLower = addressedTopics.map((t) => t.toLowerCase());

    return audit.gaps.filter((gap) => {
      if (dismissedGapIds[gap.id]) return false;
      const titleLower = gap.title.toLowerCase();
      const questionLower = gap.question.toLowerCase();
      if (addressedLower.includes(titleLower) || addressedLower.includes(questionLower)) {
        return false;
      }
      return true;
    });
  }, [audit, dismissedGapIds, addressedTopics]);

  const resolvedGapsPayload = useMemo(() => {
    return visibleGaps
      .map((gap) => {
        const picks = gapAnswers[gap.id] ?? [];
        const custom = (customGapInputs[gap.id] ?? '').trim();
        const combined = [...picks, ...(custom ? [custom] : [])].join('; ');
        if (!combined) return null;
        return {
          title: gap.title,
          question: gap.question,
          answer: combined,
        };
      })
      .filter((x): x is { title: string; question: string; answer: string } => x !== null);
  }, [visibleGaps, gapAnswers, customGapInputs]);

  const handleCompileNarrative = async (overrideStyleIndex?: number) => {
    if (isFinalized) return;
    flushPendingNoteSync();
    const currentNoteText = noteDraftRef.current;
    const nextStyle =
      typeof overrideStyleIndex === 'number' ? overrideStyleIndex : styleIndex;
    setIsCompiling(true);
    setCompileError(null);
    try {
      const newlyAddressed = resolvedGapsPayload.flatMap((g) => [
        g.title,
        `${g.title}: ${g.answer}`,
      ]);
      const resp = await fetch('/api/gemini/doctor-compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          noteText: currentNoteText,
          sessionSnapshot: hasDoctorRevised ? null : queueItem.sessionSnapshot,
          resolvedGaps: resolvedGapsPayload,
          doctorAddendum: doctorAddendum.trim(),
          styleIndex: nextStyle,
          provider: queueItem.provider,
          assistantSignature: resolvedAssistantSig,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Narrative compilation failed.');
      }
      const nextNote = String(data.compiledNote || '').trim();
      if (nextNote) {
        const updatedTopics = recordAddressedTopics(newlyAddressed);
        commitNoteUpdateImmediate(nextNote);
        setActiveStyleName(data.styleName || STYLE_LABELS[nextStyle]);
        setRemainingWarnings(Array.isArray(data.remainingWarnings) ? data.remainingWarnings : []);
        setGapAnswers({});
        setCustomGapInputs({});
        setDoctorAddendum('');
        void runDoctorAudit(nextNote, true, updatedTopics);
      }
    } catch (err) {
      setCompileError(
        err instanceof Error ? err.message : 'Unable to compile clinical narrative.'
      );
    } finally {
      setIsCompiling(false);
    }
  };

  const handleVaryPhrasing = () => {
    const next = (styleIndex + 1) % STYLE_LABELS.length;
    setStyleIndex(next);
    void handleCompileNarrative(next);
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const score = audit?.defensibilityScore ?? queueItem.aiAudit?.score ?? null;
  const scoreTone =
    score === null
      ? 'text-[#5A635E] bg-[#F2EFE8] border-[#E5DFD3]'
      : score >= 88
        ? 'text-[#1E4D42] bg-[#ECF3F0] border-[#C5DDD3]'
        : score >= 70
          ? 'text-[#A65614] bg-[#FDF6EC] border-[#F2D8B1]'
          : 'text-[#9B2C2C] bg-[#FDF2F2] border-[#F0CACA]';

  const openGapsCount = visibleGaps.length;

  return (
    <div className="space-y-3 lg:space-y-0">
      {/* Mobile Segmented Switcher: Note Sheet vs. Hole Finder (< lg) */}
      <div className="lg:hidden grid grid-cols-2 gap-1 p-1 bg-[#EFECE4] border border-[#E5DFD3] rounded-xl">
        <button
          type="button"
          onClick={() => setMobileTab('note')}
          className={`px-3 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            mobileTab === 'note'
              ? 'bg-white text-[#1C2421] shadow-xs'
              : 'text-[#5A635E]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Note Sheet</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('audit')}
          className={`px-3 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer tabular-nums ${
            mobileTab === 'audit'
              ? 'bg-white text-[#1C2421] shadow-xs'
              : 'text-[#5A635E]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#1E4D42]" />
          <span>Hole Finder</span>
          {score !== null && (
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold border ${scoreTone}`}>
              {score}
            </span>
          )}
          {openGapsCount > 0 && !isFinalized && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold">
              {openGapsCount}
            </span>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 7 COLS: Sticky Editorial Clinical Chart Sheet (follows along on desktop while answering questions) */}
        <section
          className={`${
            mobileTab === 'note' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] clinical-sheet rounded-2xl overflow-hidden flex-col`}
        >
          {/* Sheet Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5DFD3] bg-[#FCFBF8] shrink-0 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-medium text-[#1C2421] leading-tight">
                  {queueItem.label}
                </h2>
                {isFinalized && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECF3F0] text-[#1E4D42] border border-[#C5DDD3]">
                    <CheckCircle2 className="w-3 h-3" />
                    Finalized
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5A635E]">
                <span className="font-medium text-[#1C2421]">{queueItem.provider}</span>
                <span>·</span>
                <span>
                  Ast: {resolvedAssistantSig}
                </span>
                {queueItem.cdtCodes.length > 0 && (
                  <>
                    <span>·</span>
                    <span className="font-mono text-[11px] font-semibold text-[#1E4D42]">
                      {queueItem.cdtCodes.join(', ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* PHI Guardrail Banner */}
          {phiFindings.length > 0 && (
            <div className="mx-4 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-xl bg-[#FDF2F2] border border-[#F0CACA] text-xs text-[#9B2C2C] flex items-center gap-2 shrink-0">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                <strong>Zero-PHI Guardrail:</strong> Potential patient identifier detected (
                {phiFindings.join(', ')}). Remove before copying or auditing.
              </span>
            </div>
          )}

          {/* Style & Remaining Warnings Ribbon */}
          {(activeStyleName || remainingWarnings.length > 0) && (
            <div className="mx-4 sm:mx-6 mt-3 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              {activeStyleName && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECF3F0] text-[#1E4D42] font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  Style: {activeStyleName}
                </span>
              )}
              {remainingWarnings.length > 0 && (
                <span className="text-[#A65614] font-medium">
                  Note check: {remainingWarnings.join(' · ')}
                </span>
              )}
            </div>
          )}

          {/* Note Paper Body (scrolls smoothly inside sticky sheet on desktop) */}
          <div className="p-4 sm:p-6 flex-1 min-h-0 flex flex-col">
            <textarea
              value={noteDraft}
              readOnly={isFinalized}
              onFocus={() => {
                isTextareaFocusedRef.current = true;
              }}
              onBlur={() => {
                isTextareaFocusedRef.current = false;
                flushPendingNoteSync();
              }}
              onChange={(e) => handleManualNoteChange(e.target.value)}
              rows={15}
              spellCheck
              className="w-full flex-1 min-h-[280px] lg:min-h-[360px] bg-transparent text-[14px] leading-[1.7] text-[#1C2421] font-sans focus:outline-none resize-y lg:resize-none"
              placeholder="Clinical progress note..."
            />
          </div>

          {/* Sticky Sheet Action Bar */}
          <div className="px-4 sm:px-6 py-3.5 border-t border-[#E5DFD3] bg-[#FCFBF8] shrink-0 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {!isFinalized && (
                <button
                  type="button"
                  disabled={isCompiling || phiFindings.length > 0}
                  onClick={handleVaryPhrasing}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-[#D4CCBC] text-[#1C2421] hover:bg-[#F2EFE8] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#1E4D42]" />
                  <span>{isCompiling ? 'Updating...' : 'Vary Phrasing'}</span>
                </button>
              )}

              {!isFinalized && (
                <button
                  type="button"
                  onClick={() => {
                    flushPendingNoteSync();
                    onEditInBuilder();
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-[#5A635E] hover:text-[#1C2421] hover:bg-[#EFECE4] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Assistant Clicks</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('note', noteDraft)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1E4D42] hover:bg-[#163B32] text-[#F8F6F1] transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                {copiedKey === 'note' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied for PMS</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy for PMS</span>
                  </>
                )}
              </button>

              {isDoctorAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    flushPendingNoteSync();
                    onToggleQueueFinalized();
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                    isFinalized
                      ? 'bg-white border-[#D4CCBC] text-[#5A635E] hover:text-[#1C2421]'
                      : 'bg-[#ECF3F0] border-[#C5DDD3] text-[#1E4D42] hover:bg-[#DCECE5]'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isFinalized ? 'Reopen' : 'Mark Done'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRequestDoctorUnlock}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-[#D4CCBC] text-[#5A635E] hover:text-[#1C2421] flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Unlock Dr Sign-Off</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT 5 COLS: Medico-Legal "Hole Finder" Sidebar */}
        <aside
          className={`${
            mobileTab === 'audit' ? 'block' : 'hidden lg:block'
          } lg:col-span-5 space-y-4`}
        >
          {/* Defensibility Score & 4-Pillar Rubric Card */}
          <div className="studio-card rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A635E]">
                  Medico-Legal Hole Finder
                </div>
                <p className="text-xs text-[#5A635E] mt-1 leading-relaxed">
                  {isAuditing
                    ? 'Checking chart documentation...'
                    : audit?.verdictSummary ||
                      'Run audit to check for missing chart details.'}
                </p>
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                <div
                  className={`px-3 py-1.5 rounded-xl border font-mono text-base font-semibold tabular-nums ${scoreTone}`}
                >
                  {score !== null ? `${score}/100` : '--'}
                </div>
                <button
                  type="button"
                  disabled={isAuditing || phiFindings.length > 0}
                  onClick={() => void runDoctorAudit(noteDraft, hasDoctorRevised)}
                  className="text-[11px] font-semibold text-[#1E4D42] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isAuditing ? 'animate-spin' : ''}`} />
                  <span>{isAuditing ? 'Auditing...' : 'Re-Audit'}</span>
                </button>
              </div>
            </div>

            {audit?.pillarScores && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2.5 pt-2.5 border-t border-[#EFECE4]">
                {[
                  { label: 'Diagnostics', val: audit.pillarScores.diagnostics, max: 25 },
                  { label: 'Consent', val: audit.pillarScores.consent, max: 20 },
                  { label: 'Procedure', val: audit.pillarScores.procedure, max: 35 },
                  { label: 'Post-Op', val: audit.pillarScores.postOp, max: 20 },
                ].map((p) => {
                  const pct = Math.min(100, Math.round((p.val / p.max) * 100));
                  return (
                    <div key={p.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-[#5A635E]">
                        <span>{p.label}</span>
                        <span className="font-mono tabular-nums text-[#1C2421]">
                          {p.val}/{p.max}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#EFECE4] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pct >= 85
                              ? 'bg-[#1E4D42]'
                              : pct >= 60
                                ? 'bg-[#C47B2B]'
                                : 'bg-[#9B2C2C]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {auditError && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#F0CACA] text-xs text-[#9B2C2C]">
                {auditError}
              </div>
            )}
          </div>

          {/* Radiology / Exam vs. TxPlan Consistency Warnings */}
          {audit && audit.consistencyWarnings.length > 0 && (
            <div className="rounded-2xl p-4 bg-[#FDF2F2] border border-[#F0CACA] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#9B2C2C]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Radiology / Exam Consistency Alert</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-[#7F1D1D] space-y-1">
                {audit.consistencyWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Actionable 1-Click Gap Cards */}
          {audit && visibleGaps.length > 0 && !isFinalized && (
            <div className="space-y-3">
              {visibleGaps.map((gap) => {
                const selectedPicks = gapAnswers[gap.id] ?? [];
                const customVal = customGapInputs[gap.id] ?? '';
                const isAnswered = selectedPicks.length > 0 || customVal.trim().length > 0;
                const sevStyle =
                  gap.severity === 'critical'
                    ? 'bg-[#FDF2F2] text-[#9B2C2C] border-[#F0CACA]'
                    : gap.severity === 'recommended'
                      ? 'bg-[#FDF6EC] text-[#A65614] border-[#F2D8B1]'
                      : 'bg-[#F2EFE8] text-[#5A635E] border-[#E5DFD3]';

                return (
                  <div
                    key={gap.id}
                    className={`studio-card rounded-2xl p-4 space-y-2.5 transition-all ${
                      isAnswered ? 'ring-1 ring-[#1E4D42]/40 bg-[#FAFDFB]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${sevStyle}`}
                          >
                            {gap.severity}
                          </span>
                          <h3 className="text-xs font-bold text-[#1C2421]">{gap.title}</h3>
                        </div>
                        <p className="text-xs text-[#1C2421] font-medium pt-0.5">{gap.question}</p>
                        <p className="text-[11px] text-[#5A635E] leading-snug">{gap.whyItMatters}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isAnswered && (
                          <CheckCircle2 className="w-4 h-4 text-[#1E4D42]" />
                        )}
                        <button
                          type="button"
                          onClick={() => handleDismissGap(gap)}
                          title="Already in note or N/A — do not ask again"
                          className="px-1.5 py-0.5 rounded-lg text-[10px] font-semibold text-[#5A635E] hover:text-[#1C2421] hover:bg-[#EFECE4] flex items-center gap-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>N/A</span>
                        </button>
                      </div>
                    </div>

                    {/* 1-Click Quick-Pick Chips */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {gap.quickPicks.map((pick) => {
                        const active = selectedPicks.includes(pick);
                        return (
                          <button
                            key={pick}
                            type="button"
                            onClick={() => toggleQuickPick(gap, pick)}
                            className={`text-left px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-all cursor-pointer leading-snug ${
                              active
                                ? 'bg-[#1E4D42] text-[#F8F6F1] border-[#1E4D42] shadow-xs'
                                : 'bg-[#F8F6F1] text-[#1C2421] border-[#E5DFD3] hover:border-[#1E4D42]/50 hover:bg-[#ECF3F0]'
                            }`}
                          >
                            {pick}
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional 1-line custom override */}
                    <input
                      type="text"
                      value={customVal}
                      onChange={(e) =>
                        setCustomGapInputs((prev) => ({ ...prev, [gap.id]: e.target.value }))
                      }
                      placeholder="Or type a quick custom note (optional)..."
                      className="w-full px-3 py-1.5 text-xs rounded-xl bg-[#F8F6F1] border border-[#E5DFD3] text-[#1C2421] placeholder:text-[#8B928D] focus:outline-none focus:border-[#1E4D42]"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Watertight Empty-Gaps State */}
          {audit && visibleGaps.length === 0 && !isAuditing && (
            <div className="studio-card rounded-2xl p-5 flex items-start gap-3 bg-[#FAFDFB] border-[#C5DDD3]">
              <ShieldCheck className="w-5 h-5 text-[#1E4D42] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-[#1E4D42]">Watertight Chart</div>
                <p className="text-xs text-[#5A635E] mt-0.5">
                  No missing chart items detected. Ready to copy to your PMS.
                </p>
              </div>
            </div>
          )}

          {/* Doctor Addendum + Synthesize Narrative CTA */}
          {!isFinalized && (
            <div className="studio-card rounded-2xl p-4 space-y-3">
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#5A635E]">
                  Quick Doctor Addendum (Optional)
                </span>
                <textarea
                  value={doctorAddendum}
                  onChange={(e) => setDoctorAddendum(e.target.value)}
                  rows={2}
                  placeholder="Any extra clinical nuance to weave in (e.g., 'deep distal box, placed TheraCal liner, discussed possible RCT')..."
                  className="mt-1.5 w-full px-3 py-2 text-xs rounded-xl bg-[#F8F6F1] border border-[#E5DFD3] text-[#1C2421] placeholder:text-[#8B928D] focus:outline-none focus:border-[#1E4D42] resize-none"
                />
              </label>

              {compileError && (
                <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F0CACA] text-xs text-[#9B2C2C]">
                  {compileError}
                </div>
              )}

              <button
                type="button"
                disabled={isCompiling || phiFindings.length > 0}
                onClick={() => void handleCompileNarrative()}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-[#1E4D42] hover:bg-[#163B32] text-[#F8F6F1] transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {isCompiling
                    ? 'Updating Narrative...'
                    : resolvedGapsPayload.length > 0
                      ? `Apply ${resolvedGapsPayload.length} Fix${resolvedGapsPayload.length === 1 ? '' : 'es'} to Note`
                      : 'Polish Clinical Narrative'}
                </span>
              </button>
            </div>
          )}

          {/* Already Strong Pillars */}
          {audit && audit.alreadyStrong.length > 0 && (
            <div className="studio-card rounded-2xl p-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#5A635E]">
                Already Documented
              </div>
              <div className="flex flex-wrap gap-1.5">
                {audit.alreadyStrong.map((item, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#ECF3F0] text-[#1E4D42]"
                  >
                    <Check className="w-3 h-3" />
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Quick Mobile Jump back to Note Sheet (< lg) */}
          <div className="lg:hidden pt-1">
            <button
              type="button"
              onClick={() => setMobileTab('note')}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-white border border-[#D4CCBC] text-[#1C2421] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#1E4D42]" />
              <span>View Compiled Note &amp; Copy for PMS</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
