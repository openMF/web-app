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
import { LoanReamortizeComponent } from './loan-reamortize.component';

// The re-amortize preview dialog shows the repayment schedule, which imports jspdf for its PDF export.
jest.mock('jspdf', () => ({ jsPDF: class {} }));

describe('LoanReamortizeComponent', () => {
  let loansService: { submitLoanActionButton: jest.Mock; getReAmortizePreview: jest.Mock };

  function createComponent(interestHandlingOptions?: { id: string; value: string }[]): LoanReamortizeComponent {
    loansService = {
      submitLoanActionButton: jest.fn(() => of({})),
      getReAmortizePreview: jest.fn(() => of({ currency: { code: 'USD' } }))
    };

    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } }, pathFromRoot: [] } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansService },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: {} },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new LoanReamortizeComponent());
    component.dataObject = { reAmortizationInterestHandlingOptions: interestHandlingOptions };
    jest.spyOn(component, 'gotoLoanView').mockImplementation(() => undefined);
    component.ngOnInit();
    return component;
  }

  const options = [
    { id: 'DEFAULT', value: 'Default' },
    { id: 'WAIVE_INTEREST', value: 'Waive Interest' }
  ];

  it('starts with the id of the first interest handling, so the list shows it as selected', () => {
    const component = createComponent(options);

    expect(component.reamortizeLoanForm.value.reAmortizationInterestHandling).toBe('DEFAULT');
  });

  it.each([
    { choice: 'the first interest handling', id: 'DEFAULT', select: false },
    { choice: 'another interest handling', id: 'WAIVE_INTEREST', select: true }
  ])('sends the id of $choice in the preview and on submit', ({ id, select }) => {
    const component = createComponent(options);
    if (select) {
      component.reamortizeLoanForm.patchValue({ reAmortizationInterestHandling: id });
    }

    component.preview();
    component.submit();

    expect(loansService.getReAmortizePreview.mock.calls[0][1].reAmortizationInterestHandling).toBe(id);
    expect(loansService.submitLoanActionButton.mock.calls[0][1].reAmortizationInterestHandling).toBe(id);
  });

  it('starts empty when Fineract sends no interest handling options', () => {
    const component = createComponent();

    expect(component.reamortizeLoanForm.value.reAmortizationInterestHandling).toBeNull();
  });
});
