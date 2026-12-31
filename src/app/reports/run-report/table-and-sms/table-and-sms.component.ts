/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectorRef, Component, DestroyRef, Input, ViewChild, OnChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatPaginator } from '@angular/material/paginator';
import {
  MatTableDataSource,
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';
import { DecimalPipe } from '@angular/common';

/** Custom Servies */
import { ReportsService } from '../../reports.service';
import { MatDialog } from '@angular/material/dialog';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { environment } from '../../../../environments/environment';
import { ProgressBarService } from 'app/core/progress-bar/progress-bar.service';
import { sanitizeCsvValue, sanitizeExportValue } from 'app/core/utils/csv.utils';
import { downloadBlob } from 'app/core/utils/file-download.utils';

import * as ExcelJS from 'exceljs';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatIcon } from '@angular/material/icon';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Table and SMS Component
 */
@Component({
  selector: 'mifosx-table-and-sms',
  templateUrl: './table-and-sms.component.html',
  styleUrls: ['./table-and-sms.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    FaIconComponent,
    MatIcon
  ]
})
export class TableAndSmsComponent implements OnChanges {
  private reportsService = inject(ReportsService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  dialog = inject(MatDialog);
  private decimalPipe = inject(DecimalPipe);
  private progressBarService = inject(ProgressBarService);

  /** Run Report Data */
  @Input() dataObject: any;

  /** Columns to be displayed in mat-table */
  displayedColumns: string[] = [];
  /** Data source for run-report table. */
  dataSource = new MatTableDataSource();
  /** Maps column name to type */
  columnTypes: any[] = [];
  /** substitute for resolver */
  hideOutput = true;
  /** Data to be converted into CSV file */
  csvData: any;
  notExistsReportData = false;
  hasError = false;
  toBeExportedToRepo = false;

  /** Paginator for run-report table. */
  @ViewChild(MatPaginator) paginator: MatPaginator;

  /**
   * Fetches run report data post changes in run report form.
   */
  ngOnChanges() {
    this.hideOutput = true;
    this.hasError = false;
    this.columnTypes = [];
    this.displayedColumns = [];
    this.getRunReportData();
  }

  getRunReportData() {
    const exportS3 = this.dataObject.formData.exportS3;
    this.reportsService
      .getRunReportData(this.dataObject.report.name, this.dataObject.formData)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: any) => {
          this.toBeExportedToRepo = exportS3;
          if (!this.toBeExportedToRepo) {
            this.csvData = res.data;
            this.notExistsReportData = res.data.length === 0;
            if (!this.notExistsReportData) {
              this.setOutputTable(res.data);
              res.columnHeaders.forEach((header: any) => {
                this.columnTypes.push(header.columnDisplayType);
                this.displayedColumns.push(header.columnName);
              });
            }
          }
          this.hideOutput = false;
          this.progressBarService.decrease();
          this.cdr.markForCheck();
        },
        error: () => {
          this.hasError = true;
          this.hideOutput = false;
          this.progressBarService.decrease();
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Sets up a dynamic Mat Table.
   * @param {any} data Mat Table data
   */
  setOutputTable(data: any) {
    this.dataSource = new MatTableDataSource(data);
    setTimeout(() => {
      this.dataSource.paginator = this.paginator;
    });
  }

  /**
   * Generates the CSV file dynamically for run report data.
   */
  exportFile() {
    const delimiterOptions: any[] = [
      { name: 'Comma (,)', char: ',' },
      { name: 'Colon (:)', char: ':' },
      { name: 'SemiColon (;)', char: ';' },
      { name: 'Pipe (|)', char: '|' },
      { name: 'Space ( )', char: ' ' }
    ];
    const fileName = `${this.dataObject.report.name}.csv`;
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'delimiter',
        label: 'Delimiter',
        value: environment.defaultCharDelimiter,
        options: { label: 'name', value: 'char', data: delimiterOptions },
        required: true,
        order: 1
      }),
      new InputBase({
        controlName: 'fileName',
        label: 'File Name',
        value: fileName,
        type: 'text',
        required: true,
        order: 2
      })
    ];
    const data = {
      title: 'Export data to File',
      layout: { addButtonText: 'Export to File' },
      formfields: formfields,
      // Both fields come filled in, so the report can be exported without editing them
      pristine: false
    };
    const exportDialogRef = this.dialog.open(FormDialogComponent, { data });
    exportDialogRef.afterClosed().subscribe((response: { data: any }) => {
      if (response?.data) {
        this.downloadCSV(response.data.value.fileName, response.data.value.delimiter);
      }
    });
  }

  async exportToXLS(): Promise<void> {
    const fileName = `${this.dataObject.report.name}.xlsx`;
    // Sanitize text values to prevent formula injection in spreadsheet applications, numbers stay numbers
    const data = this.csvData.map((object: any) => {
      const row: { [key: string]: any } = {};
      for (let i = 0; i < this.displayedColumns.length; i++) {
        row[this.displayedColumns[i]] = sanitizeExportValue(object.row[i]);
      }
      return row;
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Report');

    // Add header row
    worksheet.addRow(this.displayedColumns.map(sanitizeCsvValue));

    // Add data rows
    data.forEach((rowObj: any) => {
      worksheet.addRow(this.displayedColumns.map((col) => rowObj[col]));
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    downloadBlob(blob, fileName);
  }

  /**
   * Generates the CSV file dynamically for run report data.
   */
  downloadCSV(fileName: string, delimiter: string) {
    // Quote every cell, like the Offices export. Fineract sends a date as [2026, 12, 1],
    // and a name can hold the delimiter, so an unquoted cell would spread over several columns.
    const toCell = (value: any) => `"${String(sanitizeExportValue(value)).replace(/"/g, '""')}"`;
    const rows: any[][] = [
      this.displayedColumns,
      ...this.csvData.map((object: any) => object.row)
    ];
    const csv = rows.map((cells) => cells.map(toCell).join(delimiter)).join('\r\n');
    // A Blob, because a data: link ends at the first '#' and would drop the rest of the file.
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName);
  }

  /**
   * Returns number formatted as per user's decimal choice.
   * @param {number} value Value to be formatted as per decimal choice.
   */
  toDecimal(value: number) {
    const decimalChoice = this.dataObject.decimalChoice;
    return this.decimalPipe.transform(value, `1.${decimalChoice}-${decimalChoice}`);
  }

  /**
   * Checks the weather Mat-Table column has decimal display type.
   * @param {number} index Index of column.
   */
  isDecimal(index: number) {
    return this.columnTypes[index] === 'DECIMAL';
  }
}
