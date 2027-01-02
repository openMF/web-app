/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { GLAccount } from 'app/shared/models/general.model';

import {
  CashHolding,
  CashHoldingFilters,
  CashOperation,
  CashOperationFilters,
  CashOperationPage,
  CashOperationRequest,
  CashierClosingContext,
  CashierClosingReceipt,
  CashierClosingRequest,
  CashierOption,
  CurrencyOption,
  GlobalCashCount,
  TellerOption
} from './cash-management/cash-management.models';

export type FineractId = string | number;

export interface DepositSearchResult {
  id?: FineractId;
  entityId?: FineractId;
  accountId?: FineractId;
  clientId?: FineractId;
  accountNo?: string;
  entityAccountNo?: string;
  displayName?: string;
  entityName?: string;
  name?: string;
  entityType?: string;
  subEntityType?: string;
  accountType?: string;
}

export interface DepositClient {
  id?: FineractId;
  accountNo?: string;
  displayName?: string;
  fullname?: string;
  name?: string;
  externalId?: string;
  mobileNo?: string;
  officeName?: string;
  active?: boolean;
  status?: { id?: number; value?: string; code?: string };
}

export interface DepositSavingsAccount {
  depositEligible?: boolean;
  depositRestrictions?: string[];
  positionBalance?: string | number | null;
  id?: FineractId;
  accountId?: FineractId;
  savingsId?: FineractId;
  accountNo?: string;
  accountNumber?: string;
  productName?: string;
  savingsProductName?: string;
  clientId?: FineractId;
  clientName?: string;
  clientDisplayName?: string;
  currency?: { code?: string; decimalPlaces?: number };
  depositType?: { id?: number; code?: string; value?: string };
  timeline?: { activatedOnDate?: number[] };
  nominalAnnualInterestRate?: number;
  minRequiredBalance?: number;
  transactions?: DepositAccountTransaction[];
  currencyCode?: string;
  status?:
    | {
        id?: number;
        active?: boolean;
        value?: string;
        code?: string;
      }
    | string;
  summary?: {
    accountBalance?: number | null;
    availableBalance?: number | null;
  };
  accountBalance?: number | null;
}

/** Optional records returned by the existing savings account associations response. */
export interface DepositAccountTransaction {
  id: FineractId;
  date?: number[];
  amount?: number;
  currency?: { code?: string; decimalPlaces?: number };
  entryType?: string;
  reversed?: boolean;
  isReversal?: boolean;
  transactionType?: {
    value?: string;
    deposit?: boolean;
    withdrawal?: boolean;
    interestPosting?: boolean;
    dividendPayout?: boolean;
    feeDeduction?: boolean;
    overdraftInterest?: boolean;
    withholdTax?: boolean;
  };
}

export interface DepositClientAccounts {
  savingsAccounts?: DepositSavingsAccount[];
  savingAccounts?: DepositSavingsAccount[];
}

export interface DepositPaymentType {
  id: FineractId;
  name?: string;
  value?: string;
  description?: string;
  isCashPayment?: boolean;
  position?: number;
  codeName?: string;
  isSystemDefined?: boolean;
}

export interface SavingsDepositTemplate {
  paymentTypeOptions?: DepositPaymentType[];
}

export interface SavingsDepositCommandPayload {
  transactionDate: string;
  transactionAmount: number;
  paymentTypeId: FineractId;
  dateFormat: string;
  locale: string;
  accountNumber?: string;
  checkNumber?: string;
  routingCode?: string;
  receiptNumber?: string;
  bankNumber?: string;
  note?: string;
}

export interface SavingsDepositCommandResult {
  /** A maker-checker command ID alone does not identify a posted transaction. */
  commandId?: FineractId;
  resourceId?: FineractId;
  entityId?: FineractId;
  transactionId?: FineractId;
  savingsId?: FineractId;
  changes?: Record<string, unknown>;
}

export interface SavingsDepositReceipt extends SavingsDepositCommandResult {
  id?: FineractId;
  /** SavingsAccountTransactionData fields from the existing transaction GET. */
  accountId?: FineractId;
  date?: number[];
  transactionTime?: string;
  currency?: { code?: string; decimalPlaces?: number };
  entryType?: string;
  reversed?: boolean;
  isReversal?: boolean;
  transfer?: unknown;
  lienTransaction?: boolean;
  submittedByUsername?: string;
  note?: string;
  accountNo?: string;
  accountNumber?: string;
  amount?: number | null;
  transactionAmount?: number | null;
  runningBalance?: number | null;
  cumulativeBalance?: number | null;
  paymentDetailData?: {
    receiptNumber?: string;
    paymentType?: {
      name?: string;
    };
  };
  transactionType?: {
    deposit?: boolean;
    value?: string;
  };
}

export interface ReturnedCheckSearchFilters {
  date: string;
  customerName: string;
  tellerId: FineractId;
  currencyCode: string;
  offset?: number;
  limit?: number;
}

export interface ReturnedCheckSearchResult {
  id: FineractId;
  /** Empty for returned loan-payment checks. */
  depositCheckDetailId?: FineractId | null;
  checkNumber: string;
  clientId: FineractId;
  customerName: string;
  savingsAccountId?: FineractId;
  savingsAccountNo?: string;
  amount: number | string;
  currencyCode: string;
  /** Fineract serializes LocalDate as [yyyy, M, d]. */
  returnedOnDate: string | number[];
  status: 'RETURNED' | 'SETTLED';
  tellerId: FineractId;
  cashierId?: FineractId;
  officeId: FineractId;
  officeName: string;
  /** Source workflow of the return; absent on servers that predate WEB-1494. */
  originType?: 'SAVINGS' | 'LOAN';
}

export interface ReturnedCheckSearchPage {
  pageItems: ReturnedCheckSearchResult[];
  totalFilteredRecords: number;
}

export interface ReturnedCheckDetail extends ReturnedCheckSearchResult {
  depositId?: FineractId | null;
  originalReceiptNumber: string;
  checkType: string;
  bank: string;
  returnReason: string;
  settlementId?: FineractId;
  settlementReceiptNumber?: string;
  settledOnUtc?: string;
}

export interface ReturnedCheckDenomination {
  denominationId: string;
  value: number;
  quantity: number;
}

export interface ReturnedCheckPaymentPayload {
  idempotencyKey: string;
  locale: string;
  dateFormat: string;
  transactionDate: string;
  cashReceived: number;
  currencyCode: string;
  paymentTypeId: FineractId;
  note?: string;
  denominations: ReturnedCheckDenomination[];
}

export interface ReturnedCheckReceipt {
  receiptNumber: string;
  status: 'RETURNED' | 'SETTLED';
  failureMessage?: string;
  returnedCheckId: FineractId;
  depositCheckDetailId: FineractId;
  checkNumber: string;
  clientId: FineractId;
  customerName: string;
  checkAmount: number | string;
  cashReceived: number | string;
  changeAmount: number | string;
  currencyCode: string;
  tellerId: FineractId;
  cashierId: FineractId;
  cashierTransactionId: FineractId;
  operatorId: FineractId;
  operatorName: string;
  officeId: FineractId;
  officeName: string;
  createdOnUtc: string;
  completedOnUtc: string;
  denominations: ReturnedCheckDenomination[];
}

export interface BaseTellerOption {
  id: FineractId;
  name?: string;
  value?: string;
  code?: string;
  isCashPayment?: boolean;
}

export type ServicePaymentPayerType = 'CLIENT' | 'NON_CLIENT';
export type ServicePaymentCommissionType = 'NONE' | 'FIXED' | 'PERCENTAGE';
export type ServicePaymentAmount = number | string;

export interface ServicePaymentDenominationConfiguration {
  identifier: string;
  value: ServicePaymentAmount;
  type: string;
}

export interface ServicePaymentServiceConfiguration {
  id: FineractId;
  code: string;
  name: string;
  active: boolean;
  currencyCode: string;
  commissionType: ServicePaymentCommissionType;
  commissionValue: ServicePaymentAmount;
  commissionVatRate: ServicePaymentAmount;
  denominations: ServicePaymentDenominationConfiguration[];
}

/** Organization currency as returned by Fineract `/currencies`. */
export interface ServicePaymentCurrencyOption {
  code: string;
  name?: string;
  decimalPlaces?: number;
  displaySymbol?: string;
}

/** WEB-1495 administrative registration payload; rates are percent units (2.5 means 2.5%). */
export interface ServicePaymentServiceRegistrationRequest {
  code: string;
  name: string;
  active: boolean;
  currencyCode: string;
  commissionType: ServicePaymentCommissionType;
  commissionValue: string | null;
  commissionVatRate: string | null;
  cashGlAccountId: FineractId;
  settlementGlAccountId: FineractId;
  commissionGlAccountId: FineractId | null;
  vatGlAccountId: FineractId | null;
}

/** Persisted service configuration returned by the backend after registration. */
export interface ServicePaymentServiceRegistration {
  id: FineractId;
  code: string;
  name: string;
  active: boolean;
  currencyCode: string;
  commissionType: ServicePaymentCommissionType;
  commissionValue: ServicePaymentAmount;
  commissionVatRate: ServicePaymentAmount;
  cashGlAccountId: FineractId;
  settlementGlAccountId: FineractId;
  commissionGlAccountId?: FineractId | null;
  vatGlAccountId?: FineractId | null;
  createdBy?: FineractId | null;
  createdOnUtc?: string | null;
}

export interface ServicePaymentClient {
  clientId: FineractId;
  accountNo: string;
  externalId?: string;
  displayName: string;
  officeId: FineractId;
  officeName: string;
  status: string;
}

export interface ServicePaymentQuoteRequest {
  payerType: ServicePaymentPayerType;
  clientId?: FineractId;
  payerName?: string;
  serviceId: FineractId;
  serviceReference: string;
  baseAmount: ServicePaymentAmount;
  currencyCode: string;
}

export interface ServicePaymentQuote extends ServicePaymentQuoteRequest {
  clientAccountNo?: string;
  payerName: string;
  serviceCode: string;
  serviceName: string;
  commission: ServicePaymentAmount;
  commissionVat: ServicePaymentAmount;
  totalToPay: ServicePaymentAmount;
  businessDate: string;
}

export interface ServicePaymentDenomination {
  denominationId: string;
  value: ServicePaymentAmount;
  quantity: number;
}

export interface ServicePaymentRequest extends ServicePaymentQuoteRequest {
  idempotencyKey: string;
  businessDate: string;
  paymentTypeId: FineractId;
  denominations: ServicePaymentDenomination[];
}

export interface ServicePaymentReceipt {
  transactionId: FineractId;
  receiptNumber: string;
  status: string;
  businessDate: string;
  officeId: FineractId;
  officeName: string;
  tellerId: FineractId;
  tellerName: string;
  cashierId: FineractId;
  cashierName: string;
  operatorId: FineractId;
  operatorName: string;
  payerType: ServicePaymentPayerType;
  clientId?: FineractId;
  clientAccountNo?: string;
  payerName: string;
  serviceId: FineractId;
  serviceCode: string;
  serviceName: string;
  serviceReference: string;
  baseAmount: ServicePaymentAmount;
  commission: ServicePaymentAmount;
  commissionVat: ServicePaymentAmount;
  totalPaid: ServicePaymentAmount;
  amountReceived: ServicePaymentAmount;
  change: ServicePaymentAmount;
  currencyCode: string;
  cashierTransactionId?: FineractId;
  accountingTransactionId?: string;
  createdOnUtc: string;
  completedOnUtc?: string;
  denominations: ServicePaymentDenomination[];
}

export type CreditPaymentAmount = number | string;
export type CreditPaymentMethod = 'CASH' | 'CHECK';
export type CreditPaymentCheckClassification = 'SUBJECT_TO_COLLECTION' | 'CLEARED_FUNDS';
export type CreditPaymentStatus =
  'IN_PROGRESS' | 'PENDING_COLLECTION' | 'COMPLETED' | 'CLEARED' | 'RETURNED' | 'FAILED';

export interface CreditPaymentDenominationConfiguration {
  identifier: string;
  currencyCode: string;
  value: CreditPaymentAmount;
  type: string;
}

export interface CreditPaymentBank {
  id: FineractId;
  code: string;
  name: string;
}

export interface CreditPaymentContext {
  businessDate: string;
  officeId: FineractId;
  tellerId: FineractId;
  cashierId: FineractId;
  denominations: CreditPaymentDenominationConfiguration[];
  banks: CreditPaymentBank[];
  paymentTypes: BaseTellerOption[];
}

export interface CreditPaymentCustomer {
  clientId: FineractId;
  accountNo: string;
  externalId?: string;
  displayName: string;
  officeId: FineractId;
  officeName: string;
  status: string;
}

export interface CreditPaymentSchedulePeriod {
  period?: number;
  dueDate?: string | number[];
  principalDue?: CreditPaymentAmount;
  principalOutstanding?: CreditPaymentAmount;
  interestDue?: CreditPaymentAmount;
  interestOutstanding?: CreditPaymentAmount;
  feeChargesDue?: CreditPaymentAmount;
  feeChargesOutstanding?: CreditPaymentAmount;
  penaltyChargesDue?: CreditPaymentAmount;
  penaltyChargesOutstanding?: CreditPaymentAmount;
  totalDueForPeriod?: CreditPaymentAmount;
  totalOutstandingForPeriod?: CreditPaymentAmount;
}

export interface CreditPaymentTransaction {
  id?: FineractId;
  date?: string | number[];
  amount?: CreditPaymentAmount;
  principalPortion?: CreditPaymentAmount;
  interestPortion?: CreditPaymentAmount;
  feeChargesPortion?: CreditPaymentAmount;
  penaltyChargesPortion?: CreditPaymentAmount;
  type?: { code?: string; value?: string } | string;
  reversed?: boolean;
}

export interface CreditPaymentLoan {
  id: FineractId;
  accountNo: string;
  clientId: FineractId;
  clientName: string;
  officeId: FineractId;
  status: string;
  payable: boolean;
  currencyCode: string;
  principalOutstanding: CreditPaymentAmount;
  interestOutstanding: CreditPaymentAmount;
  feeOutstanding: CreditPaymentAmount;
  penaltyOutstanding: CreditPaymentAmount;
  taxOutstanding?: CreditPaymentAmount;
  totalOutstanding: CreditPaymentAmount;
  principalOverdue: CreditPaymentAmount;
  interestOverdue: CreditPaymentAmount;
  feeOverdue: CreditPaymentAmount;
  penaltyOverdue: CreditPaymentAmount;
  taxOverdue?: CreditPaymentAmount;
  totalOverdue: CreditPaymentAmount;
  repaymentSchedule?: { periods?: CreditPaymentSchedulePeriod[] };
  transactions?: CreditPaymentTransaction[];
}

export interface CreditPaymentDenomination {
  denominationId: string;
  value?: CreditPaymentAmount;
  quantity: number;
}

export interface CreditPaymentCheckRequest {
  bankId: FineractId;
  checkType: string;
  checkNumber: string;
  accountNumber?: string;
  routingCode?: string;
  classification: CreditPaymentCheckClassification;
}

export interface CreditPaymentRequest {
  idempotencyKey?: string;
  clientId: FineractId;
  loanId: FineractId;
  paymentMethod: CreditPaymentMethod;
  amount: CreditPaymentAmount;
  currencyCode: string;
  paymentTypeId: FineractId;
  transactionDate: string;
  dateFormat: string;
  locale: string;
  note?: string;
  denominations?: CreditPaymentDenomination[];
  check?: CreditPaymentCheckRequest;
}

export interface CreditPaymentPreview {
  loanId: FineractId;
  paymentMethod: CreditPaymentMethod;
  checkClassification?: CreditPaymentCheckClassification;
  currencyCode: string;
  businessDate: string;
  paymentAmount: CreditPaymentAmount;
  tenderAmount: CreditPaymentAmount;
  changeAmount: CreditPaymentAmount;
  principalOutstanding: CreditPaymentAmount;
  interestOutstanding: CreditPaymentAmount;
  feeOutstanding: CreditPaymentAmount;
  penaltyOutstanding: CreditPaymentAmount;
  taxOutstanding?: CreditPaymentAmount;
  nativeRepaymentTemplate?: CreditPaymentTransaction;
  denominations: CreditPaymentDenomination[];
  postsRepaymentOnConfirmation: boolean;
}

export interface CreditPaymentCheck {
  id: FineractId;
  bankId: FineractId;
  bankName: string;
  checkType: string;
  checkNumber: string;
  accountNumber?: string;
  routingCode?: string;
  classification: CreditPaymentCheckClassification;
  status: CreditPaymentStatus;
  acceptedBy: FineractId;
  acceptedOnUtc: string;
  clearedBy?: FineractId;
  clearedOnUtc?: string;
  returnedBy?: FineractId;
  returnedOnUtc?: string;
  returnReason?: string;
}

export interface CreditPaymentReceipt {
  id: FineractId;
  receiptNumber: string;
  status: CreditPaymentStatus;
  paymentMethod: CreditPaymentMethod;
  clientId: FineractId;
  clientName: string;
  loanId: FineractId;
  loanAccountNo: string;
  amount: CreditPaymentAmount;
  tenderAmount: CreditPaymentAmount;
  changeAmount: CreditPaymentAmount;
  currencyCode: string;
  paymentTypeId: FineractId;
  loanTransactionId?: FineractId;
  cashierTransactionId?: FineractId;
  principalPortion?: CreditPaymentAmount;
  interestPortion?: CreditPaymentAmount;
  feePortion?: CreditPaymentAmount;
  penaltyPortion?: CreditPaymentAmount;
  overpaymentPortion?: CreditPaymentAmount;
  businessDate: string;
  operatorId: FineractId;
  operatorName: string;
  officeId: FineractId;
  tellerId?: FineractId;
  cashierId?: FineractId;
  note?: string;
  failureMessage?: string;
  createdOnUtc: string;
  completedOnUtc?: string;
  denominations: CreditPaymentDenomination[];
  check?: CreditPaymentCheck;
}

export interface CreditPaymentTransitionRequest {
  idempotencyKey: string;
  transactionDate: string;
  dateFormat: string;
  locale: string;
  reason?: string;
}

export type CashAllocationAmount = number | string;
export type CashAllocationType = 'SAFE_VAULT_OPENING' | 'HEAD_CASHIER_ALLOCATION' | 'OPERATIONAL_TELLER_ALLOCATION';

export interface CashAllocationDenomination {
  identifier: string;
  type: string;
  value: CashAllocationAmount;
  quantity: number;
  subtotal: CashAllocationAmount;
}

export interface CashAllocationCurrency {
  code: string;
  name: string | null;
  displaySymbol: string;
  decimalPlaces: number;
  denominations: CashAllocationDenomination[];
}

/** WEB-1747: where a drawer stands today. `NOT_SUPPLIED` drawers are opened by their first supply. */
export type CashAllocationDayStatus = 'NOT_SUPPLIED' | 'SUPPLIED' | 'CLOSED';

/** Pieces of one denomination held by the vault or a head cashier. */
export interface CashAllocationHolding {
  denominationId: string;
  quantity: number;
}

export interface CashAllocationCashier {
  cashierId: FineractId;
  tellerId: FineractId;
  tellerName: string;
  staffId: FineractId;
  cashierName: string;
  headCashierSource: boolean;
  currentBalance: CashAllocationAmount;
  previousUnclosedBusinessDate?: string | null;
  dayStatus?: CashAllocationDayStatus | null;
  suppliedAmount?: CashAllocationAmount | null;
  /** Null when the composition is unknown; it never means zero. */
  holdings?: CashAllocationHolding[] | null;
}

export interface CashAllocationTeller {
  tellerId: FineractId;
  tellerName: string;
}

/** The bill and coin mix "Usar fondo estándar" fills a vault opening with. */
export interface CashAllocationStandardFund {
  amount: CashAllocationAmount;
  denominations: CashAllocationHolding[];
}

export interface CashAllocationFundingSource {
  id: FineractId;
  name: string;
}

export interface CashAllocationCustodian {
  userId: FineractId;
  displayName: string;
}

export interface CashAllocationContext {
  businessDate: string;
  officeId: FineractId;
  officeName: string;
  currencyCode?: string | null;
  vaultBalance: CashAllocationAmount;
  currencies: CashAllocationCurrency[];
  cashiers: CashAllocationCashier[];
  /** The fields below come from WEB-1747 and are absent on older Savings Plugin deployments. */
  vaultOpenedToday?: boolean | null;
  vaultHoldings?: CashAllocationHolding[] | null;
  unassignedTellers?: CashAllocationTeller[];
  vaultLimit?: CashAllocationAmount | null;
  standardFund?: CashAllocationStandardFund | null;
  fundingSources?: CashAllocationFundingSource[];
  signatureRequired?: boolean;
  custodians?: CashAllocationCustodian[];
}

/** Who signed an allocation, as previews and receipts report it. */
export interface CashAllocationSigner {
  role: string;
  userId: FineractId;
  displayName: string;
  signedOnUtc: string;
}

export interface CashAllocationRequest {
  idempotencyKey: string;
  operationType: CashAllocationType;
  officeId: FineractId;
  sourceCashierId?: FineractId;
  destinationCashierId?: FineractId;
  businessDate: string;
  currencyCode: string;
  amount: string;
  denominations: Array<{
    denominationId: string;
    quantity: number;
  }>;
  note?: string;
  /** Only on a vault opening: the source its cash comes from. */
  fundingSourceId?: FineractId;
  /** The second person's signature of this exact request. */
  signatureNumber?: string;
  /** Or the approved signature request that carries it. */
  signatureRequestId?: FineractId;
}

/**
 * WEB-1747: where a request for the second person's signature stands. `EXPIRED` is reported for a request not
 * decided, or an approval not used, within 15 minutes.
 */
export type CashAllocationSignatureRequestStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'USED' | 'EXPIRED';

/** A cash allocation one user asked another to sign, as both of them see it. */
export interface CashAllocationSignatureRequest {
  id: FineractId;
  status: CashAllocationSignatureRequestStatus;
  operationType: CashAllocationType;
  officeId: FineractId;
  officeName?: string | null;
  businessDate: string;
  currencyCode: string;
  amount: CashAllocationAmount;
  sourceCashierId?: FineractId | null;
  destinationCashierId?: FineractId | null;
  note?: string | null;
  fundingSourceId?: FineractId | null;
  fundingSourceName?: string | null;
  denominations: CashAllocationHolding[];
  initiatorId: FineractId;
  initiatorName: string;
  signerId: FineractId;
  signerName: string;
  signerRole: 'CUSTODIAN' | 'RECEIVER';
  createdOnUtc: string;
  expiresOnUtc: string;
  decidedOnUtc?: string | null;
}

export interface CashAllocationPreview {
  operationType: CashAllocationType;
  businessDate: string;
  officeId: FineractId;
  currencyCode: string;
  source: string;
  destination: string;
  cashInflow: CashAllocationAmount;
  cashOutflow: CashAllocationAmount;
  checksInflow: CashAllocationAmount;
  checksOutflow: CashAllocationAmount;
  vouchersInflow: CashAllocationAmount;
  vouchersOutflow: CashAllocationAmount;
  authoritativeTotal: CashAllocationAmount;
  denominations: CashAllocationDenomination[];
  opening?: boolean;
  vaultLimit?: CashAllocationAmount | null;
  fundingSourceId?: FineractId | null;
  signatureRequired?: boolean;
  signatureRole?: string;
  cosigner?: CashAllocationSigner | null;
}

export interface CashAllocationReceipt {
  id: FineractId;
  reference: string;
  operationType: CashAllocationType;
  status: string;
  businessDate: string;
  officeId: FineractId;
  officeName: string;
  initiatedBy: FineractId;
  initiatedByUsername: string;
  sourceCashierId?: FineractId;
  source: string;
  destinationCashierId?: FineractId;
  destination: string;
  currencyCode: string;
  totalAmount: CashAllocationAmount;
  sourceBalanceBefore?: CashAllocationAmount;
  sourceBalanceAfter?: CashAllocationAmount;
  destinationBalanceBefore: CashAllocationAmount;
  destinationBalanceAfter: CashAllocationAmount;
  sourceCashierTransactionId?: FineractId;
  destinationCashierTransactionId?: FineractId;
  accountingTransactionId?: string;
  note?: string;
  createdOn: string;
  completedOn?: string;
  denominations: CashAllocationDenomination[];
  opening?: boolean;
  vaultLimit?: CashAllocationAmount | null;
  fundingSourceId?: FineractId | null;
  fundingGlAccountId?: FineractId | null;
  signatures?: CashAllocationSigner[];
}

/** Types the WEB-1511 catalog API registers; legacy BILL and NOTE rows are still listed and counted. */
export type DenominationCatalogType = 'BANKNOTE' | 'COIN';

/** One row of the tenant denomination catalog shared by every Base Teller cash workflow. */
export interface DenominationCatalogEntry {
  id: FineractId;
  identifier: string;
  currencyCode: string;
  value: CashAllocationAmount;
  denominationType: string;
  active: boolean;
  createdBy?: FineractId | null;
  createdOnUtc?: string | null;
  activatedBy?: FineractId | null;
  activatedOnUtc?: string | null;
}

/** WEB-1511 registration payload; `value` is a plain decimal string so no digit is lost to floating point. */
export interface DenominationRegistrationRequest {
  identifier: string;
  currencyCode: string;
  value: string;
  denominationType: DenominationCatalogType;
  active: boolean;
}

/** Optional behaviour of read-only calls made by panels that render their own error state. */
export interface BaseTellerReadOptions {
  /** Suppress the global error notification; the caller shows a localized unavailable state instead. */
  localErrors?: boolean;
}

/**
 * Base Teller service.
 */
@Injectable({
  providedIn: 'root'
})
export class BaseTellerService {
  private http = inject(HttpClient);

  private readContext(options?: BaseTellerReadOptions): { context?: HttpContext } {
    return options?.localErrors ? { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) } : {};
  }

  /**
   * Balances, catalog and receipts read for cash allocation are always fetched from the server, even when the
   * optional HTTP GET cache is enabled: a cached copy would show a vault balance or catalog from before the last
   * opening or configuration change, and would answer a reprint without the backend's permission check.
   */
  private liveRead(): HttpContext {
    return new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(BYPASS_HTTP_CACHE, true);
  }

  private readonly savingsAccountOpeningsPath = '/v2/base-teller/savings-account-openings';
  private readonly returnedChecksPath = '/v2/base-teller/returned-checks';
  private readonly servicePaymentsPath = '/v2/base-teller/service-payments';
  private readonly creditPaymentsPath = '/v2/base-teller/credit-payments';
  private readonly cashierClosingsPath = '/v2/base-teller/closings';
  private readonly cashOperationsPath = '/v2/base-teller/cash-operations';
  private readonly cashAllocationsPath = '/v2/base-teller/cash-allocations';
  private readonly denominationsPath = '/v2/base-teller/denominations';

  getCreditPaymentContext(options?: BaseTellerReadOptions): Observable<CreditPaymentContext> {
    return this.http.get<CreditPaymentContext>(`${this.creditPaymentsPath}/context`, this.readContext(options));
  }

  searchCreditPaymentCustomers(searchTerm: string, limit: number = 20): Observable<CreditPaymentCustomer[]> {
    const params = new HttpParams().set('q', searchTerm).set('limit', String(limit));
    return this.http.get<CreditPaymentCustomer[]>(`${this.creditPaymentsPath}/customers`, { params });
  }

  getCreditPaymentLoans(clientId: FineractId): Observable<CreditPaymentLoan[]> {
    return this.http.get<CreditPaymentLoan[]>(`${this.creditPaymentsPath}/customers/${clientId}/loans`);
  }

  getCreditPaymentLoan(loanId: FineractId): Observable<CreditPaymentLoan> {
    return this.http.get<CreditPaymentLoan>(`${this.creditPaymentsPath}/loans/${loanId}`);
  }

  previewCreditPayment(payload: CreditPaymentRequest): Observable<CreditPaymentPreview> {
    return this.http.post<CreditPaymentPreview>(`${this.creditPaymentsPath}/preview`, payload);
  }

  createCreditPayment(payload: CreditPaymentRequest): Observable<CreditPaymentReceipt> {
    return this.http.post<CreditPaymentReceipt>(this.creditPaymentsPath, payload);
  }

  getCreditPaymentReceipt(receiptNumber: string): Observable<CreditPaymentReceipt> {
    return this.http.get<CreditPaymentReceipt>(`${this.creditPaymentsPath}/${encodeURIComponent(receiptNumber)}`);
  }

  clearCreditPaymentCheck(
    checkId: FineractId,
    payload: CreditPaymentTransitionRequest
  ): Observable<CreditPaymentReceipt> {
    return this.http.post<CreditPaymentReceipt>(`${this.creditPaymentsPath}/checks/${checkId}/clear`, payload);
  }

  returnCreditPaymentCheck(
    checkId: FineractId,
    payload: CreditPaymentTransitionRequest
  ): Observable<CreditPaymentReceipt> {
    return this.http.post<CreditPaymentReceipt>(`${this.creditPaymentsPath}/checks/${checkId}/return`, payload);
  }

  getCashierClosingContext(
    cashierId: FineractId,
    currencyCode: string,
    businessDate?: string,
    options?: BaseTellerReadOptions
  ): Observable<CashierClosingContext> {
    let params = new HttpParams().set('cashierId', String(cashierId)).set('currencyCode', currencyCode);
    if (businessDate) {
      params = params.set('businessDate', businessDate);
    }
    return this.http.get<CashierClosingContext>(`${this.cashierClosingsPath}/context`, {
      params,
      context: (this.readContext(options).context ?? new HttpContext()).set(BYPASS_HTTP_CACHE, true)
    });
  }

  closeCashier(payload: CashierClosingRequest): Observable<CashierClosingReceipt> {
    return this.http.post<CashierClosingReceipt>(this.cashierClosingsPath, payload, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  getCashierClosing(id: FineractId, options?: BaseTellerReadOptions): Observable<CashierClosingReceipt> {
    return this.http.get<CashierClosingReceipt>(`${this.cashierClosingsPath}/${id}`, {
      context: (this.readContext(options).context ?? new HttpContext()).set(BYPASS_HTTP_CACHE, true)
    });
  }

  getGlobalCashCount(businessDate?: string, currencyCode?: string): Observable<GlobalCashCount> {
    let params = new HttpParams();
    if (businessDate) {
      params = params.set('businessDate', businessDate);
    }
    if (currencyCode) {
      params = params.set('currencyCode', currencyCode);
    }
    return this.http.get<GlobalCashCount>(`${this.cashierClosingsPath}/global`, { params });
  }

  createCashOperation(payload: CashOperationRequest): Observable<CashOperation> {
    return this.http.post<CashOperation>(this.cashOperationsPath, payload);
  }

  getCashOperationHistory(filters: CashOperationFilters): Observable<CashOperationPage> {
    let params = new HttpParams();
    Object.entries(filters).forEach(
      ([
        key,
        value
      ]) => {
        if (value !== undefined && value !== null && value !== '') {
          params = params.set(key, String(value));
        }
      }
    );
    return this.http.get<CashOperationPage>(this.cashOperationsPath, { params });
  }

  getCashHoldings(filters: CashHoldingFilters, options?: BaseTellerReadOptions): Observable<CashHolding[]> {
    let params = new HttpParams();
    Object.entries(filters).forEach(
      ([
        key,
        value
      ]) => {
        if (value !== undefined && value !== null && value !== '') {
          params = params.set(key, String(value));
        }
      }
    );
    return this.http.get<CashHolding[]>(`${this.cashOperationsPath}/holdings`, {
      params,
      ...this.readContext(options)
    });
  }

  getCashManagementTellers(
    options?: BaseTellerReadOptions
  ): Observable<TellerOption[] | { pageItems?: TellerOption[] }> {
    return this.http.get<TellerOption[] | { pageItems?: TellerOption[] }>('/tellers', this.readContext(options));
  }

  getCashManagementCashiers(
    tellerId: FineractId,
    options?: BaseTellerReadOptions
  ): Observable<{ cashiers?: CashierOption[] } | CashierOption[]> {
    return this.http.get<{ cashiers?: CashierOption[] } | CashierOption[]>(
      `/tellers/${tellerId}/cashiers`,
      this.readContext(options)
    );
  }

  getCashManagementCurrencies(
    options?: BaseTellerReadOptions
  ): Observable<{ selectedCurrencyOptions?: CurrencyOption[] }> {
    return this.http.get<{ selectedCurrencyOptions?: CurrencyOption[] }>('/currencies', this.readContext(options));
  }
  /**
   * Searches customers through the Base Teller savings-opening workflow API.
   */
  searchSavingsOpeningCustomers(searchTerm: string, limit: number = 20): Observable<any> {
    const params = new HttpParams().set('q', searchTerm).set('limit', String(limit));
    return this.http.get(`${this.savingsAccountOpeningsPath}/customers`, { params });
  }

  /**
   * Retrieves customer position/details for the Base Teller savings-opening workflow.
   */
  getSavingsOpeningCustomerPosition(clientId: string | number): Observable<any> {
    return this.http.get(`${this.savingsAccountOpeningsPath}/customers/${clientId}/position`);
  }

  /**
   * Retrieves eligible savings products.
   */
  getSavingsOpeningProducts(currencyCode?: string): Observable<any> {
    let params = new HttpParams();
    if (currencyCode) {
      params = params.set('currencyCode', currencyCode);
    }
    return this.http.get(`${this.savingsAccountOpeningsPath}/products`, { params });
  }

  /**
   * Opens and initially funds a savings account through the merged Base Teller workflow endpoint.
   */
  createSavingsAccountOpening(payload: any): Observable<any> {
    return this.http.post(this.savingsAccountOpeningsPath, payload);
  }

  /**
   * Retrieves an authoritative receipt when the backend exposes it separately.
   */
  getSavingsOpeningReceipt(receiptNumber: string | number): Observable<any> {
    return this.http.get(`${this.savingsAccountOpeningsPath}/${receiptNumber}`);
  }

  /**
   * Searches clients and savings accounts using the authoritative platform search endpoint.
   */
  searchDepositCustomersAndAccounts(
    searchTerm: string
  ): Observable<DepositSearchResult[] | { pageItems?: DepositSearchResult[] }> {
    const params = new HttpParams()
      .set('exactMatch', 'false')
      .set('query', searchTerm)
      .set('resource', 'clients,savings');
    return this.http.get<DepositSearchResult[] | { pageItems?: DepositSearchResult[] }>('/search', { params });
  }

  /**
   * Retrieves a client profile.
   */
  getDepositClient(clientId: FineractId): Observable<DepositClient> {
    return this.http.get<DepositClient>(`/clients/${clientId}`);
  }

  /**
   * Retrieves the customer's accounts so an existing active savings account can be selected.
   */
  getDepositClientAccounts(clientId: FineractId): Observable<DepositClientAccounts> {
    return this.http.get<DepositClientAccounts>(`/clients/${clientId}/accounts`);
  }

  /**
   * Retrieves the selected savings account with server-provided balances and status.
   */
  getDepositSavingsAccount(savingsId: FineractId): Observable<DepositSavingsAccount> {
    const params = new HttpParams().set('associations', 'all');
    return this.http.get<DepositSavingsAccount>(`/savingsaccounts/${savingsId}`, { params });
  }

  /**
   * Retrieves payment type options for the savings transaction command.
   */
  getSavingsDepositTemplate(savingsId: FineractId): Observable<SavingsDepositTemplate> {
    return this.http.get<SavingsDepositTemplate>(`/savingsaccounts/${savingsId}/transactions/template`);
  }

  /**
   * Deposits funds into an existing savings account.
   */
  depositToSavingsAccount(
    savingsId: FineractId,
    payload: SavingsDepositCommandPayload
  ): Observable<SavingsDepositCommandResult> {
    const params = new HttpParams().set('command', 'deposit');
    return this.http.post<SavingsDepositCommandResult>(`/savingsaccounts/${savingsId}/transactions`, payload, {
      params
    });
  }

  /**
   * Retrieves the saved transaction as the authoritative receipt/details response.
   */
  getSavingsDepositReceipt(savingsId: FineractId, transactionId: FineractId): Observable<SavingsDepositReceipt> {
    return this.http.get<SavingsDepositReceipt>(`/savingsaccounts/${savingsId}/transactions/${transactionId}`);
  }

  /** Searches returned checks with the backend's authoritative filter names. */
  searchReturnedChecks(filters: ReturnedCheckSearchFilters): Observable<ReturnedCheckSearchPage> {
    let params = new HttpParams()
      .set('date', filters.date)
      .set('customerName', filters.customerName)
      .set('tellerId', String(filters.tellerId))
      .set('currencyCode', filters.currencyCode);
    if (filters.offset !== undefined) {
      params = params.set('offset', String(filters.offset));
    }
    if (filters.limit !== undefined) {
      params = params.set('limit', String(filters.limit));
    }
    return this.http.get<ReturnedCheckSearchPage>(this.returnedChecksPath, { params });
  }

  /** Retrieves the selected returned check before accepting cash. */
  getReturnedCheck(returnedCheckId: FineractId): Observable<ReturnedCheckDetail> {
    return this.http.get<ReturnedCheckDetail>(`${this.returnedChecksPath}/${returnedCheckId}`);
  }

  /** Settles a returned check with the exact WEB-1234 request DTO. */
  settleReturnedCheck(
    returnedCheckId: FineractId,
    payload: ReturnedCheckPaymentPayload
  ): Observable<ReturnedCheckReceipt> {
    return this.http.post<ReturnedCheckReceipt>(`${this.returnedChecksPath}/${returnedCheckId}/settle`, payload);
  }

  /** Retrieves the authoritative settlement receipt. */
  getReturnedCheckReceipt(receiptNumber: string): Observable<ReturnedCheckReceipt> {
    return this.http.get<ReturnedCheckReceipt>(`${this.returnedChecksPath}/receipts/${receiptNumber}`);
  }

  getReturnedCheckTellers(): Observable<BaseTellerOption[]> {
    return this.http.get<BaseTellerOption[]>('/tellers');
  }

  getReturnedCheckCurrencies(): Observable<{ selectedCurrencyOptions?: BaseTellerOption[] }> {
    return this.http.get<{ selectedCurrencyOptions?: BaseTellerOption[] }>('/currencies');
  }

  getReturnedCheckPaymentTypes(): Observable<BaseTellerOption[]> {
    return this.http.get<BaseTellerOption[]>('/paymenttypes');
  }

  /** Lists the backend-configured active service-payment catalog. */
  getServicePaymentServices(options?: BaseTellerReadOptions): Observable<ServicePaymentServiceConfiguration[]> {
    return this.http.get<ServicePaymentServiceConfiguration[]>(
      `${this.servicePaymentsPath}/services`,
      this.readContext(options)
    );
  }

  /**
   * Registers a service in the tenant catalog (WEB-1495). Never retried automatically: an uncertain
   * outcome must be resolved by refreshing the catalog. Errors are rendered inline by the dialog.
   */
  registerServicePaymentService(
    payload: ServicePaymentServiceRegistrationRequest
  ): Observable<ServicePaymentServiceRegistration> {
    return this.http.post<ServicePaymentServiceRegistration>(`${this.servicePaymentsPath}/services`, payload, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Lists enabled detail GL accounts that accept the manual journals posted by service payments. */
  getServicePaymentGlAccounts(): Observable<GLAccount[]> {
    const params = new HttpParams().set('usage', '1').set('manualEntriesAllowed', 'true').set('disabled', 'false');
    return this.http.get<GLAccount[]>('/glaccounts', {
      params,
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Lists organization currencies for service registration. */
  getServicePaymentCurrencies(): Observable<{ selectedCurrencyOptions?: ServicePaymentCurrencyOption[] }> {
    return this.http.get<{ selectedCurrencyOptions?: ServicePaymentCurrencyOption[] }>('/currencies', {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Searches the platform client index before resolving the payer through WEB-1236. */
  searchServicePaymentClients(
    searchTerm: string
  ): Observable<DepositSearchResult[] | { pageItems?: DepositSearchResult[] }> {
    const params = new HttpParams().set('exactMatch', 'false').set('query', searchTerm).set('resource', 'clients');
    return this.http.get<DepositSearchResult[] | { pageItems?: DepositSearchResult[] }>('/search', { params });
  }

  /** Resolves an authoritative, office-scoped client payer. */
  getServicePaymentClient(clientId: FineractId): Observable<ServicePaymentClient> {
    return this.http.get<ServicePaymentClient>(`${this.servicePaymentsPath}/clients/${clientId}`);
  }

  /** Gets the backend-authoritative commission, VAT, total, and business date. */
  quoteServicePayment(payload: ServicePaymentQuoteRequest): Observable<ServicePaymentQuote> {
    return this.http.post<ServicePaymentQuote>(`${this.servicePaymentsPath}/quote`, payload);
  }

  /** Posts a cash service payment with the backend idempotency contract. */
  createServicePayment(payload: ServicePaymentRequest): Observable<ServicePaymentReceipt> {
    return this.http.post<ServicePaymentReceipt>(this.servicePaymentsPath, payload);
  }

  /** Retrieves the immutable backend receipt for display or reprint. */
  getServicePaymentReceipt(transactionId: FineractId): Observable<ServicePaymentReceipt> {
    return this.http.get<ServicePaymentReceipt>(`${this.servicePaymentsPath}/${transactionId}/receipt`);
  }

  /** Lists every catalog denomination, active and inactive, ordered by currency and descending value. */
  getDenominationCatalog(): Observable<DenominationCatalogEntry[]> {
    return this.http.get<DenominationCatalogEntry[]>(this.denominationsPath, {
      context: this.liveRead()
    });
  }

  /**
   * Registers a denomination (WEB-1511). Never retried automatically: an uncertain outcome is resolved by
   * refreshing the catalog. Errors are rendered inline by the registration dialog.
   */
  registerDenomination(payload: DenominationRegistrationRequest): Observable<DenominationCatalogEntry> {
    return this.http.post<DenominationCatalogEntry>(this.denominationsPath, payload, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Activates an inactive denomination; activating an active one returns it unchanged. */
  activateDenomination(denominationId: FineractId): Observable<DenominationCatalogEntry> {
    return this.http.post<DenominationCatalogEntry>(`${this.denominationsPath}/${denominationId}/activate`, null, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Retrieves deployment currencies, denominations, balances, and eligible active cashiers. */
  getCashAllocationContext(officeId: FineractId, currencyCode?: string): Observable<CashAllocationContext> {
    let params = new HttpParams().set('officeId', String(officeId));
    if (currencyCode) {
      params = params.set('currencyCode', currencyCode);
    }
    return this.http.get<CashAllocationContext>(`${this.cashAllocationsPath}/context`, {
      params,
      context: this.liveRead()
    });
  }

  /** Validates an allocation and returns the backend-authoritative transaction preview. */
  previewCashAllocation(payload: CashAllocationRequest): Observable<CashAllocationPreview> {
    return this.http.post<CashAllocationPreview>(`${this.cashAllocationsPath}/preview`, payload, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Finalizes an allocation using the request's backend idempotency key. */
  createCashAllocation(payload: CashAllocationRequest): Observable<CashAllocationReceipt> {
    return this.http.post<CashAllocationReceipt>(this.cashAllocationsPath, payload, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /**
   * Asks a second person to sign the allocation. A vault opening names the custodian; a supply may leave the signer
   * out, and its receiving cashier is asked.
   */
  requestCashAllocationSignature(
    payload: CashAllocationRequest,
    signerUserId?: FineractId | null
  ): Observable<CashAllocationSignatureRequest> {
    const request: CashAllocationRequest = { ...payload };
    delete request.signatureNumber;
    delete request.signatureRequestId;
    return this.http.post<CashAllocationSignatureRequest>(
      `${this.cashAllocationsPath}/signature-requests`,
      signerUserId == null ? request : { ...request, signerUserId },
      { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) }
    );
  }

  /** The open signature requests waiting for the current user, oldest first. */
  getCashAllocationSignatureRequests(): Observable<CashAllocationSignatureRequest[]> {
    return this.http.get<CashAllocationSignatureRequest[]>(`${this.cashAllocationsPath}/signature-requests`, {
      context: this.liveRead()
    });
  }

  /** A signature request the current user asked for or was asked to sign. */
  getCashAllocationSignatureRequest(requestId: FineractId): Observable<CashAllocationSignatureRequest> {
    return this.http.get<CashAllocationSignatureRequest>(
      `${this.cashAllocationsPath}/signature-requests/${requestId}`,
      { context: this.liveRead() }
    );
  }

  approveCashAllocationSignatureRequest(requestId: FineractId): Observable<CashAllocationSignatureRequest> {
    return this.http.post<CashAllocationSignatureRequest>(
      `${this.cashAllocationsPath}/signature-requests/${requestId}/approve`,
      null,
      { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) }
    );
  }

  rejectCashAllocationSignatureRequest(requestId: FineractId): Observable<CashAllocationSignatureRequest> {
    return this.http.post<CashAllocationSignatureRequest>(
      `${this.cashAllocationsPath}/signature-requests/${requestId}/reject`,
      null,
      { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) }
    );
  }

  /** Withdraws a request the current user asked for. */
  cancelCashAllocationSignatureRequest(requestId: FineractId): Observable<CashAllocationSignatureRequest> {
    return this.http.delete<CashAllocationSignatureRequest>(
      `${this.cashAllocationsPath}/signature-requests/${requestId}`,
      { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) }
    );
  }

  /** Retrieves the immutable completed allocation. */
  getCashAllocation(allocationId: FineractId): Observable<CashAllocationReceipt> {
    return this.http.get<CashAllocationReceipt>(`${this.cashAllocationsPath}/${allocationId}`, {
      context: this.liveRead()
    });
  }

  /** Retrieves the immutable receipt through the separately permissioned reprint endpoint. */
  reprintCashAllocationReceipt(allocationId: FineractId): Observable<CashAllocationReceipt> {
    return this.http.get<CashAllocationReceipt>(`${this.cashAllocationsPath}/${allocationId}/receipt`, {
      context: this.liveRead()
    });
  }
}
