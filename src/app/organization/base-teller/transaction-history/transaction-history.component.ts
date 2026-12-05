/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';
import { finalize, fromEvent, Subscription } from 'rxjs';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  ReceiptDocument,
  buildReceiptDocument,
  receiptErrorKey,
  receiptProblemKey
} from './transaction-history-receipt';
import { TransactionHistoryReceiptComponent } from './transaction-history-receipt.component';
import {
  TransactionHistoryContext,
  TransactionHistoryDenominationLine,
  TransactionHistoryDenominations,
  TransactionHistoryDetail,
  TransactionHistoryFilters,
  TransactionHistoryItem,
  TransactionHistoryOption,
  TransactionHistoryReport,
  TransactionHistorySort,
  TransactionHistoryTotals
} from './transaction-history.models';
import { TransactionHistoryService } from './transaction-history.service';

const dateRangeValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const fromDate = control.get('fromDate')?.value as Date | null;
  const toDate = control.get('toDate')?.value as Date | null;
  return fromDate && toDate && fromDate > toDate ? { dateRange: true } : null;
};

@Component({
  selector: 'mifosx-transaction-history',
  templateUrl: './transaction-history.component.html',
  styleUrls: ['./transaction-history.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDividerModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatSortModule,
    MatTableModule,
    TransactionHistoryReceiptComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionHistoryComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  private readonly service = inject(TransactionHistoryService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private searchSubscription?: Subscription;
  private detailSubscription?: Subscription;
  private denominationSubscription?: Subscription;
  private receiptSubscription?: Subscription;
  private reportSubscription?: Subscription;
  private printTimer?: ReturnType<typeof setTimeout>;

  readonly filtersForm = this.formBuilder.group(
    {
      fromDate: this.formBuilder.control<Date | null>(null),
      toDate: this.formBuilder.control<Date | null>(null),
      tellerId: this.formBuilder.control<number | null>(null),
      currencyCode: this.formBuilder.control('', { nonNullable: true }),
      status: this.formBuilder.control('', { nonNullable: true }),
      type: this.formBuilder.control('', { nonNullable: true }),
      operation: this.formBuilder.control('', { nonNullable: true }),
      concept: this.formBuilder.control('', { nonNullable: true }),
      reference: this.formBuilder.control('', { nonNullable: true, validators: [Validators.maxLength(200)] })
    },
    { validators: dateRangeValidator }
  );
  readonly displayedColumns = [
    'transactionDate',
    'operation',
    'inflow',
    'outflow',
    'currencyCode',
    'concept',
    'status',
    'reference',
    'teller',
    'actions'
  ];
  readonly denominationColumns = [
    'currency',
    'type',
    'denomination',
    'quantity',
    'amount'
  ];
  readonly reportColumns = [
    'transactionDate',
    'operation',
    'inflow',
    'outflow',
    'currencyCode',
    'concept',
    'status',
    'reference'
  ];
  readonly pageSizeOptions = [
    10,
    25,
    50,
    100
  ];

  context?: TransactionHistoryContext;
  items: TransactionHistoryItem[] = [];
  totals: TransactionHistoryTotals[] = [];
  detail?: TransactionHistoryDetail;
  denominations?: TransactionHistoryDenominations;
  /** Printable receipt of the selected record; set only while that receipt is being printed. */
  receiptDocument?: ReceiptDocument;
  report?: TransactionHistoryReport;
  printMode?: 'receipt' | 'report';
  totalFilteredRecords = 0;
  pageIndex = 0;
  pageSize = 25;
  sort: TransactionHistorySort = 'transactionDate';
  order: 'ASC' | 'DESC' = 'DESC';
  contextLoading = false;
  searchLoading = false;
  detailLoading = false;
  denominationLoading = false;
  receiptLoading = false;
  reportLoading = false;
  contextError = '';
  searchError = '';
  detailError = '';
  denominationError = '';
  receiptError = '';
  reportError = '';
  hasSearched = false;

  constructor() {
    // Printing or cancelling the browser dialog ends print mode, so a later print never reuses a stale document.
    fromEvent(window, 'afterprint')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.endPrint());
    this.destroyRef.onDestroy(() => this.clearPrintTimer());
  }

  ngOnInit(): void {
    this.applyRouteScope();
    this.loadContext();
    this.search();
  }

  /**
   * Seeds the cashier and day from `?cashierId=&date=` so a link from the Base Teller workspace opens this cashier's
   * history for that business date instead of institution-wide history. Malformed values are ignored; the backend still
   * validates the cashier against the caller's scope.
   */
  private applyRouteScope(): void {
    const params = this.route.snapshot.queryParamMap;
    const cashierId = params.get('cashierId');
    const date = this.parseIsoDate(params.get('date'));
    // Ids a number cannot hold exactly are ignored rather than rounded to another cashier's id.
    if (cashierId !== null && /^[1-9]\d*$/.test(cashierId) && Number.isSafeInteger(Number(cashierId))) {
      this.filtersForm.controls.tellerId.setValue(Number(cashierId));
    }
    if (date) {
      this.filtersForm.controls.fromDate.setValue(date);
      this.filtersForm.controls.toDate.setValue(date);
    }
  }

  private parseIsoDate(value: string | null): Date | null {
    const match = value === null ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      return null;
    }
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    // Reject overflowed dates such as 2026-02-31.
    return date.getFullYear() === Number(match[1]) &&
      date.getMonth() === Number(match[2]) - 1 &&
      date.getDate() === Number(match[3])
      ? date
      : null;
  }

  loadContext(): void {
    this.contextLoading = true;
    this.contextError = '';
    this.service
      .getContext()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.contextLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (context) => (this.context = context),
        error: () => (this.contextError = 'transactionHistory.errors.context')
      });
  }

  applyFilters(): void {
    this.filtersForm.markAllAsTouched();
    if (this.filtersForm.invalid) {
      return;
    }
    this.pageIndex = 0;
    this.search();
  }

  clearFilters(): void {
    this.filtersForm.reset({
      fromDate: null,
      toDate: null,
      tellerId: null,
      currencyCode: '',
      status: '',
      type: '',
      operation: '',
      concept: '',
      reference: ''
    });
    this.pageIndex = 0;
    this.sort = 'transactionDate';
    this.order = 'DESC';
    this.search();
  }

  search(): void {
    this.searchSubscription?.unsubscribe();
    this.searchLoading = true;
    this.searchError = '';
    this.searchSubscription = this.service
      .search(this.activeFilters(true))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.searchLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (result) => {
          this.items = result.items ?? [];
          this.totalFilteredRecords = result.totalFilteredRecords ?? 0;
          this.totals = result.totalsByCurrency ?? [];
          this.hasSearched = true;
        },
        error: () => {
          this.items = [];
          this.totals = [];
          this.totalFilteredRecords = 0;
          this.hasSearched = true;
          this.searchError = 'transactionHistory.errors.search';
        }
      });
  }

  changePage(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.search();
  }

  changeSort(event: Sort): void {
    if (!event.active || !event.direction) {
      this.sort = 'transactionDate';
      this.order = 'DESC';
    } else {
      this.sort = event.active as TransactionHistorySort;
      this.order = event.direction === 'asc' ? 'ASC' : 'DESC';
    }
    this.pageIndex = 0;
    this.search();
  }

  openDetail(item: TransactionHistoryItem): void {
    this.detailSubscription?.unsubscribe();
    this.denominationSubscription?.unsubscribe();
    this.cancelReceipt();
    this.detailLoading = true;
    this.detailError = '';
    this.detail = undefined;
    this.denominations = undefined;
    this.denominationError = '';
    this.receiptError = '';
    this.detailSubscription = this.service
      .getDetail(item.historyId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.detailLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (detail) => (this.detail = detail),
        error: () => (this.detailError = 'transactionHistory.errors.detail')
      });
  }

  loadDenominations(): void {
    if (!this.detail) {
      return;
    }
    const historyId = this.detail.historyId;
    this.denominationSubscription?.unsubscribe();
    this.denominationLoading = true;
    this.denominationError = '';
    this.denominationSubscription = this.service
      .getDenominations(historyId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.denominationLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (denominations) => {
          if (denominations.historyId === historyId && this.detail?.historyId === historyId) {
            this.denominations = denominations;
          }
        },
        error: () => {
          if (this.detail?.historyId === historyId) {
            this.denominationError = 'transactionHistory.errors.denominations';
          }
        }
      });
  }

  /**
   * Retrieves the selected record's original receipt and prints it. Only a receipt for the record still selected, and
   * that passes validation, is ever printed; a pending report print is cancelled so the two never compete.
   */
  reprintReceipt(): void {
    const historyId = this.detail?.historyId;
    if (!historyId || !this.detail?.receiptSupported || this.receiptLoading || this.printMode) {
      return;
    }
    this.cancelReport();
    this.receiptLoading = true;
    this.receiptError = '';
    this.receiptSubscription = this.service
      .getReceipt(historyId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.receiptLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (response) => {
          const detail = this.detail;
          if (detail?.historyId !== historyId) {
            return;
          }
          const result = buildReceiptDocument(response, detail, this.context);
          if ('problem' in result) {
            this.receiptError = receiptProblemKey(result.problem);
            return;
          }
          this.receiptDocument = result.document;
          this.print('receipt');
        },
        error: (error: unknown) => {
          if (this.detail?.historyId === historyId) {
            this.receiptError = receiptErrorKey(error);
          }
        }
      });
  }

  printResults(): void {
    if (this.reportLoading || this.printMode) {
      return;
    }
    this.cancelReceipt();
    this.reportLoading = true;
    this.reportError = '';
    this.reportSubscription = this.service
      .getReport(this.activeFilters(false))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.reportLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (report) => {
          this.report = report;
          this.print('report');
        },
        error: () => (this.reportError = 'transactionHistory.errors.report')
      });
  }

  /** Renders the print-only template synchronously, then opens the dialog unless the job was replaced meanwhile. */
  private print(mode: 'receipt' | 'report'): void {
    this.clearPrintTimer();
    this.printMode = mode;
    this.cdr.detectChanges();
    const historyId = this.receiptDocument?.historyId;
    this.printTimer = setTimeout(() => {
      this.printTimer = undefined;
      const current =
        mode === 'report'
          ? this.printMode === 'report' && !!this.report
          : this.printMode === 'receipt' && !!historyId && this.detail?.historyId === historyId;
      if (current) {
        window.print();
      }
    });
  }

  private endPrint(): void {
    this.clearPrintTimer();
    this.printMode = undefined;
    this.receiptDocument = undefined;
    this.report = undefined;
    this.cdr.markForCheck();
  }

  private cancelReceipt(): void {
    this.receiptSubscription?.unsubscribe();
    if (this.printMode === 'receipt' || this.receiptDocument) {
      this.endPrint();
    }
  }

  private cancelReport(): void {
    this.reportSubscription?.unsubscribe();
    if (this.printMode === 'report' || this.report) {
      this.endPrint();
    }
  }

  private clearPrintTimer(): void {
    if (this.printTimer !== undefined) {
      clearTimeout(this.printTimer);
      this.printTimer = undefined;
    }
  }

  digitsInfo(decimalPlaces: number | null | undefined): string {
    const places = decimalPlaces ?? 2;
    return `1.${places}-${places}`;
  }

  optionLabel(options: TransactionHistoryOption[] | undefined, code: string): string {
    return options?.find((option) => option.code === code)?.label ?? code;
  }

  tellerLabel(id: number | null): string {
    const teller = this.context?.tellers.find((candidate) => candidate.id === id);
    return teller ? `${teller.code} - ${teller.name}` : '';
  }

  denominationCurrencies(kind: 'operation' | 'change'): string[] {
    return [
      ...new Set(this.denominationLines(kind).map((line) => line.currencyCode))
    ];
  }

  denominationLines(kind: 'operation' | 'change', currencyCode?: string): TransactionHistoryDenominationLine[] {
    const lines =
      kind === 'operation'
        ? (this.denominations?.operationDenominations ?? [])
        : (this.denominations?.changeDenominations ?? []);
    return currencyCode ? lines.filter((line) => line.currencyCode === currencyCode) : lines;
  }

  private activeFilters(paged: boolean): TransactionHistoryFilters {
    const value = this.filtersForm.getRawValue();
    return {
      fromDate: this.formatDate(value.fromDate),
      toDate: this.formatDate(value.toDate),
      tellerId: value.tellerId ?? undefined,
      currencyCode: value.currencyCode || undefined,
      status: value.status || undefined,
      type: value.type || undefined,
      operation: value.operation || undefined,
      concept: value.concept || undefined,
      reference: value.reference.trim() || undefined,
      offset: paged ? this.pageIndex * this.pageSize : undefined,
      limit: paged ? this.pageSize : undefined,
      sort: this.sort,
      order: this.order
    };
  }

  private formatDate(value: Date | null): string | undefined {
    if (!value) {
      return undefined;
    }
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
