/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { DateAdapter } from '@angular/material/core';
import { CustomDateAdapter } from './custom-date-adapter';
import { SettingsService } from 'app/settings/settings.service';
import { registerLocaleData } from '@angular/common';
import localeAZ from '@angular/common/locales/az';
import localeCS from '@angular/common/locales/cs';
import localeDE from '@angular/common/locales/de';
import localeES from '@angular/common/locales/es';
import localeFR from '@angular/common/locales/fr';
import localeIT from '@angular/common/locales/it';
import localeKO from '@angular/common/locales/ko';
import localeLT from '@angular/common/locales/lt';
import localeLV from '@angular/common/locales/lv';
import localeNE from '@angular/common/locales/ne';
import localePT from '@angular/common/locales/pt';
import localeSW from '@angular/common/locales/sw';

const locales = [
  localeAZ,
  localeCS,
  localeDE,
  localeES,
  localeFR,
  localeIT,
  localeKO,
  localeLT,
  localeLV,
  localeNE,
  localePT,
  localeSW
];
locales.forEach((locale) => registerLocaleData(locale));

describe('CustomDateAdapter', () => {
  let adapter: CustomDateAdapter;
  let settingsServiceMock: { dateFormat: string; language: { code: string } };

  beforeEach(() => {
    settingsServiceMock = {
      dateFormat: 'dd/MM/yyyy',
      language: { code: 'en' }
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsService, useValue: settingsServiceMock },
        { provide: DateAdapter, useClass: CustomDateAdapter }
      ]
    });

    adapter = TestBed.inject(DateAdapter) as CustomDateAdapter;
  });

  it('should be created', () => {
    expect(adapter).toBeTruthy();
  });

  describe('format', () => {
    it('should format a valid date using configured dateFormat', () => {
      settingsServiceMock.dateFormat = 'dd/MM/yyyy';
      const date = new Date(2026, 3, 8);
      expect(adapter.format(date, {})).toBe('08/04/2026');
    });

    it('should format a valid date in yyyy-MM-dd format', () => {
      settingsServiceMock.dateFormat = 'yyyy-MM-dd';
      const date = new Date(2026, 11, 24);
      expect(adapter.format(date, {})).toBe('2026-12-24');
    });

    it('should throw when formatting an invalid date', () => {
      expect(() => adapter.format(new Date('invalid'), {})).toThrow('CustomDateAdapter: Cannot format invalid date.');
    });
  });

  describe('parse - dates with month names', () => {
    const codes = [
      'az',
      'cs',
      'de',
      'en',
      'es',
      'fr',
      'it',
      'ko',
      'lt',
      'lv',
      'ne',
      'pt',
      'sw'
    ];
    const formats = [
      'dd MMMM yyyy',
      'd MMM yyyy',
      'MMMM dd, yyyy',
      'dd-MMM-yy'
    ];

    it.each(codes)('reads back every month as the field shows it in %s', (code) => {
      settingsServiceMock.language.code = code;
      for (const dateFormat of formats) {
        settingsServiceMock.dateFormat = dateFormat;
        for (let month = 0; month < 12; month++) {
          const date = new Date(2026, month, 16);
          expect(adapter.parse(adapter.format(date, {}))).toEqual(date);
        }
      }
    });

    it('ignores letter case and leading zeros', () => {
      settingsServiceMock.language.code = 'fr';
      settingsServiceMock.dateFormat = 'dd MMMM yyyy';

      expect(adapter.parse('5 Décembre 2026')).toEqual(new Date(2026, 11, 5));
    });

    it('rejects a day the month does not have and an unknown month name', () => {
      settingsServiceMock.language.code = 'fr';
      settingsServiceMock.dateFormat = 'dd MMMM yyyy';

      expect(adapter.isValid(adapter.parse('31 février 2026'))).toBe(false);
      expect(adapter.isValid(adapter.parse('16 xyz 2026'))).toBe(false);
    });

    it('still reads other English notations', () => {
      settingsServiceMock.dateFormat = 'dd MMMM yyyy';

      expect(adapter.parse('April 6, 2026')).toEqual(new Date(2026, 3, 6));
    });

    it.each(codes)('rejects a day the month does not have in %s', (code) => {
      settingsServiceMock.language.code = code;
      const lastDays = [
        28,
        30,
        30,
        30,
        30
      ];
      const shortMonths = [
        1,
        3,
        5,
        8,
        10
      ];
      for (const dateFormat of formats) {
        settingsServiceMock.dateFormat = dateFormat;
        shortMonths.forEach((month, index) => {
          const lastDay = lastDays[index];
          const written = adapter.format(new Date(2026, month, lastDay), {});
          expect(adapter.parse(written)).toEqual(new Date(2026, month, lastDay));

          const impossible = written.replace(new RegExp(`\\b${lastDay}\\b`), `${lastDay + 1}`);
          expect(impossible).not.toBe(written);
          expect(adapter.isValid(adapter.parse(impossible))).toBe(false);
        });
      }
    });

    it.each([
      '31 February 2026',
      '30 february 2026',
      '29 February 2026',
      '31 April 2026',
      'February 31, 2026',
      'Feb 31',
      '31-Feb-26',
      '31-Feb-03',
      '31Feb2026',
      '2026 February 31',
      '2026-Feb-31',
      'Mon Feb 31 2026',
      '10:00 31 February 2026',
      '31 February 2026 10:00',
      '2026-02-30T00:00',
      '2/30/2026 10:00',
      '10:00:00.5 31 February 2026',
      '31 February 2026 GMT+0100',
      '(March) 31 February 2026',
      '31 February 2026 (March 5)',
      '0020-02-30T00:00',
      '0031-02-30T00:00'
    ])('rejects the impossible date "%s" instead of moving to the next month', (text) => {
      for (const dateFormat of [
        'dd MMMM yyyy',
        'dd/MM/yyyy'
      ]) {
        settingsServiceMock.dateFormat = dateFormat;
        expect(adapter.isValid(adapter.parse(text))).toBe(false);
      }
    });

    it.each([
      [
        '29 February 2028',
        new Date(2028, 1, 29)
      ],
      [
        'Feb 29, 2028',
        new Date(2028, 1, 29)
      ],
      [
        '31 December 2026',
        new Date(2026, 11, 31)
      ],
      [
        '2026 December 31',
        new Date(2026, 11, 31)
      ],
      [
        'Thu Dec 31 2026',
        new Date(2026, 11, 31)
      ],
      [
        '30-Apr-26',
        new Date(2026, 3, 30)
      ],
      [
        'February 2026',
        new Date(2026, 1, 1)
      ],
      [
        '30 April 2026 10:45',
        new Date(2026, 3, 30, 10, 45)
      ],
      [
        '2026-04-30T10:45',
        new Date(2026, 3, 30, 10, 45)
      ],
      [
        '31 December 2026 23:00 UTC',
        new Date(Date.UTC(2026, 11, 31, 23))
      ],
      [
        '10:00:00.030 29 February 2028',
        new Date(2028, 1, 29, 10, 0, 0, 30)
      ],
      [
        '(February) 31 March 2026',
        new Date(2026, 2, 31)
      ],
      [
        'February 2026 GMT+0100',
        new Date(Date.UTC(2026, 0, 31, 23))
      ],
      [
        '26 February 31',
        new Date(2031, 1, 26)
      ],
      [
        '0000-02-29T00:00',
        new Date(new Date(2000, 1, 29).setFullYear(0))
      ],
      [
        `January ${'0'.repeat(32000)}1, 2026`,
        new Date(2026, 0, 1)
      ]
    ])('still reads the possible date "%.40s"', (text, expected) => {
      settingsServiceMock.dateFormat = 'dd-MM-yyyy';
      expect(adapter.parse(text)).toEqual(expected);
    });

    it('rejects a long pasted text without trying the dates in it', () => {
      settingsServiceMock.dateFormat = 'dd MMMM yyyy';
      const format = jest.spyOn(adapter, 'format');

      expect(adapter.isValid(adapter.parse('16 December 2026 '.repeat(120)))).toBe(false);
      expect(format.mock.calls.length).toBeLessThanOrEqual(1);
    });

    it('tries a day only once when the text repeats a number', () => {
      settingsServiceMock.dateFormat = 'dd-MMM-yy';
      const format = jest.spyOn(adapter, 'format');

      expect(adapter.isValid(adapter.parse('16-xyz-16'))).toBe(false);
      expect(format.mock.calls.length).toBeLessThanOrEqual(13);
    });
  });

  describe('parse - separated numeric dates', () => {
    it('should parse valid dd/MM/yyyy input according to configured format', () => {
      settingsServiceMock.dateFormat = 'dd/MM/yyyy';
      const result = adapter.parse('08/04/2026');
      expect(result).toEqual(new Date(2026, 3, 8));
    });

    it('should parse ambiguous dates according to configured component order', () => {
      settingsServiceMock.dateFormat = 'dd/MM/yyyy';
      expect(adapter.parse('04/08/2026')).toEqual(new Date(2026, 7, 4));

      settingsServiceMock.dateFormat = 'MM/dd/yyyy';
      expect(adapter.parse('04/08/2026')).toEqual(new Date(2026, 3, 8));
    });

    it('should parse separated dates with dashes, dots, and spaces', () => {
      settingsServiceMock.dateFormat = 'dd-MM-yyyy';
      expect(adapter.parse('08-04-2026')).toEqual(new Date(2026, 3, 8));
      expect(adapter.parse('08.04.2026')).toEqual(new Date(2026, 3, 8));
      expect(adapter.parse('08 04 2026')).toEqual(new Date(2026, 3, 8));
    });

    it('should parse yyyy-MM-dd separated dates', () => {
      settingsServiceMock.dateFormat = 'yyyy-MM-dd';
      expect(adapter.parse('2026-04-08')).toEqual(new Date(2026, 3, 8));
    });

    it('should parse 4-digit year in dd-MM-yy format without applying 2-digit year offset', () => {
      settingsServiceMock.dateFormat = 'dd-MM-yy';
      expect(adapter.parse('08-04-2026')).toEqual(new Date(2026, 3, 8));
    });

    it('should parse MM-dd-yy separated dates with 2-digit year', () => {
      settingsServiceMock.dateFormat = 'MM-dd-yy';
      expect(adapter.parse('04-08-02')).toEqual(new Date(2002, 3, 8));
      expect(adapter.parse('04-08-98')).toEqual(new Date(1998, 3, 8));
    });

    it('should return an invalid date instead of falling back to native Date.parse for wrong-order dates', () => {
      settingsServiceMock.dateFormat = 'dd/MM/yyyy';
      expect(adapter.isValid(adapter.parse('12/31/2026'))).toBe(false);
    });

    it('should return an invalid date for impossible calendar dates like Feb 31 or Apr 31', () => {
      settingsServiceMock.dateFormat = 'dd/MM/yyyy';
      expect(adapter.isValid(adapter.parse('31/02/2026'))).toBe(false);
      expect(adapter.isValid(adapter.parse('31/04/2026'))).toBe(false);
    });

    it('should return an invalid date when configured dateFormat has fewer than 3 components', () => {
      settingsServiceMock.dateFormat = 'dd/MM';
      expect(adapter.isValid(adapter.parse('08/04/2026'))).toBe(false);
    });
  });

  describe('parse - compact numeric dates', () => {
    it('should parse 8-digit compact date in dd-MM-yyyy format', () => {
      settingsServiceMock.dateFormat = 'dd-MM-yyyy';
      expect(adapter.parse('08042002')).toEqual(new Date(2002, 3, 8));
    });

    it('should parse 6-digit compact date in dd-MM-yy format', () => {
      settingsServiceMock.dateFormat = 'dd-MM-yy';
      expect(adapter.parse('080402')).toEqual(new Date(2002, 3, 8));
      expect(adapter.parse('080495')).toEqual(new Date(1995, 3, 8));
    });

    it('should return an invalid date for invalid compact numeric dates', () => {
      settingsServiceMock.dateFormat = 'dd-MM-yyyy';
      expect(adapter.isValid(adapter.parse('31022026'))).toBe(false);
      expect(adapter.isValid(adapter.parse('12345'))).toBe(false);
    });

    it('should return an invalid date when configured dateFormat is missing or empty', () => {
      for (const dateFormat of [
        undefined,
        null,
        ''
      ]) {
        settingsServiceMock.dateFormat = dateFormat as unknown as string;
        expect(adapter.isValid(adapter.parse('08042002'))).toBe(false);
      }
    });
  });

  describe('parse - non-numeric and primitive inputs', () => {
    it('should parse text-based dates via native fallback', () => {
      const parsed = adapter.parse('April 6, 2006');
      expect(parsed).toBeInstanceOf(Date);
      expect(parsed?.getFullYear()).toBe(2006);
      expect(parsed?.getMonth()).toBe(3);
      expect(parsed?.getDate()).toBe(6);
    });

    it('should return null for empty or whitespace-only strings', () => {
      expect(adapter.parse('')).toBeNull();
      expect(adapter.parse('   ')).toBeNull();
    });

    it('should handle numeric timestamps', () => {
      const ts = new Date(2026, 3, 8).getTime();
      expect(adapter.parse(ts)).toEqual(new Date(ts));
    });
  });
});
