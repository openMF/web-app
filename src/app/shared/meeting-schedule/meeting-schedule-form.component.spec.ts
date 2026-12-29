/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { MeetingScheduleFormComponent } from './meeting-schedule-form.component';

const template = {
  frequencyOptions: [
    { id: 1, value: 'DAILY' },
    { id: 2, value: 'WEEKLY' },
    { id: 3, value: 'MONTHLY' },
    { id: 4, value: 'YEARLY' }
  ],
  repeatsOnDayOptions: [
    { id: 1, value: 'MO' },
    { id: 2, value: 'TU' }
  ]
};
const iso = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

describe('MeetingScheduleFormComponent', () => {
  let fixture: ComponentFixture<MeetingScheduleFormComponent>;
  let component: MeetingScheduleFormComponent;

  function open(calendar: any = {}, inputs: Record<string, boolean> = {}) {
    fixture = TestBed.createComponent(MeetingScheduleFormComponent);
    fixture.componentRef.setInput('calendar', { ...template, ...calendar });
    Object.entries(inputs).forEach(
      ([
        name,
        value
      ]) => fixture.componentRef.setInput(name, value)
    );
    component = fixture.componentInstance;
    fixture.detectChanges();
  }
  const edit = (calendar: any) =>
    open(
      { startDate: [
          2040,
          1,
          5
        ], ...calendar },
      { editing: true }
    );
  const text = () => {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  };
  const pickDay = (day: number) => {
    component.form.controls.dayOfMonth.markAsDirty();
    component.form.patchValue({ dayOfMonth: day });
  };

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2039, 11, 1), doNotFake: [
        'nextTick',
        'queueMicrotask',
        'setImmediate'
      ] });
    TestBed.configureTestingModule({
      imports: [
        MeetingScheduleFormComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: ActivatedRoute, useValue: {} },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'yyyy-MM-dd', maxFutureDate: new Date(2100, 0, 1) }
        },
        Dates,
        DatePipe
      ]
    });
  });

  afterEach(() => jest.useRealTimers());

  it('attaches a daily meeting when only the start date is picked', () => {
    open();
    expect(component.form.valid).toBe(false);
    component.form.patchValue({ startDate: new Date(2040, 0, 5) });

    expect(component.form.valid).toBe(true);
    expect(component.scheduleData).toEqual({
      startDate: '2040-01-05',
      repeating: true,
      frequency: 1,
      interval: '1',
      dateFormat: 'yyyy-MM-dd',
      locale: 'en'
    });
  });

  it('offers a meeting that takes place once only where it is allowed', () => {
    open();
    expect(fixture.nativeElement.querySelector('mat-checkbox')).toBeNull();

    open({}, { repeatOptional: true });
    component.form.patchValue({ startDate: new Date(2040, 0, 5) });
    expect(fixture.nativeElement.querySelector('mat-checkbox')).not.toBeNull();
    expect(component.form.valid).toBe(true);
    expect(component.nextDates).toEqual([]);
    expect(component.scheduleData).toEqual({
      startDate: '2040-01-05',
      repeating: false,
      dateFormat: 'yyyy-MM-dd',
      locale: 'en'
    });
  });

  it('asks for the day of a weekly meeting and sends it', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 5), frequency: 2 });
    expect(component.form.valid).toBe(false);

    component.form.patchValue({ weekday: 1 });
    expect(component.form.valid).toBe(true);
    expect(component.scheduleData).toMatchObject({ frequency: 2, repeatsOnDay: 1 });
    expect(component.scheduleData).not.toHaveProperty('repeatsOnNthDayOfMonth');
  });

  it('keeps the interval only when the new frequency offers it', () => {
    open();
    component.form.patchValue({ frequency: 3, interval: '11' });
    component.form.patchValue({ frequency: 1 });
    expect(component.form.value.interval).toBe('1');

    component.form.patchValue({ interval: '3' });
    component.form.patchValue({ frequency: 4 });
    expect(component.form.value.interval).toBe('3');
  });

  it('sends the 2nd Tuesday and shows its dates', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 5), frequency: 3, monthlyType: 'weekday' });
    expect(component.form.valid).toBe(false);
    component.form.patchValue({ week: 2, weekday: 2 });

    expect(component.form.valid).toBe(true);
    expect(component.scheduleData).toMatchObject({ repeatsOnNthDayOfMonth: 2, repeatsOnLastWeekdayOfMonth: 2 });
    expect(component.scheduleData).not.toHaveProperty('repeatsOnDayOfMonth');
    expect(component.scheduleData).not.toHaveProperty('repeatsOnDay');
    expect(component.nextDates.map(iso)).toEqual([
      '2040-1-10',
      '2040-2-14',
      '2040-3-13',
      '2040-4-10',
      '2040-5-8',
      '2040-6-12'
    ]);
    expect(text()).toContain('labels.meetingSchedule.nextDates');
  });

  it('repeats on the day of the start date until a day is picked', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 5), frequency: 3 });
    expect(component.scheduleData).toMatchObject({ repeatsOnNthDayOfMonth: -2, repeatsOnDayOfMonth: 5 });

    component.form.patchValue({ startDate: new Date(2040, 0, 9) });
    expect(component.form.value.dayOfMonth).toBe(9);

    pickDay(15);
    component.form.patchValue({ startDate: new Date(2040, 0, 12) });
    expect(component.scheduleData).toMatchObject({ repeatsOnNthDayOfMonth: -2, repeatsOnDayOfMonth: 15 });
  });

  it('warns that a meeting on day 31 skips the short months', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 31), frequency: 3 });
    expect(component.form.valid).toBe(true);
    expect(text()).toContain('labels.meetingSchedule.skipsMonths');
    expect(component.nextDates.map(iso).slice(0, 2)).toEqual([
      '2040-1-31',
      '2040-3-31'
    ]);

    pickDay(-1);
    expect(text()).not.toContain('labels.meetingSchedule.skipsMonths');
    expect(component.scheduleData).toMatchObject({ repeatsOnNthDayOfMonth: -1 });
    expect(component.scheduleData).not.toHaveProperty('repeatsOnDayOfMonth');
  });

  it('offers a day after the 28th only when the meeting starts on it', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 30), frequency: 3 });
    expect(component.daysOfMonth.slice(-2)).toEqual([
      28,
      30
    ]);
    pickDay(30);

    component.form.patchValue({ startDate: new Date(2040, 1, 10) });
    expect(component.daysOfMonth).toHaveLength(28);
    expect(component.form.value.dayOfMonth).toBe(10);
  });

  it('refuses a start date with which the server would create wrong dates', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 30), frequency: 3, monthlyType: 'weekday' });
    component.form.patchValue({ week: -1, weekday: 5 });
    expect(component.form.valid).toBe(false);
    expect(component.nextDates).toEqual([]);
    expect(text()).toContain('labels.meetingSchedule.startDayTooLate');

    component.form.patchValue({ startDate: new Date(2040, 0, 5) });
    expect(component.form.valid).toBe(true);
    expect(iso(component.nextDates[0])).toBe('2040-1-27');
  });

  it('sends the meeting time when it is set', () => {
    open();
    component.form.patchValue({ startDate: new Date(2040, 0, 5), meetingTime: '09:30' });
    expect(component.scheduleData).toMatchObject({ meetingtime: '09:30', timeFormat: 'HH:mm' });
  });

  it('loads and keeps the rule and time of the saved meeting', () => {
    edit({
      frequency: { id: 3 },
      interval: -1,
      repeatsOnDay: { id: 2 },
      repeatsOnNthDayOfMonth: { id: 2 },
      meetingTime: '14:15:00'
    });
    expect(component.form.valid).toBe(true);
    expect(component.scheduleData).toMatchObject({
      startDate: '2040-01-05',
      repeating: true,
      frequency: 3,
      interval: '1',
      repeatsOnNthDayOfMonth: 2,
      repeatsOnLastWeekdayOfMonth: 2,
      meetingtime: '14:15'
    });

    // The API cannot remove a saved time.
    component.form.patchValue({ meetingTime: '' });
    expect(component.form.valid).toBe(false);
  });

  it('keeps the saved day of the month when the start date changes', () => {
    edit({ frequency: { id: 3 }, interval: 1, repeatsOnNthDayOfMonth: { id: -2 }, repeatsOnDayOfMonth: 15 });
    component.form.patchValue({ startDate: new Date(2040, 1, 20) });
    expect(component.form.value.dayOfMonth).toBe(15);
  });

  it('offers the saved interval when its frequency does not list it', () => {
    edit({ frequency: { id: 2 }, interval: 4, repeatsOnDay: { id: 1 } });
    expect(component.form.value.interval).toBe('4');
    expect(component.intervals).toEqual([
      '1',
      '2',
      '3',
      '4'
    ]);

    component.form.patchValue({ frequency: 1 });
    expect(component.form.value.interval).toBe('1');
    expect(component.intervals).not.toContain('4');
  });

  it('asks for the day when a saved monthly meeting becomes weekly', () => {
    edit({ frequency: { id: 3 }, interval: 11 });
    expect(component.form.value.interval).toBe('11');
    component.form.patchValue({ frequency: 2 });

    expect(component.form.value.interval).toBe('1');
    expect(component.form.controls.weekday.valid).toBe(false);
  });
});
