/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { CashiersComponent } from './cashiers.component';

describe('CashiersComponent', () => {
  let component: CashiersComponent;
  let fixture: ComponentFixture<CashiersComponent>;

  const sampleCashiers = [
    {
      id: 1,
      startDate: [
        2025,
        10,
        5
      ],
      endDate: [
        2025,
        10,
        31
      ],
      staffName: 'Zara Khan',
      isFullDay: true
    },
    {
      id: 2,
      startDate: [
        2025,
        2,
        15
      ],
      endDate: [
        2025,
        3,
        15
      ],
      staffName: 'alice smith',
      isFullDay: false
    },
    {
      id: 3,
      startDate: [
        2025,
        12,
        1
      ],
      endDate: [
        2025,
        12,
        31
      ],
      staffName: 'Bob Jones',
      isFullDay: true
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        CashiersComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot(),
        IconsModule
      ],
      providers: [
        DatePipe,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              cashiersData: {
                cashiers: sampleCashiers
              }
            })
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
            dateFormat: 'dd MMMM yyyy'
          }
        }
      ]
    }).compileComponents();

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', {
      labels: {
        buttons: {
          Yes: 'Yes',
          No: 'No'
        }
      }
    });
    translateService.use('en');

    fixture = TestBed.createComponent(CashiersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts cashiers by period chronologically, staffName case-insensitively, and translated isFullDay', () => {
    component.sort.sort({ id: 'period', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.filteredData, component.sort).map((item) => item.id)
    ).toEqual([
      2,
      1,
      3
    ]);

    component.sort.sort({ id: 'staffName', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.filteredData, component.sort).map((item) => item.id)
    ).toEqual([
      2,
      3,
      1
    ]);

    component.sort.sort({ id: 'isFullDay', start: 'asc', disableClear: false });
    const fullDaySorted = component.dataSource.sortData(component.dataSource.filteredData, component.sort);
    expect(fullDaySorted[0].id).toBe(2);
    expect(
      fullDaySorted
        .slice(1)
        .map((item) => item.id)
        .sort()
    ).toEqual([
      1,
      3
    ]);
  });

  it('filters cashiers by formatted period, staffName, and translated isFullDay label', () => {
    component.applyFilter('15 february 2025');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('alice');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('no');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('');
    expect(component.dataSource.filteredData.length).toBe(3);
  });

  it('reapplies filter and refreshes isFullDay sorting when language changes', async () => {
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('fr', {
      labels: {
        buttons: {
          Yes: 'Oui',
          No: 'Non'
        }
      }
    });

    component.sort.sort({ id: 'isFullDay', start: 'asc', disableClear: false });
    component.applyFilter('yes');
    expect(component.dataSource.filteredData.map((item) => item.id).sort()).toEqual([
      1,
      3
    ]);

    translateService.use('fr');
    await Promise.resolve();
    expect(component.dataSource.filteredData).toEqual([]);

    component.applyFilter('');
    const frSorted = component.dataSource.sortData(component.dataSource.filteredData, component.sort);
    expect(frSorted[0].id).toBe(2);
  });
});
