/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject } from '@angular/core';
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

/** rxjs Imports */
import { of } from 'rxjs';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Manage Tax Components component.
 */
@Component({
  selector: 'mifosx-manage-tax-components',
  templateUrl: './manage-tax-components.component.html',
  styleUrls: ['./manage-tax-components.component.scss'],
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
    MatPaginator,
    DateFormatPipe,
    FormatNumberPipe
  ],
  providers: [
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageTaxComponentsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private dateFormatPipe = inject(DateFormatPipe);
  private formatNumberPipe = inject(FormatNumberPipe);

  /** Tax Components data. */
  taxComponentData: any;
  /** Columns to be displayed in tax component table. */
  displayedColumns: string[] = [
    'name',
    'percentage',
    'startDate',
    'glAccount'
  ];
  /** Data source for tax component table. */
  dataSource: MatTableDataSource<any>;

  /** Paginator for tax component table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for tax component table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the tax component data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.data.subscribe((data: { taxComponents: any }) => {
      this.taxComponentData = data.taxComponents;
    });
  }

  /**
   * Filters data in tax component table based on passed value.
   * @param {string} filterValue Value to filter data.
   */
  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }

  /**
   * Sets the tax component table.
   */
  ngOnInit() {
    this.setTaxComponents();
  }

  /**
   * Initializes the data source, paginator and sorter for tax component table.
   */
  setTaxComponents() {
    this.dataSource = new MatTableDataSource(this.taxComponentData ?? []);
    this.dataSource.sortingDataAccessor = (taxComponent: any, property: string) => {
      switch (property) {
        case 'name':
          return (taxComponent.name ?? '').toLowerCase();
        case 'percentage':
          return Number(taxComponent.percentage ?? 0);
        case 'startDate':
          return this.getDateTimestamp(taxComponent.startDate);
        case 'glAccount':
          return this.formatGlAccount(taxComponent);
        default:
          return taxComponent[property];
      }
    };
    this.dataSource.filterPredicate = (taxComponent: any, filter: string) => {
      const normalized = filter.trim().toLowerCase();
      if (!normalized) {
        return true;
      }
      const name = (taxComponent.name ?? '').toLowerCase();
      const percentage = String(this.formatNumberPipe.transform(taxComponent.percentage) ?? '').toLowerCase();
      const startDate = String(this.dateFormatPipe.transform(taxComponent.startDate) ?? '').toLowerCase();
      const glAccount = this.formatGlAccount(taxComponent);
      return (
        name.includes(normalized) ||
        percentage.includes(normalized) ||
        startDate.includes(normalized) ||
        glAccount.includes(normalized)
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

  private formatGlAccount(taxComponent: any): string {
    const glCode = taxComponent.creditAccount?.glCode ?? '';
    const name = taxComponent.creditAccount?.name ?? '';
    return `(${glCode}) ${name}`.trim().toLowerCase();
  }
}
