/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';

import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { ApplyAnnualFeesSavingsAccountComponent } from './apply-annual-fees-savings-account.component';

describe('ApplyAnnualFeesSavingsAccountComponent', () => {
  const monthlyFee = { id: 3, name: 'Monthly Fee', amount: 5, chargeTimeType: { code: 'chargeTimeType.monthlyFee' } };
  const annualFee = {
    id: 7,
    name: 'Cuota anual - MXN',
    amount: 25,
    chargeTimeType: { code: 'chargeTimeType.annualFee' }
  };
  let executeSavingsAccountChargesCommand: jest.Mock;

  const setup = async (savingsAccountActionData: any) => {
    executeSavingsAccountChargesCommand = jest.fn(() => of({}));
    await TestBed.configureTestingModule({
      imports: [
        ApplyAnnualFeesSavingsAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { savingAccountId: '1' } }, data: of({ savingsAccountActionData }) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SavingsService, useValue: { executeSavingsAccountChargesCommand } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 18), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '18 December 2026') } },
        provideNativeDateAdapter()
      ]
    }).compileComponents();

    const component = TestBed.createComponent(ApplyAnnualFeesSavingsAccountComponent).componentInstance;
    component.ngOnInit();
    return component;
  };

  it('takes the charge and amount from the annual fee charge, whatever its name', async () => {
    const component = await setup({ charges: [
        monthlyFee,
        annualFee
      ] });

    expect(component.chargeId).toBe(7);
    expect(component.applyAnnualFeesForm.value.amount).toBe(25);
  });

  it('opens without an error when the account has no charges', async () => {
    const component = await setup({});

    expect(component.chargeId).toBeUndefined();
  });

  it('pays the annual fee charge on submit', async () => {
    const component = await setup({ charges: [annualFee] });
    component.applyAnnualFeesForm.patchValue({ dueDate: new Date(2026, 11, 18) });

    component.submit();

    expect(executeSavingsAccountChargesCommand).toHaveBeenCalledWith(
      '1',
      'paycharge',
      expect.objectContaining({ amount: 25, dueDate: '18 December 2026' }),
      7
    );
  });
});
