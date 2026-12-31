/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import * as ExcelJS from 'exceljs';
import { ProgressBarService } from 'app/core/progress-bar/progress-bar.service';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { EMPTY } from 'rxjs';
import { ReportsService } from '../../reports.service';
import { TableAndSmsComponent } from './table-and-sms.component';

jest.mock('exceljs', () => ({
  Workbook: jest.fn()
}));

describe('TableAndSmsComponent CSV export', () => {
  let component: TableAndSmsComponent;
  let clickedLink: HTMLAnchorElement | undefined;
  let matDialog: { open: jest.Mock };
  const blobs = new Map<string, Blob>();

  beforeEach(() => {
    jest.useFakeTimers();
    clickedLink = undefined;
    matDialog = { open: jest.fn(() => ({ afterClosed: () => EMPTY })) };
    blobs.clear();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (blob: Blob) => {
        const url = `blob:csv-${blobs.size}`;
        blobs.set(url, blob);
        return url;
      }
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clickedLink = this;
    });

    TestBed.configureTestingModule({
      imports: [
        TableAndSmsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        { provide: ReportsService, useValue: {} },
        { provide: MatDialog, useValue: matDialog },
        { provide: MAT_DIALOG_DATA, useFactory: () => matDialog.open.mock.calls[0][1].data },
        { provide: MatDialogRef, useValue: { updateSize: jest.fn() } },
        { provide: ProgressBarService, useValue: {} }
      ]
    });
    component = TestBed.createComponent(TableAndSmsComponent).componentInstance;
    // Client Listing as Fineract returns it: the activation date is an array.
    const client = (name: string, day: number, externalId: string | null) => {
      const activation = [
        2026,
        12,
        day
      ];
      const row = [
        name,
        activation,
        externalId
      ];
      return { row };
    };
    component.displayedColumns = [
      'name',
      'Activation',
      'External Id'
    ];
    component.csvData = [
      client('Anil Shah', 2, 'FLAT#7'),
      client('Rao, "Asha"', 1, null),
      client('Meera Iyer', 3, null)
    ];
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** The text of the file the export handed to the browser. */
  async function savedFile(fileName: string): Promise<string> {
    expect(clickedLink?.download).toBe(fileName);
    const blob = blobs.get(clickedLink.href);
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
  }

  it('keeps each value in its own column and every row in the file', async () => {
    component.downloadCSV('Client Listing.csv', ',');

    expect((await savedFile('Client Listing.csv')).split('\r\n')).toEqual([
      '"name","Activation","External Id"',
      '"Anil Shah","2026,12,2","FLAT#7"',
      '"Rao, ""Asha""","2026,12,1",""',
      '"Meera Iyer","2026,12,3",""'
    ]);
  });

  it('keeps a name with a space in one column when the delimiter is a space', async () => {
    component.downloadCSV('clients.csv', ' ');

    const lines = (await savedFile('clients.csv')).split('\r\n');
    expect(lines[0]).toBe('"name" "Activation" "External Id"');
    expect(lines[3]).toBe('"Meera Iyer" "2026,12,3" ""');
  });

  it('lets the export dialog export its filled-in delimiter and file name without editing them', () => {
    component.dataObject = { report: { name: 'Client Listing' } };
    component.exportFile();

    // Render the real dialog with the data the export opened it with
    const dialog = TestBed.createComponent(FormDialogComponent);
    dialog.detectChanges();

    const exportButton: HTMLButtonElement = dialog.nativeElement.querySelectorAll('mat-dialog-actions button')[1];
    expect(dialog.componentInstance.form.value).toEqual({ delimiter: ',', fileName: 'Client Listing.csv' });
    expect(exportButton.disabled).toBe(false);
  });

  /** Trial Balance Table rows as Fineract returns them: the amounts are numbers. */
  const trialBalance = () => {
    const reportRow = (...row: any[]) => ({ row });
    component.displayedColumns = [
      'account',
      'debit'
    ];
    component.csvData = [
      reportRow('Vault', -780),
      reportRow('=cmd', 175)
    ];
  };

  it('writes amounts as numbers in the CSV file and still guards text', async () => {
    trialBalance();
    component.downloadCSV('Trial Balance Table.csv', ',');

    expect((await savedFile('Trial Balance Table.csv')).split('\r\n')).toEqual([
      '"account","debit"',
      '"Vault","-780"',
      '"\'=cmd","175"'
    ]);
  });

  it('writes amounts as number cells in the Excel file and still guards text', async () => {
    const rows: any[][] = [];
    (ExcelJS.Workbook as unknown as jest.Mock).mockImplementationOnce(() => ({
      addWorksheet: () => ({ addRow: (row: any[]) => rows.push(row) }),
      xlsx: { writeBuffer: async () => new ArrayBuffer(0) }
    }));
    trialBalance();
    component.dataObject = { report: { name: 'Trial Balance Table' } };
    await component.exportToXLS();

    expect(rows).toEqual([
      [
        'account',
        'debit'
      ],
      [
        'Vault',
        -780
      ],
      [
        "'=cmd",
        175
      ]
    ]);
  });
});
