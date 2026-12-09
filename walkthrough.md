# Security Summary

**Reviewed Files**: 19
**Issues Resolved**: 12

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Rate Limiter IP Spoofing & Push Flood Protection | `server.ts` | 77–119, 1679–1686 | The `/api/gemini` rate limiter read raw client-supplied `x-forwarded-for` headers ahead of Express's trusted `req.ip`, allowing callers to spoof headers to bypass the 40 req/min limit; `/api/reminders/ntfy` also had no rate limit. | Medium | Fixed | Replaced raw header parsing with `getClientIp(req)` backed by Express `req.ip` (`trust proxy = 1`) and added a dedicated 15 req/min sliding-window limiter on `/api/reminders`. |
| Incomplete Multimodal Image Validation on Audit Route | `server.ts` | 1210–1236 | Unlike `/api/gemini/partner-analyze`, `/api/gemini/professor-review` silently ignored invalid `imageMimeType` values and forwarded raw `imageBase64` strings without strict base64 format checks. | High | Fixed | Enforced explicit MIME allowlisting (`image/png`, `image/jpeg`, `image/webp`, `image/gif` -> HTTP `400`), base64 payload character validation, and the 5 MB payload ceiling (`413`) before constructing Gemini parts. |
| Unsanitized JSON Import Object Spreading | `src/components/SupplyClosetModal.tsx` | 189–340 | Importing a clinic setup JSON file spread arbitrary object keys from `supplyCloset`, `supplyOptions`, `rxLibrary`, and `visitMacros` directly into clinic state without key allowlists or bounds checks. | Medium | Fixed | Rewrote `handleImportClinicSetup` to reject arrays/non-objects, enforce strict property allowlists (`SUPPLY_SCALAR_KEYS`, `ALLOWED_SUPPLY_OPTION_KEYS`, `ALLOWED_MACRO_CATEGORIES`, `ALLOWED_ANESTHETICS`), cap array sizes/string lengths, and strip untrusted keys. |
| ADA/AHA Hypertension & Vasoconstrictor Threshold Mismatch | `src/utils/noteGenerator.ts` / `server.ts` | 262–288 / 1229 | Deterministic safety checks (`evaluateAnesthesiaSafety`) and AI audit prompts flagged the `0.04 mg` cardiac epinephrine limit at `>=140/90` instead of `>=160/100` (ADA/AHA Stage 2 cardiac threshold), disagreeing with chairside UI guidance. | Medium | Fixed | Unified the `0.04 mg` (40 mcg) cardiac/hypertensive epinephrine ceiling across `noteGenerator.ts`, `server.ts`, and `PatientBaselineCard.tsx` to trigger at confirmed BP `>=160/100` or documented cardiac/hypertension history, and `>=180/120` deferral. |
| Exam Treatment Plan Audit False Negative | `src/utils/noteGenerator.ts` | 2779–2787 | `auditQueueNoteDeterministically` treated any documented informed consent or generic dismissal phrasing (`Post-Op & Dismissal`) as a complete treatment plan, skipping missing-plan prompts on incomplete exam notes. | Low | Fixed | Separated consent verification from definitive plan/recall checks (`hasResolvedNv` and exam-specific plan/recall/follow-up terms) so incomplete exams reliably prompt for a definitive plan. |
| Patient Privacy & AI Data Minimization | `server.ts` / `src/utils/phiGuard.ts` | 118–150 / 38 | User-entered clinical notes, shorthand Rx text, and chat prompts needed consistent server-side scrubbing for patient identifiers (names, DOBs, SSNs, phone numbers, emails, or chart IDs). | High | Fixed | Created `src/utils/phiGuard.ts` (`detectPhiTypes` and `redactPhiText`) and applied `sanitizeTextInput`, `sanitizeCapturedItems`, `sanitizeAnswerItems`, and `sanitizeSessionSnapshotForAi` across all Gemini endpoints plus live UI Scrub PHI warnings. |
| Unrestricted Image Upload Validation (Partner Chat) | `server.ts` / `src/components/ClinicalPartnerWorkspace.tsx` | 831–854 / 694 | Multimodal chat analysis previously lacked strict MIME allowlisting, base64 character checks, or size bounds on pasted radiographs/photos. | High | Fixed | Enforced raster MIME allowlisting, base64 format checks, and a 5 MB upload ceiling on both client file selection and `/api/gemini/partner-analyze`. |
| Express Defensive Headers & Request Limits | `server.ts` | 67–76 | Express left `X-Powered-By` enabled, lacked defensive HTTP headers, and had no request throttling. | Medium | Fixed | Disabled `x-powered-by`, added iframe-safe defensive headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`), and added sliding-window IP rate limiting. |
| Doctor Admin Default PIN Hint Exposure | `src/components/DoctorPinModal.tsx` | 28–32, 97–101 | The modal displayed the `Default PIN: 1234` hint even after a practice changed its Doctor PIN, and retained typed digits if dismissed. | Medium | Fixed | Restricted the default hint to display only when `expectedPin === '1234'`, and added `handleClose` to wipe `pin` and `error` state on close. |
| Shared-Operatory Draft Leakage on User Lock | `src/App.tsx` | 1352–1359 | Clicking `Switch User` locked the clinic gate without clearing an active `Dr. Queue` edit draft (`editingQueueItemId`, `queueEditDraft`). | Medium | Fixed | Updated `onLockClinic` to reset `isDoctorAdmin`, `editingQueueItemId`, `queueEditDraft`, and `showGuidedDraft` immediately upon locking. |
| Clinical Guardrail Copy-Lock on Advisory Warnings | `src/utils/noteGenerator.ts` | 1059 | Non-blocking clinical advisories (hypertension repeat-BP advisory, cardiac epinephrine warnings) previously prevented copying the generated note. | Medium | Fixed | Separated blocking requirements (`severity: 'blocking'`) from non-blocking clinical safety advisories so copying stays unblocked while warnings stay visible. |
| Unbounded Vitals & Anesthetic Dose Validation | `src/utils/noteGenerator.ts` / `src/components/PatientBaselineCard.tsx` | 210–291 / 440–610 | Vitals and nitrous duration lacked numeric bounds checks, and cumulative anesthetic/epinephrine carpules lacked MRD alerts. | Medium | Fixed | Added digit-only input sanitization, physiologic vitals bounds checks, and `evaluateAnesthesiaSafety` MRD/epinephrine advisories. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `process.env.GEMINI_API_KEY` is read strictly on the server inside `getGeminiClient()` and never serialized to browser bundles or client responses. |
| Cloud Workspace Access Control | `firestore.rules` | Default-deny catch-all rule (`allow read, write: if false`), verified email requirement, clinic membership/role checks (`isClinicMember`, `isClinicAdmin`), and strict field/type/size validation across `clinics`, `settings`, `queue`, `members`, and `invites`. |
| Output Rendering | `src/components/*.tsx` | All generated notes, chat responses, and queue items render strictly via safe React JSX text nodes with zero raw HTML injection or popup APIs. |
| Third-Party Dependencies | `package.json` | Audited production dependencies (`npm audit --omit=dev`). Transitive `@grpc/grpc-js` advisories inside `firebase` apply only to Node gRPC transports (ChartProof runs Firestore strictly in the browser over HTTPS); dev-only `esbuild` advisory applies solely to Windows local dev servers. |
| Clinic Access & Cloud Sync Protection | `src/components/ClinicAccessGate.tsx` / `src/App.tsx` | Operatories stay fast with local-first PIN switching while Cloud Sync requires Google sign-in, and in-flight local edits (`recordQueueLocalProtection`) guard queued charts against stale real-time snapshot overwrites. |

## PoC Verification

### 1. Rate Limiter IP Spoofing Prevention (`server.ts`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Rate Limit Bypass via Unvalidated Proxy Header |
| Impact | Medium |
| Affected File | `server.ts:77-119, 1679-1686` |
| Test Scenario | Sending repeated `POST /api/gemini/doctor-audit` or `POST /api/reminders/ntfy` requests while rotating forged `X-Forwarded-For` headers |

#### How It Was Fixed
Removed direct inspection of `req.headers['x-forwarded-for']` in the rate-limiting middleware and centralized rate checks through `getClientIp(req)` (which reads Express's trusted `req.ip` configured with `trust proxy = 1`) and applied throttling to both `/api/gemini` (40 req/min) and `/api/reminders` (15 req/min).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller submits `POST /api/gemini/doctor-audit` with forged header `X-Forwarded-For: 203.0.113.99`. | Request enters `/api/gemini` middleware at `server.ts:109` |
| 2 | `getClientIp(req)` (`server.ts:80-83`) ignores arbitrary client-supplied forwarded headers and uses Express's `req.ip` resolved against the single trusted reverse proxy hop. | All requests from that workstation map to the same normalized IP key |
| 3 | Once hits exceed 40 within 60 seconds (or 15/min on `/api/reminders`), `checkRateLimit` returns `false`. | **Handled Safely** — responds with HTTP `429` regardless of rotated headers |

#### Conclusion
**Fix Verified** — Rotating `X-Forwarded-For` headers no longer resets rate-limit buckets, and notification pushes are throttled cleanly per workstation.

---

### 2. Multimodal Audit Image Validation (`server.ts`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing File Type & Payload Format Enforcement on AI Vision Route |
| Impact | High |
| Affected File | `server.ts:1210-1290` |
| Test Scenario | `POST /api/gemini/professor-review` with `imageMimeType: "image/svg+xml"` or non-base64 payload in `imageBase64` |

#### How It Was Fixed
`/api/gemini/professor-review` now validates any supplied `imageBase64` payload against `ALLOWED_IMAGE_MIMES`, checks the 5 MB length cap (`MAX_IMAGE_BASE64_CHARS`), strips optional data-URL headers, and enforces base64 alphabet matching before calling Gemini.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/gemini/professor-review` receives non-empty `imageBase64` and `imageMimeType: "image/svg+xml"`. | Enters image validation block (`server.ts:1210-1236`) |
| 2 | `ALLOWED_IMAGE_MIMES.has(requestedMime)` evaluates to `false`. | Rejects immediately with HTTP `400` (`Unsupported image format...`) |
| 3 | For valid MIME types with corrupted characters (e.g., `<script>` in `imageBase64`), `/^[A-Za-z0-9+/]+=*$/.test(normalized)` fails. | **Handled Safely** — rejects with HTTP `400` (`Invalid base64 image payload.`) |

#### Conclusion
**Fix Verified** — Scriptable MIME types, malformed base64 payloads, and oversized (>5 MB) uploads are blocked at the API boundary before invoking Gemini.

---

### 3. Hardened Clinic Setup JSON Import (`src/components/SupplyClosetModal.tsx`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated JSON Object Spread into Application Settings |
| Impact | Medium |
| Affected File | `src/components/SupplyClosetModal.tsx:189-340` |
| Test Scenario | Uploading a crafted `.json` file containing unexpected keys, nested `__proto__` keys, invalid macro categories, or oversized strings |

#### How It Was Fixed
`handleImportClinicSetup` validates that parsed JSON is a non-array plain object, filters every nested property through explicit constant key allowlists (`SUPPLY_SCALAR_KEYS`, `ALLOWED_SUPPLY_OPTION_KEYS`, `ALLOWED_MACRO_CATEGORIES`, `ALLOWED_ANESTHETICS`), enforces string length and list count bounds, and constructs clean typed objects rather than spreading raw parsed input.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User selects a JSON file containing `{ "supplyCloset": { "__proto__": { "polluted": true }, "composite": "3M Filtek Supreme" }, "visitMacros": [{ "id": "m1", "category": "unknown" }] }`. | Parsed at `SupplyClosetModal.tsx:191` |
| 2 | Supply fields loop strictly over `SUPPLY_SCALAR_KEYS` (`SupplyClosetModal.tsx:338-346`) using `Object.prototype.hasOwnProperty.call`. | Unknown or prototype keys are completely ignored |
| 3 | `mergedMacros` checks `ALLOWED_MACRO_CATEGORIES.has(category)` (`SupplyClosetModal.tsx:314`). | **Handled Safely** — invalid macro category entry is dropped (`[]`), while valid `composite` string is trimmed and bounded |

#### Conclusion
**Fix Verified** — Arbitrary keys, prototype properties, and malformed records inside imported setup backups cannot enter `ClinicSettings` state.

---

### 4. Automatic Zero-PHI Redaction & ADA/AHA Guideline Alignment

#### Summary
| Field | Value |
|---|---|
| Issue Type | Patient Identifier Scrubbing & Clinical Guideline Consistency |
| Impact | High |
| Affected File | `src/utils/phiGuard.ts:21-46`, `src/utils/noteGenerator.ts:262-288`, `server.ts:118-150, 1229` |
| Test Scenario | Clinical prompt with PHI (`Pt Name: Jane Doe DOB 05/11/1988`) and dental scenario with BP `152/94` vs `166/102` and `3` carpules `4% Septocaine 1:100k` |

#### How It Was Fixed
All text, snapshot, and chat inputs pass through `redactPhiText` (`phiGuard.ts`) before entering Gemini prompts. Simultaneously, `noteGenerator.ts` and `server.ts` were aligned to ADA/AHA dental thresholds so the `0.04 mg` cardiac epinephrine cap triggers consistently at confirmed Stage 2 BP (`>=160/100`) or active cardiac/hypertension history, and `>=180/120` flags elective deferral.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `sanitizeTextInput` and `sanitizeSessionSnapshotForAi` (`server.ts:118-150, 1409-1425`) run `redactPhiText` on text and serialized snapshot fields. | Patient names, DOBs, MRNs, SSNs, phones, and emails become `[REDACTED]` |
| 2 | `evaluateAnesthesiaSafety(session)` checks `isStage2CardiacBp` (`>=160/100`) at `noteGenerator.ts:264`. | `152/94` does not falsely trigger the cardiac epi ceiling warning unless cardiac/HTN history is flagged |
| 3 | With BP `166/102` and `3` carpules `1:100k` (`51 mcg`), `isStage2CardiacBp && metrics.totalEpiMg > 0.04` triggers `mrd-epi-cardiac`. | **Handled Safely** — matches `PatientBaselineCard.tsx` banner and AI audit thresholds |

#### Conclusion
**Fix Verified** — Identifiers are scrubbed prior to external model calls, and chairside UI, deterministic guardrails, and AI audits enforce identical ADA/AHA hypertension thresholds.
