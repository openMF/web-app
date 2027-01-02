/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { FxQuoteRequest, FxTradeRequest } from './fx-trade.models';

/** Exact decimal tokens are preserved by the shared cash-exchange response parser. */
export type Decimal = string | number;
export type FxOperation = 'PURCHASE' | 'SALE';
export interface FxCapabilities {
  publicationEnabled: boolean;
  executionEnabled: boolean;
  checksSupported: boolean;
  vouchersSupported: boolean;
  blockers: string[];
}
export interface FxBranch {
  id: number;
  name: string;
}
export interface FxCurrency {
  code: string;
  name: string;
  decimalPlaces: number;
}
export interface FxRateContext {
  operatorId: number;
  businessDate: string;
  branches: FxBranch[];
  currencies: FxCurrency[];
  nationalCurrency: string | null;
  rateConvention: string;
  pointsConvention: string;
  capabilities: FxCapabilities;
  /** Decimals a screen shows for a rate. Absent in plugin versions that cannot publish rates. */
  rateDisplayDecimals?: number;
  /** Current business date only. Absent in plugin versions that cannot publish rates. */
  branchActivations?: FxBranchActivation[];
}
/** One immutable revision, draft or published. The backend leaves out every field without a value. */
export interface FxDraft {
  id: number;
  officeId: number;
  officeName: string;
  effectiveDate: string;
  baseCurrency: string;
  quoteCurrency: string;
  dailyBaseRate: Decimal;
  buyPoints: Decimal;
  sellPoints: Decimal;
  version: number;
  status: 'DRAFT' | 'PUBLISHED';
  createdBy: number;
  createdAt: string;
  /** Absent in revisions whose points were never interpreted. */
  purchaseRate?: Decimal;
  saleRate?: Decimal;
  publishedBy?: number;
  publishedAt?: string;
  previousRevisionId?: number;
}
export type FxBranchActivationStatus = 'NO_PUBLISHED_RATE' | 'NO_ACTIVE_SESSION' | 'RESTART_PENDING' | 'SYNCHRONIZED';
/** Whether the teller sessions of a branch already work with its latest published revision. */
export interface FxBranchActivation {
  officeId: number;
  officeName: string;
  effectiveDate: string;
  publishedRevision?: FxDraft;
  status: FxBranchActivationStatus;
  activeSessions: number;
  sessionsPendingRestart: number;
  restartRequired: boolean;
  lastSynchronizedAt?: string;
}
export interface FxBranchInput {
  officeId: number;
  expectedVersion: number;
  buyPoints: string;
  sellPoints: string;
}
export interface FxRateRequest {
  effectiveDate: string;
  baseCurrency: 'USD';
  quoteCurrency: string;
  dailyBaseRate: string;
  branches: FxBranchInput[];
  previewToken?: string;
}
export interface FxRateChange {
  branch: FxBranch;
  previous?: FxDraft | null;
  proposed: FxBranchInput;
  /** Absent for a pair whose points have no approved meaning. */
  purchaseRate?: Decimal;
  saleRate?: Decimal;
}
export interface FxRatePreview {
  operatorId: number;
  effectiveDate: string;
  baseCurrency: string;
  quoteCurrency: string;
  dailyBaseRate: Decimal;
  changes: FxRateChange[];
  previewToken: string;
  status: 'DRAFT_PREVIEW';
  capabilities: FxCapabilities;
}
/** While it waits for approval there are no revisions, and the command ID names the request to approve. */
export interface FxPublication {
  status: 'PUBLISHED' | 'PENDING_APPROVAL';
  commandId?: number;
  effectiveDate: string;
  baseCurrency: string;
  quoteCurrency: string;
  revisions: FxDraft[];
  branchActivations: FxBranchActivation[];
}
export interface FxAudit {
  id: number;
  draftId: number;
  previousDraftId?: number | null;
  operatorId: number;
  action: 'DRAFT_CONFIRMED' | 'PUBLISHED';
  recordedAt: string;
  previous?: FxDraft | null;
  proposed: FxDraft;
}
export interface FxCashier {
  cashierId: number;
  staffId: number;
  cashierName: string;
  closed: boolean;
  tellerId: number;
  tellerName: string;
  officeId: number;
  officeName: string;
}
/**
 * The rate revision pinned to the teller's Fineract session. Publishing a revision does not activate it: the teller
 * keeps the pinned one until the session is restarted.
 */
export interface FxRateActivation {
  /** `CURRENT`, `RESTART_REQUIRED`, `NOT_ACTIVATED`, `NO_SESSION`, `SESSION_EXPIRED`, `NO_PUBLISHED_RATE`, `NOT_CONFIGURED`. */
  status: string;
  effectiveDate?: string | null;
  publishedRevision?: number | null;
  activatedRevision?: number | null;
  activePurchaseRate?: Decimal | null;
  activeSaleRate?: Decimal | null;
  restartRequired: boolean;
}
export interface FxTellerContext {
  operatorId: number;
  businessDate: string;
  cashier: FxCashier;
  currencies: FxCurrency[];
  nationalCurrency: string | null;
  rateDrafts: FxDraft[];
  permissions: string[];
  capabilities: FxCapabilities;
  /** Absent on Savings Plugin versions without rate publication, which cannot execute trades either. */
  rateActivation?: FxRateActivation | null;
}
export interface FxCustomer {
  id: number;
  number: string;
  displayName: string;
  officeId: number;
  active: boolean;
}
export interface FxCustomerPage {
  pageItems: FxCustomer[];
  totalFilteredRecords: number;
}
export interface FxDenomination {
  id: string;
  currencyCode: string;
  type: string;
  value: Decimal;
  availableQuantity: number;
}
export interface FxQuantity {
  denominationId: string;
  quantity: number;
}
/** Storage bounds only; no institutional rate or points formula is inferred. */
export function validFxDecimal(value: string, positive = false, precision = 12): boolean {
  return (
    /^-?(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,12})?$/.test(value) &&
    (value.split('.')[1]?.length ?? 0) <= precision &&
    (!positive || (!value.startsWith('-') && /[1-9]/.test(value)))
  );
}
export function fxJson(request: FxRateRequest | FxQuoteRequest | FxTradeRequest): string {
  return JSON.stringify(request).replace(
    /"(dailyBaseRate|buyPoints|sellPoints|usdAmount)":"([^"]*)"/g,
    (_match, key: string, value: string) => {
      if (!validFxDecimal(value, key === 'dailyBaseRate' || key === 'usdAmount')) throw new Error('Invalid decimal');
      return '"' + key + '":' + value;
    }
  );
}
