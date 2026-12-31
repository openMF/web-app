/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SavingsButtonsConfiguration } from './savings-buttons.config';

describe('SavingsButtonsConfiguration', () => {
  it('lists the permission of every option, so the More menu can be checked against them', () => {
    const config = new SavingsButtonsConfiguration('Active', {});

    expect(config.optionPermissions).toEqual([
      'POSTINTEREST_SAVINGSACCOUNT',
      'CREATE_SAVINGSACCOUNTCHARGE',
      'CLOSE_SAVINGSACCOUNT'
    ]);
  });

  it('keeps the same permissions array between reads, and replaces it when an option is added', () => {
    const config = new SavingsButtonsConfiguration('Active', {});
    const before = config.optionPermissions;

    // a new array on every read would make the directive rebuild the More entry
    expect(config.optionPermissions).toBe(before);

    config.addOption({ name: 'Transfer Funds', taskPermissionName: 'CREATE_ACCOUNTTRANSFER' });

    expect(config.optionPermissions).not.toBe(before);
    expect(config.optionPermissions).toContain('CREATE_ACCOUNTTRANSFER');
  });

  it('puts Force Withdrawal right after Withdrawal, with its own permission', () => {
    const config = new SavingsButtonsConfiguration('Active', {});
    config.addForceWithdrawal();

    const names = config.singleButtons.map((button) => button.name);
    expect(names.indexOf('Force Withdrawal')).toBe(names.indexOf('Withdrawal') + 1);
    expect(config.singleButtons.find((button) => button.name === 'Force Withdrawal').taskPermissionName).toBe(
      'FORCE_WITHDRAWAL_SAVINGSACCOUNT'
    );
  });

  it.each([
    [
      'the account is blocked',
      'Active',
      { block: true }
    ],
    [
      'withdrawals are blocked',
      'Active',
      { blockDebit: true }
    ],
    [
      'the account is not active',
      'Approved',
      {}
    ]
  ])('does not offer Force Withdrawal when %s', (_reason, status, subStatus) => {
    const config = new SavingsButtonsConfiguration(status, subStatus);
    config.addForceWithdrawal();

    expect(config.singleButtons.map((button) => button.name)).not.toContain('Force Withdrawal');
  });
});
