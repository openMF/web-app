/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * The minimum number of characters that starts a list search.
 * A shorter text matches almost all records, thus the search costs as much as the full list.
 */
export const MIN_SEARCH_LENGTH = 3;

/** Tells if the text has characters, but fewer than MIN_SEARCH_LENGTH (spaces at the ends are not counted). */
export function isSearchTooShort(value: string | null | undefined): boolean {
  const length = (value ?? '').trim().length;
  return length > 0 && length < MIN_SEARCH_LENGTH;
}

/** Gives the text to search with. A text that is too short gives an empty string, which means "no search". */
export function searchQuery(value: string | null | undefined): string {
  const text = value ?? '';
  return text.trim().length < MIN_SEARCH_LENGTH ? '' : text;
}
