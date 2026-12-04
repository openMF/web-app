/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ExternalIdentifierPipe } from './external-identifier.pipe';

describe('ExternalIdentifierPipe', () => {
  const pipe = new ExternalIdentifierPipe();

  it('returns empty string for falsy or non-string inputs', () => {
    expect(pipe.transform('')).toBe('');
    expect(pipe.transform('   ')).toBe('');
    expect(pipe.transform(null as unknown as string)).toBe('');
    expect(pipe.transform(undefined as unknown as string)).toBe('');
    expect(pipe.transform(12345 as unknown as string)).toBe('');
  });

  it('extracts the last 12-character segment from a valid UUID', () => {
    expect(pipe.transform('550e8400-e29b-41d4-a716-446655440000')).toBe('446655440000');
    expect(pipe.transform('550E8400-E29B-41D4-A716-44665544ABCD')).toBe('44665544ABCD');
  });

  it('trims whitespace around valid UUID strings before extracting the final segment', () => {
    expect(pipe.transform('  550e8400-e29b-41d4-a716-446655440000  ')).toBe('446655440000');
  });

  it('returns the full string when a non-UUID identifier has 20 or fewer characters', () => {
    expect(pipe.transform('EXT-12345')).toBe('EXT-12345');
    expect(pipe.transform('12345678901234567890')).toBe('12345678901234567890');
  });

  it('returns the last 20 characters when a non-UUID identifier exceeds 20 characters', () => {
    expect(pipe.transform('CLIENT-EXTERNAL-ID-987654321')).toBe('XTERNAL-ID-987654321');
  });
});
