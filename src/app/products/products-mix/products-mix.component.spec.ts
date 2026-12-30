/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { ProductsService } from '../products.service';
import { ProductsMixComponent } from './products-mix.component';

const PRODUCT_MIXES = [
  {
    productId: 7,
    productName: 'Gold Loan',
    restrictedProducts: [
      { id: 1, name: 'Car Loan' },
      { id: 2, name: 'Home Loan' }
    ]
  },
  { productId: 9, productName: 'Car Loan' }
];

describe('ProductsMixComponent', () => {
  const create = () =>
    createListPage(ProductsMixComponent, [
      { provide: ProductsService, useValue: { getProductMixes: () => of(PRODUCT_MIXES) } }
    ]);

  it('shows the products, with how many they restrict', () => {
    const page = create();
    page.sort('labels.inputs.Restricted products');
    expect(page.rows()).toEqual([
      [
        'Car Loan',
        '0'
      ],
      [
        'Gold Loan',
        '2'
      ]
    ]);
  });

  it('names the restricted products in the details', () => {
    const page = create();
    page.select('Gold Loan');
    expect(page.details()).toEqual(['labels.inputs.Restricted products: Car Loan, Home Loan']);
  });

  it('opens a product mix by the ID of its product', () => {
    const page = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.click(page.button('labels.buttons.Edit Gold Loan'));
    expect(String(navigate.mock.calls[0][0])).toBe('/7/edit');
  });
});
