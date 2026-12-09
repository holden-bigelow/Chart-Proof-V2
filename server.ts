import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters } from '@google/genai';
import { redactPhiText, stripCdtCodesFromClinicalNote } from './src/utils/phiGuard.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 3000);

const PRIMARY_GEMINI_MODEL = process.env.GEMINI_PRIMARY_MODEL || 'gemini-4-hydrogen';
const DR_REVIEW_GEMINI_MODEL = process.env.GEMINI_AUDITOR_MODEL || 'gemini-4-neon';
const FALLBACK_GEMINI_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.1-flash-lite';

const MODEL_FAILOVER_POOL = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

const CLINICAL_VARIATION_STYLES = [
  {
    name: 'Crisp Operative Narrative',
    instruction:
      'Concise, seasoned-dentist clinical narrative using crisp active verbs and smooth chronological flow. Reads like an experienced attending dentist wrote it directly into the chart.',
  },
  {
    name: 'Structured Charting Flow',
    instruction:
      'Direct, objective clinical charting with clean plain-text section headers and tightly woven sentences—zero robotic bullet-point fragments, maximum clarity for rapid chart review.',
  },
  {
    name: 'Medicolegal Precision',
    instruction:
      'High-clarity operative summary prioritizing medical necessity, informed consent, exact materials/pharmacology, and post-op verification while avoiding redundant filler words.',
  },
  {
    name: 'Chairside Conversational Pro',
    instruction:
      'Natural, authoritative private-practice clinical prose with seamless transitions from pre-op diagnostics through anesthesia, treatment execution, occlusion/hemostasis, and dismissal.',
  },
  {
    name: 'Executive Clinical Summary',
    instruction:
      'Tight, audit-ready clinical record organized into crisp narrative paragraphs under clean plain-text headers, emphasizing clinical justification and defensible outcomes.',
  },
];

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_IMAGE_BASE64_CHARS = 7_000_000; // ~5 MB binary image cap

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 40;
const geminiRateHits = new Map<string, number[]>();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '8mb' }));

const ntfyRateHits = new Map<string, number[]>();
const NTFY_RATE_LIMIT_MAX_REQUESTS = 15;

function getClientIp(req: express.Request): string {
  // Rely on Express req.ip (respects trust proxy = 1) rather than raw x-forwarded-for headers
  return (req.ip || req.socket?.remoteAddress || 'unknown').trim();
}

function checkRateLimit(
  store: Map<string, number[]>,
  ip: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const prev = store.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    return false;
  }
  recent.push(now);
  store.set(ip, recent);
  if (store.size > 500) {
    for (const [key, stamps] of store.entries()) {
      if (stamps.every((ts) => now - ts >= windowMs)) {
        store.delete(key);
      }
    }
  }
  return true;
}

app.use('/api/gemini', (req, res, next) => {
  if (!checkRateLimit(geminiRateHits, getClientIp(req), RATE_LIMIT_MAX_REQUESTS, RATE_LIMIT_WINDOW_MS)) {
    return res.status(429).json({
      error: 'Too many AI requests from this workstation. Please wait a minute and retry.',
    });
  }
  return next();
});

function sanitizeTextInput(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return redactPhiText(value.slice(0, maxLen));
}

function sanitizeCapturedItems(items: unknown, maxItems = 40) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, maxItems).map((item: Record<string, unknown>) => ({
    id: sanitizeTextInput(item?.id, 80),
    category: sanitizeTextInput(item?.category, 120),
    answer: sanitizeTextInput(item?.answer, 600),
  }));
}

function sanitizeAnswerItems(items: unknown, maxItems = 30) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, maxItems).map((item: Record<string, unknown>) => ({
    id: sanitizeTextInput(item?.id, 80),
    category: sanitizeTextInput(item?.category, 120),
    question: sanitizeTextInput(item?.question, 300),
    answer: sanitizeTextInput(item?.answer, 800),
  }));
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiError(
  err: unknown,
  fallbackMessage: string
): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  let code =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  let apiStatus = '';
  let innerMessage = rawMessage;

  try {
    const parsed = JSON.parse(rawMessage);
    if (parsed?.error) {
      if (typeof parsed.error.code === 'number') code = parsed.error.code;
      if (typeof parsed.error.status === 'string') apiStatus = parsed.error.status;
      if (typeof parsed.error.message === 'string') innerMessage = parsed.error.message;
    }
  } catch {
    // Raw message is plain text, not JSON
  }

  const upper = `${apiStatus} ${innerMessage} ${rawMessage}`.toUpperCase();

  if (code === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA EXCEEDED')) {
    const retryMatch = rawMessage.match(/Please retry in ([^\s\\"]+)/i);
    const retryHint = retryMatch
      ? ` Retry available in ${retryMatch[1].replace(/\.\d+s$/, 's')}.`
      : '';
    return {
      status: 429,
      message: `Gemini API rate/quota limit reached (429).${retryHint} Please wait a moment and retry, or confirm a billing-enabled API key is active in Settings > Secrets.`,
    };
  }

  if (
    code === 503 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED')
  ) {
    return {
      status: 503,
      message: 'Gemini model is temporarily experiencing high demand (503). Please click Retry in a moment.',
    };
  }

  if (code === 400 && (upper.includes('API_KEY_INVALID') || upper.includes('API KEY NOT VALID'))) {
    return {
      status: 400,
      message: 'Gemini API key is invalid (400). Please check your API key in Settings > Secrets.',
    };
  }

  if (code === 403 || upper.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Gemini API permission denied (403). Please verify your API key in Settings > Secrets.',
    };
  }

  if (code === 404 || upper.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'Requested Gemini model was not found (404). Please try again.',
    };
  }

  const cleanLine = innerMessage.split('\n')[0]?.trim();
  return {
    status: code >= 400 && code < 600 ? code : 500,
    message: cleanLine && !cleanLine.startsWith('{') ? cleanLine : fallbackMessage,
  };
}

function sendGeminiError(
  res: express.Response,
  err: unknown,
  routeLabel: string,
  fallbackMessage: string
) {
  const { status, message } = parseGeminiError(err, fallbackMessage);
  if (status !== 429 && status !== 503) {
    console.error(`Error in ${routeLabel} (${status}): ${message}`);
  }
  return res.status(status).json({ error: message });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientGeminiError(err: unknown, status: number): boolean {
  if ([404, 429, 500, 502, 503, 504].includes(status)) return true;
  const raw = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  return (
    raw.includes('UNAVAILABLE') ||
    raw.includes('HIGH DEMAND') ||
    raw.includes('OVERLOADED') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('TRY AGAIN LATER') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('FETCH FAILED') ||
    raw.includes('TIMED OUT') ||
    raw.includes('EMPTY RESPONSE') ||
    raw.includes('INCOMPLETE STRUCTURED RESPONSE')
  );
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateStructuredJson<T = Record<string, unknown>>(
  ai: GoogleGenAI,
  contents: GenerateContentParameters['contents'],
  config: NonNullable<GenerateContentParameters['config']>,
  validate?: (parsed: Record<string, unknown>) => boolean,
  thinkingLevel: ThinkingLevel = ThinkingLevel.LOW,
  preferredModel: string = PRIMARY_GEMINI_MODEL
): Promise<T> {
  // Spread attempts across distinct model capacity pools so a 503 on one model immediately fails over to another!
  const uniqueModels = Array.from(
    new Set([preferredModel, PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL, ...MODEL_FAILOVER_POOL])
  );
  const attempts: { model: string; level?: ThinkingLevel }[] = uniqueModels.map((model, idx) => ({
    model,
    level: idx === 0 && !model.includes('lite') ? thinkingLevel : undefined,
  }));
  let lastError: unknown;

  for (let i = 0; i < attempts.length; i += 1) {
    const { model, level } = attempts[i];
    const requestConfig: NonNullable<GenerateContentParameters['config']> = level
      ? {
          ...config,
          thinkingConfig: { thinkingLevel: level },
        }
      : config;

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents,
          config: requestConfig,
        }),
        level === ThinkingLevel.HIGH ? 45000 : 30000,
        `Gemini (${model})`
      );
      const rawText = stripJsonCodeFences(response.text ?? '');
      if (!rawText) {
        throw new Error(`Gemini (${model}) returned an empty response.`);
      }
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
        throw new Error(`Gemini (${model}) returned an empty JSON object.`);
      }
      if (validate && !validate(parsed)) {
        throw new Error(`Gemini (${model}) returned an incomplete structured response.`);
      }
      return parsed as T;
    } catch (err) {
      lastError = err;
      const parsed = parseGeminiError(err, 'Gemini request failed.');
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const isThinkingUnsupported =
        msg.includes('thinking') || msg.includes('invalid_argument') || parsed.status === 400;
      const isModelNotFound = parsed.status === 404;
      const canRetry =
        isTransientGeminiError(err, parsed.status) || isThinkingUnsupported || isModelNotFound;
      if (!canRetry || i === attempts.length - 1) {
        throw err;
      }
      // Fast failover to the next distinct model pool (no long stall on 503!)
      const backoffMs = parsed.status === 503 || isThinkingUnsupported || isModelNotFound ? 250 : 900;
      await sleep(backoffMs);
    }
  }

  throw lastError;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(getGeminiClient()) });
});

app.post('/api/gemini/rx-parse', async (req, res) => {
  try {
    const { shorthand, rxLibrary, pcnAllergy } = req.body ?? {};
    if (typeof shorthand !== 'string' || !shorthand.trim()) {
      return res.status(400).json({ error: 'Shorthand prescription text is required.' });
    }
    if (!Array.isArray(rxLibrary)) {
      return res.status(400).json({ error: 'rxLibrary array is required.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to enable AI Rx parsing.',
      });
    }

    const cleanShorthand = sanitizeTextInput(shorthand, 300);
    const compactLibrary = rxLibrary.slice(0, 60).map((item: Record<string, unknown>) => ({
      id: sanitizeTextInput(item?.id, 60),
      label: sanitizeTextInput(item?.label, 120),
      medication: sanitizeTextInput(item?.medication, 160),
      isPenicillinClass: Boolean(item?.isPenicillinClass),
      defaultIndication: sanitizeTextInput(item?.defaultIndication, 120),
    }));

    const prompt = [
      'You are a dental clinical prescription mapper. STRICT ZERO-PHI: never output patient names or identifiers.',
      `Shorthand input: "${cleanShorthand}"`,
      `Penicillin/Amoxicillin allergy active: ${Boolean(pcnAllergy)}`,
      `Available saved office Rx Library presets: ${JSON.stringify(compactLibrary)}`,
      'Rules:',
      '1. Select ONLY matching preset IDs from the provided office Rx Library.',
      '2. If Penicillin allergy is active, NEVER select any preset with isPenicillinClass=true; instead select the safest alternative (clinda-300 or azithro-zpak) and explain the allergy substitution in clinicalNote.',
      '3. Suggest the best matching Clinical Indication from: "Odontogenic infection", "Post-surgical prophylaxis", "Acute apical periodontitis / post-op pain".',
    ].join('\n');

    const parsed = await generateStructuredJson(ai, prompt, {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matchedIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Array of matching preset IDs from the provided Rx Library.',
          },
          suggestedIndication: {
            type: Type.STRING,
            description: 'Suggested clinical indication.',
          },
          clinicalNote: {
            type: Type.STRING,
            description: 'Brief 1-sentence rationale or allergy/pediatric alert if applicable.',
          },
        },
        required: ['matchedIds', 'suggestedIndication', 'clinicalNote'],
      },
    }, (p) => Array.isArray(p.matchedIds));

    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/rx-parse',
      'Failed to parse shorthand Rx with Gemini.'
    );
  }
});

const PHARMACOLOGY_ANESTHESIA_RULES = [
  'LOCAL ANESTHESIA PHARMACOLOGY MATH (CRITICAL — NEVER ABBREVIATE AS JUST "2.5 carps lido" OR OMIT DOSAGE MATH):',
  '- Whenever ANY local anesthetic is administered or mentioned (even shorthand like "2.5 carps lido, 2 carps carbocaine" or "2 carps septo"), ALWAYS compute and write out exact US 1.7 mL cartridge math per agent AND combined totals:',
  '  * 4% Septocaine (Articaine) 1:100k = 1.7 mL, 68 mg anesthetic, 0.017 mg (17 mcg) epinephrine per carpule.',
  '  * 2% Lidocaine 1:100k = 1.7 mL, 34 mg anesthetic, 0.017 mg (17 mcg) epinephrine per carpule.',
  '  * 3% Carbocaine (Mepivacaine) Plain = 1.7 mL, 51 mg anesthetic, 0 mg (0 mcg) epinephrine per carpule.',
  '  * 0.5% Marcaine (Bupivacaine) 1:200k = 1.7 mL, 8.5 mg anesthetic, 0.0085 mg (8.5 mcg) epinephrine per carpule.',
  '- Format under LOCAL ANESTHESIA: with "- Administered: <carpules> carpule(s) (<mL> mL) <Full Anesthetic Name> (<mg> mg anesthetic, <epiMg> mg (<epiMcg> mcg) epinephrine) — <Side/Quad> via <Routes>." and "- Total Administered: <total carpules> carpule(s) (<total mL> mL) | <total mg> mg anesthetic | <total epi mg> mg (<total epi mcg> mcg) epinephrine." plus "- Verification: Negative aspiration verified; profound anesthesia achieved; no adverse reaction.".',
].join('\n');

const DEFAULT_OUT_OF_BOX_NOTE_STYLE = [
  'BUILT-IN CLINICAL DOCUMENTATION STANDARD (APPLY AUTOMATICALLY OUT OF THE BOX):',
  '- Write like an experienced practicing dentist: concise, cohesive, active clinical prose arranged into clean ALL-CAPS sections separated by blank lines with tight "- " bullets (never robotic filler or mechanical copy-paste echoes).',
  '- SINGLE CHIEF COMPLAINT RULE: Document the Visit / Procedure Planned and Chief Complaint (CC) ONCE under "SUBJECTIVE & VISIT SUMMARY:" at the top. Never repeat the Chief Complaint again under Exam HPI unless adding brand-new symptom timing/triggers.',
  '- NO CDT BILLING CODES: NEVER include CDT procedure billing codes (e.g., D0120, D0140, D0150, D2391, D2740, D2950, D7140, D7210, D7953, D9230, or any Dxxxx code) inside the clinical note body.',
  '- Consolidate related observations smoothly within each section instead of repeating the same finding across multiple lines.',
  '- Use Universal tooth numbers (#1-#32, primary A-T) and preserve exact anesthetic pharmacology math.',
  '- Never ask generic boilerplate questions unrelated to the specific visit type (for example, do not ask about crown structural necessity on a direct composite, perio probing on a denture adjustment, or cold vitality testing on a fractured cusp/loose crown unless pain/endo is indicated).',
  '- Include daily medical history & medication review ("Medical history and medications reviewed and updated prior to treatment...").',
  '- On fillings (direct composites) and crown/bridge preps, include explorer-verified complete caries removal, pulpal exposure status, interproximal floss contact check & occlusal check ("no high spots"), AND include this Post-Op & Dismissal statement: "Patient tolerated procedure well (PTPW). Discussed with patient that sensitivity is normal for 4-6 weeks after procedure. If symptoms continue, may need to complete further treatment: root canal treatment."',
  '- On crown/bridge deliveries, verify pre-cementation radiograph marginal seating, floss-checked contacts, all excess cement cleared from sulcus, balanced occlusion, and PTPW dismissal.',
  '- On extractions/endo, document visual intact root verification (extractions), 72-hour post-op restrictions, and urgent return precautions (fever, spreading facial swelling, uncontrolled bleeding, or difficulty swallowing/breathing), plus PTPW dismissal.',
  '- For controlled pain medications (e.g., Percocet, Oxycodone, Hydrocodone), never fabricate "PMP checked: Yes" unless confirmed by the user; if confirmed Yes, include the clinic DEA disposal / OTC-first / addiction counseling statement.',
  '- Always end with "NV: <Next Visit or [Next Visit]>" directly above "PROVIDER: ... | ASSISTANT: ...".',
].join('\n');

app.post('/api/gemini/rewrite-note', async (req, res) => {
  try {
    const {
      instructions,
      currentNote,
      latestBuilderNote,
      supplyCloset,
      pcnAllergy,
      anticoagulants,
      bisphosphonates,
      mode,
    } = req.body ?? {};
    const isPolishAudit = mode === 'polish_audit';
    const isMerge = mode === 'merge';
    const cleanLatestBuilder = sanitizeTextInput(latestBuilderNote || '', 8000).trim();
    if (!isPolishAudit && !isMerge && (typeof instructions !== 'string' || !instructions.trim())) {
      return res.status(400).json({ error: 'Instructions or chairside details are required.' });
    }
    if (isMerge && !cleanLatestBuilder) {
      return res.status(400).json({ error: 'Latest builder note context is required to merge updates.' });
    }
    if (typeof currentNote !== 'string' || !currentNote.trim()) {
      return res.status(400).json({ error: 'Current clinical note context is required.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to enable AI note writing.',
      });
    }

    const cleanInstructions = sanitizeTextInput(instructions || '', 6000).trim();

    const prompt = [
      'You are an experienced practicing dentist and senior dental documentation specialist for ChartProof.',
      isPolishAudit
        ? 'TASK (POLISH & AUDIT): Transform this chart note (which may come from structured builder picks or a rough one-off custom visit) into cohesive, natural, clinician-authored clinical documentation, AND rigorously grade its medicolegal & insurance defensibility (0-100) while listing specific missing clinical gaps.'
        : isMerge
          ? 'TASK (NON-DESTRUCTIVE BUILDER MERGE): Update the Current Clinical Note to incorporate any changed or newly selected clinical facts from Latest Builder Selections (such as updated teeth, surfaces, diagnoses, vitals, chief complaint, anesthesia carpules/routes, prescriptions, procedures, or supply materials) while preserving the clinician-authored prose, custom chairside details, and structure already present in Current Clinical Note.'
          : 'TASK: Rewrite and update the full clinical note below so the new chairside details, one-off case notes, or instructions are naturally synthesized directly into the appropriate existing clinical sections.',
      'STRICT RULES:',
      '1. ZERO-PHI & ZERO FABRICATION: Never invent patient names, DOB, phone, chart ID, timestamps, OR unstated normal/WNL findings, diagnoses, vitals, or PMP confirmations. Only synthesize facts present in Current Clinical Note, Latest Builder Selections, and Chairside Instructions.',
      '2. NATURAL CLINICAL SYNTHESIS (NO COPY-PASTE BOILERPLATE): Replace mechanical or repetitive phrasing with crisp, authoritative active dental language while keeping the clean ALL-CAPS section structure separated by blank lines and concise "- " bullets. Never repeat the Chief Complaint in multiple sections, tack on an addendum paragraph, or prefix headers with "PROCEDURE 1:".',
      '3. PRESERVE BOUNDARIES: Keep "SUBJECTIVE & VISIT SUMMARY:" (or existing visit header) at the very top and "NV: ..." + "PROVIDER: ... | ASSISTANT: ..." at the very bottom.',
      '4. SUPPLY CLOSET & PHARMACOLOGY: Strictly preserve the office Supply Closet brand/material names and every verified vital sign, tooth number, carpule count, mL, mg anesthetic, and mg/mcg epinephrine unless explicitly changed by the instructions or Latest Builder Selections.',
      '5. Plain clinical text only (no markdown ** bolding) and NEVER write CDT billing codes (D0120–D9999) in the clinical note or ask to add CDT codes in gaps.',
      PHARMACOLOGY_ANESTHESIA_RULES,
      DEFAULT_OUT_OF_BOX_NOTE_STYLE,
      '',
      `Medical Flags Active: PCN Allergy=${Boolean(pcnAllergy)}, Anticoagulants=${Boolean(anticoagulants)}, Bisphosphonates=${Boolean(bisphosphonates)}`,
      `Office Supply Closet: ${JSON.stringify(supplyCloset ?? {})}`,
      '',
      'Current Clinical Note:',
      sanitizeTextInput(currentNote, 8000),
      ...(isMerge && cleanLatestBuilder
        ? ['', 'Latest Builder Selections (reconcile updated structured facts from this into Current Clinical Note):', cleanLatestBuilder]
        : []),
      '',
      cleanInstructions
        ? `Chairside Details / Rewrite Instructions: "${cleanInstructions}"`
        : isMerge
          ? 'Chairside Details / Rewrite Instructions: "Merge any updated structured facts from Latest Builder Selections into Current Clinical Note without discarding existing chairside prose or custom twists, and re-score defensibility."'
          : 'Chairside Details / Rewrite Instructions: "Synthesize into natural, cohesive, board-defensible clinical documentation without adding unstated facts, and audit for any remaining medicolegal or insurance gaps."',
    ]
      .filter(Boolean)
      .join('\n');

    const parsed = await generateStructuredJson(ai, prompt, {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rewrittenNote: {
            type: Type.STRING,
            description: 'Complete synthesized plain-text clinical note with natural prose woven into clean ALL-CAPS sections and Provider/Assistant at the bottom.',
          },
          defensibilityScore: {
            type: Type.INTEGER,
            description: 'Honest 0-100 medicolegal and insurance defensibility score for the resulting note.',
          },
          critique: {
            type: Type.STRING,
            description: 'Concise 1-2 sentence clinical audit summary explaining strengths and remaining documentation risks.',
          },
          gaps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Specific remaining medicolegal, anatomical, or billing/insurance documentation gaps ([] if fully defensible).',
          },
        },
        required: ['rewrittenNote', 'defensibilityScore', 'critique', 'gaps'],
      },
    }, (p) => typeof p.rewrittenNote === 'string' && p.rewrittenNote.trim().length > 0);

    parsed.rewrittenNote = stripCdtCodesFromClinicalNote(String(parsed.rewrittenNote));
    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/rewrite-note',
      'Failed to write clinical note with Gemini.'
    );
  }
});

app.post('/api/gemini/incorporate-exam', async (req, res) => {
  try {
    const { baseNote, examSummary, provider, supplyCloset } = req.body ?? {};
    if (typeof baseNote !== 'string' || !baseNote.trim()) {
      return res.status(400).json({ error: 'baseNote is required.' });
    }
    if (typeof examSummary !== 'string' || !examSummary.trim()) {
      return res.status(400).json({ error: 'examSummary is required.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to enable AI exam incorporation.',
      });
    }

    const prompt = [
      'You are an audit-proof dental clinical note editor for ChartProof.',
      'TASK: Seamlessly synthesize and incorporate the Doctor Exam Findings directly into the existing clinical note body.',
      'CRITICAL FORMATTING & ACCURACY RULES (NEVER OUTPUT ONE BIG PARAGRAPH):',
      '1. STRICTLY STATED FACTS ONLY — ZERO FABRICATION: Incorporate ONLY the exact findings explicitly present in EXISTING CLINICAL NOTE or DOCTOR EXAM FINDINGS TO WEAVE IN. NEVER invent, assume, or fill in WNL/normal findings, diagnoses, recall intervals, or test results that the Doctor did not explicitly state.',
      '2. Preserve the clean multi-section ChartProof structure with BLANK LINES between every section and short "- " bullet lines under each ALL-CAPS section header.',
      '3. Keep "SUBJECTIVE & VISIT SUMMARY:" (or the existing top visit line) intact at the very top without duplicating Chief Complaint, and keep the "NV: ..." (if present) and "PROVIDER: ... | ASSISTANT: ..." lines at the very bottom of the note. Do NOT add timestamps.',
      '4. DO NOT tack an addendum block at the bottom. Instead, weave ONLY the provided EO/IO, radiographic interpretation, diagnosis, structural justification, treatment plan, and recall directly into the matching sections (e.g., "VISIT BASELINE, MEDICAL HX & VITALS:", "EXAM & RADIOGRAPHIC INTERPRETATION:", the procedure section header without "PROCEDURE 1:", "DIAGNOSIS, STRUCTURAL JUSTIFICATION & PLAN:") with clean Doctor sign-off at the end.',
      '5. Preserve EVERY existing clinical fact, tooth number, anesthetic pharmacology math (carpules, mL, mg anesthetic, mg/mcg epinephrine, side, routes, and totals), vitals, Supply Closet brand name, and Assistant Name/# from the baseNote. Do NOT include CDT billing codes (D0120–D9999).',
      '6. ZERO-PHI: Never add patient names, DOB, phone, or chart IDs.',
      '7. Plain text only (no markdown ** bolding).',
      PHARMACOLOGY_ANESTHESIA_RULES,
      DEFAULT_OUT_OF_BOX_NOTE_STYLE,
      '',
      `Signing Provider: ${sanitizeTextInput(provider || 'Dr. [Primary]', 120)}`,
      `Office Supply Closet: ${JSON.stringify(supplyCloset ?? {})}`,
      '',
      'EXISTING CLINICAL NOTE:',
      sanitizeTextInput(baseNote, 8000),
      '',
      'DOCTOR EXAM FINDINGS TO WEAVE IN:',
      sanitizeTextInput(examSummary, 3000),
    ]
      .filter(Boolean)
      .join('\n');

    const parsed = await generateStructuredJson(ai, prompt, {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          incorporatedNote: {
            type: Type.STRING,
            description: 'Well-structured, multi-section clinical note with blank lines between sections and bulleted lines (never a single paragraph).',
          },
        },
        required: ['incorporatedNote'],
      },
    }, (p) => typeof p.incorporatedNote === 'string' && p.incorporatedNote.trim().length > 0);

    parsed.incorporatedNote = stripCdtCodesFromClinicalNote(String(parsed.incorporatedNote));
    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/incorporate-exam',
      'Failed to incorporate doctor exam with Gemini.'
    );
  }
});

app.post('/api/gemini/guided-plan', async (req, res) => {
  try {
    const { procedureLabel, rawInput, supplyCloset } = req.body ?? {};
    const combinedInput = [procedureLabel, rawInput].filter(Boolean).join(' — ').trim();
    if (!combinedInput) {
      return res.status(400).json({ error: 'Provide a procedure or paste/dictate clinical notes first.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to enable Guided Auto-Note.',
      });
    }

    const prompt = [
      'You are an intelligent dental PMS progressive clinical documentation planner.',
      'ZERO-PHI: Never ask for or output patient name, DOB, phone, or chart ID.',
      `Office Supply Closet Defaults: ${JSON.stringify(supplyCloset ?? {})}`,
      DEFAULT_OUT_OF_BOX_NOTE_STYLE,
      `User Input / Selected Procedure / Pasted PMS Note:\n"${sanitizeTextInput(combinedInput, 3000)}"`,
      '',
      'INSTRUCTIONS:',
      '1. Extract everything ALREADY answered in the user input into `alreadyCaptured` (short category label + captured answer), so the user is NEVER asked about those again.',
      '2. Identify ONLY the remaining missing medicolegal/clinical items needed for a board-defensible note for this dental visit, returned as an ordered array `categories` (typically 3 to 6 focused boxes).',
      '3. For each missing category:',
      '   - id: unique snake_case string (e.g., "anesthesia", "caries_pulp", "isolation_matrix", "risks_postop")',
      '   - category: short header (2–4 words)',
      '   - roleOwner: "assistant" | "doctor" | "either"',
      '   - question: concise 1-line clinical prompt',
      '   - quickOptions: 4 to 6 realistic clickable dental choices appropriate to the procedure',
      '   - allowMulti: boolean (true for surfaces/risks/post-op/findings, false for single-choice)',
      '   - placeholder: short input hint',
      '   - defaultValue: sensible routine/WNL clinical default',
    ]
      .filter(Boolean)
      .join('\n');

    const parsed = await generateStructuredJson(ai, prompt, {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          procedureSummary: {
            type: Type.STRING,
            description: 'Short 1-line summary of the procedure/visit being documented (e.g. Bridge Prep #12-#14).',
          },
          alreadyCaptured: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                category: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ['id', 'category', 'answer'],
            },
          },
          categories: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                category: { type: Type.STRING },
                roleOwner: { type: Type.STRING },
                question: { type: Type.STRING },
                quickOptions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                allowMulti: { type: Type.BOOLEAN },
                placeholder: { type: Type.STRING },
                defaultValue: { type: Type.STRING },
              },
              required: [
                'id',
                'category',
                'roleOwner',
                'question',
                'quickOptions',
                'allowMulti',
                'placeholder',
                'defaultValue',
              ],
            },
          },
        },
        required: ['procedureSummary', 'alreadyCaptured', 'categories'],
      },
    }, (p) => Array.isArray(p.categories) && typeof p.procedureSummary === 'string');

    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/guided-plan',
      'Failed to plan Guided Auto-Note with Gemini.'
    );
  }
});

app.post('/api/gemini/guided-compile', async (req, res) => {
  try {
    const {
      procedureSummary,
      rawInput,
      alreadyCaptured,
      answers,
      styleName,
      provider,
      assistantName,
      assistantNumber,
      supplyCloset,
    } = req.body ?? {};

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to compile Guided Auto-Note.',
      });
    }

    const cleanProcSummary = sanitizeTextInput(procedureSummary || 'Dental evaluation/treatment', 200);
    const cleanProvider = sanitizeTextInput(provider || 'Dr. [Primary]', 120);
    const cleanAstName = sanitizeTextInput(assistantName || 'N/A', 100);
    const cleanAstNum = sanitizeTextInput(assistantNumber || 'N/A', 40);

    const prompt = [
      'You are an expert dental clinical documentation writer compiling a medicolegally defensible chart note for ChartProof.',
      'STRICT RULES:',
      '1. ZERO-PHI: Never include patient name, DOB, phone, or chart ID. Do NOT include time of day.',
      '2. TOP & BOTTOM LINES: Always start at the very top with "SUBJECTIVE & VISIT SUMMARY:\\n- Visit / Procedure Planned: ' + cleanProcSummary + '." (and a single "- Chief Complaint (CC): ..." bullet if stated) and end at the very bottom after a blank line with "NV: <Next Visit or [Next Visit]>" followed by "PROVIDER: ' + cleanProvider + ' | ASSISTANT: ' + cleanAstName + ' (' + cleanAstNum + ')".',
      '3. CLEAN SECTIONED STRUCTURE (NEVER ONE BIG BLOCK): Organize the note into clear ALL-CAPS section headers separated by blank lines with concise "- " bullet points underneath (e.g., BASELINE & VITALS:, ANESTHESIA:, CLINICAL PROCEDURE:, POST-OP & PLAN:).',
      '4. ANTI-REPETITION WRITING STYLE: Write using this exact clinical style: "' + sanitizeTextInput(styleName || 'concise active narrative', 160) + '". Vary sentence structure and phrasing naturally so consecutive notes do not read identically.',
      '5. Enforce Supply Closet brand defaults below wherever specific materials apply.',
      '6. Plain clinical text only (no markdown ** bolding) and NEVER include CDT billing codes (D0120–D9999) in the clinical note.',
      '7. Populate `missingWarnings` with any critical medicolegal items that appear missing or skipped (never flag missing CDT codes).',
      PHARMACOLOGY_ANESTHESIA_RULES,
      DEFAULT_OUT_OF_BOX_NOTE_STYLE,
      '',
      `Procedure Summary: ${cleanProcSummary}`,
      `Original Input / Pasted Text: ${sanitizeTextInput(rawInput, 3000)}`,
      `Already Captured Facts: ${JSON.stringify(sanitizeCapturedItems(alreadyCaptured))}`,
      `Box Answers: ${JSON.stringify(sanitizeAnswerItems(answers))}`,
      `Office Supply Closet: ${JSON.stringify(supplyCloset ?? {})}`,
    ]
      .filter(Boolean)
      .join('\n');

    const parsed = await generateStructuredJson(ai, prompt, {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          note: {
            type: Type.STRING,
            description: 'Complete, medicolegally defensible plain-text clinical note signed by the doctor.',
          },
          missingWarnings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Warnings for critical clinical/medicolegal items that were skipped or incomplete.',
          },
        },
        required: ['note', 'missingWarnings'],
      },
    }, (p) => typeof p.note === 'string' && p.note.trim().length > 0);

    parsed.note = stripCdtCodesFromClinicalNote(String(parsed.note));
    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/guided-compile',
      'Failed to compile Guided Auto-Note with Gemini.'
    );
  }
});

app.post('/api/gemini/partner-analyze', async (req, res) => {
  try {
    const {
      message,
      imageBase64,
      imageMimeType,
      currentNote,
      chatHistory,
      supplyCloset,
      provider,
      assistantName,
      assistantNumber,
      queueReviewMode,
    } = req.body ?? {};

    const hasImage = typeof imageBase64 === 'string' && imageBase64.trim().length > 0;
    const textMsg = sanitizeTextInput(message, 4000).trim();

    if (!textMsg && !hasImage) {
      return res.status(400).json({ error: 'Provide a clinical message, note, or pasted image.' });
    }

    let cleanedBase64 = '';
    let validatedMimeType = 'image/png';
    if (hasImage) {
      const requestedMime =
        typeof imageMimeType === 'string' ? imageMimeType.trim().toLowerCase() : '';
      if (!ALLOWED_IMAGE_MIMES.has(requestedMime)) {
        return res.status(400).json({
          error: 'Unsupported image format. Please attach a PNG, JPEG, WebP, or GIF image.',
        });
      }
      if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return res.status(413).json({
          error: 'Attached image exceeds the 5 MB clinical upload limit.',
        });
      }
      const normalized = imageBase64.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/]+=*$/.test(normalized)) {
        return res.status(400).json({
          error: 'Invalid base64 image payload.',
        });
      }
      cleanedBase64 = normalized;
      validatedMimeType = requestedMime;
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to enable Clinical Partner Chat.',
      });
    }

    const cleanProvider = sanitizeTextInput(provider || 'Dr. [Primary]', 120);
    const cleanAstName = sanitizeTextInput(assistantName || 'N/A', 100);
    const cleanAstNum = sanitizeTextInput(assistantNumber || 'N/A', 40);
    const cleanCurrentNote = sanitizeTextInput(currentNote, 6000);
    const cleanHistory = Array.isArray(chatHistory)
      ? chatHistory.slice(-10).map((m: Record<string, unknown>) => ({
          role: m?.role === 'assistant' ? 'assistant' : 'user',
          text: sanitizeTextInput(m?.text, 1500),
        }))
      : [];

    const promptText = [
      'You are an expert Dental Clinical Partner & Senior Medicolegal Chart Auditor helping a Doctor build a complete, board-defensible, insurance-ready clinical note for ChartProof.',
      'ZERO-PHI: Never ask for or output patient names, DOB, phone numbers, or chart IDs. Never include time of day.',
      `Office Supply Closet Defaults: ${JSON.stringify(supplyCloset ?? {})}`,
      `Signing Provider: ${cleanProvider} | Assistant: ${cleanAstName} (${cleanAstNum})`,
      DEFAULT_OUT_OF_BOX_NOTE_STYLE,
      queueReviewMode
        ? 'MODE: DR. REVIEW SMART CHART AUDIT — Read EVERY line of the existing chart note below carefully. Identify ONLY what is genuinely missing or clinically contradictory to make THIS SPECIFIC procedure/visit complete, accurate, and board/insurance-defensible. NEVER ask generic boilerplate questions that do not apply to this procedure (for example, do not ask about crown structural justification on a direct composite, or perio probing on a denture adjustment), and NEVER re-ask items already documented in the note.'
        : 'MODE: CLINICAL PARTNER INTERVIEW & NOTE AUDITOR — Carefully read EVERY word of the user input (whether it is a brief phrase, one-off emergency note, or a full/partial pasted clinical note) and analyze what is present vs what is missing for a complete, defensible dental chart note.',
      cleanCurrentNote ? `CURRENT DRAFT NOTE:\n${cleanCurrentNote}` : '',
      cleanHistory.length > 0
        ? `PRIOR CHAT CONTEXT:\n${JSON.stringify(cleanHistory)}`
        : '',
      `NEW INPUT:\n"${textMsg}"`,
      '',
      'CORE AUDIT & QUESTION GENERATION RULES:',
      '1. ALWAYS READ & AUDIT THOROUGHLY: Compare everything known so far against medicolegal & insurance standards tailored to THIS exact visit type. STRICT NO-INVENTION RULE: Never assume, guess, or fabricate unstated clinical facts, normal/WNL findings, diagnoses, or recall intervals.',
      '2. BE DIRECT & HELPFUL IN `assistantReply` (1-3 crisp sentences):',
      queueReviewMode
        ? '   - Concisely note what the assistant already documented well and point out the specific high-value clinical/medicolegal items still missing for this exact chart.'
        : '   - If significant clinical info is missing, acknowledge what was captured so far, name the biggest gaps, and direct the Doctor to the tailored questions.',
      '3. GENERATE FOCUSED, PROCEDURE-SPECIFIC `questions` (2 to 5 items max when in queueReviewMode, or 4 to 7 when starting from minimal input):',
      '   - Extract ALL already-documented items into `alreadyCaptured` so you NEVER re-ask them.',
      '   - Every question MUST directly make THIS specific chart note more complete or defensible (e.g., missing radiographic findings, pulpal/periapical diagnosis, medical necessity justification for crown/core, matrix/caries depth/occlusion if missing, PARQ/informed refusal, or follow-up/plan).',
      '   - Skip anything already documented in the note or irrelevant to this specific procedure.',
      '   - Every question MUST have 3 to 5 realistic, clickable dental `quickOptions`, `allowMulti`, short `placeholder`, and concise `defaultValue`.',
      '   - Return `questions: []` if the note is already thoroughly documented and defensible.',
      '4. COMPUTE HONEST `auditFlags` & `defensibilityScore` (0-100):',
      '   - `auditFlags`: list ONLY genuinely missing medicolegal/insurance items for this visit type. Return [] when complete.',
      '   - `defensibilityScore`: score realistically (10-30 for minimal fragments; 50-79 for partial assistant notes awaiting doctor diagnosis/radiograph/plan; 85-100 when genuinely thorough and board-defensible).',
      '5. ALWAYS OUTPUT `draftNote` (never empty!):',
      '   - Start with "SUBJECTIVE & VISIT SUMMARY:" / "- Visit / Procedure Planned: ..." (never repeating CC twice) and end with "NV: <Next Visit or [Next Visit]>" followed by "PROVIDER: ' + cleanProvider + ' | ASSISTANT: ' + cleanAstName + ' (' + cleanAstNum + ')".',
      '   - If in `queueReviewMode`, preserve the existing `currentNote` wording verbatim unless the user explicitly sent new clinical facts or an attached image in `NEW INPUT`. NEVER invent unstated answers.',
      PHARMACOLOGY_ANESTHESIA_RULES,
    ]
      .filter(Boolean)
      .join('\n\n');

    const contents: GenerateContentParameters['contents'] = hasImage
      ? {
          parts: [
            {
              inlineData: {
                mimeType: validatedMimeType,
                data: cleanedBase64,
              },
            },
            { text: promptText },
          ],
        }
      : promptText;

    const parsed = await generateStructuredJson(
      ai,
      contents,
      {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            procedureSummary: {
              type: Type.STRING,
              description: 'Concise 1-line label of the visit/procedure (e.g. Limited Exam — LR Quadrant).',
            },
            assistantReply: {
              type: Type.STRING,
              description: 'Conversational 1-3 sentence response summarizing what was captured, noting missing clinical info, and directing the doctor to the chart review questions.',
            },
            auditFlags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Specific medicolegal or insurance audit gaps still missing from the note.',
            },
            defensibilityScore: {
              type: Type.INTEGER,
              description: '0-100 medicolegal defensibility score for the current draft note.',
            },
            draftNote: {
              type: Type.STRING,
              description: 'Updated plain-text ChartProof draft note reflecting all facts known so far with [Missing: ...] markers where incomplete.',
            },
            alreadyCaptured: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  category: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['id', 'category', 'answer'],
              },
            },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  category: { type: Type.STRING },
                  roleOwner: { type: Type.STRING },
                  question: { type: Type.STRING },
                  quickOptions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  allowMulti: { type: Type.BOOLEAN },
                  placeholder: { type: Type.STRING },
                  defaultValue: { type: Type.STRING },
                },
                required: [
                  'id',
                  'category',
                  'roleOwner',
                  'question',
                  'quickOptions',
                  'allowMulti',
                  'placeholder',
                  'defaultValue',
                ],
              },
            },
          },
          required: [
            'procedureSummary',
            'assistantReply',
            'auditFlags',
            'defensibilityScore',
            'draftNote',
            'alreadyCaptured',
            'questions',
          ],
        },
      },
      (p) =>
        typeof p.assistantReply === 'string' &&
        p.assistantReply.trim().length > 0 &&
        typeof p.draftNote === 'string' &&
        p.draftNote.trim().length > 0 &&
        typeof p.defensibilityScore === 'number' &&
        Array.isArray(p.auditFlags) &&
        Array.isArray(p.questions)
    );

    parsed.draftNote = stripCdtCodesFromClinicalNote(String(parsed.draftNote));
    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/partner-analyze',
      'Failed to analyze clinical input with Gemini.'
    );
  }
});

app.post('/api/gemini/partner-bulk-compile', async (req, res) => {
  try {
    const {
      procedureSummary,
      initialInput,
      chatHistory,
      currentNote,
      alreadyCaptured,
      bulkAnswers,
      otherObservations,
      styleName,
      provider,
      assistantName,
      assistantNumber,
      supplyCloset,
      roundNumber,
      singleShot,
    } = req.body ?? {};

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to generate clinical notes.',
      });
    }

    const round = Number(roundNumber ?? 1);
    const isSingleShot = Boolean(singleShot);
    const extraObs = sanitizeTextInput(otherObservations, 2000).trim();
    const cleanProcSummary = sanitizeTextInput(procedureSummary || 'Dental evaluation/treatment', 200);
    const cleanProvider = sanitizeTextInput(provider || 'Dr. [Primary]', 120);
    const cleanAstName = sanitizeTextInput(assistantName || 'N/A', 100);
    const cleanAstNum = sanitizeTextInput(assistantNumber || 'N/A', 40);
    const cleanHistory = Array.isArray(chatHistory)
      ? chatHistory.slice(-12).map((m: Record<string, unknown>) => ({
          role: m?.role === 'assistant' ? 'assistant' : 'user',
          text: sanitizeTextInput(m?.text, 1500),
        }))
      : [];

    const prompt = [
      'You are an expert practicing dental clinician AND senior medicolegal chart auditor for ChartProof.',
      DEFAULT_OUT_OF_BOX_NOTE_STYLE,
      'STEP 1 — SYNTHESIZE / UPDATE CLINICAL NOTE:',
      '- ZERO-PHI: Never include patient name, DOB, phone, chart ID, or time of day.',
      '- STRICTLY STATED FACTS ONLY — ZERO FABRICATION: Include ONLY facts explicitly stated in the Initial Input, Prior Draft Note, Chat History, Already Captured Facts, Bulk Answers Submitted Now, or Other Details & Observations. If the clinician left a question unanswered or omitted a clinical detail (e.g. cold testing, diagnosis, radiographs, recall), DO NOT guess, assume, or invent what you think the answer is—either leave it out or only preserve what was explicitly verified.',
      '- NATURAL CLINICAL SYNTHESIS (NEVER ROBOTS/COPY-PASTE): Never mechanically paste `- Category: Answer.` lines or duplicate facts across sections. Synthesize all selected answers and chairside observations smoothly into cohesive, authoritative dental prose inside the matching ALL-CAPS sections.',
      '- TOP & BOTTOM LINES: Always start at the very top with "SUBJECTIVE & VISIT SUMMARY:\\n- Visit / Procedure Planned: ' + cleanProcSummary + '." (listing Chief Complaint only once) and end at the very bottom after a blank line with "NV: <Next Visit or [Next Visit]>" followed by "PROVIDER: ' + cleanProvider + ' | ASSISTANT: ' + cleanAstName + ' (' + cleanAstNum + ')".',
      '- CLEAN SECTIONED STRUCTURE (NEVER ONE BIG BLOCK): Organize into clean clinical sections separated by blank lines (e.g., VISIT BASELINE, MEDICAL HX & VITALS:, DIAGNOSTIC IMAGING & TESTS:, procedure header, CLINICAL DETAILS:, POST-OP & DISMISSAL:).',
      '- WRITING STYLE: ' + sanitizeTextInput(styleName || 'concise active narrative', 160),
      '- Enforce Office Supply Closet brand/material defaults wherever applicable.',
      '- Plain text only (no markdown ** bolding).',
      '- Merge ALL facts from the initial input, prior draft note, chat history, alreadyCaptured, ALL bulkAnswers, and Other Details & Observations seamlessly into the matching sections, replacing any `[Missing: ...]` or `__` placeholders addressed by those answers.',
      PHARMACOLOGY_ANESTHESIA_RULES,
      '',
      'STEP 2 — AI REVISIT, AUDIT SCORE & DEEPER FOLLOW-UP QUESTIONS:',
      '- Immediately re-read and audit the exact clinical note you just generated in Step 1.',
      `- Current review round: ${round}.`,
      '- Compute `auditFlags`: list ONLY genuinely missing critical items still absent from the updated note ([] when complete).',
      '- Compute `defensibilityScore` (integer 0 to 100): accurately reflect how complete and defensible the updated note now is. Do NOT score >= 85 if `[Missing: ...]` placeholders or critical medicolegal gaps remain.',
      isSingleShot
        ? '- SINGLE-SHOT DOCTOR REVIEW FINISH: Synthesize everything the doctor selected or typed seamlessly into the Draft Note, update `auditFlags` and `defensibilityScore` accurately, and ALWAYS return `followUpQuestions: []` so the doctor is never trapped in multi-round follow-up loops.'
        : round >= 3
          ? '- Since this is round 3+, only return `followUpQuestions` if a truly critical medicolegal detail (or `[Missing: ...]` placeholder in the note) is still unresolved; otherwise return [].'
          : '- Ask 0 to 4 smarter, procedure-specific `followUpQuestions` based ONLY on what is STILL missing or newly implied by the clinical answers just submitted. NEVER repeat already answered items. Return [] only if the note is thorough.',
      '- Write a concise `revisitReply` (1–3 sentences) summarizing what was synthesized into the Draft Note, the updated Defensibility Score, and what (if anything) is still missing.',
      '',
      `Procedure Summary: ${cleanProcSummary}`,
      `Initial Input: ${sanitizeTextInput(initialInput, 2000)}`,
      currentNote ? `Prior Draft Note:\n${sanitizeTextInput(currentNote, 6000)}` : '',
      `Chat History: ${JSON.stringify(cleanHistory)}`,
      `Already Captured Facts: ${JSON.stringify(sanitizeCapturedItems(alreadyCaptured))}`,
      `Bulk Answers Submitted Now: ${JSON.stringify(sanitizeAnswerItems(bulkAnswers))}`,
      extraObs ? `Other Details & Observations Submitted Now: "${extraObs}"` : '',
      `Office Supply Closet: ${JSON.stringify(supplyCloset ?? {})}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const parsed = await generateStructuredJson(
      ai,
      prompt,
      {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            note: {
              type: Type.STRING,
              description: 'Complete structured plain-text ChartProof clinical note.',
            },
            revisitReply: {
              type: Type.STRING,
              description: 'Concise 1-3 sentence chat message explaining the generated note and any follow-up questions surfaced on revisit.',
            },
            auditFlags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Remaining medicolegal or insurance audit gaps after incorporating answers.',
            },
            defensibilityScore: {
              type: Type.INTEGER,
              description: 'Updated 0-100 medicolegal defensibility score.',
            },
            followUpQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  category: { type: Type.STRING },
                  roleOwner: { type: Type.STRING },
                  question: { type: Type.STRING },
                  quickOptions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  allowMulti: { type: Type.BOOLEAN },
                  placeholder: { type: Type.STRING },
                  defaultValue: { type: Type.STRING },
                },
                required: [
                  'id',
                  'category',
                  'roleOwner',
                  'question',
                  'quickOptions',
                  'allowMulti',
                  'placeholder',
                  'defaultValue',
                ],
              },
            },
          },
          required: [
            'note',
            'revisitReply',
            'auditFlags',
            'defensibilityScore',
            'followUpQuestions',
          ],
        },
      },
      (p) =>
        typeof p.note === 'string' &&
        p.note.trim().length > 0 &&
        typeof p.revisitReply === 'string' &&
        p.revisitReply.trim().length > 0 &&
        typeof p.defensibilityScore === 'number' &&
        Array.isArray(p.auditFlags) &&
        Array.isArray(p.followUpQuestions)
    );

    parsed.note = stripCdtCodesFromClinicalNote(String(parsed.note));
    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/partner-bulk-compile',
      'Failed to compile & revisit note with Gemini.'
    );
  }
});

app.post('/api/gemini/professor-review', async (req, res) => {
  try {
    const {
      noteText,
      procedureSummary,
      supplyCloset,
      imageBase64,
      imageMimeType,
    } = req.body ?? {};

    const cleanNote = sanitizeTextInput(noteText, 12000).trim();
    if (!cleanNote) {
      return res.status(400).json({ error: 'noteText is required for clinical AI audit.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets to run Clinical AI Review.',
      });
    }

    const rawImageProvided = typeof imageBase64 === 'string' && imageBase64.trim().length > 0;
    let hasImage = false;
    let cleanedBase64 = '';
    let validatedMimeType = 'image/png';
    if (rawImageProvided) {
      const requestedMime =
        typeof imageMimeType === 'string' ? imageMimeType.trim().toLowerCase() : '';
      if (!ALLOWED_IMAGE_MIMES.has(requestedMime)) {
        return res.status(400).json({
          error: 'Unsupported image format. Please attach a PNG, JPEG, WebP, or GIF image.',
        });
      }
      if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return res.status(413).json({
          error: 'Attached image exceeds the 5 MB clinical upload limit.',
        });
      }
      const normalized = imageBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/]+=*$/.test(normalized)) {
        return res.status(400).json({
          error: 'Invalid base64 image payload.',
        });
      }
      hasImage = true;
      cleanedBase64 = normalized;
      validatedMimeType = requestedMime;
    }

    const cleanProcSummary = sanitizeTextInput(procedureSummary || 'Clinical Visit', 240);

    const promptText = [
      'You are a Senior Dental Board & Insurance Defensibility Auditor and clinical scribe. Audit this dental clinical note line-by-line for real clinical accuracy, medical necessity, anatomical consistency, and medicolegal completeness so the clinician can fix every vulnerability in one pass.',
      'Inspect EVERY SINGLE LINE critically across all 6 pillars:',
      '1. UNFILLED BLANKS & PLACEHOLDERS: Catch EVERY unfilled blank or bracket token such as `BP __/__ mmHg | HR __ bpm`, `WL __ mm`, `[Side/Quad Required]`, `[Tooth # Not Selected]`, `[Diagnosis Required]`, `[Specify ...]`, or `[...pending]`.',
      '2. ANATOMICAL & PHARMACOLOGICAL CONTRADICTIONS (HIGH PRIORITY):',
      '   - Cross-check Quadrant vs Injection Route: Mandibular quadrants (LL, LR, #17-#32) MUST use mandibular routes (IANB, Gow-Gates, Vazirani-Akinosi, Long Buccal, Mental/Incisive, Lingual Infil, Buccal Infil, PDL). Maxillary quadrants (UL, UR, #1-#16) MUST use maxillary routes (Buccal/Labial Infil, PSA, MSA, ASA, GP, NP, AMSA, PDL). Flag mismatches like `LL via ASA`, `LR via PSA`, `UL via IANB`, or tooth #19 prepped while anesthesia lists `UR`!',
      '   - Cross-check Epinephrine / Max Dose vs Vitals/Medical History per ADA/AHA guidelines: Flag if BP >= 180/120 without deferral/medical evaluation, OR if BP >= 160/100 (Stage 2 HTN or active cardiac/HTN history) with epinephrine > 0.04 mg (40 mcg), OR if total epinephrine > 0.2 mg (200 mcg), OR if anticoagulants/bisphosphonates active without clearance/hemostasis notes.',
      '3. PROCEDURE-SPECIFIC MEDICAL NECESSITY & MEDICOLEGAL COMPLETENESS:',
      '   - Crown / Core (D2740/D2950): Tooth #, structural necessity (>50% missing / fracture / recurrent decay), separate D2950 core necessity if core billed, pre-op PA/BW interpretation (no PARL/bone support), caries depth & pulp proximity, margin location, impression/scan & temp/shade.',
      '   - Direct Restorative (D233x/D239x): Tooth #, surfaces, caries depth/diagnosis, isolation, etch/bond/composite, matrix/wedge if interproximal, contact & occlusion check.',
      '   - Endodontics (D33xx): Tooth #, cold/percussion/palpation/bite WITH adjacent control tooth, pulpal & apical diagnosis, pre-op PA, rubber dam isolation, apex locator + WL PA, MAF, irrigants, obturation/sealer + post-op PA + crown protection warning.',
      '   - Extraction / Graft (D7140/D7210/D7953): Tooth #, non-restorable Dx + radiographic proof, specific anatomical PARQ (IAN/mental nerve for lower posterior; sinus communication for upper posterior), D7210 criteria if surgical, graft/membrane/sutures if grafted, intact root & hemostasis.',
      '   - Exams (D0120/D0140/D0150/D0160): Chief complaint/HPI (if problem-focused, documented ONCE), radiographs interpreted, clinical findings, working diagnosis, treatment plan & recall. Only request cold/vitality testing on exams when pulpal/endodontic symptoms (pain, cold sensitivity, swelling, abscess) are present — do NOT demand vitality testing on a fractured cusp or loose crown unless symptomatic.',
      '   - One-Off / Custom Procedures (e.g., Dry Socket, I&D, Occlusal Adjustment, Frenectomy, Biopsy, Palliative): Confirm anatomical site, clinical diagnosis/indication, materials/technique used, PARQ/consent, and tailored post-op precautions.',
      '4. STRICT SEVERITY RUBRIC (KEEP "critical" RARE AND ACCURATE):',
      '   - Use "critical" ONLY for actual chart errors, anatomical contradictions (`LL via ASA`), unfilled vitals blanks (`BP __/__`), unresolved `[...]` placeholders (`[Tooth # Not Selected]`), or controlled Rx missing PMP confirmation.',
      '   - Use "warning" for routine Doctor items to add (`Dr. Input Needed` — missing radiograph interpretation, working diagnosis, crown structural necessity, or treatment plan).',
      '   - Use "polish" for optional wording improvements or optional EO/IO note on single-tooth operative visits.',
      '   - Write `marginComment` and `promptQuestion` in plain, respectful, crystal-clear English (1 short sentence telling the Doctor *what* is needed and *why*).',
      '5. WHAT YOU MUST NEVER FLAG (ZERO FALSE POSITIVES):',
      '   - NEVER flag valid pre-calculated pharmacology math like `(17 mcg)`, `[17 mcg]`, `(0 mcg)`, `[0 mcg]`, `68 mg anesthetic`, `1.7 mL`, or `Total Administered:`. Those values are automatically calculated by the charting engine from the selected anesthetic.',
      '   - NEVER flag standard complete verification lines like `Negative aspiration verified; profound anesthesia achieved; no adverse reaction.` unless contradicted elsewhere.',
      '   - NEVER ask to add CDT billing codes (D0120–D9999); the clinic handles billing codes outside the clinical note.',
      '   - NEVER ask for Informed Consent / PARQ or Drug Allergies / NKDA when already documented in the note text.',
      '',
      'ANCHORING RULES (CRITICAL — THE UI HIGHLIGHTS YOUR EXACT QUOTES INLINE ON THE NOTE):',
      '- Set `exactQuote` to an EXACT, VERBATIM substring copied character-for-character from NOTE TEXT TO AUDIT.',
      '- If `anchorType` is `"highlight"`: `exactQuote` MUST be the exact phrase, blank (`BP __/__ mmHg | HR __ bpm`), anatomical error (`LL via ASA`), or `[...]` placeholder to fix right inline. Keep it focused (typically 8–140 chars). Every `quickFixes[].replacementText` for `"highlight"` MUST be the ready-to-drop-in replacement text for `exactQuote`.',
      '- If `anchorType` is `"missing_section"`: `exactQuote` MUST be the exact heading line or preceding line in the note right under which the missing information should be inserted (for visit-level missing items like EO/IO or Treatment Plan, anchor to a relevant heading or `PROVIDER:` line). Every `quickFixes[].replacementText` for `"missing_section"` MUST be a clean bullet or finding ready to insert right there.',
      '- Return ALL genuine gaps (typically 2 to 8 high-impact annotations ordered top-to-bottom) so the clinician can finish cleanly in one pass.',
      '- STRICT NO-INVENTION RULE: Never fabricate clinical facts as already verified—offer realistic clickable `quickFixes` the clinician can confirm or edit.',
      '- ZERO-PHI: Never include patient names, DOB, phone numbers, chart IDs, or time of day.',
      '',
      `Visit Summary: ${cleanProcSummary}`,
      `Office Supply Closet Defaults: ${JSON.stringify(supplyCloset ?? {})}`,
      '',
      'NOTE TEXT TO AUDIT:',
      '"""',
      cleanNote,
      '"""',
    ].join('\n');

    const contents: GenerateContentParameters['contents'] = hasImage
      ? {
          parts: [
            {
              inlineData: {
                mimeType: validatedMimeType,
                data: cleanedBase64,
              },
            },
            { text: promptText },
          ],
        }
      : promptText;

    const parsed = await generateStructuredJson(
      ai,
      contents,
      {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallCritique: {
              type: Type.STRING,
              description: 'Blunt 2-3 sentence clinical audit summary identifying the biggest clinical, medicolegal, or insurance vulnerabilities in this specific note.',
            },
            defensibilityScore: {
              type: Type.INTEGER,
              description: 'Honest 0-100 defensibility grade.',
            },
            auditFlags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Concise summary bullets of remaining vulnerabilities.',
            },
            annotations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  severity: {
                    type: Type.STRING,
                    description: 'Must be "critical", "warning", or "polish".',
                  },
                  anchorType: {
                    type: Type.STRING,
                    description: 'Must be "highlight" (edits/replaces exactQuote inline) or "missing_section" (inserts missing info below exactQuote line).',
                  },
                  exactQuote: {
                    type: Type.STRING,
                    description: 'Exact verbatim substring copied character-for-character from NOTE TEXT TO AUDIT.',
                  },
                  sectionLabel: {
                    type: Type.STRING,
                    description: 'Tooth/section label, e.g. "#19 Crown Prep — Structural Necessity" or "Local Anesthesia".',
                  },
                  marginComment: {
                    type: Type.STRING,
                    description: 'Clinical auditor margin note explaining in 1-2 blunt sentences WHY this exact spot is weak, contradictory, or audit-vulnerable.',
                  },
                  promptQuestion: {
                    type: Type.STRING,
                    description: 'Direct question asking the doctor what to clarify or add at this exact spot.',
                  },
                  quickFixes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        label: { type: Type.STRING },
                        replacementText: { type: Type.STRING },
                      },
                      required: ['label', 'replacementText'],
                    },
                  },
                  customPlaceholder: { type: Type.STRING },
                },
                required: [
                  'id',
                  'severity',
                  'anchorType',
                  'exactQuote',
                  'sectionLabel',
                  'marginComment',
                  'promptQuestion',
                  'quickFixes',
                  'customPlaceholder',
                ],
              },
            },
          },
          required: ['overallCritique', 'defensibilityScore', 'auditFlags', 'annotations'],
        },
      },
      (p) =>
        typeof p.overallCritique === 'string' &&
        typeof p.defensibilityScore === 'number' &&
        Array.isArray(p.auditFlags) &&
        Array.isArray(p.annotations),
      ThinkingLevel.LOW
    );

    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/professor-review',
      'Failed to run Clinical AI Review with Gemini.'
    );
  }
});

// ============================================================================
// DOCTOR-SIDE 2-STAGE ENGINE (Heart Transplant from App 1 -> App 2)
// Stage 1: /api/gemini/doctor-audit  ("The Lawyer / Chart Gap Auditor")
// Stage 2: /api/gemini/doctor-compile ("The Seasoned Dentist Narrative Writer")
// ============================================================================

function sanitizeSessionSnapshotForAi(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '';
  try {
    const clone = JSON.parse(JSON.stringify(raw)) as Record<string, any>;
    if (clone.baseline && typeof clone.baseline === 'object') {
      if (!clone.baseline.alerts?.preMedTaken) {
        delete clone.baseline.preMedRegimen;
        delete clone.baseline.preMedIndication;
        delete clone.baseline.preMedDispensedInOffice;
      }
      if (!clone.baseline.bpRecheckEnabled) {
        delete clone.baseline.recheckSystolic;
        delete clone.baseline.recheckDiastolic;
        delete clone.baseline.recheckHeartRate;
      }
    }
    if (clone.anesthesia && !clone.anesthesia.enabled && !clone.anesthesia.declinedAnesthesia) {
      clone.anesthesia = { enabled: false };
    }
    if (clone.nitrous && !clone.nitrous.enabled) {
      clone.nitrous = { enabled: false };
    }
    if (clone.smartRx && !clone.smartRx.enabled) {
      clone.smartRx = { enabled: false };
    }
    if (clone.compromisedTx && !clone.compromisedTx.enabled) {
      clone.compromisedTx = { enabled: false };
    }
    return redactPhiText(JSON.stringify(clone).slice(0, 12000));
  } catch {
    return '';
  }
}

app.post('/api/gemini/doctor-audit', async (req, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }
    const noteText = sanitizeTextInput(req.body?.noteText, 16000);
    const provider = sanitizeTextInput(req.body?.provider, 160) || 'Dr. [Primary]';
    const snapshotJson = sanitizeSessionSnapshotForAi(req.body?.sessionSnapshot);
    const rawAddressed = Array.isArray(req.body?.alreadyAddressedTopics)
      ? req.body.alreadyAddressedTopics
      : [];
    const alreadyAddressedTopics: string[] = rawAddressed
      .slice(0, 30)
      .map((t: unknown) => sanitizeTextInput(t, 200))
      .filter(Boolean);

    if (!noteText.trim() && !snapshotJson) {
      return res.status(400).json({ error: 'Clinical note or session snapshot is required.' });
    }

    const systemInstruction = `You are a strict Dental Board Medico-Legal Auditor & Insurance Defense Specialist ("The Lawyer") reviewing a queued clinical chart BEFORE the attending dentist (${provider}) signs off.

YOUR SOLE MISSION: Find genuine clinical, medico-legal, and insurance-defense holes so the dentist can patch them in 1-click and make the note 100% watertight.

NON-NEGOTIABLE RULES:
1. ZERO HALLUCINATION: Never invent facts. Only judge what is explicitly present in the structured Assistant clicks (sessionSnapshot) and draft noteText.
2. NEVER ASK TWICE OR NAG ON COVERED TOPICS: Cross-check noteText, sessionSnapshot.baseline, AND ALREADY ADDRESSED BY DOCTOR FIRST.
   - If a topic appears in ALREADY ADDRESSED BY DOCTOR, DO NOT ask it again or reword the same question.
   - If noteText already documents an element clearly (including injection site, clinical reasoning, caries depth, consent/PARQ, NKDA/drug allergies, suture type, or post-op instructions), DO NOT flag it again.
   - If sessionSnapshot.baseline.informedConsentSigned is true OR noteText already mentions "Informed Consent" or "PARQ", NEVER flag or ask about Informed Consent.
   - If sessionSnapshot.baseline.nkdaConfirmed is true OR sessionSnapshot.baseline.alerts.penicillinAllergy is true OR sessionSnapshot.baseline.otherDrugAllergy is non-empty OR noteText mentions "NKDA" or "Drug Allergies", NEVER flag or ask about Drug Allergies.
   - NEVER suggest or ask to add CDT billing codes (D0120–D9999) to the clinical note; the front desk tags billing codes separately outside clinical notes.
   - If no genuine medico-legal gaps remain, return "gaps": [] and score >= 90 rather than forcing repeat or nitpicky questions.
3. PROCEDURE & ANESTHESIA RELEVANCE FILTER:
   - NEVER ask about anesthetic injection site if local anesthesia was not administered or was declined.
   - NEVER flag missing BP/vitals if sessionSnapshot.baseline.bpNotRequired is true or noteText states blood pressure was not obtained/deferred for a non-invasive, consult-only, or patient-declined visit.
   - NEVER ask about sutures unless the chart involves extraction, socket/bone grafting, periodontal surgery, or implant surgical placement.
   - Trust noteText as the Doctor's authoritative chart if it differs from older assistant sessionSnapshot.
4. RADIOLOGY-VS-TX-PLAN CROSS-CHECK: ONLY populate "consistencyWarnings" if noteText itself describes untreated decay, PARL, fracture, or pathology that is missing from the treatment/follow-up plan.
5. QUANTITATIVE 100-POINT RUBRIC:
   - diagnostics (0-25 pts): Chief complaint, radiographic interpretation, clinical findings/reasoning/caries depth/pulpal or periodontal status.
   - consent (0-20 pts): Medical history/vitals/allergy clearance, procedure-specific informed consent (RBA + relevant clinical risks).
   - procedure (0-35 pts): Tooth/surfaces, anesthesia pharmacology & route (when used), isolation, technique/materials, matrix/contacts/occlusion/hemostasis/margins/sutures (when applicable).
   - postOp (0-20 pts): Specific post-op instructions, prognosis/complications (or explicit "no complications"), follow-up/RTC plan.
   defensibilityScore = diagnostics + consent + procedure + postOp.
6. ACTIONABLE 1-CLICK QUICK-PICKS: Return 0 to 5 genuinely missing gaps (critical first, then recommended, then polish). Every gap MUST include 3 to 5 realistic, concise clinical quickPicks that a dentist can tap in 1 click. Keep questions under 14 words.
7. ZERO PHI: Never include or ask for patient names, DOBs, phone numbers, or SSNs.`;

    const addressedBlock =
      alreadyAddressedTopics.length > 0
        ? `\n\nALREADY ADDRESSED OR MARKED N/A BY DOCTOR (DO NOT ASK ABOUT THESE AGAIN):\n${alreadyAddressedTopics
            .map((t, i) => `${i + 1}. ${t}`)
            .join('\n')}`
        : '';

    const prompt = `DRAFT CLINICAL NOTE:\n${noteText || '(none)'}\n\nSTRUCTURED ASSISTANT CLICKS (sessionSnapshot JSON):\n${snapshotJson || '(none)'}${addressedBlock}\n\nAudit this chart strictly against the 100-point rubric and return structured JSON.`;

    const parsed = await generateStructuredJson<{
      defensibilityScore: number;
      verdictSummary: string;
      pillarScores: {
        diagnostics: number;
        consent: number;
        procedure: number;
        postOp: number;
      };
      gaps: Array<{
        id: string;
        pillar: 'diagnostics' | 'consent' | 'procedure' | 'postOp';
        severity: 'critical' | 'recommended' | 'polish';
        title: string;
        whyItMatters: string;
        question: string;
        quickPicks: string[];
        allowMulti: boolean;
      }>;
      consistencyWarnings: string[];
      alreadyStrong: string[];
    }>(
      ai,
      prompt,
      {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            defensibilityScore: { type: Type.NUMBER },
            verdictSummary: { type: Type.STRING },
            pillarScores: {
              type: Type.OBJECT,
              properties: {
                diagnostics: { type: Type.NUMBER },
                consent: { type: Type.NUMBER },
                procedure: { type: Type.NUMBER },
                postOp: { type: Type.NUMBER },
              },
              required: ['diagnostics', 'consent', 'procedure', 'postOp'],
            },
            gaps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  pillar: { type: Type.STRING },
                  severity: { type: Type.STRING },
                  title: { type: Type.STRING },
                  whyItMatters: { type: Type.STRING },
                  question: { type: Type.STRING },
                  quickPicks: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  allowMulti: { type: Type.BOOLEAN },
                },
                required: [
                  'id',
                  'pillar',
                  'severity',
                  'title',
                  'whyItMatters',
                  'question',
                  'quickPicks',
                  'allowMulti',
                ],
              },
            },
            consistencyWarnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            alreadyStrong: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'defensibilityScore',
            'verdictSummary',
            'pillarScores',
            'gaps',
            'consistencyWarnings',
            'alreadyStrong',
          ],
        },
      },
      (p) =>
        typeof p.defensibilityScore === 'number' &&
        typeof p.verdictSummary === 'string' &&
        Array.isArray(p.gaps),
      ThinkingLevel.LOW,
      DR_REVIEW_GEMINI_MODEL
    );

    return res.json(parsed);
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/doctor-audit',
      'Failed to run Medico-Legal Gap Audit with Gemini.'
    );
  }
});

app.post('/api/gemini/doctor-compile', async (req, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }
    const noteText = sanitizeTextInput(req.body?.noteText, 16000);
    const doctorAddendum = sanitizeTextInput(req.body?.doctorAddendum, 3000);
    const provider = sanitizeTextInput(req.body?.provider, 160) || 'Dr. [Primary]';
    const assistantSignature = sanitizeTextInput(req.body?.assistantSignature, 160);
    const snapshotJson = sanitizeSessionSnapshotForAi(req.body?.sessionSnapshot);

    const rawResolved = Array.isArray(req.body?.resolvedGaps) ? req.body.resolvedGaps : [];
    const resolvedGaps: Array<{ title: string; question: string; answer: string }> = rawResolved
      .slice(0, 20)
      .map((g: Record<string, unknown>) => ({
        title: sanitizeTextInput(g?.title, 120),
        question: sanitizeTextInput(g?.question, 200),
        answer: sanitizeTextInput(g?.answer, 600),
      }));

    const requestedIndex =
      typeof req.body?.styleIndex === 'number' && Number.isFinite(req.body.styleIndex)
        ? Math.abs(Math.floor(req.body.styleIndex)) % CLINICAL_VARIATION_STYLES.length
        : Math.floor(Math.random() * CLINICAL_VARIATION_STYLES.length);
    const selectedStyle = CLINICAL_VARIATION_STYLES[requestedIndex];

    const systemInstruction = `You are a seasoned private-practice general dentist writing a watertight, board-defensible clinical progress note directly for a Practice Management Software (PMS) chart.

WRITING STYLE (${selectedStyle.name}):
${selectedStyle.instruction}

STRICT CLINICAL & FORMATTING RULES:
1. ZERO HALLUCINATION & DOCTOR IS SOURCE OF TRUTH: Document ONLY facts explicitly present in the base draft, active structured assistant clicks (sessionSnapshot), Doctor's resolved gap answers, and Doctor's addendum. Never invent anesthesia carpules, pre-medications, consent discussions, findings, materials, or post-op outcomes not provided. If BASE DRAFT NOTE differs from sessionSnapshot, ALWAYS trust BASE DRAFT NOTE and never revert the Doctor's edits.
2. COHESIVE SEASONED-DENTIST PROSE: Do NOT output robotic bullet-point fragments or stitched-together template lines. Weave every clinical detail smoothly into natural, authoritative prose organized under clean ALL-CAPS plain-text section headers (e.g., CHIEF COMPLAINT & DIAGNOSTICS, MEDICAL HISTORY & CONSENT, ANESTHESIA, PROCEDURE & MATERIALS, POST-OP & FOLLOW-UP).
3. PMS-READY PLAIN TEXT: Never use Markdown asterisks (**bold**), hashes (#), or backticks. Use clean plain text with blank lines between sections so 1-click Copy to Clipboard pastes cleanly into Open Dental, Dentrix, or Eaglesoft.
4. PRESERVE EXACT QUANTITIES & BRANDS (NO CDT CODES): Keep every tooth number (#1-32 / A-T), surface (MO/DO/MOD/etc.), exact anesthetic type/concentration/vasoconstrictor/volume/mg/route, supply brand, and Rx detail verbatim. NEVER include CDT billing codes (D0120–D9999) anywhere in the compiled clinical note.
5. SEPARATE DIAGNOSIS FROM MATERIALS: Keep clinical diagnosis and caries depth cleanly grouped with diagnostic/restorative clinical justification, and keep restorative composite brand and tooth shade cleanly grouped with restorative materials/lab details — never jam Shade onto the Diagnosis line.
6. SINGLE X-RAY & CHIEF COMPLAINT RULE: Mention radiographs and the Chief Complaint cleanly once without duplicating them across baseline and exam sections.
7. MANDATORY FOOTER: End the note with a clean plain-text signature line WITHOUT any room or operatory number:
   Provider: ${provider}${assistantSignature ? ` | Assistant: ${assistantSignature}` : ''}
8. ZERO PHI: Never include patient names, DOBs, phone numbers, or SSNs.
9. FINAL SAFETY CHECK: Return any still-missing critical medico-legal items in "remainingWarnings" (empty array if watertight; never warn about missing CDT codes).`;

    const resolvedBlock =
      resolvedGaps.length > 0
        ? resolvedGaps
            .map((g, idx) => `${idx + 1}. [${g.title}] ${g.question} => ${g.answer}`)
            .join('\n')
        : '(none)';

    const prompt = `BASE DRAFT NOTE:\n${noteText || '(none)'}\n\nSTRUCTURED ASSISTANT CLICKS (sessionSnapshot):\n${snapshotJson || '(none)'}\n\nDOCTOR'S RESOLVED GAP ANSWERS:\n${resolvedBlock}\n\nDOCTOR'S ADDITIONAL NOTES / ADDENDUM:\n${doctorAddendum || '(none)'}\n\nSynthesize the final watertight, PMS-ready clinical note now.`;

    const parsed = await generateStructuredJson<{
      compiledNote: string;
      remainingWarnings: string[];
    }>(
      ai,
      prompt,
      {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            compiledNote: { type: Type.STRING },
            remainingWarnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['compiledNote', 'remainingWarnings'],
        },
      },
      (p) => typeof p.compiledNote === 'string' && p.compiledNote.trim().length > 40,
      ThinkingLevel.LOW,
      DR_REVIEW_GEMINI_MODEL
    );

    return res.json({
      compiledNote: stripCdtCodesFromClinicalNote(parsed.compiledNote.trim()),
      styleName: selectedStyle.name,
      styleIndex: requestedIndex,
      remainingWarnings: Array.isArray(parsed.remainingWarnings) ? parsed.remainingWarnings : [],
    });
  } catch (err) {
    return sendGeminiError(
      res,
      err,
      '/api/gemini/doctor-compile',
      'Failed to compile clinical narrative with Gemini.'
    );
  }
});

const NTFY_TOPIC_RE = /^[a-zA-Z0-9_-]{6,64}$/;

app.use('/api/reminders', (req, res, next) => {
  if (!checkRateLimit(ntfyRateHits, getClientIp(req), NTFY_RATE_LIMIT_MAX_REQUESTS, RATE_LIMIT_WINDOW_MS)) {
    return res.status(429).json({
      error: 'Too many reminder pushes sent. Please wait a minute and retry.',
    });
  }
  return next();
});

app.post('/api/reminders/ntfy', async (req, res) => {
  try {
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'ChartProof Dr Review';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!NTFY_TOPIC_RE.test(topic)) {
      return res.status(400).json({
        error: 'Topic must be 6–64 letters, numbers, hyphens, or underscores.',
      });
    }
    if (!message) {
      return res.status(400).json({ error: 'Reminder message is required.' });
    }

    const safeTitle = redactPhiText(title).slice(0, 100);
    const safeMessage = redactPhiText(message).slice(0, 280);
    const clickUrl =
      typeof process.env.APP_URL === 'string' && /^https?:\/\//.test(process.env.APP_URL)
        ? process.env.APP_URL
        : undefined;

    const headers: Record<string, string> = {
      Title: safeTitle || 'ChartProof Dr Review',
      Priority: '3',
      Tags: 'clipboard',
    };
    if (clickUrl) {
      headers.Click = clickUrl;
    }

    const upstream = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers,
      body: safeMessage,
    });

    if (!upstream.ok) {
      return res.status(502).json({ error: 'Could not reach ntfy push service.' });
    }

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to send reminder notification.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ChartProof server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
