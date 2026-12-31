/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { NEVER } from 'rxjs';
import { CreditOriginationMomentPipe, isDateSource } from './credit-origination-moment.pipe';

describe('CreditOriginationMomentPipe', () => {
  const settings = { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm:ss', language: { code: 'en' } };

  function show(value: string, isDate: boolean): string {
    TestBed.configureTestingModule({
      providers: [
        CreditOriginationMomentPipe,
        DateFormatPipe,
        DatetimeFormatPipe,
        Dates,
        DatePipe,
        { provide: SettingsService, useValue: settings },
        { provide: TranslateService, useValue: { onLangChange: NEVER } }
      ]
    });
    // The real format, always in UTC instead of the time zone of the machine that runs the test.
    const datetimes = TestBed.inject(DatetimeFormatPipe);
    const format = datetimes.transform.bind(datetimes);
    jest.spyOn(datetimes, 'transform').mockImplementation((time) => format(time, undefined, true));
    return TestBed.inject(CreditOriginationMomentPipe).transform(value, isDate);
  }

  it.each([
    '2026-12-20T00:00:00Z',
    '2026-12-20T00:00Z',
    '2026-12-20T00:00:00.000+00:00'
  ])('shows the date sent as %s without a time or a change of day', (value) => {
    expect(show(value, true)).toBe('20 December 2026');
  });

  it.each([
    [
      '2026-12-20T00:00:00Z',
      '20 December 2026 00:00:00'
    ],
    [
      '2026-12-20T00:00:01Z',
      '20 December 2026 00:00:01'
    ],
    [
      '2026-12-20T00:00:00-06:00',
      '20 December 2026 06:00:00'
    ],
    [
      '2026-12-20T19:07:54Z',
      '20 December 2026 19:07:54'
    ]
  ])('keeps the time of an event recorded at %s', (value, expected) => {
    expect(show(value, false)).toBe(expected);
  });

  it('never drops a time that was sent for a date', () => {
    expect(show('2026-12-20T19:07:54Z', true)).toBe('20 December 2026 19:07:54');
  });

  it('knows the records that hold a date by the source the backend names', () => {
    expect(isDateSource('m_loan.disbursedon_date')).toBe(true);
    expect(isDateSource('m_credit_origination_stage_event')).toBe(false);
    expect(isDateSource(null)).toBe(false);
  });
});
