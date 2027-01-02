/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { _ as extract } from '@ngx-translate/core';
import { environment } from 'environments/environment';

import { TransferAccount, TransferClient, TransferReceipt } from '../account-transfers/account-transfer.models';
import {
  CashAllocationDenomination,
  CashAllocationReceipt,
  CreditPaymentCheck,
  CreditPaymentReceipt,
  ReturnedCheckReceipt,
  ServicePaymentReceipt
} from '../base-teller.service';
import { PickupCheck, PickupRecord } from '../cash-drawer-pickup/cash-drawer-pickup.models';
import { ExchangeLine, ExchangeRecord } from '../cash-exchange/cash-exchange.models';
import { CashDenomination, CashierCheck, CashierClosingReceipt } from '../cash-management/cash-management.models';
import {
  CashTransferRecord,
  TransferCurrency,
  TransferDenomination
} from '../cash-transfers-between-tellers/cash-transfer.models';
import { ClosingCashier } from '../end-of-day-cash-closing/end-of-day-closing.models';
import { FxCashLeg, FxCashLine, FxTrade } from '../../foreign-currency/fx-trade.models';
import { WithdrawalAccount, WithdrawalCustomer, WithdrawalRecord } from '../withdrawals/withdrawal.models';
import { Decimal, compareDecimal, toDecimal } from '../workspace/teller-decimal';
import {
  DENOMINATION_KINDS,
  DenominationKind,
  DenominationState,
  denominationRows,
  denominationState,
  denominationTypeKey
} from './transaction-history-denominations';
import { HistoryCodeKind, historyCodeFallback, historyCodeKey } from './transaction-history-labels';
import {
  TransactionHistoryContext,
  TransactionHistoryDenominationLine,
  TransactionHistoryDenominations,
  TransactionHistoryDetail,
  TransactionHistoryOption,
  TransactionHistoryReceipt
} from './transaction-history.models';

/**
 * Printable view of a reprinted Base Teller receipt.
 *
 * `GET /v2/base-teller/transaction-history/{historyId}/receipt` returns the source workflow's own receipt DTO, so the
 * payload differs per source type. Each supported source has an explicit mapper that reads an allowlist of fields named
 * after the existing web-app model for that DTO. Nothing else in the payload is printed: no customer or account
 * objects, balances, internal identifiers or unknown fields. Amounts stay exact decimals; nothing is recalculated.
 *
 * Sources that never issued a receipt (native cashier transactions, cash operations, reversals) get a transaction
 * summary instead. It holds only the recorded history fields and is labelled as not being a receipt.
 */

/** Source types the backend can reprint (`TransactionHistoryReadPlatformServiceImpl#receipt`). */
export const RECEIPT_SOURCE_TYPES = [
  'SAVINGS_DEPOSIT',
  'SAVINGS_OPENING',
  'RETURNED_CHECK_PAYMENT',
  'SERVICE_PAYMENT',
  'CREDIT_PAYMENT',
  'CASH_ALLOCATION',
  'CASHIER_CLOSING',
  'CASH_EXCHANGE',
  'CASH_TRANSFER',
  'CASH_DRAWER_PICKUP',
  'SAVINGS_WITHDRAWAL',
  'ACCOUNT_TRANSFER',
  'FX_TRANSACTION'
] as const;
export type ReceiptSourceType = (typeof RECEIPT_SOURCE_TYPES)[number];

export interface ReceiptMoney {
  amount: Decimal;
  currencyCode: string;
  /** Minor units of the currency when the backend states them; otherwise the currency's own default is used. */
  decimalPlaces: number | null;
}

/** One printed line. `label` and `valueKey` are translation keys; `text` is interpolated as plain text. */
export interface ReceiptField {
  label: string;
  text?: string;
  date?: string;
  valueKey?: string;
  money?: ReceiptMoney;
  /** An exchange rate, printed without a currency. */
  rate?: Decimal;
}

export interface ReceiptSection {
  /** Printed as is (a currency code) for per-currency sections. */
  heading?: string;
  fields: ReceiptField[];
}

export interface ReceiptDenominationLine {
  value: Decimal;
  quantity: number;
  /** Only when the source persisted a line amount; never derived from value × quantity. */
  amount: Decimal | null;
  typeKey: string | null;
}

export interface ReceiptDenominationTable {
  heading: string;
  /** Which recorded breakdown the table prints. */
  kind: DenominationKind;
  currencyCode: string;
  decimalPlaces: number | null;
  lines: ReceiptDenominationLine[];
  hasTypes: boolean;
  hasAmounts: boolean;
}

export interface ReceiptCheckLine {
  bank: string | null;
  number: string | null;
  amount: ReceiptMoney | null;
}

export interface ReceiptDocument {
  /** `summary`: the source issued no receipt, so the recorded transaction data is printed under its own title. */
  kind: 'receipt' | 'summary';
  /** The first print of a receipt by the workflow that issued it. Every other receipt is labelled as a reprint. */
  original?: boolean;
  historyId: string;
  sourceType: ReceiptSourceType | null;
  reference: string;
  /** Names the reference when the receipt also prints another one. */
  referenceLabel?: string;
  transactionDate: string | null;
  sections: ReceiptSection[];
  denominations: ReceiptDenominationTable[];
  checks: ReceiptCheckLine[];
  /** Explains a missing or partial denomination breakdown on a summary. */
  noteKey?: string;
}

/** `unsupported`: no mapper for the source type; `mismatch`: not the selected record; `malformed`: invalid payload. */
export type ReceiptProblem = 'unsupported' | 'mismatch' | 'malformed';
export type ReceiptResult = { document: ReceiptDocument } | { problem: ReceiptProblem };

export const RECEIPT_ERRORS = {
  unavailable: 'transactionHistory.errors.receiptUnavailable',
  invalid: extract('transactionHistory.errors.receiptInvalid'),
  notFound: extract('transactionHistory.errors.receiptNotFound'),
  forbidden: extract('transactionHistory.errors.receiptForbidden'),
  load: extract('transactionHistory.errors.receiptLoad'),
  sessionExpired: 'errors.error.auth.sessionExpired.message'
} as const;

const HISTORY_ERROR = 'error.msg.base.teller.transaction.history.';

export const DENOMINATION_STATE_KEYS: Readonly<Partial<Record<DenominationState, string>>> = {
  NOT_RECORDED: extract('transactionHistory.states.noDenominations'),
  NOT_APPLICABLE: extract('transactionHistory.states.denominationsNotApplicable'),
  PARTIAL: extract('transactionHistory.states.denominationsPartial')
};

/** Section heading of each breakdown on paper. */
const DENOMINATION_HEADINGS: Readonly<Record<DenominationKind, string>> = {
  operation: extract('transactionHistory.sections.denominations'),
  received: extract('cashExchange.received'),
  delivered: extract('cashExchange.delivered'),
  change: extract('transactionHistory.sections.changeGiven')
};

const LABELS = {
  accountNumber: extract('labels.inputs.Account Number'),
  amount: extract('labels.inputs.Amount'),
  businessDate: extract('labels.inputs.Business Date'),
  cashier: extract('labels.inputs.Cashier'),
  cashReceived: extract('labels.inputs.Total Cash Received'),
  change: extract('labels.inputs.Change to Give'),
  checkAmount: extract('labels.inputs.Check Amount'),
  checkNumber: extract('labels.inputs.Check Number'),
  customer: extract('labels.inputs.Customer'),
  office: extract('labels.inputs.Office'),
  operator: extract('labels.inputs.Operator'),
  paymentMethod: extract('labels.inputs.Payment Method'),
  product: extract('labels.inputs.Product'),
  totalPaid: extract('labels.inputs.Total Paid')
};

/**
 * Builds the printable receipt, or reports why it cannot be printed. Never throws for a bad payload. `breakdown` adds the
 * denominations the teller did not use, so the paper shows the same table as the screen.
 */
export function buildReceiptDocument(
  response: TransactionHistoryReceipt,
  detail: TransactionHistoryDetail,
  context?: TransactionHistoryContext,
  breakdown?: TransactionHistoryDenominations
): ReceiptResult {
  if (!response || typeof response !== 'object') {
    return { problem: 'malformed' };
  }
  const { historyId, sourceType, sourceId } = response;
  if (
    typeof sourceType !== 'string' ||
    (typeof sourceId !== 'number' && typeof sourceId !== 'string') ||
    !/^[1-9]\d*$/.test(String(sourceId))
  ) {
    return { problem: 'malformed' };
  }
  if (historyId !== detail.historyId || historyId !== `${sourceType}:${sourceId}`) {
    return { problem: 'mismatch' };
  }
  if (!(RECEIPT_SOURCE_TYPES as readonly string[]).includes(sourceType)) {
    return { problem: 'unsupported' };
  }
  const detailCurrency = detail.currencyCode?.trim().toUpperCase();
  const scope: Scope = {
    currency: (code, places) => {
      const currencyCode = requiredCurrency(code);
      return {
        code: currencyCode,
        places:
          decimalPlaces(places) ??
          (currencyCode === detailCurrency ? decimalPlaces(detail.decimalPlaces) : null) ??
          decimalPlaces(context?.currencies.find(({ code }) => code === currencyCode)?.decimalPlaces)
      };
    }
  };
  try {
    const body = MAPPERS[sourceType as ReceiptSourceType](response.receipt, scope);
    return {
      document: {
        kind: 'receipt',
        historyId,
        sourceType: sourceType as ReceiptSourceType,
        reference: body.reference,
        referenceLabel: body.referenceLabel,
        transactionDate: instant(detail.transactionDate),
        sections: [
          summary(detail, sourceType as ReceiptSourceType, body.status, context),
          ...body.sections
        ].filter((section) => section.fields.length > 0),
        // A foreign currency reprint repeats the original, which lists only the denominations that changed hands.
        denominations:
          sourceType === 'FX_TRANSACTION'
            ? (body.denominations ?? [])
            : (body.denominations ?? []).map((table) => completeTable(table, breakdown)),
        checks: body.checks ?? []
      }
    };
  } catch (error) {
    if (error instanceof MalformedReceipt) {
      return { problem: 'malformed' };
    }
    throw error;
  }
}

/** Prints what the history recorded about a transaction whose source never issued a receipt. */
export function buildSummaryDocument(
  detail: TransactionHistoryDetail,
  breakdown: TransactionHistoryDenominations,
  context?: TransactionHistoryContext
): ReceiptDocument {
  const code = detail.currencyCode?.trim().toUpperCase();
  const currency = code ? { code, places: decimalPlaces(detail.decimalPlaces) } : null;
  const amount = (label: string, value: number | null | undefined) =>
    moneyField(label, currency ? money(value, currency) : null);
  return {
    kind: 'summary',
    historyId: detail.historyId,
    sourceType: null,
    reference: detail.reference,
    transactionDate: instant(detail.transactionDate),
    sections: [
      summary(detail, null, null, context),
      section([
        field(LABELS.office, text(detail.teller?.officeName)),
        field(LABELS.customer, customerName(detail.client?.displayName)),
        amount(extract('transactionHistory.fields.cashReceived'), detail.cashReceived),
        amount(extract('transactionHistory.fields.checksReceived'), detail.checksReceived),
        amount(extract('transactionHistory.fields.change'), detail.change),
        amount(extract('transactionHistory.fields.adjustment'), detail.adjustment),
        amount(extract('transactionHistory.fields.total'), detail.total)
      ])
    ].filter((entry) => entry.fields.length > 0),
    denominations: DENOMINATION_KINDS.flatMap((kind) => summaryTables(breakdown, kind, currency, context)),
    checks: [],
    noteKey: DENOMINATION_STATE_KEYS[denominationState(breakdown, detail)]
  };
}

export function receiptProblemKey(problem: ReceiptProblem): string {
  return problem === 'unsupported' ? RECEIPT_ERRORS.unavailable : RECEIPT_ERRORS.invalid;
}

/** Maps a failed receipt request to a localized, actionable message. Server text is never shown. */
export function receiptErrorKey(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    // The response arrived but could not be parsed.
    return RECEIPT_ERRORS.invalid;
  }
  if (error.status === 401) {
    return RECEIPT_ERRORS.sessionExpired;
  }
  const codes = errorCodes(error.error);
  if (codes.includes(`${HISTORY_ERROR}receipt.unsupported`)) {
    return RECEIPT_ERRORS.unavailable;
  }
  if (error.status === 404 || codes.some((code) => code.endsWith('.not.found'))) {
    return RECEIPT_ERRORS.notFound;
  }
  if (codes.includes(`${HISTORY_ERROR}history.id.invalid`)) {
    return RECEIPT_ERRORS.invalid;
  }
  if (error.status === 403) {
    if (
      !codes.length ||
      codes.some((code) => code === 'error.msg.not.authorized' || code.endsWith('.office.mismatch'))
    ) {
      return RECEIPT_ERRORS.forbidden;
    }
    return RECEIPT_ERRORS.unavailable;
  }
  return RECEIPT_ERRORS.load;
}

function errorCodes(body: unknown): string[] {
  let parsed = body;
  if (typeof body === 'string') {
    try {
      parsed = JSON.parse(body);
    } catch {
      return [];
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return [];
  }
  const envelope = parsed as { userMessageGlobalisationCode?: unknown; errors?: unknown };
  const nested = Array.isArray(envelope.errors) ? envelope.errors : [];
  return [
    envelope.userMessageGlobalisationCode,
    ...nested.map((entry) => (entry as { userMessageGlobalisationCode?: unknown } | null)?.userMessageGlobalisationCode)
  ].filter((code): code is string => typeof code === 'string');
}

/* ---------- summary from the selected history record ---------- */

function summary(
  detail: TransactionHistoryDetail,
  sourceType: ReceiptSourceType | null,
  receiptStatus: string | null | undefined,
  context?: TransactionHistoryContext
): ReceiptSection {
  const status = detail.status === 'REVERSED' ? detail.status : (receiptStatus ?? detail.status);
  const accountTransfer = sourceType === 'ACCOUNT_TRANSFER';
  // A foreign currency receipt states its own cashier, and its concept only repeats the operation.
  const foreignCurrency = sourceType === 'FX_TRANSACTION';
  return section([
    accountTransfer
      ? null
      : codeField(extract('transactionHistory.fields.operation'), 'operation', detail.operation, context?.operations),
    accountTransfer || foreignCurrency
      ? null
      : codeField(extract('transactionHistory.fields.concept'), 'concept', detail.concept, context?.concepts),
    codeField(extract('transactionHistory.fields.status'), 'status', status, context?.statuses),
    field(
      extract('transactionHistory.fields.teller'),
      detail.teller && !foreignCurrency ? `${detail.teller.code} - ${detail.teller.name}` : null
    )
  ]);
}

function codeField(
  label: string,
  kind: HistoryCodeKind,
  code: string | null,
  options: TransactionHistoryOption[] | undefined
): ReceiptField | null {
  const valueKey = historyCodeKey(kind, code);
  return valueKey ? { label, valueKey } : field(label, code ? historyCodeFallback(kind, options, code) : null);
}

/* ---------- source mappers ---------- */

interface ReceiptBody {
  reference: string;
  referenceLabel?: string;
  status?: string | null;
  sections: ReceiptSection[];
  denominations?: ReceiptDenominationTable[];
  checks?: ReceiptCheckLine[];
}

interface Currency {
  code: string;
  places: number | null;
}

interface Scope {
  currency(code: unknown, places?: unknown): Currency;
}

/** Field names come from the model; values are unknown until validated. */
type Fields<T> = { readonly [K in keyof T]?: unknown };

/** Printed fields of `BaseTellerDepositReceiptData` / `BaseTellerOpeningReceiptData`; the web-app has no model. */
interface SavingsTellerReceipt {
  receiptNumber: string;
  customerName: string;
  savingsAccountNo: string;
  savingsProductName: string;
  fundingType: 'CASH' | 'CHECK';
  amount: number | string;
  currencyCode: string;
  operatorName: string;
  officeName: string;
  denominations: CashDenomination[];
  /** Deposit receipts. */
  checks: SavingsTellerCheck[];
  /** Opening receipts. */
  check: SavingsTellerCheck | null;
}

interface SavingsTellerCheck {
  bank: string;
  checkNumber: string;
  amount?: number | string;
}

type PickupCurrency = PickupRecord['currencies'][number];

const MAPPERS: Record<ReceiptSourceType, (receipt: unknown, scope: Scope) => ReceiptBody> = {
  SAVINGS_DEPOSIT: savingsTeller,
  SAVINGS_OPENING: savingsTeller,
  RETURNED_CHECK_PAYMENT: returnedCheck,
  SERVICE_PAYMENT: servicePayment,
  CREDIT_PAYMENT: creditPayment,
  CASH_ALLOCATION: cashAllocation,
  CASHIER_CLOSING: cashierClosing,
  CASH_EXCHANGE: cashExchange,
  CASH_TRANSFER: cashTransfer,
  CASH_DRAWER_PICKUP: cashDrawerPickup,
  SAVINGS_WITHDRAWAL: withdrawal,
  ACCOUNT_TRANSFER: accountTransfer,
  FX_TRANSACTION: foreignCurrencyTrade
};

function savingsTeller(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<SavingsTellerReceipt>(receipt);
  const currency = scope.currency(r.currencyCode);
  const pickCheck = (check: Fields<SavingsTellerCheck>) => ({
    bank: check.bank,
    number: check.checkNumber,
    amount: check.amount
  });
  return {
    reference: requiredText(r.receiptNumber),
    sections: [
      section([
        field(LABELS.customer, customerName(r.customerName)),
        field(LABELS.accountNumber, maskAccount(r.savingsAccountNo)),
        field(LABELS.product, text(r.savingsProductName)),
        keyField(LABELS.paymentMethod, 'cashInventory.types.', r.fundingType, [
          'CASH',
          'CHECK'
        ]),
        field(LABELS.office, text(r.officeName)),
        field(LABELS.operator, text(r.operatorName)),
        moneyField(LABELS.amount, requiredMoney(r.amount, currency))
      ])
    ],
    denominations: tellerDenominations(r.denominations, currency),
    checks: [
      ...checks<SavingsTellerCheck>(r.checks, currency, pickCheck),
      ...checks<SavingsTellerCheck>(r.check === null || r.check === undefined ? [] : [r.check], currency, pickCheck)
    ]
  };
}

function returnedCheck(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<ReturnedCheckReceipt>(receipt);
  const currency = scope.currency(r.currencyCode);
  return {
    reference: requiredText(r.receiptNumber),
    sections: [
      section([
        field(LABELS.customer, customerName(r.customerName)),
        field(LABELS.checkNumber, text(r.checkNumber)),
        field(LABELS.office, text(r.officeName)),
        field(LABELS.operator, text(r.operatorName)),
        moneyField(LABELS.checkAmount, requiredMoney(r.checkAmount, currency)),
        moneyField(LABELS.cashReceived, money(r.cashReceived, currency)),
        moneyField(LABELS.change, money(r.changeAmount, currency))
      ])
    ],
    denominations: tellerDenominations(r.denominations, currency)
  };
}

function servicePayment(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<ServicePaymentReceipt>(receipt);
  const currency = scope.currency(r.currencyCode);
  return {
    reference: requiredText(r.receiptNumber),
    sections: [
      section([
        field(extract('servicePayment.inputs.payer'), customerName(r.payerName)),
        field(extract('servicePayment.inputs.service'), text(r.serviceName)),
        field(extract('servicePayment.inputs.serviceReference'), text(r.serviceReference)),
        dateField(LABELS.businessDate, r.businessDate),
        field(LABELS.office, text(r.officeName)),
        field(LABELS.cashier, text(r.cashierName)),
        field(LABELS.operator, text(r.operatorName)),
        moneyField(LABELS.amount, money(r.baseAmount, currency)),
        moneyField(extract('servicePayment.inputs.commission'), money(r.commission, currency)),
        moneyField(extract('servicePayment.inputs.commissionVat'), money(r.commissionVat, currency)),
        moneyField(LABELS.totalPaid, requiredMoney(r.totalPaid, currency)),
        moneyField(LABELS.cashReceived, money(r.amountReceived, currency)),
        moneyField(LABELS.change, money(r.change, currency))
      ])
    ],
    denominations: tellerDenominations(r.denominations, currency)
  };
}

function creditPayment(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<CreditPaymentReceipt>(receipt);
  const currency = scope.currency(r.currencyCode);
  const cash = text(r.paymentMethod) === 'CASH';
  return {
    reference: requiredText(r.receiptNumber),
    sections: [
      section([
        field(extract('creditPayment.fields.customer'), customerName(r.clientName)),
        field(extract('creditPayment.fields.loanAccount'), maskAccount(r.loanAccountNo)),
        keyField(extract('creditPayment.fields.paymentMethod'), 'creditPayment.methods.', r.paymentMethod, [
          'CASH',
          'CHECK'
        ]),
        dateField(extract('creditPayment.fields.businessDate'), r.businessDate),
        field(LABELS.operator, text(r.operatorName)),
        moneyField(extract('creditPayment.fields.paymentAmount'), requiredMoney(r.amount, currency)),
        moneyField(extract('creditPayment.fields.tendered'), cash ? money(r.tenderAmount, currency) : null),
        moneyField(extract('creditPayment.fields.change'), cash ? money(r.changeAmount, currency) : null),
        moneyField(extract('creditPayment.fields.principal'), money(r.principalPortion, currency)),
        moneyField(extract('creditPayment.fields.interest'), money(r.interestPortion, currency)),
        moneyField(extract('creditPayment.fields.fees'), money(r.feePortion, currency)),
        moneyField(extract('creditPayment.fields.penalties'), money(r.penaltyPortion, currency)),
        moneyField(extract('creditPayment.fields.overpayment'), money(r.overpaymentPortion, currency))
      ])
    ],
    denominations: tellerDenominations(r.denominations, currency),
    checks: checks<CreditPaymentCheck>(
      r.check === null || r.check === undefined ? [] : [r.check],
      currency,
      (check) => ({
        bank: check.bankName,
        number: check.checkNumber
      })
    )
  };
}

function cashAllocation(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<CashAllocationReceipt>(receipt);
  const currency = scope.currency(r.currencyCode);
  return {
    reference: requiredText(r.reference),
    sections: [
      section([
        keyField(extract('cashAllocation.labels.operation'), 'cashAllocation.operations.', r.operationType, [
          'SAFE_VAULT_OPENING',
          'HEAD_CASHIER_ALLOCATION',
          'OPERATIONAL_TELLER_ALLOCATION'
        ]),
        dateField(extract('cashAllocation.labels.businessDate'), r.businessDate),
        field(extract('cashAllocation.labels.office'), text(r.officeName)),
        field(extract('cashAllocation.labels.source'), text(r.source)),
        field(extract('cashAllocation.labels.destination'), text(r.destination)),
        field(extract('cashAllocation.receipt.operator'), text(r.initiatedByUsername)),
        moneyField(extract('cashAllocation.labels.totalCash'), requiredMoney(r.totalAmount, currency)),
        ...signerFields(r.signatures)
      ])
    ],
    denominations: denominations<CashAllocationDenomination>('operation', r.denominations, currency, (line) => ({
      value: line.value,
      quantity: line.quantity,
      type: line.type,
      amount: line.subtotal
    }))
  };
}

const SIGNER_ROLES: readonly string[] = [
  'CUSTODIAN',
  'DELIVERER',
  'RECEIVER'
];

/**
 * Who signed a dual-control allocation, one line per person under their role, as the allocation's own receipt shows.
 * Receipts from before dual control have no signers; an entry with an unknown role is not printed.
 */
function signerFields(signatures: unknown): ReceiptField[] {
  if (signatures === null || signatures === undefined) return [];
  if (!Array.isArray(signatures)) return malformed();
  return signatures
    .map((signer) => {
      const entry = record<{ role: unknown; displayName: unknown }>(signer);
      // The role is checked first: an entry with a role this receipt does not print is skipped whatever its name.
      const role = typeof entry.role === 'string' ? entry.role.trim() : '';
      return SIGNER_ROLES.includes(role)
        ? field(`cashAllocation.receipt.roles.${role}`, text(entry.displayName))
        : null;
    })
    .filter((entry): entry is ReceiptField => entry !== null);
}

function cashierClosing(receipt: unknown, scope: Scope): ReceiptBody {
  // `voucherTotal` is part of the backend DTO (`CashierClosingReceiptData`) but not of the screen's model.
  const r = record<CashierClosingReceipt & { voucherTotal: number | string }>(receipt);
  const currency = scope.currency(r.currencyCode);
  return {
    reference: requiredText(r.reference),
    sections: [
      section([
        dateField(extract('web1232.fields.businessDate'), r.businessDate),
        field(extract('web1232.fields.office'), text(r.officeName)),
        field(extract('web1232.fields.cashier'), text(r.cashierName)),
        field(extract('web1232.fields.authorizedBy'), text(r.authorizedByUsername)),
        moneyField(extract('web1232.fields.physicalCash'), money(r.cashTotal, currency)),
        moneyField(extract('web1232.fields.checks'), money(r.checkTotal, currency)),
        moneyField(extract('cashPickup.vouchers'), money(r.voucherTotal, currency)),
        moneyField(extract('web1232.fields.expectedBalance'), money(r.expectedAmount, currency)),
        moneyField(extract('web1232.fields.actualAmount'), requiredMoney(r.actualAmount, currency)),
        moneyField(extract('web1232.fields.difference'), money(r.difference, currency))
      ])
    ],
    denominations: tellerDenominations(r.denominations, currency),
    checks: checks<CashierCheck>(r.checks, currency, (check) => ({
      bank: check.bank,
      number: check.checkNumber,
      amount: check.amount
    }))
  };
}

function cashExchange(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<ExchangeRecord>(receipt);
  const currency = scope.currency(r.currencyCode);
  const pick = (line: Fields<ExchangeLine>) => ({
    value: line.value,
    quantity: line.quantity,
    type: line.type,
    amount: line.amount
  });
  return {
    reference: requiredText(r.receiptNumber),
    sections: [
      section([
        dateField(LABELS.businessDate, r.businessDate),
        field(extract('cashExchange.exchangeTo'), text(r.tellerName)),
        field(LABELS.operator, text(r.processedByUsername)),
        moneyField(extract('cashExchange.receivedTotal'), requiredMoney(r.receivedAmount, currency)),
        moneyField(extract('cashExchange.deliveredTotal'), requiredMoney(r.deliveredAmount, currency))
      ])
    ],
    denominations: [
      ...denominations<ExchangeLine>('received', r.receivedDenominations, currency, pick),
      ...denominations<ExchangeLine>('delivered', r.deliveredDenominations, currency, pick)
    ]
  };
}

/** The persisted purchase or sale. Dollars and national currency are separate lines and are never added up. */
function foreignCurrencyTrade(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<FxTrade>(receipt);
  const sale = r.operation === 'SALE';
  if (!sale && r.operation !== 'PURCHASE') {
    return malformed();
  }
  const usd = scope.currency(r.baseCurrency);
  const quote = scope.currency(r.quoteCurrency, record<FxTrade['rounding']>(r.rounding).decimalPlaces);
  const identification = optionalRecord<NonNullable<FxTrade['identification']>>(r.identification);
  const rate = decimal(record<FxTrade['rate']>(r.rate).appliedRate) ?? malformed();
  const legs = [
    { leg: record<FxCashLeg>(r.usdCash), currency: usd },
    { leg: record<FxCashLeg>(r.quoteCash), currency: quote }
  ];
  const tables = (kind: 'received' | 'delivered', direction: FxCashLeg['direction']) =>
    legs
      .filter(({ leg }) => leg.direction === direction)
      .flatMap(({ leg, currency }) =>
        denominations<FxCashLine>(kind, leg.denominations, currency, (line) => ({
          value: line.value,
          quantity: line.quantity,
          type: line.type,
          amount: line.amount
        }))
      );
  return {
    reference: requiredText(r.folio),
    referenceLabel: extract('fx.trade.folio'),
    status: text(r.status),
    sections: [
      section([
        field(extract('fx.trade.institution'), text(r.institution)),
        field(extract('fx.branch'), text(record<FxTrade['cashier']>(r.cashier).officeName)),
        field(LABELS.cashier, cashierLabel(r.cashier)),
        dateField(LABELS.businessDate, r.businessDate),
        field(LABELS.customer, customerName(record<FxTrade['customer']>(r.customer).displayName)),
        field(extract('withdrawal.identificationType'), text(identification.type)),
        // Already masked by the backend.
        field(extract('withdrawal.identificationReference'), text(identification.maskedReference)),
        field(extract('fx.reference'), text(r.reference)),
        field(LABELS.operator, text(r.operatorName))
      ]),
      section([
        moneyField(extract('fx.usdAmount'), requiredMoney(r.usdAmount, usd)),
        { label: extract('fx.trade.appliedRate'), rate },
        moneyField(
          sale ? extract('fx.trade.totalToCharge') : extract('fx.trade.totalToPay'),
          requiredMoney(r.quoteAmount, quote)
        )
      ])
    ],
    denominations: [
      ...tables('received', 'INFLOW'),
      ...tables('delivered', 'OUTFLOW')
    ]
  };
}

function cashTransfer(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<CashTransferRecord>(receipt);
  const currencies = requiredList(r.currencies).map((entry) => {
    const line = record<TransferCurrency>(entry);
    return { line, currency: scope.currency(line.currencyCode, line.decimalPlaces) };
  });
  return {
    reference: requiredText(r.reference),
    sections: [
      section([
        dateField(extract('cashTellerTransfer.businessDate'), r.businessDate),
        field(extract('cashTellerTransfer.source'), cashierLabel(r.source)),
        field(extract('cashTellerTransfer.destination'), cashierLabel(r.destination)),
        field(extract('accountTransfer.operator'), text(r.createdByUsername))
      ]),
      // One section per currency: totals are never combined across currencies.
      ...currencies.map(({ line, currency }) =>
        section([moneyField(extract('cashTellerTransfer.total'), requiredMoney(line.total, currency))], currency.code)
      )
    ],
    denominations: currencies.flatMap(({ line, currency }) =>
      denominations<TransferDenomination>('operation', line.denominations, currency, (item) => ({
        value: item.denominationValue,
        quantity: item.quantity,
        type: item.denominationType,
        amount: item.amount
      }))
    )
  };
}

function cashDrawerPickup(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<PickupRecord>(receipt);
  const currencies = requiredList(r.currencies).map((entry) => {
    const line = record<PickupCurrency>(entry);
    return { line, currency: scope.currency(line.currencyCode) };
  });
  return {
    reference: requiredText(r.reference),
    sections: [
      section([
        dateField(extract('cashPickup.businessDate'), r.businessDate),
        field(LABELS.office, text(r.officeName)),
        field(extract('cashPickup.source'), text(r.sourceName)),
        field(extract('cashPickup.destination'), text(r.destinationName)),
        field(extract('cashPickup.authorizedBy'), text(r.authorizedByUsername))
      ]),
      ...currencies.map(({ line, currency }) =>
        section(
          [
            moneyField(extract('cashPickup.totalCash'), money(line.cash, currency)),
            moneyField(extract('cashPickup.totalChecks'), money(line.checks, currency)),
            moneyField(extract('cashPickup.vouchers'), money(line.vouchers, currency)),
            moneyField(extract('cashPickup.total'), requiredMoney(line.totalToCollect, currency))
          ],
          currency.code
        )
      )
    ],
    denominations: currencies.flatMap(({ line, currency }) =>
      denominations<ExchangeLine>('operation', line.cashDenominations, currency, (item) => ({
        value: item.value,
        quantity: item.quantity,
        type: item.type,
        amount: item.amount
      }))
    ),
    checks: currencies.flatMap(({ line, currency }) =>
      checks<PickupCheck>(line.selectedChecks, currency, (check) => ({
        bank: check.bank,
        number: check.reference,
        amount: check.amount
      }))
    )
  };
}

function withdrawal(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<WithdrawalRecord>(receipt);
  const customer = optionalRecord<WithdrawalCustomer>(r.customer);
  const account = optionalRecord<WithdrawalAccount>(r.account);
  const recipient = optionalRecord<WithdrawalRecord['recipient']>(r.recipient);
  const currency = scope.currency(r.currencyCode, account.decimalPlaces);
  return {
    reference: requiredText(r.reference),
    sections: [
      section([
        field(extract('withdrawal.customer'), customerName(customer.displayName)),
        field(extract('accountTransfer.accountNumber'), accountLabel(account.accountNumber, account.productName)),
        keyField(extract('withdrawal.method'), 'cashInventory.types.', r.method, [
          'CASH',
          'CHECK'
        ]),
        dateField(extract('accountTransfer.businessDate'), r.businessDate),
        field(extract('withdrawal.identificationType'), text(recipient.identificationType)),
        // Already masked by the backend, as on the original withdrawal receipt.
        field(extract('withdrawal.identificationReference'), text(recipient.maskedReference)),
        field(extract('accountTransfer.operator'), text(r.operatorName)),
        moneyField(extract('withdrawal.amount'), requiredMoney(r.amount, currency)),
        moneyField(extract('withdrawal.accountDebit'), money(r.accountDebit, currency)),
        moneyField(extract('withdrawal.physicalOutflow'), money(r.physicalCashOutflow, currency))
      ])
    ],
    denominations: denominations<WithdrawalRecord['denominations'][number]>(
      'operation',
      r.denominations,
      currency,
      (line) => ({
        value: line.denominationValue,
        quantity: line.quantity,
        type: line.denominationType,
        amount: line.lineAmount
      })
    )
  };
}

function accountTransfer(receipt: unknown, scope: Scope): ReceiptBody {
  const r = record<TransferReceipt>(receipt);
  const source = optionalRecord<TransferAccount>(r.source);
  const destination = optionalRecord<TransferAccount>(r.destination);
  const orderingClient = optionalRecord<TransferClient>(r.orderingClient);
  const currency = scope.currency(r.currencyCode, source.decimalPlaces);
  return {
    reference: requiredText(r.reference),
    status: text(r.status),
    sections: [
      section([
        keyField(extract('accountTransfer.operation'), 'accountTransfer.', r.operationType, [
          'BETWEEN_MY_ACCOUNTS',
          'TO_THIRD_PARTY'
        ]),
        dateField(extract('accountTransfer.businessDate'), r.businessDate),
        // The ordering customer's name only; client numbers and the beneficiary's identity are not printed.
        field(extract('accountTransfer.orderingClient'), customerName(orderingClient.displayName)),
        field(extract('accountTransfer.source'), accountLabel(source.accountNo, source.productName)),
        field(extract('accountTransfer.beneficiary'), accountLabel(destination.accountNo, destination.productName)),
        field(extract('accountTransfer.operator'), text(r.operatorName)),
        moneyField(extract('accountTransfer.amount'), requiredMoney(r.amount, currency))
      ])
    ]
  };
}

/* ---------- validation helpers ---------- */

class MalformedReceipt extends Error {}

function malformed(): never {
  throw new MalformedReceipt('Malformed receipt payload');
}

function record<T>(value: unknown): Fields<T> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields<T>) : malformed();
}

function optionalRecord<T>(value: unknown): Fields<T> {
  return value === null || value === undefined ? {} : record<T>(value);
}

function list(value: unknown): unknown[] {
  if (value === null || value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : malformed();
}

function requiredList(value: unknown): unknown[] {
  const items = list(value);
  return items.length ? items : malformed();
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === 'string' ? value.trim() || null : malformed();
}

function customerName(value: unknown): string | null {
  return environment.complianceHideClientData ? null : text(value);
}

function requiredText(value: unknown): string {
  return text(value) ?? malformed();
}

function requiredCurrency(value: unknown): string {
  const code = requiredText(value).toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : malformed();
}

function decimalPlaces(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 20 ? value : null;
}

/** An absent value stays absent (it is not shown as zero); a present value that is not a decimal is malformed. */
function decimal(value: unknown): Decimal | null {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === 'number' || typeof value === 'string' ? (toDecimal(value) ?? malformed()) : malformed();
}

function money(value: unknown, currency: Currency): ReceiptMoney | null {
  const amount = decimal(value);
  return amount ? { amount, currencyCode: currency.code, decimalPlaces: currency.places } : null;
}

function requiredMoney(value: unknown, currency: Currency): ReceiptMoney {
  return money(value, currency) ?? malformed();
}

function quantity(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : malformed();
}

function dateField(label: string, value: unknown): ReceiptField | null {
  if (value === null || value === undefined) {
    return null;
  }
  // LocalDate may be serialized as an ISO date or a Jackson [year, month, day] array.
  const date =
    Array.isArray(value) && value.length === 3 && value.every((part) => Number.isSafeInteger(part) && part > 0)
      ? value.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-')
      : value;
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const parsed = new Date(date);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)) {
      return { label, date };
    }
  }
  return malformed();
}

function instant(value: string | null | undefined): string | null {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
}

/** Only the last four characters of an account number are printed, as elsewhere in the web app. */
function maskAccount(value: unknown): string | null {
  const account = text(value);
  return account ? (account.length > 4 ? `•••• ${account.slice(-4)}` : '••••') : null;
}

function accountLabel(accountNumber: unknown, productName: unknown): string | null {
  return (
    [
      maskAccount(accountNumber),
      text(productName)
    ]
      .filter(Boolean)
      .join(' · ') || null
  );
}

function cashierLabel(value: unknown): string | null {
  const cashier = optionalRecord<ClosingCashier>(value);
  return (
    [
      text(cashier.cashierName),
      text(cashier.tellerName)
    ]
      .filter(Boolean)
      .join(' · ') || null
  );
}

function field(label: string, value: string | null): ReceiptField | null {
  return value ? { label, text: value } : null;
}

/** Translates an allowlisted code through an existing key; an unknown code is not printed. */
function keyField(label: string, prefix: string, value: unknown, allowed: readonly string[]): ReceiptField | null {
  const code = text(value);
  return code && allowed.includes(code) ? { label, valueKey: prefix + code } : null;
}

function moneyField(label: string, value: ReceiptMoney | null): ReceiptField | null {
  return value ? { label, money: value } : null;
}

function section(fields: (ReceiptField | null)[], heading?: string): ReceiptSection {
  return { ...(heading ? { heading } : {}), fields: fields.filter((entry): entry is ReceiptField => entry !== null) };
}

interface PickedLine {
  value: unknown;
  quantity: unknown;
  type?: unknown;
  amount?: unknown;
}

/** Persisted denomination lines only. A missing breakdown yields no table; nothing is inferred from totals. */
function denominations<T>(
  kind: DenominationKind,
  lines: unknown,
  currency: Currency,
  pick: (line: Fields<T>) => PickedLine
): ReceiptDenominationTable[] {
  const mapped = list(lines).map((entry): ReceiptDenominationLine => {
    const line = pick(record<T>(entry));
    return {
      value: decimal(line.value) ?? malformed(),
      quantity: quantity(line.quantity),
      amount: decimal(line.amount),
      typeKey: denominationTypeKey(text(line.type))
    };
  });
  return mapped.length ? [denominationTable(kind, mapped, currency)] : [];
}

function denominationTable(
  kind: DenominationKind,
  lines: ReceiptDenominationLine[],
  currency: Currency
): ReceiptDenominationTable {
  return {
    heading: DENOMINATION_HEADINGS[kind],
    kind,
    currencyCode: currency.code,
    decimalPlaces: currency.places,
    lines: [...lines].sort((left, right) => compareDecimal(right.value, left.value)),
    hasTypes: lines.some((line) => line.typeKey !== null),
    hasAmounts: lines.some((line) => line.amount !== null)
  };
}

/**
 * Adds the denominations the teller did not use to a receipt that left them out. The receipt's own lines always stay,
 * and nothing is added unless the history records exactly the same cash.
 */
function completeTable(
  table: ReceiptDenominationTable,
  breakdown: TransactionHistoryDenominations | undefined
): ReceiptDenominationTable {
  const recorded = breakdown
    ? historyLines(denominationRows(breakdown, table.kind).filter((line) => line.currencyCode === table.currencyCode))
    : [];
  const used = (lines: ReceiptDenominationLine[]) => lines.filter((line) => line.quantity > 0);
  const twin = (line: ReceiptDenominationLine, lines: ReceiptDenominationLine[]) =>
    lines.find((other) => compareDecimal(other.value, line.value) === 0);
  const agrees =
    used(recorded).length === used(table.lines).length &&
    used(table.lines).every((line) => twin(line, recorded)?.quantity === line.quantity);
  if (!agrees) {
    return table;
  }
  return denominationTable(
    table.kind,
    [
      ...table.lines.map((line) => ({
        ...line,
        amount: line.amount ?? twin(line, recorded)?.amount ?? null,
        typeKey: line.typeKey ?? twin(line, recorded)?.typeKey ?? null
      })),
      ...recorded.filter((line) => !twin(line, table.lines))
    ],
    { code: table.currencyCode, places: table.decimalPlaces }
  );
}

function summaryTables(
  breakdown: TransactionHistoryDenominations,
  kind: DenominationKind,
  currency: Currency | null,
  context?: TransactionHistoryContext
): ReceiptDenominationTable[] {
  const rows = denominationRows(breakdown, kind);
  return [...new Set(rows.map((row) => row.currencyCode))].map((code) =>
    denominationTable(kind, historyLines(rows.filter((row) => row.currencyCode === code)), {
      code,
      places:
        code === currency?.code
          ? currency.places
          : decimalPlaces(context?.currencies.find((candidate) => candidate.code === code)?.decimalPlaces)
    })
  );
}

function historyLines(rows: TransactionHistoryDenominationLine[]): ReceiptDenominationLine[] {
  return rows.flatMap((row) => {
    const value = toDecimal(row.denominationValue);
    return value
      ? [
          {
            value,
            quantity: row.quantity,
            amount: toDecimal(row.amount),
            typeKey: denominationTypeKey(row.denominationType)
          }
        ]
      : [];
  });
}

function tellerDenominations(lines: unknown, currency: Currency): ReceiptDenominationTable[] {
  return denominations<CashDenomination>('operation', lines, currency, (line) => ({
    value: line.value,
    quantity: line.quantity
  }));
}

function checks<T>(
  lines: unknown,
  currency: Currency,
  pick: (line: Fields<T>) => { bank: unknown; number: unknown; amount?: unknown }
): ReceiptCheckLine[] {
  return list(lines).map((entry) => {
    const line = pick(record<T>(entry));
    return { bank: text(line.bank), number: text(line.number), amount: money(line.amount, currency) };
  });
}
