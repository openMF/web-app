/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { ProductsService } from '../../products.service';
import { DelinquencyRangeComponent } from './delinquency-range.component';

const RANGES = [
  { id: 1, classification: 'Very late', minimumAgeDays: 100 },
  { id: 2, classification: 'Late', minimumAgeDays: 31, maximumAgeDays: 99 },
  { id: 3, classification: 'On time', minimumAgeDays: 0, maximumAgeDays: 30 }
];

describe('DelinquencyRangeComponent', () => {
  const create = () =>
    createListPage(DelinquencyRangeComponent, [
      { provide: ProductsService, useValue: { getDelinquencyRanges: () => of(RANGES) } }
    ]);

  it('sorts the days as numbers, with the range that has no end last', () => {
    const page = create();
    page.sort('labels.inputs.Days Till');
    expect(page.rows()).toEqual([
      [
        'On time',
        '0',
        '30'
      ],
      [
        'Late',
        '31',
        '99'
      ],
      [
        'Very late',
        '100',
        '–'
      ]
    ]);
  });

  it('shows the details of a range', () => {
    const page = create();
    page.select('On time');
    expect(page.details()).toEqual([
      'labels.inputs.Days From: 0',
      'labels.inputs.Days Till: 30'
    ]);
  });
});
