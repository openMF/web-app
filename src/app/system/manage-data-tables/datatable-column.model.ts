/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface DatatableColumn {
  columnName: string;
  /** The name the column has in Fineract, kept while the shown name is edited. */
  originalName?: string;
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
