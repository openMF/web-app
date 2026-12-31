/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle
} from '@angular/material/dialog';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports. */
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { JournalAccount, JournalLine, JournalSide, decimalsOf, totalsOf } from '../journal-lines';
import { readPastedLines, toJournalLines } from '../pasted-lines';

export interface ImportLinesDialogData {
  accounts: readonly JournalAccount[];
  /** Decimal separator of the user. */
  decimalSeparator: string;
  /** Titles of the debit and the credit in the language of the user. */
  sideTitles: Record<JournalSide, string>;
  /** Decimals of the currency. */
  decimals: number;
}

/** Reads journal entry lines that were copied from a spreadsheet, and shows them before they are added. */
@Component({
  selector: 'mifosx-import-lines-dialog',
  templateUrl: './import-lines-dialog.component.html',
  styleUrls: ['./import-lines-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle
  ],
  providers: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportLinesDialogComponent {
  private dialogRef: MatDialogRef<ImportLinesDialogComponent, JournalLine[]> = inject(MatDialogRef);
  private data: ImportLinesDialogData = inject(MAT_DIALOG_DATA);

  /** Rows as they look in a spreadsheet. */
  readonly example = '10100\t500\t\n20100\t\t500';

  readonly text = signal('');
  readonly rows = computed(() =>
    readPastedLines(this.text(), this.data.accounts, this.data.decimalSeparator, this.data.sideTitles)
  );
  readonly lines = computed(() => toJournalLines(this.rows()));
  readonly totals = computed(() => totalsOf(this.lines()));
  readonly decimals = computed(() =>
    Math.max(
      this.data.decimals,
      decimalsOf(
        this.lines().flatMap((line) => [
          line.debit,
          line.credit
        ])
      )
    )
  );

  add() {
    this.dialogRef.close(this.lines());
  }
}
