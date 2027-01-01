/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface DatatableColumn {
  columnName: string;
  /** Name of a saved column in Fineract, kept while the column is renamed on the page. */
  savedName?: string;
  columnDisplayType: string;
  columnType?: string;
  isColumnNullable: boolean;
  columnLength: string;
  columnCode: string;
  columnCodes?: any;
  type: string;
  isColumnUnique: boolean;
  isColumnIndexed: boolean;
}
