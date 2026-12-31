/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { inject } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { SEARCH_DEBOUNCE_MS } from 'app/shared/list-page/list-page.component';
import { ProductsService } from '../../products.service';
import { ShareProductsDividendsComponent } from './dividends.components';

const DIVIDENDS = [
  {
    id: 4,
    productData: { name: 'Member shares' },
    dividendPeriodStartDate: [
      2026,
      1,
      1
    ],
    dividendPeriodEndDate: [
      2026,
      6,
      30
    ],
    amount: 1500,
    status: { code: 'shareAccountDividendStatusType.initiated', value: 'Dividend Initiated' }
  }
];

const getDividends = jest.fn((_shareProductId: string) => of({ pageItems: DIVIDENDS }));

describe('ShareProductsDividendsComponent', () => {
  const create = () =>
    createListPage(ShareProductsDividendsComponent, [
      { provide: ProductsService, useValue: { getDividends } },
      {
        provide: ActivatedRoute,
        useFactory: () => {
          const route = inject(Router).routerState.root;
          route.snapshot.params = { productId: '12' };
          return route;
        }
      }
    ]);

  it('shows the dividends of the share product in the address', () => {
    const page = create();
    expect(getDividends).toHaveBeenCalledWith('12');
    expect(page.rows()).toEqual([
      [
        'Member shares',
        '01 January 2026',
        '30 June 2026',
        '1,500.00',
        'Dividend Initiated'
      ]
    ]);
  });

  it('finds an amount with or without its separators', fakeAsync(() => {
    const page = create();
    const { searchControl } = page.fixture.debugElement.children[0].componentInstance;
    for (const [
      search,
      count
    ] of [
      [
        '1500',
        1
      ],
      [
        '1,500.00',
        1
      ],
      [
        '1501',
        0
      ]
    ] as const) {
      searchControl.setValue(search);
      tick(SEARCH_DEBOUNCE_MS);
      page.fixture.detectChanges();
      expect(page.names()).toHaveLength(count);
    }
  }));

  it('passes the status to the View page, and has no Edit', () => {
    const page = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.select('Member shares');
    page.click(page.button('labels.buttons.View'));
    expect(String(navigate.mock.calls[0][0])).toContain('/4?status=Dividend%20Initiated');
    expect(page.button('labels.buttons.Edit')).toBeUndefined();
  });
});
