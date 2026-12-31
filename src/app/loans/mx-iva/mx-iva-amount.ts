/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** Scaled integer representation of a decimal string, for exact arithmetic. */
function scaled(value: string, scale: number): bigint {
  const negative = value.startsWith('-');
  const [
    integer,
    fraction = ''
  ] = value.replace('-', '').split('.');
  const digits = BigInt(integer + fraction.padEnd(scale, '0').slice(0, scale));
  return negative ? -digits : digits;
}

function scaleOf(value: string): number {
  return value.includes('.') ? value.split('.')[1].length : 0;
}

/**
 * Exact sum of decimal strings. Returns null when any value is missing, so an unavailable part is
 * never treated as zero.
 */
export function addExact(...values: (string | null | undefined)[]): string | null {
  if (values.some((value) => value == null || !DECIMAL.test(value))) {
    return null;
  }
  const scale = Math.max(0, ...values.map((value) => scaleOf(value)));
  const total = values.reduce((sum, value) => sum + scaled(value, scale), 0n);
  const negative = total < 0n;
  const digits = (negative ? -total : total).toString().padStart(scale + 1, '0');
  const integer = digits.slice(0, digits.length - scale);
  const fraction = scale ? `.${digits.slice(digits.length - scale)}` : '';
  return `${negative ? '-' : ''}${integer}${fraction}`;
}

/**
 * Formats a decimal string in the given locale without converting it to a binary number: the
 * integer part is formatted as a BigInt, so amounts of any size keep every digit and are never
 * rounded.
 */
export function formatExact(
  value: string | null | undefined,
  locale: string,
  minimumFractionDigits = 2,
  currencyCode?: string
): string {
  if (value == null || !DECIMAL.test(value)) {
    return '';
  }
  if (currencyCode) {
    return withCurrency(
      formatExact(value.replace('-', ''), locale, minimumFractionDigits),
      value,
      locale,
      currencyCode
    );
  }
  const negative = value.startsWith('-');
  const [
    integer,
    fraction = ''
  ] = value.replace('-', '').split('.');
  const parts = new Intl.NumberFormat(locale).formatToParts(1.1);
  const decimalSeparator = parts.find((part) => part.type === 'decimal')?.value ?? '.';
  const grouped = new Intl.NumberFormat(locale, { useGrouping: true }).format(BigInt(integer));
  const digits = fraction.length >= minimumFractionDigits ? fraction : fraction.padEnd(minimumFractionDigits, '0');
  const sign = negative && /[1-9]/.test(integer + fraction) ? '-' : '';
  return `${sign}${grouped}${digits ? decimalSeparator + digits : ''}`;
}

/**
 * Places a formatted amount in the locale's currency pattern (narrow symbol, as the native totals
 * show it): the symbol and sign come from `Intl`, the digits stay the exact ones given.
 */
function withCurrency(amount: string, value: string, locale: string, currencyCode: string): string {
  const negative = /^-/.test(value) && /[1-9]/.test(value);
  let parts: Intl.NumberFormatPart[];
  try {
    parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol'
    }).formatToParts(negative ? -1 : 1);
  } catch {
    return `${negative ? '-' : ''}${amount}`;
  }
  const numeric = new Set([
    'integer',
    'group',
    'decimal',
    'fraction'
  ]);
  let placed = false;
  return parts
    .map((part) => {
      if (!numeric.has(part.type)) {
        return part.value;
      }
      if (placed) {
        return '';
      }
      placed = true;
      return amount;
    })
    .join('');
}
