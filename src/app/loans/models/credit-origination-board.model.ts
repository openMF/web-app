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
}

export interface CreditOriginationScoreComponent {
  code: ForwardCompatible<CreditOriginationScoreComponentCode>;
  displayName: string;
  required: boolean;
  status: ForwardCompatible<CreditOriginationScoreComponentStatus>;
  kind?: 'FILTER' | 'BLOCK' | 'OPTIONAL' | null;
  applicability?: 'REQUIRED' | 'OPTIONAL' | 'NOT_APPLICABLE' | null;
  evaluation?: string | null;
  points?: number | null;
  maxPoints?: number | null;
  measuredValue?: number | null;
  requiredValue?: number | null;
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

function pointsOrNull(value: unknown, max: number): number | null {
  return isCount(value) && value <= max ? value : null;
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
    pauseReason: stringOrNull(value.pauseReason)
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
        source: stringOrNull(value.source)
      }
    : null;
}

const idOrNull = (value: unknown): number | null => (isPositiveId(value) ? value : null);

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
    points: isPositiveId(item.maxPoints) ? pointsOrNull(item.points, item.maxPoints) : null,
    maxPoints: countOrNull(item.maxPoints),
    measuredValue: numberOrNull(item.measuredValue),
    requiredValue: countOrNull(item.requiredValue),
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
    currentStageAging: aging
  };
}
