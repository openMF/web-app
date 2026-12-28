/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';

import { environment } from 'environments/environment';
import { SavingsService } from '../savings.service';
import { SavingsAccountViewComponent } from './savings-account-view.component';

describe('SavingsAccountViewComponent menu and actions', () => {
  let fixture: ComponentFixture<SavingsAccountViewComponent>;
  let component: SavingsAccountViewComponent;
  let router: { url: string; navigate: jest.Mock; navigateByUrl: jest.Mock };
  const originalFastPaymentFlag = environment.mifosInterbankTransfersEnabled;

  const savingsAccountData = (overrides: any = {}) => ({
    id: 87,
    clientId: 90,
    accountNo: '00000087',
    externalId: 'CR92037300110010000087',
    status: { value: 'Active' },
    subStatus: {
      block: false,
      blockCredit: false,
      blockDebit: false
    },
    summary: { availableBalance: 100 },
    currency: { code: 'CRC' },
    ...overrides
  });

  const setup = async (accountOverrides: any = {}) => {
    router = {
      url: '/clients/90/savings-accounts/87/general',
      navigate: jest.fn(),
      navigateByUrl: jest.fn(() => Promise.resolve(true))
    };

    await TestBed.configureTestingModule({
      imports: [
        SavingsAccountViewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              savingsAccountData: savingsAccountData(accountOverrides),
              savingsDatatables: []
            }),
            snapshot: {
              paramMap: {
                get: jest.fn(() => '87')
              }
            }
          }
        },
        {
          provide: Router,
          useValue: router
        },
        {
          provide: SavingsService,
          useValue: {}
        },
        {
          provide: MatDialog,
          useValue: {}
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SavingsAccountViewComponent);
    component = fixture.componentInstance;
    component.ngOnInit();
  };

  afterEach(() => {
    environment.mifosInterbankTransfersEnabled = originalFastPaymentFlag;
  });

  it('shows Link to payment system under More when the account has clientId', async () => {
    environment.mifosInterbankTransfersEnabled = true;
    await setup();

    expect(component.buttonConfig.options).toEqual(
      expect.arrayContaining([
        {
          name: 'Link to payment system',
          taskPermissionName: 'CREATE_ACCOUNTTRANSFER'
        }
      ])
    );
  });

  it('shows Link to payment system even when externalId is missing', async () => {
    environment.mifosInterbankTransfersEnabled = true;
    await setup({ externalId: undefined });

    expect(component.buttonConfig.options.map((option) => option.name)).toContain('Link to payment system');
  });

  it.each([
    'CRC',
    'USD',
    'EUR',
    'INR'
  ])('shows Link to payment system for %s savings accounts', async (currencyCode) => {
    environment.mifosInterbankTransfersEnabled = true;
    await setup({ currency: { code: currencyCode } });

    expect(component.buttonConfig.options.map((option) => option.name)).toContain('Link to payment system');
  });

  it('hides Link to payment system when the feature flag is disabled', async () => {
    environment.mifosInterbankTransfersEnabled = false;
    await setup();

    expect(component.buttonConfig.options.map((option) => option.name)).not.toContain('Link to payment system');
  });

  it('hides Link to payment system when the account is not client owned', async () => {
    environment.mifosInterbankTransfersEnabled = true;
    await setup({ clientId: undefined });

    expect(component.buttonConfig.options.map((option) => option.name)).not.toContain('Link to payment system');
  });

  it('reuses savings action routing for Link to payment system', async () => {
    environment.mifosInterbankTransfersEnabled = true;
    await setup();

    component.doAction('Link to payment system');

    expect(router.navigate).toHaveBeenCalledWith(['actions/Link to payment system'], expect.any(Object));
  });

  describe('Apply Annual Fees option', () => {
    const charge = (name: string, code: string, isActive = true) => ({
      id: 1,
      name,
      amount: 25,
      isActive,
      chargeTimeType: { code }
    });
    const optionNames = () => component.buttonConfig.options.map((option) => option.name);

    it.each([
      'Annual Fee',
      'Cuota anual - MXN',
      'Annual fee - INR'
    ])('is offered for an annual fee charge named "%s"', async (name) => {
      await setup({ charges: [charge(name, 'chargeTimeType.annualFee')] });

      expect(optionNames().filter((option) => option === 'Apply Annual Fees')).toHaveLength(1);
    });

    it('is not offered for other charge types', async () => {
      await setup({ charges: [charge('Monthly Fee', 'chargeTimeType.monthlyFee')] });

      expect(optionNames()).not.toContain('Apply Annual Fees');
    });

    it('is not offered when the annual fee charge is inactive', async () => {
      await setup({ charges: [charge('Annual Fee', 'chargeTimeType.annualFee', false)] });

      expect(optionNames()).not.toContain('Apply Annual Fees');
    });
  });

  it('lets Transfer Funds and Interbank Transfer use the unused overdraft', async () => {
    // Overdraft up to 500 and already 200 below zero, so 300 is still free. Fineract sends 0 once a hold is released.
    await setup({
      allowOverdraft: true,
      overdraftLimit: 500,
      savingsAmountOnHold: 0,
      summary: { availableBalance: -200 }
    });

    component.doAction('Transfer Funds');
    component.doAction('Interbank Transfer');

    const route = ['transfer-funds/make-account-transfer'];
    expect(router.navigate).toHaveBeenNthCalledWith(1, route, expect.objectContaining({ state: { balance: 300 } }));
    expect(router.navigate).toHaveBeenNthCalledWith(2, route, expect.objectContaining({ state: { balance: 300 } }));
  });

  it('rounds the transfer limit to the currency', async () => {
    await setup({
      allowOverdraft: true,
      overdraftLimit: 200.2,
      summary: { availableBalance: 100.1 },
      currency: { code: 'USD', decimalPlaces: 2 }
    });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 300.3 } })
    );
  });

  it('uses the decimal places of the currency', async () => {
    await setup({
      allowOverdraft: true,
      overdraftLimit: 200.002,
      summary: { availableBalance: 100.001 },
      currency: { code: 'KWD', decimalPlaces: 3 }
    });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 300.003 } })
    );
  });

  it('leaves out the overdraft while an amount is on hold, as Fineract does', async () => {
    // Fineract then only checks the balance minus the hold.
    await setup({
      allowOverdraft: true,
      overdraftLimit: 500,
      savingsAmountOnHold: 30,
      summary: { availableBalance: 70 }
    });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 70 } })
    );
  });

  it('adds the overdraft to an account with an amount on hold when the minimum balance is enforced', async () => {
    await setup({
      allowOverdraft: true,
      overdraftLimit: 500,
      enforceMinRequiredBalance: true,
      savingsAmountOnHold: 30,
      summary: { availableBalance: 70 }
    });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 570 } })
    );
  });

  it('keeps back an enforced minimum balance, as Fineract does', async () => {
    // Fineract refuses a transfer that takes the balance below the minimum, so 50 of the 100 can go.
    await setup({ enforceMinRequiredBalance: true, minRequiredBalance: 50 });

    component.doAction('Transfer Funds');
    component.doAction('Interbank Transfer');

    const route = ['transfer-funds/make-account-transfer'];
    expect(router.navigate).toHaveBeenNthCalledWith(1, route, expect.objectContaining({ state: { balance: 50 } }));
    expect(router.navigate).toHaveBeenNthCalledWith(2, route, expect.objectContaining({ state: { balance: 50 } }));
  });

  it('takes the enforced minimum balance off the overdraft too', async () => {
    await setup({ allowOverdraft: true, overdraftLimit: 500, enforceMinRequiredBalance: true, minRequiredBalance: 50 });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 550 } })
    );
  });

  it('takes the enforced minimum balance off with an amount on hold', async () => {
    await setup({
      allowOverdraft: true,
      overdraftLimit: 500,
      enforceMinRequiredBalance: true,
      minRequiredBalance: 50,
      savingsAmountOnHold: 30,
      summary: { availableBalance: 70 }
    });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 520 } })
    );
  });

  it('keeps the available balance when the minimum balance is not enforced', async () => {
    await setup({ enforceMinRequiredBalance: false, minRequiredBalance: 50 });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 100 } })
    );
  });

  it('keeps the available balance when Fineract sends no overdraft limit', async () => {
    // Fineract leaves out a limit of 0.
    await setup({ allowOverdraft: true });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 100 } })
    );
  });

  it('hands over no limit when Fineract sends no available balance', async () => {
    await setup({ allowOverdraft: true, overdraftLimit: 500, summary: {} });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: undefined } })
    );
  });

  it('limits a transfer to the available balance when the account has no overdraft', async () => {
    await setup({ allowOverdraft: false, overdraftLimit: 500 });

    component.doAction('Transfer Funds');

    expect(router.navigate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ state: { balance: 100 } })
    );
  });
});
