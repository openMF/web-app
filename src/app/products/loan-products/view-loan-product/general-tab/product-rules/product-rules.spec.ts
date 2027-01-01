/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import { feeGroups, lateFees, overdueSteps } from './product-rules';

const PRODUCT: any = { currency: { code: 'USD', decimalPlaces: 2 } };

function charge(id: number, time: number, more = {}) {
  return {
    id,
    name: `Fee ${id}`,
    amount: 5,
    currency: { code: 'USD' },
    chargeTimeType: { id: time },
    chargeCalculationType: { id: 1, value: 'Flat' },
    ...more
  };
}

describe('product rules', () => {
  it('orders what happens to an overdue loan by day', () => {
    const steps = overdueSteps({
      ...PRODUCT,
      overdueDaysForNPA: 90,
      graceOnArrearsAgeing: 5,
      delinquencyBucket: { ranges: [{ classification: '30 days late', minimumAgeDays: 30, maximumAgeDays: 59 }] }
    });
    expect(steps).toEqual([
      { kind: 'arrears', day: 6 },
      { kind: 'delinquency', day: 30, name: '30 days late' },
      { kind: 'npa', day: 91 }
    ]);
  });

  it.each([
    undefined,
    0
  ])('puts a loan in arrears on the first day when the grace is %s', (graceOnArrearsAgeing) => {
    expect(overdueSteps({ ...PRODUCT, graceOnArrearsAgeing })).toEqual([{ kind: 'arrears', day: 1 }]);
  });

  it('makes a loan non-performing on the first day when it may not be overdue at all', () => {
    expect(overdueSteps({ ...PRODUCT, overdueDaysForNPA: 0 })).toContainEqual({ kind: 'npa', day: 1 });
  });

  it('keeps the fees of the down payment together', () => {
    const groups = feeGroups({ ...PRODUCT, charges: [
        charge(1, 2),
        charge(2, 17)
      ] });
    expect(groups.map(({ moment }) => moment)).toEqual([
      'downPayment',
      'onDate'
    ]);
  });

  it('takes the decimals of the fee, or else of the product', () => {
    const charges = [
      charge(1, 1, { currency: { code: 'BHD', decimalPlaces: 3 } }),
      charge(2, 1)
    ];
    expect(feeGroups({ ...PRODUCT, charges })[0].fees.map(({ decimalPlaces }) => decimalPlaces)).toEqual([
      3,
      2
    ]);
  });

  it('groups the fees by the moment they are paid and keeps late fees apart', () => {
    const charges = [
      charge(1, 2),
      charge(2, 8),
      charge(3, 1),
      charge(4, 9, { penalty: true, chargeCalculationType: { id: 2, value: '% Amount' } })
    ];
    expect(
      feeGroups({ ...PRODUCT, charges }).map(({ moment, fees }) => [
        moment,
        fees.map(({ id }) => id)
      ])
    ).toEqual([
      [
        'atDisbursement',
        [3]
      ],
      [
        'perInstallment',
        [2]
      ],
      [
        'onDate',
        [1]
      ]
    ]);
    expect(lateFees({ ...PRODUCT, charges })).toEqual([
      { id: 4, name: 'Fee 4', amount: 5, currencyCode: 'USD', decimalPlaces: 2, percentOf: '% Amount' }
    ]);
  });
});
