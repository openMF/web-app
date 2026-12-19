/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { ManageTaxComponentsComponent } from './manage-tax-components.component';

describe('ManageTaxComponentsComponent', () => {
  let component: ManageTaxComponentsComponent;
  let fixture: ComponentFixture<ManageTaxComponentsComponent>;

  const sampleTaxComponents = [
    {
      id: 1,
      name: 'VAT Standard',
      percentage: 15,
      startDate: [
        2025,
        10,
        5
      ],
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
      creditAccount: { glCode: '2001', name: 'Excise Liability' }
    },
    {
      id: 3,
      name: 'Service Tax',
      percentage: 10,
      startDate: [
        2024,
        12,
        1
      ],
      creditAccount: { glCode: '2003', name: 'Service Tax Account' }
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ManageTaxComponentsComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ taxComponents: sampleTaxComponents })
          }
        },
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] })
          }
        },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' },
            decimals: '2'
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ManageTaxComponentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts by name, percentage, startDate, and glAccount', () => {
    const sortBy = (active: string, direction: 'asc' | 'desc') => {
      component.dataSource.sort.active = active;
      component.dataSource.sort.direction = direction;
      return component.dataSource
        .sortData(component.dataSource.data.slice(), component.dataSource.sort)
        .map((item) => item.id);
    };

    expect(sortBy('name', 'asc')).toEqual([
      2,
      3,
      1
    ]);
    expect(sortBy('percentage', 'asc')).toEqual([
      2,
      3,
      1
    ]);
    expect(sortBy('startDate', 'asc')).toEqual([
      3,
      2,
      1
    ]);
    expect(sortBy('glAccount', 'asc')).toEqual([
      2,
      1,
      3
    ]);
  });

  it('filters by name, percentage, formatted startDate, and glAccount', () => {
    component.applyFilter('vat payable');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([1]);

    component.applyFilter('2001');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('15 february 2025');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('15.00');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([1]);

    component.applyFilter('service tax');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([3]);

    component.applyFilter('');
    expect(component.dataSource.filteredData.length).toBe(3);
  });
});
