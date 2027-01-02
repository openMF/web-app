/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { GeneralTabComponent } from './general-tab.component';

const ACCOUNT = {
  id: 7,
  currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
  status: { value: 'Active', active: true } as Record<string, unknown>,
  subStatus: { id: 0, value: 'None' } as Record<string, unknown>,
  timeline: { activatedOnDate: [
      2026,
      11,
      27
    ] } as Record<string, number[]>,
  nominalAnnualInterestRate: 5,
  savingsAmountOnHold: 100,
  summary: {
    accountBalance: 1000,
    availableBalance: 900,
    totalDeposits: 1200,
    totalWithdrawals: 210,
    totalWithdrawalFees: 10,
    totalInterestPosted: 20,
    interestNotPosted: 1.5
  } as Record<string, number>,
  charges: [
    {
      isActive: true,
      amount: 10,
      chargeTimeType: { code: 'chargeTimeType.withdrawalFee' },
      chargeCalculationType: { code: 'chargeCalculationType.flat' }
    }
  ]
};

const LOCKED = { lockinPeriodFrequency: 2, lockinPeriodFrequencyType: { id: 2 } };

describe('Savings GeneralTabComponent', () => {
  let permissions: string[];
  let data: BehaviorSubject<{ savingsAccountData: any }>;
  let fixture: ComponentFixture<GeneralTabComponent>;
  let navigate: jest.SpiedFunction<Router['navigate']>;
  const rbacEnabled = environment.productionModeEnableRBAC;

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = ['ALL_FUNCTIONS'];
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  async function create(changes: Record<string, unknown> = {}): Promise<HTMLElement> {
    data = new BehaviorSubject({ savingsAccountData: { ...ACCOUNT, ...changes } });
    await TestBed.configureTestingModule({
      imports: [
        GeneralTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { parent: { parent: { data } } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2027, 0, 2),
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en-US' },
            decimals: 2
          }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(GeneralTabComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function type(page: HTMLElement, value: string): void {
    const field = page.querySelector<HTMLInputElement>('input[type=number]');
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  const button = (page: HTMLElement, text: string) =>
    Array.from(page.querySelectorAll('button')).find((element) => element.textContent.includes(text));

  it('shows what can be withdrawn and why it is less than the balance', async () => {
    const page = await create();
    expect(page.querySelector('.figure').textContent).toContain('$890.00');
    const sum = page.querySelector('mifosx-funds-split .sum').textContent;
    expect(sum).toContain('savingsFunds.onHold');
    expect(sum).toContain('-$100.00');
    expect(sum).toContain('savingsFunds.fee');
    expect(sum).toContain('-$10.00');
    expect(sum).not.toContain('savingsFunds.minimum');
  });

  it('checks an amount together with its fee', async () => {
    const page = await create();
    expect(page.querySelector('.result')).toBeNull();
    type(page, '300');
    expect(page.querySelector('.result').textContent).toContain('savingsFunds.possible');
    expect(page.querySelector('.effects').textContent).toContain('$690.00');
    expect(page.querySelector('.part.leaving')).not.toBeNull();

    type(page, '895');
    expect(page.querySelector('.result').textContent).toContain('savingsFunds.tooMuch');
    expect(page.querySelector('.part.leaving')).toBeNull();

    type(page, '');
    expect(page.querySelector('.result')).toBeNull();
  });

  it('fills in the largest amount that leaves room for the fee', async () => {
    const page = await create();
    button(page, 'savingsFunds.most').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('input[type=number]').value).toBe('890');
    expect(page.querySelector('.result').textContent).toContain('savingsFunds.possible');
  });

  it('opens the withdrawal page', async () => {
    const page = await create();
    button(page, 'savingsFunds.goToWithdrawal').click();
    expect(navigate).toHaveBeenCalledWith(['actions/Withdrawal'], { relativeTo: expect.objectContaining({ data }) });
  });

  it('hides the withdrawal button without the permission, but not the check', async () => {
    permissions = ['READ_SAVINGSACCOUNT'];
    const page = await create();
    expect(button(page, 'savingsFunds.goToWithdrawal')).toBeUndefined();
    expect(page.querySelector('mifosx-withdrawal-check')).not.toBeNull();
  });

  it('allows nothing during the lock-in', async () => {
    const page = await create(LOCKED);
    expect(page.querySelector('.figure').textContent).toContain('$0.00');
    expect(page.querySelector('.block').textContent).toContain('savingsFunds.locked');
    expect(page.querySelector('.funds .note').textContent).toContain('savingsFunds.otherwise');
    expect(page.querySelector('mifosx-withdrawal-check')).toBeNull();
    expect(page.querySelector('.facts').textContent).toContain('27 January 2027');
  });

  it('shows no amount below the sum of a blocked account', async () => {
    const minimum = { enforceMinRequiredBalance: true, minRequiredBalance: 100 };
    const page = await create({ ...minimum, subStatus: { id: 400, value: 'Block', block: true } });
    expect(page.querySelector('.figure').textContent).toContain('$0.00');
    expect(page.querySelector('mifosx-funds-split .sum').textContent).toContain('savingsFunds.minimum');
    expect(page.querySelector('mifosx-funds-split .total')).toBeNull();
    data.next({ savingsAccountData: { ...ACCOUNT, ...minimum } });
    fixture.detectChanges();
    expect(page.querySelector('mifosx-funds-split .total').textContent).toContain('$790.00');
  });

  it('shows the overdraft fee of a withdrawal that goes below zero', async () => {
    const page = await create({
      allowOverdraft: true,
      overdraftLimit: 100,
      savingsAmountOnHold: 0,
      summary: { accountBalance: 50, availableBalance: 50 },
      charges: [{ isActive: true, amount: 10, chargeTimeType: { code: 'chargeTimeType.overdraftFee' } }]
    });
    expect(page.querySelector('.figure').textContent).toContain('$140.00');
    expect(page.querySelector('mifosx-funds-split .sum').textContent).toContain('labels.catalogs.Overdraft Fee');
    type(page, '50');
    expect(page.querySelector('.effects').textContent).not.toContain('labels.catalogs.Overdraft Fee');
    type(page, '100');
    expect(page.querySelector('.effects').textContent).toContain('labels.catalogs.Overdraft Fee');
    expect(page.querySelector('.effects').textContent).toContain('-$60.00');
    type(page, '145');
    expect(page.querySelector('.result').textContent).toContain('savingsFunds.tooMuch');
  });

  it('says when withdrawals are blocked', async () => {
    const page = await create({ subStatus: { id: 500, value: 'BlockDebit', blockDebit: true } });
    expect(page.querySelector('.block').textContent).toContain('savingsFunds.withdrawalsBlocked');
    expect(page.querySelector('mifosx-withdrawal-check')).toBeNull();
  });

  it('offers a deposit when nothing can be withdrawn', async () => {
    const page = await create({ savingsAmountOnHold: 0, summary: { accountBalance: 0, availableBalance: 0 } });
    button(page, 'labels.menus.Deposit').click();
    expect(navigate).toHaveBeenCalledWith(['actions/Deposit'], expect.anything());
    expect(page.querySelector('mifosx-balance-steps')).toBeNull();
  });

  it('shows the interest of an active account without money movements', async () => {
    const page = await create({ savingsAmountOnHold: 0, summary: { accountBalance: 0, availableBalance: 0 } });
    expect(page.textContent).toContain('savingsFunds.interestTitle');
    expect(page.textContent).toContain('5.00 %');
    expect(page.textContent).not.toContain('savingsFunds.madeTitle');
  });

  it('shows amounts with the decimals of the currency', async () => {
    const page = await create({
      currency: { code: 'KWD', name: 'Kuwaiti Dinar', decimalPlaces: 3 },
      savingsAmountOnHold: 0,
      charges: [],
      summary: { accountBalance: 100.125, availableBalance: 100.125, totalDeposits: 100.125 }
    });
    expect(page.querySelector('.figure').textContent).toContain('100.125');
    expect(page.querySelector('mifosx-balance-steps .total').textContent).toContain('100.125');
    type(page, '0.125');
    expect(page.querySelector('.effects').textContent).toContain('100.000');
  });

  it('does not call an amount possible that the withdrawal page refuses', async () => {
    const page = await create();
    type(page, '0.001');
    expect(page.querySelector('.result')).toBeNull();
    type(page, '0.01');
    expect(page.querySelector('.result').textContent).toContain('savingsFunds.possible');
  });

  it('keeps what is typed while the amount is still too small to check', async () => {
    const page = await create();
    type(page, '0.05');
    expect(page.querySelector('.result')).not.toBeNull();
    type(page, '0.0');
    await fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('input[type=number]').value).toBe('0.0');
    expect(page.querySelector('.result')).toBeNull();
  });

  it('says that the fee can be lower when only the fee leaves nothing to withdraw', async () => {
    const poor = { savingsAmountOnHold: 0, summary: { accountBalance: 6, availableBalance: 6 } };
    const page = await create(poor);
    expect(page.querySelector('.figure').textContent).toContain('$0.00');
    expect(page.querySelector('.fee-note').textContent).toContain('savingsFunds.feeNote');
    data.next({ savingsAccountData: { ...ACCOUNT, ...poor, subStatus: { blockDebit: true } } });
    fixture.detectChanges();
    expect(page.querySelector('.fee-note')).toBeNull();
  });

  it('shows how the balance was made', async () => {
    const page = await create();
    const rows = Array.from(page.querySelectorAll('mifosx-balance-steps .row')).map((row) =>
      [
        'dt',
        '.change'
      ]
        .map((cell) => row.querySelector(cell).textContent.trim())
        .join(' ')
    );
    expect(rows).toEqual([
      'savingsFunds.steps.deposits +$1,200.00',
      'savingsFunds.steps.interest +$20.00',
      'savingsFunds.steps.withdrawals -$210.00',
      'savingsFunds.steps.fees -$10.00',
      'savingsFunds.balance $1,000.00'
    ]);
  });

  it.each([
    [
      { submittedAndPendingApproval: true },
      'savingsFunds.waitingApproval',
      'Approve'
    ],
    [
      { approved: true },
      'savingsFunds.waitingActivation',
      'Activate'
    ]
  ])('offers the next step before the activation %#', async (status, title, action) => {
    const page = await create({ status, timeline: {}, summary: {}, charges: [], minRequiredOpeningBalance: 50 });
    expect(page.querySelector('.title').textContent).toContain(title);
    expect(page.querySelector('.note').textContent).toContain('savingsFunds.firstDeposit');
    expect(page.querySelector('mifosx-funds-split')).toBeNull();
    expect(page.textContent).not.toContain('savingsFunds.interestTitle');
    button(page, `labels.menus.${action}`).click();
    expect(navigate).toHaveBeenCalledWith([`actions/${action}`], expect.anything());
  });

  it('shows only the history and the details of a closed account', async () => {
    const page = await create({ status: { value: 'Closed' } });
    expect(page.querySelector('.figure').textContent).toContain('5.00 %');
    expect(page.querySelector('mifosx-funds-split')).toBeNull();
    expect(page.querySelector('mifosx-balance-steps')).not.toBeNull();
    expect(page.querySelector('.facts')).not.toBeNull();
  });

  it('empties the check when the router shows another account', async () => {
    const page = await create();
    type(page, '300');
    data.next({ savingsAccountData: { ...ACCOUNT, id: 8 } });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('input[type=number]').value).toBe('');
    expect(page.querySelector('.result')).toBeNull();
  });
});
