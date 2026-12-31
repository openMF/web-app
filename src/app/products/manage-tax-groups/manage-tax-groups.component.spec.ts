/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { ListPageHarness, createListPage } from 'app/shared/list-page/list-page-testing';
import { ProductsService } from '../products.service';
import { ManageTaxGroupsComponent } from './manage-tax-groups.component';

const TAX_GROUPS = [
  {
    id: 1,
    name: 'Standard',
    taxAssociations: [
      { taxComponent: { name: 'VAT' }, startDate: [
          2025,
          1,
          1
        ], endDate: [
          2025,
          12,
          31
        ] },
      { taxComponent: { name: 'Excise' }, startDate: [
          2025,
          2,
          15
        ] }
    ]
  },
  { id: 2, name: 'Exempt' }
];

describe('ManageTaxGroupsComponent', () => {
  let page: ListPageHarness;

  beforeEach(() => {
    page = createListPage(ManageTaxGroupsComponent, [
      { provide: ProductsService, useValue: { getTaxGroups: () => of(TAX_GROUPS) } }
    ]);
  });

  it('shows the tax groups with their components', () => {
    expect(page.rows()).toEqual([
      [
        'Standard',
        'VAT, Excise'
      ],
      [
        'Exempt',
        '–'
      ]
    ]);
  });

  it('shows the dates of each component', () => {
    page.select('Standard');
    expect(page.details()).toEqual([
      'labels.inputs.Name: VAT',
      'labels.inputs.Start Date: 01 January 2025',
      'labels.inputs.End Date: 31 December 2025',
      'labels.inputs.Name: Excise',
      'labels.inputs.Start Date: 15 February 2025'
    ]);
  });

  it('opens a tax group without components', () => {
    page.select('Exempt');
    expect(page.details()).toEqual([]);
  });
});
