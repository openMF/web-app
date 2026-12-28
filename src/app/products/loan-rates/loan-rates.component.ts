/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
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
  MatRow,
  MatNoDataRow
} from '@angular/material/table';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { YesnoPipe } from 'app/pipes/yesno.pipe';
import { LoanRate } from 'app/shared/loan/loan-rates/loan-rate';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Loan rates component.
 */
@Component({
  selector: 'mifosx-loan-rates',
  templateUrl: './loan-rates.component.html',
  styleUrl: './loan-rates.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatPaginator,
    FormatNumberPipe,
    YesnoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanRatesComponent implements OnInit {
  private route = inject(ActivatedRoute);

  /** Columns to be displayed in loan rates table. */
  displayedColumns: string[] = [
    'name',
    'percentage',
    'active'
  ];
  /** Data source for loan rates table. */
  dataSource = new MatTableDataSource<LoanRate>(this.route.snapshot.data['loanRates']);

  /** Paginator for loan rates table. */
  @ViewChild(MatPaginator, { static: true }) paginator!: MatPaginator;
  /** Sorter for loan rates table. */
  @ViewChild(MatSort, { static: true }) sort!: MatSort;

  ngOnInit(): void {
    this.dataSource.filterPredicate = (rate, filter) => rate.name.toLowerCase().includes(filter);
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  /**
   * Filters the loan rates by name.
   * @param filterValue Text to look for
   */
  applyFilter(filterValue: string): void {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }
}
