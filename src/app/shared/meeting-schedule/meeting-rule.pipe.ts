/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { LAST, MeetingFrequency, readMeetingRule } from './meeting-recurrence';

/** Translation keys of the weeks of the month offered for a monthly meeting. */
export const WEEK_LABELS: Record<number, string> = {
  1: extract('labels.meetingSchedule.weeks.first'),
  2: extract('labels.meetingSchedule.weeks.second'),
  3: extract('labels.meetingSchedule.weeks.third'),
  4: extract('labels.meetingSchedule.weeks.fourth'),
  [LAST]: extract('labels.meetingSchedule.weeks.last')
};

/** Translation keys per rule: for a meeting in every period, and in every n-th period. */
const RULE_LABELS = {
  daily: [
    extract('labels.meetingSchedule.rules.daily'),
    extract('labels.meetingSchedule.rules.everyDays')
  ],
  weekly: [
    extract('labels.meetingSchedule.rules.weekly'),
    extract('labels.meetingSchedule.rules.everyWeeks')
  ],
  monthlyDay: [
    extract('labels.meetingSchedule.rules.monthlyDay'),
    extract('labels.meetingSchedule.rules.everyMonthsDay')
  ],
  monthlyLastDay: [
    extract('labels.meetingSchedule.rules.monthlyLastDay'),
    extract('labels.meetingSchedule.rules.everyMonthsLastDay')
  ],
  monthlyWeekday: [
    extract('labels.meetingSchedule.rules.monthlyWeekday'),
    extract('labels.meetingSchedule.rules.everyMonthsWeekday')
  ],
  yearly: [
    extract('labels.meetingSchedule.rules.yearly'),
    extract('labels.meetingSchedule.rules.everyYears')
  ]
};

/** Name of a weekday, 1 (Monday) to 7 (Sunday), in the given language. */
export function weekdayName(weekday: number, language?: string): string {
  // 1 January 2024 was a Monday.
  return new Intl.DateTimeFormat(language, { weekday: 'long' }).format(new Date(2024, 0, weekday));
}

/** Describes when the meetings of a calendar take place, e.g. "Monthly on the 2nd Tuesday". */
@Pipe({ name: 'meetingRule', pure: false })
export class MeetingRulePipe implements PipeTransform {
  private translateService = inject(TranslateService);
  private dateUtils = inject(Dates);

  /**
   * @param {any} calendar Calendar as returned by the calendars API.
   * @returns {string} The rule, or an empty text when the calendar has none.
   */
  transform(calendar: any): string {
    if (!calendar?.frequency?.id || !calendar.startDate) {
      return '';
    }
    const language = this.translateService.currentLang || undefined;
    const startDate = this.dateUtils.parseDate(calendar.startDate);
    const rule = readMeetingRule(calendar, startDate);
    const describe = (labels: string[], params = {}) =>
      this.translateService.instant(labels[rule.interval > 1 ? 1 : 0], { interval: rule.interval, ...params });

    switch (rule.frequency) {
      case MeetingFrequency.DAILY:
        return describe(RULE_LABELS.daily);
      case MeetingFrequency.WEEKLY:
        return describe(RULE_LABELS.weekly, {
          weekday: weekdayName(rule.weekday ?? (startDate.getDay() || 7), language)
        });
      case MeetingFrequency.MONTHLY:
        if (rule.week) {
          return describe(RULE_LABELS.monthlyWeekday, {
            week: this.translateService.instant(WEEK_LABELS[rule.week]),
            weekday: weekdayName(rule.weekday, language)
          });
        }
        return rule.dayOfMonth === LAST
          ? describe(RULE_LABELS.monthlyLastDay)
          : describe(RULE_LABELS.monthlyDay, { day: rule.dayOfMonth });
      case MeetingFrequency.YEARLY:
        return describe(RULE_LABELS.yearly, {
          date: new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' }).format(startDate)
        });
      default:
        return '';
    }
  }
}
