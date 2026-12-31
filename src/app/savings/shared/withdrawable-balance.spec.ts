/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import { WithdrawableAccount, forceWithdrawableBalance, hasWithdrawalFee } from './withdrawable-balance';

describe('forceWithdrawableBalance', () => {
  const account = (overrides: WithdrawableAccount = {}, balance = 150, onHold = 0): WithdrawableAccount => ({
    summary: { accountBalance: balance, availableBalance: balance - onHold },
    savingsAmountOnHold: onHold,
    currency: { decimalPlaces: 2 },
    ...overrides
  });
  const overdraft = (overdraftLimit: number) => ({ allowOverdraft: true, overdraftLimit });
  const minimum = { enforceMinRequiredBalance: true, minRequiredBalance: 40 };

  // Every expected amount was measured on the server, with a limit of 100.
  it.each([
    [
      'takes the balance plus the limit',
      account(),
      250
    ],
    [
      'starts from an account that is already below zero',
      account({}, -30),
      70
    ],
    [
      'ignores an enforced minimum balance',
      account(minimum),
      250
    ],
    [
      'does not add the limit to a smaller overdraft',
      account(overdraft(50)),
      250
    ],
    [
      'keeps a larger overdraft',
      account(overdraft(200)),
      350
    ],
    [
      'takes only the unused part of a larger overdraft',
      account(overdraft(200), -50),
      150
    ],
    [
      'takes the unused part of the limit once a smaller overdraft is used',
      account(overdraft(50), -50),
      50
    ],
    [
      'ignores the limit while an amount is on hold',
      account({}, 150, 50),
      100
    ],
    [
      'ignores the overdraft too while an amount is on hold',
      account(overdraft(50), 150, 50),
      100
    ],
    [
      'keeps the minimum balance while an amount is on hold',
      account(minimum, 150, 50),
      60
    ],
    [
      'uses the overdraft with an amount on hold when the minimum balance is enforced',
      account({ ...minimum, ...overdraft(50) }, 150, 50),
      110
    ],
    [
      'takes nothing when more than the balance is on hold',
      account(overdraft(50), 150, 250),
      0
    ]
  ])('%s', (_name, savingsAccount, expected) => {
    expect(forceWithdrawableBalance(savingsAccount, 100)).toBe(expected);
  });

  it('rounds to the currency', () => {
    expect(forceWithdrawableBalance(account({}, 100.1), 200.2)).toBe(300.3);
  });

  it('gives no amount when the server sends no balance', () => {
    expect(forceWithdrawableBalance({ summary: {} }, 100)).toBeUndefined();
  });
});

describe('hasWithdrawalFee', () => {
  const charge = (code: string, isActive = true) => ({ charges: [{ isActive, chargeTimeType: { code } }] });

  it('finds only an active withdrawal fee', () => {
    expect(hasWithdrawalFee(charge('chargeTimeType.withdrawalFee'))).toBe(true);
    expect(hasWithdrawalFee(charge('chargeTimeType.withdrawalFee', false))).toBe(false);
    expect(hasWithdrawalFee(charge('chargeTimeType.annualFee'))).toBe(false);
    expect(hasWithdrawalFee({})).toBe(false);
  });
});
