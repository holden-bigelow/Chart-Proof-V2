import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Loader2,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Send,
  Image as ImageIcon,
  ClipboardList,
  X,
  CheckCircle2,
  History,
  Edit3,
  Plus,
  Trash2,
  ThermometerSnowflake,
  ShieldAlert,
  ShieldCheck,
  ClipboardCheck,
} from 'lucide-react';
import type {
  BiteTestResult,
  ClinicSettings,
  ColdTestResult,
  DrExamAddendumData,
  DrQueueItem,
  ExamToothTestRow,
  GuidedCapturedItem,
  GuidedCategoryQuestion,
  PalpationTestResult,
  PercussionTestResult,
  ProfessorAnnotation,
  QueueAiAuditSnapshot,
} from '../types/clinical';
import {
  createDefaultDrExamAddendum,
} from '../data/defaults';
import {
  applyProfessorAnnotationToNote,
  applyQueueAnswersDeterministically,
  auditQueueNoteDeterministically,
  buildInstantProfessorAnnotations,
  buildInstantQueueQuestions,
  generateClaimNarrative,
  generatePatientPostOpSummary,
  incorporateDrExamDeterministically,
  isCalculatedDosageBracket,
  seedDiagnosticTestsWithControls,
  sortAnnotationsByPaperOrder,
} from '../utils/noteGenerator';
import { detectPhiTypes, redactPhiText } from '../utils/phiGuard';
import { AnnotatedPaperView } from './AnnotatedPaperView';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface PartnerChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreviewUrl?: string;
  submittedAnswers?: { category: string; answer: string }[];
}

export interface QuestionDraft {
  selectedOptions: string[];
  customText: string;
}

export interface PartnerSessionState {
  messages: PartnerChatMessage[];
  initialInputText: string;
  procedureSummary: string;
  alreadyCaptured: GuidedCapturedItem[];
  questions: GuidedCategoryQuestion[];
  drafts: Record<string, QuestionDraft>;
  otherObservations: string;
  auditFlags: string[];
  defensibilityScore: number | null;
  draftNote: string;
  roundNumber: number;
  hasAuditedQueueNote: boolean;
  annotations: ProfessorAnnotation[];
  professorCritique: string;
  hasRunProfessorAi: boolean;
}

export function createInitialPartnerSession(
  initialDraftNote = '',
  procedureSummary = ''
): PartnerSessionState {
  return {
    messages: [],
    initialInputText: '',
    procedureSummary,
    alreadyCaptured: [],
    questions: [],
    drafts: {},
    otherObservations: '',
    auditFlags: [],
    defensibilityScore: null,
    draftNote: initialDraftNote,
    roundNumber: 0,
    hasAuditedQueueNote: false,
    annotations: [],
    professorCritique: '',
    hasRunProfessorAi: false,
  };
}

interface ClinicalPartnerWorkspaceProps {
  settings: ClinicSettings;
  provider: string;
  assistantName: string;
  assistantNumber: string;
  state: PartnerSessionState;
  onChangeState: (updater: (prev: PartnerSessionState) => PartnerSessionState) => void;
  mode: 'standalone' | 'queue_review';
  queueItem?: DrQueueItem;
  isDoctorAdmin?: boolean;
  onRequestDoctorUnlock?: () => void;
  onUpdateQueueNote?: (newNote: string) => void;
  onUpdateAiAudit?: (aiAudit: QueueAiAuditSnapshot) => void;
  onUpdateDrExamAddendum?: (addendum: DrExamAddendumData) => void;
  onToggleQueueFinalized?: () => void;
  onEditInBuilder?: () => void;
  onSendStandaloneToQueue?: (note: string, procedureSummary: string) => void;
}

const WRITING_STYLES = [
  'Concise active narrative (crisp clinical action verbs, zero fluff)',
  'Chronological charting flow (step-by-step from pre-op vitals through dismissal)',
  'Consultative clinical phrasing (patient-centered risk/benefit communication emphasis)',
  'Tight operative summary (compact scannable sections)',
  'Balanced clinical prose (natural narrative transitions between diagnostic and operative steps)',
];

const COLD_OPTIONS: ColdTestResult[] = [
  'Not Tested',
  'Normal (+)',
  'Lingering Pain (++)',
  'No Response (-)',
];

const PERCUSSION_OPTIONS: PercussionTestResult[] = [
  'Not Tested',
  'WNL (-)',
  'Tender (+)',
  'Severely Tender (++)',
];

const PALPATION_OPTIONS: PalpationTestResult[] = [
  'Not Tested',
  'WNL (-)',
  'Tender (+)',
  'Swelling / Fluctuance',
];

const BITE_OPTIONS: BiteTestResult[] = [
  'Not Tested',
  'WNL (-)',
  'Pain on Release (+)',
];

function extractTeethFromQueueItem(item?: DrQueueItem): number[] {
  if (!item) return [];
  const teethSet = new Set<number>();
  for (const proc of item.sessionSnapshot?.procedures ?? []) {
    proc.exams?.teeth.forEach((t) => teethSet.add(t));
    proc.crownBridge?.teeth.forEach((t) => teethSet.add(t));
    proc.directRestorative?.teeth.forEach((t) => teethSet.add(t));
    proc.endodontics?.teeth.forEach((t) => teethSet.add(t));
    proc.surgicalGrafting?.teeth.forEach((t) => teethSet.add(t));
    proc.implants?.teeth.forEach((t) => teethSet.add(t));
    proc.deliveriesGuards?.teeth.forEach((t) => teethSet.add(t));
  }
  return Array.from(teethSet).sort((a, b) => a - b);
}

function seedDrafts(qs: GuidedCategoryQuestion[]): Record<string, QuestionDraft> {
  const next: Record<string, QuestionDraft> = {};
  qs.forEach((q) => {
    next[q.id] = { selectedOptions: [], customText: '' };
  });
  return next;
}

export const ClinicalPartnerWorkspace: React.FC<ClinicalPartnerWorkspaceProps> = ({
  settings,
  provider,
  assistantName,
  assistantNumber,
  state,
  onChangeState,
  mode,
  queueItem,
  isDoctorAdmin = true,
  onRequestDoctorUnlock,
  onUpdateQueueNote,
  onUpdateAiAudit,
  onUpdateDrExamAddendum,
  onToggleQueueFinalized,
  onEditInBuilder,
  onSendStandaloneToQueue,
}) => {
  const [chatInput, setChatInput] = useState('');
  const [pendingImage, setPendingImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [error, setError] = useState('');
  const [lastRetryAction, setLastRetryAction] = useState<(() => void) | null>(null);
  const [lastStyleIndex, setLastStyleIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copiedAux, setCopiedAux] = useState<'claim' | 'postop' | null>(null);
  const [finalizedExportNotice, setFinalizedExportNotice] = useState(false);
  const [queuedNotice, setQueuedNotice] = useState(false);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [reviewingProfessor, setReviewingProfessor] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoReadQueueIdRef = useRef<string | null>(null);
  const autoProfessorIdRef = useRef<string | null>(null);
  const latestDraftNoteRef = useRef<string>(state.draftNote);
  latestDraftNoteRef.current = state.draftNote;

  // Optional Multi-Tooth Vitality Quick Grid in Queue Review Mode
  const [showVitalityGrid, setShowVitalityGrid] = useState(false);
  const [vitalityRows, setVitalityRows] = useState<ExamToothTestRow[]>(() =>
    seedDiagnosticTestsWithControls(
      extractTeethFromQueueItem(queueItem),
      queueItem?.drExamAddendum?.diagnosticTests ?? []
    )
  );

  // Keep vitality rows seeded when queueItem changes
  useEffect(() => {
    if (mode === 'queue_review' && queueItem) {
      setVitalityRows(
        seedDiagnosticTestsWithControls(
          extractTeethFromQueueItem(queueItem),
          queueItem.drExamAddendum?.diagnosticTests ?? []
        )
      );
      setShowVitalityGrid(false);
      setActiveAnnotationId(null);
      setStatusNotice('');
      setError('');
    }
  }, [mode, queueItem?.id]);

  const runProfessorReview = async (
    overrideNote?: string,
    img?: { base64: string; mimeType: string; previewUrl: string } | null
  ) => {
    const targetNote = (overrideNote ?? state.draftNote ?? queueItem?.fullNote ?? '').trim();
    if (!targetNote) return;

    setReviewingProfessor(true);
    setError('');
    try {
      const res = await fetch('/api/gemini/professor-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          noteText: targetNote,
          procedureSummary: state.procedureSummary || queueItem?.label || 'Clinical Visit',
          supplyCloset: settings.supplyCloset,
          imageBase64: img?.base64 ?? '',
          imageMimeType: img?.mimeType ?? '',
        }),
      });
      const data = await safeReadJson(res);
      if (!res.ok) {
        setError(
          res.status === 503
            ? 'Chart check service is busy right now. Instant marks are active — click Retry in a moment.'
            : data.error || 'Failed to run Chart Check.'
        );
        return;
      }
      if (!data || typeof data !== 'object' || !Array.isArray(data.annotations)) {
        setError('Chart Check returned an incomplete response. Click Re-Check Note to retry.');
        return;
      }

      const rawAnnotations = data.annotations as ProfessorAnnotation[];
      const currentLiveNote = latestDraftNoteRef.current || targetNote;
      const sanitizedAiAnnotations: ProfessorAnnotation[] = rawAnnotations
        .filter(
          (a) =>
            a &&
            typeof a.exactQuote === 'string' &&
            a.exactQuote.trim().length > 0 &&
            typeof a.marginComment === 'string' &&
            !isCalculatedDosageBracket(a.exactQuote)
        )
        .filter((a) => {
          // If the doctor already edited away a highlight span while AI was reading, drop stale highlight
          if (a.anchorType === 'highlight' && currentLiveNote !== targetNote) {
            return currentLiveNote.toLowerCase().includes(a.exactQuote.trim().toLowerCase());
          }
          return true;
        })
        .map((a, idx) => ({
          id: a.id || `prof-${Date.now()}-${idx}`,
          severity:
            a.severity === 'critical' || a.severity === 'polish' ? a.severity : 'warning',
          anchorType: a.anchorType === 'highlight' ? 'highlight' : 'missing_section',
          exactQuote: a.exactQuote.trim(),
          sectionLabel: a.sectionLabel || 'Clinical Review',
          marginComment: a.marginComment.trim(),
          promptQuestion: a.promptQuestion || a.marginComment,
          quickFixes: Array.isArray(a.quickFixes) ? a.quickFixes : [],
          customPlaceholder: a.customPlaceholder || 'Type clinical clarification here...',
          source: 'ai',
        }));

      // Guarantee deterministic critical catches (BP __/__ blanks, LL via ASA contradictions, [Tooth # Not Selected], etc.)
      const deterministicHighlights = buildInstantProfessorAnnotations(
        currentLiveNote,
        queueItem
      ).filter((a) => a.anchorType === 'highlight');

      const aiHighlightQuotes = sanitizedAiAnnotations
        .filter((a) => a.anchorType === 'highlight')
        .map((a) => a.exactQuote.toLowerCase());

      const missingDeterministicHighlights = deterministicHighlights.filter((det) => {
        const detLower = det.exactQuote.toLowerCase();
        return !aiHighlightQuotes.some(
          (aiQ) => aiQ.includes(detLower) || detLower.includes(aiQ)
        );
      });

      const mergedAnnotations: ProfessorAnnotation[] = sortAnnotationsByPaperOrder(
        currentLiveNote,
        [...missingDeterministicHighlights, ...sanitizedAiAnnotations]
      );

      const deterministicAudit = auditQueueNoteDeterministically(currentLiveNote, queueItem);
      const aiScore =
        typeof data.defensibilityScore === 'number'
          ? Math.max(0, Math.min(100, Math.round(data.defensibilityScore)))
          : state.defensibilityScore;
      const nextScore =
        missingDeterministicHighlights.length > 0 && aiScore !== null
          ? Math.min(aiScore, deterministicAudit.score)
          : aiScore;

      const aiFlags: string[] = Array.isArray(data.auditFlags) ? data.auditFlags : [];
      const mergedFlags = Array.from(
        new Set([...deterministicAudit.missingFlags, ...aiFlags])
      );

      const nextCritique =
        typeof data.overallCritique === 'string' ? data.overallCritique.trim() : '';
      const resolvedFlags = mergedFlags.length > 0 ? mergedFlags : state.auditFlags;

      onUpdateAiAudit?.({
        score: nextScore,
        critique: nextCritique,
        auditFlags: resolvedFlags,
        annotations: mergedAnnotations,
        hasRunProfessorAi: true,
        updatedAt: Date.now(),
      });

      onChangeState((prev) => ({
        ...prev,
        annotations: mergedAnnotations,
        professorCritique: nextCritique,
        auditFlags: mergedFlags.length > 0 ? mergedFlags : prev.auditFlags,
        defensibilityScore: nextScore,
        hasRunProfessorAi: true,
      }));
    } catch {
      setError('Unable to reach Chart Check service. Click Re-Check Note to retry.');
    } finally {
      setReviewingProfessor(false);
    }
  };

  // Instant 0ms queue initialization
  useEffect(() => {
    if (
      mode === 'queue_review' &&
      queueItem &&
      !state.hasAuditedQueueNote &&
      autoReadQueueIdRef.current !== queueItem.id
    ) {
      const noteText = (state.draftNote || queueItem.fullNote || '').trim();
      if (!noteText) return;
      autoReadQueueIdRef.current = queueItem.id;
      const instantQs = buildInstantQueueQuestions(noteText, queueItem);
      const instantAudit = auditQueueNoteDeterministically(noteText, queueItem);
      const instantAnnotations = buildInstantProfessorAnnotations(noteText, queueItem);
      onChangeState((prev) => ({
        ...prev,
        questions: instantQs,
        drafts: seedDrafts(instantQs),
        annotations: prev.hasRunProfessorAi ? prev.annotations : instantAnnotations,
        auditFlags: prev.hasRunProfessorAi ? prev.auditFlags : instantAudit.missingFlags,
        defensibilityScore:
          prev.hasRunProfessorAi && prev.defensibilityScore !== null
            ? prev.defensibilityScore
            : instantAudit.score,
        hasAuditedQueueNote: true,
      }));
    }
  }, [mode, queueItem?.id, state.hasAuditedQueueNote]);

  // Automatic non-blocking AI Clinical Audit (ThinkingLevel.HIGH) on pending_review charts
  useEffect(() => {
    if (
      mode === 'queue_review' &&
      queueItem &&
      isDoctorAdmin &&
      queueItem.status === 'pending_review' &&
      !state.hasRunProfessorAi &&
      !reviewingProfessor &&
      autoProfessorIdRef.current !== queueItem.id
    ) {
      const noteText = (state.draftNote || queueItem.fullNote || '').trim();
      if (!noteText) return;
      autoProfessorIdRef.current = queueItem.id;
      void runProfessorReview(noteText);
    }
  }, [
    mode,
    queueItem?.id,
    queueItem?.status,
    isDoctorAdmin,
    state.hasRunProfessorAi,
    reviewingProfessor,
  ]);

  // Scroll chat smoothly on new messages
  useEffect(() => {
    if (state.messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [state.messages.length]);

  const getQuestionAnswerString = (
    q: GuidedCategoryQuestion,
    useDefaultIfBlank: boolean,
    draftsMap: Record<string, QuestionDraft> = state.drafts
  ): string => {
    const draft = draftsMap[q.id];
    const parts = [
      ...(draft?.selectedOptions ?? []),
      ...(draft?.customText.trim() ? [draft.customText.trim()] : []),
    ];
    if (parts.length > 0) return parts.join('; ');
    return useDefaultIfBlank ? q.defaultValue : '';
  };

  const safeReadJson = async (res: Response) => {
    const raw = await res.text();
    try {
      return JSON.parse(raw);
    } catch {
      return {
        error: res.ok
          ? 'Unexpected response format from server.'
          : `Server returned ${res.status}. Please click Retry.`,
      };
    }
  };

  const runAnalyzeCall = async (opts: {
    messageText: string;
    img?: { base64: string; mimeType: string; previewUrl: string } | null;
    suppressUserBubble?: boolean;
    queueReviewMode?: boolean;
    auditOnly?: boolean;
    overrideCurrentNote?: string;
    isRetry?: boolean;
  }) => {
    const text = opts.messageText.trim();
    const img = opts.img ?? null;
    if (!text && !img) return;

    setError('');
    setLastRetryAction(null);
    setAnalyzing(true);

    let nextHistory = state.messages;
    if (!opts.suppressUserBubble && !opts.isRetry) {
      const userMsg: PartnerChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: text || 'Attached clinical image for review.',
        imagePreviewUrl: img?.previewUrl,
      };
      nextHistory = [...state.messages, userMsg];
      onChangeState((prev) => ({
        ...prev,
        initialInputText: prev.initialInputText || text,
        messages: nextHistory,
      }));
    }

    try {
      const res = await fetch('/api/gemini/partner-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          imageBase64: img?.base64 ?? '',
          imageMimeType: img?.mimeType ?? '',
          currentNote: opts.overrideCurrentNote ?? state.draftNote,
          chatHistory: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          supplyCloset: settings.supplyCloset,
          provider,
          assistantName,
          assistantNumber,
          queueReviewMode: Boolean(opts.queueReviewMode),
        }),
      });
      const data = await safeReadJson(res);
      if (!res.ok) {
        setError(data.error || 'Failed to analyze clinical message.');
        setLastRetryAction(() => () =>
          runAnalyzeCall({ ...opts, isRetry: true })
        );
        return;
      }

      const hasValidPayload =
        data &&
        typeof data === 'object' &&
        typeof data.draftNote === 'string' &&
        data.draftNote.trim().length > 0 &&
        typeof data.assistantReply === 'string' &&
        data.assistantReply.trim().length > 0 &&
        Array.isArray(data.questions) &&
        Array.isArray(data.auditFlags);

      if (!hasValidPayload) {
        setError(
          'Note Draft returned an incomplete response. Please click Retry.'
        );
        setLastRetryAction(() => () =>
          runAnalyzeCall({ ...opts, isRetry: true })
        );
        return;
      }

      const captured: GuidedCapturedItem[] = Array.isArray(data.alreadyCaptured)
        ? data.alreadyCaptured
        : [];
      const nextQs: GuidedCategoryQuestion[] = data.questions;
      const nextAuditFlags: string[] = data.auditFlags;
      const nextScore =
        typeof data.defensibilityScore === 'number'
          ? Math.max(0, Math.min(100, Math.round(data.defensibilityScore)))
          : state.defensibilityScore;
      const nextDraftNote = opts.auditOnly
        ? state.draftNote
        : data.draftNote.trim();

      if (mode === 'queue_review' && !opts.auditOnly && onUpdateQueueNote && nextDraftNote) {
        onUpdateQueueNote(nextDraftNote);
      }

      onChangeState((prev) => {
        const seen = new Set(prev.alreadyCaptured.map((p) => p.category.toLowerCase()));
        const mergedCaptured = [...prev.alreadyCaptured];
        captured.forEach((item) => {
          if (!seen.has(item.category.toLowerCase())) {
            mergedCaptured.push(item);
            seen.add(item.category.toLowerCase());
          }
        });

        return {
          ...prev,
          procedureSummary: data.procedureSummary || prev.procedureSummary,
          alreadyCaptured: mergedCaptured,
          questions: nextQs,
          drafts: seedDrafts(nextQs),
          auditFlags: nextAuditFlags,
          defensibilityScore: nextScore,
          draftNote: opts.auditOnly ? prev.draftNote : nextDraftNote,
          roundNumber: prev.roundNumber + 1,
          hasAuditedQueueNote: prev.hasAuditedQueueNote || Boolean(opts.queueReviewMode),
          messages: [
            ...prev.messages,
            {
              id: `ai-${Date.now()}`,
              role: 'assistant',
              text: data.assistantReply.trim(),
            },
          ],
        };
      });
    } catch {
      setError('Unable to reach the Note Draft service. Please try again.');
      setLastRetryAction(() => () =>
        runAnalyzeCall({ ...opts, isRetry: true })
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSendChat = async (overrideMessage?: string) => {
    if (mode === 'queue_review' && !isDoctorAdmin) {
      onRequestDoctorUnlock?.();
      return;
    }
    const text = (overrideMessage ?? chatInput).trim();
    const img = pendingImage;
    if (!text && !img) return;
    if (!overrideMessage) setChatInput('');
    setPendingImage(null);
    await runAnalyzeCall({
      messageText: text,
      img,
      queueReviewMode: mode === 'queue_review',
    });
  };

  const handleBulkSubmitQuestions = async (
    useDefaultsForUnanswered = false,
    forceDifferentStyle = false,
    isRetry = false
  ) => {
    if (mode === 'queue_review' && !isDoctorAdmin) {
      onRequestDoctorUnlock?.();
      return;
    }
    const bulkAnswers = state.questions
      .map((q) => ({
        id: q.id,
        category: q.category,
        question: q.question,
        answer: getQuestionAnswerString(q, useDefaultsForUnanswered),
      }))
      .filter((a) => a.answer.trim().length > 0);

    const tellMeText = mode === 'queue_review' ? chatInput.trim() : '';
    const obsText = state.otherObservations.trim();
    const combinedFreeText = [tellMeText, obsText].filter(Boolean).join('\n');
    const imgToSend = mode === 'queue_review' ? pendingImage : null;

    if (
      bulkAnswers.length === 0 &&
      !combinedFreeText &&
      !imgToSend &&
      !forceDifferentStyle
    ) {
      setError(
        mode === 'queue_review'
          ? 'Select a quick answer or enter details in the clinical updates box first.'
          : 'Answer at least one question or add Other Details first.'
      );
      return;
    }

    // If image attached in queue_review, route through multimodal analyze endpoint
    if (mode === 'queue_review' && imgToSend) {
      const mergedPrompt = [
        combinedFreeText,
        bulkAnswers.length > 0
          ? `Doctor also answered: ${bulkAnswers.map((a) => `${a.category}: ${a.answer}`).join(' | ')}`
          : '',
        'Incorporate all findings and radiographic observations into the Draft Note without inventing unstated facts.',
      ]
        .filter(Boolean)
        .join('\n');
      setChatInput('');
      setPendingImage(null);
      await runAnalyzeCall({
        messageText: mergedPrompt,
        img: imgToSend,
        queueReviewMode: true,
      });
      return;
    }

    const applyQueueFallback = (): boolean => {
      if (
        mode !== 'queue_review' ||
        bulkAnswers.length === 0 ||
        combinedFreeText ||
        forceDifferentStyle
      ) {
        return false;
      }
      const baseNote = (state.draftNote || queueItem?.fullNote || '').trim();
      const nextNote = applyQueueAnswersDeterministically(
        baseNote,
        bulkAnswers.map((a) => ({ category: a.category, answer: a.answer })),
        queueItem?.provider || provider
      );
      const answeredIds = new Set(bulkAnswers.map((a) => a.id));
      const remainingQs = buildInstantQueueQuestions(nextNote, queueItem).filter(
        (q) => !answeredIds.has(q.id)
      );
      const nextAudit = auditQueueNoteDeterministically(nextNote, queueItem);

      onUpdateQueueNote?.(nextNote);
      onChangeState((prev) => ({
        ...prev,
        draftNote: nextNote,
        questions: remainingQs,
        drafts: seedDrafts(remainingQs),
        auditFlags: nextAudit.missingFlags,
        defensibilityScore: nextAudit.score,
        roundNumber: prev.roundNumber + 1,
      }));
      setStatusNotice(
        `Inserted ${bulkAnswers.length} item${bulkAnswers.length === 1 ? '' : 's'} into Draft Note.`
      );
      setTimeout(() => setStatusNotice(''), 3500);
      return true;
    };

    setCompiling(true);
    setError('');
    setLastRetryAction(null);

    let styleIdx = Math.floor(Math.random() * WRITING_STYLES.length);
    if (forceDifferentStyle && WRITING_STYLES.length > 1) {
      styleIdx =
        (lastStyleIndex + 1 + Math.floor(Math.random() * (WRITING_STYLES.length - 1))) %
        WRITING_STYLES.length;
    }
    setLastStyleIndex(styleIdx);

    const nextRound = state.roundNumber + 1;
    let updatedHistory = state.messages;

    if ((bulkAnswers.length > 0 || combinedFreeText) && !forceDifferentStyle && !isRetry) {
      const submittedList = [
        ...bulkAnswers.map((a) => ({ category: a.category, answer: a.answer })),
        ...(combinedFreeText
          ? [{ category: 'Doctor Findings', answer: combinedFreeText }]
          : []),
      ];
      const userBulkMsg: PartnerChatMessage = {
        id: `bulk-${Date.now()}`,
        role: 'user',
        text: `Combined ${submittedList.length} update${
          submittedList.length === 1 ? '' : 's'
        } into Draft Note:`,
        submittedAnswers: submittedList,
      };
      updatedHistory = [...state.messages, userBulkMsg];
      onChangeState((prev) => ({
        ...prev,
        messages: updatedHistory,
      }));
    }

    const isQueueSingleShot = mode === 'queue_review';

    try {
      const res = await fetch('/api/gemini/partner-bulk-compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          procedureSummary: state.procedureSummary || queueItem?.label || 'Clinical Visit',
          initialInput: state.initialInputText || queueItem?.label || '',
          chatHistory: updatedHistory.map((m) => ({
            role: m.role,
            text: m.submittedAnswers
              ? `${m.text} ${m.submittedAnswers.map((s) => `${s.category}: ${s.answer}`).join(' | ')}`
              : m.text,
          })),
          currentNote: state.draftNote,
          alreadyCaptured: state.alreadyCaptured,
          bulkAnswers,
          otherObservations: combinedFreeText,
          styleName: WRITING_STYLES[styleIdx],
          provider,
          assistantName,
          assistantNumber,
          supplyCloset: settings.supplyCloset,
          roundNumber: nextRound,
          singleShot: isQueueSingleShot,
        }),
      });
      const data = await safeReadJson(res);
      if (!res.ok) {
        if (!applyQueueFallback()) {
          setError(data.error || 'Failed to update note and audit score.');
          setLastRetryAction(() => () =>
            handleBulkSubmitQuestions(useDefaultsForUnanswered, forceDifferentStyle, true)
          );
        }
        return;
      }

      const hasValidCompilePayload =
        data &&
        typeof data === 'object' &&
        typeof data.note === 'string' &&
        data.note.trim().length > 0 &&
        Array.isArray(data.followUpQuestions) &&
        Array.isArray(data.auditFlags);

      if (!hasValidCompilePayload) {
        if (!applyQueueFallback()) {
          setError(
            'Note Draft returned an incomplete update. Please click Retry.'
          );
          setLastRetryAction(() => () =>
            handleBulkSubmitQuestions(useDefaultsForUnanswered, forceDifferentStyle, true)
          );
        }
        return;
      }

      const nextNote = data.note.trim();
      const answeredIds = new Set(bulkAnswers.map((a) => a.id));
      const followUps: GuidedCategoryQuestion[] = isQueueSingleShot
        ? buildInstantQueueQuestions(nextNote, queueItem).filter(
            (q) => !answeredIds.has(q.id)
          )
        : data.followUpQuestions;
      const nextAuditFlags: string[] = data.auditFlags;
      const nextScore =
        typeof data.defensibilityScore === 'number'
          ? Math.max(0, Math.min(100, Math.round(data.defensibilityScore)))
          : state.defensibilityScore;

      const nextAnnotations = isQueueSingleShot
        ? buildInstantProfessorAnnotations(nextNote, queueItem)
        : state.annotations;

      if (mode === 'queue_review') {
        onUpdateQueueNote?.(nextNote);
        onUpdateAiAudit?.({
          score: nextScore,
          critique: state.professorCritique,
          auditFlags: nextAuditFlags,
          annotations: nextAnnotations,
          hasRunProfessorAi: state.hasRunProfessorAi,
          updatedAt: Date.now(),
        });
      }
      if (isQueueSingleShot && tellMeText) {
        setChatInput('');
      }

      onChangeState((prev) => ({
        ...prev,
        draftNote: nextNote,
        auditFlags: nextAuditFlags,
        defensibilityScore: nextScore,
        questions: followUps,
        drafts: seedDrafts(followUps),
        annotations: nextAnnotations,
        otherObservations: '',
        roundNumber: nextRound,
        messages: [
          ...prev.messages,
          {
            id: `revisit-${Date.now()}`,
            role: 'assistant',
            text:
              typeof data.revisitReply === 'string' && data.revisitReply.trim()
                ? data.revisitReply.trim()
                : followUps.length > 0
                  ? `Updated your Draft Note (Defensibility Score: ${nextScore ?? '--'}).`
                  : `Draft Note updated and verified (Defensibility Score: ${nextScore ?? 100}). Ready to Finalize & Export.`,
          },
        ],
      }));
      if (isQueueSingleShot) {
        setStatusNotice('Updated Draft Note. Re-checking...');
        setTimeout(() => setStatusNotice(''), 3000);
        void runProfessorReview(nextNote);
      }
    } catch {
      if (!applyQueueFallback()) {
        setError('Unable to update Draft Note right now.');
        setLastRetryAction(() => () =>
          handleBulkSubmitQuestions(useDefaultsForUnanswered, forceDifferentStyle, true)
        );
      }
    } finally {
      setCompiling(false);
    }
  };

  const toggleQuestionOption = (q: GuidedCategoryQuestion, option: string) => {
    onChangeState((prev) => {
      const current = prev.drafts[q.id] ?? { selectedOptions: [], customText: '' };
      if (q.allowMulti) {
        const exists = current.selectedOptions.includes(option);
        return {
          ...prev,
          drafts: {
            ...prev.drafts,
            [q.id]: {
              ...current,
              selectedOptions: exists
                ? current.selectedOptions.filter((o) => o !== option)
                : [...current.selectedOptions, option],
            },
          },
        };
      }
      const already = current.selectedOptions[0] === option;
      return {
        ...prev,
        drafts: {
          ...prev.drafts,
          [q.id]: {
            ...current,
            selectedOptions: already ? [] : [option],
          },
        },
      };
    });
  };

  const setQuestionCustomText = (qId: string, customText: string) => {
    onChangeState((prev) => {
      const current = prev.drafts[qId] ?? { selectedOptions: [], customText: '' };
      return {
        ...prev,
        drafts: {
          ...prev.drafts,
          [qId]: { ...current, customText },
        },
      };
    });
  };

  const handleClearAnswers = () => {
    onChangeState((prev) => ({
      ...prev,
      drafts: seedDrafts(prev.questions),
    }));
  };

  const handleDismissQuestion = (qId: string) => {
    onChangeState((prev) => {
      const nextDrafts = { ...prev.drafts };
      delete nextDrafts[qId];
      return {
        ...prev,
        questions: prev.questions.filter((q) => q.id !== qId),
        drafts: nextDrafts,
      };
    });
  };

  const attachImageFile = (file: File) => {
    const normalizedType = file.type.toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedType)) {
      setError('Unsupported image format. Attach a PNG, JPEG, WebP, or GIF image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Attached image exceeds the 5 MB clinical upload limit.');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) return;
      setPendingImage({
        base64: dataUrl.slice(commaIdx + 1),
        mimeType: normalizedType,
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          attachImageFile(file);
          return;
        }
      }
    }
  };

  const handleCopyDraft = async () => {
    if (!state.draftNote.trim()) return;
    try {
      await navigator.clipboard.writeText(state.draftNote);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleFinalizeAndExport = async () => {
    if (!state.draftNote.trim()) return;
    try {
      await navigator.clipboard.writeText(state.draftNote);
    } catch {
      // Ignore clipboard rejection
    }
    if (mode === 'queue_review' && queueItem && queueItem.status !== 'finalized') {
      onToggleQueueFinalized?.();
    }
    setFinalizedExportNotice(true);
    setTimeout(() => setFinalizedExportNotice(false), 2500);
  };

  const handleApplyVitalityGrid = () => {
    const tested = vitalityRows.filter(
      (r) =>
        r.toothLabel.trim() &&
        (r.cold !== 'Not Tested' ||
          r.percussion !== 'Not Tested' ||
          r.palpation !== 'Not Tested' ||
          r.bite !== 'Not Tested')
    );
    if (tested.length === 0) {
      setError('Enter a tooth # and select at least one Cold/Percussion/Palpation/Bite finding first.');
      return;
    }

    if (mode === 'queue_review' && queueItem) {
      const drExam = queueItem.drExamAddendum ?? createDefaultDrExamAddendum();
      const nextAddendum: DrExamAddendumData = {
        ...drExam,
        diagnosticTests: tested,
      };
      const baseNote = state.draftNote || queueItem.fullNote;
      const { updatedNote, addedLabels } = incorporateDrExamDeterministically(
        baseNote,
        nextAddendum,
        queueItem.provider || provider
      );
      onUpdateDrExamAddendum?.({
        ...nextAddendum,
        appliedSections: addedLabels,
      });
      onChangeState((prev) => ({
        ...prev,
        draftNote: updatedNote,
        annotations: buildInstantProfessorAnnotations(updatedNote, queueItem),
      }));
      onUpdateQueueNote?.(updatedNote);
      setShowVitalityGrid(false);
      setStatusNotice('Added diagnostic cold / vitality testing results directly to the Draft Note.');
      setTimeout(() => setStatusNotice(''), 3000);
      return;
    }

    const summary = tested
      .map((r) => {
        const tag = r.isControl ? ' (Control)' : '';
        const parts = [
          r.cold !== 'Not Tested' ? `Cold: ${r.cold}` : '',
          r.percussion !== 'Not Tested' ? `Perc: ${r.percussion}` : '',
          r.palpation !== 'Not Tested' ? `Palp: ${r.palpation}` : '',
          r.bite !== 'Not Tested' ? `Bite: ${r.bite}` : '',
        ].filter(Boolean);
        return `${r.toothLabel}${tag}: ${parts.join(', ')}`;
      })
      .join(' | ');
    setShowVitalityGrid(false);
    handleSendChat(`Diagnostic Vitality / Control Test Findings: ${summary}`);
  };

  const answeredCount = state.questions.filter(
    (q) => getQuestionAnswerString(q, false).length > 0
  ).length;

  const score = state.defensibilityScore ?? 0;
  const gaugeRadius = 42;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset =
    gaugeCircumference - (Math.max(0, Math.min(100, score)) / 100) * gaugeCircumference;
  const gaugeColor =
    score >= 80 ? '#10b981' : score >= 50 ? '#f59e0b' : '#ef4444';

  const draftPhi = detectPhiTypes(state.draftNote);
  const obsPhi = detectPhiTypes(state.otherObservations);
  const chatPhi = detectPhiTypes(chatInput);

  const renderDraftNoteCard = () => (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold tracking-wider uppercase text-slate-500">
          Draft Note
        </h3>

        <div className="flex flex-wrap items-center gap-2">
          {state.draftNote.trim() && (
            <button
              type="button"
              disabled={compiling}
              onClick={() => handleBulkSubmitQuestions(false, true)}
              className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Vary Phrasing</span>
            </button>
          )}

          <button
            type="button"
            disabled={!state.draftNote.trim()}
            onClick={handleCopyDraft}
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
                <span>Copy Note</span>
              </>
            )}
          </button>
        </div>
      </div>

      {draftPhi.length > 0 && (
        <div
          role="alert"
          className="px-3 py-2 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>
              Zero-PHI Alert: Possible {draftPhi.join(', ')} in Draft Note.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const scrubbed = redactPhiText(state.draftNote);
              onChangeState((prev) => ({ ...prev, draftNote: scrubbed }));
              if (mode === 'queue_review' && onUpdateQueueNote) {
                onUpdateQueueNote(scrubbed);
              }
            }}
            className="px-2 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white rounded flex items-center gap-1 cursor-pointer"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Scrub PHI</span>
          </button>
        </div>
      )}

      <textarea
        rows={12}
        value={state.draftNote}
        readOnly={mode === 'queue_review' && !isDoctorAdmin}
        onChange={(e) => {
          const nextVal = e.target.value;
          onChangeState((prev) => ({ ...prev, draftNote: nextVal }));
          if (mode === 'queue_review' && onUpdateQueueNote) {
            onUpdateQueueNote(nextVal);
          }
        }}
        placeholder="Your structured clinical note draft will appear and update live here..."
        aria-label="Draft Note"
        className="w-full p-3.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-xl text-xs font-mono text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500/20"
      />

      <div className="space-y-2.5">
        <button
          type="button"
          disabled={!state.draftNote.trim()}
          onClick={handleFinalizeAndExport}
          className="w-full py-2.5 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {finalizedExportNotice
              ? 'Finalized & Copied to Clipboard'
              : 'Finalize & Export Note'}
          </span>
        </button>

        {mode === 'standalone' && onSendStandaloneToQueue && (
          <button
            type="button"
            disabled={!state.draftNote.trim()}
            onClick={() => {
              onSendStandaloneToQueue(
                state.draftNote,
                state.procedureSummary || 'Clinical Note'
              );
              setQueuedNotice(true);
              setTimeout(() => setQueuedNotice(false), 3000);
            }}
            className="w-full py-3.5 px-5 text-sm font-bold bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{queuedNotice ? 'Sent to Dr Review' : 'Send to Dr Review'}</span>
          </button>
        )}
      </div>
    </div>
  );

  const hasAnyRightContent =
    state.messages.length > 0 ||
    state.questions.length > 0 ||
    state.auditFlags.length > 0 ||
    state.defensibilityScore !== null ||
    state.draftNote.trim().length > 0;

  const queueAudit = auditQueueNoteDeterministically(
    state.draftNote || queueItem?.fullNote || '',
    queueItem
  );

  const renderAuditFlagsCard = () => {
    const effectiveFlags =
      mode === 'queue_review' && !state.hasAuditedQueueNote
        ? queueAudit.missingFlags
        : state.auditFlags;

    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <h3 className="text-xs font-bold tracking-wider uppercase">
                {mode === 'queue_review' && !state.hasAuditedQueueNote
                  ? 'Quick Missing Check'
                  : 'Audit Flags'}
              </h3>
              {state.roundNumber > 0 && (
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  · Pass {state.roundNumber}
                </span>
              )}
            </div>
            {mode === 'queue_review' && isDoctorAdmin && !analyzing && (
              <button
                type="button"
                onClick={() =>
                  runAnalyzeCall({
                    messageText:
                      'Read through this current chart note carefully and list any remaining tooth-specific or procedure-specific medicolegal gaps not yet answered. Skip anything already documented.',
                    suppressUserBubble: true,
                    queueReviewMode: true,
                    auditOnly: true,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Re-Read Note
              </button>
            )}
          </div>

          {analyzing && mode === 'queue_review' && !state.hasAuditedQueueNote ? (
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 shrink-0" />
              <span>Reviewing chart details...</span>
            </p>
          ) : effectiveFlags.length > 0 ? (
            <ul className="space-y-1 text-xs text-slate-700">
              {effectiveFlags.map((flag) => (
                <li key={flag} className="flex items-start gap-2">
                  <span className="text-amber-600 font-bold leading-none mt-0.5">•</span>
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          ) : analyzing || compiling ? (
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 shrink-0" />
              <span>Auditing note for missing medicolegal details...</span>
            </p>
          ) : state.defensibilityScore !== null && state.draftNote.trim() ? (
            <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>No critical medicolegal audit flags remaining.</span>
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              No obvious medicolegal gaps flagged.
            </p>
          )}
        </div>

        {state.defensibilityScore !== null && (
          <div className="flex items-center gap-3 sm:pl-4 sm:border-l sm:border-slate-200 shrink-0">
            <div className="relative w-20 h-20 flex items-center justify-center">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={gaugeRadius}
                  stroke="#eef2f6"
                  strokeWidth="8"
                  fill="none"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={gaugeRadius}
                  stroke={gaugeColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={gaugeCircumference}
                  strokeDashoffset={gaugeOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold text-slate-900 tabular-nums leading-none">
                  {score}
                </span>
                <span className="text-[8px] font-bold tracking-wider uppercase text-slate-400 mt-0.5">
                  SCORE
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMemoryJoggerCard = () => (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-teal-600" />
          <h3 className="text-xs font-bold tracking-wider uppercase text-teal-600">
            {mode === 'queue_review' ? 'Missing for This Chart' : 'Follow-Up Details'}
          </h3>
          {state.questions.length > 0 && (
            <span className="text-[11px] text-slate-400 tabular-nums">
              · {answeredCount}/{state.questions.length} selected
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {state.questions.length > 0 && (
            <button
              type="button"
              onClick={handleClearAnswers}
              className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
          {mode === 'queue_review' && isDoctorAdmin && (
            <button
              type="button"
              disabled={analyzing}
              onClick={() =>
                runAnalyzeCall({
                  messageText:
                    'Read through this current chart note carefully and list any remaining tooth-specific or procedure-specific medicolegal gaps not yet answered. Skip anything already documented.',
                  suppressUserBubble: true,
                  queueReviewMode: true,
                  auditOnly: true,
                })
              }
              className="px-2.5 py-1 text-[11px] font-semibold bg-slate-50 hover:bg-slate-100 disabled:opacity-50 border border-slate-200 text-slate-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              {analyzing ? (
                <Loader2 className="w-3 h-3 animate-spin text-teal-600" />
              ) : (
                <Sparkles className="w-3 h-3 text-teal-600" />
              )}
              <span>Re-Read Note</span>
            </button>
          )}
        </div>
      </div>

      {statusNotice && (
        <div className="px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900">
          {statusNotice}
        </div>
      )}

      {analyzing && state.questions.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 text-xs text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-teal-600 shrink-0" />
          <span>Reviewing chart note...</span>
        </div>
      ) : state.questions.length > 0 ? (
        <div className="space-y-2.5">
          {state.questions.map((q, idx) => {
            const draft = state.drafts[q.id] ?? {
              selectedOptions: [],
              customText: '',
            };
            const filled =
              draft.selectedOptions.length > 0 ||
              draft.customText.trim().length > 0;

            return (
              <div
                key={q.id}
                className={`p-3.5 rounded-xl border space-y-2 transition-colors ${
                  filled
                    ? 'bg-teal-50/30 border-teal-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 leading-snug">
                    <span className="font-bold text-teal-600 mr-1.5 tabular-nums">
                      {idx + 1}.
                    </span>
                    {q.question}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDismissQuestion(q.id)}
                    title="Dismiss callout"
                    className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
                    aria-label="Dismiss callout"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {q.quickOptions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {q.quickOptions.map((opt) => {
                      const selected = draft.selectedOptions.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleQuestionOption(q, opt)}
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-teal-600 border-teal-600 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}

                <input
                  type="text"
                  value={draft.customText}
                  onChange={(e) => setQuestionCustomText(q.id, e.target.value)}
                  placeholder={q.placeholder || 'Optional: type tooth-specific detail...'}
                  className="w-full px-3 py-1.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
            );
          })}
        </div>
      ) : state.defensibilityScore !== null &&
        state.draftNote.trim() &&
        state.auditFlags.length === 0 ? (
        <div className="p-3 bg-emerald-50/60 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>
            No open missing callouts remain. Review Draft Note on the right or click Finalize &amp; Export Note.
          </span>
        </div>
      ) : (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-slate-400" />
          <span>
            {mode === 'queue_review'
              ? 'All major chart items look covered. Use the clinical updates box above or click Re-Read Note for a deeper check.'
              : 'No open questions remain. Use Other Details below if you need to add anything else.'}
          </span>
        </div>
      )}

      {/* Standalone extra box (in queue_review mode, the clinical updates box handles shorthand directly) */}
      {mode === 'standalone' && (
        <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2">
          <label
            htmlFor="other-clinical-observations"
            className="text-xs font-semibold text-slate-900 flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
            <span>Other Details &amp; Observations</span>
          </label>
          <textarea
            id="other-clinical-observations"
            rows={2}
            value={state.otherObservations}
            onChange={(e) =>
              onChangeState((prev) => ({
                ...prev,
                otherObservations: e.target.value,
              }))
            }
            placeholder="Type any doctor exam findings, diagnoses, or note updates here..."
            className="w-full px-3 py-2 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          {obsPhi.length > 0 && (
            <div
              role="alert"
              className="px-3 py-1.5 bg-red-50 border border-red-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[11px] text-red-900"
            >
              <span>Zero-PHI Alert: Possible {obsPhi.join(', ')} detected.</span>
              <button
                type="button"
                onClick={() =>
                  onChangeState((prev) => ({
                    ...prev,
                    otherObservations: redactPhiText(prev.otherObservations),
                  }))
                }
                className="px-2 py-0.5 font-bold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
              >
                Scrub PHI
              </button>
            </div>
          )}
        </div>
      )}

      {/* Full-width Combine & Apply action */}
      {(state.questions.length > 0 || (mode === 'standalone' && state.otherObservations.trim())) && (
        <div className="space-y-2 pt-0.5">
          <button
            type="button"
            disabled={
              compiling ||
              (answeredCount === 0 &&
                !(mode === 'queue_review' ? chatInput.trim() || pendingImage : false) &&
                !state.otherObservations.trim())
            }
            onClick={() => handleBulkSubmitQuestions(false, false)}
            className="w-full py-2.5 px-4 text-xs font-bold bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {compiling ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            <span>
              {mode === 'queue_review' && !chatInput.trim() && !pendingImage
                ? 'Synthesize Answers into Note'
                : 'Apply to Note'}
            </span>
          </button>
        </div>
      )}
    </div>
  );

  const isFreeTextQueueItem =
    queueItem?.operatoryId === 'Guided Auto-Note' ||
    queueItem?.operatoryId === 'Free-Text Draft';
  const queueClaimText =
    queueItem && !isFreeTextQueueItem
      ? queueItem.claimNarrative || generateClaimNarrative(queueItem.sessionSnapshot, settings)
      : '';
  const queuePostOpText =
    queueItem && !isFreeTextQueueItem
      ? generatePatientPostOpSummary(queueItem.sessionSnapshot, settings)
      : '';

  const handleCopyAuxText = async (kind: 'claim' | 'postop', text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAux(kind);
      setTimeout(() => setCopiedAux(null), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Queue Review Top Action Bar (only in queue_review mode) */}
      {mode === 'queue_review' && queueItem && (
        <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-slate-900">
                {queueItem.label}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  queueItem.status === 'finalized'
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {queueItem.status === 'finalized' ? 'Dr. Finalized' : 'Pending Dr. Review'}
              </span>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {queueItem.provider} · Assistant: {assistantNumber ? `${assistantName} (${assistantNumber})` : assistantName} · CDT:{' '}
              <span className="font-mono text-slate-700">
                {queueItem.cdtCodes.length > 0 ? queueItem.cdtCodes.join(', ') : 'None'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {queueClaimText && (
              <button
                type="button"
                onClick={() => void handleCopyAuxText('claim', queueClaimText)}
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-teal-50 hover:border-teal-300 text-slate-700 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedAux === 'claim' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedAux === 'claim' ? 'Claim Copied' : 'Copy Claim'}</span>
              </button>
            )}

            {queuePostOpText && (
              <button
                type="button"
                onClick={() => void handleCopyAuxText('postop', queuePostOpText)}
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-teal-50 hover:border-teal-300 text-slate-700 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedAux === 'postop' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedAux === 'postop' ? 'Post-Op Copied' : 'Copy Post-Op'}</span>
              </button>
            )}

            {isDoctorAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setShowVitalityGrid((v) => !v)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    showVitalityGrid
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <ThermometerSnowflake className="w-3.5 h-3.5" />
                  <span>Cold / Vitality Matrix</span>
                </button>

                {onToggleQueueFinalized && (
                  <button
                    type="button"
                    onClick={onToggleQueueFinalized}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                      queueItem.status === 'finalized'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {queueItem.status === 'finalized' ? 'Finalized' : 'Mark Finalized'}
                    </span>
                  </button>
                )}
              </>
            )}

            {onEditInBuilder && (
              <button
                type="button"
                onClick={onEditInBuilder}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Open in Builder</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Single Unified Multi-Tooth Cold & Control Testing Drawer (Queue Review) */}
      {mode === 'queue_review' && showVitalityGrid && isDoctorAdmin && (
        <div className="bg-white border border-teal-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Multi-Tooth Cold, Percussion, Palpation &amp; Bite Matrix (w/ Controls)
              </h3>
              <p className="text-[11px] text-slate-500">
                Record test results for symptomatic and adjacent control teeth, then insert into the note.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setVitalityRows((prev) => [
                    ...prev,
                    {
                      id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                      toothLabel: '',
                      isControl: false,
                      cold: 'Not Tested',
                      percussion: 'Not Tested',
                      palpation: 'Not Tested',
                      bite: 'Not Tested',
                    },
                  ])
                }
                className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Add Tooth</span>
              </button>
              <button
                type="button"
                onClick={handleApplyVitalityGrid}
                className="px-3 py-1 text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Add Test Results to Note
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {vitalityRows.map((row) => {
              const patchRow = (patch: Partial<ExamToothTestRow>) =>
                setVitalityRows((prev) =>
                  prev.map((r) => (r.id === row.id ? { ...r, ...patch } : r))
                );
              return (
                <div
                  key={row.id}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={row.toothLabel}
                        onChange={(e) => patchRow({ toothLabel: e.target.value })}
                        placeholder="#19"
                        className="w-20 px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() => patchRow({ isControl: !row.isControl })}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border cursor-pointer ${
                          row.isControl
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-white border-slate-300 text-slate-600'
                        }`}
                      >
                        {row.isControl ? 'Control Tooth' : 'Mark Control'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setVitalityRows((prev) => prev.filter((r) => r.id !== row.id))
                      }
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <span className="block font-bold text-slate-500 mb-0.5">Cold</span>
                      <div className="flex flex-wrap gap-1">
                        {COLD_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => patchRow({ cold: opt })}
                            className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                              row.cold === opt
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block font-bold text-slate-500 mb-0.5">Percussion</span>
                      <div className="flex flex-wrap gap-1">
                        {PERCUSSION_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => patchRow({ percussion: opt })}
                            className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                              row.percussion === opt
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block font-bold text-slate-500 mb-0.5">Palpation</span>
                      <div className="flex flex-wrap gap-1">
                        {PALPATION_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => patchRow({ palpation: opt })}
                            className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                              row.palpation === opt
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block font-bold text-slate-500 mb-0.5">Bite</span>
                      <div className="flex flex-wrap gap-1">
                        {BITE_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => patchRow({ bite: opt })}
                            className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                              row.bite === opt
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main 2-Column Split */}
      {mode === 'queue_review' && queueItem ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column (Primary Paper Canvas): Annotated Clinical Note with Inline Highlights & Popups */}
          <div className="lg:col-span-8 space-y-3">
            <AnnotatedPaperView
              noteText={state.draftNote || queueItem.fullNote || ''}
              annotations={state.annotations}
              activeAnnotationId={activeAnnotationId}
              onSelectAnnotation={setActiveAnnotationId}
              onApplyAnnotation={(ann, text) => {
                if (!isDoctorAdmin) {
                  onRequestDoctorUnlock?.();
                  return;
                }
                const baseNote = state.draftNote || queueItem.fullNote || '';
                const orderedBefore = sortAnnotationsByPaperOrder(baseNote, state.annotations);
                const currentIdx = orderedBefore.findIndex((a) => a.id === ann.id);
                const afterIds = new Set(
                  (currentIdx >= 0 ? orderedBefore.slice(currentIdx + 1) : []).map((a) => a.id)
                );

                const nextNote = applyProfessorAnnotationToNote(baseNote, ann, text);
                const nextAudit = auditQueueNoteDeterministically(nextNote, queueItem);
                const remainingAnnotations = sortAnnotationsByPaperOrder(
                  nextNote,
                  state.annotations.filter((a) => a.id !== ann.id)
                );
                const nextBelowId = remainingAnnotations.find((a) => afterIds.has(a.id))?.id ?? null;

                const nextScore =
                  state.defensibilityScore !== null
                    ? Math.max(state.defensibilityScore, nextAudit.score)
                    : nextAudit.score;

                onUpdateQueueNote?.(nextNote);
                onUpdateAiAudit?.({
                  score: nextScore,
                  critique: state.professorCritique,
                  auditFlags: nextAudit.missingFlags,
                  annotations: remainingAnnotations,
                  hasRunProfessorAi: state.hasRunProfessorAi,
                  updatedAt: Date.now(),
                });
                onChangeState((prev) => ({
                  ...prev,
                  draftNote: nextNote,
                  annotations: remainingAnnotations,
                  auditFlags: nextAudit.missingFlags,
                  defensibilityScore:
                    prev.defensibilityScore !== null
                      ? Math.max(prev.defensibilityScore, nextAudit.score)
                      : nextAudit.score,
                }));
                setActiveAnnotationId(nextBelowId);
                setStatusNotice(`Updated ${ann.sectionLabel} in the note.`);
                setTimeout(() => setStatusNotice(''), 2500);
              }}
              onDismissAnnotation={(annId) => {
                const baseNote = state.draftNote || queueItem.fullNote || '';
                const orderedBefore = sortAnnotationsByPaperOrder(baseNote, state.annotations);
                const currentIdx = orderedBefore.findIndex((a) => a.id === annId);
                const afterIds = new Set(
                  (currentIdx >= 0 ? orderedBefore.slice(currentIdx + 1) : []).map((a) => a.id)
                );
                const remaining = orderedBefore.filter((a) => a.id !== annId);
                const nextBelowId = remaining.find((a) => afterIds.has(a.id))?.id ?? null;

                const nextRemaining = state.annotations.filter((a) => a.id !== annId);
                onUpdateAiAudit?.({
                  score: state.defensibilityScore,
                  critique: state.professorCritique,
                  auditFlags: state.auditFlags,
                  annotations: nextRemaining,
                  hasRunProfessorAi: state.hasRunProfessorAi,
                  updatedAt: Date.now(),
                });
                onChangeState((prev) => ({
                  ...prev,
                  annotations: prev.annotations.filter((a) => a.id !== annId),
                }));
                if (activeAnnotationId === annId) {
                  setActiveAnnotationId(nextBelowId);
                }
              }}
              onChangeRawNote={(nextNote) => {
                const nextAudit = auditQueueNoteDeterministically(nextNote, queueItem);
                const lowerNext = nextNote.toLowerCase();
                const kept = sortAnnotationsByPaperOrder(
                  nextNote,
                  state.annotations.filter(
                    (a) =>
                      a.anchorType !== 'highlight' ||
                      lowerNext.includes(a.exactQuote.trim().toLowerCase())
                  )
                );
                const nextScore =
                  state.defensibilityScore !== null
                    ? Math.max(state.defensibilityScore, nextAudit.score)
                    : nextAudit.score;
                onChangeState((prev) => ({
                  ...prev,
                  draftNote: nextNote,
                  annotations: kept,
                  auditFlags: nextAudit.missingFlags,
                  defensibilityScore:
                    prev.defensibilityScore !== null
                      ? Math.max(prev.defensibilityScore, nextAudit.score)
                      : nextAudit.score,
                }));
                onUpdateQueueNote?.(nextNote);
                onUpdateAiAudit?.({
                  score: nextScore,
                  critique: state.professorCritique,
                  auditFlags: nextAudit.missingFlags,
                  annotations: kept,
                  hasRunProfessorAi: state.hasRunProfessorAi,
                  updatedAt: Date.now(),
                });
              }}
              onRunDeepReview={() => void runProfessorReview()}
              onVaryPhrasing={() => handleBulkSubmitQuestions(false, true)}
              onCopyNote={handleCopyDraft}
              onFinalizeAndExport={handleFinalizeAndExport}
              copied={copied}
              finalizedExportNotice={finalizedExportNotice}
              reviewingProfessor={reviewingProfessor}
              varyingPhrasing={compiling}
              isDoctorAdmin={isDoctorAdmin}
              onRequestDoctorUnlock={onRequestDoctorUnlock}
            />
          </div>

          {/* Right Column (Sticky): Chart Audit & Clinical Updates Box */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            {/* Chart Audit & Score Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-teal-600 shrink-0" />
                    <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800">
                      Chart Audit
                    </h3>
                  </div>

                  {reviewingProfessor && !state.hasRunProfessorAi ? (
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 shrink-0" />
                      <span>Reviewing chart note...</span>
                    </p>
                  ) : state.professorCritique ? (
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {state.professorCritique}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Click any highlight on the note to edit or insert.
                    </p>
                  )}
                </div>

                {state.defensibilityScore !== null && (
                  <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
                    <svg className="w-16 h-16 -rotate-90" viewBox="0 0 100 100">
                      <circle
                        cx="50"
                        cy="50"
                        r={gaugeRadius}
                        stroke="#eef2f6"
                        strokeWidth="8"
                        fill="none"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r={gaugeRadius}
                        stroke={gaugeColor}
                        strokeWidth="8"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeOffset}
                        className="transition-all duration-500"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-base font-bold text-slate-900 tabular-nums leading-none">
                        {score}
                      </span>
                      <span className="text-[7px] font-bold tracking-wider uppercase text-slate-400 mt-0.5">
                        AUDIT
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {statusNotice && (
                <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                  {statusNotice}
                </div>
              )}

              {/* Annotation Status Summary (interactive marks live directly on the paper to the left) */}
              <div className="pt-2 border-t border-slate-100">
                {state.annotations.length === 0 ? (
                  <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>
                      All highlighted items addressed! Click Re-Check Note to verify or Finalize &amp; Export.
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong className="text-slate-900 tabular-nums">
                      {state.annotations.length}
                    </strong>{' '}
                    item{state.annotations.length === 1 ? '' : 's'} marked on the note to the left (red = chart error to fix; amber/teal = Doctor detail to add). Click any mark to update in place.
                  </p>
                )}
              </div>
            </div>

            {/* Compact Attach Radiograph or Add Updates Box */}
            {isDoctorAdmin && (
              <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-600" />
                    <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800">
                      Attach Radiograph or Add Updates
                    </h3>
                  </div>
                </div>

                {pendingImage && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">
                    <div className="flex items-center gap-2">
                      <img
                        src={pendingImage.previewUrl}
                        alt="Pasted preview"
                        className="w-8 h-8 rounded object-cover border border-teal-200"
                      />
                      <span className="font-medium">Radiograph / image attached</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingImage(null)}
                      className="p-1 text-teal-600 hover:text-teal-900 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {chatPhi.length > 0 && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-xl text-[11px] text-red-900"
                  >
                    <div className="flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      <span>Zero-PHI Alert: Possible {chatPhi.join(', ')} detected.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChatInput(redactPhiText(chatInput))}
                      className="px-2 py-0.5 font-bold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                    >
                      Scrub PHI
                    </button>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="flex items-start justify-between gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                      <span>{error}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        void runProfessorReview();
                      }}
                      className="px-2 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white rounded-md cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) attachImageFile(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach image or radiograph"
                    className="p-2.5 text-slate-400 hover:text-slate-700 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>

                  <textarea
                    ref={chatInputRef}
                    rows={2}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onPaste={handlePaste}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleBulkSubmitQuestions(false, false);
                      }
                    }}
                    placeholder="Paste radiograph or type multi-section additions..."
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 resize-y min-h-[44px] max-h-32"
                  />

                  <button
                    type="button"
                    disabled={
                      analyzing ||
                      compiling ||
                      reviewingProfessor ||
                      (!chatInput.trim() && !pendingImage)
                    }
                    onClick={() => {
                      if (pendingImage && !chatInput.trim()) {
                        const img = pendingImage;
                        setPendingImage(null);
                        void runProfessorReview(undefined, img);
                      } else {
                        void handleBulkSubmitQuestions(false, false);
                      }
                    }}
                    className="px-3 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:bg-teal-300 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {compiling || analyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Update Note</span>
                  </button>
                </div>
              </section>
            )}
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Free-Text Note Draft (Standalone) */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[560px] max-h-[680px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Free-Text Note Draft
                </h2>
              </div>

              <div className="flex items-center gap-3">
                {analyzing || compiling ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-teal-600">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{analyzing ? 'Auditing' : 'Updating'}</span>
                  </span>
                ) : error ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-red-600">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Retry Needed</span>
                  </span>
                ) : state.draftNote.trim() && state.defensibilityScore !== null ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Synced</span>
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setChatInput('');
                    setPendingImage(null);
                    onChangeState(() => createInitialPartnerSession('', ''));
                  }}
                  className="text-[11px] font-bold tracking-wider uppercase text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  Reset Session
                </button>
              </div>
            </div>

            {state.messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <Sparkles className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-sm text-slate-500 max-w-sm leading-relaxed mb-5">
                  Describe the procedure you performed or paste an assistant&apos;s draft below to build and verify your clinical note.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (chatInput.trim() || pendingImage) {
                      handleSendChat();
                    } else {
                      chatInputRef.current?.focus();
                    }
                  }}
                  className="px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold rounded-xl shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Start Note Draft</span>
                </button>
              </div>
            ) : (
              <div className="flex-1 p-5 space-y-3.5 overflow-y-auto">
                {state.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] px-4 py-3 rounded-2xl text-xs leading-relaxed space-y-2 ${
                        msg.role === 'user'
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {msg.imagePreviewUrl && (
                        <img
                          src={msg.imagePreviewUrl}
                          alt="Attached clinical reference"
                          className="max-h-44 rounded-lg border border-white/20 object-contain"
                        />
                      )}
                      <p className="whitespace-pre-wrap">{msg.text}</p>

                      {msg.submittedAnswers && msg.submittedAnswers.length > 0 && (
                        <ul className="space-y-1 pt-1 border-t border-teal-500/40 text-[11px]">
                          {msg.submittedAnswers.map((ans) => (
                            <li key={`${ans.category}-${ans.answer}`}>
                              <span className="font-semibold">{ans.category}:</span>{' '}
                              {ans.answer}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))}
                {(analyzing || compiling) && (
                  <div className="flex justify-start">
                    <div className="px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-600 text-xs flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                      <span>
                        {analyzing
                          ? 'Reviewing input & checking for missing details...'
                          : 'Updating Draft Note & recalculating audit score...'}
                      </span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            )}

            {/* Bottom Chat Input Bar */}
            <div className="p-3.5 border-t border-slate-100 bg-white space-y-2">
              {pendingImage && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">
                  <div className="flex items-center gap-2">
                    <img
                      src={pendingImage.previewUrl}
                      alt="Pasted preview"
                      className="w-8 h-8 rounded object-cover border border-teal-200"
                    />
                    <span className="font-medium">Image attached</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingImage(null)}
                    className="p-1 text-teal-600 hover:text-teal-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                    <span>{error}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {lastRetryAction && (
                      <button
                        type="button"
                        disabled={analyzing || compiling}
                        onClick={() => lastRetryAction()}
                        className="px-2 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white rounded-md cursor-pointer whitespace-nowrap"
                      >
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setLastRetryAction(null);
                      }}
                      aria-label="Dismiss error"
                      className="p-0.5 text-red-500 hover:text-red-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {chatPhi.length > 0 && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-xl text-[11px] text-red-900"
                >
                  <div className="flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <span>
                      Zero-PHI Alert: Possible {chatPhi.join(', ')} detected in message.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatInput(redactPhiText(chatInput))}
                    className="px-2 py-0.5 font-bold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                  >
                    Scrub PHI
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) attachImageFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach image or radiograph"
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>

                <textarea
                  ref={chatInputRef}
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendChat();
                    }
                  }}
                  placeholder="Type or paste a clinical note or radiograph..."
                  className="flex-1 px-3.5 py-2 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 resize-y min-h-[40px] max-h-32"
                />

                <button
                  type="button"
                  disabled={analyzing || compiling || (!chatInput.trim() && !pendingImage)}
                  onClick={() => handleSendChat()}
                  aria-label="Send message"
                  className="p-2.5 bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white rounded-xl transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

          {/* Right: Standalone Follow-Up Details, Audit Flags & Draft Note */}
          <aside className="lg:col-span-6 flex flex-col max-h-[760px]">
            {!hasAnyRightContent && !analyzing ? (
              <div className="flex-1 border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-300 mb-3">
                  <ClipboardList className="w-6 h-6" />
                </div>
                <p className="text-sm text-slate-400 max-w-xs">
                  Follow-up questions, chart flags, audit score, and your Draft Note will appear here.
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {renderAuditFlagsCard()}
                {(state.questions.length > 0 || state.roundNumber > 0) &&
                  renderMemoryJoggerCard()}
                {renderDraftNoteCard()}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
