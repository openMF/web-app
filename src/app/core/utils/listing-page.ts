/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export function validateListingPage<T extends { id: number }>(
  rows: T[],
  total: number,
  offset: number,
  limit: number,
  expectedTotal = total
): T[] {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    total !== expectedTotal ||
    !Array.isArray(rows) ||
    rows.length !== Math.max(0, Math.min(limit, total - offset)) ||
    rows.some((row) => !Number.isSafeInteger(row?.id) || row.id <= 0) ||
    new Set(rows.map((row) => row.id)).size !== rows.length
  ) {
    throw new Error('Invalid listing page');
  }
  return rows;
}

export function addListingIds(seen: Set<number>, rows: { id: number }[]) {
  for (const { id } of rows) {
    if (seen.has(id)) throw new Error('Duplicate listing record');
    seen.add(id);
  }
}
