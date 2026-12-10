/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { RecurringDepositsButtonsConfiguration } from './recurring-deposits-buttons.config';

describe('RecurringDepositsButtonsConfiguration', () => {
  it('does not offer Undo Activation for an active account, because Fineract has no such command', () => {
    const config = new RecurringDepositsButtonsConfiguration('Active');
    const names = [
      ...config.singleButtons,
      ...config.options
    ].map((button) => button.name);

    expect(names).not.toContain('Undo Activation');
    expect(names).toContain('Premature Close');
  });

  it('checks the savings charge permission for Add Charge on an active account', () => {
    const config = new RecurringDepositsButtonsConfiguration('Active');
    const addCharge = config.options.find((option) => option.name === 'Add Charge');

    // the page saves the charge through the savings charges endpoint
    expect(addCharge?.taskPermissionName).toBe('CREATE_SAVINGSACCOUNTCHARGE');
  });

  it('still checks the post interest permission for Post Interest on an active account', () => {
    const config = new RecurringDepositsButtonsConfiguration('Active');
    const postInterest = [
      ...config.singleButtons,
      ...config.options
    ].filter((button) => button.name === 'Post Interest');

    expect(postInterest.length).toBeGreaterThan(0);
    postInterest.forEach((button) => {
      expect(button.taskPermissionName).toBe('POSTINTEREST_RECURRINGDEPOSITACCOUNT');
    });
  });
});
