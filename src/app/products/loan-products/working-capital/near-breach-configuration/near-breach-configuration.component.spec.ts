/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { NearBreach } from '../../models/loan-product.model';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { ProductsService } from 'app/products/products.service';
import { NearBreachConfigurationComponent } from './near-breach-configuration.component';

const nearBreach = (id: number, name: string, threshold: number): NearBreach => ({
  id,
  name,
  frequency: 2,
  frequencyType: { id: 'WEEKS', code: 'WEEKS', value: 'Weeks' },
  threshold
});

const NEAR_BREACHES = [
  nearBreach(1, 'High', 100),
  nearBreach(2, 'Low', 25)
];

const deleteWrokingCapitalNearBreach = jest.fn(() => of({}));

describe('NearBreachConfigurationComponent', () => {
  const create = () =>
    createListPage(NearBreachConfigurationComponent, [
      {
        provide: ProductsService,
        useValue: { getWorkingCapitalNearBreaches: () => of(NEAR_BREACHES), deleteWrokingCapitalNearBreach }
      },
      { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
    ]);

  it('shows the near breaches, and sorts their percentages as numbers', () => {
    const page = create();
    page.sort('labels.inputs.Percentage');
    expect(page.rows()).toEqual([
      [
        'Low',
        '2 Weeks',
        '25%'
      ],
      [
        'High',
        '2 Weeks',
        '100%'
      ]
    ]);
  });

  it('deletes a near breach', () => {
    const page = create();
    page.click(page.button('labels.buttons.Delete Low'));
    expect(deleteWrokingCapitalNearBreach).toHaveBeenCalledWith(2);
  });
});
