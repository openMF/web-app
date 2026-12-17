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
import { Subject, of } from 'rxjs';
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
      pageItems: [
        { txnDate: [
            2026,
            12,
            1
          ], txnType: { value: 'Allocate Cash' }, txnAmount: 1000 },
        { txnDate: [
            2026,
            12,
            2
          ], txnType: { value: 'Settle Cash' }, txnAmount: 300 }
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

    expect(organizationService.getCashierSummaryAndTransactions).toHaveBeenCalledWith('2', '5', 'USD');
    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('Synthetic Cashier');
    const rows = Array.from(page.querySelectorAll('tr.mat-mdc-row')).map((row) => row.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Allocate Cash');
    expect(rows[1]).toContain('Settle Cash');
    expect(page.querySelector('mat-paginator').textContent).toContain('1 – 2 of 2');
  });

  it('sorts the rows by date when the Date header is clicked', async () => {
    const [
      first,
      second
    ] = cashierSummary.cashierTransactions.pageItems;
    fixture.componentInstance.currencySelector.setValue('USD');
    summary$.next({ ...cashierSummary, cashierTransactions: { pageItems: [
          second,
          first
        ] } });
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
