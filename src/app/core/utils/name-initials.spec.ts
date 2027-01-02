/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { nameInitials } from './name-initials';

describe('nameInitials', () => {
  it('returns the first and last initials for a multi-word name', () => {
    expect(nameInitials('  Raj   Kumar Aryan  ')).toBe('RA');
  });

  it('uses the first two characters of a single-word name', () => {
    expect(nameInitials('raj')).toBe('RA');
    expect(nameInitials('r')).toBe('R');
  });

  it('returns a placeholder for an empty or whitespace-only name', () => {
    expect(nameInitials('')).toBe('?');
    expect(nameInitials('   ')).toBe('?');
  });

  it('keeps supplementary Unicode characters intact in multi-word initials', () => {
    expect(nameInitials('𐐀 Smith')).toBe('𐐀S');
    expect(nameInitials('Raj 𐐁')).toBe('R𐐁');
  });

  it('takes two complete code points from a single-word name', () => {
    expect(nameInitials('𐐀𐐁𐐂')).toBe('𐐀𐐁');
    expect(nameInitials('𐐀a')).toBe('𐐀A');
  });
});
