/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanRate, ratesByIds, selectableRates, sumRates } from './loan-rate';

const rate = (id: number, percentage: number, active = true): LoanRate => ({
  id,
  name: `Rate ${id}`,
  percentage,
  active
});

describe('loan rates', () => {
  it.each([
    [
      [],
      0
    ],
    [
      [
        1.5,
        0.75
      ],
      2.25
    ],
    [
      [
        0.1,
        0.2
      ],
      0.3
    ],
    [
      [
        1.1,
        2.2,
        3.3
      ],
      6.6
    ]
  ])('adds up %j to %d without floating point noise', (percentages: number[], total: number) => {
    expect(sumRates(percentages.map((percentage, id) => rate(id, percentage)))).toBe(total);
  });

  it('offers the active rates and keeps a saved rate that is no longer active', () => {
    const offered = [
      rate(1, 1),
      rate(2, 2, false)
    ];
    const saved = [
      rate(1, 1),
      rate(3, 3, false)
    ];

    expect(selectableRates(offered, saved).map(({ id }) => id)).toEqual([
      1,
      3
    ]);
  });

  it('handles the null the server sends when there are no rates', () => {
    expect(selectableRates(null, undefined)).toEqual([]);
    expect(ratesByIds([rate(1, 1)], null)).toEqual([]);
  });
});
