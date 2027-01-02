/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { hasChargeAmortization, sumAmounts } from './loan-charge-amortization.model';

describe('loan charge amortization model', () => {
  it.each([
    { name: 'a loan with amortized fees', loan: { summary: { totalDeferredChargeIncome: 50 } }, expected: true },
    { name: 'a loan without amortized fees', loan: { summary: { totalDeferredChargeIncome: 0 } }, expected: false },
    { name: 'a server without the feature', loan: { summary: {} }, expected: false },
    { name: 'a total that is null', loan: { summary: { totalDeferredChargeIncome: null } }, expected: false },
    { name: 'a loan that is not disbursed', loan: {}, expected: false },
    { name: 'no loan', loan: null, expected: false }
  ])('hasChargeAmortization is $expected for $name', ({ loan, expected }) => {
    expect(hasChargeAmortization(loan)).toBe(expected);
  });

  it('adds amounts without a floating point rest', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(
      sumAmounts(
        [
          0.1,
          0.2
        ],
        2
      )
    ).toBe(0.3);
    expect(
      sumAmounts(
        [
          23.11,
          16.78,
          10.11
        ],
        2
      )
    ).toBe(50);
  });

  it('keeps the decimals of the currency and skips missing amounts', () => {
    expect(
      sumAmounts(
        [
          1.005,
          2.001,
          null,
          undefined
        ],
        3
      )
    ).toBe(3.006);
    expect(
      sumAmounts(
        [
          1200,
          800
        ],
        0
      )
    ).toBe(2000);
    expect(sumAmounts([], 2)).toBe(0);
  });
});
