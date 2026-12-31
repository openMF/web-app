/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { appTableData, entitySubTypeData, savingsSubTypeData } from './app-table-data';
import { columnTypeData } from './column-type-data';
import { DatatableColumn } from './datatable-column.model';

/** Data table, as listed by the server. */
export interface DataTable {
  registeredTableName: string;
  applicationTableName: string;
  entitySubType?: string;
  columnHeaderData: DatatableColumn[];
}

/** Value of the filters that shows every data table. */
export const ALL = 'ALL';

const ENTITY_ICONS: Record<string, IconProp> = {
  m_client: 'user',
  m_group: 'users',
  m_center: 'sitemap',
  m_office: 'building',
  m_loan: 'hand-holding-usd',
  m_wc_loan: 'briefcase',
  m_savings_account: 'piggy-bank',
  m_product_loan: 'hand-holding-usd',
  m_wc_loan_product: 'briefcase',
  m_savings_account_transaction: 'exchange-alt',
  m_savings_product: 'piggy-bank',
  m_share_product: 'chart-pie'
};

/** Column types that the server names differently from the column type list. */
const COLUMN_TYPE_NAMES: Record<string, string> = {
  INTEGER: 'Number',
  CODELOOKUP: 'Dropdown'
};

/**
 * Icon for the entity a data table is associated with.
 * @param applicationTableName Name of the entity's table, such as "m_client".
 */
export function entityIcon(applicationTableName: string): IconProp {
  return ENTITY_ICONS[applicationTableName] ?? 'table';
}

/**
 * Readable name of the entity a data table is associated with. An unknown entity keeps the name of its table.
 * @param applicationTableName Name of the entity's table, such as "m_client".
 */
export function entityName(applicationTableName: string): string {
  return appTableData.find((entity) => entity.value === applicationTableName)?.displayValue ?? applicationTableName;
}

/**
 * Readable name of a sub type. The server can return the same sub type in different cases, such as "PERSON".
 * @param subType The sub type, as returned by the server.
 */
export function subTypeName(subType: string | null | undefined): string {
  const known = [
    ...entitySubTypeData,
    ...savingsSubTypeData
  ].find((option) => option.value.toLowerCase() === subType?.toLowerCase());
  return known?.displayValue ?? subType ?? '';
}

/**
 * Readable name of the type of a column.
 * @param column The column.
 */
export function columnTypeName(column: DatatableColumn): string {
  if (column.columnType?.toUpperCase() === 'JSON') {
    return 'JSON';
  }
  const type = column.columnDisplayType ?? '';
  const name = COLUMN_TYPE_NAMES[type.toUpperCase()] ?? type;
  return columnTypeData.find((option) => option.value.toLowerCase() === name.toLowerCase())?.displayValue ?? name;
}

/**
 * Whether an entity can have several rows in a data table. Only those tables start with an ID of their own.
 * @param dataTable The data table.
 */
export function isMultiRow(dataTable: DataTable): boolean {
  return dataTable.columnHeaderData?.[0]?.columnName === 'id';
}

/**
 * Whether every word of the search is in the text.
 * @param text The text to look in.
 * @param search The search, as typed.
 */
export function matchesSearch(text: string, search: string): boolean {
  const lowerCaseText = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lowerCaseText.includes(word));
}
