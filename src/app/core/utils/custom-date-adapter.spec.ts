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
