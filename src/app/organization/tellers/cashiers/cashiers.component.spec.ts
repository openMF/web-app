/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { OrganizationService } from '../../organization.service';
import { CashiersComponent } from './cashiers.component';

const CASHIERS = [
  { id: 1, startDate: [
      2025,
      10,
      5
    ], endDate: [
      2025,
      10,
      31
    ], staffName: 'Zara Khan', isFullDay: true },
  { id: 2, startDate: [
      2025,
      2,
      15
    ], endDate: [
      2025,
      3,
      15
    ], staffName: 'alice smith', isFullDay: false }
];

const getCashiers = jest.fn((_tellerId: string) => of({ cashiers: CASHIERS }));

describe('CashiersComponent', () => {
  const create = () =>
    createListPage(CashiersComponent, [
      { provide: OrganizationService, useValue: { getCashiers } },
      {
        provide: ActivatedRoute,
        useFactory: () =>
          Object.create(inject(Router).routerState.root, {
            parent: { value: { snapshot: { paramMap: convertToParamMap({ id: '8' }) } } }
          })
      }
    ]);

  it('shows the cashiers of the teller in the address, and sorts their periods by date', () => {
    const page = create();
    expect(getCashiers).toHaveBeenCalledWith('8');
    page.sort('labels.inputs.Period');
    expect(page.rows()).toEqual([
      [
        'alice smith',
        '15 February 2025 - 15 March 2025',
        'labels.buttons.No'
      ],
      [
        'Zara Khan',
        '05 October 2025 - 31 October 2025',
        'labels.buttons.Yes'
      ]
    ]);
  });

  it('opens the pages to allocate and settle cash and to see the transactions', () => {
    const page = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.click(page.button('tooltips.Allocate Cash Zara Khan'));
    page.click(page.button('tooltips.Settle Cash Zara Khan'));
    page.click(page.button('tooltips.View Transactions Zara Khan'));
    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/1/allocate',
      '/1/settle',
      '/1/transactions'
    ]);
  });
});
