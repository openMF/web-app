/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import * as fileDownloadUtils from 'app/core/utils/file-download.utils';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { ViewBulkImportComponent } from './view-bulk-import.component';

describe('ViewBulkImportComponent', () => {
  let component: ViewBulkImportComponent;
  let fixture: ComponentFixture<ViewBulkImportComponent>;
  let organizationService: {
    getImports: jest.Mock;
    getStaff: jest.Mock;
    getImportTemplate: jest.Mock;
    getImportDocument: jest.Mock;
  };

  const initialImports = [
    {
      importId: 1,
      name: 'offices-feb.xls',
      importTime: [
        2026,
        2,
        10,
        9,
        30,
        0
      ],
      endTime: [
        2026,
        2,
        10,
        9,
        31,
        0
      ],
      completed: true,
      totalRecords: 12,
      successCount: 10,
      failureCount: 2
    },
    {
      importId: 2,
      name: 'Offices-Jan.xls',
      importTime: [
        2026,
        1,
        25,
        14,
        0,
        0
      ],
      endTime: null,
      completed: false,
      totalRecords: 5,
      successCount: 0,
      failureCount: 0
    }
  ];

  beforeEach(async () => {
    organizationService = {
      getImports: jest.fn(),
      getStaff: jest.fn().mockReturnValue(of([])),
      getImportTemplate: jest.fn(),
      getImportDocument: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [
        ViewBulkImportComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { 'import-name': 'Offices' } },
            data: of({
              offices: [],
              imports: initialImports
            })
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            angularToMomentFormat: () => 'DD MMMM YYYY',
            getMomentLocale: () => 'en'
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    const iconLibrary = TestBed.inject(FaIconLibrary);
    iconLibrary.addIconPacks(fas);

    fixture = TestBed.createComponent(ViewBulkImportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts importTime and endTime chronologically and handles missing endTime', () => {
    const accessor = component.dataSource.sortingDataAccessor;
    const febTime = accessor(initialImports[0], 'importTime') as number;
    const janTime = accessor(initialImports[1], 'importTime') as number;

    expect(janTime).toBeLessThan(febTime);
    expect(accessor(initialImports[1], 'endTime')).toBe(0);
    expect(accessor(initialImports[0], 'endTime')).toBeGreaterThan(0);
  });

  it('sorts name case-insensitively and completed as boolean order', () => {
    const accessor = component.dataSource.sortingDataAccessor;

    expect(accessor(initialImports[0], 'name')).toBe('offices-feb.xls');
    expect(accessor(initialImports[1], 'name')).toBe('offices-jan.xls');
    expect(accessor(initialImports[0], 'completed')).toBe(1);
    expect(accessor(initialImports[1], 'completed')).toBe(0);
  });

  it('preserves paginator, sort, and sortingDataAccessor when refreshing documents', () => {
    const refreshed = [
      {
        importId: 3,
        name: 'offices-mar.xls',
        importTime: '2026-03-01T10:00:00Z',
        endTime: '2026-03-01T10:05:00Z',
        completed: true,
        totalRecords: 20,
        successCount: 20,
        failureCount: 0
      }
    ];
    organizationService.getImports.mockReturnValue(of(refreshed));
    const originalDataSource = component.dataSource;

    component.refreshDocuments();

    expect(component.dataSource).toBe(originalDataSource);
    expect(component.dataSource.data).toEqual(refreshed);
    expect(component.dataSource.paginator).toBe(component.paginator);
    expect(component.dataSource.sort).toBe(component.sort);
  });

  it('does not attach mat-sort-header to the Download action column', () => {
    const downloadHeader = fixture.nativeElement.querySelector('th.mat-column-download');
    expect(downloadHeader).not.toBeNull();
    expect(downloadHeader.getAttribute('mat-sort-header')).toBeNull();
    expect(downloadHeader.querySelector('.mat-sort-header-container')).toBeNull();
  });

  describe('downloads', () => {
    let downloadBlobSpy: jest.SpyInstance;

    beforeEach(() => {
      downloadBlobSpy = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});
    });

    afterEach(() => {
      downloadBlobSpy.mockRestore();
    });

    it('downloads template via downloadBlob with template.xls filename', () => {
      organizationService.getImportTemplate.mockReturnValue(
        of({
          body: new ArrayBuffer(8),
          headers: new HttpHeaders({ 'Content-Type': 'application/vnd.ms-excel' })
        })
      );

      component.downloadTemplate();

      expect(downloadBlobSpy).toHaveBeenCalledTimes(1);
      expect(downloadBlobSpy.mock.calls[0][1]).toBe('template.xls');
      expect(downloadBlobSpy.mock.calls[0][0].type).toBe('application/vnd.ms-excel');
    });

    it('skips template download when response body is missing or empty', () => {
      organizationService.getImportTemplate.mockReturnValueOnce(of({ body: null, headers: new HttpHeaders() }));
      component.downloadTemplate();

      organizationService.getImportTemplate.mockReturnValueOnce(
        of({ body: new ArrayBuffer(0), headers: new HttpHeaders() })
      );
      component.downloadTemplate();

      expect(downloadBlobSpy).not.toHaveBeenCalled();
    });

    it('downloads document via downloadBlob with the document name', () => {
      organizationService.getImportDocument.mockReturnValue(
        of({
          body: new ArrayBuffer(8),
          headers: new HttpHeaders({ 'Content-Type': 'application/vnd.ms-excel' })
        })
      );

      component.downloadDocument('offices-feb.xls', 1);

      expect(downloadBlobSpy).toHaveBeenCalledTimes(1);
      expect(downloadBlobSpy.mock.calls[0][1]).toBe('offices-feb.xls');
      expect(downloadBlobSpy.mock.calls[0][0].type).toBe('application/vnd.ms-excel');
    });

    it('skips document download when response body is missing or empty', () => {
      organizationService.getImportDocument.mockReturnValueOnce(of({ body: null, headers: new HttpHeaders() }));
      component.downloadDocument('offices-feb.xls', 1);

      organizationService.getImportDocument.mockReturnValueOnce(
        of({ body: new ArrayBuffer(0), headers: new HttpHeaders() })
      );
      component.downloadDocument('offices-feb.xls', 1);

      expect(downloadBlobSpy).not.toHaveBeenCalled();
    });
  });
});
