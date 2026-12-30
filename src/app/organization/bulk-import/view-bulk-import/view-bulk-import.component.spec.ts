/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import * as fileDownloadUtils from 'app/core/utils/file-download.utils';
import { SettingsService } from 'app/settings/settings.service';
import { OrganizationService } from '../../organization.service';
import { BulkImportService } from '../bulk-import.service';
import { ImportFileCheck } from '../workbook/import-file-check';
import { BulkImport, findBulkImport } from './bulk-imports';
import { POLL_INTERVAL_MS, ViewBulkImportComponent } from './view-bulk-import.component';

describe('ViewBulkImportComponent', () => {
  let component: ViewBulkImportComponent;
  let fixture: ComponentFixture<ViewBulkImportComponent>;
  let organizationService: {
    getStaff: jest.Mock;
    getImportTemplate: jest.Mock;
    getImportDocument: jest.Mock;
    uploadImportDocument: jest.Mock;
  };
  let bulkImportService: { getRuns: jest.Mock; checkFile: jest.Mock; takeFile: jest.Mock; holdFile: jest.Mock };

  const now = new Date();
  const today = [
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  ];
  const finished = { importId: 1, name: 'a.xls', importTime: today, completed: true, totalRecords: 2, successCount: 2 };
  const goodFile = (sheetName: string): ImportFileCheck => ({
    problem: null,
    blocked: false,
    sheetName,
    matches: [],
    rowCount: 3,
    columns: ['Name'],
    rows: [{ number: 2, cells: [{ text: 'Pune' }] }]
  });

  function create(name: string, runs: object[] = [finished]): void {
    TestBed.configureTestingModule({
      imports: [
        ViewBulkImportComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { 'import-name': name }, queryParams: {} },
            data: of({ offices: [{ id: 1, name: 'Head Office' }], imports: runs })
          }
        },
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
    fixture = TestBed.createComponent(ViewBulkImportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const buttonWith = (text: string): HTMLButtonElement | undefined =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(text)
    );

  beforeEach(() => {
    organizationService = {
      getStaff: jest.fn().mockReturnValue(of([{ id: 5, displayName: 'Asha' }])),
      getImportTemplate: jest.fn(),
      getImportDocument: jest.fn(),
      uploadImportDocument: jest.fn().mockReturnValue(of(9))
    };
    bulkImportService = {
      getRuns: jest.fn().mockReturnValue(of([finished])),
      checkFile: jest.fn().mockResolvedValue(goodFile('Offices')),
      takeFile: jest.fn().mockReturnValue(null),
      holdFile: jest.fn()
    };
  });

  describe('template', () => {
    let downloadBlob: jest.SpyInstance;

    beforeEach(() => {
      downloadBlob = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});
    });

    afterEach(() => downloadBlob.mockRestore());

    it('downloads the template and names it after the import', () => {
      create('Offices');
      organizationService.getImportTemplate.mockReturnValue(
        of({ body: new ArrayBuffer(8), headers: new HttpHeaders({ 'Content-Type': 'application/vnd.ms-excel' }) })
      );

      component.downloadTemplate();

      expect(organizationService.getImportTemplate).toHaveBeenCalledWith('/offices', '', '', '');
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'offices-template.xls');
      expect(component.downloading()).toBe(false);
    });

    it('needs the legal form of clients', () => {
      create('Clients');
      component.downloadTemplate();
      expect(organizationService.getImportTemplate).not.toHaveBeenCalled();

      organizationService.getImportTemplate.mockReturnValue(of({ body: new ArrayBuffer(8) }));
      component.templateForm.controls.legalForm.setValue('Entity');
      component.downloadTemplate();

      expect(organizationService.getImportTemplate).toHaveBeenCalledWith('/clients', '', '', 'CLIENTS_ENTITY');
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'clients-entity-template.xls');
    });

    it('downloads nothing when the response is empty or fails', () => {
      create('Offices');
      organizationService.getImportTemplate.mockReturnValueOnce(of({ body: null }));
      component.downloadTemplate();
      organizationService.getImportTemplate.mockReturnValueOnce(throwError(() => new Error()));
      component.downloadTemplate();

      expect(downloadBlob).not.toHaveBeenCalled();
      expect(component.canDownload()).toBe(true);
    });

    it('lists the staff of the chosen office and clears the previous choice', () => {
      create('Loan Accounts');
      component.templateForm.controls.officeId.setValue(1);
      expect(organizationService.getStaff).toHaveBeenCalledWith(1);
      expect(component.staffData()).toEqual([{ id: 5, displayName: 'Asha' }]);

      component.templateForm.controls.staffId.setValue(5);
      component.templateForm.controls.officeId.setValue('');
      expect(component.templateForm.controls.staffId.value).toBe('');
      expect(component.staffData()).toEqual([]);
      expect(organizationService.getStaff).toHaveBeenCalledTimes(1);
    });
  });

  describe('file', () => {
    it('allows the upload once the file was checked', async () => {
      create('Offices');
      expect(component.canUpload()).toBe(false);

      await component.onFile(new File([], 'offices.xls'));
      fixture.detectChanges();

      expect(component.canUpload()).toBe(true);
      expect(fixture.nativeElement.querySelector('.preview-table').textContent).toContain('Pune');
    });

    it('does not allow the upload of a blocked file, and offers the import it belongs to', async () => {
      const centers = findBulkImport('Centers') as BulkImport;
      bulkImportService.checkFile.mockResolvedValue({
        ...goodFile('Centers'),
        problem: 'OTHER_TEMPLATE',
        blocked: true,
        matches: [centers]
      });
      create('Offices');
      const file = new File([], 'centers.xls');
      await component.onFile(file);
      fixture.detectChanges();

      expect(component.canUpload()).toBe(false);
      buttonWith('labels.heading.Centers')!.click();
      expect(bulkImportService.holdFile).toHaveBeenCalledWith(centers, file);
    });

    it('ignores the check of a file that was replaced in the meantime', async () => {
      create('Offices');
      let finishFirst: (check: ImportFileCheck) => void = () => {};
      bulkImportService.checkFile.mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));

      const first = component.onFile(new File([], 'first.xls'));
      await component.onFile(new File([], 'second.xls'));
      finishFirst({ ...goodFile('Centers'), blocked: true });
      await first;

      expect(component.check()?.sheetName).toBe('Offices');
    });

    it('checks a file that was dropped on the overview', () => {
      const file = new File([], 'offices.xls');
      bulkImportService.takeFile.mockReturnValue(file);
      create('Offices');

      expect(component.file()).toBe(file);
      expect(bulkImportService.checkFile).toHaveBeenCalledWith(file, component.bulkImport);
    });
  });

  describe('upload', () => {
    afterEach(() => jest.useRealTimers());

    it('takes the legal form from the sheet, whatever the name of the file says', async () => {
      bulkImportService.checkFile.mockResolvedValue(goodFile('ClientEntity'));
      create('Clients');
      const file = new File([], 'person.xls');
      await component.onFile(file);

      component.uploadTemplate();

      expect(organizationService.uploadImportDocument).toHaveBeenCalledWith(file, '/clients', 'CLIENTS_ENTITY');
    });

    it('asks for the legal form when the file does not say it', async () => {
      bulkImportService.checkFile.mockResolvedValue(goodFile('Clients'));
      create('Clients');
      const file = new File([], 'list.xls');
      await component.onFile(file);
      expect(component.canUpload()).toBe(false);

      component.uploadLegalForm.setValue('Person');
      component.uploadTemplate();

      expect(organizationService.uploadImportDocument).toHaveBeenCalledWith(file, '/clients', 'CLIENTS_PERSON');
    });

    it('follows the import until the server has finished it', async () => {
      const running = { importId: 9, name: 'b.xls', importTime: today, completed: false, totalRecords: 3 };
      create('Offices');
      bulkImportService.getRuns.mockReturnValue(
        of([
          running,
          finished
        ])
      );
      await component.onFile(new File([], 'b.xls'));
      jest.useFakeTimers();
      component.uploadTemplate();

      expect(component.uploaded()?.status).toBe('IN_PROGRESS');
      expect(component.file()).toBeNull();

      bulkImportService.getRuns.mockReturnValue(
        of([
          { ...running, completed: true, successCount: 3 },
          finished
        ])
      );
      jest.advanceTimersByTime(POLL_INTERVAL_MS);
      expect(component.uploaded()?.status).toBe('COMPLETED');

      const reads = bulkImportService.getRuns.mock.calls.length;
      jest.advanceTimersByTime(10 * POLL_INTERVAL_MS);
      expect(bulkImportService.getRuns).toHaveBeenCalledTimes(reads);
    });

    it('keeps the finished import when an older answer arrives after it', async () => {
      const running = { importId: 9, name: 'b.xls', importTime: today, completed: false, totalRecords: 3 };
      const slowRefresh = new Subject<object[]>();
      create('Offices');
      await component.onFile(new File([], 'b.xls'));
      jest.useFakeTimers();
      bulkImportService.getRuns
        .mockReturnValueOnce(slowRefresh)
        .mockReturnValueOnce(of([{ ...running, completed: true, successCount: 3 }]));
      component.uploadTemplate();
      jest.advanceTimersByTime(POLL_INTERVAL_MS);

      slowRefresh.next([running]);
      expect(component.uploaded()?.status).toBe('COMPLETED');
      slowRefresh.error(new Error());
      expect(component.runsFailed()).toBe(false);
    });

    it('keeps the file when the upload fails', async () => {
      create('Offices');
      organizationService.uploadImportDocument.mockReturnValue(throwError(() => new Error()));
      await component.onFile(new File([], 'offices.xls'));

      component.uploadTemplate();

      expect(component.file()?.name).toBe('offices.xls');
      expect(component.canUpload()).toBe(true);
    });
  });

  it('keeps the listed imports when they can not be read again', () => {
    create('Offices');
    bulkImportService.getRuns.mockReturnValue(throwError(() => new Error()));

    component.refreshRuns();

    expect(component.runs()).toEqual([finished]);
    expect(component.runsFailed()).toBe(true);
    expect(component.loadingRuns()).toBe(false);
  });
});
