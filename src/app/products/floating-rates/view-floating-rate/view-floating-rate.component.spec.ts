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
import { ViewFloatingRateComponent } from './view-floating-rate.component';

describe('ViewFloatingRateComponent', () => {
  let component: ViewFloatingRateComponent;
  let fixture: ComponentFixture<ViewFloatingRateComponent>;

  const sampleFloatingRate = {
    id: 1,
    name: 'Prime Rate',
    isBaseLendingRate: true,
    isActive: true,
    ratePeriods: [
      {
        id: 1,
        fromDate: [
          2025,
          10,
          5
        ],
        interestRate: 12.5,
        isDifferentialToBaseLendingRate: true
      },
      {
        id: 2,
        fromDate: [
          2025,
          2,
          15
        ],
        interestRate: 5.25,
        isDifferentialToBaseLendingRate: false
      },
      {
        id: 3,
        fromDate: [
          2024,
          12,
          1
        ],
        interestRate: 8.0,
        isDifferentialToBaseLendingRate: true
      }
    ]
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewFloatingRateComponent,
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
            data: of({ floatingRate: sampleFloatingRate })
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

    fixture = TestBed.createComponent(ViewFloatingRateComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts rate periods by fromDate, interestRate, and isDifferential', () => {
    const sortBy = (active: string, direction: 'asc' | 'desc') => {
      component.dataSource.sort.active = active;
      component.dataSource.sort.direction = direction;
      return component.dataSource
        .sortData(component.dataSource.data.slice(), component.dataSource.sort)
        .map((item) => item.id);
    };

    expect(sortBy('fromDate', 'asc')).toEqual([
      3,
      2,
      1
    ]);
    expect(sortBy('interestRate', 'asc')).toEqual([
      2,
      3,
      1
    ]);
    expect(sortBy('isDifferential', 'asc')).toEqual([
      2,
      1,
      3
    ]);
    expect(sortBy('isDifferential', 'desc')).toEqual([
      1,
      3,
      2
    ]);
  });
});
