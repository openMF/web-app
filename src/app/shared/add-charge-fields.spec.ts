/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { AddChargeFixedDepositsAccountComponent } from 'app/deposits/fixed-deposits/fixed-deposits-account-actions/add-charge-fixed-deposits-account/add-charge-fixed-deposits-account.component';
import { AddChargeRecurringDepositsAccountComponent } from 'app/deposits/recurring-deposits/recurring-deposits-account-actions/add-charge-recurring-deposits-account/add-charge-recurring-deposits-account.component';
import { AddChargeSavingsAccountComponent } from 'app/savings/saving-account-actions/add-charge-savings-account/add-charge-savings-account.component';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';

const forms: [
  string,
  Type<any>,
  string
][] = [
  [
    'savings',
    AddChargeSavingsAccountComponent,
    'savingsChargeForm'
  ],
  [
    'fixed deposit',
    AddChargeFixedDepositsAccountComponent,
    'fixedDepositsChargeForm'
  ],
  [
    'recurring deposit',
    AddChargeRecurringDepositsAccountComponent,
    'recurringDepositsChargeForm'
  ]
];

describe.each(forms)('Add Charge on a %s account', (_, component, formName) => {
  it('shows the amount and the due date when the charge details arrive', () => {
    const chargeDetails$ = new Subject<any>();
    const actionData = { chargeOptions: [{ id: 1, name: 'Service fee', currency: { name: 'US Dollar' } }] };
    const params = { savingAccountId: '4', fixedDepositAccountId: '7', recurringDepositAccountId: '8' };
    TestBed.configureTestingModule({
      imports: [
        component,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              savingsAccountActionData: actionData,
              fixedDepositsAccountActionData: actionData,
              recurringDepositsAccountActionData: actionData
            }),
            snapshot: { params },
            parent: { snapshot: { params } }
          }
        },
        { provide: SavingsService, useValue: { getChargeTemplate: () => chargeDetails$ } },
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2030, 0, 1) } },
        { provide: Dates, useValue: {} }
      ]
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    const inputs = () =>
      Array.from(fixture.nativeElement.querySelectorAll('input'), (input: HTMLInputElement) =>
        input.getAttribute('formControlName')
      );

    fixture.componentInstance[formName].controls.chargeId.setValue(1);
    fixture.detectChanges();
    expect(inputs()).toEqual([]);

    chargeDetails$.next({
      amount: 25,
      chargeCalculationType: { id: 1 },
      chargeTimeType: { id: 2, value: 'Specified due date' }
    });
    fixture.detectChanges();

    expect(inputs()).toEqual([
      'amount',
      'dueDate'
    ]);
  });
});
