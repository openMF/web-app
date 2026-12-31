/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { LoanProducts } from '../../loan-products';
import { LoanProductService } from '../../services/loan-product.service';
import { LoanProductSettingsStepComponent } from './loan-product-settings-step.component';

describe('LoanProductSettingsStepComponent - repayment reminder days', () => {
  it('starts empty for a new product, although the template holds the global days', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: {} },
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoanProductSettingsStepComponent());
    component.loanProductsTemplate = {
      amortizationType: { id: 1 },
      interestType: { id: 0 },
      interestCalculationPeriodType: { id: 1 },
      transactionProcessingStrategyOptions: [{ code: 'mifos-standard-strategy' }],
      daysInYearType: { id: 1 },
      daysInMonthType: { id: 1 },
      interestRecalculationNthDayTypeOptions: [],
      loanScheduleType: { code: LoanProducts.LOAN_SCHEDULE_TYPE_CUMULATIVE },
      chargeOffBehaviour: { id: 'REGULAR' },
      itemsByDefault: [
        { name: LoanProducts.DAYS_BEFORE_REPAYMENT_IS_DUE, value: 1 },
        { name: LoanProducts.DAYS_AFTER_REPAYMENT_IS_OVERDUE, value: 1 }
      ],
      dueDaysForRepaymentEvent: 1,
      overDueDaysForRepaymentEvent: 1
    };

    component.ngOnInit();

    expect(component.loanProductSettings).toMatchObject({
      useDueForRepaymentsConfigurations: false,
      dueDaysForRepaymentEvent: '',
      overDueDaysForRepaymentEvent: ''
    });
  });
});
