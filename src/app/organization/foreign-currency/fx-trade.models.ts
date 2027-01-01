/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Decimal, FxCashier, FxCustomer, FxOperation, FxQuantity } from './foreign-currency.models';

/** Cash trades in US dollars. Null properties are absent from the responses. */
export type FxDirection = 'INFLOW' | 'OUTFLOW';

/** The published revision pinned to the teller's session, and the side of it that applies to the operation. */
export interface FxTradeRate {
  rateId: number;
  activationId: number;
  version: number;
  appliedRate: Decimal;
  publishedAt: string;
  activatedAt: string;
}
export interface FxRounding {
  exactAmount: Decimal;
  decimalPlaces: number;
  mode: string;
}
export interface FxQuoteRequest {
  usdAmount: string;
}
export interface FxQuote {
  operation: FxOperation;
  businessDate: string;
  cashier: FxCashier;
  rate: FxTradeRate;
  baseCurrency: string;
  usdAmount: Decimal;
  usdDirection: FxDirection;
  quoteCurrency: string;
  quoteAmount: Decimal;
  quoteDirection: FxDirection;
  rounding: FxRounding;
  maximumUsdAmount: Decimal;
}
/** A preview has neither token nor key. An execution repeats the reviewed request and adds both. */
export interface FxTradeRequest {
  clientId: number;
  identifierId?: number;
  reference?: string;
  quoteCurrency: string;
  usdAmount: string;
  rateId: number;
  usdDenominations: FxQuantity[];
  quoteDenominations: FxQuantity[];
  previewToken?: string;
  idempotencyKey?: string;
}
export interface FxIdentification {
  identifierId: number;
  type: string;
  maskedReference: string;
}
export interface FxCashLine {
  id: string;
  currencyCode: string;
  type: string;
  value: Decimal;
  quantity: number;
  amount: Decimal;
}
export interface FxCashLeg {
  currencyCode: string;
  direction: FxDirection;
  denominationTotal: Decimal;
  denominations: FxCashLine[];
}
/** One currency of the general transaction. */
export interface FxCurrencyMovement {
  currencyCode: string;
  cashInflow: Decimal;
  checkInflow: Decimal;
  voucherInflow: Decimal;
  totalInflow: Decimal;
  cashOutflow: Decimal;
  checkOutflow: Decimal;
  voucherOutflow: Decimal;
  totalOutflow: Decimal;
}
interface FxTradeTerms {
  operation: FxOperation;
  customer: FxCustomer;
  identification?: FxIdentification | null;
  reference?: string | null;
  cashier: FxCashier;
  operatorId: number;
  businessDate: string;
  rate: FxTradeRate;
  baseCurrency: string;
  usdAmount: Decimal;
  quoteCurrency: string;
  quoteAmount: Decimal;
  rounding: FxRounding;
  usdCash: FxCashLeg;
  quoteCash: FxCashLeg;
  generalTransaction: FxCurrencyMovement[];
}
export interface FxTradePreview extends FxTradeTerms {
  status: 'READY';
  executable: boolean;
  previewToken: string;
  expiresAt: string;
}
/** The committed trade. The backend persists this same document as its only receipt. */
export interface FxTrade extends FxTradeTerms {
  id: number;
  folio: string;
  status: 'COMPLETED';
  institution: string;
  operatorName: string;
  executedAt: string;
  postings: {
    currencyCode: string;
    direction: FxDirection;
    cashierTransactionId: number;
    accountingTransactionId: string;
  }[];
  policyVersion: number;
}

/** A document of `GET /clients/{clientId}/identifiers`. */
export interface FxClientIdentifier {
  id: number;
  documentType?: { id: number; name: string } | null;
  documentKey?: string | null;
  status?: string | null;
  expiryDate?: string | number[] | null;
}
export interface FxIdentifierOption {
  id: number;
  type: string;
  masked: string;
}

/** Active, unexpired identifications only. The backend checks them again when it previews and executes the trade. */
export function usableIdentifiers(
  identifiers: readonly FxClientIdentifier[],
  businessDate: string
): FxIdentifierOption[] {
  return identifiers
    .filter(({ status, expiryDate }) => {
      const expiry = Array.isArray(expiryDate)
        ? expiryDate.map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-')
        : expiryDate;
      return (!status || status.endsWith('.active')) && (!expiry || expiry >= businessDate);
    })
    .map(({ id, documentType, documentKey }) => ({
      id,
      type: documentType?.name ?? '',
      masked: '•••• ' + (documentKey && documentKey.length > 4 ? documentKey.slice(-4) : '')
    }));
}

/** Only a committed trade of the expected kind counts as a completed transaction. */
export function isCompletedTrade(trade: FxTrade | null | undefined, operation: FxOperation): trade is FxTrade {
  return (
    trade?.status === 'COMPLETED' &&
    trade.operation === operation &&
    Number.isSafeInteger(trade.id) &&
    typeof trade.folio === 'string' &&
    trade.folio.length > 0
  );
}
