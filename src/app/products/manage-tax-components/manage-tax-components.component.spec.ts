/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { SEARCH_DEBOUNCE_MS } from 'app/shared/list-page/list-page.component';
import { ListPageHarness, createListPage } from 'app/shared/list-page/list-page-testing';
import { ProductsService } from '../products.service';
import { ManageTaxComponentsComponent } from './manage-tax-components.component';

const TAX_COMPONENTS = [
  {
    id: 1,
    name: 'VAT Standard',
    percentage: 15,
    startDate: [
      2025,
      10,
      5
    ],
    creditAccountType: { value: 'accountType.liability' },
    creditAccount: { glCode: '2002', name: 'VAT Payable' }
  },
  {
    id: 2,
    name: 'excise Duty',
    percentage: 5,
    startDate: [
      2025,
      2,
      15
    ],
    debitAccountType: { value: 'accountType.asset' },
    debitAccount: { glCode: '1001', name: 'Cash' },
    creditAccount: { glCode: '2001', name: 'Excise Liability' }
  },
  { id: 3, name: 'Service Tax', percentage: 10, startDate: [
      2024,
      12,
      1
    ] }
];

describe('ManageTaxComponentsComponent', () => {
  let page: ListPageHarness;

  beforeEach(() => {
    page = createListPage(ManageTaxComponentsComponent, [
      { provide: ProductsService, useValue: { getTaxComponents: () => of(TAX_COMPONENTS) } }
    ]);
  });

  it('shows the tax components', () => {
    expect(page.rows()).toEqual([
      [
        'VAT Standard',
        '15%',
        '05 October 2025',
        '(2002) VAT Payable'
      ],
      [
        'excise Duty',
        '5%',
        '15 February 2025',
        '(2001) Excise Liability'
      ],
      [
        'Service Tax',
        '10%',
        '01 December 2024',
        '–'
      ]
    ]);
  });

  it.each([
    [
      'labels.inputs.Name',
      'excise Duty,Service Tax,VAT Standard'
    ],
    [
      'labels.inputs.Percentage',
      'excise Duty,Service Tax,VAT Standard'
    ],
    [
      'labels.inputs.Start Date',
      'Service Tax,excise Duty,VAT Standard'
    ],
    [
      'labels.inputs.Account',
      'Service Tax,excise Duty,VAT Standard'
    ]
  ])('sorts by %s', (header, expected) => {
    page.sort(header);
    expect(page.names().join(',')).toBe(expected);
  });

  it.each([
    [
      'vat payable',
      'VAT Standard'
    ],
    [
      '2001',
      'excise Duty'
    ],
    [
      '15 february 2025',
      'excise Duty'
    ],
    [
      '15%',
      'VAT Standard'
    ],
    [
      'cash',
      'excise Duty'
    ]
  ])(
    'finds "%s"',
    fakeAsync((text: string, expected: string) => {
      const input = page.element.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      tick(SEARCH_DEBOUNCE_MS);
      page.fixture.detectChanges();
      expect(page.names()).toEqual([expected]);
    })
  );

  it('shows the accounts a tax component has', () => {
    page.select('excise Duty');
    expect(page.details()).toEqual([
      'labels.inputs.Percentage: 5%',
      'labels.inputs.Start Date: 15 February 2025',
      'labels.inputs.Debit Account Type: labels.inputs.accounting.ASSET',
      'labels.inputs.Debit Account: (1001) Cash',
      'labels.inputs.Credit Account: (2001) Excise Liability'
    ]);
  });
});
