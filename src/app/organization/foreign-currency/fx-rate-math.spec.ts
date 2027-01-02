/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { cleanDecimal, effectiveRate, FxRatePipe, isHigher, rateText, sameDecimal } from './fx-rate-math';

describe('FX rate maths', () => {
  it('adds signed points once: 18.2500 with -0.4500 and +0.3500 gives 17.8000 and 18.6000', () => {
    expect(rateText(effectiveRate('18.2500', '-0.4500')!, 4)).toBe('17.8000');
    expect(rateText(effectiveRate('18.2500', '+0.3500')!, 4)).toBe('18.6000');
  });

  it('is exact where floating-point numbers are not', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sameDecimal(effectiveRate('0.1', '0.2')!, '0.3')).toBe(true);
    expect(effectiveRate('12345678901234567890.123456789012', '-0.000000000001')).toBe(
      '12345678901234567890.123456789011'
    );
    expect(effectiveRate('1', '1E-12')).toBe('1.000000000001');
  });

  it.each([
    [
      '18.25',
      '-18.25'
    ],
    [
      '18.25',
      '-19'
    ],
    [
      '18.25',
      ''
    ],
    [
      'abc',
      '0'
    ]
  ])('gives no rate for %s and points %s', (rate, points) => {
    expect(effectiveRate(rate, points)).toBeNull();
  });

  it('reads signs the way people type them', () => {
    expect(cleanDecimal(' + 0.35 ')).toBe('0.35');
    expect(cleanDecimal('\u2212 0.45')).toBe('-0.45');
    expect(cleanDecimal('--1')).toBe('--1');
  });

  it('compares numbers and not their text', () => {
    expect(sameDecimal('+0.3500', 0.35)).toBe(true);
    expect(sameDecimal('0.35', '0.36')).toBe(false);
    expect(sameDecimal(undefined, '0')).toBe(false);
    expect(sameDecimal('', '')).toBe(true);
    expect(isHigher('18.6', '17.8000')).toBe(true);
    expect(isHigher('-0.45', '0.35')).toBe(false);
  });

  it('pads to the configured decimals and never hides a further digit', () => {
    expect(rateText('17.8', 4)).toBe('17.8000');
    expect(rateText('17.80005', 4)).toBe('17.80005');
    expect(rateText('0.35', 4, true)).toBe('+0.3500');
    expect(rateText('0', 4, true)).toBe('0.0000');
    expect(rateText('-0.45', 0)).toBe('-0.45');
  });

  it('formats rates and signed points for the language of the page', () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const translate = TestBed.inject(TranslateService);
    const pipe = TestBed.runInInjectionContext(() => new FxRatePipe());
    translate.use('es-MX');
    expect(pipe.transform('17.8', 4)).toBe('17.8000');
    expect(pipe.transform('-0.45', 4, true)).toBe('-0.4500');
    translate.use('de-DE');
    expect(pipe.transform('12345.5', 4)).toBe('12.345,5000');
    expect(pipe.transform(undefined, 4)).toBe('—');
    expect(pipe.transform('not a number', 4)).toBe('—');
  });
});
