/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from '@jest/globals';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { environment } from 'environments/environment';

import { parseTransferResponse } from '../account-transfers/account-transfer.service';
import { decimalToString } from '../workspace/teller-decimal';
import {
  RECEIPT_ERRORS,
  RECEIPT_SOURCE_TYPES,
  ReceiptDocument,
  ReceiptField,
  ReceiptSourceType,
  buildReceiptDocument,
  buildSummaryDocument,
  receiptErrorKey,
  receiptProblemKey
} from './transaction-history-receipt';
import {
  TransactionHistoryContext,
  TransactionHistoryDenominations,
  TransactionHistoryDetail,
  TransactionHistoryReceipt
} from './transaction-history.models';

/** Synthetic fixtures shaped like the Savings Plugin receipt DTOs, parsed the way the service parses them. */
const context: TransactionHistoryContext = {
  tellers: [],
  currencies: [],
  statuses: [{ code: 'COMPLETED', label: 'Completed' }],
  types: [],
  operations: [{ code: 'ACCOUNT_TRANSFER', label: 'Account Transfer' }],
  concepts: [{ code: 'TO_THIRD_PARTY', label: 'To Third Parties' }]
};

function detailFor(
  historyId: string,
  currencyCode = 'MXN',
  decimalPlaces: number | null = 2
): TransactionHistoryDetail {
  return {
    historyId,
    transactionDate: '2026-12-04T15:30:00Z',
    client: { id: 41, displayName: 'Ana Synthetic', identification: 'SYN-ID-998877' },
    operation: 'ACCOUNT_TRANSFER',
    concept: 'TO_THIRD_PARTY',
    reference: 'REF',
    teller: { id: 31, tellerId: 2, code: 'T-2', name: 'Window 2', officeId: 1, officeName: 'Synthetic Branch' },
    status: 'COMPLETED',
    currencyCode,
    decimalPlaces,
    cashReceived: null,
    checksReceived: null,
    change: null,
    adjustment: null,
    total: null,
    cancellation: null,
    receiptSupported: true
  };
}

function response(sourceType: string, sourceId: number, json: string): TransactionHistoryReceipt {
  return parseTransferResponse<TransactionHistoryReceipt>(
    `{"historyId":"${sourceType}:${sourceId}","sourceType":"${sourceType}","sourceId":${sourceId},"receipt":${json}}`
  );
}

function build(sourceType: string, json: string, detail?: TransactionHistoryDetail): ReceiptDocument {
  const result = buildReceiptDocument(response(sourceType, 9, json), detail ?? detailFor(`${sourceType}:9`), context);
  if (!('document' in result)) {
    throw new Error(`Expected a document, got ${result.problem}`);
  }
  return result.document;
}

function fields(document: ReceiptDocument): ReceiptField[] {
  return document.sections.flatMap((section) => section.fields);
}

function fieldBy(document: ReceiptDocument, label: string): ReceiptField | undefined {
  return fields(document).find((entry) => entry.label === label);
}

function amountOf(document: ReceiptDocument, label: string): string | undefined {
  const money = fieldBy(document, label)?.money;
  return money ? `${decimalToString(money.amount)} ${money.currencyCode}` : undefined;
}

/** Every printable value, so privacy assertions cover the whole document. */
function printable(document: ReceiptDocument): string {
  return JSON.stringify(document, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
}

const ACCOUNT_TRANSFER = `{
  "transferId": 7001, "transferDetailId": 7002, "reference": "TRF-SYN-0001", "businessDate": "2026-12-04",
  "completedAt": "2026-12-04T15:30:00Z", "status": "COMPLETED", "operationType": "TO_THIRD_PARTY",
  "orderingClient": { "clientId": 41, "clientNumber": "CL-000041", "displayName": "Ana Synthetic", "clientType": null,
    "status": "ACTIVE", "officeId": 1, "officeName": "Synthetic Branch", "active": true },
  "beneficiaryClient": { "clientId": 42, "clientNumber": "CL-000042", "displayName": "Bruno Beneficiary",
    "clientType": null, "status": "ACTIVE", "officeId": 1, "officeName": "Synthetic Branch", "active": true },
  "source": { "accountId": 501, "accountNo": "000000123401", "accountType": "SAVINGS", "owner": { "clientId": 41,
    "clientNumber": "CL-000041", "displayName": "Ana Synthetic" }, "productId": 3, "productName": "Synthetic Savings",
    "currencyCode": "MXN", "decimalPlaces": 2, "status": "ACTIVE", "withdrawableBalance": 98765.43,
    "canDebit": true, "canCredit": true },
  "destination": { "accountId": 502, "accountNo": "000000567802", "accountType": "LOAN", "owner": { "clientId": 42,
    "clientNumber": "CL-000042", "displayName": "Bruno Beneficiary" }, "productId": 4, "productName": "Synthetic Loan",
    "currencyCode": "MXN", "decimalPlaces": 2, "status": "ACTIVE", "withdrawableBalance": null,
    "canDebit": false, "canCredit": true },
  "amount": 1234567890123.45, "currencyCode": "MXN", "sourceTransactionId": 9101, "destinationTransactionId": 9102,
  "operatorId": 17, "operatorName": "synthetic.operator", "tellerId": 2, "cashierId": 31
}`;

const DENOMINATIONS = '[{ "denominationId": "MXN-500", "value": 500.00, "quantity": 2 }]';

/** Minimal valid payload of each source type, with the reference and the amount every receipt must carry. */
const SOURCES: Record<ReceiptSourceType, { json: string; reference: string; label: string; amount: string }> = {
  SAVINGS_DEPOSIT: {
    json: `{ "receiptNumber": "DEP-1", "status": "COMPLETED", "customerName": "Ana Synthetic",
      "savingsAccountNo": "000000123401", "savingsProductName": "Synthetic Savings", "fundingType": "CHECK",
      "amount": 1500.50, "currencyCode": "MXN", "resultingBalance": 50000.00, "operatorName": "synthetic.operator",
      "officeName": "Synthetic Branch", "denominations": [], "checks": [{ "checkType": "OWN", "bank": "Synthetic Bank",
      "checkNumber": "CHK-77", "amount": 1500.50, "accountNumber": "99887766", "routingCode": "021000021" }] }`,
    reference: 'DEP-1',
    label: 'labels.inputs.Amount',
    amount: '1500.50 MXN'
  },
  SAVINGS_OPENING: {
    json: `{ "receiptNumber": "OPN-1", "customerName": "Ana Synthetic", "savingsAccountNo": "000000123401",
      "savingsProductName": "Synthetic Savings", "fundingType": "CASH", "amount": 200.00, "currencyCode": "mxn",
      "denominations": ${DENOMINATIONS}, "check": null }`,
    reference: 'OPN-1',
    label: 'labels.inputs.Amount',
    amount: '200.00 MXN'
  },
  RETURNED_CHECK_PAYMENT: {
    json: `{ "receiptNumber": "RCP-1", "checkNumber": "CHK-12", "customerName": "Ana Synthetic", "checkAmount": 750.00,
      "cashReceived": 800.00, "changeAmount": 50.00, "currencyCode": "MXN", "denominations": ${DENOMINATIONS} }`,
    reference: 'RCP-1',
    label: 'labels.inputs.Check Amount',
    amount: '750.00 MXN'
  },
  SERVICE_PAYMENT: {
    json: `{ "receiptNumber": "SP-1", "businessDate": "2026-12-04", "payerName": "Ana Synthetic",
      "clientAccountNo": "000000123401", "serviceCode": "WTR", "serviceName": "Synthetic Water",
      "serviceReference": "WTR-555", "baseAmount": 100.00, "commission": null, "commissionVat": null,
      "totalPaid": 100.00, "amountReceived": 100.00, "change": 0, "currencyCode": "MXN", "denominations": [] }`,
    reference: 'SP-1',
    label: 'labels.inputs.Total Paid',
    amount: '100.00 MXN'
  },
  CREDIT_PAYMENT: {
    json: `{ "receiptNumber": "CP-1", "paymentMethod": "CASH", "clientName": "Ana Synthetic",
      "loanAccountNo": "000000567802", "amount": 300.00, "tenderAmount": 500.00, "changeAmount": 200.00,
      "currencyCode": "MXN", "principalPortion": 250.00, "interestPortion": 50.00, "feePortion": null,
      "businessDate": "2026-12-04", "denominations": ${DENOMINATIONS}, "check": null }`,
    reference: 'CP-1',
    label: 'creditPayment.fields.paymentAmount',
    amount: '300.00 MXN'
  },
  CASH_ALLOCATION: {
    json: `{ "reference": "ALLOC-1", "operationType": "HEAD_CASHIER_ALLOCATION", "businessDate": "2026-12-04",
      "officeName": "Synthetic Branch", "initiatedByUsername": "synthetic.head", "source": "Synthetic Vault",
      "destination": "Window 2", "currencyCode": "MXN", "totalAmount": 15000.00, "sourceBalanceBefore": 80000.00,
      "denominations": [{ "identifier": "MXN-500", "type": "BANKNOTE", "value": 500.00, "quantity": 30,
      "subtotal": 15000.00 }], "signatures": [{ "role": "DELIVERER", "userId": 7, "displayName": "Synthetic Head",
      "signedOnUtc": "2026-12-04T15:29:00Z" }, { "role": "RECEIVER", "userId": 9, "displayName": "Synthetic Window",
      "signedOnUtc": "2026-12-04T15:28:00Z" }] }`,
    reference: 'ALLOC-1',
    label: 'cashAllocation.labels.totalCash',
    amount: '15000.00 MXN'
  },
  CASHIER_CLOSING: {
    json: `{ "reference": "CLS-1", "businessDate": "2026-12-04", "officeName": "Synthetic Branch",
      "cashierName": "Synthetic Cashier", "currencyCode": "MXN", "cashTotal": 900.00, "checkTotal": 100.00,
      "expectedAmount": 1000.00, "actualAmount": 1000.00, "difference": 0.00, "differenceType": "BALANCED",
      "authorizedByUsername": "synthetic.head", "denominations": [], "checks": [{ "id": 5, "bank": "Synthetic Bank",
      "checkNumber": "CHK-90", "amount": 100.00 }], "voucherTotal": 0 }`,
    reference: 'CLS-1',
    label: 'web1232.fields.actualAmount',
    amount: '1000.00 MXN'
  },
  CASH_EXCHANGE: {
    json: `{ "receiptNumber": "EXC-1", "businessDate": [2026, 12, 4], "tellerName": "Window 3", "currencyCode": "MXN",
      "receivedAmount": 1000.00, "deliveredAmount": 1000.00, "processedByUsername": "synthetic.operator",
      "receivedDenominations": [{ "denominationId": "MXN-1000", "type": "BANKNOTE", "value": 1000.00, "quantity": 1,
      "amount": 1000.00 }], "deliveredDenominations": [{ "denominationId": "MXN-10", "type": "COIN", "value": 10.00,
      "quantity": 100, "amount": 1000.00 }] }`,
    reference: 'EXC-1',
    label: 'cashExchange.receivedTotal',
    amount: '1000.00 MXN'
  },
  CASH_TRANSFER: {
    json: `{ "reference": "CTT-1", "operation": "CASH_TRANSFER", "businessDate": "2026-12-04",
      "source": { "cashierId": 31, "cashierName": "Synthetic Cashier", "tellerName": "Window 2" },
      "destination": { "cashierId": 32, "cashierName": "Other Cashier", "tellerName": "Window 3" },
      "createdByUsername": "synthetic.operator", "balanced": true,
      "currencies": [
        { "currencyCode": "MXN", "decimalPlaces": 2, "total": 1500.00, "denominations": [{ "denominationId": "MXN-500",
          "denominationType": "BANKNOTE", "denominationValue": 500.00, "quantity": 3, "amount": 1500.00 }] },
        { "currencyCode": "USD", "decimalPlaces": 2, "total": 20.00, "denominations": [{ "denominationId": "USD-20",
          "denominationType": "BANKNOTE", "denominationValue": 20.00, "quantity": 1, "amount": 20.00 }] }
      ] }`,
    reference: 'CTT-1',
    label: 'cashTellerTransfer.total',
    amount: '1500.00 MXN'
  },
  CASH_DRAWER_PICKUP: {
    json: `{ "reference": "PCK-1", "businessDate": "2026-12-04", "officeName": "Synthetic Branch",
      "sourceName": "Window 2", "destinationName": "Head Teller", "authorizedByUsername": "synthetic.head",
      "currencies": [{ "currencyCode": "MXN", "cash": 2000.00, "checks": 500.00, "vouchers": 0, "totalToCollect": 2500.00,
        "cashDenominations": [{ "denominationId": "MXN-1000", "type": "BANKNOTE", "value": 1000.00, "quantity": 2,
        "amount": 2000.00 }], "selectedChecks": [{ "source": "DEPOSIT", "id": 4, "date": "2026-12-04",
        "bank": "Synthetic Bank", "reference": "CHK-55", "client": "Ana Synthetic", "currencyCode": "MXN",
        "amount": 500.00, "status": "PENDING" }] }] }`,
    reference: 'PCK-1',
    label: 'cashPickup.total',
    amount: '2500.00 MXN'
  },
  SAVINGS_WITHDRAWAL: {
    json: `{ "id": 88, "reference": "WDL-1", "status": "COMPLETED", "businessDate": "2026-12-04",
      "customer": { "clientId": 41, "clientNumber": "CL-000041", "displayName": "Ana Synthetic" },
      "account": { "accountId": 501, "accountNumber": "000000123401", "productName": "Synthetic Savings",
        "currencyCode": "MXN", "decimalPlaces": 2, "availableAmount": 98765.43 },
      "operatorName": "synthetic.operator", "method": "CASH", "amount": 400.00, "currencyCode": "MXN",
      "denominations": [{ "denominationId": "MXN-200", "currencyCode": "MXN", "denominationType": "BANKNOTE",
        "denominationValue": 200.00, "quantity": 2, "lineAmount": 400.00 }],
      "recipient": { "identifierId": 3, "identificationTypeId": 1, "identificationType": "Passport",
        "maskedReference": "****4321" }, "accountDebit": 400.00, "physicalCashOutflow": 400.00 }`,
    reference: 'WDL-1',
    label: 'withdrawal.amount',
    amount: '400.00 MXN'
  },
  ACCOUNT_TRANSFER: {
    json: ACCOUNT_TRANSFER,
    reference: 'TRF-SYN-0001',
    label: 'accountTransfer.amount',
    amount: '1234567890123.45 MXN'
  },
  FX_TRANSACTION: {
    json: `{ "id": 9, "folio": "V-000001", "operation": "SALE", "status": "COMPLETED",
      "institution": "Synthetic Institution", "operatorName": "synthetic.operator", "businessDate": "2026-12-04",
      "customer": { "id": 41, "number": "CL-000041", "displayName": "Ana Synthetic", "officeId": 1, "active": true },
      "cashier": { "cashierId": 31, "cashierName": "Synthetic Cashier", "tellerName": "Window 2",
      "officeName": "Synthetic Branch" }, "rate": { "rateId": 7, "version": 4, "appliedRate": 18.6000 },
      "baseCurrency": "USD", "usdAmount": 350.00, "quoteCurrency": "MXN", "quoteAmount": 6510.00,
      "rounding": { "exactAmount": 6510.000000, "decimalPlaces": 2, "mode": "HALF_UP" },
      "usdCash": { "currencyCode": "USD", "direction": "OUTFLOW", "denominationTotal": 350.00, "denominations": [
        { "id": "USD-50", "currencyCode": "USD", "type": "BANKNOTE", "value": 50.00, "quantity": 7, "amount": 350.00 }
      ] },
      "quoteCash": { "currencyCode": "MXN", "direction": "INFLOW", "denominationTotal": 6510.00, "denominations": [
        { "id": "MXN-500", "currencyCode": "MXN", "type": "BANKNOTE", "value": 500.00, "quantity": 13, "amount": 6500.00 },
        { "id": "MXN-10", "currencyCode": "MXN", "type": "COIN", "value": 10.00, "quantity": 1, "amount": 10.00 }
      ] } }`,
    reference: 'V-000001',
    label: 'fx.usdAmount',
    amount: '350.00 USD'
  }
};

describe('buildReceiptDocument', () => {
  describe('account transfer (the reported receipt)', () => {
    const document = build('ACCOUNT_TRANSFER', ACCOUNT_TRANSFER);

    it('prints the transfer reference, record summary and transfer details', () => {
      expect(document.reference).toBe('TRF-SYN-0001');
      expect(document.transactionDate).toBe('2026-12-04T15:30:00Z');
      expect(document.sections[0].fields).toEqual([
        { label: 'transactionHistory.fields.status', valueKey: 'creditPayment.status.COMPLETED' },
        { label: 'transactionHistory.fields.teller', text: 'T-2 - Window 2' }
      ]);
      expect(fieldBy(document, 'accountTransfer.operation')?.valueKey).toBe('accountTransfer.TO_THIRD_PARTY');
      expect(fieldBy(document, 'accountTransfer.businessDate')?.date).toBe('2026-12-04');
      expect(fieldBy(document, 'accountTransfer.orderingClient')?.text).toBe('Ana Synthetic');
      expect(fieldBy(document, 'accountTransfer.source')?.text).toBe('•••• 3401 · Synthetic Savings');
      expect(fieldBy(document, 'accountTransfer.beneficiary')?.text).toBe('•••• 7802 · Synthetic Loan');
      expect(fieldBy(document, 'accountTransfer.operator')?.text).toBe('synthetic.operator');
    });

    it('keeps the exact transfer amount, currency and decimal places', () => {
      expect(amountOf(document, 'accountTransfer.amount')).toBe('1234567890123.45 MXN');
      expect(fieldBy(document, 'accountTransfer.amount')?.money?.decimalPlaces).toBe(2);
    });

    it('omits the ordering customer name when client data masking is enabled', () => {
      const original = environment.complianceHideClientData;
      environment.complianceHideClientData = true;
      try {
        const masked = build('ACCOUNT_TRANSFER', ACCOUNT_TRANSFER);
        expect(fieldBy(masked, 'accountTransfer.orderingClient')).toBeUndefined();
        expect(masked.reference).toBe('TRF-SYN-0001');
      } finally {
        environment.complianceHideClientData = original;
      }
    });

    it('never prints client numbers, full account numbers, balances, the beneficiary or internal ids', () => {
      const text = printable(document);
      for (const hidden of [
        'CL-000041',
        'CL-000042',
        '000000123401',
        '000000567802',
        '98765.43',
        'Bruno Beneficiary',
        'SYN-ID-998877',
        '7001',
        '7002',
        '9101',
        '9102',
        'withdrawableBalance',
        'orderingClient":{'
      ]) {
        expect(text).not.toContain(hidden);
      }
    });
  });

  it.each(RECEIPT_SOURCE_TYPES.map((sourceType) => [sourceType]))(
    'builds a structured %s receipt from its allowlisted fields',
    (sourceType) => {
      const fixture = SOURCES[sourceType];
      const document = build(sourceType, fixture.json);

      expect(document.sourceType).toBe(sourceType);
      expect(document.reference).toBe(fixture.reference);
      expect(amountOf(document, fixture.label)).toBe(fixture.amount);
      for (const entry of fields(document)) {
        expect(entry.text ?? entry.date ?? entry.valueKey ?? entry.money ?? entry.rate).toBeTruthy();
        expect(entry.text ?? '').not.toMatch(/[{}[\]]|\[object/);
      }
    }
  );

  it('omits fields the payload leaves out instead of printing zero, and keeps an explicit zero', () => {
    const document = build('SERVICE_PAYMENT', SOURCES.SERVICE_PAYMENT.json);

    expect(fieldBy(document, 'servicePayment.inputs.commission')).toBeUndefined();
    expect(fieldBy(document, 'servicePayment.inputs.commissionVat')).toBeUndefined();
    expect(amountOf(document, 'labels.inputs.Change to Give')).toBe('0 MXN');
    expect(fieldBy(document, 'labels.inputs.Office')).toBeUndefined();
  });

  it('keeps each currency of a multi-currency transfer separate, with no combined total', () => {
    const document = build('CASH_TRANSFER', SOURCES.CASH_TRANSFER.json);
    const perCurrency = document.sections.filter((section) => section.heading);

    expect(perCurrency.map((section) => section.heading)).toEqual([
      'MXN',
      'USD'
    ]);
    expect(
      perCurrency.map((section) => amountOf({ ...document, sections: [section] }, 'cashTellerTransfer.total'))
    ).toEqual([
      '1500.00 MXN',
      '20.00 USD'
    ]);
    expect(document.denominations.map((table) => table.currencyCode)).toEqual([
      'MXN',
      'USD'
    ]);
  });

  it('prints persisted denominations only, without deriving line amounts', () => {
    const opening = build('SAVINGS_OPENING', SOURCES.SAVINGS_OPENING.json);
    expect(opening.denominations).toHaveLength(1);
    expect(opening.denominations[0]).toEqual(
      expect.objectContaining({ currencyCode: 'MXN', hasAmounts: false, hasTypes: false })
    );
    expect(opening.denominations[0].lines[0]).toEqual(
      expect.objectContaining({ quantity: 2, amount: null, typeKey: null })
    );
    expect(decimalToString(opening.denominations[0].lines[0].value)).toBe('500.00');

    expect(build('SAVINGS_DEPOSIT', SOURCES.SAVINGS_DEPOSIT.json).denominations).toEqual([]);
    expect(build('SERVICE_PAYMENT', SOURCES.SERVICE_PAYMENT.json).denominations).toEqual([]);

    const exchange = build('CASH_EXCHANGE', SOURCES.CASH_EXCHANGE.json);
    expect(exchange.denominations.map((table) => table.heading)).toEqual([
      'cashExchange.received',
      'cashExchange.delivered'
    ]);
    expect(exchange.denominations[1].lines[0].typeKey).toBe('transactionHistory.denominationTypes.COIN');
  });

  it('prints a foreign currency trade with both currencies apart, its rate and its own folio label', () => {
    const document = build('FX_TRANSACTION', SOURCES.FX_TRANSACTION.json);
    expect(document.referenceLabel).toBe('fx.trade.folio');
    expect(amountOf(document, 'fx.trade.totalToCharge')).toBe('6510.00 MXN');
    expect(decimalToString(fieldBy(document, 'fx.trade.appliedRate')!.rate!)).toBe('18.6000');
    expect(fieldBy(document, 'labels.inputs.Cashier')?.text).toBe('Synthetic Cashier · Window 2');
    expect(
      document.denominations.map(({ kind, currencyCode, lines }) => [
        kind,
        currencyCode,
        lines.length
      ])
    ).toEqual([
      [
        'received',
        'MXN',
        2
      ],
      [
        'delivered',
        'USD',
        1
      ]
    ]);
    // A history reprint is labelled as one; only the workflow that issued the receipt prints the original.
    expect(document.original).toBeUndefined();
  });

  it('prints check identification without account or routing numbers', () => {
    const deposit = build('SAVINGS_DEPOSIT', SOURCES.SAVINGS_DEPOSIT.json);

    expect(deposit.checks).toHaveLength(1);
    expect(deposit.checks[0]).toEqual(expect.objectContaining({ bank: 'Synthetic Bank', number: 'CHK-77' }));
    expect(printable(deposit)).not.toContain('99887766');
    expect(printable(deposit)).not.toContain('021000021');
    expect(printable(deposit)).not.toContain('50000');
    expect(fieldBy(deposit, 'labels.inputs.Payment Method')?.valueKey).toBe('cashInventory.types.CHECK');
  });

  it('normalizes a [year, month, day] business date and an upper-cases the currency code', () => {
    expect(fieldBy(build('CASH_EXCHANGE', SOURCES.CASH_EXCHANGE.json), 'labels.inputs.Business Date')?.date).toBe(
      '2026-12-04'
    );
    expect(amountOf(build('SAVINGS_OPENING', SOURCES.SAVINGS_OPENING.json), 'labels.inputs.Amount')).toBe('200.00 MXN');
  });

  it('uses the history record precision for its own currency and leaves others to the currency default', () => {
    const own = build('SERVICE_PAYMENT', SOURCES.SERVICE_PAYMENT.json, detailFor('SERVICE_PAYMENT:9', 'MXN', 3));
    const other = build('SERVICE_PAYMENT', SOURCES.SERVICE_PAYMENT.json, detailFor('SERVICE_PAYMENT:9', 'USD', 3));

    expect(fieldBy(own, 'labels.inputs.Total Paid')?.money?.decimalPlaces).toBe(3);
    expect(fieldBy(other, 'labels.inputs.Total Paid')?.money?.decimalPlaces).toBeNull();
  });

  it('shows tendered cash and change only for cash credit payments', () => {
    const cash = build('CREDIT_PAYMENT', SOURCES.CREDIT_PAYMENT.json);
    const check = build('CREDIT_PAYMENT', SOURCES.CREDIT_PAYMENT.json.replace('"CASH"', '"CHECK"'));

    expect(amountOf(cash, 'creditPayment.fields.tendered')).toBe('500.00 MXN');
    expect(fieldBy(check, 'creditPayment.fields.tendered')).toBeUndefined();
    expect(fieldBy(check, 'creditPayment.fields.change')).toBeUndefined();
    expect(fieldBy(cash, 'creditPayment.fields.loanAccount')?.text).toBe('•••• 7802');
  });

  it('prints who signed a dual-control cash allocation, and nothing for one without signers', () => {
    const signed = build('CASH_ALLOCATION', SOURCES.CASH_ALLOCATION.json);
    expect(fieldBy(signed, 'cashAllocation.receipt.roles.DELIVERER')?.text).toBe('Synthetic Head');
    expect(fieldBy(signed, 'cashAllocation.receipt.roles.RECEIVER')?.text).toBe('Synthetic Window');

    const unsigned = build('CASH_ALLOCATION', SOURCES.CASH_ALLOCATION.json.replace('"signatures": [', '"other": ['));
    expect(fieldBy(unsigned, 'cashAllocation.receipt.roles.RECEIVER')).toBeUndefined();

    const unknownRole = build('CASH_ALLOCATION', SOURCES.CASH_ALLOCATION.json.replace('"RECEIVER"', '"WITNESS"'));
    expect(fieldBy(unknownRole, 'cashAllocation.receipt.roles.DELIVERER')?.text).toBe('Synthetic Head');
    expect(fields(unknownRole).some((entry) => entry.label.endsWith('WITNESS'))).toBe(false);

    // An unknown role is skipped before its name is read, so its odd data does not spoil the receipt.
    const oddWitness = build(
      'CASH_ALLOCATION',
      SOURCES.CASH_ALLOCATION.json.replace(
        '"RECEIVER", "userId": 9, "displayName": "Synthetic Window"',
        '"WITNESS", "userId": 9, "displayName": 9'
      )
    );
    expect(fieldBy(oddWitness, 'cashAllocation.receipt.roles.DELIVERER')?.text).toBe('Synthetic Head');
  });

  describe('rejects payloads it cannot print faithfully', () => {
    it.each([
      [
        'a missing receipt object',
        'null'
      ],
      [
        'a non-decimal amount',
        ACCOUNT_TRANSFER.replace('"amount": 1234567890123.45', '"amount": "12,34"')
      ],
      [
        'an object as amount',
        ACCOUNT_TRANSFER.replace('"amount": 1234567890123.45', '"amount": { "value": 1 }')
      ],
      [
        'a missing amount',
        ACCOUNT_TRANSFER.replace('"amount": 1234567890123.45,', '')
      ],
      [
        'a missing reference',
        ACCOUNT_TRANSFER.replace('"reference": "TRF-SYN-0001",', '')
      ],
      [
        'an invalid currency code',
        ACCOUNT_TRANSFER.replace(
          '"currencyCode": "MXN", "sourceTransactionId"',
          '"currencyCode": "PESOS", "sourceTransactionId"'
        )
      ],
      [
        'a nested object where text is expected',
        ACCOUNT_TRANSFER.replace('"operatorName": "synthetic.operator"', '"operatorName": { "name": "x" }')
      ],
      [
        'an invalid business date',
        ACCOUNT_TRANSFER.replace('"businessDate": "2026-12-04"', '"businessDate": "04/12/2026"')
      ]
    ])('%s', (_case, json) => {
      expect(buildReceiptDocument(response('ACCOUNT_TRANSFER', 9, json), detailFor('ACCOUNT_TRANSFER:9'))).toEqual({
        problem: 'malformed'
      });
    });

    it('a negative or fractional denomination quantity', () => {
      for (const quantity of [
        '-1',
        '1.5'
      ]) {
        const json = SOURCES.SAVINGS_OPENING.json.replace('"quantity": 2', `"quantity": ${quantity}`);
        expect(buildReceiptDocument(response('SAVINGS_OPENING', 9, json), detailFor('SAVINGS_OPENING:9'))).toEqual({
          problem: 'malformed'
        });
      }
    });

    it('a multi-currency movement without currencies', () => {
      const json = SOURCES.CASH_TRANSFER.json.replace(/"currencies": \[[\s\S]*\]/, '"currencies": []');
      expect(buildReceiptDocument(response('CASH_TRANSFER', 9, json), detailFor('CASH_TRANSFER:9'))).toEqual({
        problem: 'malformed'
      });
    });

    it('a receipt for another record than the one selected', () => {
      const other = response('ACCOUNT_TRANSFER', 10, ACCOUNT_TRANSFER);
      expect(buildReceiptDocument(other, detailFor('ACCOUNT_TRANSFER:9'))).toEqual({ problem: 'mismatch' });

      const inconsistent = { ...response('ACCOUNT_TRANSFER', 9, ACCOUNT_TRANSFER), sourceType: 'SAVINGS_DEPOSIT' };
      expect(buildReceiptDocument(inconsistent, detailFor('ACCOUNT_TRANSFER:9'))).toEqual({ problem: 'mismatch' });
    });

    it('a source type without a known receipt layout', () => {
      expect(
        buildReceiptDocument(response('CASH_OPERATION', 9, '{ "reference": "X" }'), detailFor('CASH_OPERATION:9'))
      ).toEqual({ problem: 'unsupported' });
      expect(receiptProblemKey('unsupported')).toBe(RECEIPT_ERRORS.unavailable);
      expect(receiptProblemKey('malformed')).toBe(RECEIPT_ERRORS.invalid);
      expect(receiptProblemKey('mismatch')).toBe(RECEIPT_ERRORS.invalid);
    });
  });
});

describe('denominations the teller did not use', () => {
  const line = (denominationValue: number, quantity: number, denominationType = 'BANKNOTE') => ({
    currencyCode: 'MXN',
    denominationId: `MXN-${denominationValue}`,
    denominationValue,
    quantity,
    amount: denominationValue * quantity,
    denominationType
  });
  const breakdown = (quantity: number): TransactionHistoryDenominations => ({
    historyId: 'CASH_ALLOCATION:9',
    operationDenominationsSupported: true,
    operationDenominations: [line(500, quantity)],
    changeDenominationsSupported: false,
    changeDenominations: [],
    denominationStatus: 'COMPLETE',
    applicableDenominations: [
      { currencyCode: 'MXN', denominationId: 'MXN-20', denominationValue: 20, denominationType: 'BANKNOTE' },
      { currencyCode: 'MXN', denominationId: 'MXN-0.5', denominationValue: 0.5, denominationType: 'COIN' }
    ]
  });
  const table = (history?: TransactionHistoryDenominations) => {
    const { json } = SOURCES.CASH_ALLOCATION;
    const result = buildReceiptDocument(
      response('CASH_ALLOCATION', 9, json),
      detailFor('CASH_ALLOCATION:9'),
      context,
      history
    );
    return 'document' in result
      ? result.document.denominations.map(({ lines }) =>
          lines.map(({ value, quantity, amount, typeKey }) => [
            decimalToString(value),
            quantity,
            amount && decimalToString(amount),
            typeKey
          ])
        )
      : null;
  };

  it('prints them with zero when the history confirms the same cash', () => {
    expect(table(breakdown(30))).toEqual([
      [
        [
          '500.00',
          30,
          '15000.00',
          'transactionHistory.denominationTypes.BANKNOTE'
        ],
        [
          '20',
          0,
          '0',
          'transactionHistory.denominationTypes.BANKNOTE'
        ],
        [
          '0.5',
          0,
          '0',
          'transactionHistory.denominationTypes.COIN'
        ]
      ]
    ]);
  });

  it('never drops a line of the receipt that the history left out', () => {
    const older: TransactionHistoryDenominations = {
      ...breakdown(30),
      denominationStatus: undefined,
      applicableDenominations: undefined
    };
    const { json } = SOURCES.CASH_ALLOCATION;
    const zero = '{ "identifier": "MXN-1", "type": "COIN", "value": 1.00, "quantity": 0, "subtotal": 0.00 }';
    const result = buildReceiptDocument(
      response('CASH_ALLOCATION', 9, json.replace(/\}\s*\]/, `}, ${zero}]`)),
      detailFor('CASH_ALLOCATION:9'),
      context,
      older
    );
    expect('document' in result && result.document.denominations[0].lines.map((line) => line.quantity)).toEqual([
      30,
      0
    ]);
  });

  it('prints the receipt exactly as stored when the history disagrees or is unavailable', () => {
    const stored = table();
    expect(stored?.[0]).toHaveLength(1);
    expect(table(breakdown(31))).toEqual(stored);
  });
});

describe('buildSummaryDocument', () => {
  const native: TransactionHistoryDetail = {
    ...detailFor('CASHIER_TRANSACTION:12'),
    operation: 'CASH_SETTLEMENT',
    concept: 'NATIVE_CASHIER_TRANSACTION',
    reference: 'End of day',
    currencyCode: 'MXN',
    decimalPlaces: 2,
    // The plugin leaves null properties out of its responses.
    cashReceived: undefined,
    checksReceived: undefined,
    change: undefined,
    adjustment: undefined,
    total: 750.5,
    receiptSupported: false
  };
  const none: TransactionHistoryDenominations = {
    historyId: native.historyId,
    operationDenominationsSupported: false,
    operationDenominations: [],
    changeDenominationsSupported: false,
    changeDenominations: [],
    denominationStatus: 'NOT_RECORDED'
  };

  it('prints only what was recorded and never presents itself as a receipt', () => {
    const summary = buildSummaryDocument(native, none, context);
    expect(summary.kind).toBe('summary');
    expect(summary.reference).toBe('End of day');
    expect(amountOf(summary, 'transactionHistory.fields.total')).toBe('750.5 MXN');
    expect(fieldBy(summary, 'transactionHistory.fields.operation')?.valueKey).toBe(
      'transactionHistory.codes.CASH_SETTLEMENT'
    );
    for (const absent of [
      'cashReceived',
      'change',
      'adjustment'
    ]) {
      expect(fieldBy(summary, `transactionHistory.fields.${absent}`)).toBeUndefined();
    }
    expect(summary.denominations).toEqual([]);
    expect(summary.noteKey).toBe('transactionHistory.states.noDenominations');
  });

  it('prints both sides of a reversal with their currency', () => {
    const line = { currencyCode: 'MXN', denominationId: 'MXN-50', denominationValue: 50, quantity: 1, amount: 50 };
    const summary = buildSummaryDocument(
      { ...native, historyId: 'TRANSACTION_REVERSAL:3', operation: 'REVERSE_TRANSACTION' },
      {
        ...none,
        operationDenominations: [
          { ...line, denominationType: 'IN' },
          { ...line, denominationType: 'OUT' }
        ],
        denominationStatus: 'COMPLETE'
      },
      context
    );
    expect(
      summary.denominations.map((table) => [
        table.heading,
        table.currencyCode,
        table.lines.length
      ])
    ).toEqual([
      [
        'cashExchange.received',
        'MXN',
        1
      ],
      [
        'cashExchange.delivered',
        'MXN',
        1
      ]
    ]);
    expect(summary.noteKey).toBeUndefined();
  });

  it('masks the client name when name masking is on', () => {
    const original = environment.complianceHideClientData;
    environment.complianceHideClientData = true;
    try {
      const summary = buildSummaryDocument(
        { ...native, client: { id: 1, displayName: 'Ana Synthetic', identification: 'ID-1' } },
        none,
        context
      );
      expect(printable(summary)).not.toContain('Ana Synthetic');
      expect(printable(summary)).not.toContain('ID-1');
    } finally {
      environment.complianceHideClientData = original;
    }
  });
});

describe('receiptErrorKey', () => {
  const httpError = (status: number, error: unknown) => new HttpErrorResponse({ status, error });
  const domainError = (code: string) =>
    JSON.stringify({ httpStatusCode: '403', userMessageGlobalisationCode: code, errors: [] });

  it.each([
    [
      'unsupported receipt',
      httpError(403, domainError('error.msg.base.teller.transaction.history.receipt.unsupported')),
      RECEIPT_ERRORS.unavailable
    ],
    [
      'missing or out-of-scope record',
      httpError(403, domainError('error.msg.base.teller.transaction.history.not.found')),
      RECEIPT_ERRORS.notFound
    ],
    [
      'nested not-found code in a parsed body',
      httpError(403, {
        errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.transaction.history.not.found' }]
      }),
      RECEIPT_ERRORS.notFound
    ],
    [
      'missing permission',
      httpError(403, domainError('error.msg.not.authorized')),
      RECEIPT_ERRORS.forbidden
    ],
    [
      'expired session',
      httpError(401, ''),
      RECEIPT_ERRORS.sessionExpired
    ],
    [
      'network failure',
      httpError(0, null),
      RECEIPT_ERRORS.load
    ],
    [
      'server failure with an unreadable body',
      httpError(500, '<html>'),
      RECEIPT_ERRORS.load
    ],
    [
      'a response that is not valid JSON',
      new SyntaxError('Unexpected token'),
      RECEIPT_ERRORS.invalid
    ]
  ])('%s', (_case, error, key) => {
    expect(receiptErrorKey(error)).toBe(key);
  });
});

describe('receipt translations', () => {
  const directory = join(__dirname, '../../../../assets/translations');
  const locales = readdirSync(directory).filter((file) => file.endsWith('.json'));
  const template = readFileSync(join(__dirname, 'transaction-history-receipt.component.html'), 'utf8');

  /** Same lookup as ngx-translate: a key segment may itself contain dots (`errors["error.auth..."]`). */
  function lookup(translations: unknown, key: string): unknown {
    const parts = key.split('.');
    let target = translations as Record<string, unknown> | undefined;
    let pending = '';
    while (parts.length) {
      pending += parts.shift();
      const value = target?.[pending];
      if (value !== undefined && (typeof value === 'object' || !parts.length)) {
        target = value as Record<string, unknown>;
        pending = '';
      } else if (!parts.length) {
        return undefined;
      } else {
        pending += '.';
      }
    }
    return target;
  }

  const keys = new Set<string>([
    ...Object.values(RECEIPT_ERRORS),
    ...[...template.matchAll(/'([\w. ]+)' \| translate/g)].map((match) => match[1]),
    ...RECEIPT_SOURCE_TYPES.flatMap((sourceType) => {
      const document = build(sourceType, SOURCES[sourceType].json);
      return [
        ...fields(document).flatMap((entry) => [
          entry.label,
          entry.valueKey ?? ''
        ]),
        ...document.denominations.flatMap((table) => [
          table.heading,
          ...table.lines.map((line) => line.typeKey ?? '')
        ])
      ];
    })
  ]);
  keys.delete('');

  it('covers the receipt layout, every source label and every error', () => {
    expect(keys.size).toBeGreaterThan(60);
    expect(locales).toHaveLength(14);
  });

  it.each(locales.map((locale) => [locale]))('resolves every receipt key in %s', (locale) => {
    const translations = JSON.parse(readFileSync(join(directory, locale), 'utf8'));
    const missing = [...keys].filter((key) => {
      const value = lookup(translations, key);
      return typeof value !== 'string' || !value.trim();
    });
    expect(missing).toEqual([]);
  });
});
