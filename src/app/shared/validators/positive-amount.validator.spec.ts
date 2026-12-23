/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import { positiveAmountValidator } from './positive-amount.validator';

describe('positiveAmountValidator', () => {
  /** Runs the validator on a value and returns whether it passed. */
  function accepts(value: unknown): boolean {
    return positiveAmountValidator()(new FormControl(value)) === null;
  }

  it('accepts an amount below one', () => {
    expect(accepts('0.50')).toBe(true);
    expect(accepts(0.5)).toBe(true);
    expect(accepts('0.000001')).toBe(true);
  });

  it('accepts an amount of one or more', () => {
    expect(accepts(1)).toBe(true);
    expect(accepts('2.50')).toBe(true);
  });

  it('rejects zero and negative amounts', () => {
    expect(accepts(0)).toBe(false);
    expect(accepts('0')).toBe(false);
    expect(accepts(-1)).toBe(false);
    expect(accepts('-0.50')).toBe(false);
  });

  it('rejects a value that is not a number', () => {
    expect(accepts('abc')).toBe(false);
  });

  it('leaves an empty value to the required validator', () => {
    expect(accepts(null)).toBe(true);
    expect(accepts(undefined)).toBe(true);
    expect(accepts('')).toBe(true);
  });
});
