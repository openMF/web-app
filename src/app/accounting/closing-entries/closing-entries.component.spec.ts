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
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { ClosingEntriesComponent } from './closing-entries.component';

describe('ClosingEntriesComponent', () => {
  let component: ClosingEntriesComponent;
  let fixture: ComponentFixture<ClosingEntriesComponent>;

  const sampleOffices = [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'alpha branch' },
    { id: 3, name: 'Central Branch' }
  ];

  const sampleClosures = [
    {
      id: 1,
      officeName: 'Head Office',
      closingDate: [
        2025,
        10,
        5
      ],
      comments: 'Year-end close',
      createdByUsername: 'mifos'
    },
    {
      id: 2,
      officeName: 'alpha branch',
      closingDate: [
        2025,
        2,
        15
      ],
      comments: 'february close',
      createdByUsername: 'Admin'
    },
    {
      id: 3,
      officeName: 'Central Branch',
      closingDate: [
        2025,
        12,
        1
      ],
      comments: 'Audit close',
      createdByUsername: 'bob'
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ClosingEntriesComponent,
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
              offices: sampleOffices,
              glAccountClosures: sampleClosures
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
        },
        {
          provide: ConfigurationWizardService,
          useValue: {
            showClosingEntriesPage: false,
            showClosingEntriesList: false,
            closeConfigWizard: () => {}
          }
        },
        {
          provide: PopoverService,
          useValue: {
            open: () => {}
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ClosingEntriesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts closing entries by officeName, closingDate chronologically, comments, and createdByUsername', () => {
    component.sort.sort({ id: 'closingDate', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.filteredData, component.sort).map((item) => item.id)
    ).toEqual([
      2,
      1,
      3
    ]);

    component.sort.sort({ id: 'officeName', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.filteredData, component.sort).map((item) => item.id)
    ).toEqual([
      2,
      3,
      1
    ]);

    component.sort.sort({ id: 'comments', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.filteredData, component.sort).map((item) => item.id)
    ).toEqual([
      3,
      2,
      1
    ]);

    component.sort.sort({ id: 'createdByUsername', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.filteredData, component.sort).map((item) => item.id)
    ).toEqual([
      2,
      3,
      1
    ]);
  });

  it('filters closing entries by officeName only and handles null resets', () => {
    component.officeName.setValue('central');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([3]);

    component.officeName.setValue('Audit');
    expect(component.dataSource.filteredData).toEqual([]);

    component.officeName.setValue(null);
    expect(component.dataSource.filteredData.length).toBe(3);
  });

  it('formats closingDate with DateFormatPipe in the rendered table', () => {
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('05 October 2025');
    expect(text).toContain('15 February 2025');
  });
});
