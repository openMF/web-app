/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import * as fileDownloadUtils from 'app/core/utils/file-download.utils';
import { SettingsService } from 'app/settings/settings.service';
import { OrganizationService } from '../../organization.service';
import { BulkImportService } from '../bulk-import.service';
import { ImportRun } from '../bulk-import-presentation';
import { ImportHistoryComponent, RUNS_PER_PAGE } from './import-history.component';

describe('ImportHistoryComponent', () => {
  let component: ImportHistoryComponent;
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let organizationService: { getImportDocument: jest.Mock };
  let bulkImportService: { readFailureReasons: jest.Mock };

  const good: ImportRun = { importId: 1, name: 'good.xls', completed: true, totalRecords: 2, successCount: 2 };
  const bad: ImportRun = { importId: 2, name: 'bad.xls', completed: true, totalRecords: 2, failureCount: 2 };

  function create(runs: ImportRun[], openRun: number | null = null): void {
    TestBed.configureTestingModule({
      imports: [
        ImportHistoryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: OrganizationService, useValue: organizationService },
        { provide: BulkImportService, useValue: bulkImportService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: Dates,
          useValue: { angularToMomentFormat: () => 'DD MMMM YYYY', getMomentLocale: () => 'en' }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ImportHistoryComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('runs', runs);
    fixture.componentRef.setInput('openRun', openRun);
    fixture.detectChanges();
  }

  /** Waits for the result file to be read. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = () => fixture.nativeElement.textContent;

  beforeEach(() => {
    organizationService = {
      getImportDocument: jest.fn().mockReturnValue(of({ body: new ArrayBuffer(8), headers: new HttpHeaders() }))
    };
    bulkImportService = {
      readFailureReasons: jest
        .fn()
        .mockResolvedValue([{ reason: 'Name already exists', rows: [{ number: 3, title: 'Pune' }] }])
    };
  });

  it('shows why rows failed when an import is opened', async () => {
    create([
      bad,
      good
    ]);
    expect(organizationService.getImportDocument).not.toHaveBeenCalled();

    fixture.nativeElement.querySelector('.run-summary').click();
    fixture.detectChanges();
    await settle();

    expect(organizationService.getImportDocument).toHaveBeenCalledWith(2);
    expect(text()).toContain('Name already exists');
    expect(text()).toContain('Pune');
    // Two rows failed, but the file explains one of them.
    expect(text()).toContain('bulkImport.noReason');
  });

  it('offers to try again when the result file can not be read', async () => {
    organizationService.getImportDocument.mockReturnValue(throwError(() => new Error()));
    create([bad], 2);
    await settle();

    expect(text()).toContain('labels.text.SpreadsheetPreviewFailed');
    expect(text()).toContain('labels.buttons.Retry');
  });

  it('does not read the result file of an import without failed rows', () => {
    create([good], 1);

    expect(fixture.nativeElement.querySelector('.run-details')).not.toBeNull();
    expect(organizationService.getImportDocument).not.toHaveBeenCalled();
  });

  it('filters the imports and counts each filter', () => {
    create([
      bad,
      good
    ]);

    expect(component.filterCounts()).toEqual({ ALL: 2, COMPLETED: 1, FAILED: 1, UNFINISHED: 0 });
    component.filterControl.setValue('COMPLETED');
    expect(component.shown().map((entry) => entry.run.importId)).toEqual([1]);
  });

  it('lists more imports on request, and enough of them to show the opened one', () => {
    const runs = Array.from({ length: 25 }, (_, index) => ({ ...good, importId: 25 - index }));
    create(runs);
    expect(component.shown()).toHaveLength(RUNS_PER_PAGE);
    component.showMore();
    expect(component.shown()).toHaveLength(2 * RUNS_PER_PAGE);

    fixture.componentRef.setInput('openRun', 1);
    fixture.detectChanges();
    expect(component.shown()).toHaveLength(25);
  });

  it('downloads the result file with its own name, and nothing when it is empty', () => {
    const downloadBlob = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});
    create([good]);

    component.downloadResult(good);
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'good.xls');

    organizationService.getImportDocument.mockReturnValue(of({ body: new ArrayBuffer(0) }));
    component.downloadResult(good);
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(component.downloadingId()).toBeNull();
    downloadBlob.mockRestore();
  });

  it('says when there are no imports', () => {
    create([]);

    expect(text()).toContain('bulkImport.noImports');
  });
});
