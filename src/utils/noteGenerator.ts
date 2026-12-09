import { ANESTHETIC_CATALOG, DEFAULT_RX_LIBRARY, PROCEDURE_CATEGORIES } from '../data/defaults';
import { stripCdtCodesFromClinicalNote } from './phiGuard';
import type {
  AdditionalAnestheticEntry,
  AnestheticKey,
  ClinicSettings,
  DeliveriesGuardsData,
  DirectRestorativeData,
  DrExamAddendumData,
  DrQueueItem,
  EndodonticsData,
  ExamToothTestRow,
  ExamsData,
  GuardrailIssue,
  GuardrailResult,
  GuidedCategoryQuestion,
  ImplantsData,
  LocalAnesthesiaState,
  OperatorySession,
  ProfessorAnnotation,
  RemovableData,
  RxPreset,
  SurgicalGraftingData,
  SurfaceCode,
  WhiteningData,
} from '../types/clinical';

export const PMP_COUNSELING_TEXT =
  "PMP checked: Yes. Discussed with patient that they are receiving a pain medication is a controlled substance with a potential to cause addiction. Stressed to patient to only take IF needed and ONLY as directed. Suggested patient take ibuprofen and tylenol first and if pain is not tolerable take the pain medicine as Rx'd. Any excess is to be returned following the DEA regulations (pharmacy give back day or mail back program).";

const CONTROLLED_MED_NAME_RE =
  /percocet|oxycodone|hydrocodone|vicodin|norco|codeine|tramadol|morphine|tylenol\s*#?3/i;

export function isControlledRxPreset(
  rx: Pick<RxPreset, 'shortLabel' | 'medication' | 'isControlled'>
): boolean {
  return (
    Boolean(rx.isControlled) ||
    CONTROLLED_MED_NAME_RE.test(`${rx.shortLabel} ${rx.medication}`)
  );
}

export interface AdditionalAnestheticMetric {
  id: string;
  anesthetic: AnestheticKey;
  carpules: number;
  ml: number;
  mg: number;
  epiMg: number;
  epiMcg: number;
  sides: string[];
  routes: LocalAnesthesiaState['routes'];
}

export interface AnestheticCalculation {
  primaryMg: number;
  primaryEpiMg: number;
  primaryEpiMcg: number;
  secondaryMg: number;
  secondaryEpiMg: number;
  secondaryEpiMcg: number;
  additionalMetrics: AdditionalAnestheticMetric[];
  totalCarpules: number;
  totalMl: number;
  totalMg: number;
  totalEpiMg: number;
  totalEpiMcg: number;
  hasAnyEpi: boolean;
}

export function getAdditionalAnesthetics(
  anesthesia: LocalAnesthesiaState
): AdditionalAnestheticEntry[] {
  if (Array.isArray(anesthesia.additionalAnesthetics)) {
    return anesthesia.additionalAnesthetics;
  }
  if (anesthesia.secondaryEnabled) {
    return [
      {
        id: 'legacy-secondary',
        anesthetic: anesthesia.secondaryAnesthetic,
        carpules: anesthesia.secondaryCarpules,
        sides: anesthesia.secondarySides ?? [],
        routes: anesthesia.secondaryRoutes ?? [],
      },
    ];
  }
  return [];
}

export function calculateAnesthesiaMetrics(session: OperatorySession): AnestheticCalculation {
  const { anesthesia } = session;
  const active = anesthesia.enabled && !anesthesia.declinedAnesthesia;
  const primarySpec =
    ANESTHETIC_CATALOG[anesthesia.primaryAnesthetic] ??
    ANESTHETIC_CATALOG['4% Septocaine 1:100k'];

  const primaryMg = active
    ? Number((anesthesia.primaryCarpules * primarySpec.mgPerCarpule).toFixed(2))
    : 0;
  const primaryEpiMg = active
    ? Number((anesthesia.primaryCarpules * primarySpec.epiMgPerCarpule).toFixed(5))
    : 0;
  const primaryEpiMcg = Number((primaryEpiMg * 1000).toFixed(2));

  const extras = active ? getAdditionalAnesthetics(anesthesia) : [];
  const additionalMetrics: AdditionalAnestheticMetric[] = extras.map((entry) => {
    const spec =
      ANESTHETIC_CATALOG[entry.anesthetic] ?? ANESTHETIC_CATALOG['2% Lidocaine 1:100k'];
    const mg = Number((entry.carpules * spec.mgPerCarpule).toFixed(2));
    const epiMg = Number((entry.carpules * spec.epiMgPerCarpule).toFixed(5));
    const epiMcg = Number((epiMg * 1000).toFixed(2));
    const ml = Number((entry.carpules * 1.7).toFixed(2));
    return {
      id: entry.id,
      anesthetic: entry.anesthetic,
      carpules: entry.carpules,
      ml,
      mg,
      epiMg,
      epiMcg,
      sides: entry.sides ?? [],
      routes: entry.routes ?? [],
    };
  });

  const secondaryMg = additionalMetrics[0]?.mg ?? 0;
  const secondaryEpiMg = additionalMetrics[0]?.epiMg ?? 0;
  const secondaryEpiMcg = additionalMetrics[0]?.epiMcg ?? 0;

  const totalCarpules = active
    ? Number(
        (
          anesthesia.primaryCarpules +
          additionalMetrics.reduce((sum, m) => sum + m.carpules, 0)
        ).toFixed(2)
      )
    : 0;
  const totalMl = Number((totalCarpules * 1.7).toFixed(2));
  const totalMg = Number(
    (primaryMg + additionalMetrics.reduce((sum, m) => sum + m.mg, 0)).toFixed(2)
  );
  const totalEpiMg = Number(
    (primaryEpiMg + additionalMetrics.reduce((sum, m) => sum + m.epiMg, 0)).toFixed(5)
  );
  const totalEpiMcg = Number((totalEpiMg * 1000).toFixed(2));
  const hasAnyEpi =
    active &&
    (primarySpec.hasEpi ||
      additionalMetrics.some((m) => ANESTHETIC_CATALOG[m.anesthetic]?.hasEpi));

  return {
    primaryMg,
    primaryEpiMg,
    primaryEpiMcg,
    secondaryMg,
    secondaryEpiMg,
    secondaryEpiMcg,
    additionalMetrics,
    totalCarpules,
    totalMl,
    totalMg,
    totalEpiMg,
    totalEpiMcg,
    hasAnyEpi,
  };
}

function getEffectiveBloodPressure(session: OperatorySession): {
  sys: number | null;
  dia: number | null;
} {
  if (session.baseline.bpNotRequired) return { sys: null, dia: null };
  if (session.baseline.bpRecheckEnabled) {
    const rSys = Number(session.baseline.recheckSystolic ?? '');
    const rDia = Number(session.baseline.recheckDiastolic ?? '');
    if (
      Boolean((session.baseline.recheckSystolic ?? '').trim()) &&
      Boolean((session.baseline.recheckDiastolic ?? '').trim()) &&
      !Number.isNaN(rSys) &&
      !Number.isNaN(rDia)
    ) {
      return { sys: rSys, dia: rDia };
    }
  }
  const sys = Number(session.baseline.systolic);
  const dia = Number(session.baseline.diastolic);
  if (
    Boolean(session.baseline.systolic.trim()) &&
    Boolean(session.baseline.diastolic.trim()) &&
    !Number.isNaN(sys) &&
    !Number.isNaN(dia)
  ) {
    return { sys, dia };
  }
  return { sys: null, dia: null };
}

export function evaluateAnesthesiaSafety(session: OperatorySession): GuardrailIssue[] {
  const { anesthesia } = session;
  if (!anesthesia.enabled || anesthesia.declinedAnesthesia) return [];

  const issues: GuardrailIssue[] = [];
  const metrics = calculateAnesthesiaMetrics(session);

  const mgByAgent: Record<AnestheticKey, number> = {
    '4% Septocaine 1:100k': 0,
    '2% Lidocaine 1:100k': 0,
    '3% Carbocaine Plain': 0,
    '0.5% Marcaine 1:200k': 0,
  };

  mgByAgent[anesthesia.primaryAnesthetic] =
    (mgByAgent[anesthesia.primaryAnesthetic] ?? 0) + metrics.primaryMg;
  metrics.additionalMetrics.forEach((m) => {
    mgByAgent[m.anesthetic] = (mgByAgent[m.anesthetic] ?? 0) + m.mg;
  });

  if (mgByAgent['4% Septocaine 1:100k'] > 500) {
    issues.push({
      id: 'mrd-articaine',
      label: `4% Septocaine total (${mgByAgent['4% Septocaine 1:100k']} mg) exceeds 500 mg adult MRD (7.0 mg/kg)`,
      severity: 'warning',
    });
  }
  if (mgByAgent['2% Lidocaine 1:100k'] > 500) {
    issues.push({
      id: 'mrd-lidocaine',
      label: `2% Lidocaine w/ epi total (${mgByAgent['2% Lidocaine 1:100k']} mg) exceeds 500 mg adult MRD (7.0 mg/kg)`,
      severity: 'warning',
    });
  }
  if (mgByAgent['3% Carbocaine Plain'] > 400) {
    issues.push({
      id: 'mrd-mepivacaine',
      label: `3% Carbocaine total (${mgByAgent['3% Carbocaine Plain']} mg) exceeds 400 mg adult MRD (6.6 mg/kg)`,
      severity: 'warning',
    });
  }
  if (mgByAgent['0.5% Marcaine 1:200k'] > 90) {
    issues.push({
      id: 'mrd-bupivacaine',
      label: `0.5% Marcaine total (${mgByAgent['0.5% Marcaine 1:200k']} mg) exceeds 90 mg adult MRD (1.3 mg/kg)`,
      severity: 'warning',
    });
  }

  const agentsUsedCount = Object.values(mgByAgent).filter((v) => v > 0).length;
  const cumulativeMrdFraction =
    mgByAgent['4% Septocaine 1:100k'] / 500 +
    mgByAgent['2% Lidocaine 1:100k'] / 500 +
    mgByAgent['3% Carbocaine Plain'] / 400 +
    mgByAgent['0.5% Marcaine 1:200k'] / 90;
  if (agentsUsedCount >= 2 && cumulativeMrdFraction > 1.0) {
    issues.push({
      id: 'mrd-combined-amides',
      label: `Combined local anesthetics reach ${Math.round(cumulativeMrdFraction * 100)}% of adult MRD ceiling (>100%)`,
      severity: 'warning',
    });
  }

  const { sys, dia } = getEffectiveBloodPressure(session);
  const isCrisisBp = (sys !== null && sys >= 180) || (dia !== null && dia >= 120);
  const isStage2CardiacBp = (sys !== null && sys >= 160) || (dia !== null && dia >= 100);
  const hasCardiacOrHtnHx =
    /\b(htn|hypertension|high bp|cardiac|heart|arrhythmia|angina|cad|mi\b|stent|beta.?blocker)\b/i.test(
      session.baseline.medHxNote ?? ''
    );

  if (metrics.totalEpiMg > 0.2) {
    issues.push({
      id: 'mrd-epi-adult',
      label: `Epinephrine (${metrics.totalEpiMg} mg / ${metrics.totalEpiMcg} mcg) exceeds 0.2 mg (200 mcg) ADA healthy adult MRD`,
      severity: 'warning',
    });
  } else if (isCrisisBp && metrics.hasAnyEpi) {
    issues.push({
      id: 'mrd-epi-crisis-bp',
      label: `BP ${sys ?? '__'}/${dia ?? '__'} mmHg (>=180/120): ADA/AHA advises deferring elective care & avoiding epinephrine until medically stabilized`,
      severity: 'warning',
    });
  } else if ((isStage2CardiacBp || hasCardiacOrHtnHx) && metrics.totalEpiMg > 0.04) {
    issues.push({
      id: 'mrd-epi-cardiac',
      label: `Epinephrine (${metrics.totalEpiMg} mg / ${metrics.totalEpiMcg} mcg) exceeds 0.04 mg (40 mcg) ADA/AHA cardiac/hypertensive ceiling (max 2 carpules 1:100k)`,
      severity: 'warning',
    });
  }

  return issues;
}

export function seedDiagnosticTestsWithControls(
  teeth: number[],
  existing: ExamToothTestRow[] = []
): ExamToothTestRow[] {
  const targetSet = new Set(teeth);
  const candidateMap = new Map<number, boolean>(); // tooth -> isControl

  for (const t of teeth) {
    if (t >= 1 && t <= 16) {
      if (t - 1 >= 1 && !targetSet.has(t - 1) && !candidateMap.has(t - 1)) {
        candidateMap.set(t - 1, true);
      }
      candidateMap.set(t, false);
      if (t + 1 <= 16 && !targetSet.has(t + 1) && !candidateMap.has(t + 1)) {
        candidateMap.set(t + 1, true);
      }
    } else if (t >= 17 && t <= 32) {
      if (t - 1 >= 17 && !targetSet.has(t - 1) && !candidateMap.has(t - 1)) {
        candidateMap.set(t - 1, true);
      }
      candidateMap.set(t, false);
      if (t + 1 <= 32 && !targetSet.has(t + 1) && !candidateMap.has(t + 1)) {
        candidateMap.set(t + 1, true);
      }
    }
  }

  const existingLabels = new Set(
    existing.map((r) => r.toothLabel.trim().toLowerCase())
  );
  const next = [...existing];

  Array.from(candidateMap.entries())
    .sort((a, b) => a[0] - b[0])
    .forEach(([toothNum, isControl]) => {
      const label = `#${toothNum}`;
      if (!existingLabels.has(label.toLowerCase())) {
        next.push({
          id: `test-${toothNum}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          toothLabel: label,
          isControl,
          cold: 'Not Tested',
          percussion: 'Not Tested',
          palpation: 'Not Tested',
          bite: 'Not Tested',
        });
        existingLabels.add(label.toLowerCase());
      }
    });

  return next;
}

export function formatDiagnosticTestRows(rows: ExamToothTestRow[]): string[] {
  return rows
    .filter((row) => {
      const hasResult =
        row.cold !== 'Not Tested' ||
        row.percussion !== 'Not Tested' ||
        row.palpation !== 'Not Tested' ||
        row.bite !== 'Not Tested';
      return row.toothLabel.trim().length > 0 && hasResult;
    })
    .map((row) => {
      const label = row.toothLabel.trim();
      const displayLabel = row.isControl && !label.toLowerCase().includes('control')
        ? `${label} (Control)`
        : label;
      const parts: string[] = [];
      if (row.cold !== 'Not Tested') parts.push(`Cold: ${row.cold}`);
      if (row.percussion !== 'Not Tested') parts.push(`Percussion: ${row.percussion}`);
      if (row.palpation !== 'Not Tested') parts.push(`Palpation: ${row.palpation}`);
      if (row.bite !== 'Not Tested') parts.push(`Bite: ${row.bite}`);
      return `${displayLabel} [${parts.join(' | ')}]`;
    });
}


const ANTERIOR_PERMANENT_TEETH = new Set([6, 7, 8, 9, 10, 11, 22, 23, 24, 25, 26, 27]);
const ANTERIOR_PRIMARY_TEETH = new Set(['C', 'D', 'E', 'F', 'G', 'H', 'M', 'N', 'O', 'P', 'Q', 'R']);
const PREMOLAR_TEETH = new Set([4, 5, 12, 13, 20, 21, 28, 29]);

export function isAnteriorToothId(toothId: string | number): boolean {
  if (typeof toothId === 'number') return ANTERIOR_PERMANENT_TEETH.has(toothId);
  const trimmed = toothId.trim().toUpperCase();
  const num = Number(trimmed);
  if (Number.isInteger(num) && num >= 1 && num <= 32) {
    return ANTERIOR_PERMANENT_TEETH.has(num);
  }
  return ANTERIOR_PRIMARY_TEETH.has(trimmed);
}

export function formatSurfaceForTooth(
  surface: SurfaceCode,
  toothId?: string | number
): string {
  if (surface !== 'B/F') return surface;
  if (toothId === undefined || toothId === '') return 'B/F';
  return isAnteriorToothId(toothId) ? 'F' : 'B';
}

const SURFACE_CANONICAL_ORDER: Record<SurfaceCode, number> = {
  M: 0,
  O: 1,
  I: 2,
  D: 3,
  'B/F': 4,
  L: 5,
};

export function formatSurfacesForTooth(
  surfaces: SurfaceCode[],
  toothId?: string | number
): string {
  const uniqueSorted = Array.from(new Set(surfaces)).sort(
    (a, b) => (SURFACE_CANONICAL_ORDER[a] ?? 99) - (SURFACE_CANONICAL_ORDER[b] ?? 99)
  );
  return uniqueSorted.map((s) => formatSurfaceForTooth(s, toothId)).join('');
}

export function computeSingleToothRestorativeCdt(
  toothId: string | number | undefined,
  surfaceCount: number
): { code: string; desc: string } {
  const isAnterior = toothId !== undefined ? isAnteriorToothId(toothId) : false;
  const count = Math.max(1, surfaceCount);
  if (isAnterior) {
    if (count === 1) return { code: 'D2330', desc: 'Resin-Based Composite — 1 Surface, Anterior' };
    if (count === 2) return { code: 'D2331', desc: 'Resin-Based Composite — 2 Surfaces, Anterior' };
    if (count === 3) return { code: 'D2332', desc: 'Resin-Based Composite — 3 Surfaces, Anterior' };
    return { code: 'D2335', desc: 'Resin-Based Composite — 4+ Surfaces / Incisal Angle, Anterior' };
  }
  if (count === 1) return { code: 'D2391', desc: 'Resin-Based Composite — 1 Surface, Posterior' };
  if (count === 2) return { code: 'D2392', desc: 'Resin-Based Composite — 2 Surfaces, Posterior' };
  if (count === 3) return { code: 'D2393', desc: 'Resin-Based Composite — 3 Surfaces, Posterior' };
  return { code: 'D2394', desc: 'Resin-Based Composite — 4+ Surfaces, Posterior' };
}

export function computeDirectRestorativeCdt(
  data: DirectRestorativeData
): { code: string; desc: string } {
  const allToothIds = [
    ...data.teeth.map((t) => String(t)),
    ...data.primaryTeeth.map((p) => p.toUpperCase()),
  ];
  if (allToothIds.length > 1 && data.perToothDetails) {
    const codes = Array.from(
      new Set(
        allToothIds.map((tid) => {
          const entry = data.perToothDetails?.[tid];
          const surfs = entry?.surfaces?.length ? entry.surfaces : data.surfaces;
          return computeSingleToothRestorativeCdt(tid, surfs.length).code;
        })
      )
    );
    return {
      code: codes.join(', '),
      desc: `${allToothIds.length} Combined Direct Composite Restorations`,
    };
  }

  const hasAnyTooth = data.teeth.length > 0 || data.primaryTeeth.length > 0;
  const allAnterior =
    hasAnyTooth &&
    data.teeth.every((t) => ANTERIOR_PERMANENT_TEETH.has(t)) &&
    data.primaryTeeth.every((p) => ANTERIOR_PRIMARY_TEETH.has(p));

  const count = Math.max(1, data.surfaces.length);
  if (allAnterior) {
    if (count === 1) return { code: 'D2330', desc: 'Resin-Based Composite — 1 Surface, Anterior' };
    if (count === 2) return { code: 'D2331', desc: 'Resin-Based Composite — 2 Surfaces, Anterior' };
    if (count === 3) return { code: 'D2332', desc: 'Resin-Based Composite — 3 Surfaces, Anterior' };
    return { code: 'D2335', desc: 'Resin-Based Composite — 4+ Surfaces / Incisal Angle, Anterior' };
  }

  if (count === 1) return { code: 'D2391', desc: 'Resin-Based Composite — 1 Surface, Posterior' };
  if (count === 2) return { code: 'D2392', desc: 'Resin-Based Composite — 2 Surfaces, Posterior' };
  if (count === 3) return { code: 'D2393', desc: 'Resin-Based Composite — 3 Surfaces, Posterior' };
  return { code: 'D2394', desc: 'Resin-Based Composite — 4+ Surfaces, Posterior' };
}

export function computeEndodonticsCdt(
  data: EndodonticsData
): { code: string; desc: string } {
  if (data.subtype === 'pulpal_debridement') {
    return { code: 'D3221', desc: 'Pulpal Debridement, Primary & Permanent Teeth' };
  }
  const tooth = data.teeth[0];
  if (tooth && ANTERIOR_PERMANENT_TEETH.has(tooth)) {
    return { code: 'D3310', desc: 'Endodontic Therapy — Anterior Tooth' };
  }
  if (tooth && PREMOLAR_TEETH.has(tooth)) {
    return { code: 'D3320', desc: 'Endodontic Therapy — Premolar Tooth' };
  }
  return { code: 'D3330', desc: 'Endodontic Therapy — Molar Tooth' };
}

export function computeSurgicalCdt(
  data: SurgicalGraftingData
): { code: string; desc: string }[] {
  const list: { code: string; desc: string }[] = [];
  if (data.extractionType === 'Simple Elevation & Forceps (D7140)') {
    list.push({ code: 'D7140', desc: 'Extraction, Erupted Tooth or Exposed Root' });
  } else if (data.extractionType === 'Surgical Extraction (D7210)') {
    list.push({
      code: 'D7210',
      desc: 'Extraction, Erupted Tooth Requiring Bone Removal / Sectioning',
    });
  } else {
    list.push({ code: 'D7140 / D7210', desc: 'Extraction (Select Simple or Surgical)' });
  }

  if (data.boneGraftEnabled) {
    list.push({ code: 'D7953', desc: 'Bone Replacement Graft for Ridge Preservation — Per Site' });
    if (data.membraneEnabled) {
      list.push({
        code: 'D4266',
        desc: 'Guided Tissue Regeneration — Resorbable Barrier, Per Site',
      });
    }
  }
  return list;
}

export function computeImplantsCdt(data: ImplantsData): { code: string; desc: string } {
  switch (data.stage) {
    case 'stage1_placement':
      return { code: 'D6010', desc: 'Surgical Placement of Implant Body: Endosteal' };
    case 'stage2_uncover':
      return { code: 'D6011', desc: 'Surgical Access to Implant Body (Second Stage)' };
    case 'scanbody_impression':
      return { code: 'D6057 / Scan', desc: 'Custom Abutment / Digital Scanbody Impression' };
    case 'implant_crown_delivery':
      return data.retentionType === 'Cement-retained'
        ? { code: 'D6057 / D6058', desc: 'Custom Abutment & Cement-Retained Implant Crown' }
        : { code: 'D6058 / D6065', desc: 'Screw-Retained Implant Porcelain/Ceramic Crown' };
  }
}

export function computeRemovableCdt(data: RemovableData): { code: string; desc: string } {
  const isRpd = data.prosthesisType.includes('RPD');
  if (data.visitStep === 'postop_adjustment') {
    if (isRpd) {
      if (data.arch === 'Mandibular') return { code: 'D5422', desc: 'Adjust Partial Denture — Mandibular' };
      if (data.arch === 'Both') return { code: 'D5421 / D5422', desc: 'Adjust Partial Denture — Max & Mand' };
      return { code: 'D5421', desc: 'Adjust Partial Denture — Maxillary' };
    }
    if (data.arch === 'Mandibular') return { code: 'D5411', desc: 'Adjust Complete Denture — Mandibular' };
    if (data.arch === 'Both') return { code: 'D5410 / D5411', desc: 'Adjust Complete Denture — Max & Mand' };
    return { code: 'D5410', desc: 'Adjust Complete Denture — Maxillary' };
  }

  const mapByType: Record<
    Exclude<RemovableData['prosthesisType'], ''>,
    { max: string; mand: string; label: string }
  > = {
    'Complete Denture': { max: 'D5110', mand: 'D5120', label: 'Complete Denture' },
    'Immediate Denture': { max: 'D5130', mand: 'D5140', label: 'Immediate Denture' },
    'Cast-Metal RPD': { max: 'D5213', mand: 'D5214', label: 'Cast-Metal Partial Denture' },
    'Flexible RPD': { max: 'D5225', mand: 'D5226', label: 'Flexible Base Partial Denture' },
  };

  if (!data.prosthesisType) {
    return { code: 'D5110 / D5213', desc: 'Removable Prosthodontics' };
  }
  const spec = mapByType[data.prosthesisType];
  if (data.arch === 'Mandibular') return { code: spec.mand, desc: `${spec.label} — Mandibular` };
  if (data.arch === 'Both') return { code: `${spec.max} / ${spec.mand}`, desc: `${spec.label} — Max & Mand` };
  return { code: spec.max, desc: `${spec.label} — Maxillary` };
}

export function computeDeliveriesGuardsCdt(
  data: DeliveriesGuardsData
): { code: string; desc: string } {
  if (data.subtype === 'crown_bridge_delivery') {
    if (data.restorationMaterial === 'PFM') {
      return { code: 'D2750', desc: 'Crown — Porcelain Fused to High Noble Metal Delivery' };
    }
    if (data.restorationMaterial === 'Full Cast Gold') {
      return { code: 'D2790', desc: 'Crown — Full Cast High Noble Metal Delivery' };
    }
    return { code: 'D2740', desc: 'Crown — Porcelain/Ceramic Substrate Delivery' };
  }
  if (data.subtype === 'occlusal_guard') {
    if (data.guardType === 'Hard/Soft Dual Laminate') {
      return { code: 'D9945', desc: 'Occlusal Guard — Soft Appliance, Full Arch' };
    }
    return { code: 'D9944', desc: 'Occlusal Guard — Hard Appliance, Full Arch' };
  }
  if (data.guardType === 'Athletic Mouthguard') {
    return { code: 'D9941', desc: 'Fabrication of Athletic Mouthguard' };
  }
  return { code: 'D8680', desc: 'Orthodontic Retention / Retainer Delivery' };
}

export function computeWhiteningCdt(data: WhiteningData): { code: string; desc: string } {
  if (data.subtype === 'in_office_whitening') {
    return { code: 'D9972', desc: 'External Bleaching — Per Arch — Performed in Office' };
  }
  return { code: 'D9975', desc: 'External Bleaching for Home Application, Per Arch' };
}

export function computeExamsCdt(data: ExamsData): { code: string; desc: string } {
  switch (data.subtype) {
    case 'limited_d0140':
      return { code: 'D0140', desc: 'Limited Oral Evaluation — Problem Focused' };
    case 'comp_d0150':
      return { code: 'D0150', desc: 'Comprehensive Oral Evaluation — New or Established Patient' };
    case 'periodic_d0120':
      return { code: 'D0120', desc: 'Periodic Oral Evaluation — Established Patient' };
    case 'detailed_d0160':
      return { code: 'D0160', desc: 'Detailed and Extensive Oral Evaluation — Problem Focused' };
  }
}

export function collectSuggestedCdtCodes(session: OperatorySession): { code: string; desc: string }[] {
  const codes: { code: string; desc: string }[] = [];
  const seen = new Set<string>();
  const add = (code: string, desc: string) => {
    if (!seen.has(code)) {
      seen.add(code);
      codes.push({ code, desc });
    }
  };

  for (const proc of session.procedures) {
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      const cb = proc.crownBridge;
      if (cb.subtype === 'bridge_prep') {
        add('D6240 / D6740', 'Pontic & Retainer Crown');
      } else {
        const descMap: Record<string, string> = {
          D2740: 'Crown — Porcelain/Ceramic Substrate',
          D2750: 'Crown — Porcelain Fused to High Noble Metal',
          D2790: 'Crown — Full Cast High Noble Metal',
        };
        add(cb.cdtCode, descMap[cb.cdtCode] || 'Indirect Crown');
      }
      if (cb.coreBuildupEnabled) {
        add('D2950', 'Core Buildup, Including Any Pins');
      }
      if (cb.pulpCapEnabled) {
        if (cb.pulpCapType.includes('D3110')) {
          add('D3110', 'Pulp Cap — Direct (Excluding Final Restoration)');
        } else {
          add('D3120', 'Pulp Cap — Indirect (Excluding Final Restoration)');
        }
      }
    } else if (proc.category === 'direct_restorative' && proc.directRestorative) {
      const dr = proc.directRestorative;
      const drCdt = computeDirectRestorativeCdt(dr);
      add(drCdt.code, drCdt.desc);
      const anyPerToothDirectCap =
        dr.perToothDetails &&
        Object.values(dr.perToothDetails).some(
          (entry) =>
            entry.cariesDepth === 'Deep Dentin (Near Pulp)' &&
            Boolean(entry.pulpCapChoice?.includes('D3110'))
        );
      if (dr.pulpCapChoice.includes('D3110') || anyPerToothDirectCap) {
        add('D3110', 'Pulp Cap — Direct (Excluding Final Restoration)');
      }
    } else if (proc.category === 'endodontics' && proc.endodontics) {
      const endoCdt = computeEndodonticsCdt(proc.endodontics);
      add(endoCdt.code, endoCdt.desc);
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      const surgCdts = computeSurgicalCdt(proc.surgicalGrafting);
      surgCdts.forEach((c) => add(c.code, c.desc));
    } else if (proc.category === 'implants' && proc.implants) {
      const impCdt = computeImplantsCdt(proc.implants);
      add(impCdt.code, impCdt.desc);
    } else if (proc.category === 'removable' && proc.removable) {
      const remCdt = computeRemovableCdt(proc.removable);
      add(remCdt.code, remCdt.desc);
    } else if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
      const dgCdt = computeDeliveriesGuardsCdt(proc.deliveriesGuards);
      add(dgCdt.code, dgCdt.desc);
    } else if (proc.category === 'whitening' && proc.whitening) {
      const whCdt = computeWhiteningCdt(proc.whitening);
      add(whCdt.code, whCdt.desc);
    } else if (proc.category === 'exams' && proc.exams) {
      const examCdt = computeExamsCdt(proc.exams);
      add(examCdt.code, examCdt.desc);
      for (const rad of proc.exams.radiographsTaken) {
        if (rad.includes('D0220')) add('D0220', 'Intraoral — Periapical First Radiographic Image');
        if (rad.includes('D0270')) add('D0270', 'Bitewing — Single Radiographic Image');
        if (rad.includes('D0274')) add('D0274', 'Bitewings — Four Radiographic Images');
        if (rad.includes('D0210')) add('D0210', 'Intraoral — Comprehensive Series of Radiographic Images');
        if (rad.includes('D0330')) add('D0330', 'Panoramic Radiographic Image');
        if (rad.includes('D0367')) add('D0367', 'Cone Beam CT Capture & Interpretation (FOV Both Jaws / Limited)');
      }
    } else if (proc.scaffold?.suggestedCode && proc.scaffold.suggestedCode.trim()) {
      const catMeta = PROCEDURE_CATEGORIES.find((c) => c.id === proc.category);
      const title =
        proc.scaffold.customTitle?.trim() || catMeta?.title || 'Custom Procedure';
      add(proc.scaffold.suggestedCode.trim(), title);
    }
  }

  if (session.nitrous.enabled) {
    add('D9230', 'Inhalation of Nitrous Oxide / Analgesia');
  }

  return codes;
}

export function evaluateGuardrails(
  session: OperatorySession,
  rxLibrary: RxPreset[] = DEFAULT_RX_LIBRARY
): GuardrailResult {
  const issues: GuardrailIssue[] = [];

  if (!session.assistantName.trim()) {
    issues.push({
      id: 'missing-assistant',
      label: 'Missing Assistant Name',
      severity: 'blocking',
    });
  }

  if (!session.baseline.bpNotRequired) {
    const sys = Number(session.baseline.systolic);
    const dia = Number(session.baseline.diastolic);
    const hr = Number(session.baseline.heartRate);
    if (
      !session.baseline.systolic.trim() ||
      !session.baseline.diastolic.trim() ||
      !session.baseline.heartRate.trim() ||
      Number.isNaN(sys) ||
      Number.isNaN(dia) ||
      Number.isNaN(hr)
    ) {
      issues.push({
        id: 'missing-vitals',
        label: 'Missing BP / HR (or mark BP Not Taken)',
        severity: 'blocking',
      });
    } else if (
      sys < 60 ||
      sys > 260 ||
      dia < 30 ||
      dia > 160 ||
      hr < 30 ||
      hr > 220 ||
      dia >= sys
    ) {
      issues.push({
        id: 'invalid-vitals-range',
        label: 'Enter physiologic BP/HR values (Sys 60–260, Dia 30–160, HR 30–220)',
        severity: 'blocking',
      });
    }
  }

  if (
    !session.baseline.bpNotRequired &&
    session.baseline.bpRecheckEnabled
  ) {
    const rSys = Number(session.baseline.recheckSystolic ?? '');
    const rDia = Number(session.baseline.recheckDiastolic ?? '');
    if (
      !(session.baseline.recheckSystolic ?? '').trim() ||
      !(session.baseline.recheckDiastolic ?? '').trim() ||
      Number.isNaN(rSys) ||
      Number.isNaN(rDia)
    ) {
      issues.push({
        id: 'htn-recheck-values',
        label: 'Enter re-checked BP values (Systolic & Diastolic)',
        severity: 'blocking',
      });
    } else if (rSys < 60 || rSys > 260 || rDia < 30 || rDia > 160 || rDia >= rSys) {
      issues.push({
        id: 'invalid-recheck-vitals',
        label: 'Enter physiologic recheck BP values (Sys 60–260, Dia 30–160)',
        severity: 'blocking',
      });
    } else if (rSys >= 180 || rDia >= 120) {
      issues.push({
        id: 'htn-severe-confirmed',
        label:
          'Confirmed BP >=180/120 mmHg (ADA/AHA Hypertensive Crisis) — Defer elective dental care & refer for urgent MD eval (911 if symptomatic)',
        severity: 'warning',
      });
    } else if (rSys >= 160 || rDia >= 100) {
      issues.push({
        id: 'htn-stage2-confirmed',
        label:
          'Confirmed BP 160–179/100–119 mmHg (Stage 2 HTN) — Proceed cautiously if asymptomatic (stress reduction, <=0.04 mg epi limit, MD follow-up)',
        severity: 'warning',
      });
    }
  } else if (!session.baseline.bpNotRequired) {
    const sys = Number(session.baseline.systolic);
    const dia = Number(session.baseline.diastolic);
    if ((!Number.isNaN(sys) && sys >= 180) || (!Number.isNaN(dia) && dia >= 120)) {
      issues.push({
        id: 'htn-ada-crisis-repeat',
        label:
          'BP >=180/120 mmHg (ADA/AHA Hypertensive Crisis Threshold) — Rest 5–10 min & recheck BP; if confirmed, defer elective care & refer for MD eval',
        severity: 'warning',
      });
    } else if ((!Number.isNaN(sys) && sys >= 160) || (!Number.isNaN(dia) && dia >= 100)) {
      issues.push({
        id: 'htn-ada-repeat',
        label:
          'BP 160–179/100–119 mmHg (Stage 2 HTN) — Repeat BP after 5 min quiet rest per ADA/AHA guidelines',
        severity: 'warning',
      });
    }
  }

  if (session.baseline.medHxChanged && !session.baseline.medHxNote.trim()) {
    issues.push({
      id: 'medhx-note',
      label: 'Enter brief non-PHI Med Hx change note',
      severity: 'blocking',
    });
  }

  const anesthesiaActive =
    session.anesthesia.enabled && !session.anesthesia.declinedAnesthesia;

  if (anesthesiaActive && (session.anesthesia.sides?.length ?? 0) === 0) {
    issues.push({
      id: 'anesthesia-side',
      label: 'Select Side / Quadrant (UR/UL/LR/LL) for Local Anesthetic',
      severity: 'blocking',
    });
  }

  if (anesthesiaActive && session.anesthesia.routes.length === 0) {
    issues.push({
      id: 'anesthesia-route',
      label: 'Anesthetic injection site left for Dr in Dr Review',
      severity: 'warning',
    });
  }

  if (anesthesiaActive) {
    const extras = getAdditionalAnesthetics(session.anesthesia);
    extras.forEach((entry, idx) => {
      const labelNum = idx + 2;
      if ((entry.sides?.length ?? 0) === 0) {
        issues.push({
          id: `anesthesia-extra-side-${entry.id}`,
          label: `Select Side / Quadrant (UR/UL/LR/LL) for Anesthetic #${labelNum}`,
          severity: 'blocking',
        });
      }
      if ((entry.routes?.length ?? 0) === 0) {
        issues.push({
          id: `anesthesia-extra-route-${entry.id}`,
          label: `Anesthetic #${labelNum} injection site left for Dr in Dr Review`,
          severity: 'warning',
        });
      }
    });
  }

  issues.push(...evaluateAnesthesiaSafety(session));

  if (session.nitrous.enabled && session.nitrous.durationMins.trim()) {
    const dur = Number(session.nitrous.durationMins);
    if (Number.isNaN(dur) || dur < 1 || dur > 240) {
      issues.push({
        id: 'nitrous-duration-range',
        label: 'Verify Nitrous Oxide duration (expected 1–240 minutes)',
        severity: 'warning',
      });
    }
  }

  if (session.smartRx.enabled && session.smartRx.selectedPresetIds.length === 0) {
    issues.push({
      id: 'rx-empty',
      label: 'Select at least 1 Rx medication (or turn Prescriptions OFF)',
      severity: 'blocking',
    });
  } else if (session.smartRx.enabled && session.smartRx.selectedPresetIds.length > 0) {
    const hasControlled = session.smartRx.selectedPresetIds.some((id) => {
      const preset = rxLibrary.find((r) => r.id === id);
      return preset ? isControlledRxPreset(preset) : CONTROLLED_MED_NAME_RE.test(id);
    });
    if (hasControlled && session.smartRx.pmpChecked !== 'yes') {
      issues.push({
        id: 'rx-pmp-check',
        label:
          session.smartRx.pmpChecked === 'no'
            ? 'Controlled Rx selected — PMP marked No (verify PMP before prescribing)'
            : 'Controlled Rx selected — confirm PMP check & opioid counseling',
        severity: session.smartRx.pmpChecked === 'no' ? 'warning' : 'blocking',
      });
    }
  }

  if (
    session.compromisedTx.enabled &&
    session.compromisedTx.declinedItems.length === 0 &&
    !session.compromisedTx.customDeclinedText.trim()
  ) {
    issues.push({
      id: 'declined-empty',
      label: 'Select declined treatment reason (or turn Compromised Tx Shield OFF)',
      severity: 'blocking',
    });
  }

  if (session.procedures.length === 0 && !session.compromisedTx.enabled) {
    issues.push({
      id: 'no-procedures',
      label: 'Choose a visit type under "Start a New Note" above',
      severity: 'blocking',
    });
  }

  session.procedures.forEach((proc, idx) => {
    const labelPrefix = session.procedures.length > 1 ? `Proc ${idx + 1}: ` : '';
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      const cb = proc.crownBridge;
      if (cb.teeth.length === 0) {
        issues.push({
          id: `cb-tooth-${proc.id}`,
          label: `${labelPrefix}Missing Tooth # selection`,
          severity: 'blocking',
        });
      }
      if (cb.coreBuildupEnabled && !cb.coreBuildupIndication.trim()) {
        issues.push({
          id: `cb-core-${proc.id}`,
          label: `${labelPrefix}D2950 Core Buildup clinical reasoning left for Dr in Dr Review`,
          severity: 'warning',
        });
      }
    } else if (proc.category === 'direct_restorative' && proc.directRestorative) {
      const dr = proc.directRestorative;
      if (dr.teeth.length === 0 && dr.primaryTeeth.length === 0) {
        issues.push({
          id: `dr-tooth-${proc.id}`,
          label: `${labelPrefix}Missing Tooth # selection`,
          severity: 'blocking',
        });
      }
      const allDrToothIds = [
        ...dr.teeth.map((t) => String(t)),
        ...dr.primaryTeeth.map((p) => p.toUpperCase()),
      ];
      const hasAnySurfaces =
        dr.surfaces.length > 0 ||
        (allDrToothIds.length > 1 &&
          allDrToothIds.every((tid) => (dr.perToothDetails?.[tid]?.surfaces?.length ?? 0) > 0));
      if (!hasAnySurfaces) {
        issues.push({
          id: `dr-surf-${proc.id}`,
          label: `${labelPrefix}Select restored surface(s) for each tooth`,
          severity: 'blocking',
        });
      }
      const isMultiToothDr = allDrToothIds.length > 1;
      if (!isMultiToothDr) {
        if (!dr.diagnosis) {
          issues.push({
            id: `dr-diag-${proc.id}`,
            label: `${labelPrefix}Clinical reasoning / diagnosis left for Dr in Dr Review`,
            severity: 'warning',
          });
        }
        if (!dr.cariesDepth) {
          issues.push({
            id: `dr-depth-${proc.id}`,
            label: `${labelPrefix}Select Caries Depth`,
            severity: 'blocking',
          });
        } else if (
          dr.cariesDepth === 'Deep Dentin (Near Pulp)' &&
          (!dr.pulpCapChoice || dr.pulpCapChoice === 'None')
        ) {
          issues.push({
            id: `dr-cap-${proc.id}`,
            label: `${labelPrefix}Select Deep Caries Pulp Cap protocol`,
            severity: 'blocking',
          });
        }
      }
      if (!dr.postOpVerified) {
        issues.push({
          id: `dr-postop-${proc.id}`,
          label: `${labelPrefix}Verify contacts w/ floss & occlusion attestation`,
          severity: 'blocking',
        });
      }
    } else if (proc.category === 'endodontics' && proc.endodontics) {
      const endo = proc.endodontics;
      if (endo.teeth.length === 0) {
        issues.push({
          id: `endo-tooth-${proc.id}`,
          label: `${labelPrefix}Missing Endodontic Tooth #`,
          severity: 'blocking',
        });
      }
      if (!endo.pulpalDiagnosis) {
        issues.push({
          id: `endo-pulpal-${proc.id}`,
          label: `${labelPrefix}Pulpal diagnosis left for Dr in Dr Review`,
          severity: 'warning',
        });
      }
      if (!endo.apicalDiagnosis) {
        issues.push({
          id: `endo-apical-${proc.id}`,
          label: `${labelPrefix}Apical diagnosis left for Dr in Dr Review`,
          severity: 'warning',
        });
      }
      if (!endo.rubberDamPlaced) {
        issues.push({
          id: `endo-dam-${proc.id}`,
          label: `${labelPrefix}Verify mandatory Rubber Dam isolation`,
          severity: 'blocking',
        });
      }
      if (
        (endo.subtype === 'completed_rct' || endo.subtype === 'step2_obturation') &&
        !endo.postOpVerified
      ) {
        issues.push({
          id: `endo-postop-${proc.id}`,
          label: `${labelPrefix}Verify post-op obturation PA & crown recommendation`,
          severity: 'blocking',
        });
      }
      if (
        endo.subtype !== 'pulpal_debridement' &&
        endo.canals.length > 0 &&
        endo.canals.every((c) => !c.workingLengthMm.trim())
      ) {
        issues.push({
          id: `endo-wl-${proc.id}`,
          label: `${labelPrefix}Enter canal working length(s) (mm) for complete endodontic charting`,
          severity: 'warning',
        });
      }
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      const surg = proc.surgicalGrafting;
      if (surg.teeth.length === 0) {
        issues.push({
          id: `surg-tooth-${proc.id}`,
          label: `${labelPrefix}Missing Extraction Tooth / Site(s)`,
          severity: 'blocking',
        });
      }
      if (!surg.diagnosis) {
        issues.push({
          id: `surg-diag-${proc.id}`,
          label: `${labelPrefix}Extraction clinical reasoning left for Dr in Dr Review`,
          severity: 'warning',
        });
      }
      if (!surg.parqReviewed) {
        issues.push({
          id: `surg-parq-${proc.id}`,
          label: `${labelPrefix}Confirm Surgical PARQ Consent Reviewed`,
          severity: 'blocking',
        });
      }
      if (!surg.extractionType) {
        issues.push({
          id: `surg-type-${proc.id}`,
          label: `${labelPrefix}Select Simple (D7140) vs. Surgical (D7210) Extraction`,
          severity: 'blocking',
        });
      } else if (
        surg.extractionType === 'Surgical Extraction (D7210)' &&
        surg.surgicalCriteria.length === 0
      ) {
        issues.push({
          id: `surg-crit-${proc.id}`,
          label: `${labelPrefix}Select >= 1 D7210 Surgical Audit Criterion`,
          severity: 'blocking',
        });
      }
      if (surg.boneGraftEnabled && !surg.graftAmountCc) {
        issues.push({
          id: `surg-graft-${proc.id}`,
          label: `${labelPrefix}Select Bone Graft Volume (cc)`,
          severity: 'blocking',
        });
      }
      if (!surg.hemostasisDismissalChecked) {
        issues.push({
          id: `surg-hemo-${proc.id}`,
          label: `${labelPrefix}Confirm primary hemostasis & post-op surgical dismissal`,
          severity: 'blocking',
        });
      }
    } else if (proc.category === 'implants' && proc.implants) {
      const imp = proc.implants;
      if (imp.teeth.length === 0) {
        issues.push({
          id: `imp-tooth-${proc.id}`,
          label: `${labelPrefix}Missing Implant Site #`,
          severity: 'blocking',
        });
      }
      if (imp.stage === 'stage1_placement') {
        if (!imp.cbctVerified) {
          issues.push({
            id: `imp-cbct-${proc.id}`,
            label: `${labelPrefix}Verify CBCT & Prosthetic Planning`,
            severity: 'blocking',
          });
        }
        if (!imp.guideType || !imp.flapType || !imp.closureType) {
          issues.push({
            id: `imp-prot-${proc.id}`,
            label: `${labelPrefix}Select Guide, Flap Design & Closure Type`,
            severity: 'blocking',
          });
        }
        if (!imp.diameterLength.trim() || !imp.insertionTorqueNcm.trim()) {
          issues.push({
            id: `imp-dim-${proc.id}`,
            label: `${labelPrefix}Enter Implant Diameter x Length & Insertion Torque`,
            severity: 'blocking',
          });
        }
        if (!imp.postOpPaVerified) {
          issues.push({
            id: `imp-pa-${proc.id}`,
            label: `${labelPrefix}Verify Post-op Implant Placement PA`,
            severity: 'blocking',
          });
        }
      } else if (imp.stage === 'stage2_uncover') {
        if (!imp.healingAbutmentSize.trim()) {
          issues.push({
            id: `imp-ha-${proc.id}`,
            label: `${labelPrefix}Enter Healing Abutment Collar / Height`,
            severity: 'blocking',
          });
        }
      } else if (imp.stage === 'scanbody_impression') {
        if (!imp.scanbodyPaVerified) {
          issues.push({
            id: `imp-sb-${proc.id}`,
            label: `${labelPrefix}Verify Scanbody Seating PA Radiograph`,
            severity: 'blocking',
          });
        }
      } else if (imp.stage === 'implant_crown_delivery') {
        if (!imp.retentionType) {
          issues.push({
            id: `imp-ret-${proc.id}`,
            label: `${labelPrefix}Select Implant Crown Retention Type`,
            severity: 'blocking',
          });
        }
        if (!imp.finalTorqueNcm) {
          issues.push({
            id: `imp-tq-${proc.id}`,
            label: `${labelPrefix}Select Final Torque (20–35 Ncm)`,
            severity: 'blocking',
          });
        }
        if (!imp.seatingPaVerified) {
          issues.push({
            id: `imp-seat-${proc.id}`,
            label: `${labelPrefix}Verify Seating PA Radiograph`,
            severity: 'blocking',
          });
        }
        if (!imp.occlusionVerified) {
          issues.push({
            id: `imp-occ-${proc.id}`,
            label: `${labelPrefix}Verify Implant Crown Occlusion`,
            severity: 'blocking',
          });
        }
      }
    } else if (proc.category === 'removable' && proc.removable) {
      const rem = proc.removable;
      if (!rem.arch) {
        issues.push({
          id: `rem-arch-${proc.id}`,
          label: `${labelPrefix}Select Arch (Maxillary / Mandibular / Both)`,
          severity: 'blocking',
        });
      }
      if (!rem.prosthesisType) {
        issues.push({
          id: `rem-type-${proc.id}`,
          label: `${labelPrefix}Select Prosthesis Type`,
          severity: 'blocking',
        });
      }
      if (rem.visitStep === 'visit3_wax_tryin' && !rem.tryInEstheticsVerified) {
        issues.push({
          id: `rem-tryin-${proc.id}`,
          label: `${labelPrefix}CRITICAL: Attest Patient Wax Try-In Mirror Approval`,
          severity: 'blocking',
        });
      }
      if (rem.visitStep === 'visit4_delivery' && !rem.deliveryChecksVerified) {
        issues.push({
          id: `rem-del-${proc.id}`,
          label: `${labelPrefix}Attest PIP fit, occlusion & insertion checks`,
          severity: 'blocking',
        });
      }
      if (rem.visitStep === 'postop_adjustment' && rem.soreSpotLocations.length === 0) {
        issues.push({
          id: `rem-sore-${proc.id}`,
          label: `${labelPrefix}Select >= 1 Sore Spot / Relief Location`,
          severity: 'blocking',
        });
      }
    } else if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
      const dg = proc.deliveriesGuards;
      if (dg.subtype === 'crown_bridge_delivery') {
        if (dg.teeth.length === 0) {
          issues.push({
            id: `dg-tooth-${proc.id}`,
            label: `${labelPrefix}Missing Delivered Crown/Bridge Tooth #`,
            severity: 'blocking',
          });
        }
        if (!dg.intaglioProtocol) {
          issues.push({
            id: `dg-int-${proc.id}`,
            label: `${labelPrefix}Select Intaglio Surface Protocol`,
            severity: 'blocking',
          });
        }
        if (!dg.preCementPaVerified && !dg.preCementClinicalOnly) {
          issues.push({
            id: `dg-pre-${proc.id}`,
            label: `${labelPrefix}Verify Pre-Cementation PA or Clinical Margin Fit`,
            severity: 'blocking',
          });
        }
        if (!dg.cementCleanupAttested) {
          issues.push({
            id: `dg-clean-${proc.id}`,
            label: `${labelPrefix}Attest excess cement removal w/ floss & occlusion check`,
            severity: 'blocking',
          });
        }
      } else {
        if (!dg.guardArch) {
          issues.push({
            id: `dg-arch-${proc.id}`,
            label: `${labelPrefix}Select Guard / Retainer Arch`,
            severity: 'blocking',
          });
        }
        if (!dg.guardType) {
          issues.push({
            id: `dg-gtype-${proc.id}`,
            label: `${labelPrefix}Select Appliance Type`,
            severity: 'blocking',
          });
        }
        if (!dg.guardVerified) {
          issues.push({
            id: `dg-gver-${proc.id}`,
            label: `${labelPrefix}Verify Guard retention, occlusion & wear review`,
            severity: 'blocking',
          });
        }
      }
    } else if (proc.category === 'whitening' && proc.whitening) {
      const wh = proc.whitening;
      if (!wh.tissueAndConsentVerified) {
        issues.push({
          id: `wh-cons-${proc.id}`,
          label: `${labelPrefix}Verify gingival tissue clearance & whitening consent`,
          severity: 'blocking',
        });
      }
      if (wh.subtype === 'in_office_whitening' && (!wh.preOpShade || !wh.postOpShade)) {
        issues.push({
          id: `wh-shade-${proc.id}`,
          label: `${labelPrefix}Select Pre-Op & Post-Op Whitening Shades`,
          severity: 'blocking',
        });
      }
    } else if (proc.category === 'exams' && proc.exams) {
      const ex = proc.exams;
      const isProblem = ex.subtype === 'limited_d0140' || ex.subtype === 'detailed_d0160';
      if (isProblem) {
        if (ex.teeth.length === 0 && !ex.regionNote.trim()) {
          issues.push({
            id: `ex-site-${proc.id}`,
            label: `${labelPrefix}Select Tooth # or Region of concern`,
            severity: 'blocking',
          });
        }
        if (
          ex.chiefComplaints.length === 0 &&
          !ex.hpiNotes.trim() &&
          !(session.baseline.chiefComplaint ?? '').trim()
        ) {
          issues.push({
            id: `ex-cc-${proc.id}`,
            label: `${labelPrefix}Select or enter Chief Complaint`,
            severity: 'blocking',
          });
        }
      }
    } else if (proc.scaffold) {
      if (proc.scaffold.teeth.length === 0 && !proc.scaffold.archOrRegion.trim()) {
        issues.push({
          id: `scaff-tooth-${proc.id}`,
          label: `${labelPrefix}Select Tooth # or Arch/Region`,
          severity: 'blocking',
        });
      }
      if (!proc.scaffold.summaryNotes.trim() && !proc.scaffold.customTitle?.trim()) {
        issues.push({
          id: `scaff-details-${proc.id}`,
          label: `${labelPrefix}Enter procedure name or chairside details for one-off case`,
          severity: 'blocking',
        });
      }
    }
  });

  return {
    passed: issues.every((i) => i.severity !== 'blocking'),
    issues,
  };
}

export function deterministicRxMatch(
  shorthand: string,
  rxLibrary: RxPreset[],
  pcnAllergy: boolean
): { matchedIds: string[]; suggestedIndication: string; notice: string } {
  const normalized = shorthand.toLowerCase();
  if (!normalized.trim()) {
    return { matchedIds: [], suggestedIndication: 'Odontogenic infection', notice: '' };
  }

  const matchedIds: string[] = [];
  let blockedPcn = false;

  for (const preset of rxLibrary) {
    const hit =
      preset.keywords.some((kw) => normalized.includes(kw.toLowerCase())) ||
      normalized.includes(preset.shortLabel.toLowerCase());
    if (hit) {
      if (pcnAllergy && preset.isPenicillinClass) {
        blockedPcn = true;
      } else {
        matchedIds.push(preset.id);
      }
    }
  }

  let notice = '';
  if (blockedPcn) {
    const clinda = rxLibrary.find((r) => r.id === 'clinda-300');
    const azithro = rxLibrary.find((r) => r.id === 'azithro-zpak');
    const alt = clinda || azithro;
    if (alt && !matchedIds.includes(alt.id)) {
      matchedIds.push(alt.id);
    }
    notice =
      'Penicillin allergy flag active: Amoxicillin/Augmentin excluded; substituted PCN-safe alternative.';
  }

  let suggestedIndication = 'Odontogenic infection';
  if (normalized.includes('pain') || normalized.includes('endo') || normalized.includes('apical')) {
    suggestedIndication = 'Acute apical periodontitis / post-op pain';
  } else if (normalized.includes('ext') || normalized.includes('surg') || normalized.includes('graft')) {
    suggestedIndication = 'Post-surgical prophylaxis';
  } else if (matchedIds.length > 0) {
    const first = rxLibrary.find((r) => r.id === matchedIds[0]);
    if (first) suggestedIndication = first.defaultIndication;
  }

  return { matchedIds, suggestedIndication, notice };
}

function formatTeethList(teeth: number[]): string {
  if (teeth.length === 0) return '[Tooth # Not Selected]';
  return teeth
    .slice()
    .sort((a, b) => a - b)
    .map((t) => `#${t}`)
    .join(', ');
}

function formatCombinedTeethList(teeth: number[], primaryTeeth: string[] = []): string {
  const perm = teeth
    .slice()
    .sort((a, b) => a - b)
    .map((t) => `#${t}`);
  const prim = primaryTeeth.slice().sort().map((p) => `#${p}`);
  const all = [...perm, ...prim];
  return all.length > 0 ? all.join(', ') : '[Tooth # Not Selected]';
}

const QUADRANT_DISPLAY_ORDER = ['UR', 'UL', 'LR', 'LL'] as const;

export function getQuadrantForPermanentTooth(tooth: number): 'UR' | 'UL' | 'LR' | 'LL' | null {
  if (tooth >= 1 && tooth <= 8) return 'UR';
  if (tooth >= 9 && tooth <= 16) return 'UL';
  if (tooth >= 17 && tooth <= 24) return 'LL';
  if (tooth >= 25 && tooth <= 32) return 'LR';
  return null;
}

export function getQuadrantForPrimaryTooth(tooth: string): 'UR' | 'UL' | 'LR' | 'LL' | null {
  const upper = tooth.trim().toUpperCase();
  if (upper >= 'A' && upper <= 'E') return 'UR';
  if (upper >= 'F' && upper <= 'J') return 'UL';
  if (upper >= 'K' && upper <= 'O') return 'LL';
  if (upper >= 'P' && upper <= 'T') return 'LR';
  return null;
}

export function deriveQuadrantsFromSession(session: OperatorySession): string[] {
  const quads = new Set<'UR' | 'UL' | 'LR' | 'LL'>();
  const addPerm = (teeth?: number[]) => {
    (teeth ?? []).forEach((t) => {
      const q = getQuadrantForPermanentTooth(t);
      if (q) quads.add(q);
    });
  };
  const addPrim = (teeth?: string[]) => {
    (teeth ?? []).forEach((t) => {
      const q = getQuadrantForPrimaryTooth(t);
      if (q) quads.add(q);
    });
  };

  session.procedures.forEach((proc) => {
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      addPerm(proc.crownBridge.teeth);
    } else if (proc.category === 'direct_restorative' && proc.directRestorative) {
      addPerm(proc.directRestorative.teeth);
      addPrim(proc.directRestorative.primaryTeeth);
    } else if (proc.category === 'endodontics' && proc.endodontics) {
      addPerm(proc.endodontics.teeth);
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      addPerm(proc.surgicalGrafting.teeth);
    } else if (proc.category === 'implants' && proc.implants) {
      addPerm(proc.implants.teeth);
    } else if (
      proc.category === 'deliveries_guards' &&
      proc.deliveriesGuards?.subtype === 'crown_bridge_delivery'
    ) {
      addPerm(proc.deliveriesGuards.teeth);
    } else if (proc.category === 'exams' && proc.exams) {
      addPerm(proc.exams.teeth);
    } else if (proc.scaffold) {
      addPerm(proc.scaffold.teeth);
    }
  });

  return QUADRANT_DISPLAY_ORDER.filter((q) => quads.has(q));
}

export function deriveQuadrantsFromNoteText(noteText: string): string[] {
  const quads = new Set<'UR' | 'UL' | 'LR' | 'LL'>();
  for (const m of noteText.matchAll(/#(\d+)\b/g)) {
    const num = Number(m[1]);
    const q = getQuadrantForPermanentTooth(num);
    if (q) quads.add(q);
  }
  for (const m of noteText.matchAll(/#([A-T])\b/g)) {
    const q = getQuadrantForPrimaryTooth(m[1]);
    if (q) quads.add(q);
  }
  return QUADRANT_DISPLAY_ORDER.filter((q) => quads.has(q));
}

export function computeDefaultPresentsFor(session: OperatorySession): string {
  if (session.procedures.length === 0) {
    return session.compromisedTx.enabled ? 'Consultation / Treatment Discussion' : 'Dental Visit';
  }

  const parts = session.procedures.map((proc) => {
    const meta = PROCEDURE_CATEGORIES.find((c) => c.id === proc.category);
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      const cb = proc.crownBridge;
      const toothText = cb.teeth.length > 0 ? `Tooth ${formatTeethList(cb.teeth)}` : 'Tooth #__';
      const subLabel =
        cb.subtype === 'crown_delivery'
          ? 'Crown Delivery'
          : cb.subtype === 'bridge_prep'
            ? 'Bridge Preparation'
            : 'Crown Preparation';
      return `${subLabel} (${toothText})`;
    }
    if (proc.category === 'direct_restorative' && proc.directRestorative) {
      const dr = proc.directRestorative;
      const toothText =
        dr.teeth.length > 0 || dr.primaryTeeth.length > 0
          ? `Tooth ${formatCombinedTeethList(dr.teeth, dr.primaryTeeth)}`
          : 'Tooth #__';
      const surf = dr.surfaces.length > 0 ? ` ${dr.surfaces.join('')}` : '';
      return `Composite Restoration (${toothText}${surf})`;
    }
    if (proc.category === 'endodontics' && proc.endodontics) {
      const endo = proc.endodontics;
      const toothText = endo.teeth.length > 0 ? `Tooth ${formatTeethList(endo.teeth)}` : 'Tooth #__';
      const labelMap: Record<EndodonticsData['subtype'], string> = {
        completed_rct: 'Root Canal Therapy',
        pulpal_debridement: 'Pulpal Debridement',
        step1_instrumentation: 'Endodontic Instrumentation (Step 1)',
        step2_obturation: 'Endodontic Obturation (Step 2)',
      };
      return `${labelMap[endo.subtype]} (${toothText})`;
    }
    if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      const surg = proc.surgicalGrafting;
      const toothText = surg.teeth.length > 0 ? `Tooth ${formatTeethList(surg.teeth)}` : 'Site #__';
      return surg.boneGraftEnabled
        ? `Extraction & Socket Graft (${toothText})`
        : `Extraction (${toothText})`;
    }
    if (proc.category === 'implants' && proc.implants) {
      const imp = proc.implants;
      const toothText = imp.teeth.length > 0 ? `Site ${formatTeethList(imp.teeth)}` : 'Site #__';
      const stageMap: Record<ImplantsData['stage'], string> = {
        stage1_placement: 'Implant Placement',
        stage2_uncover: 'Implant Uncovery',
        scanbody_impression: 'Implant Scanbody Impression',
        implant_crown_delivery: 'Implant Crown Delivery',
      };
      return `${stageMap[imp.stage]} (${toothText})`;
    }
    if (proc.category === 'removable' && proc.removable) {
      const rem = proc.removable;
      const stepMap: Record<RemovableData['visitStep'], string> = {
        visit1_prelim: 'Preliminary Impressions',
        visit2_final_imp: 'Final Denture Impressions',
        visit3_wax_tryin: 'Wax Try-In',
        visit4_delivery: 'Prosthesis Delivery',
        postop_adjustment: 'Denture Adjustment',
      };
      const archPart = rem.arch ? `${rem.arch} ` : '';
      const typePart = rem.prosthesisType || 'Removable Prosthesis';
      return `${archPart}${typePart} — ${stepMap[rem.visitStep]}`;
    }
    if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
      const dg = proc.deliveriesGuards;
      if (dg.subtype === 'crown_bridge_delivery') {
        const toothText = dg.teeth.length > 0 ? `Tooth ${formatTeethList(dg.teeth)}` : 'Tooth #__';
        return `Final Crown/Bridge Delivery (${toothText})`;
      }
      const archPart = dg.guardArch ? `${dg.guardArch} ` : '';
      return `${archPart}${dg.guardType || 'Occlusal Guard / Retainer'} Delivery`;
    }
    if (proc.category === 'whitening' && proc.whitening) {
      const wh = proc.whitening;
      const labelMap: Record<WhiteningData['subtype'], string> = {
        in_office_whitening: 'In-Office Whitening',
        kor_takehome_scan: 'Whitening Scan / Impressions',
        take_home_delivery: 'Take-Home Whitening Delivery',
      };
      return `${labelMap[wh.subtype]} (${wh.systemBrand || 'Clinic Whitening'})`;
    }
    if (proc.category === 'exams' && proc.exams) {
      const ex = proc.exams;
      const site =
        ex.teeth.length > 0
          ? `Tooth ${formatTeethList(ex.teeth)}`
          : ex.regionNote.trim() || '';
      if (ex.subtype === 'limited_d0140') {
        return site ? `Limited Exam (${site})` : 'Limited / Problem-Focused Exam';
      }
      if (ex.subtype === 'detailed_d0160') {
        return site ? `Detailed / Extensive Exam (${site})` : 'Detailed Oral Evaluation';
      }
      return ex.subtype === 'comp_d0150'
        ? 'Comprehensive Oral Exam'
        : 'Periodic Oral Exam';
    }
    if (proc.scaffold) {
      const title =
        proc.scaffold.customTitle?.trim() || meta?.title || 'Custom Procedure';
      const region =
        proc.scaffold.teeth.length > 0
          ? `Tooth ${formatTeethList(proc.scaffold.teeth)}`
          : proc.scaffold.archOrRegion.trim();
      return region ? `${title} (${region})` : title;
    }
    return meta?.title || proc.category;
  });

  return parts.join(' + ');
}

function getXrayModalityKey(label: string): string {
  const lower = label.toLowerCase();
  if (/no\s+(?:new\s+)?radiographs|existing\s+reviewed/i.test(lower)) return 'none';
  if (/\b4\s*bwx?\b|\b4\s*bitewings?\b|d0274/i.test(lower)) return '4bwx';
  if (/\bbw\b|bitewing|d0270|d0272|d0273/i.test(lower)) return 'bw';
  if (/\bfmx\b|full\s*mouth|d0210/i.test(lower)) return 'fmx';
  if (/\bpano|panoramic|d0330/i.test(lower)) return 'pano';
  if (/\bcbct\b|cone\s*beam|d0367/i.test(lower)) return 'cbct';
  if (/\bpa\b|periapical|d0220|d0230/i.test(lower)) return 'pa';
  return lower.replace(/\(\s*d\d{4}\s*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function stripCdtFromRadiographLabel(label: string): string {
  return label
    .replace(/\s*[—–-]\s*D\d{4}\b/gi, '')
    .replace(/\s*\(\s*D\d{4}\s*\)/gi, '')
    .trim();
}

function getCcConceptKeys(text: string): Set<string> {
  const lower = text.toLowerCase();
  const keys = new Set<string>();
  if (/toothache|spontaneous\s*pain|throbbing|ache/i.test(lower)) keys.add('toothache');
  if (/cold|sweet|thermal\s*sensit/i.test(lower)) keys.add('cold_sweet');
  if (/biting|chewing|occlusal\s*pain|pressure/i.test(lower)) keys.add('biting');
  if (/broken|fractur|chip|lost\s*filling|cracked/i.test(lower)) keys.add('broken_lost');
  if (/loose|debonded|crown\s*(?:came|fell)\s*off|re-?cement/i.test(lower)) keys.add('loose_crown');
  if (/swelling|gum\s*boil|abscess|parulis|fistula|pus/i.test(lower)) keys.add('swelling');
  if (/asymptomatic|scheduled\s*tx|routine|recare/i.test(lower)) keys.add('asymptomatic');
  if (/post-?op|dry\s*socket/i.test(lower)) keys.add('postop');
  if (/trauma|avuls/i.test(lower)) keys.add('trauma');
  return keys;
}

function isDuplicateChiefComplaint(candidate: string, baselineCC: string): boolean {
  const candNorm = candidate
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const baseNorm = baselineCC
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!candNorm || !baseNorm) return false;
  if (baseNorm.includes(candNorm) || candNorm.includes(baseNorm)) return true;

  const candConcepts = getCcConceptKeys(candNorm);
  const baseConcepts = getCcConceptKeys(baseNorm);
  for (const k of candConcepts) {
    if (baseConcepts.has(k)) return true;
  }

  const stopWords = new Set(['on', 'to', 'of', 'the', 'and', 'or', 'tooth', 'with', 'in', 'for']);
  const candTokens = candNorm.split(' ').filter((w) => w.length >= 4 && !stopWords.has(w));
  if (candTokens.length > 0 && candTokens.every((t) => baseNorm.includes(t))) {
    return true;
  }
  return false;
}

export function formatAssistantSignature(name: string, number: string): string {
  const cleanName = name.trim();
  const cleanNum = number.trim();
  if (!cleanName && !cleanNum) return '[ASSISTANT NAME REQUIRED]';
  if (
    cleanName &&
    cleanNum &&
    cleanNum.toLowerCase() !== cleanName.toLowerCase() &&
    !cleanName.toLowerCase().includes(`(${cleanNum.toLowerCase()})`)
  ) {
    return `${cleanName} (${cleanNum})`;
  }
  return cleanName || cleanNum;
}

export function generateClinicalNote(session: OperatorySession, settings: ClinicSettings): string {
  const { supplyCloset, rxLibrary } = settings;
  const metrics = calculateAnesthesiaMetrics(session);
  const lines: string[] = [];

  const assistantDisplay = formatAssistantSignature(
    session.assistantName,
    session.assistantNumber
  );

  const presentsForText =
    session.presentsFor?.trim() || computeDefaultPresentsFor(session);
  const baselineCC = (session.baseline.chiefComplaint ?? '').trim();
  lines.push(`SUBJECTIVE & VISIT SUMMARY:`);
  lines.push(`- Visit / Procedure Planned: ${presentsForText}.`);
  if (baselineCC) {
    lines.push(`- Chief Complaint (CC): ${baselineCC.replace(/\.+$/, '')}.`);
  }
  lines.push('');

  // Baseline & Vitals
  lines.push('VISIT BASELINE, MEDICAL HX & VITALS:');
  lines.push(
    `- Medical History: ${
      session.baseline.medHxChanged
        ? `Medical history and medications reviewed and updated prior to treatment — ${session.baseline.medHxNote.trim() || '[Specify non-PHI update]'}`
        : 'Medical history and medications reviewed and updated prior to treatment; no significant changes reported.'
    }`
  );
  if (session.baseline.bpNotRequired) {
    const reason = session.baseline.bpDeferredReason ?? 'non_invasive';
    if (reason === 'consult_only') {
      lines.push(
        '- Vitals: Blood pressure not obtained — exam/consult-only visit; patient asymptomatic and in no acute distress.'
      );
    } else if (reason === 'patient_declined') {
      lines.push(
        '- Vitals: Patient declined blood pressure screening today; informed of recommendation and elected to proceed.'
      );
    } else if (reason === 'recent_wnl') {
      lines.push(
        '- Vitals: Blood pressure deferred — normotensive baseline on file with no medical history changes or acute symptoms reported.'
      );
    } else {
      lines.push(
        '- Vitals: Blood pressure not obtained — non-invasive procedure (no local anesthetic administered); patient asymptomatic and in no acute distress.'
      );
    }
  } else {
    const sys = session.baseline.systolic || '__';
    const dia = session.baseline.diastolic || '__';
    const hr = session.baseline.heartRate || '__';
    lines.push(`- Vitals: BP ${sys}/${dia} mmHg | HR ${hr} bpm.`);

    const rSys = (session.baseline.recheckSystolic ?? '').trim();
    const rDia = (session.baseline.recheckDiastolic ?? '').trim();
    const rHr = (session.baseline.recheckHeartRate ?? '').trim();
    if (session.baseline.bpRecheckEnabled && (rSys || rDia)) {
      lines.push(
        `- Recheck Vitals (post-rest): BP ${rSys || '__'}/${rDia || '__'} mmHg${
          rHr ? ` | HR ${rHr} bpm` : ''
        }.`
      );
    }
  }

  // Drug Allergies & Informed Consent
  const allergiesList: string[] = [];
  if (session.baseline.alerts.penicillinAllergy) {
    allergiesList.push('Penicillin / Amoxicillin');
  }
  const otherAllergyText = (session.baseline.otherDrugAllergy ?? '').trim();
  if (otherAllergyText) {
    allergiesList.push(otherAllergyText);
  }
  if (allergiesList.length > 0) {
    lines.push(`- Drug Allergies: ${allergiesList.join('; ')} verified prior to treatment.`);
  } else if (session.baseline.nkdaConfirmed) {
    lines.push('- Drug Allergies: No Known Drug Allergies (NKDA) verified.');
  }

  if (session.baseline.informedConsentSigned) {
    lines.push(
      '- Informed Consent: Written informed consent signed and procedure-specific risks, benefits, and alternatives (PARQ) reviewed and obtained prior to treatment.'
    );
  }

  // Alerts
  const alertLines: string[] = [];
  if (session.baseline.alerts.penicillinAllergy) {
    alertLines.push('Penicillin / Amoxicillin Allergy noted (beta-lactam antibiotics strictly contraindicated).');
  }
  if (session.baseline.alerts.anticoagulants) {
    alertLines.push(
      'Patient on Anticoagulant / Antiplatelet therapy; instructed NOT to discontinue prescribed regimen per physician guidance; local hemostasis measures implemented as indicated.'
    );
  }
  if (session.baseline.alerts.bisphosphonates) {
    alertLines.push(
      'History of Bisphosphonate / Denosumab (Prolia) therapy documented; MRONJ risks reviewed and informed consent obtained prior to invasive/endodontic care.'
    );
  }
  if (session.baseline.alerts.preMedTaken) {
    const cleanDrug = session.baseline.preMedRegimen.replace(/\s*1hr prior$/i, '').trim();
    alertLines.push(
      session.baseline.preMedDispensedInOffice
        ? `Antibiotic Pre-Medication Dispensed In-Office & Verified: ${cleanDrug} administered in-office 1hr prior for ${session.baseline.preMedIndication} prophylaxis; tolerated well.`
        : `Antibiotic Pre-Medication Verified: ${session.baseline.preMedRegimen} taken for ${session.baseline.preMedIndication} prophylaxis.`
    );
  }
  if (alertLines.length > 0) {
    alertLines.forEach((a) => lines.push(`- Medical Alert: ${a}`));
  }

  // X-rays Taken Today (Visit-level — automatically omits modalities already documented in Exam section)
  const examXrayModalities = new Set<string>();
  session.procedures.forEach((proc) => {
    if (proc.category === 'exams' && proc.exams) {
      (proc.exams.radiographsTaken ?? []).forEach((rad) => {
        const key = getXrayModalityKey(rad);
        if (key && key !== 'none') {
          examXrayModalities.add(key);
        }
      });
    }
  });
  const xraysToday = session.baseline.xraysTakenToday ?? [];
  const remainingBaselineXrays = xraysToday
    .filter((rad) => !examXrayModalities.has(getXrayModalityKey(rad)))
    .map(stripCdtFromRadiographLabel);
  const xraysNote = (session.baseline.xraysNote ?? '').trim();
  const hasExamWithXrays = examXrayModalities.size > 0;
  let baselineXraysNoteMerged = false;
  if (remainingBaselineXrays.length > 0 || (xraysNote && !hasExamWithXrays)) {
    lines.push(
      `- X-rays Taken Today: ${
        remainingBaselineXrays.length > 0
          ? remainingBaselineXrays.join(', ')
          : 'Radiographs acquired'
      }${xraysNote ? ` — ${xraysNote}` : ''}.`
    );
    baselineXraysNoteMerged = true;
  }

  // Anesthesia
  if (session.anesthesia.declinedAnesthesia) {
    lines.push('');
    lines.push('LOCAL ANESTHESIA:');
    lines.push(
      "- Patient declined local anesthesia for today's appointment; risks of intraoperative sensitivity/discomfort reviewed and patient elected to proceed without anesthetic, advised to notify provider if anesthesia is desired at any time."
    );
  } else if (session.anesthesia.enabled) {
    lines.push('');
    lines.push('LOCAL ANESTHESIA:');
    if (session.anesthesia.topicalUsed) {
      lines.push(`- Topical: ${supplyCloset.topicalAnesthetic} applied to dry mucosa prior to injection.`);
    }
    const primaryRoutesText =
      session.anesthesia.routes.length > 0
        ? session.anesthesia.routes.join(', ')
        : '[Injection site — Dr to confirm]';
    const primarySides = session.anesthesia.sides ?? [];
    const primarySideText =
      primarySides.length > 0 ? primarySides.join('/') : '[Side/Quad Required]';
    const primaryMl = Number((session.anesthesia.primaryCarpules * 1.7).toFixed(2));
    lines.push(
      `- Administered: ${session.anesthesia.primaryCarpules} carpule(s) (${primaryMl} mL) ${session.anesthesia.primaryAnesthetic} (${metrics.primaryMg} mg anesthetic, ${metrics.primaryEpiMg} mg (${metrics.primaryEpiMcg} mcg) epinephrine) — ${primarySideText} via ${primaryRoutesText}.`
    );

    metrics.additionalMetrics.forEach((extra) => {
      const extraRoutesText =
        extra.routes.length > 0
          ? extra.routes.join(', ')
          : '[Injection site — Dr to confirm]';
      const extraSideText =
        extra.sides.length > 0 ? extra.sides.join('/') : '[Side/Quad Required]';
      lines.push(
        `- Administered: ${extra.carpules} carpule(s) (${extra.ml} mL) ${extra.anesthetic} (${extra.mg} mg anesthetic, ${extra.epiMg} mg (${extra.epiMcg} mcg) epinephrine) — ${extraSideText} via ${extraRoutesText}.`
      );
    });

    lines.push(
      `- Total Administered: ${metrics.totalCarpules} carpule(s) (${metrics.totalMl} mL) | ${metrics.totalMg} mg anesthetic | ${metrics.totalEpiMg} mg (${metrics.totalEpiMcg} mcg) epinephrine.`
    );
    lines.push('- Verification: Negative aspiration verified; profound anesthesia achieved; no adverse reaction.');
  }

  // Nitrous Oxide
  if (session.nitrous.enabled) {
    lines.push('');
    lines.push('NITROUS OXIDE / OXYGEN ANALGESIA:');
    lines.push(
      `- Titration: Total flow ${session.nitrous.totalFlowLMin || '5-6'} L/min; max ${session.nitrous.maxPercent} N2O titrated over ${session.nitrous.durationMins || '30'} minutes.`
    );
    lines.push(
      '- Recovery: Post-op 100% O2 flush administered for >= 5 minutes; patient dismissed alert, oriented, and at baseline.'
    );
  }

  // Procedures
  session.procedures.forEach((proc) => {
    lines.push('');
    const catMeta = PROCEDURE_CATEGORIES.find((c) => c.id === proc.category);
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      const cb = proc.crownBridge;
      const toothText = formatTeethList(cb.teeth);
      const titleLabel =
        cb.subtype === 'crown_delivery'
          ? 'CROWN DELIVERY'
          : cb.subtype === 'bridge_prep'
            ? 'FIXED PARTIAL DENTURE / BRIDGE PREP'
            : 'CROWN PREPARATION';
      lines.push(`${titleLabel} — TOOTH ${toothText}:`);
      const cbConfirmParts: string[] = [];
      if (cb.subtype !== 'crown_delivery') {
        if (cb.bwCariesConfirmed) cbConfirmParts.push('X-rays reviewed');
        if (cb.clinicallyConfirmed) cbConfirmParts.push('clinically confirmed');
      }
      const cbConfirmSuffix =
        cbConfirmParts.length > 0 ? ` (${cbConfirmParts.join('; ')})` : '';
      lines.push(
        `- Pre-Op Diagnostics: ${cb.radiographType} reviewed${cbConfirmSuffix}; restorability and clinical need verified.`
      );

      if (cb.subtype !== 'crown_delivery') {
        if (cb.structuralJustifications.length > 0) {
          lines.push(
            `- Structural Justification: ${cb.structuralJustifications.join('; ')}.`
          );
        }
        if (cb.teeth.length > 1 && cb.perToothDetails) {
          lines.push('- Per-Tooth Crown Diagnosis & Depth:');
          cb.teeth.forEach((t) => {
            const entry = cb.perToothDetails?.[String(t)];
            const tJust =
              entry?.justification ||
              cb.structuralJustifications[0] ||
              'Structural compromise';
            const tDepth = entry?.cariesDepth || 'Moderate Dentin';
            lines.push(
              `  * Tooth #${t}: Dx/Justification: ${tJust} | Caries Depth: ${tDepth}.`
            );
          });
        }
        lines.push(`- Isolation: ${supplyCloset.isolation}.`);
        if (cb.cariesExcavationComplete) {
          lines.push(
            `- Caries & Prep: Old restorative material and decay completely excavated; complete caries removal verified with explorer; sound remaining dentin verified${cb.pulpCapEnabled ? '' : ' with no pulpal exposure'}.`
          );
        }
        if (cb.pulpCapEnabled) {
          lines.push(
            `- Deep Caries Management (${cb.pulpCapType}): Deep excavation near pulp chamber; ${supplyCloset.pulpLiner} placed and light-cured. Patient advised of guarded pulpal prognosis and potential future endodontic therapy if symptomatic.`
          );
        }
        if (cb.coreBuildupEnabled) {
          lines.push(
            `- Core Buildup: Indicated due to ${cb.coreBuildupIndication}. Etched with ${supplyCloset.etch}, bonded with ${cb.bondingAgentUsed || supplyCloset.bondingAgent}, and restored with ${cb.coreMaterialUsed || supplyCloset.coreMaterial} for necessary retention and resistance form.`
          );
        }
        lines.push(
          `- Preparation & Clearance: ${cb.marginDesign} margin refined; 1.5–2.0mm occlusal reduction and 6–10° axial taper verified.`
        );
        if (cb.retractionUsed) {
          lines.push(`- Gingival Retraction & Hemostasis: ${supplyCloset.hemostaticRetraction}.`);
        }
        const impLabel =
          cb.impressionMethod === 'Digital Scan'
            ? `${supplyCloset.scanner} digital intraoral scan (prep, opposing arch, and buccal bite)`
            : `${supplyCloset.prelimMatrix} final impression with opposing & bite registration`;
        const perToothShadeLabel =
          cb.teeth.length > 1 && cb.perToothDetails
            ? `Shades: ${cb.teeth
                .map((t) => `#${t} ${cb.perToothDetails?.[String(t)]?.shade || cb.shade}`)
                .join(', ')}`
            : `Shade ${cb.shade}`;
        lines.push(
          `- Impression & Lab Rx: ${impLabel}. Fabricate ${cb.crownMaterial} restoration (${perToothShadeLabel}) via ${cb.labName}.`
        );
        if (cb.provisionalPlaced) {
          lines.push(
            `- Provisionalization: Fabricated ${supplyCloset.tempMaterial} provisional via ${supplyCloset.prelimMatrix}; cemented with ${supplyCloset.tempCement}. Occlusion verified in MI and excursions; sulcus cleared of excess cement.`
          );
        }
      } else {
        lines.push(
          `- Delivery Protocol: Provisional removed, prep cleaned of residual temporary cement, ${cb.crownMaterial} crown tried in. Pre-cementation radiograph verified complete marginal seating; margins closed, proximal contacts verified with floss, and shade (${cb.shade}) approved.`
        );
        lines.push(
          `- Cementation: Bonded/cemented with ${cb.cementUsed || supplyCloset.finalCement}. All excess cement cleared from sulcus; centric and excursive occlusion balanced.`
        );
      }

      if (cb.subtype !== 'crown_delivery') {
        lines.push(
          '- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Discussed with patient that sensitivity is normal for 4-6 weeks after procedure. If symptoms continue, may need to complete further treatment: root canal treatment. Temporary care and occlusal precautions reviewed; advised to contact office or seek urgent care for fever, spreading facial swelling, or difficulty swallowing/breathing; dismissed in stable condition.'
        );
      } else {
        lines.push(
          '- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Discussed with patient that mild thermal or biting sensitivity is normal while settling; advised to contact office if bite feels high or symptoms persist; patient dismissed in stable condition.'
        );
      }
    } else if (proc.category === 'direct_restorative' && proc.directRestorative) {
      const dr = proc.directRestorative;
      const allToothIds = [
        ...dr.teeth.map((t) => String(t)),
        ...dr.primaryTeeth.map((p) => p.toUpperCase()),
      ];
      const isMultiTooth = allToothIds.length > 1;
      const toothText = formatCombinedTeethList(dr.teeth, dr.primaryTeeth);
      const firstToothId = allToothIds[0];
      const surfText =
        dr.surfaces.length > 0
          ? formatSurfacesForTooth(dr.surfaces, firstToothId)
          : '[Surfaces Required]';

      if (isMultiTooth) {
        lines.push(`DIRECT COMPOSITE RESTORATIONS — TEETH ${toothText}:`);
      } else {
        lines.push(
          `DIRECT COMPOSITE RESTORATION — TOOTH ${toothText} (${surfText}):`
        );
      }

      const drConfirmParts: string[] = [];
      if (dr.bwCariesConfirmed) drConfirmParts.push('X-rays reviewed');
      if (dr.clinicallyConfirmed) drConfirmParts.push('clinically confirmed');
      const drConfirmSuffix =
        drConfirmParts.length > 0 ? ` (${drConfirmParts.join('; ')})` : '';
      if (!isMultiTooth) {
        lines.push(
          `- Diagnosis & Indication: ${dr.diagnosis || '[Clinical reasoning — Dr to confirm]'}${drConfirmSuffix}; caries depth: ${dr.cariesDepth || '[Depth Required]'}.`
        );
      } else if (drConfirmParts.length > 0) {
        lines.push(`- Diagnostic Confirmation: ${drConfirmParts.join('; ')}.`);
      }
      lines.push(`- Isolation: ${supplyCloset.isolation}.`);

      if (isMultiTooth) {
        lines.push('- Diagnosis & Caries Depth:');
        allToothIds.forEach((tid) => {
          const entry = dr.perToothDetails?.[tid];
          const tSurfaces = entry?.surfaces?.length ? entry.surfaces : dr.surfaces;
          const tSurfText =
            tSurfaces.length > 0
              ? formatSurfacesForTooth(tSurfaces, tid)
              : '[Surfaces Required]';
          const tDiag = entry?.diagnosis || dr.diagnosis || '[Clinical reasoning — Dr to confirm]';
          const tDepth = entry?.cariesDepth || dr.cariesDepth || 'Moderate Dentin';
          const tPulpCap =
            tDepth === 'Deep Dentin (Near Pulp)' && entry?.pulpCapChoice && entry.pulpCapChoice !== 'None'
              ? ` | Pulp Cap: ${entry.pulpCapChoice} (${supplyCloset.pulpLiner}, guarded prognosis)`
              : '';
          lines.push(
            `  * Tooth #${tid} (${tSurfText}): ${tDiag} — ${tDepth}${tPulpCap}.`
          );
        });
      }

      const anyDeepTooth = isMultiTooth
        ? allToothIds.some(
            (tid) => dr.perToothDetails?.[tid]?.cariesDepth === 'Deep Dentin (Near Pulp)'
          )
        : dr.cariesDepth === 'Deep Dentin (Near Pulp)';

      lines.push(
        `- Excavation & Preparation: Decay/compromised material excavated with high-speed and slow-speed round burs; complete caries removal verified with explorer; sound dentin verified${
          anyDeepTooth ? '' : ' with no pulpal exposure'
        } and disinfected with ${supplyCloset.disinfectant}.`
      );
      if (dr.cariesDepth === 'Deep Dentin (Near Pulp)') {
        lines.push(
          `- Deep Caries & Pulp Management (${dr.pulpCapChoice || '[Select Pulp Cap]'}): Disinfected with ${supplyCloset.disinfectant} and lined with ${supplyCloset.pulpLiner} (light-cured). Patient advised of guarded pulpal prognosis and possible future endodontic therapy if symptomatic.`
        );
      }
      if (!isMultiTooth) {
        const chosenMatrix = dr.matrixSystemUsed;
        if (chosenMatrix && chosenMatrix !== 'None / Freehand') {
          lines.push(
            `- Matrix & Interproximal Seal: ${chosenMatrix} placed with anatomical wedge/adaptation; interproximal seal verified.`
          );
        } else if (!chosenMatrix && dr.wedgeAndRingVerified) {
          lines.push(
            `- Matrix & Interproximal Seal: ${supplyCloset.matrixSystem} placed with anatomical wedge and separating ring; interproximal seal verified.`
          );
        }
      }
      const activeLayers =
        dr.compositeLayers && dr.compositeLayers.length > 0
          ? dr.compositeLayers
          : [
              {
                id: 'comp-1',
                composite: dr.compositeUsed || supplyCloset.composite,
                shade: dr.shade || 'A2',
                layerNote: '',
              },
            ];
      const formattedLayers = activeLayers.map((entry) => {
        const compName = entry.composite || supplyCloset.composite;
        const shadePart = `Shade ${entry.shade || dr.shade || 'A2'}`;
        const notePart = entry.layerNote?.trim() ? ` — ${entry.layerNote.trim()}` : '';
        return `${compName} (${shadePart}${notePart})`;
      });
      const compositesSummary =
        formattedLayers.length === 1
          ? formattedLayers[0]
          : formattedLayers.length === 2
            ? `${formattedLayers[0]} and ${formattedLayers[1]}`
            : `${formattedLayers.slice(0, -1).join(', ')}, and ${
                formattedLayers[formattedLayers.length - 1]
              }`;
      if (isMultiTooth) {
        lines.push(
          `- Bonding & Restoration: Selective enamel etch with ${supplyCloset.etch}; bonded with ${dr.bondingAgentUsed || supplyCloset.bondingAgent} per manufacturer IFU; ${
            dr.flowableLiner ? `lined with ${dr.flowableUsed || supplyCloset.flowable}; ` : ''
          }incrementally restored and light-cured:`
        );
        allToothIds.forEach((tid) => {
          const entry = dr.perToothDetails?.[tid];
          const tShade = entry?.shade || dr.shade || 'A2';
          const tComp = entry?.composite || dr.compositeUsed || supplyCloset.composite;
          const tMatrix = entry?.matrixSystem || dr.matrixSystemUsed;
          const matrixPrefix =
            tMatrix && tMatrix !== 'None / Freehand' ? `${tMatrix} matrix placed; ` : '';
          lines.push(`  * Tooth #${tid}: ${matrixPrefix}${tComp} (Shade ${tShade}).`);
        });
      } else {
        lines.push(
          `- Bonding & Restoration: Selective enamel etch with ${supplyCloset.etch}; bonded with ${dr.bondingAgentUsed || supplyCloset.bondingAgent} per manufacturer IFU; ${
            dr.flowableLiner ? `lined with ${dr.flowableUsed || supplyCloset.flowable}; ` : ''
          }incrementally restored with ${compositesSummary} and light-cured.`
        );
      }
      lines.push(
        `- Finishing & Verification: ${
          dr.postOpVerified
            ? 'Interproximal contacts verified with floss; margins finished smooth; centric and excursive occlusion checked and adjusted (no high spots).'
            : '[Pending contact & occlusion verification].'
        }`
      );
      lines.push(
        '- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Discussed with patient that sensitivity is normal for 4-6 weeks after procedure. If symptoms continue, may need to complete further treatment: root canal treatment. Numbness precautions reviewed; advised to contact office if bite feels high or urgent symptoms (fever, spreading facial swelling, or difficulty swallowing/breathing) develop; dismissed in stable condition.'
      );
    } else if (proc.category === 'endodontics' && proc.endodontics) {
      const endo = proc.endodontics;
      const toothText = formatTeethList(endo.teeth);
      const titleMap: Record<EndodonticsData['subtype'], string> = {
        completed_rct: 'ROOT CANAL THERAPY',
        pulpal_debridement: 'PULPAL DEBRIDEMENT',
        step1_instrumentation: 'ENDODONTIC THERAPY — STEP 1 INSTRUMENTATION',
        step2_obturation: 'ENDODONTIC THERAPY — STEP 2 OBTURATION',
      };
      lines.push(`${titleMap[endo.subtype]} — TOOTH ${toothText}:`);
      lines.push(
        `- AAE Endodontic Diagnosis: Pulpal: ${endo.pulpalDiagnosis || '[Dr to confirm]'} | Apical: ${endo.apicalDiagnosis || '[Dr to confirm]'}.`
      );
      lines.push(
        `- Isolation: ${
          endo.rubberDamPlaced
            ? `${supplyCloset.rubberDam} placed and clamped with tight coronal seal.`
            : '[MANDATORY RUBBER DAM VERIFICATION PENDING].'
        }`
      );
      lines.push(
        `- Access & Working Length: Caries excavated, straight-line endodontic access established, canal orifices located, and working lengths determined via electronic apex locator & WL PA radiograph:`
      );
      endo.canals.forEach((c) => {
        lines.push(
          `  * Canal ${c.name}: WL ${c.workingLengthMm || '__'} mm (Ref: ${c.referencePoint || 'Cusp tip'}) | MAF: ${c.masterApicalFile || '__'}`
        );
      });
      lines.push(
        `- Cleaning & Shaping: Instrumented with ${endo.rotarySystemUsed || supplyCloset.rotarySystem} under copious irrigation with ${supplyCloset.irrigants}.`
      );
      if (endo.subtype === 'completed_rct' || endo.subtype === 'step2_obturation') {
        lines.push(
          `- Obturation & Coronal Seal: Canals dried with sterile paper points and obturated via ${endo.obturationUsed || supplyCloset.obturation} with ${endo.sealerUsed || supplyCloset.sealer}; orifice sealed and temporized with ${supplyCloset.tempAccessSeal}.`
        );
        lines.push(
          `- Radiographic & Occlusal Verification: ${
            endo.postOpVerified
              ? 'Post-op PA verified dense 3D obturation within 0–1mm of radiographic apex; occlusion reduced out of heavy contact; patient advised full-coverage crown is required promptly to prevent root fracture.'
              : '[Pending post-op PA & crown recommendation verification].'
          }`
        );
      } else {
        lines.push(
          `- Intracanal Medicament & Temporary Seal: Canals dried, medicated with ${supplyCloset.intracanalMedicament}, cotton/PTFE pellet placed, and temporized with ${supplyCloset.tempAccessSeal}.`
        );
        lines.push('- Occlusion & Follow-Up: Occlusion checked out of hyperocclusion; scheduled for completion of endodontic therapy.');
      }
      lines.push('- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Post-op percussion tenderness and crown protection precautions reviewed; advised to contact office or seek urgent care for fever, spreading facial swelling, uncontrolled bleeding, or difficulty swallowing/breathing; patient dismissed in stable condition.');
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      const surg = proc.surgicalGrafting;
      const toothText = formatTeethList(surg.teeth);
      lines.push(`EXTRACTION${surg.boneGraftEnabled ? ' & SOCKET PRESERVATION' : ''} — SITE ${toothText}:`);
      lines.push(`- Diagnosis / Non-Restorability: ${surg.diagnosis || '[Clinical reasoning — Dr to confirm]'}.`);
      const hasUpperPost = surg.teeth.some((t) => (t >= 1 && t <= 5) || (t >= 12 && t <= 16));
      const hasLowerPost = surg.teeth.some((t) => (t >= 17 && t <= 21) || (t >= 28 && t <= 32));
      const parqRisks = [
        'root tip fracture, alveolar osteitis, bleeding, infection, adjacent tooth/restoration trauma',
        hasUpperPost ? 'oroantral/sinus communication' : '',
        hasLowerPost ? 'IAN/lingual nerve paresthesia' : '',
      ]
        .filter(Boolean)
        .join('; ');
      lines.push(
        `- Surgical PARQ Consent: ${
          surg.parqReviewed
            ? `Procedures, alternatives, and risks (${parqRisks}) reviewed and informed consent obtained.`
            : '[PARQ Verification Pending].'
        }`
      );
      if (surg.extractionType.startsWith('Surgical')) {
        const critText =
          surg.surgicalCriteria.length > 0
            ? surg.surgicalCriteria.join('; ')
            : '[Specify surgical extraction criteria]';
        lines.push(`- Surgical Extraction: ${critText}. Tooth/roots atraumatically elevated and delivered; roots verified intact on visual inspection.`);
      } else {
        lines.push('- Simple Extraction: Syndesmotomy, controlled luxation with elevators, and forceps delivery; roots verified intact on visual inspection.');
      }
      if (surg.boneGraftEnabled) {
        const sutureText = surg.sutureUsed?.trim() || '[Suture type — Dr to confirm]';
        lines.push(
          `- Socket Preservation Bone Graft: ${
            surg.curettageVerified ? 'Socket thoroughly curetted and irrigated with sterile saline; ' : ''
          }packed ${surg.graftAmountCc || '__'} ${surg.boneGraftUsed || supplyCloset.boneGraft}.${
            surg.membraneEnabled
              ? ` Covered with ${surg.membraneUsed || supplyCloset.membrane}.`
              : ''
          } Closed with ${surg.sutureCount || '2'} ${surg.sutureTechnique} suture(s) using ${sutureText}.`
        );
      }
      lines.push(
        `- Hemostasis & Dismissal: ${
          surg.hemostasisDismissalChecked
            ? 'Patient tolerated procedure well (PTPW). Primary hemostasis confirmed prior to dismissal; sterile bite gauze placed and verbal/written post-op surgical instructions provided (avoid smoking/vaping, straws, vigorous rinsing, or spitting for 72 hours; contact office or seek urgent care immediately for fever, spreading facial swelling, uncontrolled bleeding, or difficulty swallowing/breathing).'
            : '[Pending hemostasis & post-op dismissal confirmation].'
        }`
      );
    } else if (proc.category === 'implants' && proc.implants) {
      const imp = proc.implants;
      const impSystem = imp.implantSystemUsed || supplyCloset.implantSystem;
      const siteText = formatTeethList(imp.teeth);
      const titleMap: Record<ImplantsData['stage'], string> = {
        stage1_placement: 'IMPLANT SURGICAL PLACEMENT',
        stage2_uncover: 'IMPLANT SECOND-STAGE UNCOVERY',
        scanbody_impression: 'IMPLANT SCANBODY DIGITAL IMPRESSION',
        implant_crown_delivery: 'IMPLANT CROWN DELIVERY',
      };
      lines.push(`${titleMap[imp.stage]} — SITE ${siteText}:`);
      if (imp.stage === 'stage1_placement') {
        lines.push(
          `- Pre-Op Planning: ${
            imp.cbctVerified ? 'CBCT 3D bone volume and prosthetic planning verified.' : '[CBCT check pending].'
          }`
        );
        lines.push(
          `- Surgical Protocol: ${imp.guideType || '[Guide TBD]'}; ${imp.flapType || '[Flap TBD]'}. Sequential osteotomy prepared under copious sterile irrigation.`
        );
        lines.push(
          `- Fixture Placement: Placed ${impSystem} (${imp.diameterLength || '[Size TBD]'}) with primary stability insertion torque of ${imp.insertionTorqueNcm || '__'} Ncm; ${imp.closureType || '[Closure TBD]'} placed.`
        );
        lines.push(
          `- Post-Op Verification: ${
            imp.postOpPaVerified
              ? 'Post-op PA radiograph confirmed optimal fixture angulation, depth, and anatomical clearance.'
              : '[Post-op PA check pending].'
          }`
        );
      } else if (imp.stage === 'stage2_uncover') {
        lines.push(
          `- Second-Stage Uncovery: Implant uncovered, cover screw removed, internal hex flushed, and ${impSystem} healing abutment (${imp.healingAbutmentSize || '[Size TBD]'}) hand-tightened; tissue contour verified.`
        );
      } else if (imp.stage === 'scanbody_impression') {
        lines.push(
          `- Digital Scanbody Impression: Healing abutment removed, ${impSystem} scanbody seated, ${
            imp.scanbodyPaVerified ? 'complete seating confirmed via PA radiograph, ' : ''
          }and ${supplyCloset.scanner} digital scan (implant site, opposing arch, buccal bite) captured with Shade ${imp.shade}. Healing abutment replaced.`
        );
      } else {
        const cleanRetention = (imp.retentionType || '[Retention TBD]')
          .replace(/\s*\([^)]*D\d{4}[^)]*\)/gi, '')
          .trim();
        lines.push(
          `- Prosthesis Try-In & Radiographic Seat: Healing abutment removed; ${cleanRetention} implant crown tried in; Shade ${imp.shade}, interproximal contacts, and emergence verified. ${
            imp.seatingPaVerified ? 'Seating PA radiograph confirmed complete passive seat.' : '[Seating PA pending].'
          }`
        );
        lines.push(
          `- Final Torque & Occlusion: Torqued to ${imp.finalTorqueNcm || '__'} Ncm per manufacturer protocol.${
            imp.retentionType.startsWith('Screw-retained') && imp.screwAccessSealed
              ? ` Screw access sealed with PTFE tape and ${supplyCloset.composite}.`
              : ''
          } ${
            imp.occlusionVerified
              ? 'Light centric shimstock occlusion and zero lateral/excursive interferences verified.'
              : '[Occlusion check pending].'
          }`
        );
      }
      lines.push('- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Implant care, follow-up schedule, and urgent return precautions (fever, spreading facial swelling, uncontrolled bleeding, or difficulty swallowing/breathing) reviewed; patient dismissed in stable condition.');
    } else if (proc.category === 'removable' && proc.removable) {
      const rem = proc.removable;
      const stepLabels: Record<RemovableData['visitStep'], string> = {
        visit1_prelim: 'VISIT 1 — PRELIMINARY IMPRESSIONS',
        visit2_final_imp: 'VISIT 2 — BORDER MOLDING & FINAL IMPRESSION',
        visit3_wax_tryin: 'VISIT 3 — WAX TRY-IN & ESTHETIC APPROVAL',
        visit4_delivery: 'VISIT 4 — PROSTHESIS FINAL DELIVERY',
        postop_adjustment: 'POST-OP PROSTHESIS ADJUSTMENT',
      };
      lines.push(
        `REMOVABLE PROSTHODONTICS — ${stepLabels[rem.visitStep]} — ${rem.arch || '[Arch TBD]'} ${rem.prosthesisType || '[Prosthesis TBD]'}:`
      );
      if (rem.visitStep === 'visit1_prelim') {
        const methodDesc =
          rem.prelimMethod === 'Digital Scan'
            ? `${supplyCloset.scanner} digital intraoral scan`
            : rem.prelimMethod === 'PVS'
              ? `PVS (${supplyCloset.prelimMatrix})`
              : 'Alginate preliminary impression';
        lines.push(`- Impression & Lab Rx: Captured ${methodDesc} with opposing registration and vertical dimension records; sent to ${supplyCloset.defaultLab}.`);
      } else if (rem.visitStep === 'visit2_final_imp') {
        lines.push(`- Border Molding & Final Impression: Custom tray extensions adjusted, physiological border molding completed, and final wash impression taken with ${rem.washMaterial}; sent to ${supplyCloset.defaultLab}.`);
      } else if (rem.visitStep === 'visit3_wax_tryin') {
        lines.push(`- Wax Try-In Evaluation: Verified VDO, centric relation, phonetics, midline, lip support, Tooth Shade ${rem.tryInShade}${rem.tryInMold ? `, and Mold ${rem.tryInMold}` : ''}.`);
        lines.push(
          `- Patient Esthetic Sign-Off: ${
            rem.tryInEstheticsVerified
              ? 'Patient viewed wax try-in in mirror and explicitly approved shade, tooth arrangement, midline, and esthetics prior to final lab processing.'
              : '[CRITICAL PATIENT TRY-IN APPROVAL PENDING].'
          }`
        );
      } else if (rem.visitStep === 'visit4_delivery') {
        lines.push(
          `- Delivery Protocol: ${
            rem.deliveryChecksVerified
              ? 'Intaglio surface evaluated with PIP paste and relieved as indicated; border extensions verified; centric and balanced occlusion adjusted; insertion/removal demonstrated and practiced by patient; oral hygiene and overnight care instructions provided.'
              : '[Delivery verification checklist pending].'
          }`
        );
      } else {
        lines.push(
          `- Sore Spot Adjustment: Tissue irritation localized via PIP / indelible transfer at: ${
            rem.soreSpotLocations.length > 0 ? rem.soreSpotLocations.join('; ') : '[Locations TBD]'
          }. Prosthesis adjusted, polished, and patient reported immediate comfort.`
        );
      }
      lines.push('- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Adaptation expectations, hygiene care, and follow-up reviewed; patient dismissed in stable condition.');
    } else if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
      const dg = proc.deliveriesGuards;
      if (dg.subtype === 'crown_bridge_delivery') {
        const toothText = formatTeethList(dg.teeth);
        lines.push(`FINAL CROWN / BRIDGE DELIVERY — TOOTH ${toothText}:`);
        lines.push(
          `- Try-In & Margin Verification: Provisional removed, prep cleaned with ${supplyCloset.disinfectant}; ${dg.restorationMaterial} restoration (Shade ${dg.shade}) tried in. ${
            dg.preCementPaVerified
              ? 'Pre-cementation radiograph verified complete marginal seating; margins closed and proximal contacts verified with floss.'
              : dg.preCementClinicalOnly
                ? 'Equigingival/supragingival margins clinically verified closed with explorer and proximal contacts verified with floss.'
                : '[Margin verification pending].'
          }${dg.patientEstheticApproved ? ' Patient viewed in mirror and approved shade/esthetics prior to cementation.' : ''}`
        );
        lines.push(
          `- Cementation & Cleanup: Intaglio treated via ${dg.intaglioProtocol || '[Protocol TBD]'}; cemented with ${dg.cementOverride || supplyCloset.finalCement}. ${
            dg.cementCleanupAttested
              ? 'Tack-cured and all excess cement cleared from sulcus; interproximal contacts verified with floss; centric and excursive occlusion balanced.'
              : '[Cement cleanup & occlusion attestation pending].'
          }`
        );
      } else {
        lines.push(
          `APPLIANCE DELIVERY — ${dg.guardArch || '[Arch TBD]'} ${dg.guardType || '[Appliance TBD]'}:`
        );
        lines.push(
          `- Delivery & Fit Verification: Fabricated via ${supplyCloset.defaultLab}. ${
            dg.guardVerified
              ? 'Retention and soft-tissue comfort verified; bilateral posterior contacts and anterior guidance adjusted; home cleaning and wear schedule reviewed with patient.'
              : '[Appliance delivery check pending].'
          }`
        );
      }
      lines.push(
        dg.subtype === 'crown_bridge_delivery'
          ? '- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Discussed with patient that mild thermal or biting sensitivity is normal while settling; advised to contact office if bite feels high or symptoms persist; patient dismissed in stable condition.'
          : '- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Appliance wear, home cleaning, and follow-up care instructions reviewed; patient dismissed in stable condition.'
      );
    } else if (proc.category === 'whitening' && proc.whitening) {
      const wh = proc.whitening;
      const labelMap: Record<WhiteningData['subtype'], string> = {
        in_office_whitening: 'IN-OFFICE WHITENING',
        kor_takehome_scan: 'WHITENING SCAN / IMPRESSIONS',
        take_home_delivery: 'TAKE-HOME WHITENING KIT DELIVERY',
      };
      lines.push(`${labelMap[wh.subtype]} — ${wh.systemBrand || supplyCloset.whiteningSystems}:`);
      lines.push(
        `- Pre-Op Clearance & Consent: ${
          wh.tissueAndConsentVerified
            ? 'Healthy gingival tissue and caries-free anterior teeth verified; informed consent reviewed regarding transient thermal sensitivity and existing restorations not changing color.'
            : '[Tissue clearance & consent pending].'
        }`
      );
      if (wh.subtype === 'in_office_whitening') {
        lines.push(
          `- Shades & Clinical Protocol: Pre-Op Shade ${wh.preOpShade || '__'} -> Post-Op Shade ${wh.postOpShade || '__'}. Completed ${wh.cyclesCount} x ${wh.minutesPerCycle || '15'}-minute cycles; applied ${wh.desensitizer}.${
            wh.postOpDietReviewed
              ? ' Lip/cheek retraction and gingival barrier verified intact with zero leaks; 48-hour white diet and sensitivity instructions reviewed.'
              : ''
          }`
        );
      } else if (wh.subtype === 'kor_takehome_scan') {
        lines.push(
          `- Scan & Records: Pre-Op Shade ${wh.preOpShade || '__'} recorded; ${supplyCloset.scanner} digital scans captured for custom whitening tray fabrication.`
        );
      } else {
        lines.push(
          `- Kit Delivery: Pre-Op Shade ${wh.preOpShade || '__'} recorded; custom trays checked for adaptation and gingival clearance; whitening syringes, wear regimen, and sensitivity management instructions provided.`
        );
      }
      lines.push('- Post-Op & Dismissal: Patient tolerated procedure well (PTPW). Transient sensitivity and home care instructions reviewed; patient dismissed in stable condition.');
    } else if (proc.category === 'exams' && proc.exams) {
      const ex = proc.exams;
      const isProblem = ex.subtype === 'limited_d0140' || ex.subtype === 'detailed_d0160';
      const siteStr =
        ex.teeth.length > 0
          ? `TOOTH ${formatTeethList(ex.teeth)}${ex.regionNote.trim() ? ` (${ex.regionNote.trim()})` : ''}`
          : ex.regionNote.trim() || (isProblem ? '[Site Required]' : 'FULL MOUTH');
      const titleMap: Record<ExamsData['subtype'], string> = {
        limited_d0140: 'LIMITED / PROBLEM-FOCUSED ORAL EVALUATION',
        comp_d0150: 'COMPREHENSIVE ORAL EVALUATION',
        periodic_d0120: 'PERIODIC ORAL EVALUATION',
        detailed_d0160: 'DETAILED & EXTENSIVE ORAL EVALUATION',
      };
      lines.push(`${titleMap[ex.subtype]} — ${siteStr}:`);

      const multiTestLines = formatDiagnosticTestRows(ex.diagnosticTests ?? []);
      if (multiTestLines.length === 0) {
        const legacyParts: string[] = [];
        if (ex.coldTest && ex.coldTest !== 'Not Tested') legacyParts.push(`Cold: ${ex.coldTest}`);
        if (ex.percussionTest && ex.percussionTest !== 'Not Tested') legacyParts.push(`Percussion: ${ex.percussionTest}`);
        if (ex.palpationTest && ex.palpationTest !== 'Not Tested') legacyParts.push(`Palpation: ${ex.palpationTest}`);
        if (ex.biteTest && ex.biteTest !== 'Not Tested') legacyParts.push(`Bite: ${ex.biteTest}`);
        if (legacyParts.length > 0) {
          multiTestLines.push(legacyParts.join(' | '));
        }
      }

      const cleanExamRads = ex.radiographsTaken
        .filter((r) => getXrayModalityKey(r) !== 'none')
        .map(stripCdtFromRadiographLabel);
      const radTakenList =
        cleanExamRads.length > 0
          ? cleanExamRads.join(', ')
          : ex.radiographsTaken.length > 0
            ? ex.radiographsTaken.map(stripCdtFromRadiographLabel).join(', ')
            : '';
      const radNoteSuffix =
        !baselineXraysNoteMerged && xraysNote && cleanExamRads.length > 0
          ? ` (${xraysNote})`
          : '';
      if (!baselineXraysNoteMerged && xraysNote && cleanExamRads.length > 0) {
        baselineXraysNoteMerged = true;
      }

      if (isProblem) {
        const nonDupComplaints = baselineCC
          ? ex.chiefComplaints.filter((cc) => !isDuplicateChiefComplaint(cc, baselineCC))
          : ex.chiefComplaints;
        const rawHpiText = ex.hpiNotes.trim();
        const hpiText =
          baselineCC && rawHpiText && isDuplicateChiefComplaint(rawHpiText, baselineCC)
            ? ''
            : rawHpiText;
        const extraCcParts = [...nonDupComplaints, ...(hpiText ? [hpiText] : [])];

        if (extraCcParts.length > 0) {
          lines.push(
            baselineCC
              ? `- HPI Onset & Symptom Details: ${extraCcParts.join('; ')}.`
              : `- Chief Complaint & HPI: ${extraCcParts.join('; ')}.`
          );
        } else if (!baselineCC) {
          lines.push('- Chief Complaint & HPI: [Chief Complaint Required].');
        }

        if (radTakenList) {
          const radOut = `${radTakenList}${radNoteSuffix}`;
          if (ex.radiographicFindings.length > 0) {
            lines.push(
              `- Radiographs & Interpretation: ${radOut} — ${ex.radiographicFindings.join('; ')}.`
            );
          } else {
            lines.push(`- Radiographs Taken: ${radOut}.`);
          }
        } else if (ex.radiographicFindings.length > 0) {
          lines.push(`- Radiographic Interpretation: ${ex.radiographicFindings.join('; ')}.`);
        } else if (xraysToday.length === 0) {
          lines.push('- Radiographs Taken: Existing radiographs reviewed.');
        }

        const hasDrSection =
          multiTestLines.length > 0 ||
          ex.clinicalFindings.length > 0 ||
          ex.diagnoses.length > 0 ||
          ex.txPlanItems.length > 0 ||
          Boolean(ex.customPlanNotes.trim()) ||
          ex.examDiscussedVerified;

        if (!hasDrSection) {
          lines.push(
            '- Doctor Clinical Evaluation: Assistant intake documented; Doctor exam findings, working diagnosis, and treatment plan to be completed in Dr Review.'
          );
        } else {
          if (ex.clinicalFindings.length > 0) {
            lines.push(`- Clinical Exam Findings: ${ex.clinicalFindings.join('; ')}.`);
          }
          if (multiTestLines.length > 0) {
            lines.push('- Diagnostic & Vitality Testing:');
            multiTestLines.forEach((row) => lines.push(`  * ${row}`));
          }
          if (ex.diagnoses.length > 0) {
            lines.push(`- Assessment / Working Diagnosis: ${ex.diagnoses.join('; ')}.`);
          }
          const planParts = [...ex.txPlanItems];
          if (ex.customPlanNotes.trim()) planParts.push(ex.customPlanNotes.trim());
          if (planParts.length > 0) {
            lines.push(`- Treatment Plan & Next Steps: ${planParts.join('; ')}.`);
          }
          if (ex.examDiscussedVerified) {
            lines.push(
              '- Patient Discussion & Dismissal: Clinical findings, radiographic interpretation, diagnosis, and treatment options/risks reviewed with patient; urgent red-flag return precautions (fever, spreading facial swelling, difficulty swallowing/breathing) provided; dismissed in stable condition.'
            );
          }
        }
      } else {
        if (radTakenList) {
          lines.push(`- Radiographs: ${radTakenList}${radNoteSuffix}.`);
        } else if (xraysToday.length === 0) {
          lines.push('- Radiographs: Radiographs reviewed as indicated.');
        }

        const hasRoutineDr =
          ex.eoIoFindings.length > 0 ||
          Boolean(ex.perioScreening) ||
          ex.txPlanItems.length > 0 ||
          Boolean(ex.customPlanNotes.trim()) ||
          ex.examDiscussedVerified;

        if (!hasRoutineDr) {
          lines.push(
            '- Doctor Evaluation: Assistant intake documented; Doctor EO/IO screening, periodontal assessment, and treatment/recare plan to be completed in Dr Review.'
          );
        } else {
          if (ex.eoIoFindings.length > 0) {
            lines.push(`- EO/IO & Oral Cancer Screening: ${ex.eoIoFindings.join('; ')}.`);
          }
          if (ex.perioScreening) {
            lines.push(`- Periodontal Screening: ${ex.perioScreening}.`);
          }
          const planParts = [...ex.txPlanItems];
          if (ex.customPlanNotes.trim()) planParts.push(ex.customPlanNotes.trim());
          if (planParts.length > 0) {
            lines.push(`- Findings & Treatment Plan: ${planParts.join('; ')}.`);
          }
          if (ex.examDiscussedVerified) {
            lines.push(
              '- Patient Discussion & Dismissal: Exam findings, periodontal status, and recommended treatment/recare interval reviewed with patient; questions answered; dismissed in stable condition.'
            );
          }
        }
      }
    } else if (proc.scaffold) {
      const procTitle =
        proc.scaffold.customTitle?.trim() || catMeta?.title || 'Custom Procedure';
      const teethStr =
        proc.scaffold.teeth.length > 0
          ? `TOOTH ${formatTeethList(proc.scaffold.teeth)}`
          : proc.scaffold.archOrRegion.trim() || '[Site/Region Required]';
      lines.push(`${procTitle.toUpperCase()} — ${teethStr}:`);
      if (proc.scaffold.summaryNotes.trim()) {
        lines.push(`- Procedure & Clinical Narrative: ${proc.scaffold.summaryNotes.trim().replace(/\.+$/, '')}.`);
      } else {
        lines.push(`- Procedure & Clinical Narrative: [Enter specific chairside findings, technique, & materials for ${procTitle}].`);
      }
      lines.push('- Isolation & Dismissal: Appropriate clinical isolation maintained; patient tolerated procedure well (PTPW), post-op and urgent return precautions reviewed, and dismissed in stable condition.');
    }
  });

  // Prescriptions
  if (session.smartRx.enabled && session.smartRx.selectedPresetIds.length > 0) {
    lines.push('');
    lines.push('PRESCRIPTIONS TRANSMITTED:');
    const indication =
      session.smartRx.customIndication.trim() || session.smartRx.indication || 'Odontogenic infection';
    lines.push(`- Clinical Indication: ${indication}`);
    let hasControlled = false;
    for (const id of session.smartRx.selectedPresetIds) {
      const rx = rxLibrary.find((r) => r.id === id);
      if (rx) {
        lines.push(`- Rx: ${rx.medication} | Disp: ${rx.disp} | Sig: ${rx.sig}`);
        if (isControlledRxPreset(rx)) {
          hasControlled = true;
        }
      }
    }
    if (hasControlled) {
      if (session.smartRx.pmpChecked === 'yes') {
        lines.push(`- ${PMP_COUNSELING_TEXT}`);
      } else {
        lines.push('- [PMP Check & Opioid Counseling Required]');
      }
    }
  }

  // Compromised Tx Shield
  if (
    session.compromisedTx.enabled &&
    (session.compromisedTx.declinedItems.length > 0 || session.compromisedTx.customDeclinedText.trim())
  ) {
    lines.push('');
    lines.push('INFORMED REFUSAL / COMPROMISED TREATMENT SHIELD:');
    const refusedList = [...session.compromisedTx.declinedItems];
    if (session.compromisedTx.customDeclinedText.trim()) {
      refusedList.push(session.compromisedTx.customDeclinedText.trim());
    }
    lines.push(
      `- Ideal recommended care and specific clinical risks (including structural fracture, recurrent decay, ridge resorption, infection, or tooth loss) were thoroughly explained to the patient. Patient declined: ${refusedList.join('; ')}. Patient elected compromised/alternative pathway with full understanding of risks.`
    );
  }

  const nvText = session.nextVisit?.trim() || '[Next Visit]';
  lines.push('');
  lines.push(`NV: ${nvText}`);
  lines.push(
    `PROVIDER: ${session.provider} | ASSISTANT: ${assistantDisplay}`
  );

  return stripCdtCodesFromClinicalNote(lines.join('\n'));
}

export function formatDrExamAddendum(
  addendum: DrExamAddendumData,
  provider: string
): string {
  const sections: string[] = [];

  const eoIo = [
    ...addendum.eoIoFindings,
    ...(addendum.eoIoCustom.trim() ? [addendum.eoIoCustom.trim()] : []),
  ];
  if (eoIo.length > 0) {
    sections.push(`- EO/IO & Perio Exam: ${eoIo.join('; ')}.`);
  }

  const testLines = formatDiagnosticTestRows(addendum.diagnosticTests ?? []);
  if (testLines.length > 0) {
    sections.push(`- Multi-Tooth Diagnostic / Cold Testing: ${testLines.join('; ')}.`);
  }

  const rad = [
    ...addendum.radiographicFindings,
    ...(addendum.radiographicCustom.trim() ? [addendum.radiographicCustom.trim()] : []),
  ];
  if (rad.length > 0) {
    sections.push(`- Radiographic Interpretation: ${rad.join('; ')}.`);
  }

  if (addendum.structuralJustifications && addendum.structuralJustifications.length > 0) {
    sections.push(
      `- Structural Justification: ${addendum.structuralJustifications.join('; ')}.`
    );
  }

  const dx = [
    ...addendum.diagnoses,
    ...(addendum.diagnosisCustom.trim() ? [addendum.diagnosisCustom.trim()] : []),
  ];
  if (dx.length > 0) {
    sections.push(`- Clinical Diagnosis & Prognosis: ${dx.join('; ')}.`);
  }

  const plan = [
    ...addendum.txPlans,
    ...(addendum.txPlanCustom.trim() ? [addendum.txPlanCustom.trim()] : []),
  ];
  if (plan.length > 0) {
    sections.push(`- Treatment Plan & Sequencing: ${plan.join('; ')}.`);
  }

  if (addendum.recallInterval) {
    sections.push(`- Recommended Recall Interval: ${addendum.recallInterval}.`);
  }

  if (addendum.doctorFreeText.trim()) {
    sections.push(`- Additional Doctor Notes: ${addendum.doctorFreeText.trim()}`);
  }

  if (sections.length === 0) return '';
  sections.push(`- Exam Verified By: ${provider}`);
  return sections.join('\n');
}

export function getDrExamAddedLabels(addendum: DrExamAddendumData): string[] {
  const labels: string[] = [];
  if (addendum.eoIoFindings.length > 0 || addendum.eoIoCustom.trim()) {
    labels.push('EO/IO & Perio');
  }
  const testLines = formatDiagnosticTestRows(addendum.diagnosticTests ?? []);
  if (testLines.length > 0) {
    labels.push('Cold / Vitality Testing');
  }
  if (addendum.radiographicFindings.length > 0 || addendum.radiographicCustom.trim()) {
    labels.push('Radiographs');
  }
  if ((addendum.structuralJustifications ?? []).length > 0) {
    labels.push('Structural Justification');
  }
  if (addendum.diagnoses.length > 0 || addendum.diagnosisCustom.trim()) {
    labels.push('Diagnosis & Prognosis');
  }
  if (addendum.txPlans.length > 0 || addendum.txPlanCustom.trim()) {
    labels.push('Treatment Plan');
  }
  if (addendum.recallInterval) {
    labels.push(`Recall (${addendum.recallInterval})`);
  }
  if (addendum.doctorFreeText.trim()) {
    labels.push('Dr. Clinical Note');
  }
  return labels;
}

export function incorporateDrExamDeterministically(
  baseNote: string,
  addendum: DrExamAddendumData,
  provider: string
): { updatedNote: string; addedLabels: string[] } {
  const examSummary = formatDrExamAddendum(addendum, provider);
  const addedLabels = getDrExamAddedLabels(addendum);
  if (!examSummary.trim()) {
    return { updatedNote: baseNote, addedLabels: [] };
  }

  const blockHeader = 'DOCTOR EXAM & CLINICAL JUDGMENT:';
  const blockText = `${blockHeader}\n${examSummary}`;

  // Strip any previous deterministic Doctor Exam section so re-applying updates cleanly without duplicating
  const cleaned = baseNote
    .replace(/\n{0,2}DOCTOR EXAM & CLINICAL JUDGMENT:\n[\s\S]*?(?=\n{1,2}(?:NV:|PROVIDER:)|$)/g, '')
    .trim();

  const bottomMatch = cleaned.match(/\n+(?:NV:|PROVIDER:)\s/);
  if (bottomMatch && typeof bottomMatch.index === 'number') {
    const beforeBottom = cleaned.slice(0, bottomMatch.index).trimEnd();
    const bottomLines = cleaned.slice(bottomMatch.index).trimStart();
    return {
      updatedNote: `${beforeBottom}\n\n${blockText}\n\n${bottomLines}`,
      addedLabels,
    };
  }

  return {
    updatedNote: cleaned ? `${cleaned}\n\n${blockText}` : blockText,
    addedLabels,
  };
}

export function auditQueueNoteDeterministically(
  note: string,
  item?: DrQueueItem
): { missingFlags: string[]; score: number; alreadyDocumented: { eoIo: boolean; radiographs: boolean; structural: boolean; diagnosis: boolean; txPlan: boolean; vitality: boolean } } {
  const lower = note.toLowerCase();
  const procs = item?.sessionSnapshot?.procedures ?? [];
  const isCrownOrCore = Boolean(
    procs.some(
      (p) => p.category === 'crown_bridge' || p.category === 'deliveries_guards'
    ) || /crown|buildup|d274|d275|d279|d2950/i.test(note)
  );
  const hasEndoProc = procs.some((p) => p.category === 'endodontics');
  const hasProblemExam = procs.some(
    (p) =>
      p.category === 'exams' &&
      (p.exams?.subtype === 'limited_d0140' || p.exams?.subtype === 'detailed_d0160')
  );
  const hasExamProc = procs.some((p) => p.category === 'exams');
  const painOrPulpCueRe =
    /toothache|spontaneous|cold|sweet|lingering|throb|swelling|abscess|fistula|sinus tract|pulp|endo|rct|percussion|necrosis|parl|d33/i;
  const needsVitalityTesting =
    hasEndoProc ||
    (hasProblemExam && painOrPulpCueRe.test(lower)) ||
    (!procs.length && /endo|rct|toothache|cold sensitivity|lingering|d33/i.test(lower));

  const hasVitals =
    (/bp\s*\d{2,3}\s*\/\s*\d{2,3}/i.test(note) ||
      /blood pressure not obtained|bp not obtained|bp not required|bp deferred|patient declined blood pressure|vitals\s+(?:within\s+normal\s+limits|wnl|not indicated)/i.test(
        note
      )) &&
    !/bp\s+__+\s*\/\s*__+/i.test(note) &&
    !/\[.*bp.*\]/i.test(note);
  const hasUnresolvedPlaceholders = Array.from(note.matchAll(/\[([^\]]{4,85})\]/g)).some(
    (m) => !isCalculatedDosageBracket(m[0])
  );
  const hasAnatomyMismatch =
    /\b(LL|LR)\s+via\s+(ASA|MSA|PSA|Greater Palatine|GP|Nasopalatine|NP)\b/i.test(note) ||
    /\b(UL|UR)\s+via\s+(IANB|Gow-Gates|Akinosi|Vazirani-Akinosi|Mental)\b/i.test(note);
  const hasEoIo =
    /eo\/io|oral cancer|soft tissue|gingiv|periodontal probing|wnl/i.test(lower);
  const hasRadiographs =
    /radiograph|pa\/bw|pa\b|bw\b|bwx|cbct|parl|lamina dura|pre-op diagnostics|x-rays taken today/i.test(lower);
  const hasStructural =
    /structural justification|>50% missing|recurrent caries|fractured|craze|post-endo/i.test(lower);
  const hasDiagnosis =
    /diagnosis|prognosis|pulpitis|necrosis|apical|caries|restorable|non-restorable|asymptomatic|debonded|cracked/i.test(lower);
  const hasResolvedNv = /nv:\s*(?!\[)[^\n]+/i.test(lower);
  const hasTxPlan = hasExamProc
    ? /treatment plan|tx plan|recall|recare|hygiene|proceed with|recommend|monitor|refer|scheduled|next steps/i.test(
        lower
      ) || hasResolvedNv
    : /treatment plan|tx plan|post-op|follow-up|recall|proceed with|monitor|refer|next steps/i.test(
        lower
      ) || hasResolvedNv;
  const hasVitality =
    /cold:|percussion|palpation|bite:|vitality|control/i.test(lower);

  const hasControlledRx = CONTROLLED_MED_NAME_RE.test(note);
  const hasPmpChecked = /pmp checked:\s*yes/i.test(note);

  const missingFlags: string[] = [];
  if (!hasVitals) {
    missingFlags.push('Medical Hx / Pre-op Vitals (BP/HR) not documented.');
  }
  if (hasAnatomyMismatch) {
    missingFlags.push('Anatomical contradiction between anesthesia quadrant and injection route.');
  }
  if (hasUnresolvedPlaceholders) {
    missingFlags.push('Unresolved chart placeholder(s) (e.g., [Tooth # Not Selected] or [Side/Quad Required]) remain.');
  }
  if (hasControlledRx && !hasPmpChecked) {
    missingFlags.push('Controlled substance prescribed — PMP verification & opioid counseling not documented.');
  }
  if (hasExamProc && !hasEoIo) {
    missingFlags.push('Doctor EO/IO & Oral Cancer Screening findings not yet documented.');
  }
  if (!hasRadiographs) {
    missingFlags.push('Radiographic interpretation (PA/BW/CBCT findings) not documented.');
  }
  if (isCrownOrCore && !hasStructural) {
    missingFlags.push('Structural justification (>50% loss, fracture, recurrent caries) missing for Crown/Core.');
  }
  if (needsVitalityTesting && !hasVitality) {
    missingFlags.push('Cold / Percussion / Palpation / Bite testing (with control tooth) not recorded.');
  }
  if (!hasDiagnosis) {
    missingFlags.push('Clinical / Pulpal / Periapical diagnosis & prognosis not documented.');
  }
  if (!hasTxPlan) {
    missingFlags.push('Definitive treatment plan, recall interval, or patient discussion missing.');
  }

  const totalChecks =
    6 +
    (hasExamProc ? 1 : 0) +
    (isCrownOrCore ? 1 : 0) +
    (needsVitalityTesting ? 1 : 0) +
    (hasControlledRx ? 1 : 0);
  const score = Math.max(
    20,
    Math.min(100, Math.round(((totalChecks - missingFlags.length) / totalChecks) * 100))
  );

  return {
    missingFlags,
    score,
    alreadyDocumented: {
      eoIo: hasEoIo,
      radiographs: hasRadiographs,
      structural: hasStructural,
      diagnosis: hasDiagnosis,
      txPlan: hasTxPlan,
      vitality: hasVitality,
    },
  };
}

export function summarizeSessionShortLabel(session: OperatorySession): string {
  const procLabels = session.procedures.map((p) => {
    const meta = PROCEDURE_CATEGORIES.find((c) => c.id === p.category);
    if (p.category === 'crown_bridge' && p.crownBridge) {
      const teeth =
        p.crownBridge.teeth.length > 0
          ? p.crownBridge.teeth.map((t) => `#${t}`).join(',')
          : '';
      const typeLabel =
        p.crownBridge.subtype === 'crown_delivery'
          ? 'Crown Seat'
          : p.crownBridge.subtype === 'bridge_prep'
            ? 'Bridge Prep'
            : 'Crown Prep';
      return teeth ? `${teeth} ${typeLabel}` : typeLabel;
    }
    if (p.category === 'direct_restorative' && p.directRestorative) {
      const dr = p.directRestorative;
      const allTeeth = [
        ...dr.teeth.map((t) => `#${t}`),
        ...dr.primaryTeeth.map((pt) => `#${pt}`),
      ];
      const teeth = allTeeth.length > 0 ? allTeeth.join(',') : '';
      const surf = dr.surfaces.length > 0 ? ` ${dr.surfaces.join('')}` : '';
      return teeth ? `${teeth}${surf} Comp` : 'Composite';
    }
    if (p.category === 'endodontics' && p.endodontics) {
      const endo = p.endodontics;
      const teeth =
        endo.teeth.length > 0 ? endo.teeth.map((t) => `#${t}`).join(',') : '';
      const labelMap = {
        completed_rct: 'RCT',
        pulpal_debridement: 'Debridement',
        step1_instrumentation: 'Endo Step 1',
        step2_obturation: 'Endo Obturation',
      } as const;
      return teeth ? `${teeth} ${labelMap[endo.subtype]}` : labelMap[endo.subtype];
    }
    if (p.category === 'surgical_grafting' && p.surgicalGrafting) {
      const surg = p.surgicalGrafting;
      const teeth =
        surg.teeth.length > 0 ? surg.teeth.map((t) => `#${t}`).join(',') : '';
      const lbl = surg.boneGraftEnabled ? 'Ext + Graft' : 'Extraction';
      return teeth ? `${teeth} ${lbl}` : lbl;
    }
    if (p.category === 'implants' && p.implants) {
      const imp = p.implants;
      const teeth =
        imp.teeth.length > 0 ? imp.teeth.map((t) => `#${t}`).join(',') : '';
      const stageMap = {
        stage1_placement: 'Implant',
        stage2_uncover: 'Uncovery',
        scanbody_impression: 'Implant Scan',
        implant_crown_delivery: 'Implant Crown',
      } as const;
      return teeth ? `${teeth} ${stageMap[imp.stage]}` : stageMap[imp.stage];
    }
    if (p.category === 'removable' && p.removable) {
      return [p.removable.arch, p.removable.prosthesisType || 'Removable']
        .filter(Boolean)
        .join(' ');
    }
    if (p.category === 'deliveries_guards' && p.deliveriesGuards) {
      const dg = p.deliveriesGuards;
      if (dg.subtype === 'crown_bridge_delivery') {
        const teeth =
          dg.teeth.length > 0 ? dg.teeth.map((t) => `#${t}`).join(',') : '';
        return teeth ? `${teeth} Seat` : 'Crown Delivery';
      }
      return [dg.guardArch, dg.guardType || 'Guard'].filter(Boolean).join(' ');
    }
    if (p.category === 'whitening' && p.whitening) {
      return 'Whitening';
    }
    if (p.category === 'exams' && p.exams) {
      const ex = p.exams;
      const site =
        ex.teeth.length > 0
          ? ex.teeth.map((t) => `#${t}`).join(',')
          : ex.regionNote.trim() || '';
      const subMap = {
        limited_d0140: 'Limited Exam',
        comp_d0150: 'Comp Exam',
        periodic_d0120: 'Periodic Exam',
        detailed_d0160: 'Detailed Exam',
      } as const;
      return site ? `${site} ${subMap[ex.subtype]}` : subMap[ex.subtype];
    }
    if (p.scaffold) {
      const title =
        p.scaffold.customTitle?.trim() || meta?.title || 'One-Off Case';
      const site =
        p.scaffold.teeth.length > 0
          ? p.scaffold.teeth.map((t) => `#${t}`).join(',')
          : p.scaffold.archOrRegion.trim();
      return site ? `${site} ${title}` : title;
    }
    return meta?.title || 'New Visit';
  });

  return procLabels.length > 0 ? procLabels.join(' + ') : 'New Visit';
}

export function generateClaimNarrative(
  session: OperatorySession,
  settings: ClinicSettings
): string {
  const blocks: string[] = [];
  const closet = settings.supplyCloset;

  for (const proc of session.procedures) {
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      const cb = proc.crownBridge;
      const teethStr =
        cb.teeth.length > 0 ? cb.teeth.map((t) => `#${t}`).join(', ') : '[Tooth #]';
      const reasons =
        cb.structuralJustifications.length > 0
          ? cb.structuralJustifications.join('; ')
          : 'extensive loss of coronal tooth structure (>50%) and compromised cuspal integrity';
      const cbConfirmParts: string[] = [];
      if (cb.subtype !== 'crown_delivery') {
        if (cb.bwCariesConfirmed) cbConfirmParts.push('BW reviewed and caries confirmed');
        if (cb.clinicallyConfirmed) cbConfirmParts.push('clinically confirmed');
      }
      const cbConfirmNote =
        cbConfirmParts.length > 0 ? ` (${cbConfirmParts.join('; ')})` : '';
      const radText = cb.preOpVerified
        ? `Pre-operative ${cb.radiographType} radiographs reviewed${cbConfirmNote} verifying adequate periodontal support and absence of untreated periapical pathology.`
        : `Pre-operative diagnostic imaging reviewed${cbConfirmNote}.`;
      const coreText = cb.coreBuildupEnabled
        ? ` Separate D2950 core buildup (${cb.coreMaterialUsed || closet.coreMaterial}) was medically necessary due to ${cb.coreBuildupIndication || 'insufficient remaining coronal dentin'} to establish retention and resistance form distinct from the definitive crown preparation.`
        : '';
      blocks.push(
        `${cb.cdtCode} (${teethStr}): Full-coverage ${cb.crownMaterial || closet.defaultCrownMaterial} restoration was clinically indicated due to ${reasons}. ${radText}${coreText}`
      );
    } else if (proc.category === 'direct_restorative' && proc.directRestorative) {
      const dr = proc.directRestorative;
      const teethList = [
        ...dr.teeth.map((t) => `#${t}`),
        ...dr.primaryTeeth.map((pt) => `#${pt}`),
      ];
      const teethStr = teethList.length > 0 ? teethList.join(', ') : '[Tooth #]';
      const allDrIds = [
        ...dr.teeth.map((t) => String(t)),
        ...dr.primaryTeeth.map((p) => p.toUpperCase()),
      ];
      const drConfirmParts: string[] = [];
      if (dr.bwCariesConfirmed) drConfirmParts.push('X-rays reviewed');
      if (dr.clinicallyConfirmed) drConfirmParts.push('clinically confirmed');
      const drConfirmNote =
        drConfirmParts.length > 0 ? ` (${drConfirmParts.join('; ')})` : '';

      if (allDrIds.length > 1) {
        allDrIds.forEach((tid) => {
          const entry = dr.perToothDetails?.[tid];
          const tSurfs = entry?.surfaces?.length ? entry.surfaces : dr.surfaces;
          const tSurfStr =
            tSurfs.length > 0 ? formatSurfacesForTooth(tSurfs, tid) : '[Surfaces]';
          const tCdt = computeSingleToothRestorativeCdt(tid, tSurfs.length).code;
          const tDiag = entry?.diagnosis || dr.diagnosis || 'clinically/radiographically evident caries';
          const tDepth = entry?.cariesDepth || dr.cariesDepth || 'dentin';
          const tComp = entry?.composite || dr.compositeUsed || closet.composite;
          blocks.push(
            `${tCdt} (#${tid} ${tSurfStr}): Direct resin-based composite restoration indicated for ${tDiag}${drConfirmNote} extending into ${tDepth}. Complete caries excavation verified prior to selective enamel etch & adhesive layering (${tComp}).`
          );
        });
      } else {
        const surfStr =
          dr.surfaces.length > 0
            ? formatSurfacesForTooth(dr.surfaces, allDrIds[0])
            : '[Surfaces]';
        const cdt = computeDirectRestorativeCdt(dr).code;
        blocks.push(
          `${cdt} (${teethStr} ${surfStr}): Direct resin-based composite restoration indicated for ${dr.diagnosis || 'clinically/radiographically evident caries'}${drConfirmNote} extending into ${dr.cariesDepth || 'dentin'}. Complete caries excavation verified prior to selective enamel etch & adhesive layering (${dr.compositeUsed || closet.composite}).`
        );
      }
    } else if (proc.category === 'endodontics' && proc.endodontics) {
      const endo = proc.endodontics;
      const teethStr =
        endo.teeth.length > 0 ? endo.teeth.map((t) => `#${t}`).join(', ') : '[Tooth #]';
      const cdt = computeEndodonticsCdt(endo).code;
      blocks.push(
        `${cdt} (${teethStr}): Endodontic therapy medically necessary for pulpal diagnosis of ${endo.pulpalDiagnosis || 'irreversible pulpitis/necrosis'} with apical diagnosis of ${endo.apicalDiagnosis || 'apical periodontitis'}. Completed under rubber dam isolation with working length verification and biocompatible obturation (${endo.sealerUsed || closet.sealer}).`
      );
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      const surg = proc.surgicalGrafting;
      const teethStr =
        surg.teeth.length > 0 ? surg.teeth.map((t) => `#${t}`).join(', ') : '[Site]';
      const cdts = computeSurgicalCdt(surg);
      const codeStr = cdts.map((c) => c.code).join(' + ') || 'D7140';
      const criteria =
        surg.extractionType === 'Surgical Extraction (D7210)' && surg.surgicalCriteria.length > 0
          ? ` Surgical elevation required: ${surg.surgicalCriteria.join('; ')}.`
          : '';
      const graftText = surg.boneGraftEnabled
        ? ` Socket preservation graft (D7953 — ${surg.graftAmountCc || '0.5cc'} ${surg.boneGraftUsed || closet.boneGraft}) placed to prevent alveolar ridge collapse.`
        : '';
      blocks.push(
        `${codeStr} (${teethStr}): Extraction indicated due to non-restorable prognosis (${surg.diagnosis || 'structural/periodontal failure'}).${criteria}${graftText}`
      );
    } else if (proc.category === 'implants' && proc.implants) {
      const imp = proc.implants;
      const teethStr =
        imp.teeth.length > 0 ? imp.teeth.map((t) => `#${t}`).join(', ') : '[Site]';
      const cdt = computeImplantsCdt(imp);
      blocks.push(
        `${cdt.code} (${teethStr}): Implant therapy (${imp.stage.replace(/_/g, ' ')}) performed using ${imp.implantSystemUsed || closet.implantSystem}; radiographic/CBCT bone volume and anatomical clearances verified prior to treatment.`
      );
    } else if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
      const dg = proc.deliveriesGuards;
      const cdt = computeDeliveriesGuardsCdt(dg);
      if (dg.subtype === 'crown_bridge_delivery') {
        const teethStr =
          dg.teeth.length > 0 ? dg.teeth.map((t) => `#${t}`).join(', ') : '[Tooth #]';
        blocks.push(
          `${cdt.code} (${teethStr}): Definitive ${dg.restorationMaterial || closet.defaultCrownMaterial} crown seated after radiographic/clinical verification of closed margins, interproximal contacts, and occlusion.`
        );
      } else {
        blocks.push(
          `${cdt.code} (${dg.guardArch || 'Arch'} ${dg.guardType || 'Occlusal Guard'}): Custom hard/occlusal orthotic fabricated and adjusted to protect dentition and TMJ structures against parafunctional bruxism/attrition.`
        );
      }
    } else if (proc.category === 'exams' && proc.exams) {
      const ex = proc.exams;
      const cdt = computeExamsCdt(ex);
      const site =
        ex.teeth.length > 0
          ? ex.teeth.map((t) => `#${t}`).join(', ')
          : ex.regionNote || 'involved region';
      blocks.push(
        `${cdt.code} (${site}): ${ex.chiefComplaints.join(', ') || 'Problem-focused evaluation'}. ${ex.radiographsTaken.length > 0 ? `Imaging obtained: ${ex.radiographsTaken.join(', ')}. ` : ''}${ex.diagnoses.length > 0 ? `Diagnosis: ${ex.diagnoses.join('; ')}.` : ''}`
      );
    } else if (proc.category === 'removable' && proc.removable) {
      const rem = proc.removable;
      const cdt = computeRemovableCdt(rem);
      blocks.push(
        `${cdt.code} (${rem.arch || 'Arch'} ${rem.prosthesisType || 'Prosthesis'}): Prosthodontic phase (${rem.visitStep.replace(/_/g, ' ')}) completed to restore functional occlusion and masticatory efficiency.`
      );
    } else if (proc.scaffold) {
      const title =
        proc.scaffold.customTitle?.trim() || 'Custom Clinical Procedure';
      const site =
        proc.scaffold.teeth.length > 0
          ? proc.scaffold.teeth.map((t) => `#${t}`).join(', ')
          : proc.scaffold.archOrRegion.trim() || 'involved site';
      const code = proc.scaffold.suggestedCode.trim() || 'CDT';
      const detail =
        proc.scaffold.summaryNotes.trim() ||
        'Clinically indicated procedure performed per office protocol.';
      blocks.push(`${code} (${site} — ${title}): ${detail}`);
    }
  }

  if (blocks.length === 0) {
    return 'Add a procedure to generate a payer-ready insurance justification narrative.';
  }

  const baselineCC = (session.baseline.chiefComplaint ?? '').trim();
  const narrativeLines = [
    'INSURANCE CLINICAL NECESSITY NARRATIVE (ZERO-PHI):',
    ...(baselineCC ? [`- Presenting Chief Complaint: ${baselineCC.replace(/\.+$/, '')}.`] : []),
    ...blocks.map((b) => `- ${b}`),
  ];
  return narrativeLines.join('\n');
}

export type SpecialistType =
  | 'Endodontist'
  | 'Oral Surgeon (OMFS)'
  | 'Periodontist'
  | 'Orthodontist'
  | 'Prosthodontist';

export function generateSpecialistReferral(
  session: OperatorySession,
  _settings: ClinicSettings,
  specialist: SpecialistType,
  urgency: 'Routine' | 'Urgent / Symptomatic' = 'Routine',
  customNotes = ''
): string {
  const teethSet = new Set<string>();
  const findings: string[] = [];
  const requestedServices: string[] = [];

  for (const proc of session.procedures) {
    if (proc.category === 'direct_restorative' && proc.directRestorative) {
      proc.directRestorative.teeth.forEach((t) => teethSet.add(`#${t}`));
      proc.directRestorative.primaryTeeth.forEach((p) => teethSet.add(`#${p}`));
      if (proc.directRestorative.diagnosis) {
        findings.push(
          `${proc.directRestorative.diagnosis} (${proc.directRestorative.cariesDepth || 'dentin'})`
        );
      }
      if (proc.directRestorative.cariesDepth === 'Deep Dentin (Near Pulp)') {
        requestedServices.push('Evaluate pulpal status / possible endodontic therapy');
      }
    } else if (proc.category === 'crown_bridge' && proc.crownBridge) {
      proc.crownBridge.teeth.forEach((t) => teethSet.add(`#${t}`));
      if (proc.crownBridge.structuralJustifications.length > 0) {
        findings.push(proc.crownBridge.structuralJustifications.join(', '));
      }
    } else if (proc.category === 'endodontics' && proc.endodontics) {
      proc.endodontics.teeth.forEach((t) => teethSet.add(`#${t}`));
      if (proc.endodontics.pulpalDiagnosis || proc.endodontics.apicalDiagnosis) {
        findings.push(
          [proc.endodontics.pulpalDiagnosis, proc.endodontics.apicalDiagnosis]
            .filter(Boolean)
            .join(' / ')
        );
      }
      requestedServices.push('Endodontic evaluation and root canal therapy as indicated');
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      proc.surgicalGrafting.teeth.forEach((t) => teethSet.add(`#${t}`));
      requestedServices.push('Surgical evaluation / extraction (+/- ridge preservation)');
    } else if (proc.category === 'implants' && proc.implants) {
      proc.implants.teeth.forEach((t) => teethSet.add(`#${t}`));
      requestedServices.push('Implant surgical evaluation and placement');
    } else if (proc.category === 'exams' && proc.exams) {
      proc.exams.teeth.forEach((t) => teethSet.add(`#${t}`));
      if (proc.exams.diagnoses.length > 0) {
        findings.push(proc.exams.diagnoses.join('; '));
      }
      if (proc.exams.radiographicFindings.length > 0) {
        findings.push(`Radiographic: ${proc.exams.radiographicFindings.join('; ')}`);
      }
      if (proc.exams.txPlanItems.length > 0) {
        requestedServices.push(proc.exams.txPlanItems.join('; '));
      }
    }
  }

  const defaultServiceMap: Record<SpecialistType, string> = {
    Endodontist: 'Endodontic evaluation, vitality testing, and RCT/retreatment as indicated',
    'Oral Surgeon (OMFS)': 'Surgical evaluation, extraction, and/or biopsy/implant consult as indicated',
    Periodontist: 'Periodontal evaluation, osseous/soft tissue assessment, and therapy as indicated',
    Orthodontist: 'Orthodontic evaluation and alignment/occlusal treatment planning',
    Prosthodontist: 'Comprehensive prosthodontic evaluation and restorative rehabilitation consult',
  };

  const alerts: string[] = [];
  if (session.baseline.alerts.penicillinAllergy) alerts.push('Penicillin / Amoxicillin Allergy');
  if (session.baseline.alerts.anticoagulants) alerts.push('On Anticoagulants / Blood Thinners');
  if (session.baseline.alerts.bisphosphonates) alerts.push('History of Bisphosphonates / Prolia');
  if (session.baseline.alerts.preMedTaken) {
    alerts.push(`Requires Pre-Med (${session.baseline.preMedRegimen} — ${session.baseline.preMedIndication})`);
  }

  const teethText = teethSet.size > 0 ? Array.from(teethSet).join(', ') : '[Specify Tooth / Area]';
  const cc = (session.baseline.chiefComplaint ?? '').trim();

  const lines: string[] = [
    `SPECIALIST REFERRAL LETTER (ZERO-PHI) — ${specialist.toUpperCase()}`,
    `Priority: ${urgency}`,
    '',
    `Dear ${specialist} Colleague,`,
    '',
    `Thank you for evaluating our shared patient regarding Tooth/Area: ${teethText}.`,
    ...(cc ? [`Chief Complaint: ${cc}.`] : []),
    ...(findings.length > 0 ? [`Clinical / Radiographic Findings: ${findings.join(' | ')}.`] : []),
    `Requested Evaluation / Treatment: ${
      requestedServices.length > 0 ? requestedServices.join('; ') : defaultServiceMap[specialist]
    }.`,
    ...(customNotes.trim() ? [`Additional Doctor Notes: ${customNotes.trim()}`] : []),
    '',
    `Medical Alerts: ${alerts.length > 0 ? alerts.join(' · ') : 'None flagged (please verify full medical history).'}`,
    'Radiographs: Current diagnostic radiographs will be forwarded electronically.',
    '',
    'Please send a post-evaluation report and coordinate restorative/follow-up timing with our office. Thank you for your care.',
    '',
    `Referring Provider: ${session.provider || 'Dr. [Primary]'}`,
  ];

  return lines.join('\n');
}

export function generatePatientPostOpSummary(
  session: OperatorySession,
  settings: ClinicSettings
): string {
  const tips: string[] = [];
  const headings: string[] = [];

  if (session.anesthesia.enabled && !session.anesthesia.declinedAnesthesia) {
    tips.push(
      '- Numbness Precaution: Your lip, cheek, or tongue may stay numb for 2–4 hours. Avoid chewing, hot drinks, or biting your lip/cheek until feeling completely returns.'
    );
  }

  for (const proc of session.procedures) {
    if (proc.category === 'crown_bridge' && proc.crownBridge) {
      if (proc.crownBridge.subtype === 'crown_delivery') {
        headings.push('Crown Delivery');
        tips.push(
          '- Permanent Crown Care: Avoid very sticky or hard foods for the first 24 hours while cement reaches full strength. Brush and floss normally; let us know if your bite feels high.'
        );
      } else {
        headings.push(
          proc.crownBridge.subtype === 'bridge_prep' ? 'Bridge Preparation' : 'Crown Preparation'
        );
        tips.push(
          '- Temporary Crown/Bridge Care: Chew on the opposite side when possible and avoid sticky, chewy, or hard foods (gum, caramel, nuts, ice). Brush gently and slide floss out sideways rather than pulling upward. If the temporary loosens, keep it and call our office to recement.'
        );
      }
    } else if (proc.category === 'direct_restorative') {
      headings.push('Composite Filling');
      tips.push(
        '- New Filling Care: Mild sensitivity to cold or biting pressure for a few days is normal as the tooth settles. Once numbness wears off, call us if your bite feels uneven or high.'
      );
    } else if (proc.category === 'endodontics') {
      headings.push('Root Canal Therapy');
      tips.push(
        '- Root Canal Care: Tenderness to biting or chewing for 2–5 days is normal. Avoid biting hard foods on this tooth until your final buildup and permanent crown are placed to protect it from fracturing.'
      );
    } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
      headings.push(
        proc.surgicalGrafting.boneGraftEnabled ? 'Extraction & Bone Graft' : 'Tooth Extraction'
      );
      tips.push(
        '- Bleeding & Clot Protection: Bite firmly on folded gauze for 30–45 minutes. For the next 72 hours, do NOT drink through a straw, smoke/vape, spit forcefully, or rinse vigorously.'
      );
      tips.push(
        '- Diet & Hygiene: Stick to soft, cool-to-lukewarm foods today. Beginning tomorrow, gently rinse with warm salt water (1/2 tsp salt in 8 oz water) after meals.'
      );
      if (proc.surgicalGrafting.boneGraftEnabled) {
        tips.push(
          '- Bone Graft Notice: Feeling a few tiny sand-like graft granules on your tongue over the next few days is normal. Do not disturb the sutures or membrane.'
        );
      }
    } else if (proc.category === 'implants') {
      headings.push('Dental Implant Care');
      tips.push(
        '- Implant Care: Keep the site clean with gentle saltwater rinses starting tomorrow and avoid chewing directly on the surgical area or healing abutment until cleared by your dentist.'
      );
    } else if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
      if (proc.deliveriesGuards.subtype === 'crown_bridge_delivery') {
        headings.push('Crown Delivery');
        tips.push(
          '- Permanent Crown Care: Avoid sticky/hard foods for 24 hours. Call if your bite feels uneven once numbness subsides.'
        );
      } else {
        headings.push('Nightguard / Retainer Care');
        tips.push(
          '- Appliance Care: Rinse with cool water and clean gently with mild dish soap (avoid hot water or abrasive toothpaste). Store dry in its ventilated case away from pets.'
        );
      }
    } else if (proc.category === 'whitening') {
      headings.push('Whitening Aftercare');
      tips.push(
        '- 48-Hour White Diet: Avoid coffee, tea, red wine, dark berries, tomato sauces, and tobacco for 48 hours while enamel pores remain receptive. Use sensitivity toothpaste if needed.'
      );
    } else if (proc.category === 'removable') {
      headings.push('Denture / Partial Care');
      tips.push(
        '- Prosthesis Care: Remove and brush your denture/partial gently after meals and soak overnight as directed. If sore spots develop, wear it for a few hours before your adjustment visit so we can pinpoint and relieve them.'
      );
    } else if (proc.scaffold) {
      const title = proc.scaffold.customTitle?.trim() || 'Dental Procedure';
      headings.push(title);
      tips.push(
        `- ${title} Aftercare: Keep the treated area clean with gentle brushing/saltwater rinses as directed, avoid irritating hard/spicy foods if tender, and contact us if symptoms worsen.`
      );
    }
  }

  if (session.smartRx.enabled && session.smartRx.selectedPresetIds.length > 0) {
    const names = session.smartRx.selectedPresetIds
      .map((id) => settings.rxLibrary.find((r) => r.id === id)?.medication)
      .filter(Boolean);
    if (names.length > 0) {
      tips.push(
        `- Prescribed Medications (${names.join(', ')}): Take exactly as directed on your pharmacy label; finish the entire antibiotic course if prescribed.`
      );
    }
  }

  if (tips.length === 0) {
    tips.push(
      '- Follow your dentist’s personalized treatment and home-care recommendations. Contact the office promptly if you experience worsening pain, swelling, or fever.'
    );
  }

  const title =
    headings.length > 0 ? `TAKE-HOME POST-OP INSTRUCTIONS — ${headings.join(' + ')}` : 'TAKE-HOME POST-OP INSTRUCTIONS';

  return [
    title,
    ...tips,
    '- When to Call Us: Contact our office immediately for severe/worsening pain after day 3, active bleeding not controlled with gauze pressure, swelling, or fever.',
  ].join('\n');
}

export function buildInstantQueueQuestions(
  note: string,
  item?: DrQueueItem
): GuidedCategoryQuestion[] {
  const lower = note.toLowerCase();
  const audit = auditQueueNoteDeterministically(note, item);
  const questions: GuidedCategoryQuestion[] = [];
  const procs = item?.sessionSnapshot?.procedures ?? [];

  const formatTeethTag = (teeth: (number | string)[]): string => {
    if (!teeth || teeth.length === 0) return '';
    return teeth.map((t) => `#${t}`).join(', ');
  };

  if (procs.length > 0) {
    procs.forEach((proc, idx) => {
      if (proc.category === 'crown_bridge' && proc.crownBridge) {
        const cb = proc.crownBridge;
        const tag = formatTeethTag(cb.teeth) || 'Crown/Bridge Tooth';
        const prefix = `${tag} (${cb.subtype === 'crown_delivery' ? 'Crown Seat' : cb.subtype === 'bridge_prep' ? 'Bridge Prep' : 'Crown Prep'})`;

        if (!audit.alreadyDocumented.radiographs && !cb.preOpVerified) {
          questions.push({
            id: `inst-cb-rad-${idx}`,
            category: `${tag} Radiographs`,
            roleOwner: 'doctor',
            question: `${prefix} — What do the pre-op radiographs (PA/BW) show?`,
            quickOptions: [
              'PA/BW reviewed — No PARL',
              'Recurrent caries confirmed',
              'Adequate bone & lamina dura',
              'Widened PDL / PARL noted',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} PA shows recurrent distal decay, no PARL`,
            defaultValue: 'PA/BW reviewed — No PARL',
          });
        }

        if (
          cb.subtype !== 'crown_delivery' &&
          !audit.alreadyDocumented.structural &&
          cb.structuralJustifications.length === 0
        ) {
          questions.push({
            id: `inst-cb-struct-${idx}`,
            category: `${tag} Crown Medical Necessity`,
            roleOwner: 'doctor',
            question: `${prefix} — Structural justification for full-coverage crown${cb.coreBuildupEnabled ? ' & core buildup' : ''}?`,
            quickOptions: [
              '>50% coronal structure lost',
              'Fractured cusp / craze line',
              'Recurrent decay under old rest.',
              'Post-endo cuspal protection',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} undermined DL cusp & recurrent caries`,
            defaultValue: '>50% coronal structure lost',
          });
        }

        if (cb.subtype !== 'crown_delivery' && !/pulp exposure|pulpal|prognosis|caries excavation/i.test(lower)) {
          questions.push({
            id: `inst-cb-pulp-${idx}`,
            category: `${tag} Prep & Pulp Status`,
            roleOwner: 'doctor',
            question: `${prefix} — Caries removal, pulp proximity & prognosis?`,
            quickOptions: [
              'No pulp exposure; sound dentin',
              'Deep caries near pulp — guarded',
              'Indirect pulp cap placed',
              'Post-op sensitivity warned',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} deep axial wall, no exposure`,
            defaultValue: 'No pulp exposure; sound dentin',
          });
        }
      } else if (proc.category === 'direct_restorative' && proc.directRestorative) {
        const dr = proc.directRestorative;
        const allTeeth = [...dr.teeth, ...dr.primaryTeeth];
        const tag = formatTeethTag(allTeeth) || 'Filling Tooth';

        if (!audit.alreadyDocumented.radiographs) {
          questions.push({
            id: `inst-dr-rad-${idx}`,
            category: `${tag} Radiographs`,
            roleOwner: 'doctor',
            question: `${tag} Filling — Pre-op radiographic interpretation?`,
            quickOptions: [
              'BW/PA reviewed — caries confirmed',
              'No PARL noted',
              'Intact crestal bone',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} BW shows DO caries into dentin`,
            defaultValue: 'BW/PA reviewed — caries confirmed',
          });
        }

        if (!/pulp exposure|deep caries|outer dentin|enamel|no exposure/i.test(lower)) {
          questions.push({
            id: `inst-dr-caries-${idx}`,
            category: `${tag} Caries & Pulp Status`,
            roleOwner: 'doctor',
            question: `${tag} Filling — Caries depth, pulp status & occlusion?`,
            quickOptions: [
              'Dentin caries; no pulp exposure',
              'Deep caries near pulp — guarded',
              'Contacts & occlusion verified',
              'Post-op cold sensitivity warned',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} deep decay, no exposure, good contact`,
            defaultValue: 'Dentin caries; no pulp exposure',
          });
        }
      } else if (proc.category === 'endodontics' && proc.endodontics) {
        const endo = proc.endodontics;
        const tag = formatTeethTag(endo.teeth) || 'Endo Tooth';

        if (!audit.alreadyDocumented.vitality) {
          questions.push({
            id: `inst-endo-vit-${idx}`,
            category: `${tag} Vitality & Control Tests`,
            roleOwner: 'doctor',
            question: `${tag} Endo — Cold, percussion, palpation & control tooth findings?`,
            quickOptions: [
              'Cold: Lingering pain | Ctrl: Normal',
              'Cold: No response | Ctrl: Normal',
              'Percussion (+) | Palpation (+)',
              'Percussion (-) | Bite (+)',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} cold lingering 20s, #20 ctrl normal`,
            defaultValue: 'Cold: Lingering pain | Ctrl: Normal',
          });
        }

        if (!audit.alreadyDocumented.radiographs) {
          questions.push({
            id: `inst-endo-rad-${idx}`,
            category: `${tag} Radiographs`,
            roleOwner: 'doctor',
            question: `${tag} Endo — Radiographic findings (PARL / WL / obturation)?`,
            quickOptions: [
              'PA shows PARL / widened PDL',
              'No PARL; caries into pulp chamber',
              'Working length & master cone PA verified',
              'Final obturation dense to apex',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} PARL on distal root, WL verified`,
            defaultValue: 'Working length & master cone PA verified',
          });
        }

        if (!audit.alreadyDocumented.diagnosis) {
          questions.push({
            id: `inst-endo-dx-${idx}`,
            category: `${tag} Pulpal & Apical Dx`,
            roleOwner: 'doctor',
            question: `${tag} Endo — Final pulpal & periapical diagnosis?`,
            quickOptions: [
              'Symptomatic Irreversible Pulpitis',
              'Pulp Necrosis',
              'Symptomatic Apical Periodontitis',
              'Acute Apical Abscess',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} necrotic pulp w/ SAP`,
            defaultValue: 'Symptomatic Irreversible Pulpitis',
          });
        }
      } else if (proc.category === 'surgical_grafting' && proc.surgicalGrafting) {
        const surg = proc.surgicalGrafting;
        const tag = formatTeethTag(surg.teeth) || 'Extraction Site';

        if (!audit.alreadyDocumented.radiographs || !audit.alreadyDocumented.diagnosis) {
          questions.push({
            id: `inst-surg-dx-${idx}`,
            category: `${tag} Extraction Justification`,
            roleOwner: 'doctor',
            question: `${tag} Extraction — Radiographic finding & non-restorable diagnosis?`,
            quickOptions: [
              'PA/Pano reviewed — non-restorable',
              'Severe bone loss / mobility',
              'Vertical root fracture',
              'Gross caries below crestal bone',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} fractured root, non-restorable`,
            defaultValue: 'PA/Pano reviewed — non-restorable',
          });
        }

        const surgicalConsentCovered =
          surg.parqReviewed ||
          Boolean(item?.sessionSnapshot?.baseline?.informedConsentSigned) ||
          /informed consent|parq/i.test(lower);
        if (!/nerve|sinus|hemostasis/i.test(lower) && !surgicalConsentCovered) {
          questions.push({
            id: `inst-surg-risk-${idx}`,
            category: `${tag} Anatomy & PARQ`,
            roleOwner: 'doctor',
            question: `${tag} Extraction — Nerve/sinus clearance & hemostasis?`,
            quickOptions: [
              'IAN/Mental nerve clearance reviewed',
              'Sinus proximity & precautions reviewed',
              'PARQ reviewed & signed',
              'Hemostasis achieved; post-op given',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} root tips intact, good hemostasis`,
            defaultValue: 'PARQ reviewed & signed',
          });
        }
      } else if (proc.category === 'exams' && proc.exams) {
        const ex = proc.exams;
        const tag =
          ex.teeth.length > 0
            ? formatTeethTag(ex.teeth)
            : ex.regionNote.trim() || 'Exam Site';
        const isPainOrPulpalExam =
          (ex.subtype === 'limited_d0140' || ex.subtype === 'detailed_d0160') &&
          /toothache|spontaneous|cold|sweet|lingering|throb|swelling|abscess|fistula|pulp|endo|percussion/i.test(
            lower
          );

        if (isPainOrPulpalExam && !audit.alreadyDocumented.vitality) {
          questions.push({
            id: `inst-exam-vit-${idx}`,
            category: `${tag} Diagnostic Tests`,
            roleOwner: 'doctor',
            question: `${tag} Exam — Cold, percussion, palpation & bite results (w/ control)?`,
            quickOptions: [
              'Cold: Normal | Ctrl: Normal',
              'Cold: Lingering pain | Ctrl: Normal',
              'Cold: No response | Ctrl: Normal',
              'Percussion (+) | Bite (+)',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} perc+, cold lingering, #18 normal`,
            defaultValue: 'Cold: Normal | Ctrl: Normal',
          });
        }

        if (!audit.alreadyDocumented.radiographs || (ex.radiographsTaken.length > 0 && ex.radiographicFindings.length === 0)) {
          questions.push({
            id: `inst-exam-rad-${idx}`,
            category: `${tag} Radiographs`,
            roleOwner: 'doctor',
            question: `${tag} Exam — Radiographic interpretation?`,
            quickOptions: [
              'PA/BW reviewed — No PARL',
              'PARL / widened PDL visualized',
              'Recurrent / deep caries noted',
              'No acute osseous pathology',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} PA shows widening at apex`,
            defaultValue: 'PA/BW reviewed — No PARL',
          });
        }
      } else if (proc.category === 'deliveries_guards' && proc.deliveriesGuards) {
        const dg = proc.deliveriesGuards;
        const tag =
          dg.subtype === 'crown_bridge_delivery'
            ? formatTeethTag(dg.teeth) || 'Crown Seat'
            : dg.guardArch || 'Guard';

        if (dg.subtype === 'crown_bridge_delivery' && !/margin|contact|occlusion|seat radiograph/i.test(lower)) {
          questions.push({
            id: `inst-deliv-fit-${idx}`,
            category: `${tag} Fit & Occlusion`,
            roleOwner: 'doctor',
            question: `${tag} Crown Delivery — Margins, contacts, seat radiograph & occlusion?`,
            quickOptions: [
              'Margins closed; contacts verified',
              'Seat BW/PA verified',
              'Occlusion balanced in MI & excursions',
              'Excess cement completely removed',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} margins sealed on BW, light occlusion`,
            defaultValue: 'Margins closed; contacts verified',
          });
        }
      } else if (proc.category === 'implants' && proc.implants) {
        const tag = formatTeethTag(proc.implants.teeth) || 'Implant Site';
        if (!audit.alreadyDocumented.radiographs) {
          questions.push({
            id: `inst-imp-rad-${idx}`,
            category: `${tag} CBCT / Radiograph`,
            roleOwner: 'doctor',
            question: `${tag} Implant — CBCT / PA clearance & primary stability?`,
            quickOptions: [
              'CBCT bone volume & nerve clearance verified',
              'Primary stability >= 35 Ncm',
              'Post-op PA confirms ideal position',
            ],
            allowMulti: true,
            placeholder: `e.g. ${tag} 2mm above IAN, 40 Ncm torque`,
            defaultValue: 'CBCT bone volume & nerve clearance verified',
          });
        }
      }
    });
  } else {
    // Fallback for Guided Auto-Note or notes without sessionSnapshot procedures: extract #teeth from text
    const matchedTeeth = Array.from(
      new Set(Array.from(note.matchAll(/#([1-9]|[12]\d|3[0-2]|[A-T])\b/g)).map((m) => `#${m[1]}`))
    );
    const toothTag = matchedTeeth.length > 0 ? matchedTeeth.join(', ') : 'Chart Site';

    if (!audit.alreadyDocumented.radiographs) {
      questions.push({
        id: 'inst-gen-rad',
        category: `${toothTag} Radiographs`,
        roleOwner: 'doctor',
        question: `${toothTag} — What do the pre-op / diagnostic radiographs show?`,
        quickOptions: [
          'PA/BW reviewed — No PARL',
          'Recurrent / deep caries confirmed',
          'PARL / widened PDL noted',
          'Adequate bone support',
        ],
        allowMulti: true,
        placeholder: `e.g. ${toothTag} PA shows no PARL`,
        defaultValue: 'PA/BW reviewed — No PARL',
      });
    }
    if (/crown|buildup|d274|d275|d279|d2950/i.test(lower) && !audit.alreadyDocumented.structural) {
      questions.push({
        id: 'inst-gen-struct',
        category: `${toothTag} Crown Necessity`,
        roleOwner: 'doctor',
        question: `${toothTag} — Structural justification for crown / buildup?`,
        quickOptions: [
          '>50% coronal loss',
          'Fractured cusp / craze line',
          'Recurrent caries under old rest.',
          'Post-endo cuspal coverage',
        ],
        allowMulti: true,
        placeholder: `e.g. ${toothTag} >50% structure lost`,
        defaultValue: '>50% coronal loss',
      });
    }
    if (/exam|endo|rct|pain|cold|d0140|d33/i.test(lower) && !audit.alreadyDocumented.vitality) {
      questions.push({
        id: 'inst-gen-vit',
        category: `${toothTag} Vitality Tests`,
        roleOwner: 'doctor',
        question: `${toothTag} — Cold, percussion & control tooth test findings?`,
        quickOptions: [
          'Cold: Lingering pain | Ctrl: Normal',
          'Cold: No response | Ctrl: Normal',
          'Percussion (+) | Palpation (+)',
          'Cold: Normal | Ctrl: Normal',
        ],
        allowMulti: true,
        placeholder: `e.g. ${toothTag} cold-, perc+, ctrl normal`,
        defaultValue: 'Cold: Normal | Ctrl: Normal',
      });
    }
  }

  // Visit-level missing items (only shown if actually missing)
  if (!audit.alreadyDocumented.eoIo) {
    questions.push({
      id: 'inst-visit-eoio',
      category: 'EO/IO & Oral Cancer Screening',
      roleOwner: 'doctor',
      question: 'Visit Exam — Doctor EO/IO & oral cancer screening findings?',
      quickOptions: [
        'EO/IO soft tissues WNL',
        'Oral cancer screening negative',
        'TMJ WNL; no clicking',
        'Localized gingival inflammation',
      ],
      allowMulti: true,
      placeholder: 'e.g. EO/IO & OCS WNL',
      defaultValue: 'EO/IO soft tissues WNL; Oral cancer screening negative',
    });
  }

  if (!audit.alreadyDocumented.diagnosis || !audit.alreadyDocumented.txPlan) {
    questions.push({
      id: 'inst-visit-dx-plan',
      category: 'Diagnosis, PARQ & Plan',
      roleOwner: 'doctor',
      question: 'Visit Wrap-Up — Diagnosis, PARQ consent & follow-up / recall?',
      quickOptions: [
        'Favorable prognosis; PARQ reviewed',
        'Guarded prognosis; patient advised',
        '6-month recall / hygiene',
        'RTC for crown seat / next tx',
      ],
      allowMulti: true,
      placeholder: 'e.g. PARQ reviewed, RTC 2 wks for crown seat',
      defaultValue: 'Favorable prognosis; PARQ reviewed',
    });
  }

  return questions;
}

export function applyQueueAnswersDeterministically(
  baseNote: string,
  answers: { category: string; answer: string }[],
  provider: string
): string {
  const valid = answers.filter((a) => a.answer.trim().length > 0);
  if (valid.length === 0) return baseNote;

  const newLines = valid.map(
    (a) => `- ${a.category}: ${a.answer.trim().replace(/\.+$/, '')}.`
  );

  const existingMatch = baseNote.match(
    /DOCTOR EXAM & CLINICAL JUDGMENT:\n([\s\S]*?)(?=\n{1,2}PROVIDER:|$)/
  );

  let mergedLines = [...newLines];
  if (existingMatch) {
    const prevLines = existingMatch[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('- Exam Verified By:'));
    const updatedCategories = new Set(valid.map((v) => v.category.toLowerCase()));
    const keptPrev = prevLines.filter((line) => {
      const m = /^- ([^:]+):/.exec(line);
      return !(m && updatedCategories.has(m[1].trim().toLowerCase()));
    });
    mergedLines = [...keptPrev, ...newLines];
  }

  mergedLines.push(`- Exam Verified By: ${provider}`);
  const blockText = `DOCTOR EXAM & CLINICAL JUDGMENT:\n${mergedLines.join('\n')}`;

  const cleaned = baseNote
    .replace(/\n{0,2}DOCTOR EXAM & CLINICAL JUDGMENT:\n[\s\S]*?(?=\n{1,2}(?:NV:|PROVIDER:)|$)/g, '')
    .trim();

  const bottomMatch = cleaned.match(/\n+(?:NV:|PROVIDER:)\s/);
  if (bottomMatch && typeof bottomMatch.index === 'number') {
    const beforeBottom = cleaned.slice(0, bottomMatch.index).trimEnd();
    const bottomLines = cleaned.slice(bottomMatch.index).trimStart();
    return `${beforeBottom}\n\n${blockText}\n\n${bottomLines}`;
  }

  return cleaned ? `${cleaned}\n\n${blockText}` : blockText;
}

function getQuickFixesForPlaceholder(token: string): { label: string; replacementText: string }[] {
  const lower = token.toLowerCase();
  if (lower.includes('side/quad')) {
    return [
      { label: 'UR', replacementText: 'UR' },
      { label: 'UL', replacementText: 'UL' },
      { label: 'LL', replacementText: 'LL' },
      { label: 'LR', replacementText: 'LR' },
    ];
  }
  if (lower.includes('route')) {
    return [
      { label: 'Buccal Infil', replacementText: 'Buccal Infil' },
      { label: 'IANB + Long Buccal', replacementText: 'IANB, Long Buccal' },
      { label: 'PSA + Palatal', replacementText: 'PSA, Palatal Infil' },
      { label: 'MSA + Palatal', replacementText: 'MSA, Palatal Infil' },
      { label: 'ASA + NP', replacementText: 'ASA, NP' },
    ];
  }
  if (lower.includes('tooth #')) {
    return [
      { label: '#19', replacementText: '#19' },
      { label: '#30', replacementText: '#30' },
      { label: '#14', replacementText: '#14' },
      { label: '#3', replacementText: '#3' },
      { label: '#8', replacementText: '#8' },
    ];
  }
  if (lower.includes('diagnosis')) {
    return [
      { label: 'Deep caries into dentin', replacementText: 'Deep caries extending into inner dentin' },
      { label: 'Recurrent caries + old rest.', replacementText: 'Recurrent decay undermining existing restoration' },
      { label: 'Fractured cusp / non-restorable', replacementText: 'Oblique crown/root fracture, non-restorable' },
    ];
  }
  if (lower.includes('radiograph') || lower.includes('pa') || lower.includes('cbct')) {
    return [
      { label: 'PA/BW reviewed — no PARL', replacementText: 'Pre-op PA/BW radiograph reviewed verifying intact lamina dura and no PARL' },
      { label: 'PARL / widened PDL noted', replacementText: 'Pre-op PA radiograph shows widened PDL / periapical radiolucency' },
      { label: 'Adequate crestal bone', replacementText: 'Pre-op radiograph confirms adequate crestal bone support' },
    ];
  }
  if (lower.includes('rubber dam')) {
    return [
      { label: 'Rubber dam sealed', replacementText: 'Rubber dam placed and clamped with tight coronal seal' },
      { label: 'Split-dam isolation', replacementText: 'Split-dam rubber dam + barrier isolation verified' },
    ];
  }
  if (lower.includes('parq') || lower.includes('consent')) {
    return [
      { label: 'PARQ reviewed & signed', replacementText: 'Procedures, alternatives, and specific anatomical risks (PARQ) reviewed and informed consent obtained' },
    ];
  }
  if (lower.includes('hemostasis') || lower.includes('dismissal')) {
    return [
      { label: 'Hemostasis & post-op verified', replacementText: 'Primary hemostasis confirmed; sterile gauze placed and verbal/written post-op instructions provided' },
    ];
  }
  if (lower.includes('margin') || lower.includes('cement') || lower.includes('occlusion')) {
    return [
      { label: 'Margins closed; excess cleared', replacementText: 'Margins verified closed via explorer/BW; all excess cement removed; centric and excursive occlusion balanced' },
    ];
  }
  if (lower.includes('bp') || lower.includes('vitals')) {
    return [
      { label: 'BP 120/78 | HR 72', replacementText: 'BP 120/78 mmHg | HR 72 bpm' },
      { label: 'BP 132/82 | HR 76', replacementText: 'BP 132/82 mmHg | HR 76 bpm' },
      {
        label: 'Non-Invasive / BP Not Obtained',
        replacementText:
          'Blood pressure not obtained — non-invasive procedure (no local anesthetic administered); patient asymptomatic and in no acute distress',
      },
    ];
  }
  if (lower.includes('pmp') || lower.includes('opioid')) {
    return [
      { label: 'Yes — PMP Checked & Counseled', replacementText: PMP_COUNSELING_TEXT },
    ];
  }
  if (lower.includes('next visit') || lower === 'nv') {
    return [
      { label: 'Crown delivery (2 wks)', replacementText: 'Crown/bridge delivery in ~2 weeks' },
      { label: 'Continue restorative tx plan', replacementText: 'Continue scheduled restorative treatment plan' },
      { label: '6-mo Recall / Hygiene', replacementText: '6-month recall / hygiene recare' },
      { label: 'Post-op / Suture check (1 wk)', replacementText: 'Post-op check / suture removal in 1 week' },
      { label: 'RCT completion / Crown prep', replacementText: 'Complete endodontic therapy / crown prep' },
      { label: 'PRN', replacementText: 'PRN (return as needed if symptoms persist)' },
    ];
  }
  return [];
}

export function isCalculatedDosageBracket(token: string): boolean {
  // Never flag calculated pharmacology values such as [17 mcg], (17 mcg), [0 mcg], 0.017 mg (17 mcg) epinephrine, [68 mg], [1.7 mL]
  const trimmed = token.trim();
  return (
    /^[\[\(]?\s*\d+(?:\.\d+)?\s*(?:mcg|mg|ml|mm|ncm|%|k|bpm)\s*[\]\)]?(?:\s*(?:anesthetic|epinephrine))?$/i.test(
      trimmed
    ) ||
    /^(?:\d+(?:\.\d+)?\s*mg\s*)?[\[\(]\s*\d+(?:\.\d+)?\s*mcg\s*[\]\)]?(?:\s*epinephrine)?$/i.test(
      trimmed
    )
  );
}

function findMatchingSectionLine(noteText: string, toothOrTopic: string): string {
  const lines = noteText.split('\n');
  const toothMatch = toothOrTopic.match(/#([1-9]|[12]\d|3[0-2]|[A-T])\b/i);
  if (toothMatch) {
    const token = `#${toothMatch[1].toUpperCase()}`;
    const headingLine = lines.find(
      (l) => l.includes(token) && /[A-Z]{4,}/.test(l)
    );
    if (headingLine) return headingLine.trim();
    const anyLine = lines.find((l) => l.includes(token));
    if (anyLine) return anyLine.trim();
  }
  const lowerTopic = toothOrTopic.toLowerCase();
  const keywordMap: [RegExp, RegExp][] = [
    [/crown|bridge/i, /CROWN|BRIDGE|D274|D2950/i],
    [/filling|caries|direct/i, /DIRECT.*RESTOR|COMPOSITE|AMALGAM/i],
    [/endo|vitality/i, /ENDODONTIC|ROOT CANAL|EVALUATION/i],
    [/extract|anatomy/i, /EXTRACTION|SURGICAL|D7140|D7210/i],
    [/implant|cbct/i, /IMPLANT/i],
    [/delivery|fit/i, /DELIVERY|SEAT|D2740/i],
    [/exam|radiograph|diagnosis|plan|parq/i, /EVALUATION|CROWN|COMPOSITE|EXTRACTION|IMPLANT|ENDODONTIC|ROOT CANAL/i],
  ];
  for (const [topicRe, lineRe] of keywordMap) {
    if (topicRe.test(lowerTopic)) {
      const found = lines.find((l) => lineRe.test(l) && l.trim().endsWith(':'));
      if (found) return found.trim();
    }
  }
  const providerLine = lines.find((l) => l.trim().startsWith('PROVIDER:'));
  if (providerLine) return providerLine.trim();
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  return nonEmpty[nonEmpty.length - 1]?.trim() ?? '';
}

export function buildInstantProfessorAnnotations(
  noteText: string,
  item?: DrQueueItem
): ProfessorAnnotation[] {
  const annotations: ProfessorAnnotation[] = [];
  const seenQuotes = new Set<string>();

  // 1. Highlight unfilled underscore vitals or blank measurements (e.g. "BP __/__ mmHg | HR __ bpm")
  const vitalsBlankMatch = noteText.match(/BP\s+__+\s*\/\s*__+\s*mmHg(?:\s*\|\s*HR\s+__+\s*bpm)?/i);
  if (vitalsBlankMatch && !seenQuotes.has(vitalsBlankMatch[0])) {
    const exactQuote = vitalsBlankMatch[0];
    seenQuotes.add(exactQuote);
    annotations.push({
      id: 'inst-vitals-blank',
      severity: 'critical',
      anchorType: 'highlight',
      exactQuote,
      sectionLabel: 'Pre-Op Vitals',
      marginComment: 'Unfilled pre-op BP/HR blanks. Standard of care and board audits require recorded vitals before treatment/anesthesia.',
      promptQuestion: 'Enter pre-op Blood Pressure and Heart Rate:',
      quickFixes: getQuickFixesForPlaceholder('vitals'),
      customPlaceholder: 'e.g. BP 124/78 mmHg | HR 74 bpm',
      source: 'instant',
    });
  }

  // 2. Catch obvious anatomical quad-vs-route contradictions (e.g. Mandibular LL/LR paired with Maxillary ASA/MSA/PSA/GP/NP)
  const mandMaxMismatch = noteText.match(/\b(LL|LR)\s+via\s+(ASA|MSA|PSA|Greater Palatine|GP|Nasopalatine|NP)\b/i);
  if (mandMaxMismatch && !seenQuotes.has(mandMaxMismatch[0])) {
    const exactQuote = mandMaxMismatch[0];
    seenQuotes.add(exactQuote);
    const quad = mandMaxMismatch[1].toUpperCase();
    const maxRoute = mandMaxMismatch[2];
    const upperQuad = quad === 'LL' ? 'UL' : 'UR';
    annotations.push({
      id: 'inst-anat-mand-max',
      severity: 'critical',
      anchorType: 'highlight',
      exactQuote,
      sectionLabel: 'Anesthesia Anatomical Contradiction',
      marginComment: `${quad} (mandibular) is paired with ${maxRoute} (a maxillary nerve block/infiltration). Fix either the quadrant or injection route.`,
      promptQuestion: `Correct quadrant or route for "${exactQuote}":`,
      quickFixes: [
        { label: `${quad} via IANB + Long Buccal`, replacementText: `${quad} via IANB, Long Buccal` },
        { label: `${quad} via IANB`, replacementText: `${quad} via IANB` },
        { label: `${quad} via Buccal Infil`, replacementText: `${quad} via Buccal Infil` },
        { label: `${upperQuad} via ${maxRoute}`, replacementText: `${upperQuad} via ${maxRoute}` },
      ],
      customPlaceholder: `e.g. ${quad} via IANB or ${upperQuad} via ${maxRoute}`,
      source: 'instant',
    });
  }

  const maxMandMismatch = noteText.match(/\b(UL|UR)\s+via\s+(IANB|Gow-Gates|Akinosi|Vazirani-Akinosi|Mental)\b/i);
  if (maxMandMismatch && !seenQuotes.has(maxMandMismatch[0])) {
    const exactQuote = maxMandMismatch[0];
    seenQuotes.add(exactQuote);
    const quad = maxMandMismatch[1].toUpperCase();
    const mandRoute = maxMandMismatch[2];
    const lowerQuad = quad === 'UL' ? 'LL' : 'LR';
    annotations.push({
      id: 'inst-anat-max-mand',
      severity: 'critical',
      anchorType: 'highlight',
      exactQuote,
      sectionLabel: 'Anesthesia Anatomical Contradiction',
      marginComment: `${quad} (maxillary) is paired with ${mandRoute} (a mandibular block). Fix either the quadrant or injection route.`,
      promptQuestion: `Correct quadrant or route for "${exactQuote}":`,
      quickFixes: [
        { label: `${quad} via Buccal Infil`, replacementText: `${quad} via Buccal Infil` },
        { label: `${quad} via PSA`, replacementText: `${quad} via PSA` },
        { label: `${lowerQuad} via ${mandRoute}`, replacementText: `${lowerQuad} via ${mandRoute}` },
      ],
      customPlaceholder: `e.g. ${quad} via Buccal Infil or ${lowerQuad} via ${mandRoute}`,
      source: 'instant',
    });
  }

  // 2b. Gentle check: if treatment teeth belong strictly to 1 quadrant and anesthesia line doesn't cover it, surface a 1-tap confirm/fix
  const expectedQuads =
    item?.sessionSnapshot?.procedures && item.sessionSnapshot.procedures.length > 0
      ? deriveQuadrantsFromSession(item.sessionSnapshot)
      : deriveQuadrantsFromNoteText(noteText);
  if (expectedQuads.length === 1) {
    const expected = expectedQuads[0] as 'UR' | 'UL' | 'LR' | 'LL';
    const compatMap: Record<'UR' | 'UL' | 'LR' | 'LL', string[]> = {
      UR: ['UR', 'UPPER', 'RIGHT', 'BILATERAL'],
      UL: ['UL', 'UPPER', 'LEFT', 'BILATERAL'],
      LR: ['LR', 'LOWER', 'RIGHT', 'BILATERAL'],
      LL: ['LL', 'LOWER', 'LEFT', 'BILATERAL'],
    };
    const compat = new Set(compatMap[expected]);
    const adminMatches = Array.from(
      noteText.matchAll(
        /^-\s*Administered:[^\n]*?\s+—\s+([^\n]+?\s+via\s+[^.\n]+)/gim
      )
    );
    const anyCoversExpected = adminMatches.some((m) => {
      const span = m[1];
      const sidePart = span.split(/\s+via\s+/i)[0]?.trim() ?? '';
      return sidePart
        .split('/')
        .map((s) => s.trim().toUpperCase())
        .some((token) => compat.has(token));
    });
    if (adminMatches.length > 0 && !anyCoversExpected) {
      adminMatches.forEach((m, idx) => {
        const span = m[1].trim();
        const [sidePart = '', routePart = ''] = span.split(/\s+via\s+/i);
        if (/\[side\/quad/i.test(sidePart) || seenQuotes.has(span)) return;
        seenQuotes.add(span);
        annotations.push({
          id: `inst-anat-quad-tooth-${idx}`,
          severity: 'warning',
          anchorType: 'highlight',
          exactQuote: span,
          sectionLabel: `Verify Anesthetic Quadrant (${expected})`,
          marginComment: `Procedure tooth maps to ${expected}, while local anesthetic is charted as ${sidePart.trim()}. Confirm or update quadrant/route.`,
          promptQuestion: `Confirm or update quadrant & route (teeth match ${expected}):`,
          quickFixes: [
            {
              label: `${expected} via ${routePart.trim()}`,
              replacementText: `${expected} via ${routePart.trim()}`,
            },
          ],
          customPlaceholder: `e.g. ${expected} via ${routePart.trim()}`,
          source: 'instant',
        });
      });
    }
  }

  // 3. Highlight every genuinely unresolved [...] placeholder right inside the note text (skipping [17 mcg], [0 mcg], etc.)
  const bracketMatches = Array.from(noteText.matchAll(/\[([^\]]{4,85})\]/g));
  bracketMatches.forEach((m, idx) => {
    const exactQuote = m[0];
    if (isCalculatedDosageBracket(exactQuote)) return;
    if (seenQuotes.has(exactQuote)) return;
    seenQuotes.add(exactQuote);
    const lowerQuote = exactQuote.toLowerCase();
    const isNv = lowerQuote.includes('next visit');
    const isPmp = lowerQuote.includes('pmp') || lowerQuote.includes('opioid');
    annotations.push({
      id: `inst-ph-${idx}`,
      severity: isNv ? 'warning' : 'critical',
      anchorType: 'highlight',
      exactQuote,
      sectionLabel: isPmp
        ? 'PMP & Controlled Substance Verification'
        : isNv
          ? 'Next Visit (NV)'
          : lowerQuote.includes('tooth')
            ? 'Missing Tooth Number'
            : lowerQuote.includes('side/quad')
              ? 'Missing Anesthetic Quadrant'
              : lowerQuote.includes('route')
                ? 'Missing Injection Route'
                : 'Unfinished Placeholder',
      marginComment: isPmp
        ? 'Controlled pain medication prescribed — confirm PMP was checked and opioid/DEA disposal counseling was provided.'
        : isNv
          ? 'Specify what the patient is returning for next visit (NV).'
          : `Unresolved chart placeholder "${exactQuote}" will fail insurance/legal audit if left blank.`,
      promptQuestion: isPmp
        ? 'Was the PMP checked for this controlled substance?'
        : isNv
          ? 'What is planned for Next Visit (NV)?'
          : `Fill in or replace ${exactQuote}`,
      quickFixes: getQuickFixesForPlaceholder(exactQuote),
      customPlaceholder: isPmp
        ? 'Click "Yes — PMP Checked & Counseled" above or enter PMP note...'
        : isNv
          ? 'e.g. Crown seat in 2 weeks, or 6-mo recall'
          : 'Type exact clinical finding to replace this placeholder...',
      source: 'instant',
    });
  });

  // 3b. If controlled medication appears in note text without a PMP placeholder or PMP checked line, flag the Rx line
  if (
    CONTROLLED_MED_NAME_RE.test(noteText) &&
    !/pmp checked:\s*yes/i.test(noteText) &&
    !/\[pmp check/i.test(noteText)
  ) {
    const rxLine = noteText
      .split('\n')
      .find((l) => CONTROLLED_MED_NAME_RE.test(l));
    if (rxLine && !seenQuotes.has(rxLine.trim())) {
      seenQuotes.add(rxLine.trim());
      annotations.push({
        id: 'inst-controlled-pmp-missing',
        severity: 'critical',
        anchorType: 'missing_section',
        exactQuote: rxLine.trim(),
        sectionLabel: 'PMP & Controlled Substance Verification',
        marginComment: 'Controlled opioid analgesic documented without PMP check or DEA disposal counseling.',
        promptQuestion: 'Was the PMP checked & opioid/DEA disposal counseling completed?',
        quickFixes: [
          { label: 'Yes — PMP Checked & Counseled', replacementText: `- ${PMP_COUNSELING_TEXT}` },
        ],
        customPlaceholder: 'Confirm PMP check and counseling...',
        source: 'instant',
      });
    }
  }

  // 4. Anchor tooth-specific and visit-level Doctor additions right onto matching sections
  // Never mark routine Doctor additions as red 'critical' errors — use 'warning' (Dr. Input Needed) or 'polish' (Optional EO/IO)
  const qs = buildInstantQueueQuestions(noteText, item);
  qs.forEach((q) => {
    const anchorLine = findMatchingSectionLine(noteText, `${q.category} ${q.question}`);
    if (!anchorLine) return;
    const isEoIo = q.category.toLowerCase().includes('eo/io');
    annotations.push({
      id: `inst-sec-${q.id}`,
      severity: isEoIo ? 'polish' : 'warning',
      anchorType: 'missing_section',
      exactQuote: anchorLine,
      sectionLabel: q.category,
      marginComment: anchorLine.startsWith('PROVIDER:')
        ? `Add Doctor wrap-up details (${q.category}) using a quick chip or custom text.`
        : `Doctor note to add — ${q.question}`,
      promptQuestion: q.question,
      quickFixes: q.quickOptions.map((opt) => ({
        label: opt,
        replacementText: opt,
      })),
      customPlaceholder: q.placeholder || 'Type what you found or observed here...',
      source: 'instant',
    });
  });

  return sortAnnotationsByPaperOrder(noteText, annotations);
}

export function sortAnnotationsByPaperOrder(
  noteText: string,
  annotations: ProfessorAnnotation[]
): ProfessorAnnotation[] {
  const lines = noteText.split('\n');

  const getPositionKey = (ann: ProfessorAnnotation): number => {
    const quote = ann.exactQuote.trim();
    if (ann.anchorType === 'highlight' && quote) {
      for (let i = 0; i < lines.length; i += 1) {
        const idx = lines[i].indexOf(quote);
        if (idx !== -1) return i * 100000 + idx;
      }
      const lowerQ = quote.toLowerCase();
      for (let i = 0; i < lines.length; i += 1) {
        const idx = lines[i].toLowerCase().indexOf(lowerQ);
        if (idx !== -1) return i * 100000 + idx;
      }
    }

    if (quote) {
      const exactIdx = lines.findIndex((l) => l.trim() === quote);
      if (exactIdx !== -1) return exactIdx * 100000 + 50000;
      const lowerQ = quote.toLowerCase();
      const containsIdx = lines.findIndex((l) => l.toLowerCase().includes(lowerQ));
      if (containsIdx !== -1) return containsIdx * 100000 + 50000;
    }

    const toothMatch = `${ann.sectionLabel} ${ann.promptQuestion}`.match(
      /#([1-9]|[12]\d|3[0-2]|[A-T])\b/i
    );
    if (toothMatch) {
      const token = `#${toothMatch[1].toUpperCase()}`;
      const headingIdx = lines.findIndex((l) => l.includes(token) && /[A-Z]{4,}/.test(l));
      if (headingIdx !== -1) return headingIdx * 100000 + 50000;
      const anyIdx = lines.findIndex((l) => l.includes(token));
      if (anyIdx !== -1) return anyIdx * 100000 + 50000;
    }

    const bottomIdx = lines.findIndex(
      (l) => l.trim().startsWith('NV:') || l.trim().startsWith('PROVIDER:')
    );
    if (bottomIdx > 0) return (bottomIdx - 1) * 100000 + 50000;
    return Math.max(0, lines.length - 1) * 100000 + 50000;
  };

  return annotations
    .map((ann, origIdx) => ({ ann, origIdx, key: getPositionKey(ann) }))
    .sort((a, b) => (a.key !== b.key ? a.key - b.key : a.origIdx - b.origIdx))
    .map((entry) => entry.ann);
}

export function applyProfessorAnnotationToNote(
  noteText: string,
  annotation: ProfessorAnnotation,
  rawUserText: string
): string {
  const userText = rawUserText.trim();
  if (!userText) return noteText;

  if (annotation.anchorType === 'highlight') {
    const exactIdx = noteText.indexOf(annotation.exactQuote);
    let start = exactIdx;
    let len = annotation.exactQuote.length;

    if (start === -1) {
      const lowerIdx = noteText.toLowerCase().indexOf(annotation.exactQuote.toLowerCase());
      if (lowerIdx !== -1) {
        start = lowerIdx;
      }
    }

    if (start !== -1) {
      let cleanReplacement = userText;
      const afterChar = noteText[start + len] ?? '';
      if (afterChar === '.' && cleanReplacement.endsWith('.')) {
        cleanReplacement = cleanReplacement.slice(0, -1);
      }
      return noteText.slice(0, start) + cleanReplacement + noteText.slice(start + len);
    }
  }

  // Missing section insertion
  const cleanLabel = annotation.sectionLabel.trim() || 'Doctor Finding';
  const bulletLine = userText.startsWith('- ')
    ? userText
    : `- ${cleanLabel}: ${userText.replace(/\.+$/, '')}.`;

  const lines = noteText.split('\n');
  const anchorTrim = annotation.exactQuote.trim();
  const targetIdx = anchorTrim
    ? lines.findIndex((l) => l.trim() === anchorTrim || l.includes(anchorTrim))
    : -1;

  if (
    targetIdx !== -1 &&
    !lines[targetIdx].trim().startsWith('PROVIDER:') &&
    !lines[targetIdx].trim().startsWith('NV:')
  ) {
    const updatedLines = [
      ...lines.slice(0, targetIdx + 1),
      bulletLine,
      ...lines.slice(targetIdx + 1),
    ];
    return updatedLines.join('\n');
  }

  // Fallback / visit-level before PROVIDER: -> use clean DOCTOR EXAM & CLINICAL JUDGMENT merge
  const providerMatch = noteText.match(/PROVIDER:\s*([^\n|]+)/);
  const providerName = providerMatch?.[1]?.trim() || 'Dr. [Primary]';
  return applyQueueAnswersDeterministically(
    noteText,
    [{ category: cleanLabel, answer: userText.replace(/^- [^:]+:\s*/, '') }],
    providerName
  );
}


