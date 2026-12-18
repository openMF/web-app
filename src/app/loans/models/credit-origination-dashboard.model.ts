/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditOriginationStageCode,
  isCount,
  isPositiveId,
  isRecord,
  isStageCode,
  normalizeLocalDate,
  normalizeTimestamp,
  stringOrNull
} from './credit-origination-board.model';

/** Backend pagination bounds (CreditOriginationDashboardReadPlatformServiceImpl). */
export const CREDIT_ORIGINATION_DASHBOARD_DEFAULT_LIMIT = 50;
export const CREDIT_ORIGINATION_DASHBOARD_MAX_LIMIT = 200;
export const CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET = 10_000;

export const CREDIT_CUSTOMER_PROFILES = [
  'NATURAL_PERSON',
  'SOLE_PROPRIETORSHIP',
  'LEGAL_ENTITY'
] as const;

export type CreditCustomerProfile = (typeof CREDIT_CUSTOMER_PROFILES)[number];

export interface CreditOriginationDashboardQuery {
  customerProfile?: CreditCustomerProfile | null;
  officeId?: number | null;
  productId?: number | null;
  offset: number;
  limit: number;
}

export interface CreditOriginationDashboardSummary {
  /** Distinct clients, each resolving to at most one (latest) prospect registration. */
  activeProspects: number;
  activeApplications: number;
  stalledProspects: number;
  stalledApplications: number;
  unknownAgingApplications: number;
  parametricScoreProspects: number;
  parametricScoreApplications: number;
  /** Null until the business defines the formula (availability UNDEFINED). */
  progressRate: number | null;
  progressRateAvailability: string;
}

export interface CreditOriginationStageDistribution {
  code: CreditOriginationStageCode;
  displayName: string;
  order: number;
  prospectCount: number;
  applicationCount: number;
  stalledProspectCount: number;
  stalledApplicationCount: number;
  unknownAgingApplicationCount: number;
  statusAvailability: 'DERIVED' | 'EVENTS_ONLY';
}

export interface CreditOriginationStalledApplication {
  prospectId: number | null;
  creditApplicationId: number;
  clientId: number;
  customerName: string | null;
  currentStage: CreditOriginationStageCode;
  currentStageStatus: string;
  enteredOn: string | null;
  daysInStage: number;
  responsibleStaffId: number | null;
  responsibleStaffName: string | null;
  officeId: number | null;
  productId: number | null;
}

export interface FineractPage<T> {
  totalFilteredRecords: number;
  pageItems: T[];
}

export interface CreditOriginationDashboard {
  businessDate: string | null;
  stalledThresholdDays: number;
  agingUnit: string;
  officeId: number | null;
  productId: number | null;
  summary: CreditOriginationDashboardSummary;
  stages: CreditOriginationStageDistribution[];
  stalledApplications: FineractPage<CreditOriginationStalledApplication>;
}

const optionalId = (value: unknown): value is number | null | undefined =>
  value === null || value === undefined || isPositiveId(value);

function normalizeSummary(value: unknown): CreditOriginationDashboardSummary | null {
  if (
    !isRecord(value) ||
    !isCount(value.activeProspects) ||
    !isCount(value.activeApplications) ||
    !isCount(value.stalledProspects) ||
    !isCount(value.stalledApplications) ||
    !isCount(value.unknownAgingApplications) ||
    !isCount(value.parametricScoreProspects) ||
    !isCount(value.parametricScoreApplications) ||
    typeof value.progressRateAvailability !== 'string'
  ) {
    return null;
  }
  // Null is the authoritative "undefined formula" state; any other value must be a finite number.
  const progressRate =
    typeof value.progressRate === 'number' && Number.isFinite(value.progressRate) ? value.progressRate : null;
  if (value.progressRate !== null && progressRate === null) return null;
  return {
    activeProspects: value.activeProspects,
    activeApplications: value.activeApplications,
    stalledProspects: value.stalledProspects,
    stalledApplications: value.stalledApplications,
    unknownAgingApplications: value.unknownAgingApplications,
    parametricScoreProspects: value.parametricScoreProspects,
    parametricScoreApplications: value.parametricScoreApplications,
    progressRate,
    progressRateAvailability: value.progressRateAvailability
  };
}

function normalizeDistribution(value: unknown): CreditOriginationStageDistribution | null {
  if (
    !isRecord(value) ||
    !isStageCode(value.code) ||
    !isPositiveId(value.order) ||
    !isCount(value.prospectCount) ||
    !isCount(value.applicationCount) ||
    !isCount(value.stalledProspectCount) ||
    !isCount(value.stalledApplicationCount) ||
    !isCount(value.unknownAgingApplicationCount) ||
    (value.statusAvailability !== 'DERIVED' && value.statusAvailability !== 'EVENTS_ONLY')
  ) {
    return null;
  }
  return {
    code: value.code,
    displayName: stringOrNull(value.displayName) ?? value.code,
    order: value.order,
    prospectCount: value.prospectCount,
    applicationCount: value.applicationCount,
    stalledProspectCount: value.stalledProspectCount,
    stalledApplicationCount: value.stalledApplicationCount,
    unknownAgingApplicationCount: value.unknownAgingApplicationCount,
    statusAvailability: value.statusAvailability
  };
}

function normalizeStalled(item: unknown): CreditOriginationStalledApplication | null {
  if (
    !isRecord(item) ||
    !isPositiveId(item.creditApplicationId) ||
    !isPositiveId(item.clientId) ||
    !optionalId(item.prospectId) ||
    !optionalId(item.responsibleStaffId) ||
    !isStageCode(item.currentStage) ||
    typeof item.currentStageStatus !== 'string' ||
    !isCount(item.daysInStage)
  ) {
    return null;
  }
  return {
    prospectId: item.prospectId ?? null,
    creditApplicationId: item.creditApplicationId,
    clientId: item.clientId,
    customerName: stringOrNull(item.customerName),
    currentStage: item.currentStage,
    currentStageStatus: item.currentStageStatus,
    enteredOn: normalizeTimestamp(item.enteredOn),
    daysInStage: item.daysInStage,
    responsibleStaffId: item.responsibleStaffId ?? null,
    responsibleStaffName: stringOrNull(item.responsibleStaffName),
    officeId: isPositiveId(item.officeId) ? item.officeId : null,
    productId: isPositiveId(item.productId) ? item.productId : null
  };
}

/**
 * Validates a dashboard response against the request that produced it. Returns null when any
 * critical structure is missing, so an unverifiable response is never shown as zero activity.
 */
export function normalizeCreditOriginationDashboard(
  value: unknown,
  query: CreditOriginationDashboardQuery
): CreditOriginationDashboard | null {
  if (!isRecord(value) || !Array.isArray(value.stages) || !isCount(value.stalledThresholdDays)) return null;
  const summary = normalizeSummary(value.summary);
  const page = value.stalledApplications;
  const officeId = value.officeId ?? null;
  const productId = value.productId ?? null;
  if (
    !summary ||
    !isRecord(page) ||
    !isCount(page.totalFilteredRecords) ||
    !Array.isArray(page.pageItems) ||
    page.pageItems.length > query.limit ||
    !optionalId(officeId) ||
    !optionalId(productId) ||
    // The response must describe the filters that were requested.
    officeId !== (query.officeId ?? null) ||
    productId !== (query.productId ?? null)
  ) {
    return null;
  }
  // A page before the end of the stalled set cannot be empty, including the first page.
  if (!page.pageItems.length && query.offset < page.totalFilteredRecords) return null;

  const stages = value.stages.map(normalizeDistribution);
  if (stages.some((stage) => stage === null)) return null;
  const ordered = (stages as CreditOriginationStageDistribution[]).sort((left, right) => left.order - right.order);
  if (
    ordered.length !== CREDIT_ORIGINATION_STAGE_CODES.length ||
    ordered.some((stage, index) => stage.code !== CREDIT_ORIGINATION_STAGE_CODES[index])
  ) {
    return null;
  }

  const items = page.pageItems.map(normalizeStalled);
  if (items.some((item) => item === null)) return null;
  const rows = items as CreditOriginationStalledApplication[];
  if (new Set(rows.map((row) => row.creditApplicationId)).size !== rows.length) return null;

  return {
    businessDate: normalizeLocalDate(value.businessDate),
    stalledThresholdDays: value.stalledThresholdDays,
    agingUnit: stringOrNull(value.agingUnit) ?? '',
    officeId,
    productId,
    summary,
    stages: ordered,
    stalledApplications: {
      totalFilteredRecords: page.totalFilteredRecords,
      pageItems: rows
    }
  };
}
