/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  DataTable,
  columnTypeName,
  entityIcon,
  entityName,
  isMultiRow,
  matchesSearch,
  subTypeName
} from './data-table-presentation';
import { DatatableColumn } from './datatable-column.model';

const type = (columnDisplayType: string, columnType?: string) =>
  columnTypeName({ columnDisplayType, columnType } as DatatableColumn);

const tableWith = (...names: string[]) =>
  ({ columnHeaderData: names.map((columnName) => ({ columnName })) }) as DataTable;

describe('data table presentation', () => {
  it('names known entities and keeps the name of unknown ones', () => {
    expect(entityName('m_client')).toBe('Client');
    expect(entityName('m_new_entity')).toBe('m_new_entity');
    expect(entityIcon('m_new_entity')).toBe('table');
  });

  it('gives a sub type one name in any case', () => {
    expect(subTypeName('PERSON')).toBe('Person');
    expect(subTypeName('fixed deposit')).toBe('Fixed Deposit');
    expect(subTypeName('Other')).toBe('Other');
    expect(subTypeName(undefined)).toBe('');
  });

  it('names column types as on the create form', () => {
    expect(type('INTEGER', 'BIGINT')).toBe('Number');
    expect(type('DATETIME')).toBe('Date and Time');
    expect(type('CODELOOKUP')).toBe('Dropdown');
    expect(type('STRING', 'JSON')).toBe('JSON');
    expect(type('POINT')).toBe('POINT');
  });

  it('tells multi row tables by their own ID column', () => {
    expect(isMultiRow(tableWith('id', 'client_id'))).toBe(true);
    expect(isMultiRow(tableWith('client_id'))).toBe(false);
    expect(isMultiRow(tableWith())).toBe(false);
  });

  it('matches every word of the search in any order', () => {
    expect(matchesSearch('Household Client', 'client house')).toBe(true);
    expect(matchesSearch('Household Client', 'client office')).toBe(false);
    expect(matchesSearch('Household Client', '  ')).toBe(true);
  });
});
