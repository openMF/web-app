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
  MatRow
} from '@angular/material/table';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';

/**
 * View provisioning journal entries component.
 */
@Component({
  selector: 'mifosx-view-provisioning-journal-entries',
  templateUrl: './view-provisioning-journal-entries.component.html',
  styleUrls: ['./view-provisioning-journal-entries.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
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
    MatPaginator,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewProvisioningJournalEntriesComponent implements OnInit {
  private route = inject(ActivatedRoute);

  /** Provisioning journal entry data. */
  provisioningJournalEntryData: any;
  /** Columns to be displayed in provisioning journal entries table. */
  displayedColumns: string[] = [
    'id',
    'officeName',
    'transactionDate',
    'transactionId',
    'glAccountType',
    'createdByUserName',
    'glAccountCode',
    'glAccountName',
    'debit',
    'credit'
  ];
  /** Data source for provisioning journal entries table. */
  dataSource: MatTableDataSource<any>;

  /** Paginator for provisioning journal entries table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for provisioning journal entries table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the provisioning journal entries data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.data.subscribe((data: { provisioningJournalEntries: any }) => {
      this.provisioningJournalEntryData = data.provisioningJournalEntries.pageItems;
    });
  }

  /**
   * Sets the provisioning journal entries table.
   */
  ngOnInit() {
    this.setProvisioningJournalEntry();
  }

  /**
   * Initializes the data source, paginator and sorter for provisioning journal entries table.
   */
  setProvisioningJournalEntry() {
    this.dataSource = new MatTableDataSource(this.provisioningJournalEntryData);
    this.dataSource.paginator = this.paginator;
    this.dataSource.sortingDataAccessor = (transaction: any, property: any) => {
      switch (property) {
        case 'glAccountType':
          return transaction.glAccountType.value;
        case 'debit':
          return transaction.amount;
        case 'credit':
          return transaction.amount;
        default:
          return transaction[property];
      }
    };
    this.dataSource.sort = this.sort;
  }

  /**
   * Filters data in provisioning journal entries table based on passed value.
   * @param {string} filterValue Value to filter data.
   */
  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }
}
