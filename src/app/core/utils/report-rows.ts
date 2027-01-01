/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { mapKeys } from 'lodash';

/**
 * Lowercases the column names of report rows.
 * Fineract returns them in camelCase on MariaDB and MySQL, and in lowercase on PostgreSQL.
 */
export function lowercaseColumns(rows: Record<string, any>[]): Record<string, any>[] {
  return rows.map((row) => mapKeys(row, (_value, column) => column.toLowerCase()));
}
