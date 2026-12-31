/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ExactDecimal } from '../treasury.models';

/** Groups that batches may carry, and that a limit may apply to. */
export const LIMITED_CLASSIFICATIONS = [
  'CUSTOMER',
  'ENTITY',
  'CREDIT_ACCESSORY'
] as const;
export type LimitedClassification = (typeof LIMITED_CLASSIFICATIONS)[number];

export const LIMIT_EXCEEDED_RULES = [
  'PROHIBITED',
  'EXCEPTION_APPROVAL'
] as const;
export type LimitExceededRule = (typeof LIMIT_EXCEEDED_RULES)[number];

/** Amounts are exact decimals as text; items are whole numbers. */
export interface ServiceLimits {
  maximumTransactionAmount: ExactDecimal | null;
  maximumBatchAmount: ExactDecimal | null;
  warningBatchAmount: ExactDecimal | null;
  maximumBatchItems: number | null;
  ceilingTransactionAmount: ExactDecimal | null;
  ceilingBatchAmount: ExactDecimal | null;
  ceilingBatchItems: number | null;
}

/** Limit of everything submitted for one business date in one currency. */
export interface DailyLimit {
  currencyCode: string;
  /** Null for all groups together. */
  classification?: LimitedClassification | null;
  warningAmount: ExactDecimal | null;
  maximumAmount: ExactDecimal | null;
  maximumOperations: number | null;
  ceilingAmount: ExactDecimal | null;
  ceilingOperations: number | null;
}

export interface AuthorizationRules {
  policyReference: string;
  limitExceeded: LimitExceededRule;
}

export interface TreasuryAccount {
  reference: string;
  currencyCode: string;
}

export interface TreasuryServiceRules {
  code: string;
  classification: LimitedClassification;
  channel: string;
  accountReference: string;
  limits: ServiceLimits;
}

/**
 * The configuration as the server sent it. A proposal replaces it as a whole, so fields that this
 * screen neither shows nor edits stay in the object and travel back unchanged.
 */
export interface TreasuryConfiguration {
  treasuryEnabled: boolean;
  currencies: string[];
  hostToHost: { enabled: boolean } & Record<string, unknown>;
  stp: { enabled: boolean; profileReference: string | null } & Record<string, unknown>;
  accounts: TreasuryAccount[];
  services: TreasuryServiceRules[];
  dailyLimits: DailyLimit[];
  authorization: AuthorizationRules | null;
  [section: string]: unknown;
}

export type ConfigurationStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface ConfigurationVersion {
  version: number;
  status: ConfigurationStatus;
  configuration: TreasuryConfiguration;
  configurationHash: string;
  makerId: number;
  submittedAt: string;
  checkerId: number | null;
  decidedAt: string | null;
  reason: string | null;
}

/** The part of the configuration that this screen may change. Limits follow the order of the services. */
export interface PolicyEdit {
  limits: ServiceLimits[];
  dailyLimits: DailyLimit[];
  authorization: AuthorizationRules;
}

export const LIMIT_AMOUNTS = [
  'maximumTransactionAmount',
  'maximumBatchAmount',
  'warningBatchAmount',
  'ceilingTransactionAmount',
  'ceilingBatchAmount'
] as const;
export const LIMIT_COUNTS = [
  'maximumBatchItems',
  'ceilingBatchItems'
] as const;
export const DAILY_AMOUNTS = [
  'warningAmount',
  'maximumAmount',
  'ceilingAmount'
] as const;
export const DAILY_COUNTS = [
  'maximumOperations',
  'ceilingOperations'
] as const;

/** Every decimal of a configuration version. All other numbers in it are integers. */
export const CONFIGURATION_DECIMALS: readonly string[] = [
  ...LIMIT_AMOUNTS,
  ...DAILY_AMOUNTS
];

const COUNTS: readonly string[] = [
  ...LIMIT_COUNTS,
  ...DAILY_COUNTS
];

/** Whether a limit counts items or operations, which have no currency. */
export function isCount(field: string): boolean {
  return COUNTS.includes(field);
}
