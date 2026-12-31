/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { ProductsService } from '../products.service';
import { LoanRatesComponent } from './loan-rates.component';

const LOAN_RATES = [
  { id: 1, name: 'Base rate', percentage: 10, active: true },
  { id: 2, name: 'Risk premium', percentage: 1.5, active: false }
];

describe('LoanRatesComponent', () => {
  const create = () =>
    createListPage(LoanRatesComponent, [
      { provide: ProductsService, useValue: { getLoanRates: () => of(LOAN_RATES) } }
    ]);

  it('explains what loan rates are for', () => {
    expect(create().element.textContent).toContain('labels.text.Loan rates usage');
  });

  it('shows the rates, and sorts their percentages as numbers', () => {
    const page = create();
    page.sort('labels.inputs.Percentage');
    expect(page.rows()).toEqual([
      [
        'Risk premium',
        '1.5%',
        'labels.catalogs.Inactive'
      ],
      [
        'Base rate',
        '10%',
        'labels.inputs.Active'
      ]
    ]);
  });
});
