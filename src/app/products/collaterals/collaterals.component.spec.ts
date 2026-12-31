/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { environment } from '../../../environments/environment';
import { ProductsService } from '../products.service';
import { CollateralsComponent } from './collaterals.component';

const COLLATERALS = [
  { id: 1, name: 'Gold', quality: '22 carat', basePrice: 10000, pctToBase: 80, unitType: 'gram', currency: 'USD' },
  { id: 2, name: 'Car', quality: 'Used', basePrice: 900, pctToBase: 2.5, unitType: 'unit', currency: 'KES' }
];

describe('CollateralsComponent', () => {
  const enableRBAC = environment.productionModeEnableRBAC;
  const create = (permissions?: string[]) =>
    createListPage(
      CollateralsComponent,
      [{ provide: ProductsService, useValue: { getCollaterals: () => of(COLLATERALS) } }],
      permissions
    );

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  it('shows the collaterals, and sorts their prices as numbers', () => {
    const page = create();
    page.sort('labels.inputs.Base Price');
    expect(page.rows()).toEqual([
      [
        'Car',
        'Used',
        '900.00 KES',
        '2.5%',
        'unit'
      ],
      [
        'Gold',
        '22 carat',
        '10,000.00 USD',
        '80%',
        'gram'
      ]
    ]);
  });

  it('shows the details of a collateral', () => {
    const page = create();
    page.select('Gold');
    expect(page.details()).toEqual([
      'labels.inputs.Type/Quality: 22 carat',
      'labels.inputs.Base Price: 10,000.00',
      'labels.inputs.Currency: USD',
      'labels.inputs.Base Percentage: 80%',
      'labels.inputs.Unit Type: gram'
    ]);
  });

  it('shows Create and Edit only to users with the collateral product permissions', () => {
    environment.productionModeEnableRBAC = true;
    const page = create(['CREATE_COLLATERAL_PRODUCT']);
    expect(page.button('labels.text.Create Collateral')).toBeDefined();
    expect(page.button('labels.buttons.Edit Gold')).toBeUndefined();
  });

  it('hides Create from a user who only has CREATE_CHARGE', () => {
    environment.productionModeEnableRBAC = true;
    const page = create([
      'CREATE_CHARGE',
      'UPDATE_COLLATERAL_PRODUCT'
    ]);
    expect(page.button('labels.text.Create Collateral')).toBeUndefined();
    expect(page.button('labels.buttons.Edit Gold')).toBeDefined();
  });
});
