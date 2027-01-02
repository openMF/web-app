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
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { ForceWithdrawalSetting } from '../models/force-withdrawal-setting.model';
import { SavingsService } from '../savings.service';
import { SavingsAccountViewComponent } from './savings-account-view.component';

describe('SavingsAccountViewComponent menu and actions', () => {
  let fixture: ComponentFixture<SavingsAccountViewComponent>;
  let component: SavingsAccountViewComponent;
  let router: { url: string; navigate: jest.Mock; navigateByUrl: jest.Mock };
  let permissions: string[] = [];
  let getForceWithdrawalSetting: jest.Mock;
  const dismissSnackBar = jest.fn();
  const openSnackBar = jest.fn(() => ({ onAction: () => retry, dismiss: dismissSnackBar }));
  let retry: Subject<void>;
  const originalFastPaymentFlag = environment.mifosInterbankTransfersEnabled;
  const originalRbacFlag = environment.productionModeEnableRBAC;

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

  let routeData: BehaviorSubject<{ savingsAccountData: any; savingsDatatables: any[] }>;

  const setup = async (accountOverrides: any = {}, forceWithdrawalEnabled = false) => {
    routeData = new BehaviorSubject({
      savingsAccountData: savingsAccountData(accountOverrides),
      savingsDatatables: []
    });
    getForceWithdrawalSetting = jest.fn(() => of({ enabled: forceWithdrawalEnabled, limit: 100 }));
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
            data: routeData,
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
          useValue: { getForceWithdrawalSetting }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions }) }
        },
        {
          provide: MatSnackBar,
          useValue: { open: openSnackBar }
        },
        {
          provide: MatDialog,
          useValue: {}
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SavingsAccountViewComponent);
    component = fixture.componentInstance;
  };

  afterEach(() => {
    environment.mifosInterbankTransfersEnabled = originalFastPaymentFlag;
    environment.productionModeEnableRBAC = originalRbacFlag;
  });

  it('updates the tabs and the actions when the router reuses the page for another account', async () => {
    await setup({ status: { value: 'Submitted and pending approval' } });
    expect(component.isActive).toBe(false);
    const names = () => component.buttonConfig.singleButtons.map((button) => button.name);
    expect(names()).toContain('Approve');

    routeData.next({ savingsAccountData: savingsAccountData({ id: 88 }), savingsDatatables: [] });

    expect(component.isActive).toBe(true);
    expect(names()).not.toContain('Approve');
  });

  it('offers the aliases with permission, whatever the status of the account', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_INTERID'];
    await setup({ status: { value: 'Closed' } });
    expect(component.isActive).toBe(false);
    expect(component.showAliases).toBe(true);

    TestBed.resetTestingModule();
    permissions = ['CREATE_INTERID'];
    await setup();
    expect(component.showAliases).toBe(false);
  });

  it('offers the acquisition status of a client account before and after its activation, with permission', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = [
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT',
      'READ_ENROLLMENT_STATUS'
    ];
    await setup({ status: { value: 'Submitted and pending approval' } });
    expect(component.isActive).toBe(false);
    expect(component.showAcquisitionStatus).toBe(true);

    TestBed.resetTestingModule();
    await setup();
    expect(component.showAcquisitionStatus).toBe(true);

    TestBed.resetTestingModule();
    await setup({ clientId: undefined });
    expect(component.showAcquisitionStatus).toBe(false);

    TestBed.resetTestingModule();
    permissions = ['READ_SAVINGSACCOUNT'];
    await setup();
    expect(component.showAcquisitionStatus).toBe(false);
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

  it.each([
    true,
    false
  ])('offers Force Withdrawal only when the setting is on (%s)', async (enabled) => {
    await setup({}, enabled);

    expect(component.buttonConfig.singleButtons.some((button) => button.name === 'Force Withdrawal')).toBe(enabled);
    expect(component.buttonConfig.singleButtons.some((button) => button.name === 'Withdrawal')).toBe(true);
  });

  it('offers Force Withdrawal again after the data of the page is refreshed', async () => {
    await setup({}, true);

    routeData.next({ savingsAccountData: savingsAccountData(), savingsDatatables: [] });

    const names = component.buttonConfig.singleButtons.map((button) => button.name);
    expect(names.filter((name) => name === 'Force Withdrawal')).toHaveLength(1);
  });

  it('offers to read the Force Withdrawal setting again when that failed', async () => {
    retry = new Subject<void>();
    openSnackBar.mockClear();
    await setup({ status: { value: 'Closed' } });
    getForceWithdrawalSetting.mockReturnValueOnce(of({ enabled: false, limit: 0, lookupFailed: true }));
    getForceWithdrawalSetting.mockReturnValueOnce(of({ enabled: true, limit: 100 }));
    const names = () => component.buttonConfig.singleButtons.map((button) => button.name);

    routeData.next({ savingsAccountData: savingsAccountData(), savingsDatatables: [] });
    expect(names()).not.toContain('Force Withdrawal');
    expect(openSnackBar).toHaveBeenCalledTimes(1);

    retry.next();
    expect(names()).toContain('Force Withdrawal');
    expect(openSnackBar).toHaveBeenCalledTimes(1);
  });

  it('ignores a late failure for the menu of the previous account', async () => {
    openSnackBar.mockClear();
    await setup({ status: { value: 'Closed' } });
    const late = new Subject<ForceWithdrawalSetting>();
    getForceWithdrawalSetting.mockReturnValueOnce(late);
    getForceWithdrawalSetting.mockReturnValueOnce(of({ enabled: true, limit: 100 }));
    routeData.next({ savingsAccountData: savingsAccountData(), savingsDatatables: [] });
    routeData.next({ savingsAccountData: savingsAccountData({ id: 88 }), savingsDatatables: [] });

    late.next({ enabled: false, limit: 0, lookupFailed: true });

    expect(openSnackBar).not.toHaveBeenCalled();
    expect(component.buttonConfig.singleButtons.map((button) => button.name)).toContain('Force Withdrawal');
  });

  it.each([
    [
      'another account is shown',
      () => routeData.next({ savingsAccountData: savingsAccountData({ id: 88 }), savingsDatatables: [] })
    ],
    [
      'the page is left',
      () => fixture.destroy()
    ]
  ])('closes the message with Retry when %s', async (_case, change) => {
    retry = new Subject<void>();
    await setup({ status: { value: 'Closed' } });
    getForceWithdrawalSetting.mockReturnValueOnce(of({ enabled: false, limit: 0, lookupFailed: true }));
    routeData.next({ savingsAccountData: savingsAccountData(), savingsDatatables: [] });
    dismissSnackBar.mockClear();

    change();

    expect(dismissSnackBar).toHaveBeenCalledTimes(1);
  });

  it('does not bother a user without the permission with a failed read of the setting', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_SAVINGSACCOUNT'];
    openSnackBar.mockClear();
    await setup({ status: { value: 'Closed' } });
    getForceWithdrawalSetting.mockReturnValueOnce(of({ enabled: false, limit: 0, lookupFailed: true }));

    routeData.next({ savingsAccountData: savingsAccountData(), savingsDatatables: [] });

    expect(openSnackBar).not.toHaveBeenCalled();
  });

  it('does not read the Force Withdrawal setting for an account that is not active', async () => {
    await setup({ status: { value: 'Closed' } }, true);

    expect(getForceWithdrawalSetting).not.toHaveBeenCalled();
  });

  it.each([
    'Withdrawal',
    'Force Withdrawal'
  ])('opens the %s page', async (name) => {
    await setup();

    component.doAction(name);

    expect(router.navigate).toHaveBeenCalledWith([`actions/${name}`], expect.any(Object));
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
