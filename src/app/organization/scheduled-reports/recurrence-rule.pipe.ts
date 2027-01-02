/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { weekdayName } from 'app/shared/meeting-schedule/meeting-rule.pipe';

const WEEKDAYS = [
  'MO',
  'TU',
  'WE',
  'TH',
  'FR',
  'SA',
  'SU'
];

/** Names of the frequencies, for a rule that only says how often. */
const FREQUENCY_LABELS: Record<string, string> = {
  DAILY: extract('labels.catalogs.Daily'),
  WEEKLY: extract('labels.catalogs.Weekly'),
  MONTHLY: extract('labels.catalogs.Monthly'),
  YEARLY: extract('labels.catalogs.Yearly')
};

/**
 * Describes a recurrence rule, e.g. "Weekly on Monday" for `FREQ=WEEKLY;INTERVAL=1;BYDAY=MO`.
 * A rule it can not describe completely is shown as it is, so the text never leaves out a part of it.
 */
@Pipe({ name: 'recurrenceRule', pure: false })
export class RecurrenceRulePipe implements PipeTransform {
  private translateService = inject(TranslateService);

  transform(recurrence: string | null | undefined): string {
    const text = recurrence?.trim();
    if (!text) {
      return this.translateService.instant('labels.catalogs.Once');
    }
    const {
      FREQ: frequency,
      INTERVAL,
      BYDAY: days,
      BYMONTHDAY: monthDay,
      ...others
    } = Object.fromEntries(
      text
        .toUpperCase()
        .replace(/^RRULE:/, '')
        .split(';')
        .filter(Boolean)
        .map((part) => part.split('='))
    ) as Record<string, string>;
    const interval = Number(INTERVAL ?? 1);
    if (Object.keys(others).length || !Number.isInteger(interval) || interval < 1) {
      return text;
    }
    const describe = (every: string, everyNth: string, params = {}): string =>
      this.translateService.instant(`labels.meetingSchedule.rules.${interval > 1 ? everyNth : every}`, {
        interval,
        ...params
      });

    if (frequency === 'DAILY' && !days && !monthDay) {
      return describe('daily', 'everyDays');
    }
    if (frequency === 'WEEKLY' && days && !monthDay) {
      const weekdays = days.split(',').map((day) => WEEKDAYS.indexOf(day) + 1);
      if (weekdays.every((day) => day > 0)) {
        const language = this.translateService.currentLang || undefined;
        return describe('weekly', 'everyWeeks', {
          weekday: weekdays.map((day) => weekdayName(day, language)).join(', ')
        });
      }
    }
    if (frequency === 'MONTHLY' && monthDay && !days) {
      if (monthDay === '-1') {
        return describe('monthlyLastDay', 'everyMonthsLastDay');
      }
      if (/^\d+$/.test(monthDay)) {
        return describe('monthlyDay', 'everyMonthsDay', { day: monthDay });
      }
    }
    if (interval === 1 && !days && !monthDay && FREQUENCY_LABELS[frequency]) {
      return this.translateService.instant(FREQUENCY_LABELS[frequency]);
    }
    return text;
  }
}
