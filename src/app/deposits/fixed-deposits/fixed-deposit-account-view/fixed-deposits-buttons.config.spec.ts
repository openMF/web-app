/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FixedDepositsButtonsConfiguration } from './fixed-deposits-buttons.config';

describe('FixedDepositsButtonsConfiguration', () => {
  it('does not offer Undo Activation for an active account, because Fineract has no such command', () => {
    const config = new FixedDepositsButtonsConfiguration('Active');
    const names = [
      ...config.singleButtons,
      ...config.options
    ].map((button) => button.name);

    expect(names).not.toContain('Undo Activation');
    expect(names).toContain('Premature Close');
  });

  it.each([
    'Active',
    'Matured',
    'Submitted and pending approval',
    'Approved'
  ])('gives every action on a %s account a permission to check', (status) => {
    const config = new FixedDepositsButtonsConfiguration(status);
    const actions = [
      ...config.singleButtons,
      ...config.options
    ];

    expect(actions.length).toBeGreaterThan(0);
    // the directive throws when the permission is missing, so none of them may be empty
    actions.forEach((action) => {
      expect(action.taskPermissionName).toBeTruthy();
    });
  });

  it('checks the fixed deposit permissions on an active account', () => {
    const config = new FixedDepositsButtonsConfiguration('Active');
    const permissionOf = (name: string) => [
        ...config.singleButtons,
        ...config.options
      ].find((action) => action.name === name)?.taskPermissionName;

    expect(permissionOf('Premature Close')).toBe('PREMATURECLOSE_FIXEDDEPOSITACCOUNT');
    expect(permissionOf('Calculate Interest')).toBe('CALCULATEINTEREST_FIXEDDEPOSITACCOUNT');
    expect(permissionOf('Post Interest')).toBe('POSTINTEREST_FIXEDDEPOSITACCOUNT');
  });

  it('checks the fixed deposit permissions on an account waiting for approval', () => {
    const config = new FixedDepositsButtonsConfiguration('Submitted and pending approval');
    const permissionOf = (name: string) => [
        ...config.singleButtons,
        ...config.options
      ].find((action) => action.name === name)?.taskPermissionName;

    expect(permissionOf('Modify Application')).toBe('UPDATE_FIXEDDEPOSITACCOUNT');
    expect(permissionOf('Approve')).toBe('APPROVE_FIXEDDEPOSITACCOUNT');
    expect(permissionOf('Reject')).toBe('REJECT_FIXEDDEPOSITACCOUNT');
    expect(permissionOf('Withdrawn by Client')).toBe('WITHDRAW_FIXEDDEPOSITACCOUNT');
    expect(permissionOf('Delete')).toBe('DELETE_FIXEDDEPOSITACCOUNT');
  });

  it('checks the savings charge permission for Add Charge on an active account', () => {
    const config = new FixedDepositsButtonsConfiguration('Active');
    const addCharge = config.options.find((option) => option.name === 'Add Charge');

    // the page saves the charge through the savings charges endpoint
    expect(addCharge?.taskPermissionName).toBe('CREATE_SAVINGSACCOUNTCHARGE');
  });

  it('lists the permission of every option, so the More menu can be checked against them', () => {
    const config = new FixedDepositsButtonsConfiguration('Active');

    expect(config.optionPermissions).toEqual([
      'POSTINTEREST_FIXEDDEPOSITACCOUNT',
      'CREATE_SAVINGSACCOUNTCHARGE'
    ]);
  });

  it('keeps the same permissions array between reads, and replaces it when an option is added', () => {
    const config = new FixedDepositsButtonsConfiguration('Active');
    const before = config.optionPermissions;

    // a new array on every read would make the directive rebuild the More entry
    expect(config.optionPermissions).toBe(before);

    config.addOption({ name: 'Enable Withhold Tax', taskPermissionName: 'UPDATEWITHHOLDTAX_SAVINGSACCOUNT' });

    expect(config.optionPermissions).not.toBe(before);
    expect(config.optionPermissions).toContain('UPDATEWITHHOLDTAX_SAVINGSACCOUNT');
  });
});
