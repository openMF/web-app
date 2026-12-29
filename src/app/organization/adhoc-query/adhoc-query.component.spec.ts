/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { OrganizationService } from '../organization.service';
import { AdhocQueryComponent } from './adhoc-query.component';

const QUERIES = [
  {
    id: 1,
    name: 'Weekly one',
    query: 'SELECT 1',
    tableName: 'm_client',
    reportRunFrequency: 2,
    isActive: true,
    createdBy: 'mifos'
  },
  {
    id: 2,
    name: 'Daily one',
    query: 'SELECT 2',
    tableName: 'm_loan',
    email: 'a@b.c',
    reportRunFrequency: 1,
    isActive: false
  },
  { id: 3, name: 'Unplanned', query: 'SELECT 3', isActive: false }
];

describe('AdhocQueryComponent', () => {
  const create = () =>
    createListPage(AdhocQueryComponent, [
      { provide: OrganizationService, useValue: { getAdhocQueries: () => of(QUERIES) } }
    ]);

  it('names how often a query runs, and sorts from the most often', () => {
    const page = create();
    page.sort('labels.inputs.Report Run Frequency');
    expect(page.rows()).toEqual([
      [
        'Unplanned',
        'SELECT 3',
        '–',
        '–',
        '–',
        'labels.catalogs.Inactive',
        '–'
      ],
      [
        'Daily one',
        'SELECT 2',
        'm_loan',
        'a@b.c',
        'labels.inputs.Daily',
        'labels.catalogs.Inactive',
        '–'
      ],
      [
        'Weekly one',
        'SELECT 1',
        'm_client',
        '–',
        'labels.inputs.Weekly',
        'labels.inputs.Active',
        'mifos'
      ]
    ]);
  });

  it('shows the query in the details', () => {
    const page = create();
    page.select('Unplanned');
    expect(page.details()).toEqual(['labels.inputs.SQL Query: SELECT 3']);
  });
});
