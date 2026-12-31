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
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  viewChild,
  ChangeDetectorRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, EMPTY, Observable, combineLatest, of, throwError } from 'rxjs';
import { catchError, finalize, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatSort, MatSortHeader, Sort } from '@angular/material/sort';
import { CurrencyPipe } from '@angular/common';
import {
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
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';
import { SavingsAccountTransaction } from 'app/savings/models/savings-account-transaction.model';
import {
  ACCRUAL_TRANSACTION_TYPE_ID,
  SAVINGS_TRANSACTION_TYPES,
  SavingsEntryType,
  SavingsTransactionsPage,
  SavingsTransactionsSearch
} from 'app/savings/models/savings-transactions-search.model';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientChargeWithdrawals } from '../transactions/client-charge-withdrawals';
import { UndoTransactionDialogComponent } from '../custom-dialogs/undo-transaction-dialog/undo-transaction-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { Currency } from 'app/shared/models/general.model';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatChipRemove, MatChipRow, MatChipSet } from '@angular/material/chips';
import { MatMenuTrigger, MatMenu, MatMenuItem } from '@angular/material/menu';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { TranslateService } from '@ngx-translate/core';
import { PageLoaderComponent } from 'app/shared/page-loader/page-loader.component';
import { LoansService } from 'app/loans/loans.service';
import { canUndoLoanAccountTransfer } from 'app/loans/loans-view/loan-transaction-adjust.helper';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { environment } from '../../../../environments/environment';
import { BalanceChartComponent } from './balance-chart/balance-chart.component';
import { TransactionPanelComponent } from './transaction-panel/transaction-panel.component';
import { DayBalance, StatementRow, buildStatement, dailyBalances } from './statement';

/** Fineract returns at most 100 transactions per page, so a larger size would leave some out. */
const PAGE_SIZE_OPTIONS = [
  50,
  100
];

const ISO_DATE = 'yyyy-MM-dd';

/** Total of the whole account, whatever the filters are. */
interface AccountTotal {
  labelKey: string;
  amount: number;
}

/** A filter that is on, with the query parameter that turns it off. */
interface AppliedFilter {
  param: 'fromDate' | 'toDate' | 'fromAmount' | 'toAmount' | 'type';
  labelKey: string;
}

const APPLIED_FILTERS: AppliedFilter[] = [
  { param: 'fromDate', labelKey: 'labels.inputs.From Date' },
  { param: 'toDate', labelKey: 'labels.inputs.To Date' },
  { param: 'fromAmount', labelKey: 'labels.inputs.Minimum Amount' },
  { param: 'toAmount', labelKey: 'labels.inputs.Maximum Amount' },
  { param: 'type', labelKey: 'labels.inputs.Transaction Type' }
];

/** Icon per transaction type id. Other types get one from what they do to the balance. */
const TYPE_ICONS: Record<number, string> = {
  3: 'percent',
  4: 'receipt',
  5: 'receipt',
  6: 'receipt',
  7: 'receipt',
  20: 'lock',
  21: 'lock-open'
};

/** What the URL says the tab shows: the page and filters to request, and the two checkboxes. */
interface TransactionsView {
  search: SavingsTransactionsSearch;
  hideReversed: boolean;
  hideAccruals: boolean;
}

/** Refuses a minimum amount above the maximum amount. */
function amountRangeValidator(group: AbstractControl): ValidationErrors | null {
  const { fromAmount, toAmount } = group.value;
  return fromAmount != null && toAmount != null && fromAmount > toAmount ? { amountRange: true } : null;
}

/** Fineract's account type id for loan accounts (`accountType.loan`). */
const LOAN_ACCOUNT_TYPE_ID = 1;

/** Fields of an account transfer (`GET /accounttransfers/{id}`) used to decide on undo. */
export interface UndoTransferDetails {
  id?: number;
  fromAccountType?: { id?: number; code?: string } | null;
  fromAccount?: { id?: number } | null;
}

/** Fields of a loan transaction (`GET /loans/{id}?associations=transactions`) used to decide on undo. */
export interface UndoTransferLoanTransaction {
  id?: number;
  type?: { disbursement?: boolean; code?: string } | null;
  transfer?: { id?: number | null; reversed?: boolean } | null;
  manuallyReversed?: boolean;
  reversed?: boolean;
}

/**
 * Transactions Tab Component.
 */
@Component({
  selector: 'mifosx-transactions-tab',
  templateUrl: './transactions-tab.component.html',
  styleUrls: ['./transactions-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    MatIconButton,
    MatMenuTrigger,
    MatIcon,
    MatMenu,
    MatMenuItem,
    FaIconComponent,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    MatProgressBar,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatChipSet,
    MatChipRow,
    MatChipRemove,
    BalanceChartComponent,
    TransactionPanelComponent,
    DateFormatPipe,
    CurrencyPipe,
    PageLoaderComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionsTabComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private savingsService = inject(SavingsService);
  private settingsService = inject(SettingsService);
  private dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private accountTransfersService = inject(AccountTransfersService);
  private loansService = inject(LoansService);
  private authenticationService = inject(AuthenticationService);
  private translateService = inject(TranslateService);
  private pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private injector = inject(Injector);

  /** Savings Account Status */
  status: any;
  /** Currency */
  currency: Currency | null = null;
  /** Transactions of the current page, as sent by the server. */
  transactionsData: SavingsAccountTransaction[] = [];
  /** Transactions of the current page that are shown. */
  transactions: SavingsAccountTransaction[] = [];
  /** Number of transactions that match the filters, in all pages. */
  totalTransactions = 0;
  hideAccrualsParam = new FormControl(false);
  hideReversedParam = new FormControl(false);
  /** Filters that are applied with the Search button. */
  filterForm = new FormGroup(
    {
      fromDate: new FormControl<Date | null>(null),
      toDate: new FormControl<Date | null>(null),
      fromAmount: new FormControl<number | null>(null, Validators.min(0)),
      toAmount: new FormControl<number | null>(null, Validators.min(0)),
      type: new FormControl<number | null>(null),
      entryType: new FormControl<SavingsEntryType | null>(null)
    },
    { validators: amountRangeValidator }
  );
  readonly transactionTypes = SAVINGS_TRANSACTION_TYPES;
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  /** Columns of the transactions, and of the headings of their months. */
  readonly displayedColumns: string[] = [
    'date',
    'transactionType',
    'amount',
    'balance',
    'actions'
  ];
  readonly monthColumns: string[] = [
    'month',
    'monthTotals',
    'monthBalance',
    'monthEnd'
  ];
  /** Transactions that are shown, under their months. */
  rows: StatementRow[] = [];
  /** Balance per day for the chart. Empty when the transactions do not tell how the balance moved. */
  days: DayBalance[] = [];
  accountTotals: AccountTotal[] = [];
  filtersOpen = false;
  private readonly panel = viewChild(TransactionPanelComponent);
  /** Transaction whose details are shown beside the statement. */
  selectedId: number | null = null;

  /** Page and filters of the current request, read from the URL. */
  search: SavingsTransactionsSearch = { pageIndex: 0, pageSize: PAGE_SIZE_OPTIONS[0], sortOrder: 'desc' };

  accountId: string;
  /** True while a page of transactions is requested. */
  isSearching = false;
  loadFailed = false;
  /** True while an undo is running. */
  isLoading = false;
  private readonly retry$ = new BehaviorSubject<void>(undefined);

  /**
   * Whether Undo Account Transfer is allowed, per transfer id, for deposits that
   * came in through a transfer. Filled when a row menu is opened.
   */
  private undoTransferAllowed = new Map<string, boolean>();
  /** Transfer ids whose check is still running. */
  private undoTransferChecks = new Set<string>();
  /** Loan transactions per loan id, so a loan is fetched once for all its transfers. */
  private loanTransactions = new Map<string, Observable<UndoTransferLoanTransaction[]>>();

  /** Withdrawals that paid a client charge, which are undone from the charge. */
  readonly chargeWithdrawals = new ClientChargeWithdrawals();

  /**
   * Retrieves savings account data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.parent.parent.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { savingsAccountData: any }) => {
        const accountId = String(data.savingsAccountData.id);
        if (accountId !== this.accountId) {
          // Nothing of the other account may be shown or selected until the new transactions arrive.
          this.selectedId = null;
          this.clearTransactions();
        }
        this.accountId = accountId;
        this.status = data.savingsAccountData.status.value;
        this.currency = data.savingsAccountData.currency || null;
        this.accountTotals = this.readTotals(data.savingsAccountData.summary);
        this.chargeWithdrawals.setClient(data.savingsAccountData.clientId);
      });
  }

  ngOnInit() {
    // The URL holds the page and the filters, so they survive a refresh and the browser's Back button.
    combineLatest([
      this.route.queryParamMap,
      // The router reuses this component for another account. The constructor has already read its id.
      this.route.parent.parent.data,
      this.retry$
    ])
      .pipe(
        // switchMap drops the answer to an older request when the filters change again before it arrives.
        switchMap(([params]) => this.loadPage(this.readView(params))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  /** True when a filter leaves transactions out, so an empty list does not mean an empty account. */
  get hasFilters(): boolean {
    const { fromDate, toDate, fromAmount, toAmount, types, entryType } = this.search;
    return !!(fromDate || toDate || fromAmount != null || toAmount != null || types?.length || entryType);
  }

  /** The transaction whose details are shown. Null when a filter or another page took it off the list. */
  get selected(): SavingsAccountTransaction | null {
    return this.transactions.find(({ id }) => id === this.selectedId) ?? null;
  }

  /** The filters of the panel that are on. The entry type is left out, as its buttons are always visible. */
  get appliedFilters(): AppliedFilter[] {
    const { fromDate, toDate, fromAmount, toAmount, types } = this.search;
    const isOn = {
      fromDate: !!fromDate,
      toDate: !!toDate,
      fromAmount: fromAmount != null,
      toAmount: toAmount != null,
      type: types?.length === 1
    };
    return APPLIED_FILTERS.filter(({ param }) => isOn[param]);
  }

  /** Label of the transaction type that is filtered on. */
  get appliedType(): string {
    return SAVINGS_TRANSACTION_TYPES.find(({ id }) => id === this.search.types?.[0])?.label ?? '';
  }

  removeFilter(filter: AppliedFilter): void {
    this.updateUrl({ [filter.param]: null, page: null });
  }

  /** Shows money in, money out or both, together with the filters that were filled in. */
  setEntryType(entryType: SavingsEntryType | null): void {
    this.filterForm.controls.entryType.setValue(entryType);
    if (this.filterForm.valid) {
      this.applyFilters();
    } else {
      this.updateUrl({ entryType, page: null });
    }
  }

  select(transaction: SavingsAccountTransaction): void {
    this.selectedId = transaction.id;
    this.checkUndo(transaction);
    // Not done by the panel itself, which also comes back when a filter that hid the transaction is removed.
    afterNextRender(() => this.panel()?.focus(), { injector: this.injector });
  }

  /** Selects the transaction picked on the chart and brings its row into view. */
  selectFromChart(id: number, table: HTMLElement): void {
    const transaction = this.transactions.find((shown) => shown.id === id);
    if (transaction) {
      this.select(transaction);
      table.querySelector(`[data-transaction="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  /** Closes the details and goes back to the row they were opened from. */
  closeDetails(table: HTMLElement): void {
    const row = table.querySelector<HTMLElement>(`[data-transaction="${this.selectedId}"]`);
    this.selectedId = null;
    afterNextRender(() => row?.focus(), { injector: this.injector });
  }

  icon({ transaction, flow }: { transaction: SavingsAccountTransaction; flow: 'in' | 'out' | 'none' }): string {
    if (transaction.transfer) {
      return 'exchange-alt';
    }
    const byFlow = { in: 'arrow-down', out: 'arrow-up', none: 'circle' };
    return TYPE_ICONS[transaction.transactionType.id] ?? byFlow[flow];
  }

  /** Keeps the rows, and the focus on them, when the external ids are added. */
  trackRow = (_: number, row: StatementRow): number | string =>
    row.kind === 'month' ? row.date.toDateString() : row.transaction.id;

  isMonth = (_: number, row: StatementRow): boolean => row.kind === 'month';
  isTransaction = (_: number, row: StatementRow): boolean => row.kind === 'transaction';

  applyFilters(): void {
    if (this.filterForm.invalid) {
      return;
    }
    const { fromDate, toDate, fromAmount, toAmount, type, entryType } = this.filterForm.value;
    this.updateUrl({
      fromDate: fromDate ? this.dateUtils.formatDate(fromDate, ISO_DATE) : null,
      toDate: toDate ? this.dateUtils.formatDate(toDate, ISO_DATE) : null,
      fromAmount: fromAmount ?? null,
      toAmount: toAmount ?? null,
      type: type ?? null,
      entryType: entryType ?? null,
      page: null,
      ...(type === ACCRUAL_TRANSACTION_TYPE_ID ? { hideAccruals: null } : {})
    });
  }

  resetFilters(): void {
    this.filterForm.reset();
    this.applyFilters();
  }

  changePage(event: PageEvent): void {
    // Another page size moves the rows between pages, so start again from the first one.
    const page = event.pageSize === this.search.pageSize ? event.pageIndex : 0;
    this.updateUrl({
      page: page || null,
      pageSize: event.pageSize === PAGE_SIZE_OPTIONS[0] ? null : event.pageSize
    });
  }

  changeSort(sort: Sort): void {
    this.updateUrl({ sort: sort.direction === 'asc' ? 'asc' : null, page: null });
  }

  retry(): void {
    this.retry$.next();
  }

  private updateUrl(queryParams: Params): void {
    this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge' });
  }

  /** Reads the page and the filters from the URL, ignoring values that Fineract would refuse. */
  private readView(params: ParamMap): TransactionsView {
    const date = (name: string) => {
      const value = params.get(name) ?? '';
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(this.dateUtils.parseDate(value).getTime()) ? value : undefined;
    };
    const amount = (name: string) => {
      const value = params.get(name);
      const parsed = Number(value);
      return value && Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
    };
    const page = Number(params.get('page'));
    const pageSize = Number(params.get('pageSize'));
    const entryType = params.get('entryType');
    const type = SAVINGS_TRANSACTION_TYPES.find((option) => option.id === Number(params.get('type')))?.id;
    // The Accrual type and Hide Accruals exclude each other, so only one of them applies.
    const hideAccruals = params.get('hideAccruals') === 'true' && type !== ACCRUAL_TRANSACTION_TYPE_ID;

    let types: number[] | undefined;
    if (type) {
      types = [type];
    } else if (hideAccruals) {
      types = SAVINGS_TRANSACTION_TYPES.map((option) => option.id).filter((id) => id !== ACCRUAL_TRANSACTION_TYPE_ID);
    }
    return {
      search: {
        pageIndex: Number.isInteger(page) && page > 0 ? page : 0,
        pageSize: PAGE_SIZE_OPTIONS.includes(pageSize) ? pageSize : PAGE_SIZE_OPTIONS[0],
        sortOrder: params.get('sort') === 'asc' ? 'asc' : 'desc',
        fromDate: date('fromDate'),
        toDate: date('toDate'),
        fromAmount: amount('fromAmount'),
        toAmount: amount('toAmount'),
        types,
        entryType: entryType === 'credit' || entryType === 'debit' ? entryType : undefined
      },
      hideReversed: params.get('hideReversed') === 'true',
      hideAccruals
    };
  }

  /** Shows the filters of the URL in the form and loads their page of transactions. */
  private loadPage({ search, hideReversed, hideAccruals }: TransactionsView): Observable<unknown> {
    this.search = search;
    this.hideReversedParam.setValue(hideReversed);
    this.hideAccrualsParam.setValue(hideAccruals);
    this.filterForm.setValue({
      fromDate: search.fromDate ? this.dateUtils.parseDate(search.fromDate) : null,
      toDate: search.toDate ? this.dateUtils.parseDate(search.toDate) : null,
      fromAmount: search.fromAmount ?? null,
      toAmount: search.toAmount ?? null,
      type: search.types?.length === 1 ? search.types[0] : null,
      entryType: search.entryType ?? null
    });
    this.isSearching = true;
    this.loadFailed = false;
    this.cdr.markForCheck();

    return this.savingsService.searchSavingsTransactions(this.accountId, search).pipe(
      switchMap((page) => this.showPage(page)),
      catchError(() => {
        // ErrorHandlerInterceptor already alerts the user. Do not leave rows that do not match the filters.
        this.clearTransactions();
        this.isSearching = false;
        this.loadFailed = true;
        this.cdr.markForCheck();
        return EMPTY;
      })
    );
  }

  /** Shows the page, then adds the external ids, which the search does not return. */
  private showPage(page: SavingsTransactionsPage): Observable<unknown> {
    this.isSearching = false;
    this.totalTransactions = page.total;
    this.transactionsData = page.content;
    this.chargeWithdrawals.reset();
    this.filterReversed();
    if (this.selected) {
      // The details stay open, so what they offer to undo has to be checked again.
      this.checkUndo(this.selected);
    }
    this.cdr.markForCheck();

    if (!page.content.length) {
      if (page.total > 0) {
        // The URL asks for a page after the last one, e.g. an old link or the only row of the last page is gone.
        this.updateUrl({ page: Math.ceil(page.total / this.search.pageSize) - 1 || null });
      }
      return EMPTY;
    }
    const transactionIds = page.content.map((transaction) => transaction.id);
    return this.savingsService.getSavingsTransactionExternalIds(this.accountId, transactionIds).pipe(
      tap((externalIds) => {
        this.transactionsData = this.transactionsData.map((transaction) => ({
          ...transaction,
          externalId: externalIds.get(transaction.id)
        }));
        this.filterReversed();
        this.cdr.markForCheck();
      }),
      // The external id column stays empty.
      catchError(() => EMPTY)
    );
  }

  private clearTransactions(): void {
    this.transactionsData = [];
    this.totalTransactions = 0;
    this.filterReversed();
  }

  /** The search has no filter for reversed transactions, so they are hidden from the page that was loaded. */
  private filterReversed(): void {
    this.transactions = this.hideReversedParam.value
      ? this.transactionsData.filter((transaction) => !transaction.reversed)
      : this.transactionsData;

    const { pageIndex, pageSize, sortOrder, fromAmount, toAmount, types, entryType } = this.search;
    // Dates still leave a whole stretch of transactions. The other filters leave gaps in the balance.
    const isFiltered = fromAmount != null || toAmount != null || types?.length === 1 || !!entryType;
    const options = {
      sortOrder,
      continuesBefore: pageIndex > 0,
      continuesAfter: (pageIndex + 1) * pageSize < this.totalTransactions,
      isFiltered
    };
    this.rows = buildStatement(this.transactions, options);
    this.days = isFiltered ? [] : dailyBalances(this.transactionsData, options);
  }

  private readTotals(summary: Record<string, number | undefined> | undefined): AccountTotal[] {
    const sum = (...names: string[]) => names.reduce((total, name) => total + (summary?.[name] ?? 0), 0);
    const totals = [
      { labelKey: 'labels.inputs.Total Deposits', amount: sum('totalDeposits') },
      { labelKey: 'labels.inputs.Total Withdrawals', amount: sum('totalWithdrawals') },
      { labelKey: 'labels.inputs.Interest Posted', amount: sum('totalInterestPosted') },
      {
        labelKey: 'labels.inputs.Charges',
        amount: sum('totalWithdrawalFees', 'totalAnnualFees', 'totalFeeCharge', 'totalPenaltyCharge')
      }
    ];
    return totals.filter(({ amount }) => amount !== 0);
  }

  /**
   * Checks transaction status.
   */
  checkStatus() {
    if (
      this.status === 'Active' ||
      this.status === 'Closed' ||
      this.status === 'Transfer in progress' ||
      this.status === 'Transfer on hold' ||
      this.status === 'Premature Closed' ||
      this.status === 'Matured'
    ) {
      return true;
    }
    return false;
  }

  /**
   * Show Transactions Details
   * @param transactionsData Transactions Data
   */
  showTransactions(transactionsData: SavingsAccountTransaction) {
    if (transactionsData.transfer) {
      this.router.navigate([`../transfer-funds/account-transfers/${transactionsData.transfer.id}`], {
        relativeTo: this.route
      });
    } else {
      this.router.navigate(
        [
          transactionsData.id,
          'general'
        ],
        { relativeTo: this.route }
      );
    }
  }

  /**
   * Stops the propagation to view pages.
   * @param $event Mouse Event
   */
  routeEdit($event: MouseEvent) {
    $event.stopPropagation();
  }

  hideAccruals() {
    const hide = this.hideAccrualsParam.value;
    const showsOnlyAccruals = this.search.types?.length === 1 && this.search.types[0] === ACCRUAL_TRANSACTION_TYPE_ID;
    this.updateUrl({
      hideAccruals: hide || null,
      page: null,
      ...(hide && showsOnlyAccruals ? { type: null } : {})
    });
  }

  hideReversed() {
    this.updateUrl({ hideReversed: this.hideReversedParam.value || null });
  }

  undoTransaction(transactionData: SavingsAccountTransaction): void {
    const undoTransactionAccountDialogRef = this.dialog.open(UndoTransactionDialogComponent);
    undoTransactionAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        const locale = this.settingsService.language.code;
        const dateFormat = this.settingsService.dateFormat;
        const data = {
          transactionDate: this.dateUtils.parseDate(transactionData.date),
          transactionAmount: 0,
          dateFormat,
          locale
        };
        this.isLoading = true;
        this.cdr.markForCheck();
        this.savingsService
          .executeSavingsAccountTransactionsCommand(this.accountId, 'undo', data, transactionData.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => {
              this.isLoading = false;
              this.cdr.markForCheck();
            })
          )
          .subscribe({
            next: (response: unknown) => {
              if (this.pendingApproval.handle(response)) {
                return;
              }
              this.reload();
            },
            error: () => {
              // ErrorHandlerInterceptor already alerts the user about the failed
              // request. Handle the rejection here so it does not become an unhandled
              // RxJS error; the finalize operator resets the loading state so retry is possible.
            }
          });
      }
    });
  }

  undoTransfer(transactionData: SavingsAccountTransaction): void {
    const undoAccountTransferDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.undo_account_transfer'),
        dialogContext: this.translateService.instant('labels.dialogContext.undo_account_transfer')
      }
    });
    undoAccountTransferDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        this.isLoading = true;
        this.cdr.markForCheck();
        this.accountTransfersService
          .undoAccountTransfer(transactionData.transfer.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => {
              this.isLoading = false;
              this.cdr.markForCheck();
            })
          )
          .subscribe({
            next: (response: unknown) => {
              if (this.pendingApproval.handle(response)) {
                return;
              }
              this.reload();
            },
            error: () => {
              // ErrorHandlerInterceptor already alerts the user about the failed
              // request. Handle the rejection here so it does not become an unhandled
              // RxJS error; the finalize operator resets the loading state so retry is possible.
            }
          });
      }
    });
  }

  /** True when Undo Transaction is offered. Transfers and payments of a client charge are undone elsewhere. */
  canUndoTransaction(transaction: SavingsAccountTransaction): boolean {
    return (
      !transaction.reversed &&
      !transaction.transfer &&
      !transaction.transactionType.amountHold &&
      !transaction.transactionType.amountRelease &&
      this.chargeWithdrawals.canChange(transaction)
    );
  }

  /** Checks what the row menu needs to know before it offers an undo. */
  checkUndo(transaction: SavingsAccountTransaction): void {
    this.checkUndoTransfer(transaction);
    this.chargeWithdrawals.check(transaction);
  }

  /**
   * True when Undo Account Transfer is offered for the transaction. A deposit made
   * by a transfer may come from a loan disbursed to this savings account, which
   * the backend refuses to undo, so for deposits undo stays hidden until
   * `checkUndoTransfer` has shown that it is allowed.
   * @param transaction Savings account transaction
   */
  canUndoTransfer(transaction: SavingsAccountTransaction): boolean {
    if (transaction?.reversed || transaction?.transfer?.id == null) {
      return false;
    }
    if (!this.isDeposit(transaction)) {
      return true;
    }
    return this.undoTransferAllowed.get(String(transaction.transfer.id)) === true;
  }

  /**
   * Checks, once per transfer, whether a deposit made by a transfer can be undone:
   * when it comes from a loan, the matching loan transaction must allow it (it must
   * not be a disbursement). Undo stays hidden while the check runs and when it finds
   * nothing. A failed check is not stored, so opening the menu again retries it.
   * Nothing is requested when the user cannot undo account transfers anyway.
   * @param transaction Savings account transaction whose row menu was opened
   */
  checkUndoTransfer(transaction: SavingsAccountTransaction): void {
    if (
      !this.hasUndoTransferPermission ||
      transaction?.reversed ||
      transaction?.transfer?.id == null ||
      !this.isDeposit(transaction)
    ) {
      return;
    }
    const transferId = String(transaction.transfer.id);
    if (this.undoTransferAllowed.has(transferId) || this.undoTransferChecks.has(transferId)) {
      return;
    }
    this.undoTransferChecks.add(transferId);
    // Errors are handled here (undo stays hidden) instead of raising the global alert:
    // the user only opened the menu and may not be able to read transfers or loans.
    this.accountTransfersService
      .getViewAccountTransferDetails(transferId, true)
      .pipe(
        switchMap((transfer: UndoTransferDetails) => {
          const fromType = transfer?.fromAccountType;
          const fromLoan = fromType?.id === LOAN_ACCOUNT_TYPE_ID || fromType?.code === 'accountType.loan';
          if (!fromLoan) {
            return of(true);
          }
          if (transfer?.fromAccount?.id == null) {
            return of(false);
          }
          return this.getLoanTransactions(String(transfer.fromAccount.id)).pipe(
            map((transactions: UndoTransferLoanTransaction[]) => {
              const loanSide = transactions.find(
                (loanTransaction: UndoTransferLoanTransaction) => String(loanTransaction?.transfer?.id) === transferId
              );
              return canUndoLoanAccountTransfer(loanSide);
            })
          );
        }),
        finalize(() => this.undoTransferChecks.delete(transferId)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (allowed: boolean) => {
          this.undoTransferAllowed.set(transferId, allowed);
          this.cdr.markForCheck();
        },
        // Not stored: undo stays hidden and the next menu open retries the check.
        error: () => {}
      });
  }

  private getLoanTransactions(loanId: string): Observable<UndoTransferLoanTransaction[]> {
    let transactions = this.loanTransactions.get(loanId);
    if (!transactions) {
      transactions = this.loansService.getLoanAccountResource(loanId, 'transactions', true).pipe(
        map((loan: { transactions?: UndoTransferLoanTransaction[] } | null) => loan?.transactions ?? []),
        catchError((error) => {
          // Let a later menu open retry instead of reusing the failure.
          this.loanTransactions.delete(loanId);
          return throwError(() => error);
        }),
        // refCount cancels a request still in flight once nobody is waiting for it.
        shareReplay({ bufferSize: 1, refCount: true })
      );
      this.loanTransactions.set(loanId, transactions);
    }
    return transactions;
  }

  private isDeposit(transaction: SavingsAccountTransaction): boolean {
    const type = transaction.transactionType;
    return type?.deposit === true || type?.code === 'savingsAccountTransactionType.deposit';
  }

  /** True when the user may undo account transfers (`UNDO_ACCOUNTTRANSFER`). */
  private get hasUndoTransferPermission(): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes('UNDO_ACCOUNTTRANSFER');
  }

  /** Loads the account again. The owner in the URL can be a client, a group or a center. */
  private reload() {
    const url: string = this.router.url;
    const accountsUrl = url.slice(0, url.indexOf('savings-accounts') + 'savings-accounts'.length);
    this.router.navigateByUrl(accountsUrl, { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
  }
}
