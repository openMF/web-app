/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { isSearchTooShort, MIN_SEARCH_LENGTH, searchQuery } from './search-text';

describe('search-text', () => {
  it('starts a search at 3 characters', () => {
    expect(MIN_SEARCH_LENGTH).toBe(3);
  });

  it('gives no query for an empty or short text', () => {
    for (const value of [
      null,
      undefined,
      '',
      '   ',
      'a',
      'ab',
      '  ab  '
    ]) {
      expect(searchQuery(value)).toBe('');
    }
  });

  it('keeps a text of 3 or more characters unchanged', () => {
    expect(searchQuery('abc')).toBe('abc');
    expect(searchQuery(' abc ')).toBe(' abc ');
    expect(searchQuery('Synthetic Client')).toBe('Synthetic Client');
  });

  it('reports a short text only when it has characters', () => {
    expect(isSearchTooShort('')).toBe(false);
    expect(isSearchTooShort('   ')).toBe(false);
    expect(isSearchTooShort(null)).toBe(false);
    expect(isSearchTooShort('a')).toBe(true);
    expect(isSearchTooShort(' ab ')).toBe(true);
    expect(isSearchTooShort('abc')).toBe(false);
  });
});
