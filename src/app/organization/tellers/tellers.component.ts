/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { ActivatedRoute, RouterLink } from '@angular/router';

import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTooltip } from '@angular/material/tooltip';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TranslateService } from '@ngx-translate/core';

/**
 * Tellers component.
 */
@Component({
  selector: 'mifosx-tellers',
  templateUrl: './tellers.component.html',
  styleUrls: ['./tellers.component.scss'],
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
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DateFormatPipe
  ],
  providers: [DateFormatPipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TellersComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private dateFormatPipe = inject(DateFormatPipe);
  private translateService = inject(TranslateService);

  /** Tellers data. */
  tellersData: any;
  /** Columns to be displayed in tellers table. */
  displayedColumns: string[] = [
    'officeName',
    'name',
    'status',
    'startDate',
    'actions'
  ];
  /** Data source for tellers table. */
  dataSource: MatTableDataSource<any>;

  /** Paginator for tellers table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for tellers table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the tellers data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { tellers: any }) => {
      this.tellersData = data.tellers;
    });
  }

  /**
   * Filters data in tellers table based on passed value.
   * @param {string} filterValue Value to filter data.
   */
  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }

  /**
   * Sets the tellers table.
   */
  ngOnInit() {
    this.setTellers();
    this.translateService.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.dataSource && (this.dataSource.filter || this.sort?.active === 'status')) {
        queueMicrotask(() => {
          this.dataSource.filter = this.dataSource.filter;
        });
      }
    });
  }

  /**
   * Initializes the data source, paginator and sorter for tellers table.
   */
  setTellers() {
    this.dataSource = new MatTableDataSource(this.tellersData ?? []);
    this.dataSource.sortingDataAccessor = (teller: any, property: string) => {
      switch (property) {
        case 'officeName':
          return (teller.officeName ?? '').toLowerCase();
        case 'name':
          return (teller.name ?? '').toLowerCase();
        case 'status':
          return this.getStatusLabel(teller.status).toLowerCase();
        case 'startDate':
          return this.getDateTimestamp(teller.startDate);
        default:
          return teller[property];
      }
    };
    this.dataSource.filterPredicate = (teller: any, filter: string) => {
      const normalized = filter.trim().toLowerCase();
      if (!normalized) {
        return true;
      }
      const officeName = (teller.officeName ?? '').toLowerCase();
      const name = (teller.name ?? '').toLowerCase();
      const status = this.getStatusLabel(teller.status).toLowerCase();
      const startDate = String(this.dateFormatPipe.transform(teller.startDate) ?? '').toLowerCase();
      return (
        officeName.includes(normalized) ||
        name.includes(normalized) ||
        status.includes(normalized) ||
        startDate.includes(normalized)
      );
    };
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  private getDateTimestamp(dateValue: any): number {
    if (!dateValue) {
      return 0;
    }
    if (Array.isArray(dateValue)) {
      const [
        year,
        month,
        day
      ] = dateValue;
      return new Date(year, month - 1, day).getTime();
    }
    const timestamp = new Date(dateValue).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
  }

  private getStatusLabel(status: string): string {
    const key = status === 'ACTIVE' ? 'labels.inputs.Active' : 'labels.catalogs.Inactive';
    return String(this.translateService.instant(key) ?? '');
  }
}
