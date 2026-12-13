/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PageLoaderComponent } from 'app/shared/page-loader/page-loader.component';
import { LoanPortfolioWorkbook } from './loan-portfolio-xlsx';
import { LoansComponent } from './loans.component';
import { LoansService } from './loans.service';
import { LoanPortfolioQuery } from './models/loan-portfolio.model';
import { environment } from '../../environments/environment';

const loan = (id: number, status: object = { id: 300, active: true, value: 'Active' }) => ({
  id,
  status,
  clientName: `Synthetic Borrower ${id}`,
  clientId: id,
  clientOfficeId: (id % 2) + 1,
  loanProductId: (id % 2) + 1,
  principal: 1534.75,
  currency: { code: 'USD' }
});

const pageOf = (pageItems: ReturnType<typeof loan>[], totalFilteredRecords: number) => ({
  pageItems,
  totalFilteredRecords
});

describe('LoansComponent listing', () => {
  let fixture: ComponentFixture<LoansComponent>;
  let component: LoansComponent;
  let searchLoanPortfolio: jest.Mock<(request: LoanPortfolioQuery) => Observable<any>>;
  let getOffices: jest.Mock<() => Observable<{ id: number; name: string }[]>>;

  beforeEach(async () => {
    searchLoanPortfolio = jest.fn(() => of(pageOf([], 0)));
    getOffices = jest.fn(() => of([]));
    await TestBed.configureTestingModule({
      imports: [
        LoansComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideAnimationsAsync(),
        provideRouter([]),
        {
          provide: LoansService,
          useValue: {
            searchLoanPortfolio,
            getOffices,
            getLoanProducts: () => of([]),
            getLoanDataTables: () => of([])
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId: 1, permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();
    fixture = TestBed.createComponent(LoansComponent);
    component = fixture.componentInstance;
  });

  it('renders an exact first page and waits for the selected next page', () => {
    const later = new Subject<any>();
    const first = Array.from({ length: 50 }, (_, index) => loan(index + 1));
    searchLoanPortfolio.mockImplementation(({ offset }) => (offset === 0 ? of(pageOf(first, 51)) : later));

    fixture.detectChanges();

    expect(searchLoanPortfolio).toHaveBeenCalledTimes(1);
    expect(searchLoanPortfolio).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 0, limit: 50, includeClosed: false })
    );
    expect(component.pagedLoans).toHaveLength(50);
    expect(component.totalRows).toBe(51);

    component.goToPage(1);
    expect(searchLoanPortfolio).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50, limit: 50 }));
    expect(component.dataComplete).toBe(false);
    expect(component.pageLoading).toBe(true);
    expect(component.pagedLoans).toHaveLength(0);
    later.next(pageOf([loan(51)], 51));
    expect(component.pagedLoans.map(({ id }) => id)).toEqual([51]);
    expect(component.totalRows).toBe(51);
  });

  it('shows no search hint when the loans load as the page opens', () => {
    fixture.detectChanges();

    expect(searchLoanPortfolio).toHaveBeenCalled();
    expect(component.awaitingQuery).toBe(false);
    expect(fixture.nativeElement.querySelector('.query-hint').hidden).toBe(true);
  });

  it('requests one visible page when the initial rows fill it', () => {
    const rows = Array.from({ length: 50 }, (_, index) => loan(index + 1));
    searchLoanPortfolio.mockReturnValue(of(pageOf(rows, 45000)));

    fixture.detectChanges();

    expect(searchLoanPortfolio).toHaveBeenCalledTimes(1);
    expect(searchLoanPortfolio).toHaveBeenCalledWith(expect.objectContaining({ offset: 0, limit: 50 }));
    expect(component.pagedLoans).toHaveLength(50);
    expect(component.pageLoading).toBe(false);
    expect(component.dataComplete).toBe(true);
  });

  it('uses backend counts and requests a direct offset for unfiltered all-status navigation', () => {
    searchLoanPortfolio.mockImplementation(({ offset, limit }) =>
      of(
        pageOf(
          Array.from({ length: limit }, (_, index) => loan(offset + index + 1)),
          250
        )
      )
    );
    component.showClosedAccounts = true;
    fixture.detectChanges();

    expect(component.dataComplete).toBe(true);
    expect(component.totalRows).toBe(250);
    component.goToPage(4);
    expect(
      searchLoanPortfolio.mock.calls.map(([request]) => [
        request.offset,
        request.limit,
        request.includeClosed
      ])
    ).toEqual([
      [
        0,
        50,
        true
      ],
      [
        200,
        50,
        true
      ]
    ]);
    expect(component.pagedLoans[0].id).toBe(201);
  });

  it('preserves the closed, withdrawn and rejected exclusions and includes pending and overpaid loans', () => {
    const statuses = [
      { id: 400 },
      { id: 500 },
      { id: 600 },
      { id: 601 },
      { id: 602 },
      { pendingApproval: true },
      { waitingForDisbursal: true },
      { overpaid: true },
      { active: true }
    ];
    const allRows = statuses.map((status, index) => loan(index + 1, status));
    searchLoanPortfolio.mockImplementation(({ includeClosed }) => {
      const rows = includeClosed ? allRows : allRows.slice(5);
      return of(pageOf(rows, rows.length));
    });
    fixture.detectChanges();

    expect(component.pagedLoans.map(({ id }) => id)).toEqual([
      6,
      7,
      8,
      9
    ]);
    component.toggleShowClosed();
    expect(component.pagedLoans).toHaveLength(statuses.length);
  });

  it('rejects a duplicate inside a page without presenting an exact total', () => {
    searchLoanPortfolio.mockReturnValue(
      of(
        pageOf(
          [
            loan(1),
            loan(1)
          ],
          2
        )
      )
    );
    fixture.detectChanges();

    expect(component.loadError).toBe(true);
    expect(component.dataComplete).toBe(false);
    expect(component.pagedLoans).toHaveLength(0);
    expect(component.canExport).toBe(false);
  });

  it('recovers from an initial failure and only then shows an authoritative empty state', () => {
    searchLoanPortfolio.mockReturnValueOnce(throwError(() => new Error('Failed first page')));
    fixture.detectChanges();
    expect(component.loadError).toBe(true);
    expect(component.dataComplete).toBe(false);

    component.retryLoans();
    expect(component.loadError).toBe(false);
    expect(component.dataComplete).toBe(true);
    expect(component.totalRows).toBe(0);
  });

  it('cancels obsolete requests on filter changes and destruction', () => {
    const first = new Subject<any>();
    const second = new Subject<any>();
    searchLoanPortfolio.mockReturnValueOnce(first).mockReturnValueOnce(second);

    fixture.detectChanges();
    component.onOfficeChange(1);
    expect(first.observed).toBe(false);
    expect(second.observed).toBe(true);
    first.next(pageOf([loan(1)], 1));
    expect(component.pagedLoans).toHaveLength(0);
    fixture.destroy();
    expect(second.observed).toBe(false);
  });

  it('requests global sorting from the server with one request per direction', () => {
    searchLoanPortfolio.mockImplementation(({ offset, limit, sort }) =>
      of(
        pageOf(
          Array.from({ length: limit }, (_, index) =>
            loan(sort?.direction === 'desc' ? 150 - offset - index : offset + index + 1)
          ),
          150
        )
      )
    );
    fixture.detectChanges();

    component.setSort('borrower');
    component.setSort('borrower');

    expect(searchLoanPortfolio).toHaveBeenCalledTimes(3);
    expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
      expect.objectContaining({
        offset: 0,
        limit: 50,
        sort: { field: { column: 'borrower' }, direction: 'desc' }
      })
    );
    expect(component.totalRows).toBe(150);
    expect(component.pagedLoans[0].id).toBe(150);
  });

  it('combines office and product on the server and preserves the query across offsets', () => {
    searchLoanPortfolio.mockImplementation(({ offset, limit, officeId, productId }) => {
      const total = officeId === 3 && productId === 17 ? 51 : 100000;
      return of(
        pageOf(
          Array.from({ length: Math.min(limit, total - offset) }, (_, index) => loan(offset + index + 1)),
          total
        )
      );
    });
    fixture.detectChanges();
    component.onOfficeChange(3);
    component.onLoanProductChange(17);
    expect(component.totalRows).toBe(51);
    component.goToLastPage();
    expect(searchLoanPortfolio).toHaveBeenCalledTimes(4);
    expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
      expect.objectContaining({
        offset: 50,
        limit: 50,
        officeId: 3,
        productId: 17,
        includeClosed: false
      })
    );
    expect(component.pagedLoans.map(({ id }) => id)).toEqual([51]);
  });

  describe('when MIFOS_PRELOAD_LOANS is false', () => {
    const defaultPreload = environment.preloadLoans;

    beforeEach(() => {
      environment.preloadLoans = false;
      jest.useFakeTimers();
    });

    afterEach(() => {
      environment.preloadLoans = defaultPreload;
      jest.useRealTimers();
    });

    it('loads no loans when the page opens and shows the search hint', () => {
      fixture.detectChanges();

      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      expect(component.pageLoading).toBe(false);
      expect(component.hasResults).toBe(false);
      expect(component.awaitingQuery).toBe(true);
      const hint: HTMLElement = fixture.nativeElement.querySelector('.query-hint');
      expect(hint.hidden).toBe(false);
      expect(hint.textContent).toContain('labels.text.Search or set a filter to see loans');
      expect(fixture.nativeElement.querySelector('.empty-state').hidden).toBe(true);
    });

    it('loads the loans after the user searches', () => {
      searchLoanPortfolio.mockReturnValue(of(pageOf([loan(2)], 1)));
      fixture.detectChanges();

      component.onSearchInput('Synthetic Borrower 2');
      jest.advanceTimersByTime(200);

      expect(searchLoanPortfolio).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'synthetic borrower 2', offset: 0, limit: 50 })
      );
      expect(component.pagedLoans.map((row) => row.id)).toEqual([2]);
      expect(component.awaitingQuery).toBe(false);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.query-hint').hidden).toBe(true);
    });

    it('loads the loans after the user selects an office', () => {
      searchLoanPortfolio.mockReturnValue(of(pageOf([loan(2)], 1)));
      fixture.detectChanges();

      component.onOfficeChange(1);

      expect(searchLoanPortfolio).toHaveBeenCalledWith(expect.objectContaining({ officeId: 1, offset: 0, limit: 50 }));
      expect(component.pagedLoans.map((row) => row.id)).toEqual([2]);
    });

    it('stops loading when the user clears the search', () => {
      searchLoanPortfolio.mockReturnValue(
        of(
          pageOf(
            [
              loan(1),
              loan(2)
            ],
            2
          )
        )
      );
      fixture.detectChanges();
      component.onSearchInput('Synthetic');
      jest.advanceTimersByTime(200);
      searchLoanPortfolio.mockClear();

      component.onSearchInput('');
      jest.advanceTimersByTime(200);

      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      expect(component.hasResults).toBe(false);
      expect(component.pageLoading).toBe(false);
      expect(component.awaitingQuery).toBe(true);
      fixture.detectChanges();
      // The loans of the cleared search are all loaded, but the page must not say that no loan was found.
      expect(fixture.nativeElement.querySelector('.empty-state').hidden).toBe(true);
    });

    it('cancels the datatable request when the user removes the only datatable filter', () => {
      const loansService: any = TestBed.inject(LoansService);
      loansService.getLoanDataTables = () =>
        of([
          {
            registeredTableName: 'loan_extra',
            columnHeaderData: [
              { columnName: 'loan_id', columnDisplayType: 'INTEGER' },
              { columnName: 'score', columnDisplayType: 'STRING' }
            ]
          }
        ]);
      const datatableRows = new Subject<any>();
      searchLoanPortfolio.mockImplementation(({ filters }) => (filters.length ? datatableRows : of(pageOf([], 0))));
      fixture.detectChanges();
      component.toggleAddFilterMenu();
      component.addFilter('dt:loan_extra:score');
      const [filter] = component.activeFilters;
      component.updateFilterText(filter, 'gold');
      jest.advanceTimersByTime(200);
      expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
        expect.objectContaining({
          filters: [{ field: { table: 'loan_extra', column: 'score' }, text: 'gold' }]
        })
      );
      expect(datatableRows.observed).toBe(true);
      searchLoanPortfolio.mockClear();

      component.removeFilter(filter.uid);

      expect(datatableRows.observed).toBe(false);
      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      expect(component.awaitingQuery).toBe(true);
    });
  });

  it('starts the search only at 3 characters and shows a hint before that', () => {
    jest.useFakeTimers();
    try {
      searchLoanPortfolio.mockImplementation(({ search }) =>
        search
          ? of(pageOf([loan(2)], 1))
          : of(
              pageOf(
                [
                  loan(1),
                  loan(2),
                  loan(3)
                ],
                3
              )
            )
      );
      fixture.detectChanges();
      const requests = searchLoanPortfolio.mock.calls.length;
      const input: HTMLInputElement = fixture.nativeElement.querySelector('.search input');
      const typeSearch = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      };

      typeSearch(' b ');
      jest.advanceTimersByTime(200);
      fixture.detectChanges();
      expect(component.searchTooShort).toBe(true);
      expect(component.filterText).toBe('');
      expect(component.pageLoading).toBe(false);
      expect(component.pagedLoans).toHaveLength(3);
      expect(fixture.nativeElement.querySelector('.search-hint')).not.toBeNull();

      typeSearch('Borrower 2');
      jest.advanceTimersByTime(200);
      fixture.detectChanges();
      expect(component.searchTooShort).toBe(false);
      expect(component.filterText).toBe('borrower 2');
      expect(component.pagedLoans.map((row) => row.id)).toEqual([2]);
      expect(fixture.nativeElement.querySelector('.search-hint')).toBeNull();

      typeSearch('Bo');
      jest.advanceTimersByTime(200);
      expect(component.filterText).toBe('');
      expect(component.pagedLoans).toHaveLength(3);
      expect(searchLoanPortfolio.mock.calls.length).toBe(requests + 2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancels a pending search without a new page request when the text gets shorter than 3 characters again', () => {
    jest.useFakeTimers();
    try {
      searchLoanPortfolio.mockImplementation(({ offset, limit }) =>
        of(
          pageOf(
            Array.from({ length: limit }, (_, index) => loan(offset + index + 1)),
            120
          )
        )
      );
      component.showClosedAccounts = true;
      fixture.detectChanges();
      const requests = searchLoanPortfolio.mock.calls.length;
      const shownBefore = component.pagedLoans;
      const input: HTMLInputElement = fixture.nativeElement.querySelector('.search input');
      const typeSearch = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      };

      typeSearch('abc');
      jest.advanceTimersByTime(100);
      expect(component.pageLoading).toBe(true);
      expect(component.pagedLoans).toHaveLength(0);
      typeSearch('ab');
      jest.advanceTimersByTime(200);

      expect(component.filterText).toBe('');
      expect(component.pageLoading).toBe(false);
      expect(component.pagedLoans).toBe(shownBefore);
      expect(component.dataComplete).toBe(true);
      expect(searchLoanPortfolio.mock.calls.length).toBe(requests);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects overlong search input and retries only after it is corrected', () => {
    jest.useFakeTimers();
    try {
      const allowed = 'a'.repeat(200);
      fixture.detectChanges();
      searchLoanPortfolio.mockClear();
      const input: HTMLInputElement = fixture.nativeElement.querySelector('.search input');
      input.value = allowed;
      input.dispatchEvent(new Event('input'));
      input.value = allowed + 'a';
      input.dispatchEvent(new Event('input'));
      jest.advanceTimersByTime(200);
      component.retryLoans();
      fixture.detectChanges();

      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(fixture.nativeElement.querySelector('#loan-search-hint').textContent).toContain('validation.maxLength');

      input.value = allowed;
      input.dispatchEvent(new Event('input'));
      jest.advanceTimersByTime(200);
      expect(searchLoanPortfolio).toHaveBeenCalledTimes(1);
      expect(searchLoanPortfolio).toHaveBeenCalledWith(expect.objectContaining({ search: allowed }));

      component.onSearchInput('İ'.repeat(101));
      component.retryLoans();
      expect(component.searchTooLong).toBe(true);
      expect(searchLoanPortfolio).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('reloads when filters change before a pending search is cancelled', () => {
    jest.useFakeTimers();
    try {
      searchLoanPortfolio.mockImplementation(({ productId }) => of(pageOf([loan(productId ?? 1)], 1)));
      fixture.detectChanges();
      searchLoanPortfolio.mockClear();

      component.onSearchInput('Synthetic');
      component.onLoanProductChange(2);
      component.onSearchInput('');
      jest.advanceTimersByTime(200);

      expect(searchLoanPortfolio).toHaveBeenCalledTimes(1);
      expect(searchLoanPortfolio).toHaveBeenCalledWith(expect.objectContaining({ search: '', productId: 2 }));
      expect(component.pagedLoans[0].id).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('blocks reversed numeric bounds and sends ordered and one-sided ranges', () => {
    jest.useFakeTimers();
    try {
      fixture.detectChanges();
      component.addFilter('principal');
      const [filter] = component.activeFilters;
      searchLoanPortfolio.mockClear();

      component.updateFilterNumber(filter, 'min', '200');
      component.updateFilterNumber(filter, 'max', '100');
      jest.advanceTimersByTime(200);
      component.retryLoans();
      fixture.detectChanges();

      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.active-filter [role="status"]').textContent).toContain(
        'recordListing.invalidNumberRange'
      );

      component.updateFilterNumber(filter, 'max', '300');
      jest.advanceTimersByTime(200);
      expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: [{ field: { column: 'principal' }, min: 200, max: 300 }] })
      );
      component.updateFilterNumber(filter, 'max', '');
      jest.advanceTimersByTime(200);
      expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: [{ field: { column: 'principal' }, min: 200, max: null }] })
      );
      searchLoanPortfolio.mockClear();
      component.updateFilterNumber(filter, 'min', '1.1e-24');
      jest.advanceTimersByTime(200);
      component.retryLoans();
      fixture.detectChanges();
      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.active-filter [role="status"]').textContent).toContain(
        'recordListing.unsupportedNumberBound'
      );
      component.updateFilterNumber(filter, 'min', '1e-24');
      jest.advanceTimersByTime(200);
      expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: [{ field: { column: 'principal' }, min: 1e-24, max: null }] })
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('blocks overlong column text and reversed dates on retry while accepting their boundaries', () => {
    jest.useFakeTimers();
    try {
      fixture.detectChanges();
      component.addFilter('accountNo');
      component.addFilter('std:submittedDate');
      const [
        text,
        date
      ] = component.activeFilters;
      searchLoanPortfolio.mockClear();
      component.updateFilterText(text, 'x'.repeat(201));
      component.updateFilterDate(date, 'from', '2026-01-02');
      component.updateFilterDate(date, 'to', '2026-01-01');
      jest.advanceTimersByTime(200);
      component.retryLoans();
      fixture.detectChanges();

      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      const errors = fixture.nativeElement.querySelectorAll('.active-filter [role="status"]');
      expect(errors[0].textContent).toContain('validation.maxLength');
      expect(errors[1].textContent).toContain('recordListing.invalidDateRange');

      component.updateFilterText(text, 'x'.repeat(200));
      component.retryLoans();
      expect(searchLoanPortfolio).not.toHaveBeenCalled();
      component.updateFilterDate(date, 'to', '2026-01-02');
      jest.advanceTimersByTime(200);
      expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
        expect.objectContaining({
          filters: [
            { field: { column: 'accountNo' }, text: 'x'.repeat(200) },
            { field: { column: 'std:submittedDate' }, from: '2026-01-02', to: '2026-01-02' }
          ]
        })
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('rebuilds Office cells on a matching-key restore without requesting another page', () => {
    const offices = new Subject<{ id: number; name: string }[]>();
    getOffices.mockReturnValue(offices);
    searchLoanPortfolio.mockReturnValue(of(pageOf([loan(1)], 1)));
    fixture.detectChanges();
    component.toggleColumn('std:office');
    searchLoanPortfolio.mockClear();

    component.onSearchInput('Synthetic');
    offices.next([{ id: 2, name: 'Office Two' }]);
    component.onSearchInput('');

    expect(searchLoanPortfolio).not.toHaveBeenCalled();
    expect(component.pagedLoans[0]._cells['std:office']).toBe('Office Two');
  });

  it('waits for Office data before exporting that column and reports a failed lookup', async () => {
    const offices = new Subject<{ id: number; name: string }[]>();
    getOffices.mockReturnValue(offices);
    searchLoanPortfolio.mockReturnValue(of(pageOf([loan(1)], 1)));
    fixture.detectChanges();
    component.toggleColumn('std:office');
    searchLoanPortfolio.mockClear();

    const exportResult = component.exportToXlsx();
    expect(component.exporting).toBe(true);
    expect(searchLoanPortfolio).not.toHaveBeenCalled();

    offices.error(new Error('Office lookup failed'));
    await exportResult;
    expect(component.exportError).toBe(true);
    expect(searchLoanPortfolio).not.toHaveBeenCalled();
  });

  it('limits legacy datatable selections and counts an active filter even after its column is removed', () => {
    const tableId = (index: number) => `dt:table_${index}:note`;
    fixture.detectChanges();
    component.dtTables = Array.from({ length: 18 }, (_, index) => ({
      name: `table_${index}`,
      label: `Table ${index}`,
      columns: [{ name: 'note', label: 'Note', type: 'STRING' }]
    }));
    component['visibleColumnIds'] = Array.from({ length: 17 }, (_, index) => tableId(index));
    component['onColumnsChanged']();
    expect(searchLoanPortfolio.mock.lastCall[0].columns).toHaveLength(16);
    expect(component.loadError).toBe(false);

    const persist = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
    try {
      component.addFilter(tableId(0));
      component.toggleColumn(tableId(0));
      component.toggleColumn(tableId(16));
      component.toggleColumn(tableId(17));
      expect(component.isColumnVisible(tableId(17))).toBe(false);
      component.clearAllFilters();
      component.toggleColumn(tableId(17));
      expect(component.isColumnVisible(tableId(17))).toBe(true);
      expect(searchLoanPortfolio.mock.lastCall[0].columns).toHaveLength(16);
    } finally {
      persist.mockRestore();
    }
  });

  it('resets to the first page when a column change flushes a pending filter edit', () => {
    searchLoanPortfolio.mockImplementation(({ offset, limit }) =>
      of(
        pageOf(
          Array.from({ length: limit }, (_, index) => loan(offset + index + 1)),
          100
        )
      )
    );
    fixture.detectChanges();
    component.goToPage(1);
    component.toggleColumn('std:office');
    expect(searchLoanPortfolio.mock.lastCall[0].offset).toBe(50);

    component.addFilter('accountNo');
    component.updateFilterText(component.activeFilters[0], 'WB-');
    component.toggleColumn('std:office');
    expect(searchLoanPortfolio.mock.lastCall[0]).toMatchObject({
      offset: 0,
      filters: [{ field: { column: 'accountNo' }, text: 'WB-' }]
    });
  });

  it('loads the loans again when a pending search is cancelled after the user changed', () => {
    jest.useFakeTimers();
    try {
      searchLoanPortfolio.mockReturnValue(
        of(
          pageOf(
            [
              loan(1),
              loan(2)
            ],
            2
          )
        )
      );
      fixture.detectChanges();
      const authService: any = TestBed.inject(AuthenticationService);
      authService.getCredentials = () => ({ userId: 2, permissions: ['ALL_FUNCTIONS'] });
      searchLoanPortfolio.mockClear();

      component.onSearchInput('Synthetic');
      component.onSearchInput('');

      expect(searchLoanPortfolio).toHaveBeenCalled();
      expect(component.pageLoading).toBe(false);
      expect(component.pagedLoans.map((row) => row.id)).toEqual([
        1,
        2
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('WEB-1556 status labels', () => {
    const catalog = (locale: string) =>
      JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations', `${locale}.json`), 'utf8'));
    const statuses = [
      {
        id: 100,
        code: 'loanStatusType.submitted.and.pending.approval',
        value: 'Submitted and pending approval',
        pendingApproval: true
      },
      { id: 200, code: 'loanStatusType.approved', value: 'Approved' },
      { id: 300, code: 'loanStatusType.active', value: 'Active', active: true },
      { id: 700, code: 'loanStatusType.overpaid', value: 'Overpaid', overpaid: true }
    ];
    let translate: TranslateService;

    const pills = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('.status-pill'));
    const labels = () => pills().map((pill) => pill.querySelector('.label').textContent.trim());

    beforeEach(() => {
      translate = TestBed.inject(TranslateService);
      for (const locale of [
        'en-US',
        'es-MX',
        'de-DE',
        'fr-FR'
      ]) {
        translate.setTranslation(locale, catalog(locale));
      }
      searchLoanPortfolio.mockReturnValue(
        of(
          pageOf(
            statuses.map((status, index) => loan(index + 1, status)),
            statuses.length
          )
        )
      );
    });

    it('localizes the status pill and its tooltip from the Fineract status code', () => {
      translate.use('es-MX');
      fixture.detectChanges();

      expect(labels()).toEqual([
        'Aprobación pendiente',
        'Aprobado',
        'Activo',
        'Sobrepagado'
      ]);
      expect(pills().map((pill) => pill.getAttribute('title'))).toEqual(labels());
      expect(pills().map((pill) => pill.classList.contains('active'))).toEqual([
        false,
        false,
        true,
        false
      ]);
    });

    it('updates the visible statuses on a language change without fetching the loans again', () => {
      translate.use('es-MX');
      fixture.detectChanges();
      const requests = searchLoanPortfolio.mock.calls.length;

      for (const locale of [
        'en-US',
        'de-DE',
        'fr-FR',
        'es-MX'
      ]) {
        translate.use(locale);
        fixture.detectChanges();
        const status = catalog(locale).labels.status;
        expect(labels()).toEqual([
          status['Submitted and pending approval'],
          status.Approved,
          status.Active,
          status.Overpaid
        ]);
      }
      expect(searchLoanPortfolio).toHaveBeenCalledTimes(requests);
    });

    it('exports the localized status but sorts and filters on the authoritative Fineract value', () => {
      translate.use('es-MX');
      fixture.detectChanges();
      const pending = component.pagedLoans[0];

      expect(component['exportCellValue'](pending, { id: 'status' } as never)).toBe('Aprobación pendiente');
      expect(component['exportCellValue']({ ...pending, status: undefined }, { id: 'status' } as never)).toBe('');
      translate.use('en-US');
      expect(component['exportCellValue'](pending, { id: 'status' } as never)).toBe('Submitted and pending approval');
      component.setSort('status');
      expect(searchLoanPortfolio).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sort: { field: { column: 'status' }, direction: 'asc' }
        })
      );
      expect(pending.status.value).toBe('Submitted and pending approval');
      expect(component.pagedLoans.map((row) => row._severity)).toEqual([
        'pending',
        'neutral',
        'active',
        'pending'
      ]);
    });

    it('cancels the current workbook when the language changes', async () => {
      translate.use('es-MX');
      fixture.detectChanges();
      const pending = new Subject<ReturnType<typeof pageOf>>();
      searchLoanPortfolio.mockReturnValueOnce(pending);
      const exportResult = component.exportToXlsx();
      expect(pending.observed).toBe(true);

      translate.use('en-US');

      expect(pending.observed).toBe(false);
      await exportResult;
      expect(component.exporting).toBe(false);
      expect(component.exportError).toBe(false);
    });
  });
});

describe('LoanPortfolioWorkbook', () => {
  it('reserves the footer and rejects a UTF-8 worksheet at the ZIP32 size limit', () => {
    const ascii = new LoanPortfolioWorkbook(['Account']);
    const sample = new LoanPortfolioWorkbook(['Account']);
    const headerSize = sample['worksheetBytes'];
    ascii.addRow(['x']);
    sample.addRow(['€']);
    expect(sample['worksheetBytes'] - ascii['worksheetBytes']).toBe(2);

    const rowBytes = sample['worksheetBytes'] - headerSize;
    const availableBeforeRow = 0xffffffff - '</sheetData></worksheet>'.length - rowBytes;
    const allowed = new LoanPortfolioWorkbook(['Account']);
    allowed['worksheetBytes'] = availableBeforeRow - 1;
    allowed.addRow(['€']);
    expect(allowed.finish().size).toBeGreaterThan(0);

    const blocked = new LoanPortfolioWorkbook(['Account']);
    blocked['worksheetBytes'] = availableBeforeRow;
    const push = jest.spyOn(blocked['sheet'], 'push');
    expect(() => blocked.addRow(['€'])).toThrow('worksheet size limit');
    expect(push).not.toHaveBeenCalled();
  });
});
