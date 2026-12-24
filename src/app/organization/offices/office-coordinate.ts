/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export function hasCoordinatePrecision(value: string | number): boolean {
  const match = /^[+-]?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(value).trim());
  if (!match) {
    return false;
  }
  const integer = match[1];
  const fraction = match[2] ?? '';
  const exponent = Number(match[3] ?? 0);
  const digits = integer + fraction;
  let significantLength = digits.length;
  while (significantLength && digits[significantLength - 1] === '0') significantLength--;
  // Count the expanded fractional digits without allocating an exponent-sized string or rounding.
  return significantLength === 0 || significantLength - integer.length - exponent <= 13;
}
