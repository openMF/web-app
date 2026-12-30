/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import moment from 'moment';

export interface PeriodProblem {
  key: string;
  params?: Record<string, unknown>;
}

/** Why the backend would refuse this period; `null` when it would not, or when a date is not known. */
export function periodProblem(
  fromDate: string | undefined,
  toDate: string | undefined,
  maximumDays: number | undefined
): PeriodProblem | null {
  if (!fromDate || !toDate) {
    return null;
  }
  if (fromDate > toDate) {
    return { key: 'treasury.reports.periodOrder' };
  }
  const days = moment(toDate, 'YYYY-MM-DD').diff(moment(fromDate, 'YYYY-MM-DD'), 'days') + 1;
  return maximumDays && days > maximumDays
    ? { key: 'treasury.reports.periodLength', params: { max: maximumDays } }
    : null;
}
