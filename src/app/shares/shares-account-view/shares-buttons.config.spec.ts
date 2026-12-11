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
});
