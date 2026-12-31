/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from 'app/products/products.service';
import { ViewDividendComponent } from './view-dividend.component';

describe('ViewDividendComponent', () => {
  let component: ViewDividendComponent;
  let fixture: ComponentFixture<ViewDividendComponent>;

  const sampleDividends = [
    {
      accountData: { clientName: 'Zara Khan', accountNo: '000000003' },
      amount: 100,
      status: { id: 300, code: 'shareAccountDividendStatusType.approved', value: 'Dividend Approved' }
    },
    {
      accountData: { clientName: 'alice Smith', accountNo: '000000001' },
      amount: 25,
      status: { id: 100, code: 'shareAccountDividendStatusType.initiated', value: 'Dividend Initiated' }
    },
    {
      accountData: { clientName: 'Bob Patel', accountNo: '000000002' },
      amount: 50,
      status: { id: 400, code: 'shareAccountDividendStatusType.posted', value: 'Dividend Posted' }
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewDividendComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ dividendData: { pageItems: sampleDividends } }),
            snapshot: { queryParams: { status: 'Dividend Initiated' } }
          }
        },
        {
          provide: ProductsService,
          useValue: { approveDividend: jest.fn(() => of({})) }
        },
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] })
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ViewDividendComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts rows by clientName, shareAccount, dividendAmount, and status', () => {
    component.sort.sort({ id: 'clientName', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.data, component.sort).map((d) => d.accountData.clientName)
    ).toEqual([
      'alice Smith',
      'Bob Patel',
      'Zara Khan'
    ]);

    component.sort.sort({ id: 'shareAccount', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.data, component.sort).map((d) => d.accountData.accountNo)
    ).toEqual([
      '000000001',
      '000000002',
      '000000003'
    ]);

    component.sort.sort({ id: 'dividendAmount', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((d) => d.amount)).toEqual([
      25,
      50,
      100
    ]);

    component.sort.sort({ id: 'status', start: 'desc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((d) => d.status.value)).toEqual(
      [
        'Dividend Posted',
        'Dividend Initiated',
        'Dividend Approved'
      ]
    );
  });

  it('filters rows by nested clientName, shareAccount, amount, and status', () => {
    component.applyFilter('alice');
    expect(component.dataSource.filteredData.map((d) => d.accountData.clientName)).toEqual(['alice Smith']);

    component.applyFilter('000000002');
    expect(component.dataSource.filteredData.map((d) => d.accountData.clientName)).toEqual(['Bob Patel']);

    component.applyFilter('100');
    expect(component.dataSource.filteredData.map((d) => d.accountData.clientName)).toEqual(['Zara Khan']);

    component.applyFilter('posted');
    expect(component.dataSource.filteredData.map((d) => d.accountData.clientName)).toEqual(['Bob Patel']);
  });

  it('handles rows with missing nested fields safely during sorting and filtering', () => {
    expect(component.dataSource.sortingDataAccessor({}, 'clientName')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'shareAccount')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'dividendAmount')).toBe(0);
    expect(component.dataSource.sortingDataAccessor({}, 'status')).toBe('');
    expect(component.dataSource.filterPredicate({}, 'alice')).toBe(false);
  });
});
