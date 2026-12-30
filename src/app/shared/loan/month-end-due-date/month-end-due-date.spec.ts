/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import en from '../../../../assets/translations/en-US.json';
import {
  applyMonthEndDueDateStrategyToPayload,
  initialMonthEndDueDateStrategy,
  monthEndDueDateLabel,
  monthEndDueDateStrategyId,
  usesMonthEndDueDateStrategy
} from './month-end-due-date';

const MONTHS = 2;
const FIRST = { id: 'FIRST_DAY_OF_NEXT_MONTH', code: 'MonthEndDueDateStrategy.firstDayOfNextMonth', value: 'x' };

describe('month end due date', () => {
  it('decides the due dates of monthly repayments only', () => {
    expect(usesMonthEndDueDateStrategy({ repaymentFrequencyType: MONTHS })).toBe(true);
    expect(usesMonthEndDueDateStrategy({ repaymentFrequencyType: { id: MONTHS } })).toBe(true);
    for (const frequency of [
      0,
      1,
      3,
      6,
      '',
      null,
      undefined
    ]) {
      expect(usesMonthEndDueDateStrategy({ repaymentFrequencyType: frequency })).toBe(false);
    }
    expect(usesMonthEndDueDateStrategy(null)).toBe(false);
  });

  it('gives way to a meeting and to a weekday of the month', () => {
    const monthly = { repaymentFrequencyType: MONTHS };
    expect(usesMonthEndDueDateStrategy({ ...monthly, syncRepaymentsWithMeeting: true })).toBe(false);
    expect(usesMonthEndDueDateStrategy({ ...monthly, meeting: { id: 9 } })).toBe(false);
    expect(usesMonthEndDueDateStrategy({ ...monthly, repaymentFrequencyNthDayType: 1 })).toBe(false);
    expect(usesMonthEndDueDateStrategy({ ...monthly, repaymentFrequencyNthDayType: { id: -1 } })).toBe(false);
    expect(usesMonthEndDueDateStrategy({ ...monthly, repaymentFrequencyNthDayType: '' })).toBe(true);
    expect(usesMonthEndDueDateStrategy({ ...monthly, repaymentFrequencyNthDayType: { id: 0 } })).toBe(true);
  });

  it('falls back to the last day of the month', () => {
    expect(monthEndDueDateStrategyId(undefined)).toBe('LAST_DAY_OF_MONTH');
    expect(monthEndDueDateStrategyId(FIRST)).toBe('FIRST_DAY_OF_NEXT_MONTH');
  });

  it('starts a form empty when the server does not offer the setting', () => {
    expect(initialMonthEndDueDateStrategy(undefined, undefined)).toBeNull();
    expect(initialMonthEndDueDateStrategy(undefined, [FIRST])).toBe('LAST_DAY_OF_MONTH');
    expect(initialMonthEndDueDateStrategy(FIRST, [FIRST])).toBe('FIRST_DAY_OF_NEXT_MONTH');
  });

  it('names a rule that is set and in use, in words that have a translation', () => {
    const monthly = { repaymentFrequencyType: { id: MONTHS } };
    expect(monthEndDueDateLabel({ ...monthly, monthEndDueDateStrategy: FIRST })).toBe('First day of next month');
    expect(monthEndDueDateLabel({ ...monthly, monthEndDueDateStrategy: 'LAST_DAY_OF_MONTH' })).toBe(
      'Last day of month'
    );
    expect(monthEndDueDateLabel(monthly)).toBeNull();
    expect(monthEndDueDateLabel({ repaymentFrequencyType: 1, monthEndDueDateStrategy: FIRST })).toBeNull();
    expect(en.labels.catalogs).toHaveProperty(['First day of next month']);
    expect(en.labels.catalogs).toHaveProperty(['Last day of month']);
  });

  it('is sent only when it is set and in use', () => {
    const send = (payload: Record<string, unknown>) => {
      applyMonthEndDueDateStrategyToPayload(payload);
      return payload;
    };
    const monthly = { repaymentFrequencyType: MONTHS, monthEndDueDateStrategy: 'LAST_DAY_OF_MONTH' };
    expect(send({ ...monthly })).toEqual(monthly);
    expect(send({ ...monthly, monthEndDueDateStrategy: null })).not.toHaveProperty('monthEndDueDateStrategy');
    expect(send({ ...monthly, repaymentFrequencyType: 1 })).not.toHaveProperty('monthEndDueDateStrategy');
  });
});
