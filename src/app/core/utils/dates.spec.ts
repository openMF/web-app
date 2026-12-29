import { TestBed } from '@angular/core/testing';
import { DatePipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import moment from 'moment';
import 'moment/locale/cs';
import 'moment/locale/es';
import 'moment/locale/fr';
import 'moment/locale/ne';
import { Dates } from './dates';

registerLocaleData(localeEN);

describe('Dates', () => {
  let service: Dates;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        Dates,
        DatePipe
      ]
    });
    service = TestBed.inject(Dates);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('angularToMomentFormat', () => {
    it('should convert dd/MM/yyyy to DD/MM/YYYY', () => {
      expect(service.angularToMomentFormat('dd/MM/yyyy')).toBe('DD/MM/YYYY');
    });

    it('should convert d MMMM yy to D MMMM YY', () => {
      expect(service.angularToMomentFormat('d MMMM yy')).toBe('D MMMM YY');
    });

    it('should convert yyyy-MM-dd HH:mm:ss to YYYY-MM-DD HH:mm:ss', () => {
      expect(service.angularToMomentFormat('yyyy-MM-dd HH:mm:ss')).toBe('YYYY-MM-DD HH:mm:ss');
    });

    it('should handle single characters d/M/y to D/M/Y', () => {
      expect(service.angularToMomentFormat('d/M/y')).toBe('D/M/Y');
    });

    it('should preserve other characters like HH:mm a to HH:mm A', () => {
      expect(service.angularToMomentFormat('HH:mm a')).toBe('HH:mm A');
    });

    it('should convert dd MMMM yyyy to DD MMMM YYYY', () => {
      expect(service.angularToMomentFormat('dd MMMM yyyy')).toBe('DD MMMM YYYY');
    });

    it('should convert all y variants: y, yy, yyy, yyyy', () => {
      expect(service.angularToMomentFormat('y')).toBe('Y');
      expect(service.angularToMomentFormat('yy')).toBe('YY');
      expect(service.angularToMomentFormat('yyy')).toBe('YYY');
      expect(service.angularToMomentFormat('yyyy')).toBe('YYYY');
    });

    it('should convert all d variants: d, dd', () => {
      expect(service.angularToMomentFormat('d')).toBe('D');
      expect(service.angularToMomentFormat('dd')).toBe('DD');
    });

    it('should handle complex format with all patterns', () => {
      expect(service.angularToMomentFormat('dd-MM-yyyy HH:mm:ss a')).toBe('DD-MM-YYYY HH:mm:ss A');
    });

    it('should preserve MM (month) unchanged', () => {
      expect(service.angularToMomentFormat('MM')).toBe('MM');
    });

    it('should preserve time components HH, mm, ss unchanged', () => {
      expect(service.angularToMomentFormat('HH:mm:ss')).toBe('HH:mm:ss');
    });

    describe('App-Supported Formats', () => {
      const formats = [
        // HH:mm:ss variants
        { angular: 'dd MMMM yyyy HH:mm:ss', moment: 'DD MMMM YYYY HH:mm:ss' },
        { angular: 'dd/MMMM/yyyy HH:mm:ss', moment: 'DD/MMMM/YYYY HH:mm:ss' },
        { angular: 'dd-MMMM-yyyy HH:mm:ss', moment: 'DD-MMMM-YYYY HH:mm:ss' },
        { angular: 'dd-MM-yy HH:mm:ss', moment: 'DD-MM-YY HH:mm:ss' },
        { angular: 'MMMM-dd-yyyy HH:mm:ss', moment: 'MMMM-DD-YYYY HH:mm:ss' },
        { angular: 'MMMM dd yyyy HH:mm:ss', moment: 'MMMM DD YYYY HH:mm:ss' },
        { angular: 'MMMM/dd/yyyy HH:mm:ss', moment: 'MMMM/DD/YYYY HH:mm:ss' },
        { angular: 'MM-dd-yy HH:mm:ss', moment: 'MM-DD-YY HH:mm:ss' },
        { angular: 'yyyy-MM-dd HH:mm:ss', moment: 'YYYY-MM-DD HH:mm:ss' },
        // HH:mm variants
        { angular: 'dd MMMM yyyy HH:mm', moment: 'DD MMMM YYYY HH:mm' },
        { angular: 'dd/MMMM/yyyy HH:mm', moment: 'DD/MMMM/YYYY HH:mm' },
        { angular: 'dd-MMMM-yyyy HH:mm', moment: 'DD-MMMM-YYYY HH:mm' },
        { angular: 'dd-MM-yy HH:mm', moment: 'DD-MM-YY HH:mm' },
        { angular: 'MMMM-dd-yyyy HH:mm', moment: 'MMMM-DD-YYYY HH:mm' },
        { angular: 'MMMM dd yyyy HH:mm', moment: 'MMMM DD YYYY HH:mm' },
        { angular: 'MMMM/dd/yyyy HH:mm', moment: 'MMMM/DD/YYYY HH:mm' },
        { angular: 'MM-dd-yy HH:mm', moment: 'MM-DD-YY HH:mm' },
        { angular: 'yyyy-MM-dd HH:mm', moment: 'YYYY-MM-DD HH:mm' }
      ];

      formats.forEach((f) => {
        it(`should convert "${f.angular}" to "${f.moment}"`, () => {
          expect(service.angularToMomentFormat(f.angular)).toBe(f.moment);
        });
      });
    });
  });

  describe('formatDateAsString', () => {
    const christmasEve = new Date(2026, 11, 24);
    // setup-jest.ts replaces localStorage with jest.fn() mocks, so the stored UI language is stubbed on getItem.
    const getItem = localStorage.getItem as jest.Mock;
    const useLanguage = (code: string) =>
      getItem.mockImplementation((key: string) =>
        key === 'mifosXLanguage' ? JSON.stringify({ name: code, code }) : null
      );

    afterEach(() => {
      getItem.mockReset();
      moment.locale('en');
    });

    it('writes month names in English for an English UI even when another moment locale is global', () => {
      // Importing a moment locale file makes it the global locale, as the date pipe's imports do in the app.
      moment.locale('cs');
      useLanguage('en-US');
      expect(service.formatDateAsString(christmasEve, 'dd MMMM yyyy')).toBe('24 December 2026');
    });

    it('writes month names in the UI language, which is the locale sent with the date', () => {
      useLanguage('es-MX');
      expect(service.formatDateAsString(christmasEve, 'dd MMMM yyyy')).toBe('24 diciembre 2026');
    });

    it('keeps ASCII digits for a locale that writes its own digits', () => {
      useLanguage('ne');
      expect(service.formatDateAsString(christmasEve, 'yyyy-MM-dd')).toBe('2026-12-24');
    });

    it('falls back to English when no UI language is stored', () => {
      moment.locale('cs');
      expect(service.formatDateAsString(christmasEve, 'dd MMMM yyyy')).toBe('24 December 2026');
    });
  });

  describe('parseFormattedDate', () => {
    it('should read the day first in dd/MM/yyyy', () => {
      expect(service.parseFormattedDate('05/03/1990', 'dd/MM/yyyy', 'en')).toEqual(new Date(1990, 2, 5));
    });

    it('should read month names in the language the date was written in', () => {
      expect(service.parseFormattedDate('15 décembre 1990', 'dd MMMM yyyy', 'fr')).toEqual(new Date(1990, 11, 15));
    });

    it('should return null for text that does not match the format', () => {
      expect(service.parseFormattedDate('1990-03-05', 'dd/MM/yyyy', 'en')).toBeNull();
      expect(service.parseFormattedDate('', 'dd/MM/yyyy', 'en')).toBeNull();
    });

    it('should keep a date that is not text', () => {
      const date = new Date(1990, 2, 5);
      expect(service.parseFormattedDate(date, 'dd/MM/yyyy', 'en')).toEqual(date);
    });
  });

  describe('formatMonthDay', () => {
    const getItem = localStorage.getItem as jest.Mock;

    beforeEach(() =>
      getItem.mockImplementation((key: string) =>
        key === 'mifosXLanguage' ? JSON.stringify({ name: 'English', code: 'en' }) : null
      )
    );

    afterEach(() => getItem.mockReset());

    it('should format the [month, day] of a charge template', () => {
      expect(
        service.formatMonthDay(
          [
            7,
            22
          ],
          'dd MMMM',
          'dd MMMM yyyy'
        )
      ).toBe('22 July');
    });

    it('should format the ISO month-day of a saved account charge', () => {
      expect(service.formatMonthDay('--03-15', 'dd MMMM', 'dd MMMM yyyy')).toBe('15 March');
    });

    it('should keep 29 February', () => {
      expect(
        service.formatMonthDay(
          [
            2,
            29
          ],
          'dd MMMM',
          'dd MMMM yyyy'
        )
      ).toBe('29 February');
    });

    it('should drop the year of a date picked in the charges step', () => {
      expect(service.formatMonthDay('15 March 2027', 'dd MMMM', 'dd MMMM yyyy')).toBe('15 March');
      expect(service.formatMonthDay(new Date(2027, 10, 5), 'dd MMMM', 'dd MMMM yyyy')).toBe('05 November');
    });

    it('should read a picked date with the date format it was written with', () => {
      expect(service.formatMonthDay('05/11/2027', 'dd MMMM', 'dd/MM/yyyy')).toBe('05 November');
      expect(service.formatMonthDay('11/05/2027', 'dd MMMM', 'MM/dd/yyyy')).toBe('05 November');
    });

    it('should leave a charge without a fee day empty', () => {
      expect(service.formatMonthDay(undefined, 'dd MMMM', 'dd MMMM yyyy')).toBeUndefined();
    });
  });

  describe('language', () => {
    const getItem = localStorage.getItem as jest.Mock;

    afterEach(() => {
      getItem.mockReset();
    });

    it('returns { code: "en" } when no UI language is stored', () => {
      getItem.mockReturnValue(null);
      expect(service.language).toEqual({ code: 'en' });
    });

    it('returns { code: "en" } when stored UI language is malformed JSON', () => {
      getItem.mockReturnValue('{invalid-json');
      expect(service.language).toEqual({ code: 'en' });
    });

    it('returns { code: "en" } when stored UI language has no valid code', () => {
      getItem.mockReturnValue(JSON.stringify({ name: 'English' }));
      expect(service.language).toEqual({ code: 'en' });

      getItem.mockReturnValue(JSON.stringify({ name: 'English', code: '   ' }));
      expect(service.language).toEqual({ code: 'en' });

      getItem.mockReturnValue(JSON.stringify('es'));
      expect(service.language).toEqual({ code: 'en' });
    });

    it('returns the parsed language object when valid', () => {
      const stored = { name: 'Español', code: 'es-MX' };
      getItem.mockReturnValue(JSON.stringify(stored));
      expect(service.language).toEqual(stored);
    });
  });

  describe('formatDate', () => {
    const getItem = localStorage.getItem as jest.Mock;

    afterEach(() => {
      getItem.mockReset();
    });

    it('uses DatePipe with "en" directly when no UI language is stored', () => {
      getItem.mockReturnValue(null);
      const fallbackSpy = jest.spyOn(service, 'formatDateAsString');
      const result = service.formatDate(new Date(2025, 0, 15), 'yyyy-MM-dd');
      expect(result).toBe('2025-01-15');
      expect(fallbackSpy).not.toHaveBeenCalled();
    });

    it('formats safely when stored UI language is malformed JSON', () => {
      getItem.mockReturnValue('{invalid-json');
      const fallbackSpy = jest.spyOn(service, 'formatDateAsString');
      const result = service.formatDate(new Date(2025, 0, 15), 'yyyy-MM-dd');
      expect(result).toBe('2025-01-15');
      expect(fallbackSpy).not.toHaveBeenCalled();
    });

    it('should fall back to moment formatting for a valid date when locale is unregistered', () => {
      getItem.mockReturnValue(JSON.stringify({ name: 'xx', code: 'xx' }));
      const fallbackSpy = jest.spyOn(service, 'formatDateAsString');
      const date = new Date(2025, 0, 15);
      const result = service.formatDate(date, 'yyyy-MM-dd');
      expect(result).toBe('2025-01-15');
      expect(fallbackSpy).toHaveBeenCalledWith(date, 'yyyy-MM-dd');
    });

    it('should throw for an invalid timestamp instead of returning "Invalid date"', () => {
      getItem.mockReturnValue(JSON.stringify({ name: 'xx', code: 'xx' }));
      expect(() => service.formatDate('not-a-date', 'yyyy-MM-dd')).toThrow();
    });
  });

  describe('parseDatetime', () => {
    it('should read the month of a Fineract date time correctly', () => {
      expect(
        service.parseDatetime([
          2026,
          6,
          10,
          9,
          30,
          0
        ])
      ).toEqual(new Date(2026, 5, 10, 9, 30));
    });

    it('should read a December date time', () => {
      expect(
        service.parseDatetime([
          2025,
          12,
          31,
          23,
          45,
          0
        ])
      ).toEqual(new Date(2025, 11, 31, 23, 45));
    });

    it('should still read a date time sent as text', () => {
      expect(service.parseDatetime('2026-06-10T09:30:00')).toEqual(new Date(2026, 5, 10, 9, 30));
    });
  });

  describe('toDatetimeInputValue', () => {
    it('should return the text a date time box can show', () => {
      expect(
        service.toDatetimeInputValue([
          2026,
          6,
          10,
          9,
          5,
          0
        ])
      ).toBe('2026-06-10T09:05');
    });

    it('should use plain digits even when moment is set to Nepali', () => {
      const previousLocale = moment.locale();
      moment.locale('ne');
      expect(
        service.toDatetimeInputValue([
          2026,
          6,
          10,
          9,
          5,
          0
        ])
      ).toBe('2026-06-10T09:05');
      moment.locale(previousLocale);
    });
  });
});
