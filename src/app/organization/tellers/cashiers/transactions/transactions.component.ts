/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnInit,
  ViewChild,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, of, switchMap } from 'rxjs';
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
import { FormControl, ReactiveFormsModule } from '@angular/forms';

/** Custom Services */
import { OrganizationService } from 'app/organization/organization.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Fineract develop returns at most 100 transactions per request, so the table loads them in pages of this size. */
const TRANSACTIONS_PAGE_SIZE = 100;

/**
 * Cashier Transactions Component.
 */
@Component({
  selector: 'mifosx-transactions',
  templateUrl: './transactions.component.html',
  styleUrls: ['./transactions.component.scss'],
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
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionsComponent implements OnInit {
  private organizationService = inject(OrganizationService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Currency selector. */
  currencySelector = new FormControl();
  /** Cashier Id */
  cashierId: any;
  /** Teller Id */
  tellerId: any;
  /** Cashier data. */
  cashierData: any;
  /** Currencys data. */
  currencyData: any;
  /** Columns to be displayed in transactions table. */
  displayedColumns: string[] = [
    'date',
    'transactions',
    'allocation',
    'cashIn',
    'cashOut',
    'settlement'
  ];
  /** Data source for transactions table. */
  dataSource = new MatTableDataSource<any>([]);
  /** Transaction type shown in each amount column. */
  private amountColumnTypes: { [column: string]: string } = {
    allocation: 'Allocate Cash',
    cashIn: 'Cash In',
    cashOut: 'Cash Out',
    settlement: 'Settle Cash'
  };

  /** Paginator for transactions table, attached once the table renders. */
  @ViewChild(MatPaginator) set paginator(value: MatPaginator) {
    this.dataSource.paginator = value;
  }
  /** Sorter for transactions table, attached once the table renders. */
  @ViewChild(MatSort) set sort(value: MatSort) {
    this.dataSource.sort = value;
  }

  /**
   * Retrieves the currencies data from `resolve`.
   * @param {OrganizationService} organizationService Organization Service.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { currencies: any }) => {
      this.currencyData = data.currencies.selectedCurrencyOptions;
    });
    this.tellerId = this.route.parent.parent.parent.snapshot.params['id'];
    this.cashierId = this.route.parent.snapshot.params['id'];
    // The column ids are not fields of the row, so map each column to the value it shows.
    this.dataSource.sortingDataAccessor = (row: any, column: string) => {
      switch (column) {
        case 'date': {
          // Fineract sends the date as "2026-12-02". Versions up to 1.10 send [2026, 12, 2].
          const [
            year,
            month,
            day
          ] = Array.isArray(row.txnDate) ? row.txnDate : String(row.txnDate).split('-').map(Number);
          return year * 10000 + month * 100 + day;
        }
        case 'transactions':
          return row.txnType?.value;
        default:
          return row.txnType?.value === this.amountColumnTypes[column] ? row.txnAmount : null;
      }
    };
  }

  /**
   * Filters data in transactions table based on passed value.
   * @param {string} filterValue Value to filter data.
   */
  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }

  /**
   * Retrieves transactions data on changing currency.
   */
  ngOnInit() {
    this.onChangeCurrency();
  }

  /**
   * Retrieves the transactions data on changing currency and sets the transactions table.
   */
  onChangeCurrency() {
    this.currencySelector.valueChanges
      .pipe(
        // A new currency cancels the pages still loading for the previous one.
        switchMap((currencyCode: any) =>
          this.loadTransactions(currencyCode).pipe(
            catchError(() => {
              // Do not leave the previous currency's figures under the new currency.
              this.cashierData = null;
              this.dataSource.data = [];
              this.cdr.markForCheck();
              return EMPTY;
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response: any) => {
        this.cashierData = response;
        this.setTransactions();
      });
  }

  /**
   * Loads every transaction of the currency, one page after the other. Without a limit, Fineract develop
   * returns only the first 10.
   * @param {string} currencyCode Currency Code.
   * @param {any[]} loaded Transactions loaded so far.
   * @returns {Observable<any>} The last answer, with all the transactions in its page items.
   */
  private loadTransactions(currencyCode: string, loaded: any[] = []): Observable<any> {
    return this.organizationService
      .getCashierSummaryAndTransactions(
        this.tellerId,
        this.cashierId,
        currencyCode,
        loaded.length,
        TRANSACTIONS_PAGE_SIZE
      )
      .pipe(
        switchMap((response: any) => {
          const pageItems = response.cashierTransactions.pageItems;
          const transactions = [
            ...loaded,
            ...pageItems
          ];
          // On MySQL the total of this list is the size of the page, so a full page can also have more after it.
          const more =
            pageItems.length === TRANSACTIONS_PAGE_SIZE ||
            transactions.length < response.cashierTransactions.totalFilteredRecords;
          if (pageItems.length > 0 && more) {
            return this.loadTransactions(currencyCode, transactions);
          }
          return of({ ...response, cashierTransactions: { ...response.cashierTransactions, pageItems: transactions } });
        })
      );
  }

  /**
   * Initializes the data source, paginator and sorter for transactions table.
   */
  setTransactions() {
    this.dataSource.data = this.cashierData.cashierTransactions.pageItems;
    this.cdr.markForCheck();
  }
}
