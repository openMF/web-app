/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { fromUnits, toUnits } from '../base-teller/cash-exchange/cash-exchange.models';
import { Decimal } from './foreign-currency.models';

/** The backend stores rates and points as DECIMAL(32,12). */
const SCALE = 12;

/** What the user typed, without the leading plus sign and with a plain minus sign, as the backend reads it. */
export function cleanDecimal(value: string): string {
  return value
    .trim()
    .replace(/^\+\s*/, '')
    .replace(/^[-\u2212]\s*/, '-');
}

function units(value: Decimal): bigint {
  const text = cleanDecimal(String(value));
  return text.startsWith('-') ? -toUnits(text.slice(1), SCALE) : toUnits(text, SCALE);
}

/** True when both are the same number, whatever their trailing zeros. Text that is no number equals only itself. */
export function sameDecimal(a: Decimal | undefined, b: Decimal | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  try {
    return units(a) === units(b);
  } catch {
    return String(a) === String(b);
  }
}

export function isHigher(a: Decimal, b: Decimal): boolean {
  return units(a) > units(b);
}

/**
 * Daily rate plus signed points, as the backend calculates both sides: 18.2500 + (-0.4500) = 17.8000.
 * Null when the result is not a positive rate.
 */
export function effectiveRate(dailyBaseRate: Decimal, points: Decimal): string | null {
  try {
    const rate = units(dailyBaseRate) + units(points);
    return rate > 0n ? fromUnits(rate, SCALE) : null;
  } catch {
    return null;
  }
}

/**
 * Plain text of a rate with at least `decimals` decimals. Further digits are kept, never rounded, so that the value on
 * the screen is always the value that is sent or stored.
 */
export function rateText(value: Decimal, decimals: number, signed = false): string {
  const amount = units(value);
  const [
    whole,
    fraction
  ] = fromUnits(amount < 0n ? -amount : amount, SCALE).split('.');
  const digits = fraction.replace(/0+$/, '').padEnd(decimals, '0');
  const sign = amount < 0n ? '-' : signed && amount > 0n ? '+' : '';
  return sign + whole + (digits ? '.' + digits : '');
}

/** Shows an exact rate or signed points in the format of the current language. */
@Pipe({ name: 'fxRate', pure: false })
export class FxRatePipe implements PipeTransform {
  private readonly translate = inject(TranslateService);
  transform(value: Decimal | null | undefined, decimals: number, signed = false): string {
    if (value === null || value === undefined || value === '') return '—';
    try {
      const [
        ,
        sign,
        whole,
        fraction = ''
      ] = /^([-+]?)(\d+)(?:\.(\d+))?$/.exec(rateText(value, decimals, signed))!;
      const format = new Intl.NumberFormat(this.translate.currentLang || 'en-US');
      const separator = format.formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
      const digit = (text: string) => format.format(Number(text));
      return sign + format.format(BigInt(whole)) + (fraction && separator + Array.from(fraction, digit).join(''));
    } catch {
      return '—';
    }
  }
}
