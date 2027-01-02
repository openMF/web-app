/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject, signal } from '@angular/core';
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
import { Router, ActivatedRoute, RouterLink } from '@angular/router';

/** Custom Services */
import { AccountingService } from '../accounting.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatCheckbox } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Provisioning entries component.
 */
@Component({
  selector: 'mifosx-provisioning-entries',
  templateUrl: './provisioning-entries.component.html',
  styleUrls: ['./provisioning-entries.component.scss'],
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
    MatCheckbox,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProvisioningEntriesComponent implements OnInit {
  private pendingApproval = inject(PendingApprovalService);
  private accountingService = inject(AccountingService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  /** Provisioning entry data. */
  provisioningEntryData: any;
  /** Columns to be displayed in provisioning entries table. */
  displayedColumns: string[] = [
    'createdUser',
    'createdDate',
    'journalEntry',
    'viewReport',
    'recreateProvisioning',
    'viewJournalEntry'
  ];
  /** Data source for provisioning entries table. */
  dataSource: MatTableDataSource<any>;
  /**
   * True from Recreate until it is refused. Two requests at once each add the entry's rows again,
   * so its reserved amount would be counted twice.
   */
  readonly isRecreating = signal(false);

  /** Paginator for provisioning entries table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for provisioning entries table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the provisioning entries data from `resolve`.
   * @param {AccountingService} accountingService Accounting Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   */
  constructor() {
    this.route.data.subscribe((data: { provisioningEntries: any }) => {
      this.provisioningEntryData = data.provisioningEntries.pageItems;
    });
  }

  /**
   * Sets the provisioning entries table.
   */
  ngOnInit() {
    this.setProvisioningEntries();
  }

  /**
   * Initializes the data source, paginator and sorter for provisioning entries table.
   */
  setProvisioningEntries() {
    this.dataSource = new MatTableDataSource(this.provisioningEntryData);
    this.dataSource.paginator = this.paginator;
    const defaultSortingDataAccessor = this.dataSource.sortingDataAccessor;
    this.dataSource.sortingDataAccessor = (provisioningEntry: any, property: string) =>
      property === 'createdDate'
        ? this.toSortableDate(provisioningEntry.createdDate)
        : defaultSortingDataAccessor(provisioningEntry, property);
    this.dataSource.sort = this.sort;
  }

  /**
   * Turns a date into a timestamp, so the table sorts it in date order.
   * The API sends the created date as [year, month, day], which would otherwise be compared as text.
   * @param {any} date Date to convert.
   * @returns {number} Timestamp, or 0 when there is no valid date.
   */
  private toSortableDate(date: any): number {
    if (!date) {
      return 0;
    }
    if (Array.isArray(date)) {
      const [
        year,
        month,
        day
      ] = date;
      return new Date(year, (month ?? 1) - 1, day ?? 1).getTime();
    }
    const timestamp = new Date(date).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
  }

  /**
   * Filters data in provisioning entries table based on passed value.
   * @param {string} filterValue Value to filter data.
   */
  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }

  /**
   * Recreates provisioning entry.
   * @param {Event} $event Event to stop propagation.
   * @param {string} provisioningEntryId Provisioning entry id.
   */
  recreateProvisioning($event: Event, provisioningEntryId: string) {
    $event.stopPropagation();
    if (this.isRecreating()) {
      return;
    }
    this.isRecreating.set(true);
    this.accountingService.recreateProvisioningEntries(provisioningEntryId).subscribe({
      next: (response: any) => {
        // A request sent for approval keeps Recreate disabled too, so it is not sent for approval twice.
        if (this.pendingApproval.handle(response)) {
          return;
        }
        this.router.navigate(
          [
            'view',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      },
      // The entry was not recreated, so Recreate can be used again.
      error: () => this.isRecreating.set(false)
    });
  }

  /**
   * View journal entries for the provisioning entry.
   * @param {Event} $event Event to stop propagation.
   * @param {number} provisioningEntryId Provisioning entry id.
   */
  viewJournalEntry($event: Event, provisioningEntryId: number) {
    this.router.navigate(
      [
        'journal-entries/view',
        provisioningEntryId
      ],
      { relativeTo: this.route }
    );
    $event.stopPropagation();
  }
}
