/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { Dates } from 'app/core/utils/dates';
import { MeetingRulePipe } from './meeting-rule.pipe';

const translationsDir = join(process.cwd(), 'src/assets/translations');
const locales = readdirSync(translationsDir).filter((file) => file.endsWith('.json'));
const readLocale = (file: string) => JSON.parse(readFileSync(join(translationsDir, file), 'utf8'));

describe('MeetingRulePipe', () => {
  let pipe: MeetingRulePipe;
  let translate: TranslateService;
  const monthly = { startDate: [
      2027,
      1,
      5
    ], frequency: { id: 3 }, interval: -1 };
  const secondTuesday = { ...monthly, repeatsOnDay: { id: 2 }, repeatsOnNthDayOfMonth: { id: 2 } };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        MeetingRulePipe,
        { provide: Dates, useValue: { parseDate: ([
              y,
              m,
              d
            ]: number[]) => new Date(y, m - 1, d) } }
      ]
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', readLocale('en-US.json'));
    translate.setTranslation('fr-FR', readLocale('fr-FR.json'));
    translate.use('en-US');
    pipe = TestBed.inject(MeetingRulePipe);
  });

  it('describes a monthly meeting with its full rule', () => {
    expect(pipe.transform(secondTuesday)).toBe('Monthly on the 2nd Tuesday');
    expect(pipe.transform({ ...secondTuesday, interval: 2, repeatsOnNthDayOfMonth: { id: -1 } })).toBe(
      'Every 2 months on the last Tuesday'
    );
    expect(pipe.transform({ ...monthly, repeatsOnDayOfMonth: 15 })).toBe('Monthly on day 15');
    expect(pipe.transform({ ...monthly, repeatsOnDayOfMonth: -1 })).toBe('Monthly on the last day');
    // Without a day of its own, the meeting repeats on the day of its start date.
    expect(pipe.transform(monthly)).toBe('Monthly on day 5');
  });

  it('describes daily, weekly and yearly meetings', () => {
    expect(pipe.transform({ ...monthly, frequency: { id: 1 }, interval: 1 })).toBe('Daily');
    expect(pipe.transform({ ...monthly, frequency: { id: 2 }, interval: 2, repeatsOnDay: { id: 4 } })).toBe(
      'Every 2 weeks on Thursday'
    );
    expect(pipe.transform({ ...monthly, frequency: { id: 4 } })).toBe('Yearly on January 5');
  });

  it('uses the picked language', () => {
    translate.use('fr-FR');
    expect(pipe.transform(secondTuesday)).toBe('Chaque mois, le 2e mardi');
  });

  it('gives no text without a meeting', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform({ ...monthly, frequency: { id: 0 } })).toBe('');
  });

  it('has the labels, with their placeholders, in every language', () => {
    const labels = (value: any, path = ''): [
      string,
      string
    ][] =>
      typeof value === 'string'
        ? [[
              path,
              (value.match(/{{\w+}}/g) ?? []).sort().join()
            ]]
        : Object.entries(value).flatMap(
            ([
              key,
              child
            ]) => labels(child, `${path}.${key}`)
          );
    const english = labels(readLocale('en-US.json').labels.meetingSchedule);
    for (const locale of locales) {
      expect([
        locale,
        labels(readLocale(locale).labels.meetingSchedule)
      ]).toEqual([
        locale,
        english
      ]);
    }
  });
});
