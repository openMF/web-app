/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Chart Data Model */
export class ChartData {
  keysLabel: string;
  valuesLabel: string;
  keys: string[];
  values: number[];

  constructor(response: unknown) {
    const payload = (response && typeof response === 'object' ? response : {}) as {
      columnHeaders?: Array<{ columnName?: string }>;
      data?: Array<{ row?: unknown[] }>;
    };
    const headers = Array.isArray(payload.columnHeaders) ? payload.columnHeaders : [];
    const rows = Array.isArray(payload.data)
      ? payload.data.filter((entry): entry is { row: unknown[] } => Array.isArray(entry?.row))
      : [];

    this.keysLabel = headers[0]?.columnName ?? '';
    this.valuesLabel = headers[1]?.columnName ?? '';
    this.keys = rows.map((entry) => entry.row[0] as string);
    this.values = rows.map((entry) => entry.row[1] as number);
  }
}
