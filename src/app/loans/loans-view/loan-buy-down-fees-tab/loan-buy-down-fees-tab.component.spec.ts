/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';
import { LoansService } from '../../loans.service';
import { LoanBuyDownFeesTabComponent } from './loan-buy-down-fees-tab.component';

/** Renders the tab below a parent, as the app does, so only a tab marked for check is refreshed. */
@Component({
  template: '<mifosx-loan-buy-down-fees-tab></mifosx-loan-buy-down-fees-tab>',
  imports: [LoanBuyDownFeesTabComponent]
})
class HostComponent {}

describe('LoanBuyDownFeesTabComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let fees: Subject<any>;

  beforeEach(() => {
    fees = new Subject<any>();
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { snapshot: { data: { loanId: '10' } } } },
        { provide: LoansService, useValue: { getBuyDownFeeData: () => fees } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', decimals: '2' }
        }
      ]
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  const spinner = () => fixture.nativeElement.querySelector('mat-spinner[role="progressbar"]');
  const rows = () => fixture.nativeElement.querySelectorAll('tr[mat-row]');

  it('shows the fees when they arrive', () => {
    expect(spinner()).not.toBeNull();

    fees.next([{ buyDownFeeDate: [
          2026,
          10,
          5
        ], buyDownFeeAmount: 50, amortizedAmount: 20 }]);
    fixture.detectChanges();

    expect(spinner()).toBeNull();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('05 October 2026');
    expect(rows()[0].textContent).toContain('50');
  });

  it.each([
    [
      'the loan has no fees',
      () => fees.next([])
    ],
    [
      'the fees cannot be loaded',
      () => fees.error(new Error('Server error'))
    ]
  ])('stops loading and says that there is no data when %s', (_case, answer) => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    answer();
    fixture.detectChanges();

    expect(spinner()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('labels.messages.No Data Found');
  });
});
