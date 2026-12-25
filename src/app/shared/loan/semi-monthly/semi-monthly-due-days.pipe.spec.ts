/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { SEMI_MONTHLY_LAST_DAY_OF_MONTH } from './semi-monthly';
import { SemiMonthlyDayPipe, SemiMonthlyDueDaysPipe } from './semi-monthly-due-days.pipe';

interface MockTranslateService {
  instant: jest.Mock<string, [
      string,
      Record<string, number>?
    ]>;
}

describe('SemiMonthlyDueDaysPipe', () => {
  let pipe: SemiMonthlyDueDaysPipe;
  let mockTranslateService: MockTranslateService;

  beforeEach(() => {
    mockTranslateService = {
      instant: jest.fn((key: string, params?: Record<string, number>) =>
        params ? `${key}:${JSON.stringify(params)}` : key
      )
    };

    TestBed.configureTestingModule({
      providers: [
        SemiMonthlyDueDaysPipe,
        { provide: TranslateService, useValue: mockTranslateService }
      ]
    });

    pipe = TestBed.inject(SemiMonthlyDueDaysPipe);
  });

  it('should create an instance', () => {
    expect(pipe).toBeTruthy();
  });

  describe('valid day pairs', () => {
    it.each<[
        unknown,
        unknown,
        number,
        number
      ]>([
      [
        10,
        25,
        10,
        25
      ],
      [
        1,
        15,
        1,
        15
      ],
      [
        '5',
        '20',
        5,
        20
      ],
      [
        27,
        30,
        27,
        30
      ]
    ])(
      'should translate pair (%p, %p) with normalized numbers (%i, %i)',
      (firstDay, secondDay, expectedFirst, expectedSecond) => {
        const result = pipe.transform(firstDay, secondDay);

        expect(mockTranslateService.instant).toHaveBeenCalledWith('labels.text.Semi-monthly due days', {
          first: expectedFirst,
          second: expectedSecond
        });
        expect(result).toBe(
          `labels.text.Semi-monthly due days:${JSON.stringify({ first: expectedFirst, second: expectedSecond })}`
        );
      }
    );
  });

  describe('last day of month as second day', () => {
    it.each<[
        unknown,
        unknown,
        number
      ]>([
      [
        15,
        SEMI_MONTHLY_LAST_DAY_OF_MONTH,
        15
      ],
      [
        1,
        31,
        1
      ],
      [
        '10',
        '31',
        10
      ],
      [
        27,
        '31',
        27
      ]
    ])('should use the last-day translation key for (%p, %p)', (firstDay, secondDay, expectedFirst) => {
      const result = pipe.transform(firstDay, secondDay);

      expect(mockTranslateService.instant).toHaveBeenCalledWith('labels.text.Semi-monthly due days last day', {
        first: expectedFirst
      });
      expect(result).toBe(`labels.text.Semi-monthly due days last day:${JSON.stringify({ first: expectedFirst })}`);
    });
  });

  describe('invalid day pairs', () => {
    it.each<[
        string,
        unknown,
        unknown
      ]>([
      [
        'null first day',
        null,
        25
      ],
      [
        'null second day',
        10,
        null
      ],
      [
        'undefined first day',
        undefined,
        25
      ],
      [
        'undefined second day',
        10,
        undefined
      ],
      [
        'empty string first day',
        '',
        25
      ],
      [
        'empty string second day',
        10,
        ''
      ],
      [
        'reversed days',
        20,
        10
      ],
      [
        'equal days',
        15,
        15
      ],
      [
        'first day below minimum',
        0,
        15
      ],
      [
        'first day above maximum',
        28,
        31
      ],
      [
        'second day above maximum',
        10,
        32
      ],
      [
        'non-integer first day',
        5.5,
        20
      ],
      [
        'non-integer second day',
        5,
        20.5
      ],
      [
        'non-numeric string input',
        'abc',
        20
      ]
    ])('should return empty string for %s without calling TranslateService.instant', (_label, firstDay, secondDay) => {
      const result = pipe.transform(firstDay, secondDay);

      expect(result).toBe('');
      expect(mockTranslateService.instant).not.toHaveBeenCalled();
    });
  });
});

describe('SemiMonthlyDayPipe', () => {
  let pipe: SemiMonthlyDayPipe;
  let mockTranslateService: MockTranslateService;

  beforeEach(() => {
    mockTranslateService = {
      instant: jest.fn((key: string) => `translated:${key}`)
    };

    TestBed.configureTestingModule({
      providers: [
        SemiMonthlyDayPipe,
        { provide: TranslateService, useValue: mockTranslateService }
      ]
    });

    pipe = TestBed.inject(SemiMonthlyDayPipe);
  });

  it('should create an instance', () => {
    expect(pipe).toBeTruthy();
  });

  describe('empty inputs', () => {
    it.each<[
        string,
        unknown
      ]>([
      [
        'null',
        null
      ],
      [
        'undefined',
        undefined
      ],
      [
        'empty string',
        ''
      ]
    ])('should return empty string for %s without calling TranslateService.instant', (_label, day) => {
      const result = pipe.transform(day);

      expect(result).toBe('');
      expect(mockTranslateService.instant).not.toHaveBeenCalled();
    });
  });

  describe('last day of month', () => {
    it.each<[unknown]>([
      [SEMI_MONTHLY_LAST_DAY_OF_MONTH],
      ['31']
    ])('should translate %p as last day of the month', (day) => {
      const result = pipe.transform(day);

      expect(mockTranslateService.instant).toHaveBeenCalledWith('labels.text.Last day of the month');
      expect(result).toBe('translated:labels.text.Last day of the month');
    });
  });

  describe('ordinary day values', () => {
    it.each<[
        unknown,
        string
      ]>([
      [
        1,
        '1'
      ],
      [
        15,
        '15'
      ],
      [
        30,
        '30'
      ],
      [
        '10',
        '10'
      ]
    ])('should format %p as "%s" without calling TranslateService.instant', (day, expected) => {
      const result = pipe.transform(day);

      expect(result).toBe(expected);
      expect(mockTranslateService.instant).not.toHaveBeenCalled();
    });
  });
});
