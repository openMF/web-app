/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from '../core/authentication/authentication.service';
import { environment } from '../../environments/environment';
import { FixedDepositGeneralTabComponent } from './fixed-deposit-products/view-fixed-deposit-product/fixed-deposit-general-tab/fixed-deposit-general-tab.component';
import { RecurringDepositGeneralTabComponent } from './recurring-deposit-products/view-recurring-deposit-product/recurring-deposit-general-tab/recurring-deposit-general-tab.component';

/** Just enough of a product for the General tab template to render. */
const option = { value: '' };
const product = {
  currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
  charges: [] as unknown[],
  minDepositTermType: option,
  maxDepositTermType: option,
  inMultiplesOfDepositTermType: option,
  inMultipleOfDepositTermType: option,
  interestCompoundingPeriodType: option,
  interestPostingPeriodType: option,
  interestCalculationType: option,
  interestCalculationDaysInYearType: option,
  lockinPeriodFrequencyType: option,
  preClosurePenalInterestOnType: option
};

describe('Deposit product Edit button', () => {
  const initialRBAC = environment.productionModeEnableRBAC;

  function editButton(component: Type<unknown>, routeData: object, permissions: string[]): HTMLElement | null {
    TestBed.configureTestingModule({
      imports: [
        component,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { data: of(routeData) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit);
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button[mat-raised-button]');
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = initialRBAC;
  });

  describe('on the fixed deposit product General tab', () => {
    const routeData = { fixedDepositProduct: product, fixedDepositProductsTemplate: {} };

    it('is shown to a user with UPDATE_FIXEDDEPOSITPRODUCT', () => {
      expect(editButton(FixedDepositGeneralTabComponent, routeData, ['UPDATE_FIXEDDEPOSITPRODUCT'])).not.toBeNull();
    });

    it('is hidden from a user who only has UPDATE_SAVINGSPRODUCT', () => {
      expect(editButton(FixedDepositGeneralTabComponent, routeData, ['UPDATE_SAVINGSPRODUCT'])).toBeNull();
    });
  });

  describe('on the recurring deposit product General tab', () => {
    const routeData = { recurringDepositProduct: product, recurringDepositProductsTemplate: {} };

    it('is shown to a user with UPDATE_RECURRINGDEPOSITPRODUCT', () => {
      expect(
        editButton(RecurringDepositGeneralTabComponent, routeData, ['UPDATE_RECURRINGDEPOSITPRODUCT'])
      ).not.toBeNull();
    });

    it('is hidden from a user who can only read recurring deposit products', () => {
      expect(editButton(RecurringDepositGeneralTabComponent, routeData, ['READ_RECURRINGDEPOSITPRODUCT'])).toBeNull();
    });
  });
});
