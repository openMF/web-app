/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { OnHoldFund, OnHoldFundsPage } from 'app/savings/models/on-hold-fund.model';
import { SavingsService } from 'app/savings/savings.service';
import { environment } from 'environments/environment';
import { OnHoldFundsTabComponent } from './on-hold-funds-tab.component';

describe('OnHoldFundsTabComponent', () => {
  const fund = (id: number, type: number, extra: Partial<OnHoldFund> = {}): OnHoldFund => ({
    id,
    amount: 40,
    transactionType: { id: type },
    transactionDate: [
      2026,
      11,
      2
    ],
    reversed: false,
    loanId: 11,
    loanAccountNo: '000000011',
    loanClientName: 'Asha Borrower',
    ...extra
  });
  const pageOf = (...pageItems: OnHoldFund[]): OnHoldFundsPage => ({ totalFilteredRecords: 30, pageItems });

  let parentData: BehaviorSubject<any>;
  let savingsService: { getOnHoldFunds: jest.Mock };
  let permissions: string[];
  let fixture: ComponentFixture<OnHoldFundsTabComponent>;

  const text = () => fixture.nativeElement.textContent as string;
  const rows = () => [...fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')] as HTMLElement[];

  function create(): void {
    TestBed.configureTestingModule({
      imports: [
        OnHoldFundsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { parent: { data: parentData } } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } },
        { provide: SavingsService, useValue: savingsService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    fixture = TestBed.createComponent(OnHoldFundsTabComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    permissions = ['READ_LOAN'];
    parentData = new BehaviorSubject({ savingsAccountData: { id: 8, currency: { code: 'USD' } } });
    savingsService = { getOnHoldFunds: jest.fn(() => of(pageOf(fund(2, 2), fund(1, 1, { amount: 200 })))) };
  });

  it('shows each hold and release with a link to its loan', () => {
    create();

    expect(savingsService.getOnHoldFunds).toHaveBeenCalledWith(8, 0, 10);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('labels.catalogs.Release');
    expect(rows()[1].textContent).toContain('labels.catalogs.Hold');
    expect(rows()[1].textContent).toContain('200.00');
    expect(rows()[0].textContent).toContain('Asha Borrower');
    expect(rows()[0].querySelector('a')?.getAttribute('href')).toBe('/loans/11/general');
  });

  it('shows no link when the loan is not known', () => {
    savingsService.getOnHoldFunds.mockReturnValue(of(pageOf(fund(1, 1, { loanId: 0, loanAccountNo: undefined }))));
    create();

    expect(rows()[0].querySelector('a')).toBeNull();
  });

  it.each([
    [
      ['READ_SAVINGSACCOUNT'],
      false
    ],
    [
      ['ALL_FUNCTIONS_READ'],
      true
    ],
    [
      ['ALL_FUNCTIONS'],
      true
    ]
  ])('links the loan only when the user may read loans: %j', (granted, linked) => {
    permissions = granted;
    create();

    expect(rows()[0].textContent).toContain('000000011');
    expect(!!rows()[0].querySelector('a')).toBe(linked);
  });

  it('requests another page, and the first one again when the page size changes', () => {
    create();

    fixture.componentInstance.changePage({ pageIndex: 2, pageSize: 10, length: 30 });
    expect(savingsService.getOnHoldFunds).toHaveBeenLastCalledWith(8, 2, 10);

    fixture.componentInstance.changePage({ pageIndex: 2, pageSize: 25, length: 30 });
    expect(savingsService.getOnHoldFunds).toHaveBeenLastCalledWith(8, 0, 25);
  });

  it('shows an error instead of an empty list when the request fails, and can retry', () => {
    savingsService.getOnHoldFunds.mockReturnValueOnce(throwError(() => new Error('500')));
    create();

    expect(text()).toContain('labels.text.On hold funds could not be loaded');
    expect(text()).not.toContain('labels.text.No savings were put on hold for a loan');

    fixture.nativeElement.querySelector('.load-error button').click();
    fixture.detectChanges();

    expect(text()).not.toContain('labels.text.On hold funds could not be loaded');
    expect(rows()).toHaveLength(2);
  });

  it('masks the borrower name when client data is hidden', () => {
    const hide = environment.complianceHideClientData;
    environment.complianceHideClientData = true;
    try {
      create();
      expect(rows()[0].textContent).toContain('A*** B*******');
      expect(text()).not.toContain('Asha Borrower');
    } finally {
      environment.complianceHideClientData = hide;
    }
  });

  it('says when nothing was put on hold', () => {
    savingsService.getOnHoldFunds.mockReturnValue(of({ totalFilteredRecords: 0, pageItems: [] }));
    create();

    expect(text()).toContain('labels.text.No savings were put on hold for a loan');
  });

  it('starts from the first page of the next account and drops the late answer of the previous one', () => {
    create();
    const late = new Subject<OnHoldFundsPage>();
    savingsService.getOnHoldFunds.mockReturnValueOnce(late);
    fixture.componentInstance.changePage({ pageIndex: 1, pageSize: 10, length: 30 });

    savingsService.getOnHoldFunds.mockReturnValueOnce(of(pageOf(fund(9, 1))));
    parentData.next({ savingsAccountData: { id: 20, currency: { code: 'EUR' } } });
    late.next(pageOf(fund(3, 1), fund(4, 1)));
    fixture.detectChanges();

    expect(savingsService.getOnHoldFunds).toHaveBeenLastCalledWith(20, 0, 10);
    expect(rows()).toHaveLength(1);
  });
});
