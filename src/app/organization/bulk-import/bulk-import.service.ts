/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

/** rxjs Imports */
import { Observable, merge, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** Custom Services */
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SpreadsheetPreviewService } from 'app/shared/services/spreadsheet-preview.service';
import { OrganizationService } from '../organization.service';

/** Custom Imports */
import { ImportRun, sortRuns } from './bulk-import-presentation';
import { BulkImport, bulkImportsOfSheet } from './view-bulk-import/bulk-imports';
import { ImportFileCheck, checkWorkbook, dataSheetOf, unreadableCheck } from './workbook/import-file-check';
import { FailureReason, failureReasonsOf } from './workbook/import-result';
import { WorkbookText, isXls, readXls } from './workbook/xls-reader';

/** The files that the server accepts. */
const EXCEL_FILE = /\.xlsx?$/i;

/** Rows are counted and searched for failures, so the limits of the document preview must not apply. */
const NO_LIMITS = { rows: Infinity, columns: Infinity };

/** The earlier imports of one kind of record; null when they could not be read. */
export interface ImportHistory {
  bulkImport: BulkImport;
  runs: ImportRun[] | null;
}

/**
 * Reads the earlier imports and the files of a bulk import.
 */
@Injectable({ providedIn: 'root' })
export class BulkImportService {
  private organizationService = inject(OrganizationService);
  private spreadsheetPreviewService = inject(SpreadsheetPreviewService);

  /** A file that was dropped on the overview, for the page of its import. */
  private heldFile: { name: string; file: File } | null = null;

  /** Reads the imports from the server, never from the cache. The caller shows its own error. */
  getRuns(bulkImport: BulkImport): Observable<ImportRun[]> {
    const context = new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true);
    return this.organizationService
      .getImports(bulkImport.entityType, context)
      .pipe(map((runs: ImportRun[] | null) => sortRuns(runs ?? [])));
  }

  /** Reads the imports of several kinds of records, and passes each on as soon as it is there. */
  getHistories(bulkImports: BulkImport[]): Observable<ImportHistory> {
    return merge(
      ...bulkImports.map((bulkImport) =>
        this.getRuns(bulkImport).pipe(
          map((runs): ImportHistory => ({ bulkImport, runs })),
          catchError(() => of<ImportHistory>({ bulkImport, runs: null }))
        )
      )
    );
  }

  async checkFile(file: File, target: BulkImport): Promise<ImportFileCheck> {
    if (!EXCEL_FILE.test(file.name)) {
      return { ...unreadableCheck(), blocked: true };
    }
    try {
      return checkWorkbook(await this.readWorkbook(await file.arrayBuffer()), target);
    } catch {
      return unreadableCheck();
    }
  }

  /** Finds the imports whose template the file is, among the given ones. */
  async findImports(file: File, bulkImports: BulkImport[]): Promise<BulkImport[]> {
    try {
      const { sheetNames } = await this.readWorkbook(await file.arrayBuffer());
      const matches = bulkImportsOfSheet(sheetNames[dataSheetOf(sheetNames)]);
      return matches.filter((bulkImport) => bulkImports.includes(bulkImport));
    } catch {
      return [];
    }
  }

  /** Reads why rows failed from the file that the server returned for an import. */
  async readFailureReasons(result: ArrayBuffer): Promise<FailureReason[]> {
    return failureReasonsOf((await this.readWorkbook(result)).rows);
  }

  /** Reads the sheet names, and all cells of the sheet with the data. */
  async readWorkbook(buffer: ArrayBuffer): Promise<WorkbookText> {
    if (isXls(new Uint8Array(buffer))) {
      return readXls(buffer, dataSheetOf);
    }
    const { sheets } = await this.spreadsheetPreviewService.load(new Blob([buffer]), 'workbook.xlsx', NO_LIMITS);
    const sheetNames = sheets.map((sheet) => sheet.name);
    return { sheetNames, rows: sheets[dataSheetOf(sheetNames)]?.rows ?? [] };
  }

  holdFile(bulkImport: BulkImport, file: File): void {
    this.heldFile = { name: bulkImport.name, file };
  }

  /** Hands over the file that was dropped for an import, once. */
  takeFile(bulkImport: BulkImport): File | null {
    const held = this.heldFile;
    this.heldFile = null;
    return held?.name === bulkImport.name ? held.file : null;
  }
}
