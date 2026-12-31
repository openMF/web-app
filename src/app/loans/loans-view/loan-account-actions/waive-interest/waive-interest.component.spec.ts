/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { WaiveInterestComponent } from './waive-interest.component';

describe('WaiveInterestComponent', () => {
  let fixture: ComponentFixture<WaiveInterestComponent>;
  let submitLoanActionButton: jest.Mock;
  let navigate: jest.SpyInstance;

  beforeEach(async () => {
    submitLoanActionButton = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        WaiveInterestComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideAnimationsAsync(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '2' } }, pathFromRoot: [] } },
        { provide: LoansService, useValue: { submitLoanActionButton } },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 30), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: (value: number[]) => new Date(value[0], value[1] - 1, value[2]),
            // Only a date picked in the form can be formatted; text means it was formatted before.
            formatDate: (date: unknown) => (date instanceof Date ? '01 November 2026' : 'formatted twice')
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(WaiveInterestComponent);
    // The interest of the first instalment, as the waive interest template suggests it.
    fixture.componentRef.setInput('dataObject', {
      amount: 10,
      date: [
        2026,
        11,
        1
      ],
      currency: { code: 'USD', decimalPlaces: 2 }
    });
    fixture.detectChanges();
  });

  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

  it('waives the interest once when Submit is clicked again before Fineract answers', () => {
    const waived = new Subject<any>();
    submitLoanActionButton.mockReturnValue(waived);

    submitButton().click();
    submitButton().click();
    fixture.detectChanges();

    expect(submitLoanActionButton).toHaveBeenCalledTimes(1);
    expect(submitLoanActionButton).toHaveBeenCalledWith(
      '2',
      {
        transactionAmount: 10,
        transactionDate: '01 November 2026',
        note: '',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      'waiveinterest'
    );
    expect(submitButton().disabled).toBe(true);

    waived.next({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('lets the user send the waiver again after Fineract refuses it', () => {
    const refused = new Subject<any>();
    submitLoanActionButton.mockReturnValueOnce(refused).mockReturnValueOnce(of({ resourceId: 5 }));
    const pickedDate = fixture.componentInstance.loanInterestForm.value.transactionDate;
    expect(pickedDate).toBeInstanceOf(Date);

    submitButton().click();
    // Render the pending state first, so only the error handler can enable Submit again.
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);
    refused.error(new Error('Refused'));
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);
    // The date is formatted on a copy, so the form keeps the Date the user picked.
    expect(fixture.componentInstance.loanInterestForm.value.transactionDate).toBe(pickedDate);

    submitButton().click();

    expect(submitLoanActionButton).toHaveBeenCalledTimes(2);
    expect(submitLoanActionButton.mock.calls[1][1]).toEqual(submitLoanActionButton.mock.calls[0][1]);
    expect(submitLoanActionButton.mock.calls[1][1].transactionDate).toBe('01 November 2026');
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
