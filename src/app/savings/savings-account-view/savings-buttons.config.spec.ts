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
});
