/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LimitEvaluation } from '../treasury.models';
import { exceededLimits } from './exceeded-limits';

const check = (changes: Partial<LimitEvaluation>): LimitEvaluation => ({
  limit: 'BATCH',
  classification: null,
  evaluated: '2500.500000',
  warning: '1500.5',
  maximum: '2000',
  ceiling: '6000',
  outcome: 'EXCEEDED',
  ...changes
});

describe('exceeded limits', () => {
  it('shows only what the backend found exceeded', () => {
    const checks = [
      'WITHIN',
      'WARNING',
      'EXCEEDED',
      'PROHIBITED',
      'NOT_CONFIGURED'
    ].map((outcome) => check({ outcome }));
    expect(exceededLimits(checks).map((excess) => excess.check.outcome)).toEqual([
      'EXCEEDED',
      'PROHIBITED'
    ]);
  });

  it('measures the excess exactly', () => {
    const [excess] = exceededLimits([check({ evaluated: '9999999999999.000001', maximum: '9999999999998.999999' })]);
    expect(Number(excess.excess)).toBe(0.000002);
    expect(exceededLimits([check({})])[0]).toMatchObject({ percent: 25, maximumAt: 33, evaluatedAt: 41 });
  });

  it('ends at the evaluated value without a ceiling or above it', () => {
    expect(exceededLimits([check({ ceiling: null })])[0].evaluatedAt).toBe(100);
    expect(exceededLimits([check({ ceiling: '2100' })])[0].evaluatedAt).toBe(100);
  });

  it('leaves out a limit without both figures', () => {
    expect(exceededLimits([check({ maximum: null })])).toEqual([]);
  });
});
