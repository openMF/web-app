/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { displayOrders } from './requirement-form';

describe('displayOrders', () => {
  const row = (id: number | null, displayOrder: number | null) => ({ id, displayOrder });

  it('keeps saved orders that already sort correctly, including ties broken by ID', () => {
    expect(
      displayOrders([
        row(1, 0),
        row(2, 0),
        row(3, 7)
      ])
    ).toEqual([
      0,
      0,
      7
    ]);
  });

  it('places new requirements after the previous one', () => {
    expect(
      displayOrders([
        row(1, 0),
        row(2, 0),
        row(null, null),
        row(null, null)
      ])
    ).toEqual([
      0,
      0,
      1,
      2
    ]);
  });

  it('renumbers only what a move put out of order', () => {
    expect(
      displayOrders([
        row(3, 2),
        row(1, 0),
        row(2, 1)
      ])
    ).toEqual([
      2,
      3,
      4
    ]);
    expect(
      displayOrders([
        row(2, 0),
        row(1, 0)
      ])
    ).toEqual([
      0,
      1
    ]);
  });
});
