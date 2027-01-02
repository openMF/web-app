/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * A known backend value or any value a newer plugin may add. Unknown values keep their identity and
 * are rendered with neutral fallback labels, never asserted into the known union.
 */
export type ForwardCompatible<Known extends string> = Known | (string & Record<never, never>);

export type CreditOriginationStageCode =
  | 'ONBOARDING'
  | 'COMPLIANCE'
  | 'PARAMETRIC_SCORE'
  | 'FILE_INTEGRATION'
  | 'CREDIT_ANALYSIS'
  | 'APPROVAL'
  | 'LEGAL_INSTRUMENTATION'
  | 'DISBURSEMENT'
  | 'RECOVERY';

/** Backend phase order (savings-plugin CreditOriginationStageCode). */
export const CREDIT_ORIGINATION_STAGE_CODES: readonly CreditOriginationStageCode[] = [
  'ONBOARDING',
  'COMPLIANCE',
  'PARAMETRIC_SCORE',
  'FILE_INTEGRATION',
  'CREDIT_ANALYSIS',
  'APPROVAL',
  'LEGAL_INSTRUMENTATION',
  'DISBURSEMENT',
  'RECOVERY'
];

export type CreditOriginationStageStatus =
  | 'COMPLETED'
  | 'CURRENT'
  | 'PENDING'
  | 'PAUSED'
  | 'REJECTED'
  | 'BLOCKED'
  | 'FAILED'
  | 'CANCELLED'
  | 'WITHDRAWN'
  | 'WRITTEN_OFF'
  | 'LOST';

/** Backend terminal outcomes (CreditOriginationBoardAssembler); LOST is a lost Twenty CRM opportunity. */
export const CREDIT_ORIGINATION_TERMINAL_STATUSES: readonly string[] = [
  'REJECTED',
  'BLOCKED',
  'FAILED',
  'CANCELLED',
  'WITHDRAWN',
  'WRITTEN_OFF',
  'LOST'
];

export type CreditOriginationScoreComponentCode =
  | 'IDENTITY'
  | 'BANK_STATEMENTS'
  | 'LEGAL_DOCUMENTATION'
  | 'UPDATED_BUREAU'
  | 'CREDIT_BUREAU'
  | 'PAYMENT_CAPACITY'
  | 'SYNTAGE'
  | 'SAT'
  | 'RUG'
  | 'RPC';

/** Display caps from the specification. Scoring and decisions are managed by the backend. */
export const CREDIT_ORIGINATION_SCORE_WEIGHTS = [
  { code: 'CREDIT_BUREAU', points: 40 },
  { code: 'PAYMENT_CAPACITY', points: 40 },
  { code: 'SYNTAGE', points: 15 },
  { code: 'SAT', points: 5 }
] as const;

export type CreditOriginationScoreComponentStatus =
  'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'UNAVAILABLE' | 'NOT_APPLICABLE';

export const CREDIT_CUSTOMER_PROFILES = [
  'NATURAL_PERSON',
  'SOLE_PROPRIETORSHIP',
  'LEGAL_ENTITY'
] as const;
export type CreditCustomerProfile = (typeof CREDIT_CUSTOMER_PROFILES)[number];

export const CREDIT_SCORE_OUTCOMES = [
  'PRE_APPROVED',
  'HUMAN_REVIEW',
  'REJECTED'
] as const;
export type CreditScoreOutcome = (typeof CREDIT_SCORE_OUTCOMES)[number];

export interface CreditParametricScore {
  state: ForwardCompatible<'FILTERS_PENDING' | 'IN_PROGRESS' | 'PAUSED' | 'FINALIZED'>;
  customerProfile: CreditCustomerProfile | null;
  scoringProfile: CreditCustomerProfile | null;
  accumulatedPoints: number | null;
  maxPoints: number;
  finalScore: number | null;
  outcome: CreditScoreOutcome | null;
  projectedOutcome: CreditScoreOutcome | null;
  pendingRequirements: string[] | null;
  pauseReason: string | null;
  /** The fields below are absent on plugin versions before WEB-1839. */
  satisfiedFilters?: number | null;
  requiredFilters?: number | null;
  evaluatedBlocks?: number | null;
  totalBlocks?: number | null;
  /** Points of the evaluated blocks while a mandatory filter still withholds the official points. */
  provisionalPoints?: number | null;
  projection?: CreditScoreProjection | null;
  depositOffer?: CreditScoreOffer | null;
}

export interface CreditScoreOffer {
  occurredOn: string;
  reference: string | null;
}

export interface CreditScoreScenario {
  points: number;
  outcome: CreditScoreOutcome;
  blocks: { component: string; points: number }[];
}

/** The scores the pending blocks still allow, calculated by the backend. It is never a final score. */
export interface CreditScoreProjection {
  minimumPoints: number;
  maximumPoints: number;
  /** True while a mandatory filter is pending, so that the points are hypothetical. */
  provisional: boolean;
  possibleOutcomes: CreditScoreOutcome[];
  guaranteedOutcome: CreditScoreOutcome | null;
  pendingComponents: string[];
  scenarios: CreditScoreScenario[];
}

export interface CreditOriginationSync {
  status: ForwardCompatible<'AVAILABLE' | 'MISSING' | 'STALE' | 'UNAVAILABLE'>;
  observedAt: string | null;
}

export interface CreditOriginationDecision {
  type: string;
  decision: string | null;
  responsibleUser: string | null;
  decidedAt: string;
  source: string | null;
  /** Absent on plugin versions before WEB-1839. */
  stage?: string | null;
  reason?: string | null;
}

export interface CreditOriginationApplication {
  type: ForwardCompatible<'NEW' | 'RENEWAL' | 'RESTRUCTURING'> | null;
  submittedOn: string | null;
  maskedIdHash: string | null;
  officeName: string | null;
  productName: string | null;
  previousLoan: { loanId: number | null; accountNo: string | null; reference: string | null } | null;
}

export interface CreditUpdatedBureau {
  status: ForwardCompatible<
    'NOT_APPLICABLE' | 'SATISFIED' | 'MISSING_CONSULTATION' | 'MISSING_AUTHORIZATION' | 'UNKNOWN'
  >;
  reason: string | null;
  applicationSubmittedOn: string | null;
  consultedOn: string | null;
  authorizedBy: string | null;
  authorizedOn: string | null;
  responsibleOfficer: string | null;
  blocks: string | null;
}

export type CreditRequirementStatus = ForwardCompatible<'COMPLETE' | 'INCOMPLETE' | 'NOT_APPLICABLE' | 'UNKNOWN'>;

export interface CreditC0441 {
  status: CreditRequirementStatus;
  reason: string | null;
  effectiveFrom: string | null;
  eventDate: string | null;
  blocks: string | null;
}

export interface CreditMicrocredit {
  status: CreditRequirementStatus;
  reason: string | null;
  items: { document: string; status: string }[];
}

export interface CreditFileRetention {
  status: ForwardCompatible<'NOT_STARTED' | 'ACTIVE' | 'PERIOD_ENDED' | 'UNKNOWN'>;
  reason: string | null;
  periodYears: number | null;
  terminatedOn: string | null;
  retainUntil: string | null;
  legalHold: boolean | null;
  extended: boolean | null;
  extensionReason: string | null;
  /** Why Mifos X refuses to delete the documents of the credit; null when it does not. */
  deletionBlock: string | null;
}

export interface CreditOriginationRegulatory {
  updatedBureau: CreditUpdatedBureau | null;
  c0441: CreditC0441 | null;
  microcredit: CreditMicrocredit | null;
  retention: CreditFileRetention | null;
}

/** What a board shows of the file without opening it. The counts are null while the status is UNKNOWN. */
export interface CreditFileIndexSummary {
  status: ForwardCompatible<'COMPLETE' | 'MISSING_ITEMS' | 'UNKNOWN'>;
  indexedCount: number | null;
  requiredCount: number | null;
  missingCount: number | null;
}

/** The NOM-151 certificate of one document. The backend never infers it from the external ID. */
export interface CreditFileCertification {
  status: ForwardCompatible<'CERTIFIED' | 'MISSING' | 'NOT_APPLICABLE' | 'UNKNOWN'>;
  reference: string | null;
  certifiedOn: string | null;
}

export interface CreditFileIndexEntry {
  document: string;
  stage: string | null;
  system: string | null;
  externalId: string | null;
  custodian: string | null;
  status: string;
  /** Null while there is no document to certify. */
  certification: CreditFileCertification | null;
}

export const CREDIT_FILE_CONSULTATION_CATEGORIES = [
  'CNBV',
  'INTERNAL_AUDIT',
  'AUTHORIZED_PERSONNEL'
] as const;

/** What the user declares when opening a file. A consultation for the CNBV needs the reference of its request. */
export interface CreditFileConsultation {
  consultationCategory?: string;
  consultationReason?: string;
  requestReference?: string;
}

export interface CreditFileAccess {
  accessedAt: string;
  user: string;
  role: string | null;
  resource: string | null;
  /** What the user declared when opening the file, never derived from the role. */
  category: string | null;
  reason: string | null;
  requestReference: string | null;
}

export interface CreditFileIndex extends CreditFileIndexSummary {
  /** Null when no source could be consulted, which the backend does not log as an access. */
  entries: CreditFileIndexEntry[] | null;
  accessLog: CreditFileAccess[] | null;
}

export interface CreditOriginationScoreComponent {
  code: ForwardCompatible<CreditOriginationScoreComponentCode>;
  displayName: string;
  required: boolean;
  status: ForwardCompatible<CreditOriginationScoreComponentStatus>;
  kind?: 'FILTER' | 'BLOCK' | 'OPTIONAL' | null;
  applicability?: 'REQUIRED' | 'OPTIONAL' | 'NOT_APPLICABLE' | null;
  evaluation?: string | null;
  evaluationDetail?: string | null;
  points?: number | null;
  maxPoints?: number | null;
  measuredValue?: number | null;
  requiredValue?: number | null;
  /** Points of a block that are not official yet because a mandatory filter is pending. */
  provisionalPoints?: number | null;
  evidenceSource?: string | null;
  evidenceReference?: string | null;
  occurredOn?: string | null;
  lastUpdatedOn?: string | null;
  reason?: string | null;
}

export type CreditOriginationAgingStatus = 'ON_TIME' | 'STALLED' | 'UNKNOWN' | 'NOT_APPLICABLE';

export type CreditOriginationTrafficLight = 'NONE' | 'YELLOW' | 'ORANGE' | 'RED' | 'UNKNOWN' | 'NOT_APPLICABLE';

export interface CreditOriginationAgingData {
  stage: ForwardCompatible<CreditOriginationStageCode> | null;
  enteredOn: string | null;
  enteredOnSource: string | null;
  businessDate: string | null;
  daysInStage: number | null;
  daysSinceLastAction?: number | null;
  lastActionOn?: string | null;
  lastActionSource?: string | null;
  trafficLight?: ForwardCompatible<CreditOriginationTrafficLight> | null;
  inactiveThresholdDays?: number | null;
  status: ForwardCompatible<CreditOriginationAgingStatus>;
  thresholdDays: number;
  unit: string;
}

export interface CreditOriginationStageDetails {
  source?: string | null;
  sourceStatus?: string | null;
  actorId?: number | null;
  actorName?: string | null;
  sourceReference?: string | null;
  reason?: string | null;
  transactionId?: number | null;
  amount?: number | null;
  currencyCode?: string | null;
  loanStatus?: string | null;
}

export interface CreditOriginationStage {
  code: ForwardCompatible<CreditOriginationStageCode>;
  displayName: string;
  status: ForwardCompatible<CreditOriginationStageStatus>;
  completedOn?: string | null;
  details?: CreditOriginationStageDetails | null;
  /** Absent on plugin versions before WEB-1412. */
  enteredOn?: string | null;
  lastUpdatedOn?: string | null;
  /** Null when the backend has no requirement model for the phase (every phase except PARAMETRIC_SCORE). */
  pendingRequirements?: string[] | null;
  scoreComponents?: CreditOriginationScoreComponent[] | null;
}

export interface CreditOriginationBoard {
  creditApplicationId: number | null;
  clientId: number | null;
  loanId: number | null;
  applicationId?: string | null;
  customerName?: string | null;
  customerProfile?: CreditCustomerProfile | null;
  responsibleParty?: string | null;
  parametricScore?: CreditParametricScore | null;
  humanDecisions?: CreditOriginationDecision[] | null;
  crmSync?: CreditOriginationSync | null;
  prospectId?: number | null;
  currentStage?: ForwardCompatible<CreditOriginationStageCode> | null;
  stages: CreditOriginationStage[];
  officeId?: number | null;
  productId?: number | null;
  responsibleStaffId?: number | null;
  responsibleStaffName?: string | null;
  currentStageAging?: CreditOriginationAgingData | null;
  /** Null on plugin versions before WEB-1839. */
  application?: CreditOriginationApplication | null;
  regulatory?: CreditOriginationRegulatory | null;
  fileIndexSummary?: CreditFileIndexSummary | null;
}

export function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStageCode(value: unknown): value is CreditOriginationStageCode {
  return CREDIT_ORIGINATION_STAGE_CODES.includes(value as CreditOriginationStageCode);
}

export const optionalString = (value: unknown): value is string | null | undefined =>
  value === null || value === undefined || typeof value === 'string';

export function isApplicationId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 256;
}

export const stringOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export const countOrNull = (value: unknown): number | null => (isCount(value) ? value : null);

export function isCreditCustomerProfile(value: unknown): value is CreditCustomerProfile {
  return CREDIT_CUSTOMER_PROFILES.some((profile) => profile === value);
}

function scoreOutcome(value: unknown): CreditScoreOutcome | null {
  return CREDIT_SCORE_OUTCOMES.find((outcome) => outcome === value) ?? null;
}

/** The items of an optional array that can be read; the rest of the response does not depend on them. */
function records<T>(value: unknown, read: (item: unknown) => T | null): T[] {
  return Array.isArray(value) ? value.map(read).filter((item) => item !== null) : [];
}

function pointsOrNull(value: unknown, max: number): number | null {
  return isCount(value) && value <= max ? value : null;
}

function normalizeProjection(value: unknown, max: number): CreditScoreProjection | null {
  if (!isRecord(value)) return null;
  const minimumPoints = pointsOrNull(value.minimumPoints, max);
  const maximumPoints = pointsOrNull(value.maximumPoints, max);
  if (minimumPoints === null || maximumPoints === null || minimumPoints > maximumPoints) return null;
  return {
    minimumPoints,
    maximumPoints,
    // Points count as official only when the server says so.
    provisional: value.provisional !== false,
    possibleOutcomes: records(value.possibleOutcomes, scoreOutcome),
    guaranteedOutcome: scoreOutcome(value.guaranteedOutcome),
    pendingComponents: records(value.pendingComponents, stringOrNull),
    scenarios: records(value.scenarios, (scenario) => {
      if (!isRecord(scenario)) return null;
      const points = pointsOrNull(scenario.points, max);
      const outcome = scoreOutcome(scenario.outcome);
      if (points === null || !outcome) return null;
      const blocks = records(scenario.blocks, (block) =>
        isRecord(block) && typeof block.component === 'string' && isCount(block.points)
          ? { component: block.component, points: block.points }
          : null
      );
      return { points, outcome, blocks };
    })
  };
}

export function normalizeOffer(value: unknown): CreditScoreOffer | null {
  if (!isRecord(value)) return null;
  const occurredOn = normalizeTimestamp(value.occurredOn);
  return occurredOn ? { occurredOn, reference: stringOrNull(value.sourceReference) } : null;
}

export function normalizeParametricScore(value: unknown): CreditParametricScore | null {
  if (!isRecord(value) || typeof value.state !== 'string' || !isPositiveId(value.maxPoints)) return null;
  const pending = value.pendingRequirements;
  return {
    state: value.state,
    customerProfile: isCreditCustomerProfile(value.customerProfile) ? value.customerProfile : null,
    scoringProfile: isCreditCustomerProfile(value.scoringProfile) ? value.scoringProfile : null,
    accumulatedPoints:
      value.state === 'IN_PROGRESS' || value.state === 'PAUSED' || value.state === 'FINALIZED'
        ? pointsOrNull(value.accumulatedPoints, value.maxPoints)
        : null,
    maxPoints: value.maxPoints,
    finalScore: value.state === 'FINALIZED' ? pointsOrNull(value.finalScore, value.maxPoints) : null,
    outcome: value.state === 'FINALIZED' ? scoreOutcome(value.outcome) : null,
    projectedOutcome: scoreOutcome(value.projectedOutcome),
    pendingRequirements: Array.isArray(pending)
      ? [...new Set(pending.filter((code): code is string => typeof code === 'string'))]
      : null,
    pauseReason: stringOrNull(value.pauseReason),
    satisfiedFilters: countOrNull(value.satisfiedFilters),
    requiredFilters: countOrNull(value.requiredFilters),
    evaluatedBlocks: countOrNull(value.evaluatedBlocks),
    totalBlocks: countOrNull(value.totalBlocks),
    provisionalPoints: pointsOrNull(value.provisionalPoints, value.maxPoints),
    projection: normalizeProjection(value.projection, value.maxPoints),
    depositOffer: normalizeOffer(value.depositOfferEvent)
  };
}

export function normalizeOriginationSync(value: unknown): CreditOriginationSync | null {
  return isRecord(value) && typeof value.status === 'string'
    ? { status: value.status, observedAt: normalizeTimestamp(value.observedAt) }
    : null;
}

function normalizeDecision(value: unknown): CreditOriginationDecision | null {
  if (!isRecord(value) || typeof value.type !== 'string' || !optionalString(value.decision)) return null;
  const decidedAt = normalizeTimestamp(value.decidedAt);
  return decidedAt
    ? {
        type: value.type,
        decision: value.decision ?? null,
        responsibleUser: stringOrNull(value.responsibleUser),
        decidedAt,
        source: stringOrNull(value.source),
        stage: stringOrNull(value.stage),
        reason: stringOrNull(value.reason)
      }
    : null;
}

const idOrNull = (value: unknown): number | null => (isPositiveId(value) ? value : null);

export const booleanOrNull = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null);

/** Normalizes an OffsetDateTime that Jackson may write as ISO text or epoch seconds. */
export function normalizeTimestamp(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value * 1000);
    // Finite but out-of-range epochs produce an invalid Date, which toISOString rejects.
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
}

/** Normalizes a LocalDate that may arrive as `yyyy-MM-dd` or `[yyyy, M, d]`. */
export function normalizeLocalDate(value: unknown): string | null {
  if (Array.isArray(value) && value.length === 3 && value.every((part) => Number.isInteger(part))) {
    const [
      year,
      month,
      day
    ] = value as number[];
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function normalizeAging(value: unknown): CreditOriginationAgingData | null | undefined {
  if (value === null || value === undefined) return null;
  // Undefined marks a present but malformed aging object.
  if (!isRecord(value) || typeof value.status !== 'string') return undefined;
  return {
    stage: stringOrNull(value.stage),
    enteredOn: normalizeTimestamp(value.enteredOn),
    enteredOnSource: stringOrNull(value.enteredOnSource),
    businessDate: normalizeLocalDate(value.businessDate),
    // Missing or malformed days remain unknown; they never become zero.
    daysInStage: countOrNull(value.daysInStage),
    daysSinceLastAction: countOrNull(value.daysSinceLastAction),
    lastActionOn: normalizeTimestamp(value.lastActionOn),
    lastActionSource: stringOrNull(value.lastActionSource),
    trafficLight: stringOrNull(value.trafficLight),
    inactiveThresholdDays: countOrNull(value.inactiveThresholdDays),
    // Unrecognized statuses keep their value and render with the neutral "unknown" label.
    status: value.status,
    thresholdDays: isCount(value.thresholdDays) ? value.thresholdDays : 7,
    unit: stringOrNull(value.unit) ?? ''
  };
}

function normalizeComponent(item: unknown): CreditOriginationScoreComponent | null {
  if (
    !isRecord(item) ||
    typeof item.code !== 'string' ||
    typeof item.required !== 'boolean' ||
    typeof item.status !== 'string' ||
    ![
      item.displayName,
      item.evidenceSource,
      item.evidenceReference,
      item.reason
    ].every(optionalString)
  ) {
    return null;
  }
  return {
    code: item.code,
    displayName: stringOrNull(item.displayName) ?? item.code,
    required: item.required,
    status: item.status,
    kind: item.kind === 'FILTER' || item.kind === 'BLOCK' || item.kind === 'OPTIONAL' ? item.kind : null,
    applicability:
      item.applicability === 'REQUIRED' || item.applicability === 'OPTIONAL' || item.applicability === 'NOT_APPLICABLE'
        ? item.applicability
        : null,
    evaluation: stringOrNull(item.evaluation),
    evaluationDetail: stringOrNull(item.evaluationDetail),
    points: isPositiveId(item.maxPoints) ? pointsOrNull(item.points, item.maxPoints) : null,
    maxPoints: countOrNull(item.maxPoints),
    measuredValue: numberOrNull(item.measuredValue),
    requiredValue: countOrNull(item.requiredValue),
    provisionalPoints: isPositiveId(item.maxPoints) ? pointsOrNull(item.provisionalPoints, item.maxPoints) : null,
    evidenceSource: stringOrNull(item.evidenceSource),
    evidenceReference: stringOrNull(item.evidenceReference),
    occurredOn: normalizeTimestamp(item.occurredOn),
    lastUpdatedOn: normalizeTimestamp(item.lastUpdatedOn),
    reason: stringOrNull(item.reason)
  };
}

function normalizeComponents(value: unknown): CreditOriginationScoreComponent[] | null | undefined {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return undefined;
  const components = value.map(normalizeComponent);
  return components.every((component) => component !== null) &&
    new Set(components.map((component) => component?.code)).size === components.length
    ? (components as CreditOriginationScoreComponent[])
    : undefined;
}

function normalizeDetails(value: unknown): CreditOriginationStageDetails | null {
  if (!isRecord(value)) return null;
  return {
    source: stringOrNull(value.source),
    sourceStatus: stringOrNull(value.sourceStatus),
    actorId: idOrNull(value.actorId),
    actorName: stringOrNull(value.actorName),
    sourceReference: stringOrNull(value.sourceReference),
    reason: stringOrNull(value.reason),
    transactionId: idOrNull(value.transactionId),
    amount: numberOrNull(value.amount),
    currencyCode: stringOrNull(value.currencyCode),
    loanStatus: stringOrNull(value.loanStatus)
  };
}

export function normalizeCreditOriginationStage(stage: unknown): CreditOriginationStage | null {
  if (!isRecord(stage) || typeof stage.code !== 'string' || typeof stage.status !== 'string') return null;
  const components = normalizeComponents(stage.scoreComponents);
  const pending = stage.pendingRequirements;
  if (
    components === undefined ||
    !(
      pending === null ||
      pending === undefined ||
      (Array.isArray(pending) && pending.every((item) => typeof item === 'string'))
    )
  ) {
    return null;
  }
  return {
    // Unrecognized codes and statuses are kept and rendered with neutral labels, never the raw enum.
    code: stage.code,
    displayName: stringOrNull(stage.displayName) ?? stage.code,
    status: stage.status,
    completedOn: normalizeTimestamp(stage.completedOn),
    details: normalizeDetails(stage.details),
    enteredOn: normalizeTimestamp(stage.enteredOn),
    lastUpdatedOn: normalizeTimestamp(stage.lastUpdatedOn),
    pendingRequirements: (pending as string[] | null | undefined) ?? null,
    scoreComponents: components
  };
}

export function normalizeApplication(value: unknown): CreditOriginationApplication | null {
  if (!isRecord(value)) return null;
  const previous = value.previousLoan;
  return {
    type: stringOrNull(value.type),
    submittedOn: normalizeTimestamp(value.submittedOn),
    maskedIdHash: stringOrNull(value.maskedIdHash),
    officeName: stringOrNull(value.officeName),
    productName: stringOrNull(value.productName),
    previousLoan: isRecord(previous)
      ? {
          loanId: idOrNull(previous.loanId),
          accountNo: stringOrNull(previous.accountNo),
          reference: stringOrNull(previous.reference)
        }
      : null
  };
}

export function normalizeRegulatory(value: unknown): CreditOriginationRegulatory | null {
  if (!isRecord(value)) return null;
  const { updatedBureau: bureau, c0441, microcredit, retention } = value;
  return {
    updatedBureau:
      isRecord(bureau) && typeof bureau.status === 'string'
        ? {
            status: bureau.status,
            reason: stringOrNull(bureau.reason),
            applicationSubmittedOn: normalizeTimestamp(bureau.applicationSubmittedOn),
            consultedOn: normalizeTimestamp(bureau.consultedOn),
            authorizedBy: stringOrNull(bureau.authorizedBy),
            authorizedOn: normalizeTimestamp(bureau.authorizedOn),
            responsibleOfficer: stringOrNull(bureau.responsibleOfficer),
            blocks: stringOrNull(bureau.blocks)
          }
        : null,
    c0441:
      isRecord(c0441) && typeof c0441.status === 'string'
        ? {
            status: c0441.status,
            reason: stringOrNull(c0441.reason),
            effectiveFrom: normalizeLocalDate(c0441.effectiveFrom),
            eventDate: normalizeLocalDate(c0441.eventDate),
            blocks: stringOrNull(c0441.blocks)
          }
        : null,
    microcredit:
      isRecord(microcredit) && typeof microcredit.status === 'string'
        ? {
            status: microcredit.status,
            reason: stringOrNull(microcredit.reason),
            items: records(microcredit.items, (item) =>
              isRecord(item) && typeof item.document === 'string' && typeof item.status === 'string'
                ? { document: item.document, status: item.status }
                : null
            )
          }
        : null,
    retention: normalizeFileRetention(retention)
  };
}

export function normalizeFileRetention(value: unknown): CreditFileRetention | null {
  return isRecord(value) && typeof value.status === 'string'
    ? {
        status: value.status,
        reason: stringOrNull(value.reason),
        periodYears: countOrNull(value.periodYears),
        terminatedOn: normalizeLocalDate(value.terminatedOn),
        retainUntil: normalizeLocalDate(value.retainUntil),
        legalHold: booleanOrNull(value.legalHold),
        extended: booleanOrNull(value.extended),
        extensionReason: stringOrNull(value.extensionReason),
        deletionBlock: stringOrNull(value.deletionBlock)
      }
    : null;
}

export function normalizeFileIndexSummary(value: unknown): CreditFileIndexSummary | null {
  return isRecord(value) && typeof value.status === 'string'
    ? {
        status: value.status,
        indexedCount: countOrNull(value.indexedCount),
        requiredCount: countOrNull(value.requiredCount),
        missingCount: countOrNull(value.missingCount)
      }
    : null;
}

function normalizeCertification(value: unknown): CreditFileCertification | null {
  return isRecord(value) && typeof value.status === 'string'
    ? {
        status: value.status,
        reference: stringOrNull(value.reference),
        certifiedOn: normalizeTimestamp(value.certifiedOn)
      }
    : null;
}

/** Reads the file index of one application. Returns null when it cannot be verified as that application's. */
export function normalizeCreditFileIndex(
  value: unknown,
  board: Pick<CreditOriginationBoard, 'creditApplicationId' | 'applicationId'>
): CreditFileIndex | null {
  const summary = normalizeFileIndexSummary(value);
  if (
    !summary ||
    !isRecord(value) ||
    (board.creditApplicationId
      ? value.creditApplicationId !== board.creditApplicationId
      : value.applicationId !== board.applicationId)
  ) {
    return null;
  }
  return {
    ...summary,
    entries: Array.isArray(value.entries)
      ? records(value.entries, (entry) =>
          isRecord(entry) && typeof entry.document === 'string' && typeof entry.status === 'string'
            ? {
                document: entry.document,
                stage: stringOrNull(entry.stage),
                system: stringOrNull(entry.system),
                externalId: stringOrNull(entry.externalId),
                custodian: stringOrNull(entry.custodian),
                status: entry.status,
                certification: normalizeCertification(entry.certification)
              }
            : null
        )
      : null,
    accessLog: Array.isArray(value.accessLog)
      ? records(value.accessLog, (access) => {
          const accessedAt = isRecord(access) ? normalizeTimestamp(access.accessedAt) : null;
          return isRecord(access) && accessedAt && typeof access.user === 'string'
            ? {
                accessedAt,
                user: access.user,
                role: stringOrNull(access.role),
                resource: stringOrNull(access.resource),
                category: stringOrNull(access.category),
                reason: stringOrNull(access.reason),
                requestReference: stringOrNull(access.requestReference)
              }
            : null;
        })
      : null
  };
}

/**
 * Validates the identifiers and structure the board renders from. Fields added by WEB-1412 are
 * optional so older plugin deployments keep their existing board. Returns null when the response
 * cannot be trusted.
 */
export function normalizeCreditOriginationBoard(value: unknown): CreditOriginationBoard | null {
  if (!isRecord(value)) return null;
  const creditApplicationId = value.creditApplicationId ?? null;
  const clientId = value.clientId ?? null;
  if (
    (!isPositiveId(creditApplicationId) && !(creditApplicationId === null && isApplicationId(value.applicationId))) ||
    (!isPositiveId(clientId) && !(creditApplicationId === null && clientId === null)) ||
    !Array.isArray(value.stages)
  ) {
    return null;
  }
  const stages = value.stages.map(normalizeCreditOriginationStage);
  if (stages.some((stage) => stage === null)) return null;
  if (new Set(stages.map((stage) => stage?.code)).size !== stages.length) return null;
  const aging = normalizeAging(value.currentStageAging);
  if (aging === undefined) return null;
  // Modern responses omit both officer fields when a loan is unassigned.
  const hasStaffData =
    'responsibleStaffId' in value ||
    'responsibleStaffName' in value ||
    aging?.inactiveThresholdDays != null ||
    isRecord(value.crmSync) ||
    isRecord(value.parametricScore);
  return {
    creditApplicationId: idOrNull(value.creditApplicationId),
    clientId: idOrNull(value.clientId),
    loanId: idOrNull(value.loanId) ?? idOrNull(value.creditApplicationId),
    applicationId: isApplicationId(value.applicationId) ? value.applicationId : null,
    customerName: stringOrNull(value.customerName),
    customerProfile: isCreditCustomerProfile(value.customerProfile) ? value.customerProfile : null,
    responsibleParty: stringOrNull(value.responsibleParty),
    parametricScore: normalizeParametricScore(value.parametricScore),
    humanDecisions: Array.isArray(value.humanDecisions)
      ? value.humanDecisions.map(normalizeDecision).filter((decision) => decision !== null)
      : null,
    crmSync: normalizeOriginationSync(value.crmSync),
    prospectId: idOrNull(value.prospectId),
    currentStage: stringOrNull(value.currentStage),
    stages: stages as CreditOriginationStage[],
    officeId: idOrNull(value.officeId),
    productId: idOrNull(value.productId),
    responsibleStaffId: idOrNull(value.responsibleStaffId),
    // Undefined means the server predates the field; null means no loan officer is assigned.
    responsibleStaffName:
      typeof value.responsibleStaffName === 'string' ? value.responsibleStaffName : hasStaffData ? null : undefined,
    currentStageAging: aging,
    application: normalizeApplication(value.application),
    regulatory: normalizeRegulatory(value.regulatory),
    fileIndexSummary: normalizeFileIndexSummary(value.fileIndexSummary)
  };
}
