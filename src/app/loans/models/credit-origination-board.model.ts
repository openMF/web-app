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
  'COMPLETED' | 'CURRENT' | 'PENDING' | 'REJECTED' | 'BLOCKED' | 'FAILED' | 'CANCELLED' | 'WITHDRAWN' | 'WRITTEN_OFF';

export const CREDIT_ORIGINATION_TERMINAL_STATUSES: readonly string[] = [
  'REJECTED',
  'BLOCKED',
  'FAILED',
  'CANCELLED',
  'WITHDRAWN',
  'WRITTEN_OFF'
];

export type CreditOriginationScoreComponentCode = 'SAT' | 'CREDIT_BUREAU' | 'SYNTAGE' | 'RUG' | 'RPC';

/** Reference UI order. The backend's `required` flag stays authoritative. */
export const CREDIT_ORIGINATION_SCORE_DISPLAY_ORDER: readonly CreditOriginationScoreComponentCode[] = [
  'SAT',
  'CREDIT_BUREAU',
  'RUG',
  'RPC',
  'SYNTAGE'
];

export type CreditOriginationScoreComponentStatus =
  'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'UNAVAILABLE';

export interface CreditOriginationScoreComponent {
  code: ForwardCompatible<CreditOriginationScoreComponentCode>;
  displayName: string;
  required: boolean;
  status: ForwardCompatible<CreditOriginationScoreComponentStatus>;
  evidenceSource?: string | null;
  evidenceReference?: string | null;
  occurredOn?: string | null;
  lastUpdatedOn?: string | null;
  reason?: string | null;
}

export type CreditOriginationAgingStatus = 'ON_TIME' | 'STALLED' | 'UNKNOWN' | 'NOT_APPLICABLE';

export interface CreditOriginationAgingData {
  stage: ForwardCompatible<CreditOriginationStageCode> | null;
  enteredOn: string | null;
  enteredOnSource: string | null;
  businessDate: string | null;
  daysInStage: number | null;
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
  creditApplicationId: number;
  clientId: number;
  loanId: number;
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

export const stringOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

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
    daysInStage: isCount(value.daysInStage) ? value.daysInStage : null,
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
  return components.every((component) => component !== null)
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
  if (
    !isRecord(value) ||
    !isPositiveId(value.creditApplicationId) ||
    !isPositiveId(value.clientId) ||
    !Array.isArray(value.stages)
  ) {
    return null;
  }
  const stages = value.stages.map(normalizeCreditOriginationStage);
  if (stages.some((stage) => stage === null)) return null;
  const aging = normalizeAging(value.currentStageAging);
  if (aging === undefined) return null;
  return {
    creditApplicationId: value.creditApplicationId,
    clientId: value.clientId,
    loanId: idOrNull(value.loanId) ?? value.creditApplicationId,
    prospectId: idOrNull(value.prospectId),
    currentStage: stringOrNull(value.currentStage),
    stages: stages as CreditOriginationStage[],
    officeId: idOrNull(value.officeId),
    productId: idOrNull(value.productId),
    responsibleStaffId: idOrNull(value.responsibleStaffId),
    // Undefined means the server predates the field; null means no loan officer is assigned.
    responsibleStaffName:
      typeof value.responsibleStaffName === 'string'
        ? value.responsibleStaffName
        : 'responsibleStaffId' in value || 'responsibleStaffName' in value
          ? null
          : undefined,
    currentStageAging: aging
  };
}
