/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import {
  SavingsAccount,
  SavingsCharge,
  balanceSteps,
  checkWithdrawal,
  fundsParts,
  lockedUntil,
  savingsFunds,
  savingsStage,
  toDay,
  withdrawalBlock,
  withdrawalFeeOf
} from './savings-funds';

const WITHDRAWAL_FEE = { code: 'chargeTimeType.withdrawalFee' };
const FLAT: SavingsCharge = {
  isActive: true,
  amount: 10,
  percentage: 0,
  chargeTimeType: WITHDRAWAL_FEE,
  chargeCalculationType: { code: 'chargeCalculationType.flat' }
};
const PERCENT: SavingsCharge = {
  isActive: true,
  amount: 0,
  percentage: 1.5,
  chargeTimeType: WITHDRAWAL_FEE,
  chargeCalculationType: { code: 'chargeCalculationType.percent.of.amount' }
};
const OVERDRAFT_FEE: SavingsCharge = { ...FLAT, chargeTimeType: { code: 'chargeTimeType.overdraftFee' } };

function account(changes: Partial<SavingsAccount> = {}): SavingsAccount {
  return {
    id: 1,
    currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
    status: { active: true },
    timeline: { activatedOnDate: [
        2026,
        11,
        30
      ] },
    summary: { accountBalance: 1000, availableBalance: 1000 },
    ...changes
  };
}

describe('savings funds', () => {
  it('reads dates that Fineract sends as an array or as text', () => {
    expect(
      toDay([
        2027,
        1,
        2
      ])
    ).toEqual(new Date(2027, 0, 2));
    expect(toDay('2027-01-02')).toEqual(new Date(2027, 0, 2));
    expect(toDay('soon')).toBeNull();
    expect(toDay([2027])).toBeNull();
    expect(toDay()).toBeNull();
  });

  it('tells the stage from the status', () => {
    expect(savingsStage({ submittedAndPendingApproval: true })).toBe('pending');
    expect(savingsStage({ approved: true })).toBe('approved');
    expect(savingsStage({ active: true })).toBe('active');
    expect(savingsStage({ value: 'Closed' })).toBe('other');
  });

  describe('what can be withdrawn', () => {
    it('is the whole balance when nothing has to stay', () => {
      expect(savingsFunds(account())).toEqual({
        balance: 1000,
        onHold: 0,
        guarantees: 0,
        minimum: 0,
        overdraft: 0,
        limit: 1000,
        fee: 0,
        overdraftFee: 0,
        withdrawable: 1000,
        shortBy: 0
      });
    });

    it('leaves out held money, guarantees and an enforced minimum balance', () => {
      const funds = savingsFunds(
        account({
          summary: { accountBalance: 1000, availableBalance: 700 },
          savingsAmountOnHold: 200,
          onHoldFunds: 100,
          enforceMinRequiredBalance: true,
          minRequiredBalance: 50
        })
      );
      expect(funds).toMatchObject({ onHold: 200, guarantees: 100, minimum: 50, withdrawable: 650, shortBy: 0 });
    });

    it('ignores a minimum balance that is not enforced', () => {
      expect(savingsFunds(account({ minRequiredBalance: 50 }))).toMatchObject({ minimum: 0, withdrawable: 1000 });
    });

    it('says how much is missing when more has to stay than the account has', () => {
      const funds = savingsFunds(
        account({
          summary: { accountBalance: 9000, availableBalance: 4000 },
          savingsAmountOnHold: 5000,
          enforceMinRequiredBalance: true,
          minRequiredBalance: 5000
        })
      );
      expect(funds).toMatchObject({ withdrawable: 0, shortBy: 1000 });
      expect(fundsParts(funds)).toEqual([
        { name: 'minimum', amount: 5000 },
        { name: 'held', amount: 4000 }
      ]);
    });

    it('adds the overdraft, also when the account is already below zero', () => {
      const overdrawn = savingsFunds(
        account({
          allowOverdraft: true,
          overdraftLimit: 500,
          summary: { accountBalance: -200, availableBalance: -200 }
        })
      );
      expect(overdrawn).toMatchObject({ balance: -200, overdraft: 500, withdrawable: 300 });
      expect(fundsParts(overdrawn)).toEqual([{ name: 'overdraft', amount: 300 }]);
    });
  });

  it('takes a withdrawal from the own money first and then from the overdraft', () => {
    const funds = savingsFunds(account({ allowOverdraft: true, overdraftLimit: 500 }));
    expect(fundsParts(funds, 400)).toEqual([
      { name: 'own', amount: 600 },
      { name: 'leaving', amount: 400 },
      { name: 'overdraft', amount: 500 }
    ]);
    expect(fundsParts(funds, 1200)).toEqual([
      { name: 'leaving', amount: 1200 },
      { name: 'overdraft', amount: 300 }
    ]);
  });

  describe('lock-in and blocks', () => {
    const locked = account({ lockinPeriodFrequency: 3, lockinPeriodFrequencyType: { id: 2 } });

    it('ends the lock-in on the last day of a shorter month', () => {
      expect(lockedUntil(locked)).toEqual(new Date(2027, 1, 28));
    });

    it('has no lock-in without a period or an activation', () => {
      expect(lockedUntil(account())).toBeNull();
      expect(lockedUntil({ ...locked, timeline: {} })).toBeNull();
      expect(lockedUntil({ ...locked, lockinPeriodFrequencyType: undefined })).toBeNull();
    });

    it('allows withdrawals from the last day of the lock-in on', () => {
      expect(withdrawalBlock(locked, new Date(2027, 1, 27, 15))).toEqual({
        reason: 'locked',
        until: new Date(2027, 1, 28)
      });
      expect(withdrawalBlock(locked, new Date(2027, 1, 28))).toBeNull();
    });

    it('names a block before the lock-in', () => {
      const today = new Date(2027, 0, 2);
      expect(withdrawalBlock({ ...locked, subStatus: { block: true } }, today)).toEqual({ reason: 'blocked' });
      expect(withdrawalBlock({ ...locked, subStatus: { blockDebit: true } }, today)).toEqual({
        reason: 'withdrawalsBlocked'
      });
      expect(withdrawalBlock(account({ subStatus: { blockCredit: true } }), today)).toBeNull();
    });
  });

  describe('checking a withdrawal', () => {
    it('adds up active withdrawal fees only', () => {
      const charges = [
        FLAT,
        PERCENT,
        { ...FLAT, isActive: false },
        { ...FLAT, chargeTimeType: { code: 'chargeTimeType.annualFee' } }
      ];
      expect(withdrawalFeeOf(account({ charges }), 200)).toBe(13);
      expect(withdrawalFeeOf(account(), 200)).toBe(0);
    });

    it.each([
      [
        1.5,
        1,
        0.02
      ],
      [
        1.5,
        5,
        0.08
      ],
      [
        0.25,
        10,
        0.02
      ],
      [
        1.5,
        1.01,
        0.02
      ],
      [
        1.5,
        200,
        3
      ]
    ])('rounds a fee of %d percent on %d like Fineract', (percentage, amount, fee) => {
      expect(withdrawalFeeOf(account({ charges: [{ ...PERCENT, percentage }] }), amount)).toBe(fee);
    });

    it('does not offer an amount whose rounded fee no longer fits', () => {
      const small = account({ charges: [PERCENT], summary: { accountBalance: 1.01, availableBalance: 1.01 } });
      expect(savingsFunds(small).withdrawable).toBe(0.99);
    });

    it('rounds an amount with more decimals than the currency has', () => {
      const small = account({ summary: { accountBalance: 0.02, availableBalance: 0.02 } });
      const funds = savingsFunds(small);
      expect(checkWithdrawal(small, funds, 0.015)).toMatchObject({ amount: 0.02, overBy: 0, balanceAfter: 0 });
      expect(checkWithdrawal(small, funds, 0.025)).toMatchObject({ amount: 0.02, overBy: 0, balanceAfter: 0 });
      expect(checkWithdrawal(small, funds, 0.026)).toMatchObject({ amount: 0.03, overBy: 0.01 });
    });

    it('leaves room for the fee in the largest amount', () => {
      const withFees = account({ charges: [
          FLAT,
          PERCENT
        ] });
      const most = savingsFunds(withFees).withdrawable;
      expect(most + withdrawalFeeOf(withFees, most)).toBeLessThanOrEqual(1000);
      expect(most + 0.01 + withdrawalFeeOf(withFees, most + 0.01)).toBeGreaterThan(1000);
    });

    it('never goes above the limit because of rounding', () => {
      for (let cents = 1; cents <= 3000; cents += 7) {
        const balance = cents / 100;
        const small = account({
          charges: [PERCENT],
          summary: { accountBalance: balance, availableBalance: balance }
        });
        const most = savingsFunds(small).withdrawable;
        expect(Number((most + withdrawalFeeOf(small, most)).toFixed(2))).toBeLessThanOrEqual(balance);
      }
    });

    it.each([
      1,
      2,
      4
    ])('finds the largest amount with %i percentage fees', (count) => {
      for (let cents = 1; cents <= 300; cents++) {
        const small = account({
          charges: Array(count).fill(PERCENT),
          summary: { accountBalance: cents / 100, availableBalance: cents / 100 }
        });
        let largest = cents;
        while (Math.round(largest + withdrawalFeeOf(small, largest / 100) * 100) > cents) {
          largest--;
        }
        expect(savingsFunds(small).withdrawable).toBe(largest / 100);
      }
    });

    it('can withdraw nothing when the fee is more than the balance', () => {
      const poor = account({ charges: [FLAT], summary: { accountBalance: 6, availableBalance: 6 } });
      expect(savingsFunds(poor)).toMatchObject({ limit: 6, fee: 10, withdrawable: 0 });
    });

    it('shows what is left after the amount and the fee', () => {
      const withFee = account({ charges: [FLAT] });
      expect(checkWithdrawal(withFee, savingsFunds(withFee), 300)).toEqual({
        amount: 300,
        fee: 10,
        overdraftFee: 0,
        overBy: 0,
        balanceAfter: 690,
        withdrawableAfter: 680
      });
    });

    it('says by how much an amount is too high', () => {
      const withFee = account({ charges: [FLAT] });
      expect(checkWithdrawal(withFee, savingsFunds(withFee), 1000)).toMatchObject({ overBy: 10, withdrawableAfter: 0 });
    });
  });

  describe('the overdraft fee', () => {
    const overdraft = (balance: number, changes: Partial<SavingsAccount> = {}) =>
      account({
        allowOverdraft: true,
        overdraftLimit: 100,
        charges: [OVERDRAFT_FEE],
        summary: { accountBalance: balance, availableBalance: balance },
        ...changes
      });

    it('comes off when a withdrawal brings the balance below zero', () => {
      const funds = savingsFunds(overdraft(50));
      expect(funds).toMatchObject({ overdraft: 100, limit: 150, overdraftFee: 10, withdrawable: 140 });
      expect(checkWithdrawal(overdraft(50), funds, 100)).toMatchObject({
        overdraftFee: 10,
        overBy: 0,
        balanceAfter: -60,
        withdrawableAfter: 40
      });
      expect(checkWithdrawal(overdraft(50), funds, 145)).toMatchObject({ overBy: 5 });
    });

    it('is not taken down to a balance of zero, but is kept in mind for the next withdrawal', () => {
      const funds = savingsFunds(overdraft(50));
      expect(checkWithdrawal(overdraft(50), funds, 50)).toMatchObject({
        overdraftFee: 0,
        balanceAfter: 0,
        withdrawableAfter: 90
      });
    });

    it('is not taken again below zero, nor when the charge is not active', () => {
      expect(savingsFunds(overdraft(-20))).toMatchObject({ overdraftFee: 0, withdrawable: 80 });
      const inactive = overdraft(50, { charges: [{ ...OVERDRAFT_FEE, isActive: false }] });
      expect(savingsFunds(inactive)).toMatchObject({ overdraftFee: 0, withdrawable: 150 });
    });

    it('makes an overdraft useless that is not larger than the fee', () => {
      expect(savingsFunds(overdraft(50, { overdraftLimit: 8 }))).toMatchObject({
        overdraft: 0,
        overdraftFee: 0,
        withdrawable: 50
      });
    });

    it('is also taken when only the withdrawal fee brings the balance below zero', () => {
      const both = overdraft(50, { charges: [
          FLAT,
          OVERDRAFT_FEE
        ] });
      expect(checkWithdrawal(both, savingsFunds(both), 45)).toMatchObject({
        fee: 10,
        overdraftFee: 10,
        balanceAfter: -15
      });
    });

    it('leaves room for all fees in the largest amount', () => {
      for (let cents = 0; cents <= 3000; cents += 37) {
        const both = overdraft(cents / 100, {
          overdraftLimit: 12,
          charges: [
            PERCENT,
            OVERDRAFT_FEE
          ]
        });
        const funds = savingsFunds(both);
        const after = (amount: number) => checkWithdrawal(both, funds, amount).balanceAfter;
        expect(after(funds.withdrawable)).toBeGreaterThanOrEqual(-12);
        expect(after(Number((funds.withdrawable + 0.01).toFixed(2)))).toBeLessThan(-12);
      }
    });
  });

  describe('how the balance was made', () => {
    it('puts the bars one after the other and leaves out what is zero', () => {
      const { steps, balance, zero } = balanceSteps(
        account({
          summary: {
            accountBalance: 600,
            totalDeposits: 900,
            totalInterestPosted: 100,
            totalWithdrawals: 370,
            totalWithdrawalFees: 20,
            totalFeeCharge: 10
          }
        })
      );
      expect(
        steps.map(({ name, change }) => [
          name,
          change
        ])
      ).toEqual([
        [
          'deposits',
          900
        ],
        [
          'interest',
          100
        ],
        [
          'withdrawals',
          -370
        ],
        [
          'fees',
          -30
        ]
      ]);
      expect(steps[1]).toMatchObject({ start: 90, width: 10 });
      expect(steps[2].start).toBeCloseTo(63);
      expect(steps[2].width).toBeCloseTo(37);
      expect(balance).toEqual({ start: 0, width: 60 });
      expect(zero).toBe(0);
    });

    it('counts fees once when Fineract has them in both totals', () => {
      const { steps } = balanceSteps(
        account({
          summary: { accountBalance: 70, totalDeposits: 100, totalWithdrawalFees: 20, totalFeeCharge: 30 }
        })
      );
      expect(
        steps.map(({ name, change }) => [
          name,
          change
        ])
      ).toEqual([
        [
          'deposits',
          100
        ],
        [
          'fees',
          -30
        ]
      ]);
    });

    it('shows money that the totals do not explain', () => {
      const { steps } = balanceSteps(account({ summary: { accountBalance: 80, totalDeposits: 100 } }));
      expect(steps.at(-1)).toMatchObject({ name: 'other', change: -20 });
    });

    it('leaves room below zero for an overdrawn account', () => {
      const { balance, zero } = balanceSteps(
        account({ summary: { accountBalance: -100, totalDeposits: 300, totalWithdrawals: 400 } })
      );
      expect(zero).toBe(25);
      expect(balance).toEqual({ start: 0, width: 25 });
    });

    it('keeps the smallest amount of a currency with three decimals', () => {
      const small = account({
        currency: { code: 'KWD', name: 'Kuwaiti Dinar', decimalPlaces: 3 },
        summary: { accountBalance: 0.001, availableBalance: 0.001, totalDeposits: 0.001 }
      });
      expect(balanceSteps(small).steps).toMatchObject([{ name: 'deposits', change: 0.001 }]);
      expect(fundsParts(savingsFunds(small))).toEqual([{ name: 'own', amount: 0.001 }]);
    });

    it('has no bars for an account without money movements', () => {
      expect(balanceSteps(account({ summary: {} }))).toEqual({ steps: [], balance: { start: 0, width: 0 }, zero: 0 });
    });
  });
});
