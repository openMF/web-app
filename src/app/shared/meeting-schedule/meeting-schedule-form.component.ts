/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  LAST,
  MeetingFrequency,
  MeetingRule,
  ON_DAY,
  SHORTEST_MONTH,
  needsEarlierStartDate,
  nextMeetingDates,
  readMeetingRule,
  skipsMonths
} from './meeting-recurrence';
import { WEEK_LABELS, weekdayName } from './meeting-rule.pipe';

/** Highest interval offered per frequency. */
const MAX_INTERVALS: Record<number, number> = {
  [MeetingFrequency.DAILY]: 3,
  [MeetingFrequency.WEEKLY]: 3,
  [MeetingFrequency.MONTHLY]: 11,
  [MeetingFrequency.YEARLY]: 5
};

/** Number of meeting dates shown before saving. */
const PREVIEW_COUNT = 6;

const TIME_FORMAT = 'HH:mm';

/**
 * Schedule of a group or center meeting: the start date, how often it repeats and the time.
 * Used by Attach Meeting and Edit Meeting, which send `scheduleData` together with their own fields.
 */
@Component({
  selector: 'mifosx-meeting-schedule-form',
  templateUrl: './meeting-schedule-form.component.html',
  styleUrls: ['./meeting-schedule-form.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    NgTemplateOutlet
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MeetingScheduleFormComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /** Calendar template, with the saved meeting when it is edited. */
  readonly calendar = input.required<any>();
  /** Whether a saved meeting is edited. */
  readonly editing = input(false);
  /** Whether the meeting may also take place only once. */
  readonly repeatOptional = input(false);

  readonly minDate = new Date(2000, 0, 1);
  readonly maxDate = this.settingsService.maxFutureDate;
  readonly lastDay = LAST;
  readonly weeks = [
    1,
    2,
    3,
    4,
    LAST
  ].map((value) => ({ value, label: WEEK_LABELS[value] }));

  /** Only the controls that apply to the picked frequency are enabled. */
  readonly form = this.formBuilder.group(
    {
      startDate: [
        null as Date | null,
        Validators.required
      ],
      repeating: [true],
      frequency: [
        MeetingFrequency.DAILY as number,
        Validators.required
      ],
      interval: [
        '1',
        Validators.required
      ],
      monthlyType: [
        'day' as 'day' | 'weekday',
        Validators.required
      ],
      dayOfMonth: [
        null as number | null,
        Validators.required
      ],
      week: [
        null as number | null,
        Validators.required
      ],
      weekday: [
        null as number | null,
        Validators.required
      ],
      meetingTime: ['']
    },
    { validators: (control: AbstractControl) => this.validateStartDate(control) }
  );

  /** Intervals offered for the picked frequency. */
  intervals: string[] = [];
  /** Days of the month offered for the picked start date. */
  daysOfMonth: number[] = [];
  /** The first meeting dates of the picked schedule. */
  nextDates: Date[] = [];
  /** Whether some months have no meeting. */
  skipsMonths = false;

  /** Rule of the edited meeting. */
  private savedRule: MeetingRule | null = null;
  /** Whether the edited meeting has a day of its own, instead of the day of its start date. */
  private hasSavedDay = false;

  ngOnInit(): void {
    if (this.editing()) {
      this.loadMeeting();
    } else if (this.repeatOptional()) {
      this.form.controls.repeating.setValue(false);
    }
    this.updateSchedule();
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.updateSchedule());
  }

  /** Names of the weekdays in the current language. */
  weekdayName(weekday: number): string {
    return weekdayName(weekday, this.translateService.currentLang || undefined);
  }

  /** The schedule as the calendars API expects it. */
  get scheduleData(): any {
    const value = this.form.value;
    const data: any = {
      startDate: this.dateUtils.formatDate(value.startDate, this.settingsService.dateFormat),
      repeating: value.repeating,
      dateFormat: this.settingsService.dateFormat,
      locale: this.settingsService.language.code
    };
    if (value.repeating) {
      data.frequency = value.frequency;
      data.interval = value.interval;
    }
    if (value.repeating && value.frequency === MeetingFrequency.WEEKLY) {
      data.repeatsOnDay = value.weekday;
    }
    if (value.repeating && value.frequency === MeetingFrequency.MONTHLY) {
      if (value.monthlyType === 'weekday') {
        data.repeatsOnNthDayOfMonth = value.week;
        data.repeatsOnLastWeekdayOfMonth = value.weekday;
      } else if (value.dayOfMonth === LAST) {
        data.repeatsOnNthDayOfMonth = LAST;
      } else {
        // The API has no day after the 28th. With such a day the meeting repeats on the day of the start date,
        // which is the only day after the 28th that this form offers.
        data.repeatsOnNthDayOfMonth = ON_DAY;
        data.repeatsOnDayOfMonth = value.dayOfMonth;
      }
    }
    if (value.meetingTime) {
      data.meetingtime = value.meetingTime;
      data.timeFormat = TIME_FORMAT;
    }
    return data;
  }

  /** Fills the form with the saved meeting. */
  private loadMeeting(): void {
    const calendar = this.calendar();
    const startDate = calendar.startDate ? this.dateUtils.parseDate(calendar.startDate) : null;
    const rule = readMeetingRule(calendar, startDate);
    this.savedRule = rule;
    this.hasSavedDay = !!calendar.repeatsOnDayOfMonth;
    if (calendar.meetingTime) {
      // The API ignores an empty time, so a saved time can be changed but not removed.
      this.form.controls.meetingTime.addValidators(Validators.required);
    }
    this.form.patchValue({
      startDate,
      frequency: rule.frequency,
      interval: `${rule.interval}`,
      monthlyType: rule.week ? 'weekday' : 'day',
      dayOfMonth: rule.dayOfMonth ?? null,
      week: rule.week ?? null,
      weekday: rule.weekday ?? null,
      meetingTime: calendar.meetingTime ? `${calendar.meetingTime}`.slice(0, TIME_FORMAT.length) : ''
    });
  }

  /** Brings the fields, their options and the meeting dates in line with the picked values. */
  private updateSchedule(): void {
    const controls = this.form.controls;
    const { startDate, repeating, frequency, monthlyType } = this.form.getRawValue();
    const weekly = repeating && frequency === MeetingFrequency.WEEKLY;
    const monthly = repeating && frequency === MeetingFrequency.MONTHLY;
    const onWeekday = monthly && monthlyType === 'weekday';

    this.updateIntervals(frequency);
    this.updateDaysOfMonth(startDate);
    this.toggle(controls.frequency, repeating);
    this.toggle(controls.interval, repeating);
    this.toggle(controls.monthlyType, monthly);
    this.toggle(controls.dayOfMonth, monthly && !onWeekday);
    this.toggle(controls.week, onWeekday);
    this.toggle(controls.weekday, weekly || onWeekday);

    const rule = this.pickedRule();
    const complete = !!rule && !!startDate && !this.form.hasError('startDayTooLate');
    this.nextDates = complete ? nextMeetingDates(rule, startDate, this.today(), PREVIEW_COUNT) : [];
    this.skipsMonths = complete && skipsMonths(rule, startDate);
  }

  private updateIntervals(frequency: number): void {
    this.intervals = Array.from({ length: MAX_INTERVALS[frequency] ?? 1 }, (_, index) => `${index + 1}`);
    // The saved interval may not be in the list. Show it, so that saving does not send a value the user cannot see.
    const savedInterval = `${this.savedRule?.interval}`;
    if (this.savedRule?.frequency === frequency && !this.intervals.includes(savedInterval)) {
      this.intervals.push(savedInterval);
    }
    // The new frequency may not offer the interval picked before.
    if (!this.intervals.includes(this.form.controls.interval.value)) {
      this.form.controls.interval.setValue('1', { emitEvent: false });
    }
  }

  private updateDaysOfMonth(startDate: Date | null): void {
    const control = this.form.controls.dayOfMonth;
    const startDay = startDate?.getDate() ?? null;
    this.daysOfMonth = Array.from({ length: SHORTEST_MONTH }, (_, index) => index + 1);
    if (startDay > SHORTEST_MONTH) {
      this.daysOfMonth.push(startDay);
    }
    // Until a day is picked, the meeting repeats on the day of its start date.
    const followsStartDate = !control.dirty && !this.hasSavedDay;
    const offered = control.value === LAST || this.daysOfMonth.includes(control.value);
    if ((followsStartDate || !offered) && control.value !== startDay) {
      control.setValue(startDay, { emitEvent: false });
    }
  }

  private toggle(control: AbstractControl, enabled: boolean): void {
    if (enabled && control.disabled) {
      control.enable({ emitEvent: false });
    } else if (!enabled && control.enabled) {
      control.disable({ emitEvent: false });
    }
  }

  /** The rule of the picked values, or null when the meeting does not repeat or a value is missing. */
  private pickedRule(): MeetingRule | null {
    const { repeating, frequency, interval, monthlyType, dayOfMonth, week, weekday } = this.form.value;
    if (!repeating) {
      return null;
    }
    const rule: MeetingRule = { frequency, interval: Number(interval) };
    if (frequency === MeetingFrequency.WEEKLY) {
      return weekday ? { ...rule, weekday } : null;
    }
    if (frequency === MeetingFrequency.MONTHLY) {
      if (monthlyType === 'weekday') {
        return week && weekday ? { ...rule, week, weekday } : null;
      }
      return dayOfMonth ? { ...rule, dayOfMonth } : null;
    }
    return rule;
  }

  private validateStartDate(control: AbstractControl): ValidationErrors | null {
    // The form validates itself once while it is being created.
    const rule = this.form && this.pickedRule();
    const startDate = control.value.startDate;
    return rule && startDate && needsEarlierStartDate(rule, startDate) ? { startDayTooLate: true } : null;
  }

  private today(): Date {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }
}
