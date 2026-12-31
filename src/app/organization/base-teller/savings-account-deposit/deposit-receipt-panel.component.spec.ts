/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Observable, of, throwError } from 'rxjs';
import { BaseTellerMultiDepositService } from './base-teller-multi-deposit.service';
import { DepositReceiptExportService, DepositReceiptField } from './deposit-receipt-export.service';
import { DepositReceiptPanelComponent } from './deposit-receipt-panel.component';
import { BaseTellerDepositReceipt, DepositCheckDetail, SessionReceipt } from './deposit-checks.models';

const check: DepositCheckDetail = {
  checkType: 'Personal',
  bank: 'BBVA',
  checkNumber: '0001',
  amount: '1500.50',
  clearingStatus: 'SUBJECT_TO_COLLECTION',
  accountNumber: null,
  routingCode: null,
  clearingAuthorizedBy: null,
  clearingAuthorizedByUsername: null,
  clearingAuthorizedOnUtc: null
};

function receipt(changes: Partial<BaseTellerDepositReceipt> = {}): BaseTellerDepositReceipt {
  return {
    receiptNumber: 'BTD-1',
    status: 'PENDING_COLLECTION',
    failureMessage: null,
    clientId: 8,
    customerName: 'Alex Test',
    savingsAccountId: 77,
    savingsAccountNo: '000077',
    savingsProductId: 1,
    savingsProductName: 'Savings',
    savingsTransactionId: null,
    fundingType: 'CHECK',
    amount: '1500.50',
    currencyCode: 'MXN',
    resultingBalance: '9999.00',
    tellerId: 4,
    cashierId: 2,
    operatorId: 9,
    operatorName: 'teller',
    officeId: 1,
    officeName: 'Head Office',
    createdOnUtc: '2026-12-14T10:00:00Z',
    completedOnUtc: null,
    denominations: [],
    checks: [check],
    ...changes
  };
}

function sessionReceipt(changes: Partial<SessionReceipt> = {}): SessionReceipt {
  return {
    receiptNumber: 'MDS-6',
    receiptStatus: 'PENDING_COLLECTION',
    partial: true,
    businessDate: '2026-12-14',
    customer: {
      clientId: 8,
      accountNo: '0008',
      displayName: 'Alex Test',
      officeId: 1,
      officeName: 'Test',
      legalForm: 'PERSON'
    },
    cashier: {
      cashierId: 2,
      staffId: 3,
      cashierName: 'Teller',
      tellerId: 4,
      tellerName: 'Counter',
      officeId: 1,
      officeName: 'Test'
    },
    operatorId: 9,
    operatorUsername: 'teller',
    currencyCode: 'MXN',
    summary: {
      currencyCode: 'MXN',
      totalCashReceived: '5000.00',
      initialTender: '4000.00',
      additionalTender: '1000.00',
      cashDeposits: '3250.00',
      reservedCash: '0.00',
      changeReturned: '1750.00',
      remainingCash: '0.00',
      heldCustomerCash: '0.00',
      postedCheckDeposits: '200.25',
      pendingCheckDeposits: '1500.50',
      physicalInflows: '5000.00',
      physicalOutflows: '1750.00',
      netPhysicalCash: '3250.00',
      bankCashPosition: '3250.00',
      nativeCashierInflows: '3250.00',
      nativeDifference: '0.00',
      nativeTransactionIds: [91]
    },
    tenders: [],
    change: null,
    deposits: [
      {
        operationId: 'MDS-6-D1',
        lineStatus: 'POSTED',
        deposit: receipt({
          receiptNumber: 'BTD-C1',
          fundingType: 'CASH',
          amount: '3250.00',
          status: 'COMPLETED',
          savingsTransactionId: 91,
          checks: []
        })
      },
      { operationId: 'MDS-6-D2', lineStatus: 'PENDING_COLLECTION', deposit: receipt({ receiptNumber: 'BTD-P1' }) }
    ],
    reconciliationStatus: 'RECONCILED',
    blockers: [],
    createdOnUtc: '2026-12-14T10:00:00Z',
    completedOnUtc: null,
    ...changes
  };
}

describe('DepositReceiptPanelComponent', () => {
  let fixture: ComponentFixture<DepositReceiptPanelComponent>;
  let component: DepositReceiptPanelComponent;
  let workflow: {
    depositReceipt: jest.Mock<(receiptNumber: string) => Observable<BaseTellerDepositReceipt>>;
    sessionReceipt: jest.Mock<(sessionId: number) => Observable<SessionReceipt>>;
    mutate: jest.Mock;
    resumeRequest: jest.Mock;
  };
  let exporter: { download: jest.Mock<(...args: [
          string,
          string,
          DepositReceiptField[],
          string
        ]) => Promise<void>> };
  let print: jest.SpiedFunction<typeof window.print>;

  async function create(inputs: { receiptNumber?: string; sessionId?: number; initial?: BaseTellerDepositReceipt }) {
    await TestBed.configureTestingModule({
      imports: [
        DepositReceiptPanelComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: BaseTellerMultiDepositService, useValue: workflow },
        { provide: DepositReceiptExportService, useValue: exporter }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(DepositReceiptPanelComponent);
    component = fixture.componentInstance;
    for (const [
      name,
      value
    ] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const testId = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);

  beforeEach(() => {
    TestBed.resetTestingModule();
    workflow = {
      depositReceipt: jest.fn(() => of(receipt())),
      sessionReceipt: jest.fn(() => of(sessionReceipt())),
      mutate: jest.fn(),
      resumeRequest: jest.fn()
    };
    exporter = { download: jest.fn(async () => undefined) };
    print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
  });

  afterEach(() => {
    print.mockRestore();
    document.body.classList.remove('deposit-receipt-printing');
  });

  it('shows a pending-collection check deposit as held, never as posted or credited', async () => {
    await create({ receiptNumber: 'BTD-1' });
    expect(workflow.depositReceipt).toHaveBeenCalledWith('BTD-1');
    expect(component.outcome).toBe('pending');
    expect(testId('receipt-pending')?.textContent).toContain('depositChecks.collectionNotice');
    expect(testId('receipt-outcome')?.textContent).toContain('depositChecks.outcome.pending');
    expect(text()).not.toContain('depositChecks.outcome.posted');
    expect(text()).toContain('depositReceipts.balanceNotCredited');
    expect(text()).not.toContain('9,999.00');
    expect(testId('receipt-checks')?.textContent).toContain('0001');
  });

  it('labels a posting without a native savings transaction as unconfirmed', async () => {
    await create({
      receiptNumber: 'BTD-1',
      initial: receipt({ status: 'DEPOSIT_POSTED', savingsTransactionId: null })
    });
    expect(workflow.depositReceipt).not.toHaveBeenCalled();
    expect(component.outcome).toBe('unconfirmed');
    expect(text()).toContain('depositReceipts.unconfirmedNotice');
    expect(text()).toContain('depositReceipts.noNative');
  });

  it('shows the resulting balance only for a confirmed posting', async () => {
    await create({ receiptNumber: 'BTD-1', initial: receipt({ status: 'COMPLETED', savingsTransactionId: 91 }) });
    expect(component.outcome).toBe('posted');
    expect(text()).toContain('9,999.00');
    expect(testId('receipt-pending')).toBeNull();
  });

  it('prints only this panel through the browser and cleans up afterwards', async () => {
    await create({ receiptNumber: 'BTD-1', initial: receipt() });
    const host = fixture.nativeElement as HTMLElement;
    print.mockImplementation(() => {
      expect(document.body.classList.contains('deposit-receipt-printing')).toBe(true);
      expect(host.classList.contains('print-active')).toBe(true);
    });
    component.print();
    expect(print).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('afterprint'));
    expect(document.body.classList.contains('deposit-receipt-printing')).toBe(false);
    expect(host.classList.contains('print-active')).toBe(false);
  });

  it('reprints by reading the stored receipt again and never posts', async () => {
    await create({ receiptNumber: 'BTD-1', initial: receipt() });
    expect(workflow.depositReceipt).not.toHaveBeenCalled();
    component.reprint();
    fixture.detectChanges();
    expect(workflow.depositReceipt).toHaveBeenCalledTimes(1);
    expect(print).toHaveBeenCalledTimes(1);
    expect(component.reprinted()).toBe(true);
    expect(testId('receipt-reprint')?.textContent).toContain('depositReceipts.reprintNotice');
    expect(workflow.mutate).not.toHaveBeenCalled();
    expect(workflow.resumeRequest).not.toHaveBeenCalled();
  });

  it('downloads a PDF built from the stored receipt, including check lines and the collection notice', async () => {
    await create({ receiptNumber: 'BTD-1', initial: receipt() });
    await component.download();
    expect(exporter.download).toHaveBeenCalledTimes(1);
    const [
      title,
      amount,
      fields,
      identifier
    ] = exporter.download.mock.calls[0];
    expect(title).toBe('depositReceipts.depositTitle');
    expect(amount).toContain('1,500.50');
    expect(identifier).toBe('BTD-1');
    expect(fields).toEqual(
      expect.arrayContaining([
        { label: 'depositReceipts.status', value: 'depositChecks.collectionNotice' },
        { label: 'depositReceipts.checkLine', value: expect.stringContaining('0001') },
        { label: 'depositReceipts.resultingBalance', value: 'depositReceipts.balanceNotCredited' }
      ])
    );

    exporter.download.mockRejectedValueOnce(new Error('canvas'));
    await component.download();
    expect(component.exportFailed()).toBe(true);
    expect(workflow.mutate).not.toHaveBeenCalled();
  });

  it('summarizes a session with pending checks separate from posted funds', async () => {
    await create({ sessionId: 6 });
    expect(workflow.sessionReceipt).toHaveBeenCalledWith(6);
    expect(component.pendingCollection).toBe(true);
    expect(testId('receipt-posted-total')?.textContent).toContain('3,450.25');
    expect(testId('receipt-check-totals')?.textContent).toContain('1,500.50');
    expect(testId('receipt-lines')?.textContent).toContain('BTD-C1');
    expect(testId('receipt-lines')?.textContent).not.toContain('BTD-P1');
    expect(testId('receipt-pending-lines')?.textContent).toContain('BTD-P1');
    expect(testId('receipt-outcome')?.textContent).toContain('depositChecks.receiptStatus.PENDING_COLLECTION');
    expect(text()).toContain('depositReceipts.partial');
    expect(text()).not.toContain('depositChecks.receiptStatus.COMPLETED');
  });

  it('shows completion and reconciliation only as reported by the server', async () => {
    workflow.sessionReceipt.mockReturnValue(
      of(
        sessionReceipt({
          receiptStatus: 'RECONCILIATION_REQUIRED',
          reconciliationStatus: 'RECONCILIATION_REQUIRED',
          blockers: [{ code: 'NATIVE_MISMATCH', message: 'Native cash differs' }]
        })
      )
    );
    await create({ sessionId: 6 });
    expect(testId('receipt-outcome')?.textContent).toContain('RECONCILIATION_REQUIRED');
    expect(testId('receipt-reconciliation')?.textContent).toContain('depositReceipts.reconciliationRequired');
    expect(text()).toContain('Native cash differs');
  });

  it.each<[
      string,
      HttpErrorResponse,
      string
    ]>([
    [
      'missing',
      new HttpErrorResponse({
        status: 403,
        error: JSON.stringify({
          errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.deposit.receipt.not.found' }]
        })
      }),
      'depositReceipts.missing'
    ],
    [
      'denied',
      new HttpErrorResponse({ status: 403, error: '{}' }),
      'depositReceipts.denied'
    ],
    [
      'error',
      new HttpErrorResponse({ status: 500 }),
      'depositReceipts.error'
    ]
  ])('reports a %s receipt and keeps print disabled', async (state, error, message) => {
    workflow.depositReceipt.mockReturnValueOnce(throwError(() => error));
    await create({ receiptNumber: 'BTD-1' });
    expect(component.state()).toBe(state);
    expect(text()).toContain(message);
    component.print();
    expect(print).not.toHaveBeenCalled();
    if (state !== 'denied') {
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.receipt-panel-state button')!.click();
      fixture.detectChanges();
      expect(component.state()).toBe('ready');
    }
  });

  it('loads the new receipt when the source changes', async () => {
    await create({ receiptNumber: 'BTD-1' });
    workflow.depositReceipt.mockReturnValueOnce(of(receipt({ receiptNumber: 'BTD-2', amount: '10.00' })));
    fixture.componentRef.setInput('receiptNumber', 'BTD-2');
    fixture.detectChanges();
    expect(workflow.depositReceipt).toHaveBeenLastCalledWith('BTD-2');
    expect(component.identifier).toBe('BTD-2');
  });
});
