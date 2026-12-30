/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { periodProblem } from './treasury-period';

describe('periodProblem', () => {
  it('accepts a period up to the limit, counting both of its days', () => {
    expect(periodProblem('2026-12-28', '2026-12-28', 1)).toBeNull();
    expect(periodProblem('2026-02-27', '2026-03-01', 3)).toBeNull();
  });

  it('explains a period that is too long or runs backwards', () => {
    expect(periodProblem('2026-02-27', '2026-03-02', 3)).toEqual({
      key: 'treasury.reports.periodLength',
      params: { max: 3 }
    });
    expect(periodProblem('2026-12-28', '2026-12-27', 366)).toEqual({ key: 'treasury.reports.periodOrder' });
  });

  it('leaves to the backend what is not known here', () => {
    expect(periodProblem(undefined, '2026-12-28', 1)).toBeNull();
    expect(periodProblem('2026-12-28', undefined, 1)).toBeNull();
    expect(periodProblem('2020-01-01', '2026-12-28', undefined)).toBeNull();
  });
});
