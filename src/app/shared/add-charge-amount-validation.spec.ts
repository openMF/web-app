/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AddClientChargeComponent } from 'app/clients/clients-view/client-actions/add-client-charge/add-client-charge.component';
import { AddChargeSavingsAccountComponent } from 'app/savings/saving-account-actions/add-charge-savings-account/add-charge-savings-account.component';
import { AddChargeFixedDepositsAccountComponent } from 'app/deposits/fixed-deposits/fixed-deposits-account-actions/add-charge-fixed-deposits-account/add-charge-fixed-deposits-account.component';
import { AddChargeRecurringDepositsAccountComponent } from 'app/deposits/recurring-deposits/recurring-deposits-account-actions/add-charge-recurring-deposits-account/add-charge-recurring-deposits-account.component';
import { ClientActionNotifierService } from 'app/clients/clients-view/client-actions/client-action-notifier.service';
import { ClientsService } from 'app/clients/clients.service';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const forms: [
  string,
  Type<any>,
  string
][] = [
  [
    'client',
    AddClientChargeComponent,
    'clientChargeForm'
  ],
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

describe.each(forms)('Add %s charge amount', (_name, componentType, formName) => {
  let amount: any;

  beforeEach(async () => {
    const actionData = { chargeOptions: [] as any[] };
    const snapshot = { params: { clientId: '1', savingAccountId: '1', fixedDepositAccountId: '1' } };

    await TestBed.configureTestingModule({
      imports: [
        componentType,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              clientActionData: actionData,
              savingsAccountActionData: actionData,
              fixedDepositsAccountActionData: actionData,
              recurringDepositsAccountActionData: actionData
            }),
            snapshot,
            parent: { snapshot }
          }
        },
        { provide: ClientsService, useValue: { getChargeAndTemplate: jest.fn(() => of({})) } },
        { provide: SavingsService, useValue: { getChargeTemplate: jest.fn(() => of({})) } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 8, 1) }
        },
        { provide: AuthenticationService, useValue: { getCredentials: jest.fn(() => ({ permissions: [] })) } },
        { provide: ClientActionNotifierService, useValue: { notifyAndNavigate: jest.fn() } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '01 September 2026') } },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(componentType);
    fixture.detectChanges();
    amount = (fixture.componentInstance as any)[formName].controls.amount;
  });

  it.each([
    -50,
    0
  ])('should reject %s', (value) => {
    amount.setValue(value);

    expect(amount.hasError('greaterThanZero')).toBe(true);
  });

  it('should accept a positive amount', () => {
    amount.setValue(0.5);

    expect(amount.valid).toBe(true);
  });
});
