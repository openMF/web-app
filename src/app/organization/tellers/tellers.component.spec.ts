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
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { TellersComponent } from './tellers.component';

describe('TellersComponent', () => {
  let component: TellersComponent;
  let fixture: ComponentFixture<TellersComponent>;

  const sampleTellers = [
    {
      id: 1,
      officeName: 'Head Office',
      name: 'Teller B',
      status: 'ACTIVE',
      startDate: [
        2025,
        10,
        5
      ]
    },
    {
      id: 2,
      officeName: 'branch A',
      name: 'alpha Teller',
      status: 'INACTIVE',
      startDate: [
        2025,
        2,
        15
      ]
    },
    {
      id: 3,
      officeName: 'Central Branch',
      name: 'Teller C',
      status: 'ACTIVE',
      startDate: [
        2024,
        12,
        1
      ]
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        TellersComponent,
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
            data: of({ tellers: sampleTellers })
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

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', {
      labels: {
        inputs: { Active: 'Active' },
        catalogs: { Inactive: 'Inactive' }
      }
    });
    translateService.use('en');

    fixture = TestBed.createComponent(TellersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts tellers by officeName, name, status, and startDate', () => {
    const sortBy = (active: string, direction: 'asc' | 'desc') => {
      component.dataSource.sort.active = active;
      component.dataSource.sort.direction = direction;
      return component.dataSource
        .sortData(component.dataSource.data.slice(), component.dataSource.sort)
        .map((item) => item.id);
    };

    expect(sortBy('officeName', 'asc')).toEqual([
      2,
      3,
      1
    ]);
    expect(sortBy('name', 'asc')).toEqual([
      2,
      1,
      3
    ]);
    expect(sortBy('status', 'asc')).toEqual([
      1,
      3,
      2
    ]);
    expect(sortBy('startDate', 'asc')).toEqual([
      3,
      2,
      1
    ]);
  });

  it('filters tellers by officeName, name, status, and formatted startDate', () => {
    component.applyFilter('15 february 2025');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('inactive');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('central branch');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([3]);

    component.applyFilter('alpha teller');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('');
    expect(component.dataSource.filteredData.length).toBe(3);
  });

  it('reapplies the active filter when the language changes', async () => {
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('fr', {
      labels: {
        inputs: { Active: 'Actif' },
        catalogs: { Inactive: 'Inactif' }
      }
    });
    translateService.use('fr');

    component.applyFilter('inactif');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    translateService.use('en');
    await Promise.resolve();
    expect(component.dataSource.filteredData).toEqual([]);
  });

  it('refreshes status sorting when the language changes without an active filter', async () => {
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('ko', {
      labels: {
        inputs: { Active: '활동적인' },
        catalogs: { Inactive: '비활성' }
      }
    });

    let renderedIds: number[] = [];
    const sub = component.dataSource.connect().subscribe((rows) => {
      renderedIds = rows.map((item) => item.id);
    });

    component.sort.sort({ id: 'status', start: 'asc', disableClear: false });
    expect(renderedIds).toEqual([
      1,
      3,
      2
    ]);

    translateService.use('ko');
    await Promise.resolve();
    expect(renderedIds).toEqual([
      2,
      1,
      3
    ]);

    sub.unsubscribe();
    component.dataSource.disconnect();
  });
});
