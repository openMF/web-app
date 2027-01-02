/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, Location } from '@angular/common';
import { PageLoaderComponent } from 'app/shared/page-loader/page-loader.component';
import { SettingsService } from 'app/settings/settings.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ClientsComponent, DEBOUNCE_MS } from './clients.component';
import { ClientsService } from './clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TranslateModule } from '@ngx-translate/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDownload, faPlus, faStop } from '@fortawesome/free-solid-svg-icons';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { environment } from '../../environments/environment';

describe('ClientsComponent — debounce search', () => {
  let component: ClientsComponent;
  let fixture: ComponentFixture<ClientsComponent>;
  let clientsService: jest.Mocked<ClientsService>;

  const emptyPage = { content: [] as any[], totalElements: 0, numberOfElements: 0 };

  beforeEach(async () => {
    jest.useFakeTimers();

    clientsService = {
      searchByText: jest.fn(() => of(emptyPage))
    } as any;

    const authService = { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) } as any;

    await TestBed.configureTestingModule({
      imports: [
        ClientsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ClientsService, useValue: clientsService },
        { provide: AuthenticationService, useValue: authService },
        provideAnimationsAsync(),
        provideRouter([])
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faDownload, faPlus, faStop);

    fixture = TestBed.createComponent(ClientsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    // Reset call count from ngOnInit (preloadClients may trigger a call)
    clientsService.searchByText.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the same search and page when the list opens again from the same history entry', () => {
    clientsService.searchByText.mockReturnValue(
      of({ content: Array.from({ length: 50 }, (_, i) => ({ id: i + 1 })), totalElements: 51 } as any)
    );
    component.search('amara');
    clientsService.searchByText.mockReturnValue(of({ content: [{ id: 51 }], totalElements: 51 } as any));
    component.goToPage(1);
    clientsService.searchByText.mockClear();
    fixture.destroy();

    fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();

    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('amara', 1, 50, '', '', []);
    expect(fixture.nativeElement.querySelector('.search input').value).toBe('amara');
  });

  it('opens the full list when the history entry was saved by another user', () => {
    component.search('amara');
    clientsService.searchByText.mockClear();
    fixture.destroy();
    (TestBed.inject(AuthenticationService).getCredentials as jest.Mock).mockReturnValue({
      userId: 2,
      permissions: ['ALL_FUNCTIONS']
    });

    fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();

    expect(clientsService.searchByText).toHaveBeenCalledWith('', 0, 50, '', '', []);
    expect(fixture.nativeElement.querySelector('.search input').value).toBe('');
  });

  it('opens the full list from a new history entry', () => {
    component.search('amara');
    clientsService.searchByText.mockClear();
    fixture.destroy();
    TestBed.inject(Location).go('/clients');

    fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();

    expect(clientsService.searchByText).toHaveBeenCalledWith('', 0, 50, '', '', []);
  });

  it('should not search before 500 ms have elapsed', () => {
    component.onSearchInput('amara');
    jest.advanceTimersByTime(DEBOUNCE_MS - 1);
    expect(clientsService.searchByText).not.toHaveBeenCalled();
  });

  it('should search after 500 ms pause', () => {
    component.onSearchInput('amara');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('amara', 0, expect.any(Number), '', '', []);
  });

  it('should reset the timer on rapid typing and fire only once', () => {
    component.onSearchInput('k');
    jest.advanceTimersByTime(200);
    component.onSearchInput('ka');
    jest.advanceTimersByTime(200);
    component.onSearchInput('kwame');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('kwame', 0, expect.any(Number), '', '', []);
  });

  it('should ignore duplicate consecutive values', () => {
    component.onSearchInput('agaba');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    component.onSearchInput('agaba');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
  });

  it('should search immediately when Enter is pressed', () => {
    component.search('bob');
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('bob', 0, expect.any(Number), '', '', []);
  });

  it('should not fire a second request when Enter is pressed while debounce is pending', () => {
    component.onSearchInput('kofi');
    jest.advanceTimersByTime(200);
    component.search('kofi');
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
  });

  it('does not replay pending text after the search is cleared', () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.search input');
    input.value = 'obsolete';
    component.onSearchInput(input.value);
    component.clearSearch(input);
    jest.advanceTimersByTime(DEBOUNCE_MS);

    expect(clientsService.searchByText).not.toHaveBeenCalled();
    expect(component.filterText).toBe('');
    expect(component.isLoading).toBe(false);
  });

  it('loads the full list when a committed search is cleared', () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.search input');
    input.value = 'amara';
    component.onSearchInput(input.value);
    jest.advanceTimersByTime(DEBOUNCE_MS);
    component.clearSearch(input);

    expect(clientsService.searchByText.mock.calls.map((call) => call[0])).toEqual([
      'amara',
      ''
    ]);
    expect(component.filterText).toBe('');
  });

  it('should search correctly with non-ASCII characters', () => {
    component.onSearchInput('مريم');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('مريم', 0, expect.any(Number), '', '', []);
  });

  const typeSearch = (value: string) => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.search input');
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('does not search for fewer than 3 characters and shows a hint', () => {
    typeSearch(' ab ');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    fixture.detectChanges();

    expect(clientsService.searchByText).not.toHaveBeenCalled();
    expect(component.isLoading).toBe(false);
    expect(component.searchTooShort).toBe(true);
    expect(fixture.nativeElement.querySelector('.search-hint')).not.toBeNull();
  });

  it('does not search for fewer than 3 characters when Enter is pressed', () => {
    component.search('ab');
    expect(clientsService.searchByText).not.toHaveBeenCalled();
  });

  it('cancels a pending search without a request when the text gets shorter than 3 characters again', () => {
    fixture.detectChanges();
    const shownBefore = {
      exists: component.existsClientsToFilter,
      notExists: component.notExistsClientsToFilter
    };

    typeSearch('abc');
    jest.advanceTimersByTime(DEBOUNCE_MS / 2);
    expect(component.isLoading).toBe(true);
    typeSearch('ab');
    expect(component.isLoading).toBe(false);
    jest.advanceTimersByTime(DEBOUNCE_MS);

    expect(clientsService.searchByText).not.toHaveBeenCalled();
    expect(component.filterText).toBe('');
    expect({ exists: component.existsClientsToFilter, notExists: component.notExistsClientsToFilter }).toEqual(
      shownBefore
    );
  });

  it('loads the list again when a pending search is cancelled after the user changed', () => {
    typeSearch('amara');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    clientsService.searchByText.mockClear();
    const authService: any = TestBed.inject(AuthenticationService);
    authService.getCredentials.mockReturnValue({ userId: 2, permissions: ['ALL_FUNCTIONS'] });

    typeSearch('amaraz');
    typeSearch('amara');

    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('amara', 0, expect.any(Number), '', '', []);
    expect(component.isLoading).toBe(false);
  });

  it('does not retry a failed load for text with fewer than 3 characters', () => {
    clientsService.searchByText.mockImplementationOnce(() => throwError(() => new Error('Failed load')) as any);
    component.retryClients();
    expect(component.loadError).toBe(true);
    clientsService.searchByText.mockClear();

    typeSearch('ab');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    component.search('ab');
    expect(clientsService.searchByText).not.toHaveBeenCalled();
    expect(component.loadError).toBe(true);

    component.search('abc');
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('abc', 0, expect.any(Number), '', '', []);
  });

  it('goes back to the full list when the text gets shorter than 3 characters', () => {
    typeSearch('abc');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    typeSearch('ab');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    fixture.detectChanges();

    expect(clientsService.searchByText.mock.calls.map((call) => call[0])).toEqual([
      'abc',
      ''
    ]);
    expect(component.filterText).toBe('');
    expect(fixture.nativeElement.querySelector('.search-hint')).not.toBeNull();

    fixture.nativeElement.querySelector('.search-clear').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.search-hint')).toBeNull();
  });

  it('should not search during IME composition but should search on compositionend', () => {
    const inputEl: HTMLInputElement = fixture.nativeElement.querySelector('.search input');

    inputEl.dispatchEvent(new CompositionEvent('compositionstart'));
    fixture.detectChanges();

    // Partial composition — input fires but should be suppressed
    inputEl.value = 'مر';
    inputEl.dispatchEvent(new Event('input'));
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).not.toHaveBeenCalled();

    // Composition ends with final value
    inputEl.value = 'مريم';
    inputEl.dispatchEvent(new CompositionEvent('compositionend'));
    fixture.detectChanges();

    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('مريم', 0, expect.any(Number), '', '', []);
  });

  it('should not fire debounced search after component is destroyed', () => {
    component.onSearchInput('carol');
    fixture.destroy();
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(clientsService.searchByText).not.toHaveBeenCalled();
  });
});

describe('ClientsComponent — status filter', () => {
  let component: ClientsComponent;
  let fixture: ComponentFixture<ClientsComponent>;
  let clientsService: jest.Mocked<ClientsService>;

  let tenant: string;

  const statusRow = (id: number, code: string): any => ({
    id,
    displayName: `Client ${id}`,
    accountNumber: `${id}`,
    externalId: `EXT-${id}`,
    officeName: 'Head Office',
    legalForm: { id: 1 },
    status: { code, value: 'Active' }
  });

  const pageOf = (rows: any[]) => ({
    content: rows,
    totalElements: rows.length,
    numberOfElements: rows.length
  });

  const ACTIVE_ROWS = Array.from({ length: 220 }, (_, i) => statusRow(i + 1, 'clientStatusType.active'));
  const PENDING_ROWS = Array.from({ length: 30 }, (_, i) => statusRow(1000 + i, 'clientStatusType.pending'));
  const CLOSED_ROWS = Array.from({ length: 12 }, (_, i) => statusRow(2000 + i, 'clientStatusType.closed'));
  const REJECTED_ROWS = Array.from({ length: 4 }, (_, i) => statusRow(3000 + i, 'clientStatusType.rejected'));
  const ALL_ROWS = [
    ...ACTIVE_ROWS,
    ...PENDING_ROWS,
    ...CLOSED_ROWS,
    ...REJECTED_ROWS
  ];

  /** Mimics the server paginating a dataset for any (page, size) pair. */
  const paginating = (all: any[]) =>
    jest.fn((_text: string, page: number, size: number, _sort = '', _direction = '', statuses: string[] = []) => {
      const filtered = all.filter((row) => {
        const key = row.status.code.split('.').slice(1).join('_').toUpperCase();
        return statuses.length === 0 || statuses.includes(key);
      });
      const start = page * size;
      const content = filtered.slice(start, start + size);
      return of({ content, totalElements: filtered.length, numberOfElements: content.length });
    });

  beforeEach(async () => {
    tenant = 'default';
    clientsService = {
      searchByText: jest.fn(() => of(pageOf([])))
    } as any;

    const authService = { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) } as any;

    await TestBed.configureTestingModule({
      imports: [
        ClientsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: {
            get tenantIdentifier() {
              return tenant;
            }
          }
        },
        { provide: ClientsService, useValue: clientsService },
        { provide: AuthenticationService, useValue: authService },
        provideAnimationsAsync(),
        provideRouter([])
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faDownload, faPlus, faStop);

    fixture = TestBed.createComponent(ClientsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    // Reset call count from ngOnInit (preloadClients may trigger a call)
    clientsService.searchByText.mockClear();
  });

  it('exposes the four status buckets aligned with the row severity classes', () => {
    expect(component.statusFilterOptions.map((o) => o.key)).toEqual([
      'active',
      'pending',
      'closed',
      'rejected'
    ]);
    expect(component.statusFilterOptions.map((o) => o.labelKey)).toEqual([
      'labels.status.Active',
      'labels.status.Pending',
      'labels.status.Closed',
      'labels.status.Rejected'
    ]);
  });

  it('renders the status filter control without any selection by default', () => {
    const select = fixture.nativeElement.querySelector('.status-filter mat-select');
    expect(select).toBeTruthy();
    expect(component.selectedStatuses).toEqual([]);
    expect(fixture.nativeElement.querySelector('.status-filter-clear')).toBeNull();
  });

  it('fetches only the requested page and exact count when a single status is selected', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);

    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('', 0, 50, '', '', ['ACTIVE']);

    expect(component.totalRows).toBe(220);
    expect(component.dataSource.data).toHaveLength(50);
    expect(component.dataSource.data[0].displayName).toBe('Client 1');
    expect(component.existsClientsToFilter).toBe(true);
    expect(component.isLoading).toBe(false);
  });

  it('combines multiple selected status buckets', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange([
      'active',
      'pending'
    ]);

    expect(component.totalRows).toBe(250);
    expect(component.dataSource.data).toHaveLength(50);
  });

  it('keeps the filter consistent while requesting exactly one server page at a time', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    expect(component.totalRows).toBe(220);

    clientsService.searchByText.mockClear();

    component.goToPage(1);
    expect(component.currentPage).toBe(1);
    expect(clientsService.searchByText).toHaveBeenCalledWith('', 1, 50, '', '', ['ACTIVE']);
    expect(component.dataSource.data).toHaveLength(50);
    expect(component.dataSource.data[0].displayName).toBe('Client 51');

    // Last page holds the remainder (220 % 50 = 20).
    component.goToPage(4);
    expect(clientsService.searchByText).toHaveBeenNthCalledWith(2, '', 4, 50, '', '', ['ACTIVE']);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(2);
    expect(component.dataSource.data).toHaveLength(20);
    expect(component.dataSource.data[0].displayName).toBe('Client 201');
  });

  it('fetches a new bounded page when the page size changes while filtered', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    clientsService.searchByText.mockClear();

    component.onPageSizeChange(25);

    expect(clientsService.searchByText).toHaveBeenCalledWith('', 0, 25, '', '', ['ACTIVE']);
    expect(component.pageSize).toBe(25);
    expect(component.dataSource.data).toHaveLength(25);
  });

  it('combines the status filter with the current search text', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.filterText = 'amara';
    component.onStatusFilterChange(['active']);

    expect(clientsService.searchByText).toHaveBeenCalledWith('amara', 0, 50, '', '', ['ACTIVE']);
  });

  it('shows the empty state when no client matches the selected status', () => {
    clientsService.searchByText.mockImplementation(
      jest.fn((text: string, page: number, size: number) => {
        const start = page * size;
        const matching = text === 'zzz' ? [] : ALL_ROWS;
        return of(pageOf(matching.slice(start, start + size)));
      })
    );

    component.filterText = 'zzz';
    component.onStatusFilterChange(['active']);

    expect(component.totalRows).toBe(0);
    expect(component.notExistsClientsToFilter).toBe(true);
    expect(component.dataSource.data).toHaveLength(0);

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.empty-state').getAttribute('hidden')).toBeNull();
  });

  it('withholds the total after a failed later page and retries that page', () => {
    const records = Array.from({ length: 1266 }, (_, index) => statusRow(index + 1, 'clientStatusType.active'));
    const fetch = paginating(records);
    clientsService.searchByText.mockImplementation((text, page, size, sort, direction, statuses) =>
      page === 1 ? throwError(() => new Error('Failed page')) : fetch(text, page, size, sort, direction, statuses)
    );

    component.onStatusFilterChange(['active']);
    component.goToPage(1);
    expect(component.totalRows).toBe(0);
    expect(component.loadError).toBe(true);
    expect(component.notExistsClientsToFilter).toBe(false);
    expect(component.isLoading).toBe(false);
    expect(component.dataSource.data).toHaveLength(0);

    clientsService.searchByText.mockImplementation(fetch);
    component.retryClients();
    expect(component.loadError).toBe(false);
    expect(component.totalRows).toBe(1266);
    expect(component.dataSource.data).toHaveLength(50);
    expect(clientsService.searchByText).toHaveBeenLastCalledWith('', 1, 50, '', '', ['ACTIVE']);
  });

  it('requests one page for each distinct status selection and deduplicates identical selections', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    expect(component.totalRows).toBe(220);

    clientsService.searchByText.mockClear();

    component.onStatusFilterChange([
      'active',
      'pending'
    ]);
    expect(component.totalRows).toBe(250);
    component.onStatusFilterChange(['pending']);
    expect(component.totalRows).toBe(30);
    component.onStatusFilterChange(['pending']);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(2);
    expect(clientsService.searchByText).toHaveBeenLastCalledWith('', 0, 50, '', '', [
      'PENDING',
      'TRANSFER_IN_PROGRESS',
      'TRANSFER_ON_HOLD'
    ]);
  });

  it('fetches one filtered page when the search text changes while a filter is active', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    expect(component.totalRows).toBe(220);

    clientsService.searchByText.mockClear();

    component.search('amara');

    expect(clientsService.searchByText).toHaveBeenCalledWith('amara', 0, 50, '', '', ['ACTIVE']);
    expect(component.totalRows).toBe(220);
  });

  it('fetches one filtered page when the sort changes while a filter is active', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    expect(component.totalRows).toBe(220);

    clientsService.searchByText.mockClear();

    component.setSort('displayName');

    expect(clientsService.searchByText).toHaveBeenCalledWith('', 0, 50, 'displayName', 'asc', ['ACTIVE']);
    expect(component.totalRows).toBe(220);
  });

  it('rejects duplicates inside a status-filtered page even when its length agrees with the count', () => {
    const row = statusRow(1, 'clientStatusType.active');
    clientsService.searchByText.mockReturnValue(
      of(
        pageOf([
          row,
          row
        ])
      )
    );

    component.onStatusFilterChange(['active']);
    expect(component.loadError).toBe(true);
    expect(component.existsClientsToFilter).toBe(false);
  });

  it('requests a fresh filtered page when the tenant changes', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));
    component.onStatusFilterChange(['active']);
    clientsService.searchByText.mockClear();

    tenant = 'synthetic-secondary';
    component.onStatusFilterChange(['pending']);
    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(component.totalRows).toBe(30);
  });

  it('clearing the filter restores the server-side page fetch', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    expect(component.totalRows).toBe(220);

    clientsService.searchByText.mockClear();

    component.clearStatusFilter();

    expect(component.selectedStatuses).toEqual([]);
    expect(clientsService.searchByText).toHaveBeenCalledWith('', 0, 50, '', '', []);
    expect(component.totalRows).toBe(ALL_ROWS.length);
    expect(component.dataSource.data).toHaveLength(50);
  });

  it('renders a clear button with the translated aria label once a status is selected', () => {
    clientsService.searchByText.mockImplementation(paginating(ALL_ROWS));

    component.onStatusFilterChange(['active']);
    fixture.detectChanges();

    const clearBtn = fixture.nativeElement.querySelector('.status-filter-clear');
    expect(clearBtn).toBeTruthy();
    expect(clearBtn.getAttribute('aria-label')).toBe('labels.buttons.Clear status filter');

    clearBtn.click();
    expect(component.selectedStatuses).toEqual([]);
  });

  it('unsubscribes an in-flight page request when the status filter is applied', () => {
    let pending: Subject<any> | null = null;
    clientsService.searchByText.mockImplementation(
      (text: string, page: number, size: number, _sort, _direction, statuses) => {
        if (statuses.length > 0) {
          return of({ content: ACTIVE_ROWS.slice(0, size), totalElements: ACTIVE_ROWS.length });
        }
        pending = new Subject<any>();
        return pending;
      }
    );

    component.search('alpha');
    expect(pending).not.toBeNull();

    component.onStatusFilterChange(['active']);

    // The stale server-page subscription was abandoned.
    expect(pending!.observers.length).toBe(0);
  });

  it('unsubscribes an in-flight status-filtered page when a new search starts', () => {
    const inFlight: Subject<any>[] = [];
    clientsService.searchByText.mockImplementation((text: string, page: number, size: number) => {
      if (text === '' && page === 0 && size === 50) {
        const fullFetch = new Subject<any>();
        inFlight.push(fullFetch);
        return fullFetch;
      }
      return of(pageOf([]));
    });

    component.onStatusFilterChange(['active']);
    expect(inFlight).toHaveLength(1);

    component.search('kofi');

    // The stale full-set fetch was abandoned before it could resolve.
    expect(inFlight[0].observers.length).toBe(0);
  });

  describe('entity row keyboard activation', () => {
    const renderRow = () => {
      component.dataSource.data = [statusRow(7, 'clientStatusType.active')];
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.list-row') as HTMLElement;
    };

    it('exposes each rendered row as a keyboard-focusable link', () => {
      const row = renderRow();

      expect(row.getAttribute('role')).toBe('link');
      expect(row.getAttribute('tabindex')).toBe('0');
    });

    it('navigates to the row route when Enter is pressed', () => {
      const router = TestBed.inject(Router);
      const navigateByUrl = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const row = renderRow();

      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(navigateByUrl).toHaveBeenCalledTimes(1);
      expect(router.serializeUrl(navigateByUrl.mock.calls[0][0] as UrlTree)).toMatch(/\/7\/general$/);
    });

    it('navigates on Space without scrolling the page', () => {
      const router = TestBed.inject(Router);
      const navigateByUrl = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const row = renderRow();
      const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });

      row.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
      expect(router.serializeUrl(navigateByUrl.mock.calls[0][0] as UrlTree)).toMatch(/\/7\/general$/);
    });
  });
});

describe('ClientsComponent — removed Show Closed Accounts toggle', () => {
  let component: ClientsComponent;
  let fixture: ComponentFixture<ClientsComponent>;
  let clientsService: jest.Mocked<ClientsService>;

  const pageWith = (rows: any[]) => ({
    content: rows,
    totalElements: rows.length,
    numberOfElements: rows.length
  });

  beforeEach(async () => {
    clientsService = {
      searchByText: jest.fn(() => of(pageWith([])))
    } as any;

    const authService = { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) } as any;

    await TestBed.configureTestingModule({
      imports: [
        ClientsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ClientsService, useValue: clientsService },
        { provide: AuthenticationService, useValue: authService },
        provideAnimationsAsync(),
        provideRouter([])
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faDownload, faPlus, faStop);

    fixture = TestBed.createComponent(ClientsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    // Reset call count from ngOnInit (preloadClients may trigger a call)
    clientsService.searchByText.mockClear();
  });

  it('no longer renders the legacy Show Closed Accounts toggle', () => {
    expect(fixture.nativeElement.querySelector('.toggle')).toBeNull();
    expect(fixture.nativeElement.querySelector('.toggle-input')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Show Closed Accounts');
  });

  it('keeps the status dropdown as the only status filtering control', () => {
    expect(fixture.nativeElement.querySelector('.status-filter mat-select')).toBeTruthy();
  });

  it('renders closed clients returned by the server when no status filter is selected', () => {
    const closedRow = {
      id: 7,
      displayName: 'Closed Client',
      accountNumber: '7',
      officeName: 'Head Office',
      status: { code: 'clientStatusType.closed', value: 'Closed' }
    };
    clientsService.searchByText.mockImplementation(() => of(pageWith([closedRow])));

    component.search('Closed');

    expect(component.totalRows).toBe(1);
    expect(component.dataSource.data).toEqual([closedRow]);
    expect(component.existsClientsToFilter).toBe(true);

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.list-row')).toBeTruthy();
  });
});

describe('ClientsComponent — MIFOS_PRELOAD_CLIENTS', () => {
  let clientsService: jest.Mocked<ClientsService>;
  const defaultPreload = environment.preloadClients;

  const emptyPage = { content: [] as any[], totalElements: 0, numberOfElements: 0 };

  beforeEach(async () => {
    jest.useFakeTimers();
    clientsService = { searchByText: jest.fn(() => of(emptyPage)) } as any;
    await TestBed.configureTestingModule({
      imports: [
        ClientsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ClientsService, useValue: clientsService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) }
        },
        provideAnimationsAsync(),
        provideRouter([])
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDownload, faPlus, faStop);
  });

  afterEach(() => {
    environment.preloadClients = defaultPreload;
    jest.useRealTimers();
  });

  it('loads the clients when the page opens if the flag is true', () => {
    environment.preloadClients = true;
    const fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();

    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.awaitingQuery).toBe(false);
    expect(fixture.nativeElement.querySelector('.query-hint').hidden).toBe(true);
  });

  it('loads no clients until the user searches if the flag is false', () => {
    environment.preloadClients = false;
    const fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();

    expect(clientsService.searchByText).not.toHaveBeenCalled();
    expect(fixture.componentInstance.awaitingQuery).toBe(true);
    const hint: HTMLElement = fixture.nativeElement.querySelector('.query-hint');
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toContain('labels.text.Search or select a status to see clients');

    fixture.componentInstance.onSearchInput('Synthetic');
    expect(fixture.componentInstance.awaitingQuery).toBe(false);
    jest.advanceTimersByTime(DEBOUNCE_MS);
    fixture.detectChanges();

    expect(clientsService.searchByText).toHaveBeenCalledTimes(1);
    expect(clientsService.searchByText.mock.calls[0][0]).toBe('Synthetic');
    expect(hint.hidden).toBe(true);
  });

  it('waits again when the user clears the search if the flag is false', () => {
    environment.preloadClients = false;
    const fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();
    fixture.componentInstance.onSearchInput('Synthetic');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    clientsService.searchByText.mockClear();

    fixture.componentInstance.onSearchInput('');
    jest.advanceTimersByTime(DEBOUNCE_MS);
    fixture.detectChanges();

    expect(clientsService.searchByText).not.toHaveBeenCalled();
    expect(fixture.componentInstance.awaitingQuery).toBe(true);
    expect(fixture.componentInstance.isLoading).toBe(false);
    expect(fixture.componentInstance.notExistsClientsToFilter).toBe(false);
    expect(fixture.nativeElement.querySelector('.query-hint').hidden).toBe(false);
  });

  it('loads the clients when the user selects a status if the flag is false', () => {
    environment.preloadClients = false;
    const fixture = TestBed.createComponent(ClientsComponent);
    fixture.detectChanges();

    fixture.componentInstance.onStatusFilterChange(['active']);

    expect(clientsService.searchByText).toHaveBeenCalled();
    expect(fixture.componentInstance.awaitingQuery).toBe(false);
  });
});
