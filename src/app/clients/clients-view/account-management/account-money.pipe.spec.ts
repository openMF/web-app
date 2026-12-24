/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateService } from '@ngx-translate/core';
import { AccountMoneyPipe } from './account-money.pipe';

interface TranslateServiceStub {
  currentLang: string;
  instant: jest.Mock<(key: string) => string>;
}

class WideAccountMoneyPipe extends AccountMoneyPipe {
  protected override accepts(value: string): boolean {
    return /^-?\d+(?:\.\d+)?$/.test(value);
  }
}

const NOT_ESTABLISHED = 'Not established';

describe('AccountMoneyPipe', () => {
  let pipe: AccountMoneyPipe;
  let translateStub: TranslateServiceStub;

  beforeEach(() => {
    translateStub = {
      currentLang: '',
      instant: jest.fn((key: string) => (key === 'AccountManagement.NotEstablished' ? NOT_ESTABLISHED : key))
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: TranslateService, useValue: translateStub }
      ]
    });

    pipe = TestBed.runInInjectionContext(() => new AccountMoneyPipe());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each<{ label: string; value: string | null | undefined; currency?: string; digits?: number }>([
    { label: 'null', value: null, currency: 'USD', digits: 2 },
    { label: 'undefined', value: undefined, currency: 'USD', digits: 2 },
    { label: 'empty string', value: '' },
    { label: 'non-numeric text', value: 'abc' },
    { label: 'multiple decimal points', value: '12.34.56' },
    { label: 'leading plus sign', value: '+100' },
    { label: 'surrounding whitespace', value: ' 100 ' },
    { label: 'too many decimals for default scale (7 > 6)', value: '1.1234567' },
    { label: 'too many decimals for explicit digits (3 > 2)', value: '12.345', digits: 2 },
    { label: 'non-zero decimals when digits is 0', value: '12.5', digits: 0 },
    { label: 'integer part exceeding 13 digits', value: '10000000000000' }
  ])('returns translated fallback for invalid input ($label)', ({ value, currency, digits }) => {
    expect(pipe.transform(value, currency, digits)).toBe(NOT_ESTABLISHED);
    expect(translateStub.instant).toHaveBeenCalledWith('AccountManagement.NotEstablished');
  });

  it.each<{ label: string; value: string; expected: string }>([
    { label: 'zero', value: '0', expected: '0' },
    { label: 'standard integer with grouping', value: '1234567', expected: '1,234,567' },
    { label: 'standard decimal preserving input scale', value: '1234.56', expected: '1,234.56' },
    { label: 'up to six fractional digits by default', value: '0.123456', expected: '0.123456' }
  ])('formats $label with default en-US locale when currentLang is unset', ({ value, expected }) => {
    translateStub.currentLang = '';
    expect(pipe.transform(value)).toBe(expected);
  });

  it.each<{ label: string; value: string; currency?: string; digits?: number; expected: string }>([
    { label: 'integer grouping', value: '1234567', expected: '1.234.567' },
    { label: 'comma decimal separator', value: '1234.56', expected: '1.234,56' },
    { label: 'padded decimals with currency', value: '1234.5', currency: 'EUR', digits: 2, expected: '1.234,50 EUR' },
    { label: 'negative sub-unit amount', value: '-0.25', currency: 'EUR', digits: 2, expected: '-0,25 EUR' }
  ])('formats $label using non-US locale de-DE', ({ value, currency, digits, expected }) => {
    translateStub.currentLang = 'de-DE';
    expect(pipe.transform(value, currency, digits)).toBe(expected);
  });

  it.each<{ label: string; value: string; digits?: number; expected: string }>([
    { label: 'negative integer', value: '-1234', expected: '-1,234' },
    { label: 'negative decimal', value: '-1234.50', expected: '-1,234.50' },
    { label: 'negative zero-whole fraction (-0.50)', value: '-0.50', expected: '-0.50' },
    { label: 'negative zero-whole fraction with padding (-0.5)', value: '-0.5', digits: 2, expected: '-0.50' },
    { label: 'negative zero-whole small fraction (-0.01)', value: '-0.01', digits: 2, expected: '-0.01' },
    { label: 'negative zero (-0)', value: '-0', expected: '-0' }
  ])('preserves negative sign for $label', ({ value, digits, expected }) => {
    expect(pipe.transform(value, undefined, digits)).toBe(expected);
  });

  it.each<{ label: string; value: string; digits: number; expected: string }>([
    { label: 'pads trailing zeros on decimal input', value: '12.5', digits: 2, expected: '12.50' },
    { label: 'pads trailing zeros on integer input', value: '12', digits: 3, expected: '12.000' },
    { label: 'truncates accepted trailing zeros to requested digits', value: '12.500', digits: 2, expected: '12.50' },
    { label: 'omits decimal separator when digits is 0 for integer', value: '1234', digits: 0, expected: '1,234' },
    {
      label: 'omits decimal separator when digits is 0 for zero-fraction value',
      value: '1234.00',
      digits: 0,
      expected: '1,234'
    }
  ])('applies custom digits scale ($label)', ({ value, digits, expected }) => {
    expect(pipe.transform(value, undefined, digits)).toBe(expected);
  });

  it.each<{ label: string; currency: string | undefined; expected: string }>([
    { label: 'USD suffix', currency: 'USD', expected: '1,250.50 USD' },
    { label: 'MXN suffix', currency: 'MXN', expected: '1,250.50 MXN' },
    { label: 'omitted currency', currency: undefined, expected: '1,250.50' },
    { label: 'empty currency string', currency: '', expected: '1,250.50' }
  ])('handles optional currency formatting ($label)', ({ currency, expected }) => {
    expect(pipe.transform('1250.5', currency, 2)).toBe(expected);
  });

  it('formats maximum 13-digit balance accepted by default grammar', () => {
    expect(pipe.transform('9999999999999.12', 'USD', 2)).toBe('9,999,999,999,999.12 USD');
  });

  it.each<{ label: string; value: string; expected: string }>([
    {
      label: 'positive value above Number.MAX_SAFE_INTEGER',
      value: '9007199254740993.25',
      expected: '9,007,199,254,740,993.25 USD'
    },
    {
      label: 'negative value below -Number.MAX_SAFE_INTEGER',
      value: '-9007199254740993.25',
      expected: '-9,007,199,254,740,993.25 USD'
    }
  ])('preserves BigInt precision for $label when subclass widens accepts()', ({ value, expected }) => {
    const widePipe = TestBed.runInInjectionContext(() => new WideAccountMoneyPipe());
    expect(widePipe.transform(value, 'USD', 2)).toBe(expected);
  });

  it('falls back to dot decimal separator if Intl.NumberFormat.formatToParts omits decimal part', () => {
    jest.spyOn(Intl.NumberFormat.prototype, 'formatToParts').mockReturnValueOnce([
      { type: 'integer', value: '1' }
    ]);

    expect(pipe.transform('12.5', undefined, 2)).toBe('12.50');
  });

  it('returns translated fallback when formatting throws for an invalid locale', () => {
    translateStub.currentLang = 'invalid_locale!!!';

    expect(pipe.transform('100.00', 'USD', 2)).toBe(NOT_ESTABLISHED);
  });
});
