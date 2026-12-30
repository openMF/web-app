/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { depositClosureOptions, depositOwnerPayload, depositOwnerUrl, isGroupDeposit } from './deposit-owner';

describe('deposit owner', () => {
  it('uses the client of a client deposit', () => {
    expect(isGroupDeposit({ clientId: 4 })).toBe(false);
    expect(depositOwnerPayload({ clientId: 4 })).toEqual({ clientId: 4 });
    expect(depositOwnerUrl({ clientId: 4 })).toBe('/clients/4');
  });

  it('uses the group of a group deposit', () => {
    expect(isGroupDeposit({ groupId: 13 })).toBe(true);
    expect(depositOwnerPayload({ groupId: 13 })).toEqual({ groupId: 13 });
    expect(depositOwnerUrl({ groupId: 13 })).toBe('/groups/13');
  });

  it('keeps the client when the deposit of a client also names a group', () => {
    expect(isGroupDeposit({ clientId: 4, groupId: 13 })).toBe(false);
    expect(depositOwnerUrl({ clientId: 4, groupId: 13 })).toBe('/clients/4');
  });

  it('leaves out the transfer to savings for a group only', () => {
    const options = [
      { id: 100 },
      { id: 200 },
      { id: 300 }
    ];

    expect(depositClosureOptions(options, false)).toEqual(options);
    expect(depositClosureOptions(options, true)).toEqual([
      { id: 100 },
      { id: 300 }
    ]);
    expect(depositClosureOptions(undefined, true)).toBeUndefined();
  });
});
