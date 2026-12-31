/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { SettingsService } from 'app/settings/settings.service';
import { FixedDepositAccountTermsStepComponent } from './fixed-deposit-account-terms-step.component';

describe('FixedDepositAccountTermsStepComponent', () => {
  /** A fixed deposit product as the account template for a new application returns it. */
  const productTemplate = {
    currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 },
    interestCompoundingPeriodType: { id: 4 },
    interestPostingPeriodType: { id: 4 },
    interestCalculationType: { id: 1 },
    interestCalculationDaysInYearType: { id: 365 },
    minDepositTerm: 12,
    minDepositTermType: { id: 2 }
  };

  it('sends a typed deposit amount as a number, so 1000.50 in German is not saved as 100050', () => {
    TestBed.configureTestingModule({
      imports: [
        FixedDepositAccountTermsStepComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        // The Previous and Next buttons belong to the stepper of the create page.
        { provide: CdkStepper, useValue: {} },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 21) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    const fixture = TestBed.createComponent(FixedDepositAccountTermsStepComponent);
    fixture.componentRef.setInput('fixedDepositsAccountTemplate', {});
    fixture.componentRef.setInput('fixedDepositsAccountProductTemplate', productTemplate);
    fixture.detectChanges();

    const input: HTMLInputElement = fixture.nativeElement.querySelector('mifosx-input-amount input');
    input.value = '1000.50';
    input.dispatchEvent(new Event('input'));

    // The amount input holds the typed text, with a dot for the cents.
    expect(fixture.componentInstance.fixedDepositAccountTermsForm.value.depositAmount).toBe('1000.50');
    expect(fixture.componentInstance.fixedDepositAccountTerms.depositAmount).toBe(1000.5);
  });
});
