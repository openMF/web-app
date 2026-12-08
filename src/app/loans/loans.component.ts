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
  DestroyRef,
  LOCALE_ID,
  OnInit,
  inject
} from '@angular/core';
import { formatCurrency, formatNumber, getCurrencySymbol } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PageLoaderComponent } from '../shared/page-loader/page-loader.component';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatPrefix } from '@angular/material/form-field';
import { CdkDropList, CdkDrag, CdkDragHandle, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';

/** rxjs Imports */
import { EMPTY, Observable, Subject, Subscription, defer, firstValueFrom, from, of } from 'rxjs';
import {
  concatMap,
  reduce,
  debounceTime,
  expand,
  map,
  mergeMap,
  switchMap,
  takeUntil,
  tap,
  toArray,
  last
} from 'rxjs/operators';

/** Translation Imports */
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { LoansService } from './loans.service';
import { AccountNumberComponent } from '../shared/account-number/account-number.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { nameInitials } from 'app/core/utils/name-initials';
import { Dates } from 'app/core/utils/dates';
import { Datatables } from 'app/core/utils/datatables';
import { sanitizeCsvValue } from 'app/core/utils/csv.utils';
import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { addListingIds, validateListingPage } from 'app/core/utils/listing-page';
import { environment } from '../../environments/environment';
import { isSearchTooShort, MIN_SEARCH_LENGTH, searchQuery } from 'app/core/utils/search-text';
import { StatusLabelPipe, statusLabelKey } from 'app/pipes/status-label.pipe';

type Severity = 'active' | 'arrears' | 'pending' | 'closed' | 'rejected' | 'neutral';
type SortDirection = '' | 'asc' | 'desc';

/**
 * A column the list can display. Core columns have bespoke cell markup in the
 * template; standard and datatable columns render a precomputed text cell.
 */
interface ColumnDef {
  /** Stable id, also the persisted token: core key, `std:<key>`, or `dt:<table>:<column>`. */
  id: string;
  /** Translate key for core/standard columns, raw display text for datatable columns. */
  label: string;
  translate: boolean;
  kind: 'core' | 'std' | 'dt';
  /** Minimum grid track width in px; the row scrolls horizontally once mins no longer fit. */
  min: number;
  /** fr share of the leftover space. */
  grow: number;
  /** Render the cell in the monospace numeric style. */
  mono?: boolean;
  /** Display text for standard columns. */
  text?: (loan: any) => string;
  /** Sort key for standard columns; falls back to lowercased text when omitted. */
  raw?: (loan: any) => string | number;
  /** Datatable columns: source table, column, Fineract display type, and code lookups. */
  dtTable?: string;
  dtColumn?: string;
  dtType?: string;
  codeValues?: Map<number, string>;
}

/** One registered loan datatable, reduced to what the column picker needs. */
interface LoanDatatableMeta {
  name: string;
  label: string;
  columns: {
    name: string;
    label: string;
    type: string;
    codeValues?: Map<number, string>;
  }[];
}

/** The kind of control an ad-hoc filter row renders, chosen from the field's ColumnDef. */
type FilterType = 'text' | 'number' | 'date' | 'boolean' | 'select';

/**
 * One user-added filter in the right-hand panel, beyond the three always-on defaults
 * (office, loan product, show-closed). Freshly added with every bound left empty, which
 * is deliberately a no-op match — adding a filter never hides rows until it's configured.
 */
interface ActiveFilter {
  uid: number;
  /** ColumnDef id this filter targets — resolved back via LoansComponent.resolveColumnDef. */
  columnId: string;
  /** Resolved once at add-time so the panel doesn't re-translate on every render. */
  label: string;
  type: FilterType;
  text: string;
  numberMin: number | null;
  numberMax: number | null;
  dateFrom: string | null;
  dateTo: string | null;
  boolValue: '' | 'true' | 'false';
  /** 'select' only: the field's code-lookup values, resolved once at add-time. */
  selectOptions: string[];
  selectValues: Set<string>;
}

const LOAN_SCAN_PAGE_SIZE = 500;
const MAX_PARALLEL_REQUESTS = 6;

/** Page size and safety cap for the bulk datatable reads behind custom-table columns. */
const DATATABLE_PAGE_SIZE = 500;
const DATATABLE_MAX_PAGES = 40;
const DATATABLE_LOAN_BATCH_SIZE = 200;

const COLUMNS_STORAGE_KEY = 'mifosXLoansListColumns';
/** Borrower is never in this list — it's structural, always shown first, not part of the picker. */
const DEFAULT_COLUMN_IDS = [
  'status',
  'accountNo',
  'principal',
  'product'
];

/** 'accrued_interest_all' / 'AccruedInterestAll' → 'Accrued Interest All'. */
function humanizeName(name: string): string {
  return name
    .replace(/_cd_.*$/, '')
    .replace(/[_\s]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

@Component({
  selector: 'mifosx-loans',
  templateUrl: './loans.component.html',
  styleUrls: ['./loans.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    PageLoaderComponent,
    MatSlideToggle,
    MatIcon,
    MatIconButton,
    MatPrefix,
    AccountNumberComponent,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    StatusLabelPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscapeKey()' }
})
export class LoansComponent implements OnInit {
  private loansService = inject(LoansService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private dateUtils = inject(Dates);
  private datatables = inject(Datatables);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService);
  private locale = inject(LOCALE_ID);

  private authentication = inject(AuthenticationService);

  /** A contiguous, validated prefix in native loan ID order, scoped to this session. */
  private allLoans: any[] = [];
  private loanIds = new Set<number>();
  private portfolioTotal: number | null = null;
  private nativeTotal: number | null = null;
  private scope = '';
  private loanRequest?: Subscription;
  private lastPageRequested = false;
  private viewRows: any[] = [];
  private searchPending = false;
  /**
   * The loans on the page before the search text changed. A cancelled search shows them again.
   * Null when the page must load again, for example because a request was in progress.
   */
  private pageBeforeSearch: { loans: any[]; loadError: boolean; scope: string } | null = null;
  private additionalFilterPending = false;
  private exportCancel?: Subject<void>;

  pagedLoans: any[] = [];
  totalRows = 0;
  pageLoading = false;
  loadError = false;
  exporting = false;
  exportError = false;

  pageSize = 50;
  pageSizeOptions = [
    25,
    50,
    100,
    200
  ];
  currentPage = 0;

  filterText = '';
  /** True when the search box has text, but too little to start a search. */
  searchTooShort = false;
  readonly minSearchLength = MIN_SEARCH_LENGTH;
  showClosedAccounts = false;
  sortColumn = '';
  sortDirection: SortDirection = '';

  /** Structural: always shown, always first, never part of the picker or the reorder list. */
  private readonly borrowerColumn: ColumnDef = {
    id: 'borrower',
    label: 'labels.inputs.Borrower',
    translate: true,
    kind: 'core',
    min: 200,
    grow: 2
  };

  /** The four other built-in columns. */
  private readonly coreColumns: ColumnDef[] = [
    { id: 'status', label: 'labels.inputs.Status', translate: true, kind: 'core', min: 125, grow: 1 },
    { id: 'accountNo', label: 'labels.inputs.Loan Account', translate: true, kind: 'core', min: 115, grow: 1 },
    { id: 'principal', label: 'labels.inputs.Principal', translate: true, kind: 'core', min: 110, grow: 1 },
    { id: 'product', label: 'labels.inputs.Loan Product', translate: true, kind: 'core', min: 140, grow: 1.2 }
  ];

  /** Optional loan fields, all derivable from the /loans list response already loaded. */
  private readonly stdColumns: ColumnDef[] = [
    {
      id: 'std:externalId',
      label: 'labels.inputs.External Id',
      translate: true,
      kind: 'std',
      min: 115,
      grow: 1,
      mono: true,
      text: (loan) => this.externalIdText(loan)
    },
    {
      id: 'std:office',
      label: 'labels.inputs.Office',
      translate: true,
      kind: 'std',
      min: 130,
      grow: 1,
      text: (loan) => this.officeNameById.get(loan._officeId) ?? ''
    },
    {
      id: 'std:loanOfficer',
      label: 'labels.inputs.Loan Officer',
      translate: true,
      kind: 'std',
      min: 130,
      grow: 1,
      text: (loan) => loan.loanOfficerName ?? ''
    },
    {
      id: 'std:interestRate',
      label: 'labels.inputs.Interest Rate',
      translate: true,
      kind: 'std',
      min: 95,
      grow: 0.6,
      mono: true,
      raw: (loan) => this.numberOrNaN(loan.annualInterestRate ?? loan.interestRatePerPeriod),
      text: (loan) => this.percentText(loan.annualInterestRate ?? loan.interestRatePerPeriod)
    },
    {
      id: 'std:numberOfRepayments',
      label: 'labels.inputs.Number of Repayments',
      translate: true,
      kind: 'std',
      min: 90,
      grow: 0.6,
      mono: true,
      raw: (loan) => this.numberOrNaN(loan.numberOfRepayments),
      text: (loan) => (loan.numberOfRepayments ?? '') + ''
    },
    {
      id: 'std:disbursedDate',
      label: 'labels.inputs.Disbursement Date',
      translate: true,
      kind: 'std',
      min: 110,
      grow: 0.8,
      mono: true,
      raw: (loan) => this.dateSortKey(loan.timeline?.actualDisbursementDate ?? loan.timeline?.expectedDisbursementDate),
      text: (loan) => this.dateText(loan.timeline?.actualDisbursementDate ?? loan.timeline?.expectedDisbursementDate)
    },
    {
      id: 'std:maturityDate',
      label: 'labels.inputs.Maturity Date',
      translate: true,
      kind: 'std',
      min: 110,
      grow: 0.8,
      mono: true,
      raw: (loan) => this.dateSortKey(loan.timeline?.actualMaturityDate ?? loan.timeline?.expectedMaturityDate),
      text: (loan) => this.dateText(loan.timeline?.actualMaturityDate ?? loan.timeline?.expectedMaturityDate)
    },
    {
      id: 'std:submittedDate',
      label: 'labels.inputs.Submitted On Date',
      translate: true,
      kind: 'std',
      min: 110,
      grow: 0.8,
      mono: true,
      raw: (loan) => this.dateSortKey(loan.timeline?.submittedOnDate),
      text: (loan) => this.dateText(loan.timeline?.submittedOnDate)
    },
    {
      id: 'std:closedDate',
      label: 'labels.inputs.Closed Date',
      translate: true,
      kind: 'std',
      min: 110,
      grow: 0.8,
      mono: true,
      raw: (loan) => this.dateSortKey(loan.timeline?.closedOnDate),
      text: (loan) => this.dateText(loan.timeline?.closedOnDate)
    },
    {
      id: 'std:principalOutstanding',
      label: 'labels.inputs.Principal Outstanding',
      translate: true,
      kind: 'std',
      min: 125,
      grow: 1,
      mono: true,
      raw: (loan) => this.numberOrNaN(loan.summary?.principalOutstanding),
      text: (loan) => this.moneyText(loan, loan.summary?.principalOutstanding)
    },
    {
      id: 'std:totalOutstanding',
      label: 'labels.inputs.Total Outstanding',
      translate: true,
      kind: 'std',
      min: 125,
      grow: 1,
      mono: true,
      raw: (loan) => this.numberOrNaN(loan.summary?.totalOutstanding),
      text: (loan) => this.moneyText(loan, loan.summary?.totalOutstanding)
    },
    {
      id: 'std:totalOverdue',
      label: 'labels.inputs.Total Overdue',
      translate: true,
      kind: 'std',
      min: 125,
      grow: 1,
      mono: true,
      raw: (loan) => this.numberOrNaN(loan.summary?.totalOverdue),
      text: (loan) => this.moneyText(loan, loan.summary?.totalOverdue)
    },
    {
      id: 'std:inArrears',
      label: 'labels.inputs.In Arrears',
      translate: true,
      kind: 'std',
      min: 85,
      grow: 0.5,
      raw: (loan) => (loan.inArrears ? 1 : 0),
      text: (loan) => this.yesNoText(!!loan.inArrears)
    },
    {
      id: 'std:currency',
      label: 'labels.inputs.Currency',
      translate: true,
      kind: 'std',
      min: 80,
      grow: 0.5,
      mono: true,
      text: (loan) => loan.currency?.code ?? ''
    }
  ];

  /** Ids of the non-borrower columns the user has enabled, in display order; persisted in localStorage. */
  private visibleColumnIds: string[] = [...DEFAULT_COLUMN_IDS];

  /** Ordered columns currently rendered; rebuilt whenever the selection or table metadata changes. */
  visibleColumns: ColumnDef[] = [];
  /** Grid track template shared by the header and every row. */
  gridTemplate = '';
  /** Sum of column minimums — rows narrower than this scroll horizontally instead of collapsing. */
  gridMinWidth = 0;

  columnsPanelOpen = false;

  /** Datatables registered against m_loan; null until first needed (panel open or saved dt column). */
  dtTables: LoanDatatableMeta[] | null = null;
  dtTablesLoading = false;
  dtTablesError = false;

  private pageDatatableRows = new Map<string, Map<number, any>>();
  private pageDatatableRequests = new Subscription();
  private pageDatatableKey = '';
  private datatableRequests = new Map<string, Subscription>();
  pageDatatableLoading = new Set<string>();
  pageDatatableFailed = new Set<string>();

  /** Bulk-loaded datatable rows, keyed table → loan id → row. */
  private dtRows = new Map<string, Map<number, any>>();
  /** Tables currently streaming in. */
  dtLoading = new Set<string>();
  /** Tables whose bulk load failed; re-enabling one of their columns retries. */
  dtFailed = new Set<string>();

  /** Flat office list for the office filter (populated once, independent of loan loading). */
  offices: any[] = [];
  selectedOfficeId: number | null = null;
  private officeNameById = new Map<number, string>();

  /** Basic loan product list for the product filter (populated once, independent of loan loading). */
  loanProducts: any[] = [];
  selectedLoanProductId: number | null = null;

  /** User-added filters beyond the three defaults above, shown in the right-hand panel. */
  activeFilters: ActiveFilter[] = [];
  addFilterMenuOpen = false;
  addFilterSearch = '';
  private nextFilterUid = 1;

  private searchInput$ = new Subject<string>();
  /** Debounces active-filter edits (typed text, typed numbers) into one re-filter, like search. */
  private filterUpdate$ = new Subject<void>();

  constructor() {
    this.searchInput$.pipe(debounceTime(200), takeUntilDestroyed(this.destroyRef)).subscribe((text) => {
      if (!this.searchPending) return;
      this.searchPending = false;
      this.filterText = text;
      this.currentPage = 0;
      this.refreshLoans();
    });
    this.filterUpdate$.pipe(debounceTime(200), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.additionalFilterPending) return;
      this.currentPage = 0;
      this.refreshLoans();
    });
  }

  ngOnInit() {
    this.visibleColumnIds = this.restoreColumns();
    this.rebuildVisibleColumns();
    // A different language can need more (or less) room for the same header label.
    this.translateService.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.rebuildVisibleColumns();
      this.cdr.markForCheck();
    });
    this.refreshLoans();
    if (this.hasDatatableColumnsSelected()) this.loadDatatableMeta();
    this.loansService
      .getOffices()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (offices) => {
          this.offices = offices ?? [];
          this.officeNameById = new Map(
            this.offices.map((office) => [
              office.id,
              office.name
            ])
          );
          // Office labels are also used by an additional filter or sort.
          if (this.dataColumns().some((col) => col.id === 'std:office')) {
            this.rebuildAllCells();
            this.refreshLoans();
          } else {
            this.cdr.markForCheck();
          }
        },
        error: () => this.cdr.markForCheck()
      });
    this.loansService
      .getLoanProducts()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (loanProducts) => {
          this.loanProducts = loanProducts ?? [];
          this.cdr.markForCheck();
        },
        error: () => this.cdr.markForCheck()
      });
  }

  get hasResults(): boolean {
    return this.pagedLoans.length > 0;
  }

  get dataComplete(): boolean {
    return (
      !this.loadError &&
      !this.searchPending &&
      (this.usesNativePaging
        ? this.nativeTotal !== null
        : this.portfolioComplete && this.queryDatatables.every((table) => this.dtRows.has(table)))
    );
  }

  get hasNextPage(): boolean {
    return this.dataComplete ? this.currentPage < this.totalPages() - 1 : !this.loadError && this.hasResults;
  }

  get canExport(): boolean {
    return (
      this.hasResults &&
      !this.pageLoading &&
      !this.loadError &&
      !this.searchPending &&
      (!this.hasDatatableColumnsSelected() || this.dtTables !== null)
    );
  }

  private get portfolioComplete(): boolean {
    return this.portfolioTotal !== null && this.allLoans.length === this.portfolioTotal;
  }

  private get usesNativePaging(): boolean {
    return this.showClosedAccounts && !this.hasQuery && !this.sortColumn;
  }

  /** True when the user has typed a search text or set a filter. */
  private get hasQuery(): boolean {
    return !!(
      this.filterText ||
      this.selectedOfficeId !== null ||
      this.selectedLoanProductId !== null ||
      this.activeFilters.some((filter) => this.isFilterConfigured(filter))
    );
  }

  /**
   * When MIFOS_PRELOAD_LOANS is false, the list does not load all the loans when the page opens.
   * It loads only after the user types a search text or sets a filter.
   */
  private get waitsForQuery(): boolean {
    return !environment.preloadLoans && !this.hasQuery;
  }

  /** True when the page waits for a search or a filter. The template then shows a hint in place of the list. */
  get awaitingQuery(): boolean {
    return this.waitsForQuery && !this.pageLoading && !this.loadError;
  }

  private get sortPending(): boolean {
    return !!this.sortColumn && !this.portfolioComplete;
  }

  private get visibleDatatables(): string[] {
    return [...new Set(this.visibleColumns.filter((column) => column.kind === 'dt').map((column) => column.dtTable))];
  }

  private get queryDatatables(): string[] {
    return [
      ...new Set(
        this.dataColumns()
          .filter(
            (column) =>
              column.kind === 'dt' &&
              (column.id === this.sortColumn ||
                this.activeFilters.some((filter) => filter.columnId === column.id && this.isFilterConfigured(filter)))
          )
          .map((column) => column.dtTable)
      )
    ];
  }

  private isFilterConfigured(filter: ActiveFilter): boolean {
    return !!(
      filter.text ||
      filter.numberMin !== null ||
      filter.numberMax !== null ||
      filter.dateFrom ||
      filter.dateTo ||
      filter.boolValue ||
      filter.selectValues.size
    );
  }

  /** Panel options for built-in columns: the four core columns, then the optional loan fields. */
  get standardColumnOptions(): ColumnDef[] {
    return [
      ...this.coreColumns,
      ...this.stdColumns
    ];
  }

  /** Non-borrower visible columns in display order — what the panel's reorder list renders. */
  get reorderableColumns(): ColumnDef[] {
    return this.visibleColumns.slice(1);
  }

  onSearchInput(value: string) {
    this.searchTooShort = isSearchTooShort(value);
    const text = searchQuery(value).trim().toLowerCase();
    if (text === this.filterText) {
      if (this.searchPending) this.cancelPendingSearch();
      return;
    }
    let page = this.pageBeforeSearch;
    if (!this.searchPending) {
      page = this.pageLoading ? null : { loans: this.pagedLoans, loadError: this.loadError, scope: this.scope };
    }
    this.searchPending = true;
    this.pauseForQuery();
    this.pageBeforeSearch = page;
    this.searchInput$.next(text);
  }

  /**
   * The search text is back to the current search: show the page as it was, without a new request.
   * If the tenant or the user changed meanwhile, the page loads again.
   */
  private cancelPendingSearch() {
    this.searchPending = false;
    const page = this.pageBeforeSearch;
    this.pageBeforeSearch = null;
    if (page === null || page.scope !== this.listingScope()) {
      this.refreshLoans();
      return;
    }
    this.pagedLoans = page.loans;
    this.loadError = page.loadError;
    this.pageLoading = false;
    this.loadPageDatatables();
    this.cdr.markForCheck();
  }

  clearSearch(searchInput: HTMLInputElement) {
    searchInput.value = '';
    this.onSearchInput('');
  }

  /** Mirrors horizontal scroll between the top sync bar and the real (bottom) scrollbar. */
  private syncingScroll = false;
  syncScroll(source: HTMLElement, target: HTMLElement) {
    if (this.syncingScroll) return;
    this.syncingScroll = true;
    target.scrollLeft = source.scrollLeft;
    this.syncingScroll = false;
  }

  toggleShowClosed() {
    this.showClosedAccounts = !this.showClosedAccounts;
    this.currentPage = 0;
    this.refreshLoans();
  }

  /** Sets the sort column/direction, cycling asc → desc → none on repeated clicks. */
  setSort(column: string) {
    if (this.sortColumn === column) {
      if (this.sortDirection === 'asc') {
        this.sortDirection = 'desc';
      } else if (this.sortDirection === 'desc') {
        this.sortColumn = '';
        this.sortDirection = '';
      } else {
        this.sortDirection = 'asc';
      }
    } else {
      this.sortColumn = column;
      this.sortDirection = 'asc';
    }
    this.currentPage = 0;
    this.refreshLoans();
  }

  goToPage(page: number) {
    const clamped = this.dataComplete ? Math.min(Math.max(page, 0), this.totalPages() - 1) : Math.max(page, 0);
    if (clamped === this.currentPage) return;
    this.currentPage = clamped;
    this.refreshLoans();
  }

  goToLastPage() {
    if (this.dataComplete) this.goToPage(this.totalPages() - 1);
    else this.refreshLoans(true);
  }

  onPageSizeChange(size: number) {
    if (size === this.pageSize) return;
    this.pageSize = size;
    this.currentPage = 0;
    this.refreshLoans();
  }

  onOfficeChange(value: number | null) {
    if (this.selectedOfficeId === value) return;
    this.selectedOfficeId = value;
    this.currentPage = 0;
    this.refreshLoans();
  }

  onLoanProductChange(value: number | null) {
    if (this.selectedLoanProductId === value) return;
    this.selectedLoanProductId = value;
    this.currentPage = 0;
    this.refreshLoans();
  }

  rangeStart(): number {
    return this.totalRows === 0 ? 0 : this.currentPage * this.pageSize + 1;
  }

  rangeEnd(): number {
    return this.currentPage * this.pageSize + this.pagedLoans.length;
  }

  totalPages(): number {
    return this.pageSize > 0 ? Math.max(1, Math.ceil(this.totalRows / this.pageSize)) : 1;
  }

  /* ── Export ───────────────────────────────────────────────── */

  /**
   * Writes every row currently matching the filters (all pages, not just the one on
   * screen) to an .xlsx file, one column per column the user has visible, in the same
   * order and with the same headers shown in the table.
   */
  async exportToXlsx(): Promise<void> {
    if (this.exporting || !this.canExport) return;
    const cancel = new Subject<void>();
    this.exportCancel = cancel;
    this.exporting = true;
    this.exportError = false;
    this.cdr.markForCheck();
    try {
      const columns = [...this.visibleColumns];
      const scope = this.listingScope();
      const useCachedLoans = !this.usesNativePaging && this.portfolioComplete;
      const loans = useCachedLoans
        ? of(this.allLoans)
        : this.fetchLoanPage(0, LOAN_SCAN_PAGE_SIZE).pipe(
            switchMap(({ items, total }) =>
              this.fetchRemainingLoans(items.length, total).pipe(map((remaining) => items.concat(remaining)))
            )
          );
      const datatables = this.visibleDatatables;
      const dataColumns = this.dataColumns();
      const rows = await firstValueFrom(
        loans.pipe(
          switchMap((allLoans) => {
            if (!useCachedLoans) addListingIds(new Set(), allLoans);
            const selected = this.filterAndSort(allLoans.map((loan) => this.decorate({ ...loan }, dataColumns)));
            const ids = selected.map((loan) => loan.id);
            return from(datatables).pipe(
              concatMap((name) => this.fetchMissingDatatableRows(name, ids).pipe(map((table) => ({ name, table })))),
              reduce((tables, { name, table }) => tables.set(name, table), new Map(this.dtRows)),
              map((tables) => {
                for (const loan of selected) this.buildCells(loan, dataColumns, tables);
                return selected;
              })
            );
          }),
          takeUntil(cancel),
          takeUntilDestroyed(this.destroyRef)
        )
      );
      if (this.exportCancel !== cancel || scope !== this.listingScope()) return;
      // Load the spreadsheet engine only when the user requests an export.
      // exceljs is a CommonJS package: the production build gives its exports on `default`.
      const exceljs: any = await import('exceljs');
      const { Workbook } = exceljs.Workbook ? exceljs : exceljs.default;
      if (this.exportCancel !== cancel || this.destroyRef.destroyed) return;
      const workbook = new Workbook();
      const worksheet = workbook.addWorksheet('Loans');
      worksheet.addRow(columns.map((col) => sanitizeCsvValue(this.columnLabel(col))));
      for (const loan of rows) {
        worksheet.addRow(columns.map((col) => sanitizeCsvValue(this.exportCellValue(loan, col))));
      }
      const buffer = await workbook.xlsx.writeBuffer();
      if (this.exportCancel !== cancel || this.destroyRef.destroyed || scope !== this.listingScope()) return;
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.exportFileName();
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 0);
    } catch {
      if (this.exportCancel === cancel && !this.destroyRef.destroyed) this.exportError = true;
    } finally {
      if (this.exportCancel === cancel) this.cancelExport();
    }
  }

  cancelExport() {
    const cancel = this.exportCancel;
    if (!cancel) return;
    this.exportCancel = undefined;
    this.exporting = false;
    cancel.next();
    cancel.complete();
    if (!this.destroyRef.destroyed) this.cdr.markForCheck();
  }

  /** Plain-text value for one cell — mirrors the template's per-column rendering for the four core columns. */
  private exportCellValue(loan: any, col: ColumnDef): string {
    switch (col.id) {
      case 'borrower':
        return loan._borrowerName ?? '';
      case 'status': {
        const statusKey = statusLabelKey('loan', loan.status);
        return statusKey ? this.translateService.instant(statusKey) : '';
      }
      case 'accountNo':
        return loan.accountNo ?? '';
      case 'principal':
        return this.moneyText(loan, loan.principal);
      case 'product':
        return loan.loanProductName ?? '';
      default:
        return loan._cells?.[col.id] ?? '';
    }
  }

  private exportFileName(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    return `Loans_${stamp}.xlsx`;
  }

  /* ── Column configuration ─────────────────────────────────── */

  toggleColumnsPanel() {
    this.columnsPanelOpen = !this.columnsPanelOpen;
    if (this.columnsPanelOpen) {
      this.loadDatatableMeta();
    }
  }

  closeColumnsPanel() {
    this.columnsPanelOpen = false;
  }

  onEscapeKey() {
    if (this.columnsPanelOpen || this.addFilterMenuOpen) {
      this.columnsPanelOpen = false;
      this.addFilterMenuOpen = false;
      this.cdr.markForCheck();
    }
  }

  isColumnVisible(id: string): boolean {
    return this.visibleColumnIds.includes(id);
  }

  toggleColumn(id: string) {
    if (id === 'borrower') return;
    const index = this.visibleColumnIds.indexOf(id);
    if (index >= 0) {
      this.visibleColumnIds.splice(index, 1);
    } else {
      this.visibleColumnIds.push(id);
    }
    this.persistColumns();
    this.onColumnsChanged();
  }

  resetColumns() {
    this.visibleColumnIds = [...DEFAULT_COLUMN_IDS];
    this.persistColumns();
    this.onColumnsChanged();
  }

  /**
   * Reorders visible columns from a drag in the panel's "Visible Columns" list.
   *
   * Reorders only the currently-resolved ids (what was actually on screen to drag) and
   * appends any not-yet-resolved ones (e.g. a datatable column whose metadata is still
   * loading) at the end, so a drag mid-load can't scramble columns the user never saw.
   */
  moveColumn(event: CdkDragDrop<ColumnDef[]>) {
    const visibleIds = this.reorderableColumns.map((col) => col.id);
    moveItemInArray(visibleIds, event.previousIndex, event.currentIndex);
    const pending = this.visibleColumnIds.filter((id) => !visibleIds.includes(id));
    this.visibleColumnIds = [
      ...visibleIds,
      ...pending
    ];
    this.persistColumns();
    this.onColumnsChanged();
  }

  dtColumnId(tableName: string, columnName: string): string {
    return `dt:${tableName}:${columnName}`;
  }

  /** Re-derives visible columns, kicks off any missing datatable loads, and re-renders. */
  private onColumnsChanged() {
    const previousSort = this.sortColumn;
    this.rebuildVisibleColumns();
    this.refreshDataColumns();
    if (previousSort !== this.sortColumn) this.refreshLoans();
  }

  /** Rebuilds visibleColumns by walking visibleColumnIds in order — that order is the display order. */
  private rebuildVisibleColumns() {
    const defs: ColumnDef[] = [this.borrowerColumn];
    for (const id of this.visibleColumnIds) {
      const def = this.resolveColumnDef(id);
      if (def) defs.push(def);
    }
    this.visibleColumns = defs;
    const mins = defs.map((def) => this.effectiveMinWidth(def));
    this.gridTemplate = '4px 36px ' + defs.map((def, i) => `minmax(${mins[i]}px, ${def.grow}fr)`).join(' ');
    // 4px rail + 36px avatar + column minimums + 14px gaps + 32px row padding.
    this.gridMinWidth = 40 + mins.reduce((sum, min) => sum + min, 0) + 14 * (defs.length + 1) + 32;
    if (this.sortColumn && !defs.some((def) => def.id === this.sortColumn)) {
      this.sortColumn = '';
      this.sortDirection = '';
    }
  }

  /**
   * A column's declared `min` is tuned for its value cells; the header label (especially
   * once translated — some languages run notably longer than English) can need more room
   * than that to avoid clipping. Whichever is larger wins.
   */
  private effectiveMinWidth(def: ColumnDef): number {
    const label = def.translate ? this.translateService.instant(def.label) : def.label;
    return Math.max(def.min, this.headerTextMinWidth(label));
  }

  /** Estimated px width of a header label in its bold, uppercase, letter-spaced 10.5px font, plus the sort icon. */
  private headerTextMinWidth(text: string): number {
    return Math.ceil((text || '').length * 8) + 14;
  }

  /** Resolves a persisted column id to its definition; undefined for a stale or not-yet-loaded datatable column. */
  private resolveColumnDef(id: string): ColumnDef | undefined {
    const core = this.coreColumns.find((col) => col.id === id);
    if (core) return core;
    const std = this.stdColumns.find((col) => col.id === id);
    if (std) return std;
    if (!id.startsWith('dt:')) return undefined;
    for (const table of this.dtTables ?? []) {
      const column = table.columns.find((candidate) => this.dtColumnId(table.name, candidate.name) === id);
      if (column) {
        return {
          id,
          label: column.label,
          translate: false,
          kind: 'dt',
          ...this.dtColumnSizing(column.type),
          dtTable: table.name,
          dtColumn: column.name,
          dtType: column.type,
          codeValues: column.codeValues
        };
      }
    }
    return undefined;
  }

  private dtColumnSizing(type: string): { min: number; grow: number; mono?: boolean } {
    switch (type) {
      case 'DATE':
      case 'DATETIME':
        return { min: 110, grow: 0.8, mono: true };
      case 'INTEGER':
      case 'DECIMAL':
        return { min: 100, grow: 0.8, mono: true };
      case 'BOOLEAN':
        return { min: 85, grow: 0.5 };
      default:
        return { min: 130, grow: 1 };
    }
  }

  private hasDatatableColumnsSelected(): boolean {
    return this.visibleColumnIds.some((id) => id.startsWith('dt:'));
  }

  private persistColumns() {
    try {
      localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(this.visibleColumnIds));
    } catch {
      /* Storage full or unavailable — the selection just won't survive a reload. */
    }
  }

  private restoreColumns(): string[] {
    try {
      const saved = JSON.parse(localStorage.getItem(COLUMNS_STORAGE_KEY));
      if (Array.isArray(saved) && saved.length) {
        // Older saved state persisted 'borrower' too, back when it was a removable column.
        return saved.filter((id: any) => typeof id === 'string' && id !== 'borrower');
      }
    } catch {
      /* Corrupt entry — fall through to the defaults. */
    }
    return [...DEFAULT_COLUMN_IDS];
  }

  /* ── Datatable metadata and bulk data ─────────────────────── */

  private loadDatatableMeta() {
    if (this.dtTables !== null || this.dtTablesLoading) return;
    this.dtTablesLoading = true;
    this.dtTablesError = false;
    this.loansService
      .getLoanDataTables()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: any) => {
          this.dtTables = this.parseDatatableMeta(res);
          this.dtTablesLoading = false;
          this.pruneUnknownDtColumns();
          this.onColumnsChanged();
        },
        error: (error) => {
          console.error('Failed to load loan datatables:', error);
          this.dtTablesLoading = false;
          this.dtTablesError = true;
          this.cdr.markForCheck();
        }
      });
  }

  private parseDatatableMeta(res: any): LoanDatatableMeta[] {
    const tables: LoanDatatableMeta[] = [];
    for (const table of res ?? []) {
      const name = table?.registeredTableName;
      if (!name) continue;
      const columns = (table.columnHeaderData ?? [])
        .filter(
          (col: any) => ![
              'id',
              'loan_id',
              'client_id'
            ].includes((col.columnName ?? '').toLowerCase())
        )
        .map((col: any) => ({
          name: col.columnName,
          label: humanizeName(col.columnName ?? ''),
          type: this.datatables.isJson(col.columnDisplayType, col.columnType)
            ? 'JSON'
            : (col.columnDisplayType ?? 'STRING').toUpperCase(),
          codeValues: col.columnValues?.length
            ? new Map<number, string>(
                col.columnValues.map((value: any) => [
                  value.id,
                  value.value
                ])
              )
            : undefined
        }));
      if (columns.length) {
        tables.push({ name, label: humanizeName(name), columns });
      }
    }
    return tables;
  }

  /**
   * Drops saved datatable columns whose table or column no longer exists, and any
   * ad-hoc filter targeting one — an unresolvable filter's raw value always reads
   * as empty, which silently excludes every row once the filter has a value set.
   */
  private pruneUnknownDtColumns() {
    const known = new Set<string>();
    for (const table of this.dtTables ?? []) {
      for (const column of table.columns) {
        known.add(this.dtColumnId(table.name, column.name));
      }
    }
    const filtered = this.visibleColumnIds.filter((id) => !id.startsWith('dt:') || known.has(id));
    if (filtered.length !== this.visibleColumnIds.length) {
      this.visibleColumnIds = filtered;
      this.persistColumns();
    }
    const remainingFilters = this.activeFilters.filter(
      (filter) => !filter.columnId.startsWith('dt:') || known.has(filter.columnId)
    );
    if (remainingFilters.length !== this.activeFilters.length) {
      this.activeFilters = remainingFilters;
    }
  }

  /** Global sort and additional filters need a complete datatable. */
  private ensureDatatableLoaded(tableName: string) {
    if (this.dtRows.has(tableName) || this.dtLoading.has(tableName)) return;
    this.dtLoading.add(tableName);
    this.dtFailed.delete(tableName);
    const request = new Subscription();
    this.datatableRequests.set(tableName, request);
    request.add(
      this.fetchDatatableForLoans(tableName, [...this.loanIds])
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (rows) => {
            this.dtRows.set(tableName, rows);
            this.dtLoading.delete(tableName);
            this.datatableRequests.delete(tableName);
            this.rebuildAllCells();
            this.refreshLoans(this.lastPageRequested);
          },
          error: () => {
            this.dtLoading.delete(tableName);
            this.datatableRequests.delete(tableName);
            this.dtFailed.add(tableName);
            if (this.queryDatatables.includes(tableName)) this.failLoanLoad();
            else this.cdr.markForCheck();
          }
        })
    );
  }

  private fetchMissingDatatableRows(table: string, loanIds: number[], pageRows = this.pageDatatableRows.get(table)) {
    const bulkRows = this.dtRows.get(table);
    const coveredRows = new Map<number, any>();
    const missingIds: number[] = [];
    for (const id of loanIds) {
      if (bulkRows?.has(id)) coveredRows.set(id, bulkRows.get(id));
      else if (pageRows?.has(id)) coveredRows.set(id, pageRows.get(id));
      else missingIds.push(id);
    }
    return this.fetchDatatableForLoans(table, missingIds, coveredRows);
  }

  /** Scope every datatable read to loans already returned by the permission-checked loan listing. */
  private fetchDatatableForLoans(
    table: string,
    loanIds: number[],
    coveredRows = new Map<number, any>()
  ): Observable<Map<number, any>> {
    const batches = Array.from({ length: Math.ceil(loanIds.length / DATATABLE_LOAN_BATCH_SIZE) }, (_, index) =>
      loanIds.slice(index * DATATABLE_LOAN_BATCH_SIZE, (index + 1) * DATATABLE_LOAN_BATCH_SIZE)
    );
    return from(batches).pipe(
      mergeMap((ids) => this.fetchDatatable(table, ids), 2),
      reduce((allRows, rows) => {
        for (const [
          id,
          row
        ] of rows) allRows.set(id, row);
        return allRows;
      }, coveredRows)
    );
  }

  /** Reads bounded datatable pages, preserving the existing last-row-per-loan rule in API order. */
  private fetchDatatable(name: string, loanIds: number[]): Observable<Map<number, any>> {
    return defer(() => {
      if (this.scope !== this.listingScope()) throw new Error('Loan datatable scope changed');
      const table = this.dtTables?.find((candidate) => candidate.name === name);
      if (!table) throw new Error('Unknown loan datatable');
      const columns = [
        'loan_id',
        ...table.columns.map((column) => column.name)
      ];
      const rows = new Map<number, any>();
      const requestedIds = new Set(loanIds);
      let expectedTotal: number | undefined;
      const getPage = (page: number) =>
        this.loansService.queryLoanDatatableRows(name, columns, page, DATATABLE_PAGE_SIZE, loanIds).pipe(
          map((result) => {
            if (this.scope !== this.listingScope()) throw new Error('Loan datatable scope changed');
            const content = result?.content ?? (Array.isArray(result) ? result : null);
            const total = result?.total ?? result?.totalElements;
            const offset = page * DATATABLE_PAGE_SIZE;
            if (total > DATATABLE_MAX_PAGES * DATATABLE_PAGE_SIZE) {
              throw new Error('Datatable result exceeds the page limit');
            }
            if (
              !Array.isArray(content) ||
              content.length > DATATABLE_PAGE_SIZE ||
              (total !== undefined &&
                (!Number.isSafeInteger(total) ||
                  total < 0 ||
                  content.length !== Math.max(0, Math.min(DATATABLE_PAGE_SIZE, total - offset)))) ||
              (expectedTotal !== undefined && total !== expectedTotal)
            ) {
              throw new Error('Invalid datatable page');
            }
            expectedTotal = total;
            for (const row of content) {
              const loanId = Number(row?.loan_id);
              if (!Number.isSafeInteger(loanId) || loanId <= 0 || !requestedIds.has(loanId)) {
                throw new Error('Invalid datatable loan ID');
              }
              rows.set(loanId, row);
            }
            const more = total === undefined ? content.length === DATATABLE_PAGE_SIZE : offset + content.length < total;
            if (more && page + 1 === DATATABLE_MAX_PAGES) throw new Error('Datatable result exceeds the page limit');
            return { page, more };
          })
        );
      return getPage(0).pipe(
        expand(({ page, more }) => (more ? getPage(page + 1) : EMPTY)),
        last(),
        map(() => {
          // A successful lookup also covers IDs with no datatable records.
          for (const id of loanIds) {
            if (!rows.has(id)) rows.set(id, undefined);
          }
          return rows;
        })
      );
    });
  }

  retryPageDatatables() {
    this.pageDatatableKey = '';
    this.loadPageDatatables();
  }

  private loadPageDatatables() {
    const tables = this.visibleDatatables;
    const loanIds = this.pagedLoans.map((loan) => loan.id);
    const key = JSON.stringify([
      tables,
      loanIds
    ]);
    if (key === this.pageDatatableKey) return;
    this.pageDatatableKey = key;
    this.pageDatatableRequests.unsubscribe();
    this.pageDatatableRequests = new Subscription();
    const previousPageRows = this.pageDatatableRows;
    this.pageDatatableRows = new Map();
    this.pageDatatableLoading.clear();
    this.pageDatatableFailed.clear();
    if (!loanIds.length) return;
    const columns = this.dataColumns();
    for (const loan of this.pagedLoans) this.buildCells(loan, columns);

    for (const table of tables) {
      const bulkRows = this.dtRows.get(table);
      if (bulkRows && loanIds.every((id) => bulkRows.has(id))) continue;
      this.pageDatatableLoading.add(table);
      this.pageDatatableRequests.add(
        this.fetchMissingDatatableRows(table, loanIds, previousPageRows.get(table))
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (rows) => {
              this.pageDatatableRows.set(table, rows);
              this.pageDatatableLoading.delete(table);
              const activeColumns = this.dataColumns();
              for (const loan of this.pagedLoans) this.buildCells(loan, activeColumns);
              this.cdr.markForCheck();
            },
            error: () => {
              this.pageDatatableLoading.delete(table);
              this.pageDatatableFailed.add(table);
              this.cdr.markForCheck();
            }
          })
      );
    }
  }

  /* ── Ad-hoc filters (right panel) ─────────────────────────── */

  /** Fields offered by "Add Filter", excluding product/office — those are the default filters above. */
  filterableStandardOptions(search: string): ColumnDef[] {
    const pool = [
      ...this.coreColumns.filter((col) => col.id !== 'product'),
      ...this.stdColumns.filter((col) => col.id !== 'std:office')
    ];
    if (!search) return pool;
    const needle = search.toLowerCase();
    return pool.filter((col) => this.columnLabel(col).toLowerCase().includes(needle));
  }

  filterableDtOptions(table: LoanDatatableMeta, search: string): LoanDatatableMeta['columns'] {
    if (!search) return table.columns;
    const needle = search.toLowerCase();
    if (table.label.toLowerCase().includes(needle)) return table.columns;
    return table.columns.filter((col) => col.label.toLowerCase().includes(needle));
  }

  columnLabel(col: ColumnDef): string {
    return col.translate ? this.translateService.instant(col.label) : col.label;
  }

  isFilterActive(columnId: string): boolean {
    return this.activeFilters.some((filter) => filter.columnId === columnId);
  }

  toggleAddFilterMenu() {
    this.addFilterMenuOpen = !this.addFilterMenuOpen;
    if (this.addFilterMenuOpen) {
      this.addFilterSearch = '';
      this.loadDatatableMeta();
    }
  }

  closeAddFilterMenu() {
    this.addFilterMenuOpen = false;
  }

  /** Adds an empty (no-op) filter row for the given field and opens it for editing. */
  addFilter(columnId: string) {
    if (this.isFilterActive(columnId)) {
      this.closeAddFilterMenu();
      return;
    }
    const def = this.resolveColumnDef(columnId);
    if (!def) return;
    const type = this.filterTypeFor(def);
    this.activeFilters = [
      ...this.activeFilters,
      {
        uid: this.nextFilterUid++,
        columnId,
        label: this.columnLabel(def),
        type,
        text: '',
        numberMin: null,
        numberMax: null,
        dateFrom: null,
        dateTo: null,
        boolValue: '',
        selectOptions: type === 'select' ? Array.from(def.codeValues?.values() ?? []).sort() : [],
        selectValues: new Set<string>()
      }
    ];
    this.closeAddFilterMenu();
    this.refreshDataColumns();
  }

  removeFilter(uid: number) {
    this.activeFilters = this.activeFilters.filter((filter) => filter.uid !== uid);
    this.currentPage = 0;
    this.refreshDataColumns();
    this.refreshLoans();
  }

  clearAllFilters() {
    if (!this.activeFilters.length) return;
    this.activeFilters = [];
    this.currentPage = 0;
    this.refreshLoans();
  }

  /** Resets the three always-on defaults; leaves any ad-hoc filters in the list untouched. */
  resetDefaultFilters() {
    if (this.selectedOfficeId === null && this.selectedLoanProductId === null && !this.showClosedAccounts) return;
    this.selectedOfficeId = null;
    this.selectedLoanProductId = null;
    this.showClosedAccounts = false;
    this.currentPage = 0;
    this.refreshLoans();
  }

  updateFilterText(filter: ActiveFilter, value: string) {
    filter.text = value;
    this.scheduleFilterChange();
  }

  updateFilterNumber(filter: ActiveFilter, bound: 'min' | 'max', value: string) {
    const num = value === '' ? null : Number(value);
    const parsed = num !== null && isNaN(num) ? null : num;
    if (bound === 'min') {
      filter.numberMin = parsed;
    } else {
      filter.numberMax = parsed;
    }
    this.scheduleFilterChange();
  }

  updateFilterDate(filter: ActiveFilter, bound: 'from' | 'to', value: string) {
    if (bound === 'from') {
      filter.dateFrom = value || null;
    } else {
      filter.dateTo = value || null;
    }
    this.scheduleFilterChange();
  }

  updateFilterBool(filter: ActiveFilter, value: string) {
    filter.boolValue = value as ActiveFilter['boolValue'];
    this.scheduleFilterChange();
  }

  toggleFilterSelectOption(filter: ActiveFilter, option: string) {
    if (filter.selectValues.has(option)) {
      filter.selectValues.delete(option);
    } else {
      filter.selectValues.add(option);
    }
    this.scheduleFilterChange();
  }

  private scheduleFilterChange() {
    this.additionalFilterPending = true;
    this.pauseForQuery();
    this.filterUpdate$.next();
  }

  /** Picks the right panel control for a field from its ColumnDef — dt columns key off Fineract's display type. */
  private filterTypeFor(def: ColumnDef): FilterType {
    if (def.kind === 'dt') {
      switch (def.dtType) {
        case 'DATE':
        case 'DATETIME':
          return 'date';
        case 'INTEGER':
        case 'DECIMAL':
          return 'number';
        case 'BOOLEAN':
          return 'boolean';
        case 'CODELOOKUP':
        case 'CODEVALUE':
          return def.codeValues?.size ? 'select' : 'text';
        default:
          return 'text';
      }
    }
    switch (def.id) {
      case 'principal':
      case 'std:interestRate':
      case 'std:numberOfRepayments':
      case 'std:principalOutstanding':
      case 'std:totalOutstanding':
      case 'std:totalOverdue':
        return 'number';
      case 'std:disbursedDate':
      case 'std:maturityDate':
      case 'std:submittedDate':
      case 'std:closedDate':
        return 'date';
      case 'std:inArrears':
        return 'boolean';
      default:
        return 'text';
    }
  }

  /** Every std/dt column currently needed: visible ones plus whatever ad-hoc filters target, deduped. */
  private dataColumns(): ColumnDef[] {
    const seen = new Set<string>();
    const defs: ColumnDef[] = [];
    const add = (col: ColumnDef | undefined) => {
      if (col && (col.kind === 'std' || col.kind === 'dt') && !seen.has(col.id)) {
        seen.add(col.id);
        defs.push(col);
      }
    };
    for (const col of this.visibleColumns) add(col);
    for (const filter of this.activeFilters) add(this.resolveColumnDef(filter.columnId));
    return defs;
  }

  private refreshDataColumns() {
    this.cancelExport();
    this.rebuildAllCells();
    if (!this.pageLoading) this.loadPageDatatables();
    this.cdr.markForCheck();
  }

  /** True if the loan satisfies every ad-hoc filter; an unconfigured (freshly added) filter always matches. */
  private matchesFilter(loan: any, filter: ActiveFilter): boolean {
    const raw = this.sortKey(loan, filter.columnId);
    switch (filter.type) {
      case 'text': {
        if (!filter.text) return true;
        return String(raw ?? '')
          .toLowerCase()
          .includes(filter.text.toLowerCase());
      }
      case 'number': {
        if (filter.numberMin === null && filter.numberMax === null) return true;
        const num = typeof raw === 'number' ? raw : NaN;
        if (isNaN(num) || num === Number.MIN_SAFE_INTEGER) return false;
        if (filter.numberMin !== null && num < filter.numberMin) return false;
        if (filter.numberMax !== null && num > filter.numberMax) return false;
        return true;
      }
      case 'date': {
        if (!filter.dateFrom && !filter.dateTo) return true;
        const time = typeof raw === 'number' ? raw : 0;
        if (!time) return false;
        if (filter.dateFrom && time < new Date(filter.dateFrom).getTime()) return false;
        // Inclusive of the whole "to" day.
        if (filter.dateTo && time > new Date(filter.dateTo).getTime() + 86399999) return false;
        return true;
      }
      case 'boolean': {
        if (!filter.boolValue) return true;
        // Both boolean sources (std:inArrears, dt BOOLEAN columns) encode as 1/0, never a real boolean.
        const truthy = raw === 1;
        return filter.boolValue === 'true' ? truthy : !truthy;
      }
      case 'select': {
        if (filter.selectValues.size === 0) return true;
        const rawText = String(raw ?? '');
        for (const option of filter.selectValues) {
          if (option.toLowerCase() === rawText) return true;
        }
        return false;
      }
    }
  }

  /* ── Loading ──────────────────────────────────────────────── */

  retryLoans() {
    // A changed count or duplicate across offsets invalidates the previously loaded prefix.
    const tables = this.queryDatatables;
    if (tables.every((table) => !this.dtFailed.has(table))) this.resetPortfolio();
    for (const table of tables) this.dtFailed.delete(table);
    this.refreshLoans(this.lastPageRequested);
  }

  private resetPortfolio() {
    this.allLoans = [];
    this.loanIds.clear();
    this.dtRows.clear();
    this.pageDatatableRows.clear();
    this.portfolioTotal = null;
    this.nativeTotal = null;
  }

  private listingScope(): string {
    const credentials = this.authentication.getCredentials();
    return JSON.stringify([
      this.settingsService.server,
      this.settingsService.tenantIdentifier,
      credentials?.userId,
      credentials?.username,
      credentials?.officeId
    ]);
  }

  private pauseForQuery() {
    this.pageBeforeSearch = null;
    this.loanRequest?.unsubscribe();
    this.cancelExport();
    this.pageDatatableRequests.unsubscribe();
    this.pageDatatableKey = '';
    this.pageDatatableLoading.clear();
    this.pageDatatableFailed.clear();
    this.pagedLoans = [];
    this.pageLoading = true;
    this.loadError = false;
    this.cdr.markForCheck();
  }

  private refreshLoans(last = false) {
    this.additionalFilterPending = false;
    this.pauseForQuery();
    this.lastPageRequested = last;
    if (this.searchPending) return;
    const scope = this.listingScope();
    if (this.scope !== scope) {
      this.resetPortfolio();
      for (const request of this.datatableRequests.values()) request.unsubscribe();
      this.datatableRequests.clear();
      this.dtLoading.clear();
      this.pageDatatableRequests.unsubscribe();
      this.pageDatatableKey = '';
      this.dtFailed.clear();
      this.scope = scope;
      this.currentPage = 0;
    }
    const tables = this.queryDatatables;
    for (const [
      table,
      request
    ] of this.datatableRequests) {
      if (!tables.includes(table)) {
        request.unsubscribe();
        this.datatableRequests.delete(table);
        this.dtLoading.delete(table);
      }
    }
    if (this.waitsForQuery) {
      this.pageLoading = false;
      this.cdr.markForCheck();
      return;
    }
    if (this.usesNativePaging) {
      const offset = this.currentPage * this.pageSize;
      this.nativeTotal = null;
      this.loanRequest = this.fetchLoanPage(offset, this.pageSize)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ items, total }) => {
            if (scope !== this.listingScope()) {
              this.refreshLoans();
              return;
            }
            if (items.length === 0 && this.currentPage > 0) {
              this.currentPage = Math.max(0, Math.ceil(total / this.pageSize) - 1);
              this.refreshLoans();
              return;
            }
            this.nativeTotal = total;
            this.totalRows = total;
            this.pagedLoans = items.map((loan) => this.decorate(loan));
            this.pageLoading = false;
            this.loadPageDatatables();
            this.cdr.markForCheck();
          },
          error: () => this.failLoanLoad()
        });
      return;
    }

    const awaitingDatatables = tables.some((table) => !this.dtRows.has(table));
    if (awaitingDatatables && tables.some((table) => this.dtFailed.has(table))) {
      this.failLoanLoad();
      return;
    }
    if (awaitingDatatables && this.portfolioComplete) {
      for (const table of tables) this.ensureDatatableLoaded(table);
      return;
    }

    if (!awaitingDatatables) this.applyView();
    const target = last || this.sortColumn || awaitingDatatables ? Infinity : (this.currentPage + 1) * this.pageSize;
    this.loanRequest = this.loadLoanPrefix(target)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        complete: () => {
          if (this.destroyRef.destroyed) return;
          if (scope !== this.listingScope()) {
            this.refreshLoans();
            return;
          }
          if (awaitingDatatables) {
            this.refreshLoans(last);
            return;
          }
          this.pageLoading = false;
          if (last) this.currentPage = this.totalPages() - 1;
          this.updatePage();
        },
        error: () => this.failLoanLoad()
      });
  }

  private failLoanLoad() {
    this.pageLoading = false;
    this.loadError = true;
    this.cdr.markForCheck();
  }

  private fetchLoanPage(offset: number, limit: number, expectedTotal?: number) {
    return this.loansService.getLoansPage(offset, limit).pipe(
      map((page) => ({
        items: validateListingPage(page?.pageItems, page?.totalFilteredRecords, offset, limit, expectedTotal),
        total: page.totalFilteredRecords as number
      }))
    );
  }

  /** Finish a globally sorted result, last page or export with bounded concurrent reads. */
  private fetchRemainingLoans(start: number, total: number, end = total): Observable<any[]> {
    const offsets = Array.from(
      { length: Math.ceil((end - start) / LOAN_SCAN_PAGE_SIZE) },
      (_, index) => start + index * LOAN_SCAN_PAGE_SIZE
    );
    return from(offsets).pipe(
      mergeMap(
        (offset) =>
          this.fetchLoanPage(offset, LOAN_SCAN_PAGE_SIZE, total).pipe(map(({ items }) => ({ offset, items }))),
        MAX_PARALLEL_REQUESTS
      ),
      toArray(),
      map((pages) => pages.sort((a, b) => a.offset - b.offset).flatMap((page) => page.items))
    );
  }

  /** Unsorted pages need only the ordered prefix through the last visible match. */
  private loadLoanPrefix(target: number) {
    return defer(() => of<void>(undefined)).pipe(
      expand(() => {
        if (this.portfolioComplete || this.viewRows.length >= target) return EMPTY;
        const offset = this.allLoans.length;
        if (target === Infinity && this.portfolioTotal !== null) {
          return this.fetchRemainingLoans(offset, this.portfolioTotal).pipe(
            tap((items) => this.appendLoans(items, this.portfolioTotal)),
            map((): void => undefined)
          );
        }
        const sparseMatches = this.hasQuery || this.viewRows.length === 0;
        if (this.portfolioTotal !== null && (sparseMatches || !this.showClosedAccounts)) {
          const total = this.portfolioTotal;
          const batchSize = (sparseMatches ? 3 : 1) * LOAN_SCAN_PAGE_SIZE;
          return this.fetchRemainingLoans(offset, total, Math.min(total, offset + batchSize)).pipe(
            tap((items) => this.appendLoans(items, total)),
            map((): void => undefined)
          );
        }
        const limit = this.pageSize;
        return this.fetchLoanPage(offset, limit, this.portfolioTotal ?? undefined).pipe(
          tap(({ items, total }) => this.appendLoans(items, total)),
          map((): void => undefined)
        );
      })
    );
  }

  private appendLoans(items: any[], total: number) {
    if (this.scope !== this.listingScope()) throw new Error('Loan listing scope changed');
    const ids = new Set<number>();
    addListingIds(ids, items);
    if (items.some((loan) => this.loanIds.has(loan.id))) throw new Error('Duplicate loan record');
    const columns = this.dataColumns();
    const awaitingDatatables = this.queryDatatables.some((table) => !this.dtRows.has(table));
    for (const item of items) {
      const loan = this.decorate(item, columns);
      this.loanIds.add(loan.id);
      this.allLoans.push(loan);
      if (!awaitingDatatables && this.matchesLoan(loan)) this.viewRows.push(loan);
    }
    this.portfolioTotal = total;
    if (awaitingDatatables) return;
    if (this.sortColumn && this.portfolioComplete) this.applyView();
    else this.updatePage();
  }

  /** Precomputes display and search fields so template bindings don't recompute each change-detection cycle. */
  private decorate(loan: any, columns: ColumnDef[] = this.dataColumns()): any {
    const borrowerName = loan.clientName || loan.group?.name || loan.groupName || '';
    const severity = this.severity(loan);
    loan._borrowerName = borrowerName;
    loan._initials = nameInitials(borrowerName);
    loan._borrowerRoute = this.getBorrowerRoute(loan);
    loan._viewRoute = [
      loan.id,
      'general'
    ];
    loan._severity = severity;
    // Single source of truth for "dead account": drives both the closed-accounts filter and the faded styling.
    loan._isClosed = severity === 'closed' || severity === 'rejected';
    // Client loans carry office at the top level; group loans only have it nested.
    loan._officeId = loan.clientOfficeId ?? loan.group?.officeId ?? null;
    loan._search = [
      loan.id,
      loan.accountNo,
      borrowerName,
      loan.loanProductName,
      loan.status?.value
    ]
      .filter((value: any) => value !== undefined && value !== null)
      .join(' ')
      .toLowerCase();
    this.buildCells(loan, columns);
    return loan;
  }

  /* ── Dynamic cell values ──────────────────────────────────── */

  /**
   * Precomputes display text and sort/filter keys for one loan, across every std/dt column
   * currently in play — not just the visible ones, since an ad-hoc filter can target a
   * column the user never chose to display.
   */
  private buildCells(loan: any, columns: ColumnDef[] = this.dataColumns(), datatables = this.dtRows) {
    const cells: Record<string, string> = {};
    const raw: Record<string, string | number> = {};
    for (const col of columns) {
      if (col.kind === 'std') {
        const text = col.text(loan) ?? '';
        cells[col.id] = text;
        raw[col.id] = col.raw ? col.raw(loan) : text.toLowerCase();
      } else if (col.kind === 'dt') {
        const table = datatables.get(col.dtTable);
        const row = table?.has(loan.id) ? table.get(loan.id) : this.pageDatatableRows.get(col.dtTable)?.get(loan.id);
        const cell = this.dtCell(col, row);
        cells[col.id] = cell.text;
        raw[col.id] = cell.raw;
      }
    }
    loan._cells = cells;
    loan._raw = raw;
  }

  private rebuildAllCells() {
    const columns = this.dataColumns();
    for (const loan of this.allLoans) {
      this.buildCells(loan, columns);
    }
    if (this.usesNativePaging) {
      for (const loan of this.pagedLoans) this.buildCells(loan, columns);
    }
  }

  /** Formats one datatable value by its Fineract column display type. */
  private dtCell(col: ColumnDef, row: any): { text: string; raw: string | number } {
    const value = row?.[col.dtColumn];
    if (value === null || value === undefined || value === '') {
      return { text: '', raw: '' };
    }
    switch (col.dtType) {
      case 'DATE':
      case 'DATETIME': {
        const date = this.dateUtils.parseDate(value);
        const time = date?.getTime();
        if (time === undefined || isNaN(time)) {
          return { text: String(value), raw: String(value).toLowerCase() };
        }
        return { text: this.dateUtils.formatDate(date, this.settingsService.dateFormat), raw: time };
      }
      case 'DECIMAL': {
        const num = Number(value);
        if (isNaN(num)) return { text: String(value), raw: String(value).toLowerCase() };
        return { text: formatNumber(num, this.locale, '1.0-2'), raw: num };
      }
      case 'INTEGER': {
        const num = Number(value);
        if (isNaN(num)) return { text: String(value), raw: String(value).toLowerCase() };
        return { text: String(value), raw: num };
      }
      case 'BOOLEAN': {
        const truthy = value === true || value === 'true' || value === 1 || value === '1';
        return { text: this.yesNoText(truthy), raw: truthy ? 1 : 0 };
      }
      case 'CODELOOKUP':
      case 'CODEVALUE': {
        const text = col.codeValues?.get(Number(value)) ?? String(value);
        return { text, raw: text.toLowerCase() };
      }
      case 'JSON': {
        const text = this.datatables.formatJsonValue(value);
        return { text, raw: text.toLowerCase() };
      }
      default:
        return { text: String(value), raw: String(value).toLowerCase() };
    }
  }

  private externalIdText(loan: any): string {
    const externalId = loan.externalId;
    if (externalId === null || externalId === undefined) return '';
    return typeof externalId === 'object' ? (externalId.value ?? '') : String(externalId);
  }

  private numberOrNaN(value: any): number {
    const num = Number(value);
    // Finite sentinel so missing values sort first without producing NaN in the comparator.
    return isNaN(num) ? Number.MIN_SAFE_INTEGER : num;
  }

  private percentText(value: any): string {
    const num = Number(value);
    if (value === null || value === undefined || isNaN(num)) return '';
    return formatNumber(num, this.locale, '1.0-2') + '%';
  }

  private moneyText(loan: any, value: any): string {
    const num = Number(value);
    if (value === null || value === undefined || isNaN(num)) return '';
    const code = loan.currency?.code ?? '';
    return formatCurrency(num, this.locale, getCurrencySymbol(code, 'narrow'), code, '1.2-2');
  }

  private dateSortKey(value: any): number {
    if (!value) return 0;
    const time = this.dateUtils.parseDate(value)?.getTime();
    return time === undefined || isNaN(time) ? 0 : time;
  }

  private dateText(value: any): string {
    if (!value) return '';
    const date = this.dateUtils.parseDate(value);
    const time = date?.getTime();
    if (time === undefined || isNaN(time)) return '';
    return this.dateUtils.formatDate(date, this.settingsService.dateFormat);
  }

  private yesNoText(value: boolean): string {
    return this.translateService.instant(value ? 'labels.commons.Yes' : 'labels.commons.No');
  }

  /* ── Filtering, sorting, paging ───────────────────────────── */

  private matchesLoan(loan: any): boolean {
    return (
      (this.showClosedAccounts || !loan._isClosed) &&
      (this.selectedOfficeId === null || loan._officeId === this.selectedOfficeId) &&
      (this.selectedLoanProductId === null || loan.loanProductId === this.selectedLoanProductId) &&
      (!this.filterText || loan._search.includes(this.filterText)) &&
      this.activeFilters.every((filter) => this.matchesFilter(loan, filter))
    );
  }

  private filterAndSort(loans: any[]): any[] {
    const rows = loans.filter((loan) => this.matchesLoan(loan));
    if (this.sortColumn && this.sortDirection) {
      const direction = this.sortDirection === 'asc' ? 1 : -1;
      rows.sort((a, b) => this.compareBy(a, b, this.sortColumn) * direction);
    }
    return rows;
  }

  private applyView() {
    this.viewRows = this.sortPending ? [] : this.filterAndSort(this.allLoans);
    this.updatePage();
  }

  private updatePage() {
    this.totalRows = this.viewRows.length;
    if (this.dataComplete && !this.lastPageRequested) {
      this.currentPage = Math.min(this.currentPage, this.totalPages() - 1);
    }
    const start = this.currentPage * this.pageSize;
    this.pagedLoans = this.sortPending ? [] : this.viewRows.slice(start, start + this.pageSize);
    if (!this.pageLoading) this.loadPageDatatables();
    this.cdr.markForCheck();
  }

  private compareBy(a: any, b: any, column: string): number {
    const keyA = this.sortKey(a, column);
    const keyB = this.sortKey(b, column);
    if (typeof keyA === 'number' && typeof keyB === 'number') {
      return keyA - keyB;
    }
    return String(keyA).localeCompare(String(keyB), undefined, { numeric: true, sensitivity: 'base' });
  }

  private sortKey(loan: any, column: string): string | number {
    switch (column) {
      case 'borrower':
        return loan._borrowerName || '';
      case 'status':
        return loan.status?.value || '';
      case 'accountNo':
        return loan.accountNo || '';
      case 'principal':
        return typeof loan.principal === 'number' ? loan.principal : Number(loan.principal) || 0;
      case 'product':
        return loan.loanProductName || '';
      default: {
        const raw = loan._raw?.[column];
        return raw === undefined || raw === null ? '' : raw;
      }
    }
  }

  /** Borrower route for client or group loans, empty when neither is present. */
  private getBorrowerRoute(loan: any): any[] {
    if (loan.clientId) {
      return [
        '/clients',
        loan.clientId,
        'general'
      ];
    }
    if (loan.group?.id || loan.groupId) {
      return [
        '/groups',
        loan.group?.id || loan.groupId,
        'general'
      ];
    }
    return [];
  }

  /** UI severity class for a loan row, driven by the status Fineract returns. */
  private severity(loan: any): Severity {
    if (loan.status?.overpaid) return 'pending';
    // Active-but-overdue loans are flagged as 'arrears' (needs attention), not faded like dead accounts.
    if (loan.status?.active) return loan.inArrears ? 'arrears' : 'active';
    if (loan.status?.pendingApproval || loan.status?.waitingForDisbursal) return 'pending';
    const statusId = loan.status?.id;
    if (loan.status?.rejected || loan.status?.withdrawnByClient || statusId === 400 || statusId === 500) {
      return 'rejected';
    }
    if (loan.status?.closed || statusId === 600 || statusId === 601 || statusId === 602) return 'closed';
    return 'neutral';
  }
}
