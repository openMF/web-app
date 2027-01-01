/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoanReagingComponent } from './loan-reaging.component';

// The re-age preview dialog shows the repayment schedule, which imports jspdf for its PDF export.
jest.mock('jspdf', () => ({ jsPDF: class {} }));

describe('LoanReagingComponent', () => {
  let loansServiceStub: {
    submitLoanActionButton: jest.Mock;
  };

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, without rendering the template.
   * @param languageCode The app language, which the page sends as the request locale.
   * @returns The initialised component, with every required field filled in.
   */
  function createComponent(languageCode = 'en'): LoanReagingComponent {
    loansServiceStub = {
      submitLoanActionButton: jest.fn(() => of({}))
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } }, pathFromRoot: [] } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 9, 17),
            maxFutureDate: new Date(2027, 0, 1),
            dateFormat: 'dd MMMM yyyy',
            language: { code: languageCode }
          }
        },
        { provide: Dates, useValue: { formatDate: () => '17 October 2026' } },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new LoanReagingComponent());
    component.dataObject = {
      reAgeReasonOptions: [],
      reAgeInterestHandlingOptions: [{ id: 'DEFAULT', value: 'Default' }],
      periodFrequencyOptions: [{ id: 'MONTHS', value: 'Months' }]
    };
    jest.spyOn(component, 'gotoLoanView').mockImplementation(() => undefined);
    component.ngOnInit();
    component.reagingLoanForm.patchValue({ frequencyType: 'MONTHS' });
    return component;
  }

  it('sends a typed transaction amount as a number, so 250.75 in German is not sent as 25075', () => {
    const component = createComponent('de');
    // The amount input gives the text the user typed.
    component.reagingLoanForm.controls['transactionAmount'].setValue('250.75');

    component.submit();

    const [
      loanId,
      data,
      command
    ] = loansServiceStub.submitLoanActionButton.mock.calls[0];
    expect(loanId).toBe('1');
    expect(command).toBe('reAge');
    expect(data.transactionAmount).toBe(250.75);
    expect(data.locale).toBe('de');
  });

  it('leaves the transaction amount out when none is given', () => {
    const component = createComponent('de');

    component.submit();

    expect(loansServiceStub.submitLoanActionButton.mock.calls[0][1]).not.toHaveProperty('transactionAmount');
  });

  it('starts with the id of the first interest handling, so the list shows it as selected', () => {
    const component = createComponent();

    expect(component.reagingLoanForm.value.reAgeInterestHandling).toBe('DEFAULT');

    component.submit();

    expect(loansServiceStub.submitLoanActionButton.mock.calls[0][1].reAgeInterestHandling).toBe('DEFAULT');
  });
});
