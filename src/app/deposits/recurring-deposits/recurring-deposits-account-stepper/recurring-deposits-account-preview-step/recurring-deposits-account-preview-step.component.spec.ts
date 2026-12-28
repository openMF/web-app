/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { TestBed } from '@angular/core/testing';
import { CdkStepper } from '@angular/cdk/stepper';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';

import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

import { RecurringDepositsAccountPreviewStepComponent } from './recurring-deposits-account-preview-step.component';

registerLocaleData(localeEN);

describe('RecurringDepositsAccountPreviewStepComponent', () => {
  /** Renders the Preview for the given account data. */
  function render(accountData: any): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        Dates,
        DatePipe,
        DecimalPipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', decimals: 2 } },
        provideRouter([]),
        { provide: CdkStepper, useValue: { previous: jest.fn() } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faEye, faEyeSlash);
    const fixture = TestBed.createComponent(RecurringDepositsAccountPreviewStepComponent);
    fixture.componentInstance.recurringDepositsAccountTemplate = { productOptions: [] };
    fixture.componentInstance.recurringDepositsAccountProductTemplate = {
      currency: {},
      accountChart: { chartSlabs: [] }
    };
    fixture.componentInstance.recurringDepositAccountData = accountData;
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  /** Returns the shown Recurring Deposit Amount, or null when the row is hidden. */
  function shownAmount(amount: number): string | null {
    const page = render({ charges: [], mandatoryRecommendedDepositAmount: amount });
    const row = Array.from<HTMLElement>(page.querySelectorAll('div.layout-row')).find((div) =>
      div.textContent.includes('labels.inputs.Recurring Deposit Amount')
    );
    return row ? row.querySelector('span.flex-60').textContent.trim() : null;
  }

  it('shows a recurring deposit amount of 0', () => {
    expect(shownAmount(0)).toBe('0.00');
  });

  it('shows the recurring deposit amount', () => {
    expect(shownAmount(50.25)).toBe('50.25');
  });

  it('shows the fee day of a product fee as a day and month', () => {
    const page = render({
      charges: [
        {
          name: 'Monthly Fee',
          amount: 7,
          currency: { displaySymbol: '$' },
          chargeCalculationType: { value: 'Flat' },
          chargeTimeType: { value: 'Monthly Fee' },
          feeOnMonthDay: [
            3,
            1
          ]
        }
      ]
    });

    expect(page.querySelector('td.mat-column-date')!.textContent!.trim()).toBe('01 March');
  });
});
