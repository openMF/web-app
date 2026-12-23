/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { UntypedFormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { SettingsService } from 'app/settings/settings.service';

import { RecurringDepositProductChargesStepComponent } from './recurring-deposit-product-charges-step.component';

describe('RecurringDepositProductChargesStepComponent', () => {
  it('shows the charge calculation type and time type in Spanish', () => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DecimalPipe,
        { provide: SettingsService, useValue: { decimals: '2' } },
        { provide: MatDialog, useValue: {} },
        { provide: CdkStepper, useValue: { next: jest.fn(), previous: jest.fn() } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: { catalogs: { Flat: 'Monto fijo', 'Withdrawal Fee': 'Comisión por retiro' } }
    });
    translate.use('es');
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight, faPlus, faTrash);
    const fixture = TestBed.createComponent(RecurringDepositProductChargesStepComponent);
    fixture.componentInstance.recurringDepositProductsTemplate = {
      id: 7,
      chargeOptions: [],
      charges: [
        {
          id: 1,
          name: 'Withdrawal Fee',
          amount: 10,
          currency: { code: 'USD', displaySymbol: '$' },
          chargeCalculationType: { value: 'Flat' },
          chargeTimeType: { value: 'Withdrawal Fee' }
        }
      ]
    };
    fixture.componentInstance.currencyCode = new UntypedFormControl('USD');
    fixture.detectChanges();

    const cell = (column: string) => fixture.nativeElement.querySelector(`td.mat-column-${column}`).textContent.trim();
    expect(cell('chargeCalculationType')).toBe('Monto fijo');
    expect(cell('chargeTimeType')).toBe('Comisión por retiro');
  });
});
