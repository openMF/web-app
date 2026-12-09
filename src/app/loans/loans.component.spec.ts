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
import { LoansComponent } from './loans.component';
import { LoansService } from './loans.service';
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
  let getLoansPage: jest.Mock<(offset: number, limit: number) => Observable<any>>;

  beforeEach(async () => {
    getLoansPage = jest.fn(() => of(pageOf([], 0)));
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
            getLoansPage,
            getOffices: () => of([]),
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

  it('renders an ordered prefix while its next page is still in flight', () => {
    const later = new Subject<any>();
    const first = Array.from({ length: 50 }, (_, index) => loan(index + 1, index === 4 ? { id: 600 } : undefined));
    getLoansPage.mockImplementation((offset) => (offset === 0 ? of(pageOf(first, 51)) : later));

    fixture.detectChanges();

    expect(component.pagedLoans).toHaveLength(49);
    expect(getLoansPage).toHaveBeenNthCalledWith(1, 0, 50);
    expect(getLoansPage).toHaveBeenNthCalledWith(2, 50, 500);
    expect(component.dataComplete).toBe(false);
    expect(component.pageLoading).toBe(true);
    later.next(pageOf([loan(51)], 51));
    later.complete();
    expect(component.pagedLoans).toHaveLength(50);
    expect(component.dataComplete).toBe(true);
    expect(component.totalRows).toBe(50);
  });

  it('shows no search hint when the loans load as the page opens', () => {
    fixture.detectChanges();

    expect(getLoansPage).toHaveBeenCalled();
    expect(component.awaitingQuery).toBe(false);
    expect(fixture.nativeElement.querySelector('.query-hint').hidden).toBe(true);
  });

  it('requests one visible page when the initial rows fill it', () => {
    const rows = Array.from({ length: 50 }, (_, index) => loan(index + 1));
    getLoansPage.mockReturnValue(of(pageOf(rows, 45000)));

    fixture.detectChanges();

    expect(getLoansPage).toHaveBeenCalledTimes(1);
    expect(getLoansPage).toHaveBeenCalledWith(0, 50);
    expect(component.pagedLoans).toHaveLength(50);
    expect(component.pageLoading).toBe(false);
    expect(component.dataComplete).toBe(false);
  });

  it('uses backend counts and requests a direct offset for unfiltered all-status navigation', () => {
    getLoansPage.mockImplementation((offset, limit) =>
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
    expect(getLoansPage.mock.calls).toEqual([
      [
        0,
        50
      ],
      [
        200,
        50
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
    getLoansPage.mockReturnValue(
      of(
        pageOf(
          statuses.map((status, index) => loan(index + 1, status)),
          statuses.length
        )
      )
    );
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

  it('rejects a duplicate across offsets and keeps the verified prefix visibly incomplete', () => {
    const first = Array.from({ length: 50 }, (_, index) => loan(index + 1, index === 0 ? { id: 600 } : undefined));
    getLoansPage.mockImplementation((offset) => of(pageOf(offset === 0 ? first : [loan(1)], 51)));
    fixture.detectChanges();

    expect(component.loadError).toBe(true);
    expect(component.dataComplete).toBe(false);
    expect(component.pagedLoans).toHaveLength(49);
    expect(component.canExport).toBe(false);
  });

  it('recovers from an initial failure and only then shows an authoritative empty state', () => {
    getLoansPage.mockReturnValueOnce(throwError(() => new Error('Failed first page')));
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
    getLoansPage.mockReturnValueOnce(first).mockReturnValueOnce(second);

    fixture.detectChanges();
    component.onOfficeChange(1);
    expect(first.observed).toBe(false);
    expect(second.observed).toBe(true);
    first.next(pageOf([loan(1)], 1));
    expect(component.pagedLoans).toHaveLength(0);
    fixture.destroy();
    expect(second.observed).toBe(false);
  });

  it('sorts across all pages even when the first page already has enough matches', () => {
    getLoansPage.mockImplementation((offset, limit) =>
      of(
        pageOf(
          Array.from({ length: Math.min(limit, 150 - offset) }, (_, index) => loan(index + offset + 1)),
          150
        )
      )
    );
    fixture.detectChanges();

    component.setSort('borrower');
    component.setSort('borrower');

    expect(getLoansPage.mock.calls).toEqual([
      [
        0,
        50
      ],
      [
        50,
        500
      ]
    ]);
    expect(component.totalRows).toBe(150);
    expect(component.pagedLoans[0].id).toBe(150);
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

      expect(getLoansPage).not.toHaveBeenCalled();
      expect(component.pageLoading).toBe(false);
      expect(component.hasResults).toBe(false);
      expect(component.awaitingQuery).toBe(true);
      const hint: HTMLElement = fixture.nativeElement.querySelector('.query-hint');
      expect(hint.hidden).toBe(false);
      expect(hint.textContent).toContain('labels.text.Search or set a filter to see loans');
      expect(fixture.nativeElement.querySelector('.empty-state').hidden).toBe(true);
    });

    it('loads the loans after the user searches', () => {
      getLoansPage.mockReturnValue(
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

      component.onSearchInput('Synthetic Borrower 2');
      jest.advanceTimersByTime(200);

      expect(getLoansPage).toHaveBeenCalled();
      expect(component.pagedLoans.map((row) => row.id)).toEqual([2]);
      expect(component.awaitingQuery).toBe(false);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.query-hint').hidden).toBe(true);
    });

    it('loads the loans after the user selects an office', () => {
      getLoansPage.mockReturnValue(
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

      component.onOfficeChange(1);

      expect(getLoansPage).toHaveBeenCalled();
      expect(component.pagedLoans.map((row) => row.id)).toEqual([2]);
    });

    it('stops loading when the user clears the search', () => {
      getLoansPage.mockReturnValue(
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
      getLoansPage.mockClear();

      component.onSearchInput('');
      jest.advanceTimersByTime(200);

      expect(getLoansPage).not.toHaveBeenCalled();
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
      loansService.queryLoanDatatableRows = jest.fn(() => datatableRows);
      getLoansPage.mockReturnValue(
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
      component.toggleAddFilterMenu();
      component.addFilter('dt:loan_extra:score');
      const [filter] = component.activeFilters;
      component.updateFilterText(filter, 'gold');
      jest.advanceTimersByTime(200);
      expect(loansService.queryLoanDatatableRows).toHaveBeenCalled();
      expect(datatableRows.observed).toBe(true);
      getLoansPage.mockClear();

      component.removeFilter(filter.uid);

      expect(datatableRows.observed).toBe(false);
      expect(getLoansPage).not.toHaveBeenCalled();
      expect(component.awaitingQuery).toBe(true);
    });
  });

  it('starts the search only at 3 characters and shows a hint before that', () => {
    jest.useFakeTimers();
    try {
      getLoansPage.mockReturnValue(
        of(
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
      const requests = getLoansPage.mock.calls.length;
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
      expect(getLoansPage.mock.calls.length).toBe(requests);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancels a pending search without a new page request when the text gets shorter than 3 characters again', () => {
    jest.useFakeTimers();
    try {
      getLoansPage.mockImplementation((offset, limit) =>
        of(
          pageOf(
            Array.from({ length: limit }, (_, index) => loan(offset + index + 1)),
            120
          )
        )
      );
      component.showClosedAccounts = true;
      fixture.detectChanges();
      const requests = getLoansPage.mock.calls.length;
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
      expect(getLoansPage.mock.calls.length).toBe(requests);
    } finally {
      jest.useRealTimers();
    }
  });

  it('loads the loans again when a pending search is cancelled after the user changed', () => {
    jest.useFakeTimers();
    try {
      getLoansPage.mockReturnValue(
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
      getLoansPage.mockClear();

      component.onSearchInput('Synthetic');
      component.onSearchInput('');

      expect(getLoansPage).toHaveBeenCalled();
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
      getLoansPage.mockReturnValue(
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
      const requests = getLoansPage.mock.calls.length;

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
      expect(getLoansPage).toHaveBeenCalledTimes(requests);
    });

    it('exports the localized status but sorts and filters on the authoritative Fineract value', () => {
      translate.use('es-MX');
      fixture.detectChanges();
      const pending = component.pagedLoans[0];

      expect(component['exportCellValue'](pending, { id: 'status' } as never)).toBe('Aprobación pendiente');
      expect(component['exportCellValue']({ ...pending, status: undefined }, { id: 'status' } as never)).toBe('');
      translate.use('en-US');
      expect(component['exportCellValue'](pending, { id: 'status' } as never)).toBe('Submitted and pending approval');
      expect(component['sortKey'](pending, 'status')).toBe('Submitted and pending approval');
      expect(pending._search).toContain('submitted and pending approval');
      expect(component.pagedLoans.map((row) => row._severity)).toEqual([
        'pending',
        'neutral',
        'active',
        'pending'
      ]);
    });
  });
});
