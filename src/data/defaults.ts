import type {
  AnestheticKey,
  AssistantProfile,
  AssistantWorkspaceState,
  ClinicSettings,
  CrownBridgeProcedureData,
  DeliveriesGuardsData,
  DirectRestorativeData,
  DrExamAddendumData,
  EndodonticsData,
  ExamsData,
  ImplantsData,
  InjectionRoute,
  OperatorySession,
  ProcedureCartItem,
  ProcedureCategoryId,
  RemovableData,
  RxPreset,
  SupplyCloset,
  SupplyOptionKey,
  SurgicalGraftingData,
  VisitMacro,
  WhiteningData,
} from '../types/clinical';

export const DEFAULT_ASSISTANTS: AssistantProfile[] = [
  { id: 'ast-1', name: 'Sarah M.', number: 'RDA #101', pin: '1001' },
  { id: 'ast-2', name: 'Marcus T.', number: 'RDA #102', pin: '1002' },
  { id: 'ast-3', name: 'Elena R.', number: 'DA #103', pin: '1003' },
  { id: 'ast-4', name: 'Devon K.', number: 'DA #104', pin: '1004' },
];

export const ANESTHETIC_CATALOG: Record<
  AnestheticKey,
  {
    label: AnestheticKey;
    mgPerCarpule: number;
    epiMgPerCarpule: number;
    hasEpi: boolean;
    maxMgPerKg?: number;
    drugClass: 'articaine' | 'lidocaine' | 'mepivacaine' | 'bupivacaine';
  }
> = {
  '4% Septocaine 1:100k': {
    label: '4% Septocaine 1:100k',
    mgPerCarpule: 68,
    epiMgPerCarpule: 0.017,
    hasEpi: true,
    maxMgPerKg: 7.0,
    drugClass: 'articaine',
  },
  '2% Lidocaine 1:100k': {
    label: '2% Lidocaine 1:100k',
    mgPerCarpule: 34,
    epiMgPerCarpule: 0.017,
    hasEpi: true,
    maxMgPerKg: 7.0,
    drugClass: 'lidocaine',
  },
  '3% Carbocaine Plain': {
    label: '3% Carbocaine Plain',
    mgPerCarpule: 51,
    epiMgPerCarpule: 0,
    hasEpi: false,
    maxMgPerKg: 6.6,
    drugClass: 'mepivacaine',
  },
  '0.5% Marcaine 1:200k': {
    label: '0.5% Marcaine 1:200k',
    mgPerCarpule: 8.5,
    epiMgPerCarpule: 0.0085,
    hasEpi: true,
    maxMgPerKg: 1.3,
    drugClass: 'bupivacaine',
  },
};

export const CARPULE_AMOUNTS = [0.5, 1, 1.5, 2, 2.5, 3, 4];

export const INJECTION_ROUTES: InjectionRoute[] = [
  'Buccal Infil',
  'Lingual/Palatal Infil',
  'PSA',
  'MSA',
  'ASA',
  'IANB',
  'Long Buccal',
  'Mental Block',
  'Gow-Gates',
  'PDL / Intraosseous',
];

export const ANESTHESIA_SIDES: string[] = [
  'UR',
  'UL',
  'LR',
  'LL',
  'Upper',
  'Lower',
  'Right',
  'Left',
  'Bilateral',
];

export const DEFAULT_CLINIC_SHADES: string[] = [
  'A1',
  'A2',
  'A3',
  'A3.5',
  'A4',
  'B1',
  'B2',
  'B3',
  'C1',
  'C2',
  'D2',
  '0M1',
  '0M2',
  '0M3',
  '1M1',
  '1M2',
  '2M2',
  'BL1',
  'BL2',
  'BL3',
];

export const DEFAULT_SUPPLY_CLOSET: SupplyCloset = {
  topicalAnesthetic: '20% Benzocaine',
  defaultAnesthetic: '4% Septocaine 1:100k',
  isolation: 'Isolite / DryShield',
  hemostaticRetraction: 'Knitted cord + Viscostat / Traxodent',

  etch: 'Selective Enamel Etch (37% Phosphoric Acid)',
  bondingAgent: 'Scotchbond Universal',
  coreMaterial: 'LuxaCore Z Dual',
  pulpLiner: 'TheraCal LC',
  disinfectant: '2% Consepsis CHX',
  scanner: 'iTero',
  prelimMatrix: 'Medium-body PVS',
  defaultCrownMaterial: 'Monolithic Zirconia',
  tempMaterial: 'Access Crown',
  tempCement: 'TempBond NE',
  finalCement: 'RelyX Luting Plus / RelyX Unicem',
  defaultLab: 'Primary Dental Lab',

  composite: 'Filtek Supreme Ultra',
  flowable: 'Filtek Supreme Flowable',
  matrixSystem: 'Palodent Plus / Garrison',

  rubberDam: 'Non-latex Dental Dam',
  rotarySystem: 'WaveOne Gold / ProTaper',
  irrigants: '5.25% NaOCl + 17% EDTA',
  sealer: 'BC Sealer / AH Plus',
  obturation: 'Warm Vertical / Single-Cone Gutta Percha',
  intracanalMedicament: 'Calcium Hydroxide',
  tempAccessSeal: 'Cavit + Glass Ionomer',

  boneGraft: 'Cortico-cancellous Allograft',
  membrane: 'Resorbable Collagen Membrane',
  suture: '3-0 Chromic Gut / PTFE',
  implantSystem: 'Clinic Default Implant System',

  whiteningSystems: 'KöR / Zoom',

  supplyOptions: {
    composite: ['Filtek Supreme Ultra'],
    flowable: ['Filtek Supreme Flowable'],
    bondingAgent: ['Scotchbond Universal'],
    coreMaterial: ['LuxaCore Z Dual'],
    defaultCrownMaterial: [
      'Monolithic Zirconia',
      'e.max Lithium Disilicate',
      'Porcelain Fused to Metal (PFM)',
      'Full Cast Gold',
    ],
    finalCement: ['RelyX Luting Plus / RelyX Unicem'],
    defaultLab: ['Primary Dental Lab'],
    boneGraft: ['Cortico-cancellous Allograft'],
    membrane: ['Resorbable Collagen Membrane'],
    suture: ['3-0 Chromic Gut / PTFE'],
    implantSystem: ['Clinic Default Implant System'],
    whiteningSystems: ['KöR / Zoom'],
  },
  shades: DEFAULT_CLINIC_SHADES,
};

export function getSupplyOptions(
  closet: SupplyCloset,
  key: SupplyOptionKey,
  extraPresets: string[] = [],
  currentValue?: string
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const add = (val?: string) => {
    const clean = (val ?? '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };

  add(closet[key]);
  const saved = closet.supplyOptions?.[key] ?? [];
  saved.forEach(add);
  extraPresets.forEach(add);
  add(currentValue);
  return result;
}

export function getClinicShades(
  closet: SupplyCloset,
  currentValue?: string
): string[] {
  const base =
    Array.isArray(closet.shades) && closet.shades.length > 0
      ? closet.shades
      : DEFAULT_CLINIC_SHADES;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const s of [...base, ...(currentValue ? [currentValue] : [])]) {
    const clean = s.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export const DEFAULT_RX_LIBRARY: RxPreset[] = [
  {
    id: 'amox-500',
    shortLabel: 'Amox 500',
    medication: 'Amoxicillin 500mg caps',
    disp: '#21',
    sig: '1 cap PO q8h x 7 days until gone',
    pediatricAlert: 'Pediatric Suspension Alert: 20–40 mg/kg/day divided q8h (or 50 mg/kg single pre-med dose; max 2g).',
    isPenicillinClass: true,
    defaultIndication: 'Odontogenic infection',
    keywords: ['amox', 'amoxicillin', 'amoxil'],
  },
  {
    id: 'augmentin-875',
    shortLabel: 'Augmentin 875',
    medication: 'Amoxicillin-Clavulanate 875/125mg tabs',
    disp: '#14',
    sig: '1 tab PO q12h x 7 days with food',
    pediatricAlert: 'Pediatric Suspension Alert: 25–45 mg/kg/day (amoxicillin component) divided q12h with food.',
    isPenicillinClass: true,
    defaultIndication: 'Odontogenic infection',
    keywords: ['augmentin', 'amox-clav', 'clavulanate'],
  },
  {
    id: 'azithro-zpak',
    shortLabel: 'Azithro (Z-Pak)',
    medication: 'Azithromycin 250mg tabs',
    disp: '#6',
    sig: '2 tabs PO Day 1, then 1 tab PO Days 2–5',
    pediatricAlert: 'Pediatric Suspension Alert: 10 mg/kg PO Day 1 (max 500mg), then 5 mg/kg Days 2–5 (max 250mg/day).',
    isPenicillinClass: false,
    isPcnAlternative: true,
    defaultIndication: 'Odontogenic infection',
    keywords: ['zpak', 'z-pak', 'azithro', 'azithromycin', 'zithromax'],
  },
  {
    id: 'clinda-300',
    shortLabel: 'Clinda 300',
    medication: 'Clindamycin 300mg caps',
    disp: '#21',
    sig: '1 cap PO q8h x 7 days with full glass of water',
    pediatricAlert: 'Pediatric Suspension Alert: 10–25 mg/kg/day divided q6–8h; monitor for GI intolerance.',
    isPenicillinClass: false,
    isPcnAlternative: true,
    defaultIndication: 'Odontogenic infection',
    keywords: ['clinda', 'clindamycin', 'cleocin'],
  },
  {
    id: 'ibuprofen-800',
    shortLabel: 'Ibuprofen 800',
    medication: 'Ibuprofen 800mg tabs',
    disp: '#20',
    sig: '1 tab PO q6-8h PRN dental pain with food',
    pediatricAlert: 'Pediatric Suspension Alert: 10 mg/kg PO q6–8h PRN pain with food (max 40 mg/kg/day).',
    isPenicillinClass: false,
    defaultIndication: 'Acute apical periodontitis / post-op pain',
    keywords: ['ibuprofen', 'motrin', 'advil', 'ibu', '800'],
  },
  {
    id: 'acetaminophen-500',
    shortLabel: 'Acetaminophen 500',
    medication: 'Acetaminophen 500mg tabs',
    disp: '#20',
    sig: '1-2 tabs PO q6h PRN pain (max 3000-4000mg/day)',
    pediatricAlert: 'Pediatric Suspension Alert: 10–15 mg/kg PO q4–6h PRN pain (max 75 mg/kg/day, not to exceed 5 doses/24h).',
    isPenicillinClass: false,
    defaultIndication: 'Acute apical periodontitis / post-op pain',
    keywords: ['tylenol', 'acetaminophen', 'apap'],
  },
  {
    id: 'peridex-chx',
    shortLabel: 'Peridex (CHX)',
    medication: 'Chlorhexidine Gluconate 0.12% rinse',
    disp: '473mL (16oz)',
    sig: 'Rinse 15mL for 30s BID expectorate after brushing',
    pediatricAlert: 'Pediatric Alert: Not routinely indicated for patients unable to rinse and expectorate safely.',
    isPenicillinClass: false,
    defaultIndication: 'Post-surgical prophylaxis',
    keywords: ['peridex', 'chx', 'chlorhexidine', 'rinse'],
  },
  {
    id: 'medrol-dosepak',
    shortLabel: 'Medrol Dosepak',
    medication: 'Methylprednisolone 4mg Dosepak',
    disp: '#21',
    sig: 'Take as directed on tapering pack',
    pediatricAlert: 'Pediatric Alert: Weight-based corticosteroid dosing requires MD/pediatric verification.',
    isPenicillinClass: false,
    defaultIndication: 'Post-surgical prophylaxis',
    keywords: ['medrol', 'dosepak', 'steroid', 'methylprednisolone'],
  },
  {
    id: 'cephalexin-500',
    shortLabel: 'Cephalexin 500',
    medication: 'Cephalexin 500mg caps',
    disp: '#28',
    sig: '1 cap PO q6h x 7 days until gone',
    pediatricAlert: 'Pediatric Suspension Alert: 25–50 mg/kg/day divided q6h.',
    isPenicillinClass: false,
    defaultIndication: 'Odontogenic infection',
    keywords: ['cephalexin', 'keflex', 'ceph', 'cefalexin'],
  },
  {
    id: 'percocet-5-325',
    shortLabel: 'Percocet 5-325',
    medication: 'Oxycodone-Acetaminophen (Percocet) 5-325mg tabs',
    disp: '#12',
    sig: '1 tab PO q6h PRN severe pain (max 3 days; avoid additional acetaminophen)',
    pediatricAlert: 'Controlled Opioid Alert: Verify PMP and avoid in pediatric patients unless strictly indicated.',
    isPenicillinClass: false,
    isControlled: true,
    defaultIndication: 'Acute apical periodontitis / post-op pain',
    keywords: ['percocet', 'oxycodone', 'oxy', '5-325', '5/325'],
  },
];

export const MATRIX_SYSTEM_OPTIONS = [
  'None / Freehand',
  'Garrison Sectional',
  'Tofflemire',
  'Mylar / Clear Strip',
  'Greater Curve',
] as const;

export const DEFAULT_VISIT_MACROS: VisitMacro[] = [
  {
    id: 'macro-periodic-exam',
    name: 'Quick Periodic Exam (D0120)',
    description: 'Standalone Dr. periodic exam note (separate from hygiene)',
    category: 'exams',
    anesthesiaEnabled: false,
    examSubtype: 'periodic_d0120',
  },
  {
    id: 'macro-crown-core',
    name: 'Crown Prep + Core',
    description: 'D2740 + D2950 core buildup + 2 carps Septo',
    category: 'crown_bridge',
    anesthesiaEnabled: true,
    primaryAnesthetic: '4% Septocaine 1:100k',
    primaryCarpules: 2,
    routes: ['Buccal Infil'],
    coreBuildupEnabled: true,
    coreBuildupIndication: '>50% missing tooth structure',
  },
  {
    id: 'macro-class2-comp',
    name: 'Class II Composite',
    description: 'MO composite + flowable liner + matrix + 1.5 carps Septo',
    category: 'direct_restorative',
    anesthesiaEnabled: true,
    primaryAnesthetic: '4% Septocaine 1:100k',
    primaryCarpules: 1.5,
    routes: ['Buccal Infil'],
    defaultSurfaces: ['M', 'O'],
    defaultDiagnosis: 'Primary Caries',
    flowableLiner: true,
    wedgeAndRingVerified: true,
    compositeCount: 1,
  },
  {
    id: 'macro-3comp-layer',
    name: '3-Composite Layered',
    description: 'Multi-material layered filling + 1.5 carps Septo',
    category: 'direct_restorative',
    anesthesiaEnabled: true,
    primaryAnesthetic: '4% Septocaine 1:100k',
    primaryCarpules: 1.5,
    routes: ['Buccal Infil'],
    defaultSurfaces: ['M', 'I'],
    defaultDiagnosis: 'Fractured Cusp/Incisal Edge',
    flowableLiner: false,
    wedgeAndRingVerified: true,
    compositeCount: 3,
  },
  {
    id: 'macro-molar-rct',
    name: 'Molar RCT',
    description: 'Endo + 2 carps Septo (IANB + Buccal Infil)',
    category: 'endodontics',
    anesthesiaEnabled: true,
    primaryAnesthetic: '4% Septocaine 1:100k',
    primaryCarpules: 2,
    routes: ['IANB', 'Buccal Infil'],
  },
  {
    id: 'macro-ext-graft',
    name: 'Ext + Socket Graft',
    description: 'Extraction + bone graft + membrane + 2 carps Septo',
    category: 'surgical_grafting',
    anesthesiaEnabled: true,
    primaryAnesthetic: '4% Septocaine 1:100k',
    primaryCarpules: 2,
    routes: ['Buccal Infil', 'Lingual/Palatal Infil'],
    boneGraftEnabled: true,
    membraneEnabled: true,
  },
  {
    id: 'macro-limited-exam',
    name: 'Limited Exam (D0140)',
    description: 'Problem-focused exam + tests (no anesthesia)',
    category: 'exams',
    anesthesiaEnabled: false,
    examSubtype: 'limited_d0140',
  },
];

export const DEFAULT_CLINIC_SETTINGS: ClinicSettings = {
  clinicPasscode: 'clinic2026',
  doctorPin: '1234',
  providers: ['Dr. [Primary]', 'Dr. [Associate]', 'Dr. [Specialist]'],
  assistants: DEFAULT_ASSISTANTS,
  supplyCloset: DEFAULT_SUPPLY_CLOSET,
  rxLibrary: DEFAULT_RX_LIBRARY,
  visitMacros: DEFAULT_VISIT_MACROS,
};

export interface ProcedureCategoryMeta {
  id: ProcedureCategoryId;
  title: string;
  subtitle: string;
  stepStatus: 'full' | 'step2' | 'step3';
  defaultCdt: string;
}

export const PROCEDURE_CATEGORIES: ProcedureCategoryMeta[] = [
  {
    id: 'crown_bridge',
    title: 'Crown & Bridge',
    subtitle: 'Full Tooth #1–32, D2740/D2750/D2790, Core D2950 & Pulp Cap',
    stepStatus: 'full',
    defaultCdt: 'D2740',
  },
  {
    id: 'direct_restorative',
    title: 'Direct Restorative',
    subtitle: 'Tooth #1–32 / A–T, Surfaces, Pulp Cap & Matrix',
    stepStatus: 'full',
    defaultCdt: 'D2392',
  },
  {
    id: 'endodontics',
    title: 'Endodontics (RCT / Pulpal Debridement)',
    subtitle: 'AAE Diagnoses, Rubber Dam, Dynamic Canal Grid & Obturation',
    stepStatus: 'full',
    defaultCdt: 'D3330',
  },
  {
    id: 'surgical_grafting',
    title: 'Surgical & Bone Grafting',
    subtitle: 'D7140/D7210 Audit Criteria, Arch PARQ, Socket Graft & Membrane',
    stepStatus: 'full',
    defaultCdt: 'D7210',
  },
  {
    id: 'implants',
    title: 'Implants (Surgical & Restorative)',
    subtitle: 'Placement D6010, Uncover D6011, Scanbody & Torque Delivery',
    stepStatus: 'full',
    defaultCdt: 'D6010',
  },
  {
    id: 'removable',
    title: 'Removable (Dentures & Partials)',
    subtitle: 'Visits 1–4 (Try-In Esthetics Sign-Off), Delivery & D5410 Adjust',
    stepStatus: 'full',
    defaultCdt: 'D5110',
  },
  {
    id: 'deliveries_guards',
    title: 'Deliveries & Guards',
    subtitle: 'Crown/Bridge Cementation, D9944/D9945 Nightguards & Retainers',
    stepStatus: 'full',
    defaultCdt: 'D9944',
  },
  {
    id: 'whitening',
    title: 'Whitening',
    subtitle: 'KöR / Zoom In-Office Cycles, Pre/Post Shade & Take-Home Trays',
    stepStatus: 'full',
    defaultCdt: 'D9972',
  },
  {
    id: 'exams',
    title: 'Exams (Limited D0140 & Comp/Periodic)',
    subtitle: 'Intake + Dr. Review, Multi-Tooth Cold/Vitality Tests, X-Rays, Dx & Plan',
    stepStatus: 'full',
    defaultCdt: 'D0140',
  },
  {
    id: 'custom_other',
    title: 'Custom / One-Off Case',
    subtitle: 'Dry Socket, I&D, Occlusal Adj., Frenectomy, Biopsy & Unlisted Cases',
    stepStatus: 'full',
    defaultCdt: '',
  },
];

export const STRUCTURAL_JUSTIFICATIONS = [
  '>50% missing tooth structure',
  'Recurrent caries under existing restoration',
  'Existing fractured restoration / cusp',
  'Vertical/horizontal craze or fracture line',
  'Post-endo cuspal coverage',
  'Crown margin open / failing crown',
];

export const DECLINED_TX_OPTIONS = [
  'Recommended Crown (elected large direct filling w/ fracture risk)',
  'Bone Graft after Extraction (warned of ridge resorption/collapse)',
  'Recommended Radiographs',
  'Endodontic Therapy (elected extraction / observation)',
];

export const RX_INDICATIONS = [
  'Odontogenic infection',
  'Post-surgical prophylaxis',
  'Acute apical periodontitis / post-op pain',
];

// PMS Progressive Exam Prompt Options for Doctor Finisher Flow
export const DR_EXAM_EO_IO_OPTIONS = [
  'EO/IO soft tissues WNL',
  'Oral cancer screening negative',
  'TMJ WNL; no clicking or crepitus',
  'Localized gingival inflammation noted',
  'Mild generalized gingivitis / plaque',
  'Periodontal probing WNL (1–3mm)',
];

export const DR_EXAM_RADIOGRAPHIC_OPTIONS = [
  'PA/BW reviewed and interpreted by Dr.',
  'No periapical radiolucency (PARL) noted',
  'PARL / widened PDL space visualized',
  'Recurrent caries confirmed radiographically',
  'Adequate bone support / crestal lamina dura intact',
  'Existing root canal obturation intact',
];

export const DR_EXAM_DIAGNOSIS_OPTIONS = [
  'Structural compromise requiring full-coverage crown',
  'Deep caries approaching pulp; guarded pulpal prognosis',
  'Restorable with favorable long-term prognosis',
  'Reversible pulpitis',
  'Symptomatic irreversible pulpitis / apical periodontitis',
  'Asymptomatic; occlusion & margins verified',
];

export const DR_EXAM_TX_PLAN_OPTIONS = [
  'Proceed with definitive crown delivery in 2–3 weeks',
  'Monitor pulpal vitality; RCT if spontaneous symptoms develop',
  'Schedule direct restorative / next phased quadrant',
  'Refer to Endodontist for evaluation',
  'Reinforce home hygiene & flossing around provisional',
  'Patient questions answered; informed consent verified',
];

export function createDefaultDrExamAddendum(): DrExamAddendumData {
  return {
    currentStep: 0,
    eoIoFindings: [],
    eoIoCustom: '',
    diagnosticTests: [],
    radiographicFindings: [],
    radiographicCustom: '',
    structuralJustifications: [],
    diagnoses: [],
    diagnosisCustom: '',
    txPlans: [],
    txPlanCustom: '',
    recallInterval: '',
    doctorFreeText: '',
    appliedSections: [],
    isCollapsed: false,
  };
}

export function createDefaultCrownBridgeData(supplyCloset: SupplyCloset): CrownBridgeProcedureData {
  return {
    subtype: 'crown_prep',
    teeth: [],
    cdtCode: 'D2740',
    structuralJustifications: [],
    preOpVerified: true,
    radiographType: 'PA & BW',
    bwCariesConfirmed: false,
    clinicallyConfirmed: false,
    cariesExcavationComplete: true,
    coreBuildupEnabled: false,
    coreBuildupIndication: '>50% coronal structure loss / undermined cusps requiring retention & resistance form',
    pulpCapEnabled: false,
    pulpCapType: 'Indirect Pulp Cap (D3120)',
    marginDesign: 'Chamfer',
    occlusalClearanceVerified: true,
    retractionUsed: true,
    impressionMethod: 'Digital Scan',
    shade: getClinicShades(supplyCloset)[1] ?? getClinicShades(supplyCloset)[0] ?? 'A2',
    crownMaterial: supplyCloset.defaultCrownMaterial,
    labName: supplyCloset.defaultLab,
    coreMaterialUsed: supplyCloset.coreMaterial,
    bondingAgentUsed: supplyCloset.bondingAgent,
    cementUsed: supplyCloset.finalCement,
    provisionalPlaced: true,
    occlusionVerified: true,
    postOpAttested: true,
  };
}

export const COMPOSITE_LAYER_ROLES: string[] = [
  'Dentin / Base',
  'Body',
  'Enamel / Incisal',
  'Bulk Fill Base',
  'Cervical',
];

export function createDefaultDirectRestorativeData(
  supplyCloset: SupplyCloset = DEFAULT_SUPPLY_CLOSET
): DirectRestorativeData {
  const defaultShade =
    getClinicShades(supplyCloset)[1] ?? getClinicShades(supplyCloset)[0] ?? 'A2';
  return {
    teeth: [],
    primaryTeeth: [],
    surfaces: [],
    diagnosis: '',
    bwCariesConfirmed: false,
    clinicallyConfirmed: false,
    cariesDepth: '',
    pulpCapChoice: '',
    flowableLiner: false,
    compositeUsed: supplyCloset.composite,
    compositeLayers: [
      {
        id: 'comp-1',
        composite: supplyCloset.composite,
        shade: defaultShade,
        layerNote: '',
      },
    ],
    flowableUsed: supplyCloset.flowable,
    bondingAgentUsed: supplyCloset.bondingAgent,
    wedgeAndRingVerified: false,
    shade: defaultShade,
    postOpVerified: true,
  };
}

export function createDefaultEndodonticsData(
  supplyCloset: SupplyCloset = DEFAULT_SUPPLY_CLOSET
): EndodonticsData {
  return {
    subtype: 'completed_rct',
    teeth: [],
    pulpalDiagnosis: '',
    apicalDiagnosis: '',
    rubberDamPlaced: true,
    rotarySystemUsed: supplyCloset.rotarySystem,
    sealerUsed: supplyCloset.sealer,
    obturationUsed: supplyCloset.obturation,
    canals: [
      {
        id: 'canal-1',
        name: 'Single',
        workingLengthMm: '',
        referencePoint: 'Cusp tip / Incisal edge',
        masterApicalFile: '25/.06',
      },
    ],
    postOpVerified: true,
  };
}

export function createDefaultSurgicalGraftingData(
  supplyCloset: SupplyCloset = DEFAULT_SUPPLY_CLOSET
): SurgicalGraftingData {
  return {
    teeth: [],
    diagnosis: '',
    parqReviewed: false,
    extractionType: '',
    surgicalCriteria: [],
    boneGraftEnabled: false,
    boneGraftUsed: supplyCloset.boneGraft,
    curettageVerified: false,
    graftAmountCc: '',
    membraneEnabled: false,
    membraneUsed: supplyCloset.membrane,
    sutureCount: '2',
    sutureUsed: '',
    sutureTechnique: 'Figure-8',
    hemostasisDismissalChecked: true,
  };
}

export function createDefaultImplantsData(
  supplyCloset: SupplyCloset = DEFAULT_SUPPLY_CLOSET
): ImplantsData {
  return {
    stage: 'stage1_placement',
    teeth: [],
    implantSystemUsed: supplyCloset.implantSystem,
    cbctVerified: false,
    guideType: '',
    flapType: '',
    diameterLength: '',
    insertionTorqueNcm: '',
    closureType: '',
    postOpPaVerified: false,
    healingAbutmentSize: '',
    scanbodyPaVerified: false,
    shade: getClinicShades(supplyCloset)[1] ?? getClinicShades(supplyCloset)[0] ?? 'A2',
    retentionType: '',
    seatingPaVerified: false,
    finalTorqueNcm: '',
    screwAccessSealed: false,
    occlusionVerified: false,
  };
}

export function createDefaultRemovableData(): RemovableData {
  return {
    visitStep: 'visit1_prelim',
    arch: '',
    prosthesisType: '',
    prelimMethod: 'Alginate',
    washMaterial: 'Light-body PVS',
    tryInShade: 'A2',
    tryInMold: '',
    tryInEstheticsVerified: false,
    soreSpotLocations: [],
    deliveryChecksVerified: false,
  };
}

export function createDefaultDeliveriesGuardsData(
  supplyCloset: SupplyCloset
): DeliveriesGuardsData {
  return {
    subtype: 'crown_bridge_delivery',
    teeth: [],
    restorationMaterial: 'Monolithic Zirconia',
    shade: 'A2',
    preCementPaVerified: true,
    preCementClinicalOnly: false,
    patientEstheticApproved: true,
    intaglioProtocol: '',
    cementOverride: supplyCloset.finalCement,
    cementCleanupAttested: true,
    guardArch: '',
    guardType: '',
    guardVerified: true,
  };
}

export function createDefaultWhiteningData(
  supplyCloset: SupplyCloset
): WhiteningData {
  return {
    subtype: 'in_office_whitening',
    systemBrand: supplyCloset.whiteningSystems,
    preOpShade: '',
    postOpShade: '',
    tissueAndConsentVerified: false,
    cyclesCount: '3',
    minutesPerCycle: '15',
    desensitizer: 'KöR Desensitizer',
    postOpDietReviewed: true,
  };
}

export function createDefaultExamsData(): ExamsData {
  return {
    subtype: 'limited_d0140',
    teeth: [],
    regionNote: '',
    chiefComplaints: [],
    hpiNotes: '',
    radiographsTaken: [],
    radiographicFindings: [],
    clinicalFindings: [],
    diagnosticTests: [],
    eoIoFindings: [],
    perioScreening: '',
    diagnoses: [],
    txPlanItems: [],
    customPlanNotes: '',
    examDiscussedVerified: false,
  };
}

export function createProcedureCartItem(
  category: ProcedureCategoryId,
  supplyCloset: SupplyCloset
): ProcedureCartItem {
  const meta = PROCEDURE_CATEGORIES.find((c) => c.id === category)!;
  const id = `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  switch (category) {
    case 'crown_bridge':
      return {
        id,
        category,
        crownBridge: createDefaultCrownBridgeData(supplyCloset),
      };
    case 'direct_restorative':
      return {
        id,
        category,
        directRestorative: createDefaultDirectRestorativeData(supplyCloset),
      };
    case 'endodontics':
      return {
        id,
        category,
        endodontics: createDefaultEndodonticsData(supplyCloset),
      };
    case 'surgical_grafting':
      return {
        id,
        category,
        surgicalGrafting: createDefaultSurgicalGraftingData(supplyCloset),
      };
    case 'implants':
      return {
        id,
        category,
        implants: createDefaultImplantsData(supplyCloset),
      };
    case 'removable':
      return {
        id,
        category,
        removable: createDefaultRemovableData(),
      };
    case 'deliveries_guards':
      return {
        id,
        category,
        deliveriesGuards: createDefaultDeliveriesGuardsData(supplyCloset),
      };
    case 'whitening':
      return {
        id,
        category,
        whitening: createDefaultWhiteningData(supplyCloset),
      };
    case 'exams':
      return {
        id,
        category,
        exams: createDefaultExamsData(),
      };
    default:
      return {
        id,
        category,
        scaffold: {
          customTitle: '',
          teeth: [],
          archOrRegion: '',
          summaryNotes: '',
          suggestedCode: meta?.defaultCdt || '',
          completedAttested: false,
        },
      };
  }
}

export function createDefaultAssistantSession(
  assistant: AssistantProfile,
  settings: ClinicSettings
): OperatorySession {
  return {
    operatoryId: 'Chairside',
    assistantId: assistant.id,
    assistantName: assistant.name,
    assistantNumber: assistant.number,
    updatedAt: Date.now(),
    provider: settings.providers[0] || 'Dr. [Primary]',
    baseline: {
      chiefComplaint: '',
      medHxChanged: false,
      medHxNote: '',
      bpNotRequired: false,
      systolic: '',
      diastolic: '',
      heartRate: '',
      bpRecheckEnabled: false,
      recheckSystolic: '',
      recheckDiastolic: '',
      recheckHeartRate: '',
      hypertensionCleared: 'none',
      alerts: {
        penicillinAllergy: false,
        anticoagulants: false,
        bisphosphonates: false,
        preMedTaken: false,
      },
      preMedRegimen: 'Amoxicillin 2g PO 1hr prior',
      preMedIndication: 'Prosthetic Joint',
      nkdaConfirmed: false,
      otherDrugAllergy: '',
      informedConsentSigned: false,
    },
    anesthesia: {
      enabled: false,
      declinedAnesthesia: false,
      topicalUsed: true,
      primaryAnesthetic: settings.supplyCloset.defaultAnesthetic,
      primaryCarpules: 1,
      sides: [],
      additionalAnesthetics: [],
      secondaryEnabled: false,
      secondaryAnesthetic: '2% Lidocaine 1:100k',
      secondaryCarpules: 1,
      secondarySides: [],
      routes: [],
      secondaryRoutes: [],
      verificationChecked: true,
    },
    nitrous: {
      enabled: false,
      totalFlowLMin: '5-6',
      maxPercent: '35%',
      durationMins: '30',
      o2FlushAttested: false,
    },
    smartRx: {
      enabled: false,
      selectedPresetIds: [],
      indication: 'Odontogenic infection',
      customIndication: '',
      shorthandInput: '',
      aiNotice: '',
      pmpChecked: '',
    },
    compromisedTx: {
      enabled: false,
      declinedItems: [],
      customDeclinedText: '',
    },
    procedures: [],
    curveball: null,
  };
}

export function createDefaultAssistantWorkspace(
  assistant: AssistantProfile,
  settings: ClinicSettings
): AssistantWorkspaceState {
  return {
    activeSlotId: 'pt-1',
    slots: [
      {
        slotId: 'pt-1',
        slotLabel: 'Pt 1',
        session: createDefaultAssistantSession(assistant, settings),
      },
    ],
  };
}

export function applyVisitMacroToSession(
  session: OperatorySession,
  macro: VisitMacro,
  supplyCloset: SupplyCloset
): OperatorySession {
  const proc = createProcedureCartItem(macro.category, supplyCloset);

  if (macro.category === 'crown_bridge' && proc.crownBridge) {
    proc.crownBridge = {
      ...proc.crownBridge,
      coreBuildupEnabled: macro.coreBuildupEnabled ?? proc.crownBridge.coreBuildupEnabled,
      coreBuildupIndication:
        macro.coreBuildupIndication ?? proc.crownBridge.coreBuildupIndication,
    };
  } else if (macro.category === 'direct_restorative' && proc.directRestorative) {
    const compositeOpts = getSupplyOptions(supplyCloset, 'composite');
    const shadeOpts = getClinicShades(supplyCloset);
    const baseShade = shadeOpts[0] || 'A2';
    const count = Math.max(1, macro.compositeCount ?? 1);
    const layers = Array.from({ length: count }, (_, idx) => ({
      id: `comp-${Date.now()}-${idx}`,
      composite: compositeOpts[idx] ?? compositeOpts[0] ?? supplyCloset.composite,
      shade: baseShade,
      layerNote: '',
    }));
    proc.directRestorative = {
      ...proc.directRestorative,
      surfaces: macro.defaultSurfaces ? [...macro.defaultSurfaces] : proc.directRestorative.surfaces,
      diagnosis:
        (macro.defaultDiagnosis as DirectRestorativeData['diagnosis']) ??
        proc.directRestorative.diagnosis,
      flowableLiner: macro.flowableLiner ?? proc.directRestorative.flowableLiner,
      wedgeAndRingVerified:
        macro.wedgeAndRingVerified ?? proc.directRestorative.wedgeAndRingVerified,
      compositeLayers: layers,
      compositeUsed: layers[0]?.composite ?? supplyCloset.composite,
      shade: baseShade,
    };
  } else if (macro.category === 'surgical_grafting' && proc.surgicalGrafting) {
    proc.surgicalGrafting = {
      ...proc.surgicalGrafting,
      boneGraftEnabled: macro.boneGraftEnabled ?? proc.surgicalGrafting.boneGraftEnabled,
      membraneEnabled: macro.membraneEnabled ?? proc.surgicalGrafting.membraneEnabled,
    };
  } else if (macro.category === 'exams' && proc.exams && macro.examSubtype) {
    proc.exams = {
      ...proc.exams,
      subtype: macro.examSubtype,
      ...(macro.examSubtype === 'periodic_d0120'
        ? {
            chiefComplaints: ['Routine periodic oral evaluation (Dr. exam)'],
            radiographsTaken: ['4 Bitewings (BWX) — D0274'],
            radiographicFindings: ['No PARL / Intact lamina dura'],
            clinicalFindings: ['Soft tissue WNL'],
            eoIoFindings: [
              'EO/IO soft tissues WNL; oral cancer screening negative',
              'TMJ WNL; no clicking or crepitus',
            ],
            perioScreening: 'Generalized 1–3mm; minimal BOP',
            txPlanItems: [
              'No active caries; routine 6-month recare',
              'Oral hygiene & preventive care reinforced',
            ],
            examDiscussedVerified: true,
          }
        : {}),
    };
  }

  return {
    ...session,
    updatedAt: Date.now(),
    presentsFor: '',
    customNoteOverride: null,
    anesthesia: {
      ...session.anesthesia,
      enabled: macro.anesthesiaEnabled,
      declinedAnesthesia: false,
      primaryAnesthetic:
        macro.primaryAnesthetic ??
        session.anesthesia.primaryAnesthetic ??
        supplyCloset.defaultAnesthetic,
      primaryCarpules: macro.primaryCarpules ?? session.anesthesia.primaryCarpules,
      routes: macro.routes && macro.routes.length > 0 ? [...macro.routes] : session.anesthesia.routes,
    },
    procedures: [proc],
  };
}

