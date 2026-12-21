/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowDown, faArrowUp } from '@fortawesome/free-solid-svg-icons';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { TransactionsComponent } from './transactions.component';

describe('Cashier TransactionsComponent', () => {
  let fixture: ComponentFixture<TransactionsComponent>;
  let summary$: Subject<any>;
  let organizationService: { getCashierSummaryAndTransactions: jest.Mock };

  const cashierSummary = {
    officeName: 'Synthetic Branch',
    tellerName: 'Synthetic Teller',
    cashierName: 'Synthetic Cashier',
    netCash: 700,
    sumCashAllocation: 1000,
    sumInwardCash: 0,
    sumOutwardCash: 0,
    sumCashSettlement: 300,
    cashierTransactions: {
      totalFilteredRecords: 2,
      pageItems: [
        { txnDate: '2026-12-01', txnType: { value: 'Allocate Cash' }, txnAmount: 1000 },
        { txnDate: '2026-12-02', txnType: { value: 'Settle Cash' }, txnAmount: 300 }
      ]
    }
  };

  beforeEach(async () => {
    summary$ = new Subject<any>();
    organizationService = { getCashierSummaryAndTransactions: jest.fn(() => summary$) };

    await TestBed.configureTestingModule({
      imports: [
        TransactionsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ currencies: { selectedCurrencyOptions: [{ code: 'USD', name: 'US Dollar' }] } }),
            snapshot: { params: {} },
            parent: {
              snapshot: { params: { id: '5' } },
              parent: { parent: { snapshot: { params: { id: '2' } } } }
            }
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: 2 }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] as string[] }) }
        },
        provideNoopAnimations()
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faArrowUp, faArrowDown);
    fixture = TestBed.createComponent(TransactionsComponent);
    fixture.detectChanges();
  });

  it('shows the cashier summary and transaction rows after a currency is chosen', async () => {
    fixture.componentInstance.currencySelector.setValue('USD');
    fixture.detectChanges();
    // The server answers after the select has already been rendered.
    summary$.next(cashierSummary);
    fixture.detectChanges();
    // The table data source emits the first page after the paginator is attached.
    await fixture.whenStable();
    fixture.detectChanges();

    expect(organizationService.getCashierSummaryAndTransactions).toHaveBeenCalledWith('2', '5', 'USD', 0, 100);
    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('Synthetic Cashier');
    const rows = Array.from(page.querySelectorAll('tr.mat-mdc-row')).map((row) => row.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Allocate Cash');
    expect(rows[1]).toContain('Settle Cash');
    expect(page.querySelector('mat-paginator').textContent).toContain('1 – 2 of 2');
  });

  const allocation = (txnDate: string, txnAmount: number) => ({
    txnDate,
    txnType: { value: 'Allocate Cash' },
    txnAmount
  });
  const answer = (pageItems: any[], totalFilteredRecords: number) =>
    of({ ...cashierSummary, cashierTransactions: { totalFilteredRecords, pageItems } });
  // Fineract develop returns at most 100 transactions per request.
  const fullPage = Array.from({ length: 100 }, (_, index) => allocation('2026-12-01', index + 1));
  const lastPage = [
    allocation('2026-12-02', 101),
    allocation('2026-12-03', 102)
  ];

  async function chooseCurrency(currencyCode: string) {
    fixture.componentInstance.currencySelector.setValue(currencyCode);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('loads every page of transactions, so the newest ones are not left out', async () => {
    organizationService.getCashierSummaryAndTransactions
      .mockReturnValueOnce(answer(fullPage, 102))
      .mockReturnValueOnce(answer(lastPage, 102));

    await chooseCurrency('USD');

    expect(organizationService.getCashierSummaryAndTransactions).toHaveBeenNthCalledWith(1, '2', '5', 'USD', 0, 100);
    expect(organizationService.getCashierSummaryAndTransactions).toHaveBeenNthCalledWith(2, '2', '5', 'USD', 100, 100);
    expect(fixture.componentInstance.dataSource.data).toHaveLength(102);
    expect(fixture.nativeElement.querySelector('mat-paginator').textContent).toContain('of 102');
  });

  it('keeps loading after a full page, because on MySQL the total is the size of the page', async () => {
    organizationService.getCashierSummaryAndTransactions
      .mockReturnValueOnce(answer(fullPage, 100))
      .mockReturnValueOnce(answer(lastPage, 2));

    await chooseCurrency('USD');

    expect(organizationService.getCashierSummaryAndTransactions).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.dataSource.data).toHaveLength(102);
  });

  it('drops the pages of a currency that is no longer chosen', async () => {
    const usd$ = new Subject<any>();
    organizationService.getCashierSummaryAndTransactions.mockReturnValueOnce(usd$).mockReturnValueOnce(
      of({
        ...cashierSummary,
        netCash: 50,
        cashierTransactions: { totalFilteredRecords: 1, pageItems: [allocation('2026-12-05', 50)] }
      })
    );

    fixture.componentInstance.currencySelector.setValue('USD');
    await chooseCurrency('EUR');
    usd$.next({ ...cashierSummary, cashierTransactions: { totalFilteredRecords: 2, pageItems: lastPage } });
    fixture.detectChanges();

    expect(organizationService.getCashierSummaryAndTransactions).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.cashierData.netCash).toBe(50);
    expect(fixture.componentInstance.dataSource.data).toHaveLength(1);
  });

  it('does not show the previous currency when the next one fails to load', async () => {
    organizationService.getCashierSummaryAndTransactions
      .mockReturnValueOnce(answer(lastPage, 2))
      .mockReturnValueOnce(throwError(() => new Error('500')));

    await chooseCurrency('USD');
    expect(fixture.componentInstance.dataSource.data).toHaveLength(2);
    await chooseCurrency('EUR');

    expect(fixture.componentInstance.cashierData).toBeNull();
    expect(fixture.componentInstance.dataSource.data).toEqual([]);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
  });

  it.each([
    { format: 'the text dates Fineract sends', first: '2026-12-01', second: '2026-12-02' },
    { format: 'the [year, month, day] arrays of Fineract 1.10 and older', first: [
        2026,
        12,
        1
      ], second: [
        2026,
        12,
        2
      ] }
  ])('sorts the rows by date with $format when the Date header is clicked', async ({ first, second }) => {
    const [
      allocate,
      settle
    ] = cashierSummary.cashierTransactions.pageItems;
    fixture.componentInstance.currencySelector.setValue('USD');
    summary$.next({
      ...cashierSummary,
      cashierTransactions: {
        totalFilteredRecords: 2,
        pageItems: [
          { ...settle, txnDate: second },
          { ...allocate, txnDate: first }
        ]
      }
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const rowTypes = () =>
      Array.from(page.querySelectorAll('tr.mat-mdc-row td:nth-child(2)')).map((cell) => cell.textContent.trim());
    expect(rowTypes()).toEqual([
      'Settle Cash',
      'Allocate Cash'
    ]);

    (page.querySelector('th.mat-column-date .mat-sort-header-container') as HTMLElement).click();
    fixture.detectChanges();
    expect(rowTypes()).toEqual([
      'Allocate Cash',
      'Settle Cash'
    ]);
  });
});
