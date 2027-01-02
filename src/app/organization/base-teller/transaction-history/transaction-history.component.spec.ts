/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { registerLocaleData } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import localeES from '@angular/common/locales/es';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Params, convertToParamMap } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

import {
  TransactionHistoryContext,
  TransactionHistoryDenominations,
  TransactionHistoryDenominationStatus,
  TransactionHistoryDetail,
  TransactionHistoryItem,
  TransactionHistoryReceipt,
  TransactionHistorySearch
} from './transaction-history.models';
import { TransactionHistoryComponent } from './transaction-history.component';
import { TransactionHistoryService } from './transaction-history.service';

registerLocaleData(localeES);

describe('TransactionHistoryComponent', () => {
  let fixture: ComponentFixture<TransactionHistoryComponent>;
  let component: TransactionHistoryComponent;
  let service: jest.Mocked<TransactionHistoryService>;
  let queryParams: Params;

  const context: TransactionHistoryContext = {
    tellers: [{ id: 9, tellerId: 4, code: 'T-9', name: 'Main Teller', officeId: 1, officeName: 'Head Office' }],
    currencies: [{ code: 'CRC', name: 'Costa Rican Colón', decimalPlaces: 2 }],
    statuses: [{ code: 'COMPLETED', label: 'Completed' }],
    types: [{ code: 'CASH', label: 'Cash' }],
    operations: [{ code: 'PAY_SERVICE', label: 'Pay Service' }],
    concepts: [{ code: 'POWER', label: 'Power' }]
  };
  const item: TransactionHistoryItem = {
    historyId: 'SERVICE_PAYMENT:7',
    transactionDate: '2026-10-07T10:00:00Z',
    operation: 'PAY_SERVICE',
    inflow: 90,
    outflow: 0,
    currencyCode: 'CRC',
    decimalPlaces: 2,
    concept: 'POWER',
    status: 'COMPLETED',
    reference: 'SP-7',
    tellerId: 9,
    clientId: 44
  };
  const searchResult: TransactionHistorySearch = {
    items: [item],
    totalFilteredRecords: 200,
    offset: 0,
    limit: 25,
    totalsByCurrency: [
      { currencyCode: 'CRC', decimalPlaces: 2, totalInflows: 25000, totalOutflows: 3000, total: 22000 }
    ]
  };
  const detail: TransactionHistoryDetail = {
    historyId: item.historyId,
    transactionDate: item.transactionDate,
    client: { id: 44, displayName: 'Ada Client', identification: 'ID-44' },
    operation: item.operation,
    concept: item.concept,
    reference: item.reference,
    teller: context.tellers[0],
    status: item.status,
    currencyCode: item.currencyCode,
    decimalPlaces: 2,
    cashReceived: 100,
    checksReceived: null,
    change: 10,
    adjustment: null,
    total: 90,
    cancellation: null,
    receiptSupported: true
  };
  const denominations: TransactionHistoryDenominations = {
    historyId: item.historyId,
    operationDenominationsSupported: true,
    operationDenominations: [
      {
        currencyCode: 'CRC',
        denominationId: 'note-50',
        denominationValue: 50,
        quantity: 2,
        amount: 100,
        denominationType: 'BANKNOTE'
      },
      {
        currencyCode: 'USD',
        denominationId: 'coin-1',
        denominationValue: 1,
        quantity: 1,
        amount: 1,
        denominationType: 'COIN'
      }
    ],
    changeDenominationsSupported: true,
    changeDenominations: [
      {
        currencyCode: 'CRC',
        denominationId: 'note-10',
        denominationValue: 10,
        quantity: 1,
        amount: 10,
        denominationType: 'BANKNOTE'
      }
    ]
  };

  beforeEach(async () => {
    queryParams = {};
    service = {
      getContext: jest.fn(() => of(context)),
      search: jest.fn(() => of(searchResult)),
      getDetail: jest.fn(() => of(detail)),
      getDenominations: jest.fn(() => of(denominations)),
      getReceipt: jest.fn(() =>
        of({
          historyId: item.historyId,
          sourceType: 'SERVICE_PAYMENT',
          sourceId: 7,
          receipt: { receiptNumber: 'SP-7', currencyCode: 'CRC', totalPaid: '90.00' }
        })
      ),
      getReport: jest.fn(() =>
        of({
          generatedAt: '2026-10-07T11:00:00Z',
          items: [item],
          totalFilteredRecords: 1,
          totalsByCurrency: searchResult.totalsByCurrency
        })
      )
    } as unknown as jest.Mocked<TransactionHistoryService>;

    await TestBed.configureTestingModule({
      imports: [
        TransactionHistoryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: TransactionHistoryService, useValue: service },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(queryParams);
              }
            }
          }
        },
        provideNativeDateAdapter(),
        provideNoopAnimations()
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TransactionHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('loads context, renders all filters, and performs the default server search', () => {
    expect(service.getContext).toHaveBeenCalledTimes(1);
    expect(service.search).toHaveBeenCalledWith({
      fromDate: undefined,
      toDate: undefined,
      tellerId: undefined,
      currencyCode: undefined,
      status: undefined,
      type: undefined,
      operation: undefined,
      concept: undefined,
      reference: undefined,
      offset: 0,
      limit: 25,
      sort: 'transactionDate',
      order: 'DESC'
    });
    expect(fixture.nativeElement.querySelectorAll('.filter-grid mat-form-field')).toHaveLength(9);
  });

  describe('scope from the Base Teller workspace link', () => {
    function openWith(params: Params): void {
      queryParams = params;
      service.search.mockClear();
      fixture = TestBed.createComponent(TransactionHistoryComponent);
      fixture.detectChanges();
    }

    it('starts on the linked cashier and business day instead of institution-wide history', () => {
      openWith({ cashierId: '9', date: '2026-11-27' });

      expect(service.search).toHaveBeenCalledWith(
        expect.objectContaining({ tellerId: 9, fromDate: '2026-11-27', toDate: '2026-11-27' })
      );
    });

    it.each([
      { cashierId: 'abc', date: 'nope' },
      { cashierId: '-4', date: '2026-02-31' },
      { cashierId: '0', date: '27/11/2026' },
      { cashierId: '9; DROP', date: '' },
      // Larger than Number.MAX_SAFE_INTEGER: it would round to a different cashier id.
      { cashierId: '9007199254740993', date: 'x' }
    ])('ignores malformed parameters %j', (params) => {
      openWith(params);

      expect(service.search).toHaveBeenCalledWith(
        expect.objectContaining({ tellerId: undefined, fromDate: undefined, toDate: undefined })
      );
    });

    it('applies each parameter independently', () => {
      openWith({ cashierId: '12' });
      expect(service.search).toHaveBeenLastCalledWith(expect.objectContaining({ tellerId: 12, fromDate: undefined }));

      openWith({ date: '2026-11-27' });
      expect(service.search).toHaveBeenLastCalledWith(
        expect.objectContaining({ tellerId: undefined, fromDate: '2026-11-27' })
      );
    });
  });

  it('applies every filter with ISO dates and resets to the first page', () => {
    component.pageIndex = 3;
    component.filtersForm.setValue({
      fromDate: new Date(2026, 9, 1),
      toDate: new Date(2026, 9, 7),
      tellerId: 9,
      currencyCode: 'CRC',
      status: 'COMPLETED',
      type: 'CASH',
      operation: 'PAY_SERVICE',
      concept: 'POWER',
      reference: 'SP-7'
    });
    component.applyFilters();

    expect(service.search).toHaveBeenLastCalledWith({
      fromDate: '2026-10-01',
      toDate: '2026-10-07',
      tellerId: 9,
      currencyCode: 'CRC',
      status: 'COMPLETED',
      type: 'CASH',
      operation: 'PAY_SERVICE',
      concept: 'POWER',
      reference: 'SP-7',
      offset: 0,
      limit: 25,
      sort: 'transactionDate',
      order: 'DESC'
    });
  });

  it('rejects an inverted date range without calling the API', () => {
    component.filtersForm.patchValue({ fromDate: new Date(2026, 9, 8), toDate: new Date(2026, 9, 7) });
    component.applyFilters();
    expect(service.search).toHaveBeenCalledTimes(1);
    expect(component.filtersForm.hasError('dateRange')).toBe(true);
  });

  it('clears controls, pagination, and sorting before reloading', () => {
    component.pageIndex = 2;
    component.sort = 'reference';
    component.order = 'ASC';
    component.filtersForm.patchValue({ tellerId: 9, reference: 'SP-7' });
    component.clearFilters();

    expect(component.filtersForm.controls.tellerId.value).toBeNull();
    expect(component.filtersForm.controls.reference.value).toBe('');
    expect(component.pageIndex).toBe(0);
    expect(service.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 0, sort: 'transactionDate', order: 'DESC' })
    );
  });

  it('preserves active filters during server-side pagination', () => {
    component.filtersForm.patchValue({ currencyCode: 'CRC' });
    component.changePage({ pageIndex: 2, pageSize: 50, length: 200 });
    expect(service.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ currencyCode: 'CRC', offset: 100, limit: 50 })
    );
  });

  it('displays backend totals rather than reducing the current page', () => {
    expect(component.items).toHaveLength(1);
    expect(component.totals[0].totalInflows).toBe(25000);
    expect(component.totals[0].total).toBe(22000);
    const totals = fixture.nativeElement.querySelector('.totals-grid').textContent;
    expect(totals).toContain('25,000.00');
    expect(totals.match(/CRC/g)).toHaveLength(1);
  });

  it('ignores an older search response when a newer search starts', () => {
    const firstSearch = new Subject<TransactionHistorySearch>();
    const secondSearch = new Subject<TransactionHistorySearch>();
    const newerResult = { ...searchResult, totalFilteredRecords: 1 };
    service.search.mockReturnValueOnce(firstSearch).mockReturnValueOnce(secondSearch);
    component.items = [];

    component.search();
    component.search();
    firstSearch.next(searchResult);

    expect(component.items).toEqual([]);
    expect(component.searchLoading).toBe(true);

    secondSearch.next(newerResult);
    secondSearch.complete();

    expect(component.items).toEqual(newerResult.items);
    expect(component.totalFilteredRecords).toBe(1);
    expect(component.searchLoading).toBe(false);
  });

  it('loads source-authoritative detail by historyId', () => {
    component.openDetail(item);
    fixture.detectChanges();
    expect(service.getDetail).toHaveBeenCalledWith('SERVICE_PAYMENT:7');
    expect(component.detail?.client?.displayName).toBe('Ada Client');
    expect(fixture.nativeElement.textContent).toContain('Ada Client');
  });

  it('ignores an older detail response when a newer row is selected', () => {
    const firstDetail = new Subject<TransactionHistoryDetail>();
    const secondDetail = new Subject<TransactionHistoryDetail>();
    const newerItem = { ...item, historyId: 'SERVICE_PAYMENT:8' };
    const newerDetail = { ...detail, historyId: newerItem.historyId };
    service.getDetail.mockReturnValueOnce(firstDetail).mockReturnValueOnce(secondDetail);

    component.openDetail(item);
    component.openDetail(newerItem);
    firstDetail.next(detail);

    expect(component.detail).toBeUndefined();
    expect(component.detailLoading).toBe(true);

    secondDetail.next(newerDetail);
    secondDetail.complete();

    expect(component.detail?.historyId).toBe(newerItem.historyId);
    expect(component.detailLoading).toBe(false);
  });

  it('keeps operation and change denominations separate and grouped by currency', () => {
    component.detail = detail;
    component.loadDenominations();
    fixture.detectChanges();
    expect(service.getDenominations).toHaveBeenCalledWith(item.historyId);
    expect(component.denominationCurrencies('operation')).toEqual([
      'CRC',
      'USD'
    ]);
    expect(component.denominationLines('change', 'CRC')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('transactionHistory.sections.operationDenominations');
    expect(fixture.nativeElement.textContent).toContain('transactionHistory.sections.changeGiven');
  });

  it('ignores denominations from a previously selected row', () => {
    const pendingDenominations = new Subject<TransactionHistoryDenominations>();
    const newerItem = { ...item, historyId: 'SERVICE_PAYMENT:8' };
    const newerDetail = { ...detail, historyId: newerItem.historyId };
    service.getDenominations.mockReturnValueOnce(pendingDenominations);
    service.getDetail.mockReturnValueOnce(of(newerDetail));
    component.detail = detail;

    component.loadDenominations();
    component.openDetail(newerItem);
    pendingDenominations.next(denominations);

    expect(component.detail?.historyId).toBe(newerItem.historyId);
    expect(component.denominations).toBeUndefined();
    expect(component.denominationLoading).toBe(false);
  });

  it('renders an exact, private account transfer receipt before opening print', () => {
    jest.useFakeTimers();
    const id = 'ACCOUNT_TRANSFER:9';
    component.detail = { ...detail, historyId: id, currencyCode: 'MXN' };
    service.getReceipt.mockReturnValueOnce(
      of({
        historyId: id,
        sourceType: 'ACCOUNT_TRANSFER',
        sourceId: 9,
        receipt: {
          reference: 'TRF-9',
          businessDate: '2026-10-07',
          amount: '9007199254740993.123456',
          currencyCode: 'MXN',
          operationType: 'TO_THIRD_PARTY',
          status: 'REVERSED',
          orderingClient: { displayName: 'Synthetic Sender', clientNumber: 'PRIVATE-CLIENT-99' },
          source: { accountNo: '000000123401', withdrawableBalance: 888833, decimalPlaces: 2 },
          destination: { accountNo: '000000567802' }
        }
      })
    );
    const print = jest.spyOn(window, 'print').mockImplementation(() => {
      const receipt = fixture.nativeElement.querySelector('.receipt-print');
      expect(receipt.querySelector('pre')).toBeNull();
      expect(receipt.textContent).toContain('TRF-9');
      expect(receipt.textContent).toContain('9,007,199,254,740,993.123456 MXN');
      expect(receipt.textContent).toContain('Synthetic Sender');
      expect(receipt.textContent).toContain('•••• 3401');
      expect(receipt.textContent).toContain('accountTransfer.REVERSED');
      expect(receipt.textContent).not.toMatch(/000000123401|PRIVATE-CLIENT-99|withdrawableBalance|888833/);
    });

    component.reprintReceipt();
    component.reprintReceipt();
    jest.runOnlyPendingTimers();
    expect(service.getReceipt).toHaveBeenCalledTimes(1);
    expect(service.getReceipt).toHaveBeenCalledWith(id);
    expect(print).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('afterprint'));
    fixture.detectChanges();
    expect(component.printMode).toBeUndefined();
    expect(fixture.nativeElement.querySelector('.history-receipt')).toBeNull();
  });

  it('renders the full precision of receipt totals, denominations, and checks', () => {
    jest.useFakeTimers();
    const historyId = 'CASH_DRAWER_PICKUP:9';
    component.detail = { ...detail, historyId, operation: 'CASH_DRAWER_PICKUP', currencyCode: 'MXN' };
    service.getReceipt.mockReturnValueOnce(
      of({
        historyId,
        sourceType: 'CASH_DRAWER_PICKUP',
        sourceId: 9,
        receipt: {
          reference: 'PCK-9',
          currencies: [
            {
              currencyCode: 'MXN',
              totalToCollect: '1.123456789012345678901234567891',
              cashDenominations: [{ value: '0.01234567', quantity: 2, amount: '0.02469134' }],
              selectedChecks: [{ reference: 'CHK-9', amount: '1.098765449012345678901234567891' }]
            }
          ]
        }
      })
    );
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);

    component.reprintReceipt();
    jest.runOnlyPendingTimers();

    const receipt = fixture.nativeElement.querySelector('.history-receipt');
    expect(receipt.textContent).toContain('$1.123456789012345678901234567891 MXN');
    expect(receipt.textContent).toContain('$0.01234567');
    expect(receipt.textContent).toContain('$0.02469134');
    expect(receipt.textContent).toContain('$1.098765449012345678901234567891 MXN');
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('ignores duplicate receipt clicks while the request is pending', () => {
    const pending = new Subject<TransactionHistoryReceipt>();
    service.getReceipt.mockReturnValueOnce(pending);
    component.detail = detail;

    component.reprintReceipt();
    component.reprintReceipt();

    expect(service.getReceipt).toHaveBeenCalledTimes(1);
    expect(component.receiptLoading).toBe(true);
    fixture.destroy();
    expect(pending.observed).toBe(false);
  });

  it('does not apply or print a receipt from a previously selected row', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    const pendingReceipt = new Subject<TransactionHistoryReceipt>();
    const newerItem = { ...item, historyId: 'SERVICE_PAYMENT:8' };
    const newerDetail = { ...detail, historyId: newerItem.historyId };
    service.getReceipt.mockReturnValueOnce(pendingReceipt);
    service.getDetail.mockReturnValueOnce(of(newerDetail));
    component.detail = detail;

    component.reprintReceipt();
    component.openDetail(newerItem);
    pendingReceipt.next({
      historyId: item.historyId,
      sourceType: 'SERVICE_PAYMENT',
      sourceId: 7,
      receipt: { receiptNumber: 'SP-7', currencyCode: 'CRC', totalPaid: '90.00' }
    });
    jest.runOnlyPendingTimers();

    expect(component.detail?.historyId).toBe(newerItem.historyId);
    expect(component.receiptDocument).toBeUndefined();
    expect(component.receiptLoading).toBe(false);
    expect(print).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('disables reprinting when the source does not support a receipt', () => {
    component.detail = { ...detail, receiptSupported: false };
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('transactionHistory.errors.receiptUnavailable');
    expect(fixture.nativeElement.textContent).not.toContain('transactionHistory.actions.reprintReceipt');
    component.reprintReceipt();
    expect(service.getReceipt).not.toHaveBeenCalled();
  });

  it.each([
    [
      'malformed payload',
      of({ historyId: detail.historyId, sourceId: 7, sourceType: 'SERVICE_PAYMENT', receipt: {} }),
      'transactionHistory.errors.receiptInvalid'
    ],
    [
      'mismatched history ID',
      of({ historyId: 'SERVICE_PAYMENT:8', sourceId: 8, sourceType: 'SERVICE_PAYMENT', receipt: {} }),
      'transactionHistory.errors.receiptInvalid'
    ],
    [
      'missing permissions',
      throwError(() => new HttpErrorResponse({ status: 403 })),
      'transactionHistory.errors.receiptForbidden'
    ]
  ] as [
    string,
    Observable<TransactionHistoryReceipt>,
    string
  ][])('displays an error and prevents printing for %s', (_case, response, errorKey) => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    component.detail = detail;
    service.getReceipt.mockReturnValueOnce(response);
    component.reprintReceipt();
    fixture.detectChanges();
    jest.runOnlyPendingTimers();

    expect(fixture.nativeElement.textContent).toContain(errorKey);
    expect(component.receiptDocument).toBeUndefined();
    expect(print).not.toHaveBeenCalled();
  });

  it('cancels a receipt queued for printing when the selection changes', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    component.detail = detail;
    component.reprintReceipt();
    component.openDetail({ ...item, historyId: 'SERVICE_PAYMENT:8' });
    jest.runOnlyPendingTimers();

    expect(print).not.toHaveBeenCalled();
    expect(component.printMode).toBeUndefined();
  });

  it('cancels a queued print on navigation away', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    component.detail = detail;
    component.reprintReceipt();
    fixture.destroy();
    jest.runOnlyPendingTimers();

    expect(print).not.toHaveBeenCalled();
  });

  it('handles search errors without fake data', () => {
    service.search.mockReturnValue(throwError(() => ({ status: 500 })));
    component.search();
    expect(component.items).toEqual([]);
    expect(component.searchError).toBe('transactionHistory.errors.search');
  });

  it('switches between a receipt and the complete filtered report in both directions', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    component.filtersForm.patchValue({ status: 'COMPLETED' });
    component.detail = detail;
    component.reprintReceipt();
    jest.runOnlyPendingTimers();
    window.dispatchEvent(new Event('afterprint'));

    component.printResults();
    jest.runOnlyPendingTimers();

    expect(service.getReport).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'COMPLETED', offset: undefined, limit: undefined })
    );
    const report = fixture.nativeElement.querySelector('.report-print');
    expect(report.textContent).toContain('SP-7');
    expect(report.textContent).toContain('22,000.00');
    expect(fixture.nativeElement.querySelector('.history-receipt')).toBeNull();

    window.dispatchEvent(new Event('afterprint'));
    component.reprintReceipt();
    jest.runOnlyPendingTimers();

    expect(fixture.nativeElement.querySelector('.report-print')).toBeNull();
    expect(fixture.nativeElement.querySelector('.history-receipt').textContent).toContain('90.00 CRC');
    expect(print).toHaveBeenCalledTimes(3);
  });

  it('cancels a pending receipt when printing the report', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    const pendingReceipt = new Subject<TransactionHistoryReceipt>();
    service.getReceipt.mockReturnValueOnce(pendingReceipt);
    component.detail = detail;

    component.reprintReceipt();
    component.printResults();
    jest.runOnlyPendingTimers();

    expect(pendingReceipt.observed).toBe(false);
    expect(component.printMode).toBe('report');
    expect(print).toHaveBeenCalledTimes(1);
  });

  describe('amounts, labels and details (WEB-1721)', () => {
    const catalog = (code: string) =>
      JSON.parse(readFileSync(join(__dirname, `../../../../assets/translations/${code}.json`), 'utf8'));
    const text = (selector: string): string =>
      (fixture.nativeElement.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const field = (label: string): string | undefined =>
      [...fixture.nativeElement.querySelectorAll('.detail-grid > div')]
        .map((entry: HTMLElement) => [
          entry.querySelector('dt')?.textContent?.trim(),
          entry.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim()
        ])
        .find(([name]) => name === label)?.[1];

    function useLanguage(code: string): void {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(code, catalog(code));
      translate.use(code);
      fixture.detectChanges();
    }

    function show(
      selected: Partial<TransactionHistoryDetail>,
      breakdown?: Partial<TransactionHistoryDenominations>
    ): void {
      service.getDetail.mockReturnValueOnce(of({ ...detail, ...selected }));
      component.openDetail({ ...item, historyId: selected.historyId ?? item.historyId });
      if (breakdown) {
        service.getDenominations.mockReturnValueOnce(
          of({
            ...denominations,
            historyId: selected.historyId ?? item.historyId,
            operationDenominations: [],
            changeDenominations: [],
            ...breakdown
          })
        );
        component.loadDenominations();
      }
      fixture.detectChanges();
    }

    it('names the currency once per row, total and denomination table', () => {
      useLanguage('en-US');
      show({}, denominations);
      expect(text('tr.mat-mdc-row').match(/CRC/g)).toHaveLength(1);
      expect(text('.totals-grid').match(/CRC/g)).toHaveLength(1);
      expect(field('Cash Received')).toBe('100.00');
      expect(text('.denomination-table')).toBe('Denomination Type Quantity Amount 50.00 note-50 Banknote 2 100.00');
    });

    it('separates zero, not applicable and unavailable when the API omits the properties', () => {
      useLanguage('en-US');
      show({ cashReceived: undefined, checksReceived: undefined, change: 0, adjustment: -12.5, total: undefined });
      expect(field('Cash Received')).toBe('Not Applicable');
      expect(field('Checks Received')).toBe('Not Applicable');
      expect(field('Change')).toBe('0.00');
      expect(field('Adjustment')).toBe('-12.50');
      expect(field('Total')).toBe('Unavailable');
    });

    it('explains a multi-currency transaction instead of leaving blanks', () => {
      useLanguage('en-US');
      show({ historyId: 'CASH_TRANSFER:4', currencyCode: undefined, decimalPlaces: undefined, total: undefined });
      expect(field('Currency')).toBe('Multiple Currencies');
      expect(field('Total')).toBe('Not Applicable');
    });

    it('shows both currencies of a foreign currency trade in their own direction and never as zero', () => {
      const foreignCurrency = {
        operation: 'PURCHASE',
        baseCurrency: 'USD',
        baseAmount: 485,
        baseDirection: 'INFLOW' as const,
        quoteCurrency: 'MXN',
        quoteAmount: 8633,
        quoteDirection: 'OUTFLOW' as const,
        appliedRate: 17.8,
        reference: 'Synthetic remittance'
      };
      const row: TransactionHistoryItem = {
        ...item,
        historyId: 'FX_TRANSACTION:9',
        operation: 'FOREIGN_CURRENCY_PURCHASE',
        concept: 'FOREIGN_CURRENCY',
        reference: 'C-000001',
        inflow: 0,
        outflow: 0,
        currencyCode: undefined,
        foreignCurrency
      };
      service.search.mockReturnValue(of({ ...searchResult, items: [row] }));
      service.getDetail.mockReturnValue(
        of({
          ...detail,
          historyId: row.historyId,
          operation: row.operation,
          concept: row.concept,
          reference: row.reference,
          currencyCode: undefined,
          total: undefined,
          foreignCurrency
        })
      );
      component.search();
      fixture.detectChanges();
      const cell = (column: string) =>
        fixture.nativeElement.querySelector(`td.mat-column-${column}`).textContent.replace(/\s+/g, ' ').trim();
      expect(cell('inflow')).toBe('485.00 USD');
      expect(cell('outflow')).toBe('8,633.00 MXN');
      expect(cell('currencyCode')).toContain('USD / MXN');
      expect(cell('currencyCode')).toContain('17.8000');

      component.openDetail(row);
      fixture.detectChanges();
      const panel = fixture.nativeElement.querySelector('.detail-panel').textContent.replace(/\s+/g, ' ');
      for (const shown of [
        'C-000001',
        'Head Office',
        '485.00',
        '8,633.00',
        '17.8000',
        'Synthetic remittance'
      ]) expect(panel).toContain(shown);
      expect(panel).not.toContain('transactionHistory.fields.cashReceived');
    });

    it('switches system values to Spanish and back without a request, keeping tenant data and filter codes', () => {
      useLanguage('en-US');
      show({ concept: 'Power' });
      const searches = service.search.mock.calls.length;
      expect(field('Operation')).toBe('Pay Service');

      useLanguage('es-MX');
      expect(field('Operación')).toBe('Pagar servicio');
      expect(field('Estado')).toBe('Completado');
      expect(field('Concepto')).toBe('Power');
      expect(field('Cliente')).toBe('Ada Client');
      expect(text('tr.mat-mdc-row')).toContain('Pagar servicio');
      expect(text('tr.mat-mdc-row')).not.toMatch(/Pay Service|Completed/);
      expect(text('.totals-grid')).toContain('25,000.00');
      expect(service.search).toHaveBeenCalledTimes(searches);

      component.filtersForm.patchValue({ operation: 'PAY_SERVICE', status: 'COMPLETED' });
      component.search();
      expect(service.search).toHaveBeenLastCalledWith(
        expect.objectContaining({ operation: 'PAY_SERVICE', status: 'COMPLETED' })
      );

      useLanguage('en-US');
      expect(field('Operation')).toBe('Pay Service');
    });

    it.each([
      [
        'NOT_RECORDED',
        'transactionHistory.states.noDenominations'
      ],
      [
        'NOT_APPLICABLE',
        'transactionHistory.states.denominationsNotApplicable'
      ],
      [
        'PARTIAL',
        'transactionHistory.states.denominationsPartial'
      ]
    ] as [
      TransactionHistoryDenominationStatus,
      string
    ][])('explains a %s breakdown', (denominationStatus, key) => {
      show({ change: undefined }, { denominationStatus });
      expect(text('[aria-labelledby="denomination-details-heading"]')).toContain(key);
      expect(fixture.nativeElement.querySelector('.denomination-table')).toBeNull();
    });

    it('lists unused denominations with zero once the breakdown is confirmed', () => {
      useLanguage('en-US');
      show(
        { change: undefined },
        {
          denominationStatus: 'COMPLETE',
          operationDenominations: [denominations.operationDenominations[0]],
          applicableDenominations: [
            { currencyCode: 'CRC', denominationId: 'coin-5', denominationValue: 5, denominationType: 'COIN' }
          ]
        }
      );
      expect(text('.denomination-table')).toContain('5.00 coin-5 Coin 0 0.00');
    });

    it('prints the same completed breakdown on the receipt, and the stored receipt if it cannot be loaded', () => {
      jest.useFakeTimers();
      jest.spyOn(window, 'print').mockImplementation(() => undefined);
      service.getDenominations.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      show({});
      component.reprintReceipt();
      jest.runOnlyPendingTimers();
      expect(component.receiptError).toBe('');
      expect(component.receiptDocument?.kind).toBe('receipt');
    });

    it('offers a summary, never a receipt, when the source issued none', () => {
      jest.useFakeTimers();
      const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
      useLanguage('en-US');
      show({ historyId: 'CASHIER_TRANSACTION:12', receiptSupported: false, cashReceived: undefined });
      expect(text('.detail-actions')).toContain('Print Transaction Summary');
      expect(text('.detail-actions')).not.toContain('Reprint Receipt');

      component.reprintReceipt();
      expect(service.getReceipt).not.toHaveBeenCalled();

      service.getDenominations.mockReturnValueOnce(
        of({
          ...denominations,
          historyId: 'CASHIER_TRANSACTION:12',
          operationDenominations: [],
          changeDenominations: []
        })
      );
      component.printSummary();
      jest.runOnlyPendingTimers();
      expect(text('.history-receipt')).toContain('Transaction SummaryNot a receipt');
      expect(text('.history-receipt')).not.toContain('copy of the original receipt');
      expect(print).toHaveBeenCalledTimes(1);
    });

    it('does not print a summary when the recorded data cannot be loaded', () => {
      jest.useFakeTimers();
      const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
      show({ historyId: 'CASHIER_TRANSACTION:12', receiptSupported: false });
      service.getDenominations.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
      component.printSummary();
      jest.runOnlyPendingTimers();
      expect(component.receiptError).toBe('transactionHistory.errors.receiptForbidden');
      expect(print).not.toHaveBeenCalled();
    });

    it('marks the selected row and retries a failed detail for that row', () => {
      service.getDetail.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      component.openDetail(item);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('tr[aria-current="true"]').textContent).toContain('SP-7');

      fixture.nativeElement.querySelector('.message.error-state button').click();
      fixture.detectChanges();
      expect(service.getDetail).toHaveBeenLastCalledWith(item.historyId);
      expect(component.detail).toEqual(detail);
      expect(component.detailError).toBe('');
    });
  });
});
