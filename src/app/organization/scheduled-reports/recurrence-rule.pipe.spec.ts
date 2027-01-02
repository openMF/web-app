/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import translations from '../../../assets/translations/en-US.json';
import { RecurrenceRulePipe } from './recurrence-rule.pipe';

describe('RecurrenceRulePipe', () => {
  let pipe: RecurrenceRulePipe;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()], providers: [RecurrenceRulePipe] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', translations as any);
    translate.use('en-US');
    pipe = TestBed.inject(RecurrenceRulePipe);
  });

  it.each([
    [
      undefined,
      'Once'
    ],
    [
      '',
      'Once'
    ],
    [
      'FREQ=DAILY;INTERVAL=1',
      'Daily'
    ],
    [
      'FREQ=DAILY;INTERVAL=3',
      'Every 3 days'
    ],
    [
      'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO',
      'Weekly on Monday'
    ],
    [
      'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR',
      'Every 2 weeks on Monday, Wednesday, Friday'
    ],
    [
      'FREQ=WEEKLY',
      'Weekly'
    ],
    [
      'FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=15',
      'Monthly on day 15'
    ],
    [
      'FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=-1',
      'Monthly on the last day'
    ],
    [
      'RRULE:FREQ=YEARLY;INTERVAL=1',
      'Yearly'
    ]
  ])('describes %s as "%s"', (rule, text) => {
    expect(pipe.transform(rule)).toBe(text);
  });

  it.each([
    'FREQ=DAILY;INTERVAL=1;COUNT=5',
    'FREQ=MONTHLY;INTERVAL=1;BYDAY=2TU',
    'FREQ=MONTHLY;INTERVAL=2',
    'FREQ=WEEKLY;INTERVAL=0;BYDAY=MO',
    'every Monday'
  ])('shows %s as it is, because a part of it has no text', (rule) => {
    expect(pipe.transform(rule)).toBe(rule);
  });
});
