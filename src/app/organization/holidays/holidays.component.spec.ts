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
import { DatePipe } from '@angular/common';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { OrganizationService } from '../organization.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { HolidaysComponent } from './holidays.component';

describe('HolidaysComponent', () => {
  let component: HolidaysComponent;
  let fixture: ComponentFixture<HolidaysComponent>;

  const sampleHolidays = [
    {
      id: 1,
      name: 'Winter Break',
      fromDate: [
        2026,
        12,
        1
      ],
      toDate: [
        2026,
        12,
        3
      ],
      repaymentsRescheduledTo: [
        2026,
        12,
        4
      ],
      reschedulingType: 2,
      status: { id: 300, value: 'Active' }
    },
    {
      id: 2,
      name: 'founder Day',
      fromDate: [
        2026,
        1,
        15
      ],
      toDate: [
        2026,
        1,
        16
      ],
      repaymentsRescheduledTo: [
        2026,
        1,
        17
      ],
      reschedulingType: 2,
      status: { id: 100, value: 'Pending for activation' }
    },
    {
      id: 3,
      name: 'Annual Day',
      fromDate: [
        2026,
        1,
        9
      ],
      toDate: [
        2026,
        1,
        10
      ],
      repaymentsRescheduledTo: null,
      reschedulingType: 1,
      status: { id: 300, value: 'Active' }
    },
    {
      id: 4,
      name: 'Spring Festival',
      fromDate: [
        2026,
        2,
        1
      ],
      toDate: [
        2026,
        2,
        2
      ],
      repaymentsRescheduledTo: [
        2026,
        2,
        3
      ],
      reschedulingType: 2,
      status: { id: 100, value: 'Pending for activation' }
    }
  ];

  const mockOffices: { id: number; name: string }[] = [{ id: 1, name: 'Head Office' }];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HolidaysComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ offices: mockOffices })
          }
        },
        {
          provide: OrganizationService,
          useValue: {
            getHolidays: jest.fn(() => of(sampleHolidays))
          }
        },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
        },
        {
          provide: ConfigurationWizardService,
          useValue: {
            showHolidayPage: false,
            showHolidayFilter: false
          }
        },
        {
          provide: PopoverService,
          useValue: {
            open: jest.fn()
          }
        },
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] })
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(HolidaysComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.officeSelector.setValue(1);
    fixture.detectChanges();
  });

  it('sorts rows by name, fromDate, toDate, repaymentsRescheduledTo, and status', () => {
    component.sort.sort({ id: 'name', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((h) => h.name)).toEqual([
      'Annual Day',
      'founder Day',
      'Spring Festival',
      'Winter Break'
    ]);

    component.sort.sort({ id: 'fromDate', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((h) => h.fromDate)).toEqual([
      [
        2026,
        1,
        9
      ],
      [
        2026,
        1,
        15
      ],
      [
        2026,
        2,
        1
      ],
      [
        2026,
        12,
        1
      ]
    ]);

    component.sort.sort({ id: 'toDate', start: 'desc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((h) => h.toDate)).toEqual([
      [
        2026,
        12,
        3
      ],
      [
        2026,
        2,
        2
      ],
      [
        2026,
        1,
        16
      ],
      [
        2026,
        1,
        10
      ]
    ]);

    component.sort.sort({ id: 'repaymentsRescheduledTo', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((h) => h.id)).toEqual([
      2,
      4,
      1,
      3
    ]);

    component.sort.sort({ id: 'status', start: 'desc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, component.sort).map((h) => h.status.value)).toEqual(
      [
        'Pending for activation',
        'Pending for activation',
        'Active',
        'Active'
      ]
    );
  });

  it('filters rows by name, nested status, and Next Repayment Date', () => {
    component.applyFilter('spring');
    expect(component.dataSource.filteredData.map((h) => h.name)).toEqual(['Spring Festival']);

    component.applyFilter('pending');
    expect(component.dataSource.filteredData.map((h) => h.name)).toEqual([
      'founder Day',
      'Spring Festival'
    ]);

    component.applyFilter('next repayment');
    expect(component.dataSource.filteredData.map((h) => h.name)).toEqual(['Annual Day']);

    component.applyFilter('january');
    expect(component.dataSource.filteredData.map((h) => h.name)).toEqual([
      'founder Day',
      'Annual Day'
    ]);
  });

  it('re-applies active filter when changing office', () => {
    component.applyFilter('pending');
    expect(component.dataSource.filteredData.map((h) => h.name)).toEqual([
      'founder Day',
      'Spring Festival'
    ]);

    component.officeSelector.setValue(2);
    fixture.detectChanges();

    expect(component.dataSource.filter).toBe('pending');
    expect(component.dataSource.filteredData.map((h) => h.name)).toEqual([
      'founder Day',
      'Spring Festival'
    ]);
  });

  it('handles rows with missing fields safely during sorting and filtering', () => {
    expect(component.dataSource.sortingDataAccessor({}, 'name')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'fromDate')).toBe(0);
    expect(component.dataSource.sortingDataAccessor({}, 'toDate')).toBe(0);
    expect(component.dataSource.sortingDataAccessor({}, 'repaymentsRescheduledTo')).toBe(0);
    expect(component.dataSource.sortingDataAccessor({}, 'status')).toBe('');
    expect(component.dataSource.filterPredicate({}, 'active')).toBe(false);
  });
});
