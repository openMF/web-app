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
import { Observable, Subject, Subscription, firstValueFrom } from 'rxjs';
import { debounceTime, map, shareReplay, takeUntil } from 'rxjs/operators';

/** Translation Imports */
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { LoansService } from './loans.service';
import { AccountNumberComponent } from '../shared/account-number/account-number.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { nameInitials } from 'app/core/utils/name-initials';
import { Dates } from 'app/core/utils/dates';
import { Datatables } from 'app/core/utils/datatables';
import { LoanPortfolioWorkbook, MAX_LOAN_EXPORT_ROWS } from './loan-portfolio-xlsx';
import { LoanPortfolioField, LoanPortfolioFilter, LoanPortfolioQuery } from './models/loan-portfolio.model';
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
  numberMin: string | null;
  numberMax: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  boolValue: '' | 'true' | 'false';
  /** 'select' only: the field's code-lookup values, resolved once at add-time. */
  selectOptions: string[];
  selectValues: Set<string>;
}

const EXPORT_PAGE_SIZE = 500;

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

  private scope = '';
  private loanRequest?: Subscription;
  private requestKey: string | null = null;
  private pageReady = false;
  private searchPending = false;
  /**
   * The loans on the page before the search text changed. A cancelled search shows them again.
   * Null when the page must load again, for example because a request was in progress.
   */
  private pageBeforeSearch: {
    loans: any[];
    loadError: boolean;
    key: string | null;
    ready: boolean;
  } | null = null;
  private additionalFilterPending = false;
  private exportCancel?: Subject<void>;

  pagedLoans: any[] = [];
  totalRows = 0;
  pageLoading = false;
  loadError = false;
  exporting = false;
  exportError = false;
  exportedRows = 0;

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
  searchTooLong = false;
  readonly minSearchLength = MIN_SEARCH_LENGTH;
  readonly maxSearchLength = 200;
  readonly maxDatatables = 16;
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
      grow: 1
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
      text: (loan) => this.moneyText(loan, loan.summary?.totalOverdue)
    },
    {
      id: 'std:inArrears',
      label: 'labels.inputs.In Arrears',
      translate: true,
      kind: 'std',
      min: 85,
      grow: 0.5,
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
  private queryDatatables = new Set<string>();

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

  offices: any[] = [];
  selectedOfficeId: number | null = null;
  private officeNameById: ReadonlyMap<number, string> = new Map();
  private officeNames$?: Observable<ReadonlyMap<number, string>>;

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
      this.refreshLoans();
    });
  }

  ngOnInit() {
    this.visibleColumnIds = this.restoreColumns();
    this.rebuildVisibleColumns();
    // A different language can need more (or less) room for the same header label.
    this.translateService.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.cancelExport();
      this.rebuildVisibleColumns();
      this.cdr.markForCheck();
    });
    this.refreshLoans();
    if (this.hasDatatableColumnsSelected()) this.loadDatatableMeta();
    this.loadOfficeNames().subscribe({ error: () => this.cdr.markForCheck() });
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

  private loadOfficeNames(): Observable<ReadonlyMap<number, string>> {
    return (this.officeNames$ ??= this.loansService.getOffices().pipe(
      map((offices) => {
        this.offices = offices ?? [];
        this.officeNameById = new Map(
          this.offices.map((office) => [
            office.id,
            office.name
          ])
        );
        for (const loan of this.pagedLoans) this.buildCells(loan);
        this.cdr.markForCheck();
        return this.officeNameById;
      }),
      takeUntilDestroyed(this.destroyRef),
      shareReplay(1)
    ));
  }

  get hasResults(): boolean {
    return this.pagedLoans.length > 0;
  }

  get dataComplete(): boolean {
    return this.pageReady && !this.loadError && !this.searchPending && !this.pageLoading;
  }

  get hasNextPage(): boolean {
    return this.dataComplete && this.currentPage < this.totalPages() - 1;
  }

  get canExport(): boolean {
    return this.dataComplete && this.hasResults && (!this.hasDatatableColumnsSelected() || this.dtTables !== null);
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
    return this.waitsForQuery && !this.invalidQuery && !this.pageLoading && !this.loadError;
  }

  private get invalidQuery(): boolean {
    return (
      this.searchTooLong ||
      this.filterText.length > this.maxSearchLength ||
      this.activeFilters.some(
        (filter) => this.invalidNumberRange(filter) || this.invalidDateRange(filter) || this.invalidFilterText(filter)
      )
    );
  }

  invalidNumberRange(filter: ActiveFilter): boolean {
    return (
      filter.type === 'number' &&
      (this.unsupportedNumberBound(filter.numberMin) ||
        this.unsupportedNumberBound(filter.numberMax) ||
        (filter.numberMin !== null && filter.numberMax !== null && Number(filter.numberMin) > Number(filter.numberMax)))
    );
  }

  unsupportedNumberBound(value: string | null): boolean {
    if (value === null) return false;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return true;
    // Match the companion's BigDecimal precision and scale on both the input and serialized number.
    return [
      value,
      String(numeric)
    ].some((decimal) => {
      const parts = /^[-+]?(\d*)(?:\.(\d*))?(?:e([-+]?\d+))?$/i.exec(decimal);
      if (!parts) return true;
      const [
        ,
        integer,
        fraction = '',
        exponent = '0'
      ] = parts;
      const precision = (integer + fraction).replace(/^0+/, '').length;
      return precision > 38 || Math.abs(fraction.length - Number(exponent)) > 24;
    });
  }

  invalidFilterText(filter: ActiveFilter): boolean {
    return filter.type === 'text' && filter.text.length > this.maxSearchLength;
  }

  invalidDateRange(filter: ActiveFilter): boolean {
    return (
      filter.type === 'date' && filter.dateFrom !== null && filter.dateTo !== null && filter.dateFrom > filter.dateTo
    );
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
    const wasTooLong = this.searchTooLong;
    const trimmed = value.trim();
    this.searchTooShort = isSearchTooShort(trimmed);
    const text = searchQuery(trimmed).toLowerCase();
    this.searchTooLong = trimmed.length > this.maxSearchLength || text.length > this.maxSearchLength;
    if (this.searchTooLong) {
      this.searchPending = false;
      this.refreshLoans();
      return;
    }
    if (text === this.filterText) {
      if (this.searchPending) this.cancelPendingSearch();
      else if (wasTooLong) this.refreshLoans();
      return;
    }
    let page = this.pageBeforeSearch;
    if (!this.searchPending) {
      page = this.pageLoading
        ? null
        : {
            loans: this.pagedLoans,
            loadError: this.loadError,
            key: this.requestKey,
            ready: this.pageReady
          };
    }
    this.searchPending = true;
    this.pauseForQuery();
    this.pageBeforeSearch = page;
    this.searchInput$.next(text);
  }

  /**
   * The search text is back to the current search: show the page as it was, without a new request.
   * Reload if the query or its authorization scope changed.
   */
  private cancelPendingSearch() {
    this.searchPending = false;
    const page = this.pageBeforeSearch;
    this.pageBeforeSearch = null;
    const query = this.portfolioQuery();
    if (!page || !query || page.key !== this.portfolioRequestKey(this.listingScope(), query)) {
      this.refreshLoans();
      return;
    }
    this.pagedLoans = page.loans;
    for (const loan of this.pagedLoans) this.buildCells(loan);
    this.loadError = page.loadError;
    this.pageLoading = false;
    this.pageReady = page.ready;
    this.requestKey = page.key;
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
    if (!this.dataComplete) return;
    const clamped = Math.min(Math.max(page, 0), this.totalPages() - 1);
    if (clamped === this.currentPage) return;
    this.currentPage = clamped;
    this.refreshLoans();
  }

  goToLastPage() {
    if (this.dataComplete) this.goToPage(this.totalPages() - 1);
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
    const query = this.portfolioQuery();
    if (!query) return;
    const cancel = new Subject<void>();
    this.exportCancel = cancel;
    this.exporting = true;
    this.exportError = false;
    this.exportedRows = 0;
    const scope = this.listingScope();
    const columns = [...this.visibleColumns];
    const total = this.totalRows;
    this.cdr.markForCheck();
    try {
      if (total > MAX_LOAN_EXPORT_ROWS) throw new Error('Loan export exceeds the XLSX row limit');
      const officeNames = columns.some((column) => column.id === 'std:office')
        ? await firstValueFrom(this.loadOfficeNames().pipe(takeUntil(cancel)))
        : this.officeNameById;
      if (this.exportCancel !== cancel || this.destroyRef.destroyed || scope !== this.listingScope()) return;
      const workbook = new LoanPortfolioWorkbook(columns.map((column) => this.columnLabel(column)));
      const seen = new Set<number>();
      const limit = EXPORT_PAGE_SIZE;
      for (let offset = 0; offset < total; offset += limit) {
        const { rows } = await firstValueFrom(
          this.fetchLoanPage({ ...query, offset, limit }, total).pipe(
            takeUntil(cancel),
            takeUntilDestroyed(this.destroyRef)
          )
        );
        if (this.exportCancel !== cancel || this.destroyRef.destroyed || scope !== this.listingScope()) return;
        addListingIds(seen, rows);
        for (const row of rows) {
          const loan = this.decorate(row, columns, officeNames);
          workbook.addRow(columns.map((column) => this.exportCellValue(loan, column)));
        }
        this.exportedRows += rows.length;
        this.cdr.markForCheck();
      }
      const url = URL.createObjectURL(workbook.finish());
      const link = document.createElement('a');
      link.href = url;
      link.download = this.exportFileName();
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        link.remove();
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

  get datatableLimitReached(): boolean {
    return this.queryDatatables.size >= this.maxDatatables;
  }

  canUseDatatable(table: string): boolean {
    return this.queryDatatables.has(table) || !this.datatableLimitReached;
  }

  toggleColumn(id: string) {
    if (id === 'borrower') return;
    const index = this.visibleColumnIds.indexOf(id);
    if (index >= 0) {
      this.visibleColumnIds.splice(index, 1);
    } else {
      const table = this.resolveColumnDef(id)?.dtTable;
      if (table && !this.canUseDatatable(table)) return;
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
    this.cancelExport();
    this.rebuildVisibleColumns();
    for (const loan of this.pagedLoans) this.buildCells(loan);
    this.refreshLoans();
    this.cdr.markForCheck();
  }

  /** Rebuilds visibleColumns by walking visibleColumnIds in order — that order is the display order. */
  private rebuildVisibleColumns() {
    this.queryDatatables = new Set(
      this.activeFilters.map((filter) => this.resolveColumnDef(filter.columnId)?.dtTable).filter(Boolean)
    );
    const defs: ColumnDef[] = [this.borrowerColumn];
    for (const id of this.visibleColumnIds) {
      const def = this.resolveColumnDef(id);
      if (!def || (def.dtTable && !this.canUseDatatable(def.dtTable))) continue;
      if (def.dtTable) this.queryDatatables.add(def.dtTable);
      defs.push(def);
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
    if (id === this.borrowerColumn.id) return this.borrowerColumn;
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
    if (!def || (def.dtTable && !this.canUseDatatable(def.dtTable))) return;
    if (def.dtTable) this.queryDatatables.add(def.dtTable);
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
  }

  removeFilter(uid: number) {
    this.activeFilters = this.activeFilters.filter((filter) => filter.uid !== uid);
    this.rebuildVisibleColumns();
    this.currentPage = 0;
    this.refreshLoans();
  }

  clearAllFilters() {
    if (!this.activeFilters.length) return;
    this.activeFilters = [];
    this.rebuildVisibleColumns();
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
    if (bound === 'min') {
      filter.numberMin = value || null;
    } else {
      filter.numberMax = value || null;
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

  retryLoans() {
    this.requestKey = null;
    if (this.hasDatatableColumnsSelected() && this.dtTables === null) this.loadDatatableMeta();
    this.refreshLoans();
  }

  private portfolioField(column: ColumnDef): LoanPortfolioField {
    return column.kind === 'dt' ? { table: column.dtTable, column: column.dtColumn } : { column: column.id };
  }

  private portfolioQuery(): LoanPortfolioQuery | null {
    if (this.invalidQuery) return null;
    const sortColumn = this.visibleColumns.find((column) => column.id === this.sortColumn);
    return {
      offset: this.currentPage * this.pageSize,
      limit: this.pageSize,
      officeId: this.selectedOfficeId,
      productId: this.selectedLoanProductId,
      includeClosed: this.showClosedAccounts,
      search: this.filterText,
      sort:
        sortColumn && this.sortDirection
          ? { field: this.portfolioField(sortColumn), direction: this.sortDirection }
          : null,
      filters: this.activeFilters
        .filter((filter) => this.isFilterConfigured(filter))
        .map((filter) => this.portfolioFilter(filter)),
      columns: this.visibleColumns
        .filter((column) => column.kind === 'dt')
        .map((column) => this.portfolioField(column))
        .sort((a, b) => a.table.localeCompare(b.table) || a.column.localeCompare(b.column))
    };
  }

  private portfolioRequestKey(scope: string, query: LoanPortfolioQuery): string {
    return JSON.stringify([
      scope,
      query
    ]);
  }

  private portfolioFilter(filter: ActiveFilter): LoanPortfolioFilter {
    const field = this.portfolioField(this.resolveColumnDef(filter.columnId));
    switch (filter.type) {
      case 'text':
        return { field, text: filter.text };
      case 'number':
        return {
          field,
          min: filter.numberMin === null ? null : Number(filter.numberMin),
          max: filter.numberMax === null ? null : Number(filter.numberMax)
        };
      case 'date':
        return { field, from: filter.dateFrom, to: filter.dateTo };
      case 'boolean':
        return { field, value: filter.boolValue === 'true' };
      case 'select':
        return { field, values: [...filter.selectValues].sort() };
    }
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
    this.requestKey = null;
    this.cancelExport();
    this.pagedLoans = [];
    this.pageReady = false;
    this.pageLoading = !this.invalidQuery;
    this.loadError = false;
    this.cdr.markForCheck();
  }

  private refreshLoans() {
    if (this.additionalFilterPending) this.currentPage = 0;
    this.additionalFilterPending = false;
    if (this.searchPending) return;

    const scope = this.listingScope();
    if (this.scope !== scope) {
      this.scope = scope;
      this.currentPage = 0;
    }
    const query = this.waitsForQuery ? null : this.portfolioQuery();
    if (!query) {
      this.pauseForQuery();
      this.totalRows = 0;
      this.pageLoading = false;
      return;
    }

    const key = this.portfolioRequestKey(scope, query);
    if (key === this.requestKey && (this.pageLoading || this.dataComplete)) return;
    this.pauseForQuery();
    this.requestKey = key;
    this.loanRequest = this.fetchLoanPage(query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ rows, total }) => {
          if (scope !== this.listingScope()) {
            this.refreshLoans();
            return;
          }
          if (this.currentPage > 0 && rows.length === 0) {
            this.currentPage = Math.max(0, Math.ceil(total / this.pageSize) - 1);
            this.refreshLoans();
            return;
          }
          this.totalRows = total;
          this.pagedLoans = rows.map((row) => this.decorate(row));
          this.pageReady = true;
          this.pageLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.totalRows = 0;
          this.pageLoading = false;
          this.loadError = true;
          this.cdr.markForCheck();
        }
      });
  }

  private fetchLoanPage(query: LoanPortfolioQuery, expectedTotal?: number) {
    return this.loansService.searchLoanPortfolio(query).pipe(
      map((page) => ({
        rows: validateListingPage(
          page?.pageItems,
          page?.totalFilteredRecords,
          query.offset,
          query.limit,
          expectedTotal
        ),
        total: page.totalFilteredRecords
      }))
    );
  }

  /** Precomputes display fields so template bindings don't recompute each change-detection cycle. */
  private decorate(loan: any, columns = this.visibleColumns, officeNames = this.officeNameById): any {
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
    this.buildCells(loan, columns, officeNames);
    return loan;
  }

  private buildCells(
    loan: any,
    columns = this.visibleColumns,
    officeNames: ReadonlyMap<number, string> = this.officeNameById
  ) {
    const cells: Record<string, string> = {};
    for (const column of columns) {
      if (column.id === 'std:office') {
        cells[column.id] = officeNames.get(loan._officeId) ?? '';
      } else if (column.kind === 'std') {
        cells[column.id] = column.text(loan) ?? '';
      } else if (column.kind === 'dt') {
        cells[column.id] = this.datatableText(column, loan.datatables?.[column.dtTable]?.[column.dtColumn]);
      }
    }
    loan._cells = cells;
  }

  private datatableText(column: ColumnDef, value: any): string {
    if (value === null || value === undefined || value === '') return '';
    switch (column.dtType) {
      case 'DATE':
      case 'DATETIME':
        return this.dateText(value) || String(value);
      case 'DECIMAL':
        return isNaN(Number(value)) ? String(value) : formatNumber(Number(value), this.locale, '1.0-2');
      case 'BOOLEAN':
        return this.yesNoText(value === true || value === 'true' || value === 1 || value === '1');
      case 'CODELOOKUP':
      case 'CODEVALUE':
        return column.codeValues?.get(Number(value)) ?? String(value);
      case 'JSON':
        return this.datatables.formatJsonValue(value);
      default:
        return String(value);
    }
  }

  private externalIdText(loan: any): string {
    const externalId = loan.externalId;
    if (externalId === null || externalId === undefined) return '';
    return typeof externalId === 'object' ? (externalId.value ?? '') : String(externalId);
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
