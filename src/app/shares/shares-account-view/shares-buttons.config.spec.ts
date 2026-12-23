/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SharesButtonsConfiguration } from './shares-buttons.config';

describe('SharesButtonsConfiguration', () => {
  it('checks the redeem shares permission for Redeem Shares, as Fineract does', () => {
    const config = new SharesButtonsConfiguration('Active');
    const redeem = config.singleButtons.find((button) => button.name === 'Redeem Shares');

    expect(redeem.taskPermissionName).toBe('REDEEMSHARES_SHAREACCOUNT');
  });

  it('checks the additional shares permissions Fineract defines for an active account', () => {
    const config = new SharesButtonsConfiguration('Active');
    const permissionOf = (name: string) =>
      config.singleButtons.find((button) => button.name === name).taskPermissionName;

    expect(permissionOf('Apply Additional Shares')).toBe('APPLYADDITIONALSHARES_SHAREACCOUNT');
    expect(permissionOf('Approve Additional Shares')).toBe('APPROVEADDITIONALSHARES_SHAREACCOUNT');
    expect(permissionOf('Reject Additional Shares')).toBe('REJECTADDITIONALSHARES_SHAREACCOUNT');
  });

  it('checks the undo approval permission for Undo Approval, as Fineract does', () => {
    const config = new SharesButtonsConfiguration('Approved');
    const undo = config.singleButtons.find((button) => button.name === 'Undo Approval');

    expect(undo.taskPermissionName).toBe('UNDOAPPROVAL_SHAREACCOUNT');
  });

  it('lists the permission of every option, so the More menu can be checked against them', () => {
    const config = new SharesButtonsConfiguration('Active');

    expect(config.optionPermissions).toEqual(['CLOSE_SHAREACCOUNT']);
  });

  it('gives no permissions when the account has no options, so the More menu stays hidden', () => {
    const config = new SharesButtonsConfiguration('Approved');

    expect(config.optionPermissions).toEqual([]);
  });

  it('keeps the same permissions array between reads', () => {
    const config = new SharesButtonsConfiguration('Active');

    // a new array on every read would make the directive rebuild the More entry
    expect(config.optionPermissions).toBe(config.optionPermissions);
  });
});
