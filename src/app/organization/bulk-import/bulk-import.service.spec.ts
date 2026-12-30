/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { firstValueFrom, lastValueFrom, of, throwError } from 'rxjs';
import { toArray } from 'rxjs/operators';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SpreadsheetPreviewService } from 'app/shared/services/spreadsheet-preview.service';
import { OrganizationService } from '../organization.service';
import { BulkImportService } from './bulk-import.service';
import { BulkImports, findBulkImport } from './view-bulk-import/bulk-imports';
import { buildXls } from './workbook/testing/build-xls';

describe('BulkImportService', () => {
  const offices = findBulkImport('Offices')!;
  const clients = findBulkImport('Clients')!;
  let service: BulkImportService;
  let organizationService: { getImports: jest.Mock };
  let spreadsheetPreviewService: { load: jest.Mock };

  /** jsdom files can't be read as a buffer. */
  const fileOf = (name: string, content: ArrayBuffer) =>
    Object.assign(new File([], name), { arrayBuffer: () => Promise.resolve(content) });

  beforeEach(() => {
    organizationService = { getImports: jest.fn() };
    spreadsheetPreviewService = { load: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: OrganizationService, useValue: organizationService },
        { provide: SpreadsheetPreviewService, useValue: spreadsheetPreviewService }
      ]
    });
    service = TestBed.inject(BulkImportService);
  });

  it('reads the imports past the cache, the newest first', async () => {
    organizationService.getImports.mockReturnValue(
      of([
        { importId: 1 },
        { importId: 2 }
      ])
    );

    const runs = await firstValueFrom(service.getRuns(clients));

    expect(runs.map((run) => run.importId)).toEqual([
      2,
      1
    ]);
    const [
      entity,
      context
    ] = organizationService.getImports.mock.calls[0];
    expect(entity).toBe('client');
    expect(context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
  });

  it('keeps the other histories when one can not be read', async () => {
    organizationService.getImports.mockImplementation((entity: string) =>
      entity === 'client' ? throwError(() => new Error()) : of([{ importId: 1 }])
    );

    expect(
      await lastValueFrom(
        service
          .getHistories([
            offices,
            clients
          ])
          .pipe(toArray())
      )
    ).toEqual([
      { bulkImport: offices, runs: [{ importId: 1 }] },
      { bulkImport: clients, runs: null }
    ]);
  });

  it('checks an .xls file', async () => {
    const file = fileOf(
      'a.xls',
      buildXls([{ name: 'Offices', rows: [
            ['Office Name*'],
            ['Pune']
          ] }])
    );

    expect(await service.checkFile(file, offices)).toMatchObject({ problem: null, rowCount: 1 });
  });

  it('checks an .xlsx file with the reader of the document preview', async () => {
    spreadsheetPreviewService.load.mockResolvedValue({ sheets: [{ name: 'Sheet1', rows: [['A']] }] });

    expect(await service.checkFile(fileOf('a.xlsx', new ArrayBuffer(4)), offices)).toMatchObject({
      problem: 'UNKNOWN_TEMPLATE'
    });
    // The limits of the preview would leave rows out of the count and the failure reasons.
    expect(spreadsheetPreviewService.load).toHaveBeenCalledWith(expect.any(Blob), 'workbook.xlsx', {
      rows: Infinity,
      columns: Infinity
    });
  });

  it('checks the rows of the sheet that the server imports, when it is not the first', async () => {
    const sheets = [
      { name: 'Notes', rows: [
          ['Note'],
          ['Read me']
        ] },
      { name: 'Offices', rows: [['Office Name*']] }
    ];
    spreadsheetPreviewService.load.mockResolvedValue({ sheets });

    for (const file of [
      fileOf('a.xls', buildXls(sheets)),
      fileOf('a.xlsx', new ArrayBuffer(4))
    ]) {
      expect(await service.checkFile(file, offices)).toMatchObject({
        problem: 'NO_ROWS',
        blocked: true,
        sheetName: 'Offices',
        rowCount: 0
      });
    }
  });

  it('blocks other kinds of files, but not an Excel file that can not be checked', async () => {
    spreadsheetPreviewService.load.mockRejectedValue(new Error());

    expect(await service.checkFile(fileOf('a.pdf', new ArrayBuffer(4)), offices)).toMatchObject({
      problem: 'UNREADABLE',
      blocked: true
    });
    expect(await service.checkFile(fileOf('a.xls', new ArrayBuffer(4)), offices)).toMatchObject({
      problem: 'UNREADABLE',
      blocked: false
    });
  });

  it('finds the import of a file among the given ones', async () => {
    const file = fileOf('a.xls', buildXls([{ name: 'ClientEntity', rows: [['Name']] }]));

    expect(await service.findImports(file, BulkImports)).toEqual([clients]);
    expect(await service.findImports(file, [offices])).toEqual([]);
  });

  it('finds the import by the first sheet of a template, not by the lists after it', async () => {
    const file = fileOf(
      'a.xls',
      buildXls([
        { name: 'Notes', rows: [['Note']] },
        { name: 'ClientEntity', rows: [['Name']] },
        { name: 'Offices', rows: [['Office Name*']] }
      ])
    );

    expect(await service.findImports(file, BulkImports)).toEqual([clients]);
  });

  it('reads the failure reasons of a result file', async () => {
    const result = buildXls([
      { name: 'Notes', rows: [['Note']] },
      {
        name: 'Offices',
        rows: [
          [
            'Office Name*',
            'Status'
          ],
          [
            'Pune',
            'Name already exists'
          ]
        ]
      }
    ]);

    expect(await service.readFailureReasons(result)).toEqual([
      { reason: 'Name already exists', rows: [{ number: 2, title: 'Pune' }] }
    ]);
  });

  it('hands a held file over once, and only to its import', () => {
    const file = new File([], 'a.xls');

    service.holdFile(offices, file);
    expect(service.takeFile(offices)).toBe(file);
    expect(service.takeFile(offices)).toBeNull();

    service.holdFile(offices, file);
    expect(service.takeFile(clients)).toBeNull();
  });
});
