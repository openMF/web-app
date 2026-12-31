/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * The checked-in natural-person socioeconomic datatable and its columns that the economic activity
 * workflow replaces (the backend's default legacy bindings). While the workflow is available these
 * columns are not offered for editing, so the same fact is not captured twice; their stored values
 * are left untouched and stay visible read only. Tenant-specific legacy tables are protected by the
 * backend's legacy read-only setting instead.
 */
export const LEGACY_ACTIVITY_TABLE = 'client_socioeconomic_information';

export const LEGACY_ACTIVITY_COLUMNS: readonly string[] = [
  'occupation',
  'economic_activity',
  'company_where_you_work',
  'work_phone',
  'number_of_economic_dependents'
];

/** Whether a column of `table` is one of the replaced legacy activity columns. */
export function isLegacyActivityColumn(table: string | null | undefined, column: string | null | undefined): boolean {
  return table === LEGACY_ACTIVITY_TABLE && !!column && LEGACY_ACTIVITY_COLUMNS.includes(column);
}
