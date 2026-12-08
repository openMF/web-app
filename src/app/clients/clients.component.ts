/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatTableDataSource } from '@angular/material/table';

/** rxjs Imports */
import { Subject, Subscription, from, of } from 'rxjs';
import { debounceTime, mergeMap, map, switchMap, toArray } from 'rxjs/operators';

/** Custom Services */
import { environment } from '../../environments/environment';
import { ClientsService } from './clients.service';
import { AccountNumberComponent } from '../shared/account-number/account-number.component';
import { ExternalIdentifierComponent } from '../shared/external-identifier/external-identifier.component';
import { LegalFormId } from './models/legal-form.enum';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DateFormatPipe } from '../pipes/date-format.pipe';
import { nameInitials } from 'app/core/utils/name-initials';
import { PageLoaderComponent } from '../shared/page-loader/page-loader.component';
import { addListingIds, validateListingPage } from 'app/core/utils/listing-page';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { isSearchTooShort, MIN_SEARCH_LENGTH, searchQuery } from 'app/core/utils/search-text';

export const DEBOUNCE_MS = 500;

/** Chunk size used to page through the full search result set when a status filter is active. */
const FILTER_PAGE_SIZE = 1000;
/** How many pages of the full result set are fetched concurrently. */
const MAX_PARALLEL_REQUESTS = 6;

type Severity = 'active' | 'pending' | 'closed' | 'rejected' | 'neutral';

/** Status buckets offered by the list's status filter, aligned with the row severity classes. */
export type StatusFilterKey = 'active' | 'pending' | 'closed' | 'rejected';

@Component({
  selector: 'mifosx-clients',
  templateUrl: './clients.component.html',
  styleUrls: ['./clients.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    PageLoaderComponent,
    AccountNumberComponent,
    ExternalIdentifierComponent,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientsComponent implements OnInit, OnDestroy {
  private clientService = inject(ClientsService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private authentication = inject(AuthenticationService);
  private settings = inject(SettingsService);

  private searchInput$ = new Subject<string>();
  private clientsRequestSub: Subscription | null = null;
  private isComposing = false;
  private searchPending = false;

  readonly LegalFormId = LegalFormId;

  get hideClientData(): boolean {
    return environment.complianceHideClientData;
  }

  maskName(name: string): string {
    if (!name) return '';
    return name
      .split(' ')
      .map((part) => (part.length > 1 ? part[0] + '*'.repeat(part.length - 1) : part))
      .join(' ');
  }

  /** Name as shown in the list, masked when client data must be hidden. */
  displayedName(row: any): string {
    const name: string = row?.displayName ?? '';
    return this.hideClientData ? this.maskName(name) : name;
  }

  /** Two-letter uppercase initials from a display name. */
  initials(name: string): string {
    return nameInitials(name);
  }

  /** UI severity class for a row from its status.code. */
  severity(row: any): Severity {
    const code: string = row?.status?.code ?? '';
    if (code === 'clientStatusType.active' || code === 'clientStatusType.approved') return 'active';
    if (
      code === 'clientStatusType.pending' ||
      code === 'clientStatusType.submitted.and.pending.approval' ||
      code.includes('transfer')
    ) {
      return 'pending';
    }
    if (code === 'clientStatusType.closed' || code === 'clientStatusType.withdraw') return 'closed';
    if (code === 'clientStatusType.rejected') return 'rejected';
    return 'neutral';
  }

  /** Person/Entity label. Falls back to Person when legalForm is absent. */
  legalFormLabel(row: any): string {
    const id = row?.legalForm?.id;
    return id === LegalFormId.ENTITY ? 'labels.inputs.Entity' : 'labels.inputs.Person';
  }

  /** Picks the most relevant date for the meta line. */
  metaDate(row: any): Date | string | null {
    return row?.activationDate ?? row?.submittedOnDate ?? row?.timeline?.closedOnDate ?? null;
  }

  /** Translation key for the action verb preceding the meta date. */
  metaDateLabel(row: any): string {
    const sev = this.severity(row);
    if (sev === 'closed' || sev === 'rejected') return 'labels.text.Closed';
    if (row?.activationDate) return 'labels.text.Activated';
    return 'labels.text.Submitted';
  }

  /** Showing range, e.g. "1–50". */
  rangeStart(): number {
    if (this.totalRows === 0) return 0;
    return this.currentPage * this.pageSize + 1;
  }

  rangeEnd(): number {
    const end = (this.currentPage + 1) * this.pageSize;
    return end > this.totalRows ? this.totalRows : end;
  }

  totalPages(): number {
    return this.pageSize > 0 ? Math.max(1, Math.ceil(this.totalRows / this.pageSize)) : 1;
  }

  displayedColumns = [
    'displayName',
    'accountNumber',
    'externalId',
    'status',
    'officeName'
  ];
  dataSource: MatTableDataSource<any> = new MatTableDataSource();

  existsClientsToFilter = false;
  notExistsClientsToFilter = false;

  totalRows = 0;
  isLoading = false;
  loadError = false;

  pageSize = 50;
  pageSizeOptions = [
    25,
    50,
    100
  ];
  currentPage = 0;
  filterText = '';
  /** True when the search box has text, but too little to start a search. */
  searchTooShort = false;
  readonly minSearchLength = MIN_SEARCH_LENGTH;

  sortAttribute = '';
  sortDirection = '';

  /** Status filter options, reusing the same status labels the rows already translate. */
  readonly statusFilterOptions: { key: StatusFilterKey; labelKey: string }[] = [
    { key: 'active', labelKey: 'labels.status.Active' },
    { key: 'pending', labelKey: 'labels.status.Pending' },
    { key: 'closed', labelKey: 'labels.status.Closed' },
    { key: 'rejected', labelKey: 'labels.status.Rejected' }
  ];

  /** Status buckets currently selected; empty means no status filter. */
  selectedStatuses: StatusFilterKey[] = [];

  /** The complete text-search result is kept only while filtering within this workspace. */
  private allRows: any[] | null = null;
  /**
   * The list display before the search text changed. A cancelled search shows it again.
   * Null when the list must load again, for example because a request was in progress.
   */
  private displayBeforeSearch: { exists: boolean; notExists: boolean } | null = null;
  private scope = '';

  /**
   * When MIFOS_PRELOAD_CLIENTS is false, the list does not load the clients when the page opens.
   * It loads only after the user types a search text or selects a status.
   */
  private get waitsForQuery(): boolean {
    return !environment.preloadClients && !this.filterText && this.selectedStatuses.length === 0;
  }

  /** True when the page waits for a search or a status. The template then shows a hint in place of the list. */
  get awaitingQuery(): boolean {
    return this.waitsForQuery && !this.isLoading && !this.loadError && !this.searchPending;
  }

  ngOnInit() {
    this.searchInput$
      .pipe(debounceTime(DEBOUNCE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.search(value));

    if (environment.preloadClients) {
      this.getClients();
    }
  }

  ngOnDestroy() {
    this.clientsRequestSub?.unsubscribe();
  }

  onSearchInput(value: string) {
    if (this.isComposing) return;
    this.searchTooShort = isSearchTooShort(value);
    if (searchQuery(value) !== this.filterText) {
      if (!this.searchPending) {
        this.displayBeforeSearch = this.isLoading
          ? null
          : { exists: this.existsClientsToFilter, notExists: this.notExistsClientsToFilter };
      }
      this.searchPending = true;
      this.clientsRequestSub?.unsubscribe();
      this.existsClientsToFilter = false;
      this.notExistsClientsToFilter = false;
      this.isLoading = true;
    } else if (this.searchPending) {
      this.cancelPendingSearch();
    }
    this.searchInput$.next(value);
  }

  onCompositionStart(): void {
    this.isComposing = true;
  }

  onCompositionEnd(value: string): void {
    this.isComposing = false;
    this.onSearchInput(value);
  }

  clearSearch(searchInput: HTMLInputElement) {
    searchInput.value = '';
    this.searchTooShort = false;
    this.searchInput$.next('');
    this.search('');
  }

  search(value: string) {
    const query = searchQuery(value);
    if (query === this.filterText) {
      if (this.searchPending) {
        this.cancelPendingSearch();
        return;
      }
      // After a failed load, the same search text loads again. A text that is too short does not.
      if (!this.loadError || isSearchTooShort(value)) return;
    }
    this.searchPending = false;
    this.displayBeforeSearch = null;
    this.allRows = null;
    this.filterText = query;
    this.resetPaginator();
  }

  /**
   * The search text is back to the current search: show the list as it was, without a new request.
   * If the tenant or the user changed meanwhile, the list loads again.
   */
  private cancelPendingSearch() {
    this.searchPending = false;
    const display = this.displayBeforeSearch;
    this.displayBeforeSearch = null;
    if (display === null || this.scope !== this.listingScope()) {
      this.getClients();
      return;
    }
    this.existsClientsToFilter = display.exists;
    this.notExistsClientsToFilter = display.notExists;
    this.isLoading = false;
    this.cdr.markForCheck();
  }

  /**
   * Sets the sort attribute/direction and reloads from the server.
   * Called from the new list-header click handlers.
   */
  setSort(attribute: string) {
    this.allRows = null;
    if (this.sortAttribute === attribute) {
      // Cycle: asc → desc → none
      if (this.sortDirection === 'asc') {
        this.sortDirection = 'desc';
      } else if (this.sortDirection === 'desc') {
        this.sortAttribute = '';
        this.sortDirection = '';
      } else {
        this.sortDirection = 'asc';
      }
    } else {
      this.sortAttribute = attribute;
      this.sortDirection = 'asc';
    }
    this.resetPaginator();
  }

  goToPage(page: number) {
    const max = this.totalPages() - 1;
    const clamped = Math.min(Math.max(page, 0), max);
    if (clamped === this.currentPage) return;
    this.currentPage = clamped;
    this.getClients();
  }

  onPageSizeChange(size: number) {
    if (size === this.pageSize) return;
    this.pageSize = size;
    this.currentPage = 0;
    this.getClients();
  }

  /**
   * Updates the selected status buckets. Reuses the cached full result set when
   * the search text and sort order are unchanged, otherwise refetches from the
   * server.
   */
  onStatusFilterChange(selected: StatusFilterKey[]) {
    if (
      selected.length === this.selectedStatuses.length &&
      selected.every((key) => this.selectedStatuses.includes(key))
    ) {
      return;
    }
    this.selectedStatuses = selected;
    if (selected.length === 0) this.allRows = null;
    this.currentPage = 0;
    this.getClients();
  }

  /** Clears the status filter and restores the unfiltered list. */
  clearStatusFilter() {
    if (this.selectedStatuses.length > 0) {
      this.onStatusFilterChange([]);
    }
  }

  retryClients() {
    this.allRows = null;
    this.getClients();
  }

  private listingScope(): string {
    const credentials = this.authentication.getCredentials();
    return JSON.stringify([
      this.settings.server,
      this.settings.tenantIdentifier,
      credentials?.userId,
      credentials?.username,
      credentials?.officeId
    ]);
  }

  private getClients() {
    this.clientsRequestSub?.unsubscribe();
    this.displayBeforeSearch = null;
    if (this.searchPending) return;
    const scope = this.listingScope();
    if (scope !== this.scope) {
      this.scope = scope;
      this.allRows = null;
      this.currentPage = 0;
    }
    if (this.waitsForQuery) {
      this.allRows = null;
      this.loadError = false;
      this.isLoading = false;
      this.existsClientsToFilter = false;
      this.notExistsClientsToFilter = false;
      this.totalRows = 0;
      this.dataSource.data = [];
      this.cdr.markForCheck();
      return;
    }
    this.loadError = false;
    if (this.selectedStatuses.length > 0 && this.allRows !== null) {
      this.applyStatusFilter();
      return;
    }
    this.isLoading = true;
    this.existsClientsToFilter = false;
    this.notExistsClientsToFilter = false;
    this.totalRows = 0;
    this.dataSource.data = [];
    this.cdr.markForCheck();

    const statusFiltered = this.selectedStatuses.length > 0;
    const request = statusFiltered ? this.loadAllClients() : this.fetchClients(this.currentPage, this.pageSize);
    const subscription = new Subscription();
    this.clientsRequestSub = subscription;
    subscription.add(
      request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ rows, total }) => {
          if (scope !== this.listingScope()) {
            this.getClients();
            return;
          }
          if (statusFiltered) {
            this.allRows = rows;
            this.applyStatusFilter();
          } else if (rows.length === 0 && this.currentPage > 0) {
            this.currentPage = Math.max(0, Math.ceil(total / this.pageSize) - 1);
            this.getClients();
          } else {
            this.showRows(rows, total);
          }
        },
        error: () => {
          this.isLoading = false;
          this.loadError = true;
          this.cdr.markForCheck();
        }
      })
    );
  }

  private fetchClients(page: number, size: number, expectedTotal?: number) {
    return this.clientService.searchByText(this.filterText, page, size, this.sortAttribute, this.sortDirection).pipe(
      map((result: any) => ({
        rows: validateListingPage(result?.content, result?.totalElements, page * size, size, expectedTotal),
        total: result.totalElements as number
      }))
    );
  }

  /** Native text search has no status predicate. Collect larger, bounded pages for an exact filtered count. */
  private loadAllClients() {
    return this.fetchClients(0, FILTER_PAGE_SIZE).pipe(
      switchMap(({ rows, total }) => {
        const pageCount = Math.ceil(total / FILTER_PAGE_SIZE);
        if (pageCount <= 1) return of({ rows, total });
        const pages = Array.from({ length: pageCount - 1 }, (_, index) => index + 1);
        return from(pages).pipe(
          mergeMap(
            (page) =>
              this.fetchClients(page, FILTER_PAGE_SIZE, total).pipe(map((result) => ({ page, rows: result.rows }))),
            MAX_PARALLEL_REQUESTS
          ),
          toArray(),
          map((chunks) => {
            const allRows = rows.concat(chunks.sort((a, b) => a.page - b.page).flatMap((chunk) => chunk.rows));
            addListingIds(new Set(), allRows);
            return { rows: allRows, total };
          })
        );
      })
    );
  }

  private applyStatusFilter() {
    const filtered = this.allRows.filter((row) => {
      const severity = this.severity(row);
      return severity !== 'neutral' && this.selectedStatuses.includes(severity);
    });
    this.currentPage = Math.min(this.currentPage, Math.max(0, Math.ceil(filtered.length / this.pageSize) - 1));
    const start = this.currentPage * this.pageSize;
    this.showRows(filtered.slice(start, start + this.pageSize), filtered.length);
  }

  private showRows(rows: any[], total: number) {
    this.totalRows = total;
    this.dataSource.data = rows;
    this.existsClientsToFilter = rows.length > 0;
    this.notExistsClientsToFilter = rows.length === 0;
    this.isLoading = false;
    this.cdr.markForCheck();
  }

  private resetPaginator() {
    this.currentPage = 0;
    this.getClients();
  }
}
