export type OperatoryId = 'Op 1' | 'Op 2' | 'Op 3' | 'Op 4';

// ActiveTab is either an assistantId or 'Dr. Queue'
export type ActiveTab = string;

export interface AssistantProfile {
  id: string;
  name: string;
  number: string;
  pin: string;
}

export type AnestheticKey =
  | '4% Septocaine 1:100k'
  | '2% Lidocaine 1:100k'
  | '3% Carbocaine Plain'
  | '0.5% Marcaine 1:200k';

export type InjectionRoute =
  | 'Buccal Infil'
  | 'Lingual/Palatal Infil'
  | 'PSA'
  | 'MSA'
  | 'ASA'
  | 'IANB'
  | 'Long Buccal'
  | 'Mental Block'
  | 'Gow-Gates'
  | 'PDL / Intraosseous';

export type ProcedureCategoryId =
  | 'crown_bridge'
  | 'direct_restorative'
  | 'endodontics'
  | 'surgical_grafting'
  | 'implants'
  | 'removable'
  | 'deliveries_guards'
  | 'whitening'
  | 'exams'
  | 'custom_other';

export type SupplyOptionKey =
  | 'topicalAnesthetic'
  | 'isolation'
  | 'hemostaticRetraction'
  | 'etch'
  | 'bondingAgent'
  | 'coreMaterial'
  | 'pulpLiner'
  | 'disinfectant'
  | 'scanner'
  | 'prelimMatrix'
  | 'defaultCrownMaterial'
  | 'tempMaterial'
  | 'tempCement'
  | 'finalCement'
  | 'defaultLab'
  | 'composite'
  | 'flowable'
  | 'matrixSystem'
  | 'rubberDam'
  | 'rotarySystem'
  | 'irrigants'
  | 'sealer'
  | 'obturation'
  | 'intracanalMedicament'
  | 'tempAccessSeal'
  | 'boneGraft'
  | 'membrane'
  | 'suture'
  | 'implantSystem'
  | 'whiteningSystems';

export interface SupplyCloset {
  // Anesthesia & Isolation
  topicalAnesthetic: string;
  defaultAnesthetic: AnestheticKey;
  isolation: string;
  hemostaticRetraction: string;

  // Crown, Bridge & Bonding
  etch: string;
  bondingAgent: string;
  coreMaterial: string;
  pulpLiner: string;
  disinfectant: string;
  scanner: string;
  prelimMatrix: string;
  defaultCrownMaterial: string;
  tempMaterial: string;
  tempCement: string;
  finalCement: string;
  defaultLab: string;

  // Direct Restorative
  composite: string;
  flowable: string;
  matrixSystem: string;

  // Endodontics
  rubberDam: string;
  rotarySystem: string;
  irrigants: string;
  sealer: string;
  obturation: string;
  intracanalMedicament: string;
  tempAccessSeal: string;

  // Surgical, Grafting & Implants
  boneGraft: string;
  membrane: string;
  suture: string;
  implantSystem: string;

  // Whitening
  whiteningSystems: string;

  // Multi-item supply options per category & customizable shade catalog
  supplyOptions?: Partial<Record<SupplyOptionKey, string[]>>;
  shades?: string[];
}

export interface RxPreset {
  id: string;
  shortLabel: string;
  medication: string;
  disp: string;
  sig: string;
  pediatricAlert?: string;
  isPenicillinClass: boolean;
  isPcnAlternative?: boolean;
  isControlled?: boolean;
  defaultIndication: string;
  keywords: string[];
}

export interface VisitMacro {
  id: string;
  name: string;
  description: string;
  category: ProcedureCategoryId;
  anesthesiaEnabled: boolean;
  primaryAnesthetic?: AnestheticKey;
  primaryCarpules?: number;
  routes?: InjectionRoute[];
  coreBuildupEnabled?: boolean;
  coreBuildupIndication?: string;
  boneGraftEnabled?: boolean;
  membraneEnabled?: boolean;
  defaultSurfaces?: SurfaceCode[];
  defaultDiagnosis?: string;
  flowableLiner?: boolean;
  wedgeAndRingVerified?: boolean;
  compositeCount?: number;
  examSubtype?: ExamsData['subtype'];
  isCustom?: boolean;
}

export interface ClinicSettings {
  clinicPasscode: string;
  doctorPin: string;
  providers: string[];
  assistants: AssistantProfile[];
  supplyCloset: SupplyCloset;
  rxLibrary: RxPreset[];
  visitMacros?: VisitMacro[];
}

export interface PatientBaselineState {
  chiefComplaint?: string;
  medHxChanged: boolean;
  medHxNote: string;
  bpNotRequired: boolean;
  bpDeferredReason?: 'non_invasive' | 'consult_only' | 'patient_declined' | 'recent_wnl';
  systolic: string;
  diastolic: string;
  heartRate: string;
  bpRecheckEnabled?: boolean;
  recheckSystolic?: string;
  recheckDiastolic?: string;
  recheckHeartRate?: string;
  hypertensionCleared: 'none' | 'rechecked_cleared' | 'switched_plain';
  alerts: {
    penicillinAllergy: boolean;
    anticoagulants: boolean;
    bisphosphonates: boolean;
    preMedTaken: boolean;
  };
  preMedRegimen: 'Amoxicillin 2g PO 1hr prior' | 'Azithromycin 500mg PO 1hr prior';
  preMedIndication: 'Prosthetic Joint' | 'Cardiac';
  preMedDispensedInOffice?: boolean;
  xraysTakenToday?: string[];
  xraysNote?: string;
  nkdaConfirmed?: boolean;
  otherDrugAllergy?: string;
  informedConsentSigned?: boolean;
}

export interface AdditionalAnestheticEntry {
  id: string;
  anesthetic: AnestheticKey;
  carpules: number;
  sides: string[];
  routes: InjectionRoute[];
}

export interface LocalAnesthesiaState {
  enabled: boolean;
  declinedAnesthesia?: boolean;
  topicalUsed: boolean;
  primaryAnesthetic: AnestheticKey;
  primaryCarpules: number;
  sides?: string[];
  additionalAnesthetics?: AdditionalAnestheticEntry[];
  secondaryEnabled: boolean;
  secondaryAnesthetic: AnestheticKey;
  secondaryCarpules: number;
  secondarySides?: string[];
  routes: InjectionRoute[];
  secondaryRoutes?: InjectionRoute[];
  verificationChecked: boolean;
}

export interface NitrousOxideState {
  enabled: boolean;
  totalFlowLMin: string;
  maxPercent: '30%' | '35%' | '40%' | '45%' | '50%';
  durationMins: string;
  o2FlushAttested: boolean;
}

export interface SmartRxState {
  enabled: boolean;
  selectedPresetIds: string[];
  indication: string;
  customIndication: string;
  shorthandInput: string;
  aiNotice: string;
  pmpChecked?: 'yes' | 'no' | '';
}

export interface CompromisedTxState {
  enabled: boolean;
  declinedItems: string[];
  customDeclinedText: string;
}

export interface CrownBridgeToothEntry {
  toothId: number;
  justification?: string;
  cariesDepth?: '' | 'Moderate Dentin' | 'Deep Dentin (Near Pulp)';
  shade?: string;
}

export interface CrownBridgeProcedureData {
  subtype: 'crown_prep' | 'crown_delivery' | 'bridge_prep';
  teeth: number[];
  perToothDetails?: Record<string, CrownBridgeToothEntry>;
  cdtCode: 'D2740' | 'D2750' | 'D2790' | 'D6240/D6740';
  structuralJustifications: string[];
  preOpVerified: boolean;
  radiographType: 'PA & BW' | 'PA only' | 'FMX / CBCT';
  bwCariesConfirmed?: boolean;
  clinicallyConfirmed?: boolean;
  cariesExcavationComplete: boolean;
  coreBuildupEnabled: boolean;
  coreBuildupIndication: string;
  pulpCapEnabled: boolean;
  pulpCapType: 'Indirect Pulp Cap (D3120)' | 'Direct Pulp Cap (D3110)';
  marginDesign: 'Chamfer' | 'Shoulder' | 'Feather / Knife-edge';
  occlusalClearanceVerified: boolean;
  retractionUsed: boolean;
  impressionMethod: 'Digital Scan' | 'PVS Impression';
  shade: string;
  crownMaterial: string;
  labName: string;
  coreMaterialUsed?: string;
  bondingAgentUsed?: string;
  cementUsed?: string;
  provisionalPlaced: boolean;
  occlusionVerified: boolean;
  postOpAttested: boolean;
}

export type SurfaceCode = 'M' | 'O' | 'I' | 'D' | 'B/F' | 'L';

export type MatrixSystemOption =
  | 'None / Freehand'
  | 'Garrison Sectional'
  | 'Tofflemire'
  | 'Mylar / Clear Strip'
  | 'Greater Curve';

export interface DirectRestorativeToothEntry {
  toothId: string;
  surfaces: SurfaceCode[];
  shade: string;
  composite?: string;
  matrixSystem?: MatrixSystemOption;
  diagnosis?: DirectRestorativeData['diagnosis'];
  cariesDepth?: '' | 'Moderate Dentin' | 'Deep Dentin (Near Pulp)';
  pulpCapChoice?: DirectRestorativeData['pulpCapChoice'];
}

export interface CompositeMaterialEntry {
  id: string;
  composite: string;
  shade: string;
  layerNote?: string;
}

export interface DirectRestorativeData {
  teeth: number[];
  primaryTeeth: string[];
  surfaces: SurfaceCode[];
  /** Optional per-tooth overrides when combining multiple fillings into one card */
  perToothDetails?: Record<string, DirectRestorativeToothEntry>;
  diagnosis:
    | ''
    | 'Primary Caries'
    | 'Recurrent Caries'
    | 'Fractured Restoration'
    | 'Fractured Cusp/Incisal Edge'
    | 'Non-carious Cervical Lesion / Abfraction';
  bwCariesConfirmed?: boolean;
  clinicallyConfirmed?: boolean;
  cariesDepth: '' | 'Moderate Dentin' | 'Deep Dentin (Near Pulp)';
  pulpCapChoice:
    | ''
    | 'None'
    | 'Indirect Pulp Cap — No Exposure'
    | 'Direct Pulp Cap — Pinpoint Exposure (D3110)';
  flowableLiner: boolean;
  compositeUsed?: string;
  compositeLayers?: CompositeMaterialEntry[];
  flowableUsed?: string;
  bondingAgentUsed?: string;
  matrixSystemUsed?: MatrixSystemOption;
  wedgeAndRingVerified: boolean;
  shade: string;
  postOpVerified: boolean;
}

export type EndoCanalName = 'MB' | 'MB2' | 'DB' | 'P' | 'M' | 'D' | 'Single';

export interface EndoCanalRow {
  id: string;
  name: EndoCanalName;
  workingLengthMm: string;
  referencePoint: string;
  masterApicalFile: string;
}

export interface EndodonticsData {
  subtype:
    | 'completed_rct'
    | 'pulpal_debridement'
    | 'step1_instrumentation'
    | 'step2_obturation';
  teeth: number[];
  pulpalDiagnosis:
    | ''
    | 'Symptomatic Irreversible Pulpitis'
    | 'Asymptomatic Irreversible Pulpitis'
    | 'Pulp Necrosis'
    | 'Previously Initiated';
  apicalDiagnosis:
    | ''
    | 'Normal Apical Tissues'
    | 'Symptomatic Apical Periodontitis'
    | 'Asymptomatic Apical Periodontitis'
    | 'Acute Apical Abscess'
    | 'Chronic Apical Abscess';
  rubberDamPlaced: boolean;
  rotarySystemUsed?: string;
  sealerUsed?: string;
  obturationUsed?: string;
  canals: EndoCanalRow[];
  postOpVerified: boolean;
}

export interface SurgicalGraftingData {
  teeth: number[];
  diagnosis:
    | ''
    | 'Non-restorable subgingival caries'
    | 'Vertical root fracture'
    | 'Severe periodontal bone loss / mobility'
    | 'Pericoronal pathology / impaction'
    | 'Failed endodontic therapy';
  parqReviewed: boolean;
  extractionType:
    | ''
    | 'Simple Elevation & Forceps (D7140)'
    | 'Surgical Extraction (D7210)';
  surgicalCriteria: string[];
  boneGraftEnabled: boolean;
  boneGraftUsed?: string;
  curettageVerified: boolean;
  graftAmountCc: '' | '0.25cc' | '0.5cc' | '1.0cc';
  membraneEnabled: boolean;
  membraneUsed?: string;
  sutureCount: string;
  sutureUsed?: string;
  sutureTechnique: 'Figure-8' | 'Interrupted' | 'Cruciate';
  hemostasisDismissalChecked: boolean;
}

export interface ImplantsData {
  stage:
    | 'stage1_placement'
    | 'stage2_uncover'
    | 'scanbody_impression'
    | 'implant_crown_delivery';
  teeth: number[];
  implantSystemUsed?: string;
  cbctVerified: boolean;
  guideType: '' | 'Surgical Guide Used' | 'Freehand';
  flapType: '' | 'Full-thickness Flap' | 'Tissue Punch';
  diameterLength: string;
  insertionTorqueNcm: string;
  closureType: '' | 'Cover Screw' | 'Healing Abutment';
  postOpPaVerified: boolean;
  healingAbutmentSize: string;
  scanbodyPaVerified: boolean;
  shade: string;
  retentionType: '' | 'Screw-retained (D6058/D6065)' | 'Cement-retained';
  seatingPaVerified: boolean;
  finalTorqueNcm: '' | '20' | '25' | '30' | '35';
  screwAccessSealed: boolean;
  occlusionVerified: boolean;
}

export interface RemovableData {
  visitStep:
    | 'visit1_prelim'
    | 'visit2_final_imp'
    | 'visit3_wax_tryin'
    | 'visit4_delivery'
    | 'postop_adjustment';
  arch: '' | 'Maxillary' | 'Mandibular' | 'Both';
  prosthesisType:
    | ''
    | 'Complete Denture'
    | 'Immediate Denture'
    | 'Cast-Metal RPD'
    | 'Flexible RPD';
  prelimMethod: 'Alginate' | 'PVS' | 'Digital Scan';
  washMaterial: 'Light-body PVS' | 'Medium-body PVS' | 'Polysulfide / Zinc Oxide';
  tryInShade: string;
  tryInMold: string;
  tryInEstheticsVerified: boolean;
  soreSpotLocations: string[];
  deliveryChecksVerified: boolean;
}

export interface DeliveriesGuardsData {
  subtype: 'crown_bridge_delivery' | 'occlusal_guard' | 'athletic_retainer';
  teeth: number[];
  restorationMaterial: string;
  shade: string;
  preCementPaVerified: boolean;
  preCementClinicalOnly: boolean;
  patientEstheticApproved: boolean;
  intaglioProtocol:
    | ''
    | 'Ivoclean + Zirconia Primer'
    | 'HF Etch + Silane (e.max)'
    | 'Air-abraded / Alloy Primer';
  cementOverride: string;
  cementCleanupAttested: boolean;
  guardArch: '' | 'Upper' | 'Lower' | 'Both';
  guardType:
    | ''
    | 'Hard Acrylic'
    | 'Hard/Soft Dual Laminate'
    | 'Essix / Vivera Retainer'
    | 'Hawley Retainer'
    | 'Athletic Mouthguard';
  guardVerified: boolean;
}

export interface WhiteningData {
  subtype: 'kor_takehome_scan' | 'in_office_whitening' | 'take_home_delivery';
  systemBrand: string;
  preOpShade: string;
  postOpShade: string;
  tissueAndConsentVerified: boolean;
  cyclesCount: '2' | '3' | '4';
  minutesPerCycle: string;
  desensitizer:
    | 'KöR Desensitizer'
    | 'Potassium Nitrate'
    | 'Sodium Fluoride Varnish';
  postOpDietReviewed: boolean;
}

export type ColdTestResult = 'Not Tested' | 'Normal (+)' | 'Lingering Pain (++)' | 'No Response (-)';
export type PercussionTestResult = 'Not Tested' | 'WNL (-)' | 'Tender (+)' | 'Severely Tender (++)';
export type PalpationTestResult = 'Not Tested' | 'WNL (-)' | 'Tender (+)' | 'Swelling / Fluctuance';
export type BiteTestResult = 'Not Tested' | 'WNL (-)' | 'Pain on Release (+)';

export interface ExamToothTestRow {
  id: string;
  toothLabel: string;
  isControl?: boolean;
  cold: ColdTestResult;
  percussion: PercussionTestResult;
  palpation: PalpationTestResult;
  bite: BiteTestResult;
}

export interface ExamsData {
  subtype: 'limited_d0140' | 'comp_d0150' | 'periodic_d0120' | 'detailed_d0160';
  teeth: number[];
  regionNote: string;
  chiefComplaints: string[];
  hpiNotes: string;
  radiographsTaken: string[];
  radiographicFindings: string[];
  clinicalFindings: string[];
  diagnosticTests: ExamToothTestRow[];
  coldTest?: ColdTestResult;
  percussionTest?: PercussionTestResult;
  palpationTest?: PalpationTestResult;
  biteTest?: BiteTestResult;
  eoIoFindings: string[];
  perioScreening: '' | 'Generalized 1–3mm; minimal BOP' | 'Localized 4–5mm w/ mild BOP' | 'Generalized periodontitis (5mm+ pockets)';
  diagnoses: string[];
  txPlanItems: string[];
  customPlanNotes: string;
  examDiscussedVerified: boolean;
}

export interface ScaffoldProcedureData {
  customTitle?: string;
  teeth: number[];
  archOrRegion: string;
  summaryNotes: string;
  suggestedCode: string;
  completedAttested: boolean;
}

export interface ProcedureCartItem {
  id: string;
  category: ProcedureCategoryId;
  crownBridge?: CrownBridgeProcedureData;
  directRestorative?: DirectRestorativeData;
  endodontics?: EndodonticsData;
  surgicalGrafting?: SurgicalGraftingData;
  implants?: ImplantsData;
  removable?: RemovableData;
  deliveriesGuards?: DeliveriesGuardsData;
  whitening?: WhiteningData;
  exams?: ExamsData;
  scaffold?: ScaffoldProcedureData;
}

export interface CurveballAddendum {
  affectedSectionTitle: string;
  revisedSectionText: string;
  suggestedCdtAddition?: string;
  originalPrompt: string;
}

export interface OperatorySession {
  operatoryId: string;
  assistantId: string;
  assistantName: string;
  assistantNumber: string;
  createdByRole?: 'assistant' | 'doctor';
  updatedAt: number;
  provider: string;
  presentsFor?: string;
  baseline: PatientBaselineState;
  anesthesia: LocalAnesthesiaState;
  nitrous: NitrousOxideState;
  smartRx: SmartRxState;
  compromisedTx: CompromisedTxState;
  procedures: ProcedureCartItem[];
  curveball: CurveballAddendum | null;
  customNoteOverride?: string | null;
  customNoteStale?: boolean;
  nextVisit?: string;
}

export interface PatientDraftSlot {
  slotId: string;
  slotLabel: string;
  session: OperatorySession;
}

export interface AssistantWorkspaceState {
  activeSlotId: string;
  slots: PatientDraftSlot[];
}

export interface GuidedCapturedItem {
  id: string;
  category: string;
  answer: string;
}

export interface GuidedCategoryQuestion {
  id: string;
  category: string;
  roleOwner: 'assistant' | 'doctor' | 'either';
  question: string;
  quickOptions: string[];
  allowMulti: boolean;
  placeholder: string;
  defaultValue: string;
}

export interface DrExamAddendumData {
  currentStep: number;
  eoIoFindings: string[];
  eoIoCustom: string;
  diagnosticTests?: ExamToothTestRow[];
  radiographicFindings: string[];
  radiographicCustom: string;
  structuralJustifications: string[];
  diagnoses: string[];
  diagnosisCustom: string;
  txPlans: string[];
  txPlanCustom: string;
  recallInterval: '' | '3 months' | '4 months' | '6 months' | 'PRN / Surgical follow-up';
  doctorFreeText: string;
  appliedSections?: string[];
  isCollapsed?: boolean;
}

export interface QueueAiAuditSnapshot {
  score: number | null;
  critique: string;
  auditFlags: string[];
  annotations: ProfessorAnnotation[];
  hasRunProfessorAi: boolean;
  updatedAt: number;
}

export interface DrQueueItem {
  id: string;
  operatoryId: string;
  assistantId: string;
  assistantName: string;
  assistantNumber: string;
  createdAt: number;
  label: string;
  provider: string;
  cdtCodes: string[];
  fullNote: string;
  claimNarrative: string;
  drExamAddendum: DrExamAddendumData;
  drExamNotes: string;
  status: 'pending_review' | 'finalized';
  sessionSnapshot: OperatorySession;
  aiAudit?: QueueAiAuditSnapshot | null;
}

export interface GuardrailIssue {
  id: string;
  label: string;
  severity: 'blocking' | 'warning';
}

export interface GuardrailResult {
  passed: boolean;
  issues: GuardrailIssue[];
}

export interface ProfessorQuickFix {
  label: string;
  replacementText: string;
}

export interface ProfessorAnnotation {
  id: string;
  severity: 'critical' | 'warning' | 'polish';
  anchorType: 'highlight' | 'missing_section';
  exactQuote: string;
  sectionLabel: string;
  marginComment: string;
  promptQuestion: string;
  quickFixes: ProfessorQuickFix[];
  customPlaceholder: string;
  source?: 'instant' | 'ai';
}

