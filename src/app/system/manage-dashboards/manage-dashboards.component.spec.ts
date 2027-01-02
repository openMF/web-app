/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { AccountingService } from '../../accounting/accounting.service';
import { SystemService } from '../system.service';
import { ManageDashboardsComponent } from './manage-dashboards.component';

const REPORT = '/runreports/Active Loans - Summary';

/** Answers of the server. A missing entry fails with status 500. */
type Answers = (request: HttpRequest<unknown>) => object | undefined;

const count = (totalFilteredRecords: number) => ({ totalFilteredRecords, pageItems: [] as unknown[] });

const loanRow = (activeLoans: number, principalOutstanding: number | null, symbol = '$') => ({
  'Office/Branch': 'Office',
  Currency: symbol,
  'No. Active Loans': activeLoans,
  'Principal Outstanding': principalOutstanding
});

const SYMBOLS: Record<string, string> = { USD: '$', COP: '$', EUR: '€' };
const currencies = (...codes: string[]) => ({
  selectedCurrencyOptions: codes.map((code) => ({ code, displaySymbol: SYMBOLS[code] }))
});

const usdLoans = [
  loanRow(54, 3905367.22),
  loanRow(10, 424980.96)
];
const copLoans = [loanRow(3, 9000000)];
const eurLoans = [loanRow(2, 13611.13, '€')];

const bank: Answers = (request) => {
  switch (request.url) {
    case '/clients':
      return count(request.params.get('status') === 'active' ? 364 : 525);
    case '/currencies':
      return currencies('USD', 'COP', 'EUR', 'XOF');
    case REPORT:
      return {
        '-1': [
          ...usdLoans,
          ...copLoans,
          ...eurLoans,
          loanRow(0, null, 'XOF')
        ],
        USD: usdLoans,
        COP: copLoans
      }[request.params.get('R_currencyId')!];
    case '/savingsaccounts':
      return count(248);
    case '/fixeddepositaccounts':
      return count(25);
    case '/recurringdepositaccounts':
      return count(9);
    case '/accounts/share':
      return count(7);
    default:
      return undefined;
  }
};

const emptyBank: Answers = (request) => {
  if (request.url === '/currencies') return currencies('USD');
  return request.url === REPORT ? [] : count(0);
};

describe('ManageDashboardsComponent', () => {
  let fixture: ComponentFixture<ManageDashboardsComponent>;
  let component: ManageDashboardsComponent;
  let http: HttpTestingController;
  let requests: HttpRequest<unknown>[];
  const snackBar = { open: jest.fn() };

  /** Answers all waiting requests, and the requests that follow from the answers. */
  const answer = (answers: Answers) => {
    for (let open = http.match(() => true); open.length; open = http.match(() => true)) {
      open.forEach((test) => {
        // A failed request cancels the other requests for the same card.
        if (test.cancelled) return;
        requests.push(test.request);
        const body = answers(test.request);
        if (body) {
          test.flush(body);
        } else {
          test.flush('', { status: 500, statusText: 'Server Error' });
        }
      });
    }
    fixture.detectChanges();
  };

  const cards = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.kpi-card')).map((card) =>
      card.textContent!.replace(/\s+/g, ' ').trim()
    );

  beforeEach(() => {
    jest.clearAllMocks();
    requests = [];
    TestBed.configureTestingModule({
      imports: [
        ManageDashboardsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: SystemService, useValue: { getRoles: () => of([]) } },
        {
          provide: AccountingService,
          useValue: {
            getOffices: () =>
              of([
                { id: 1, name: 'Head Office', hierarchy: '.' },
                { id: 2, name: 'Branch', hierarchy: '.2.' }
              ])
          }
        }
      ]
    }).overrideProvider(MatSnackBar, { useValue: snackBar });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ManageDashboardsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('shows the figures that Fineract returns', () => {
    answer(bank);

    expect(component.clientsKpi).toEqual({ total: 525, active: 364 });
    expect(component.loansKpi!.activeLoans).toBe(69);
    expect(component.shareAccounts).toBe(7);
    const [
      clients,
      loans,
      deposits,
      shares
    ] = cards();
    expect(clients).toContain('525');
    expect(clients).toContain('364');
    expect(loans).toContain('69');
    expect(deposits).toContain('248');
    expect(shares).toContain('7');
  });

  it('keeps currencies with the same symbol apart and leaves out unused currencies', () => {
    answer(bank);

    expect(component.loansKpi!.principalOutstanding).toEqual([
      { currency: 'USD', amount: expect.closeTo(4330348.18, 2) },
      { currency: 'COP', amount: 9000000 },
      { currency: 'EUR', amount: 13611.13 }
    ]);
    // Only the currencies that share a symbol need their own run of the report.
    const runs = requests.filter(({ url }) => url === REPORT).map(({ params }) => params.get('R_currencyId'));
    expect(runs).toEqual([
      '-1',
      'USD',
      'COP'
    ]);
    expect(cards()[1]).toContain('USD 4,330,348.18');
    expect(cards()[1]).toContain('COP 9,000,000.00');
  });

  it('still counts the loans when Fineract rejects currency codes (1.15 and 1.16)', () => {
    answer((request) => ([
        'USD',
        'COP'
      ].includes(request.params.get('R_currencyId') ?? '') ? undefined : bank(request)));

    expect(component.loansKpi).toEqual({
      activeLoans: 69,
      principalOutstanding: [
        { currency: '$', amount: null },
        { currency: 'EUR', amount: 13611.13 }
      ]
    });
    expect(cards()[1]).toContain('$ labels.text.No Data');
  });

  it('reads the column names that Fineract uses on PostgreSQL', () => {
    answer((request) =>
      request.url === REPORT
        ? [{ currency: '€', 'No. Active                    Loans': 2, 'Principal Outstanding': 13611.13 }]
        : bank(request)
    );

    expect(component.loansKpi).toEqual({
      activeLoans: 2,
      principalOutstanding: [{ currency: 'EUR', amount: 13611.13 }]
    });
  });

  it('shows no negative savings count when an account is added between the requests', () => {
    answer((request) => (request.url === '/savingsaccounts' ? count(33) : bank(request)));

    expect(component.depositsKpi).toEqual({ total: 33, savings: null, fixed: 25, recurring: 9 });
    expect(cards()[2]).toContain('labels.heading.Savings: labels.text.No Data');
  });

  it('shows "No Data" when the total is 0 but the list has a record', () => {
    answer((request) =>
      request.url === '/accounts/share' ? { totalFilteredRecords: 0, pageItems: [{ id: 1 }] } : bank(request)
    );

    expect(component.shareAccounts).toBeNull();
  });

  it('never reads a figure from the HTTP cache', () => {
    answer(bank);

    expect(requests.length).toBeGreaterThan(0);
    requests.forEach(({ context }) => expect(context.get(BYPASS_HTTP_CACHE)).toBe(true));
  });

  it('does not count fixed and recurring deposits twice', () => {
    answer(bank);

    expect(component.depositsKpi).toEqual({ total: 248, savings: 214, fixed: 25, recurring: 9 });
  });

  it('shows 0 for a bank with no data', () => {
    answer(emptyBank);

    expect(component.clientsKpi).toEqual({ total: 0, active: 0 });
    expect(component.loansKpi).toEqual({ activeLoans: 0, principalOutstanding: [] });
    expect(component.depositsKpi).toEqual({ total: 0, savings: 0, fixed: 0, recurring: 0 });
    expect(component.shareAccounts).toBe(0);
    cards().forEach((card) => expect(card).not.toContain('No Data'));
  });

  it('shows "No Data" and no update time when all requests fail', () => {
    component.fetchLiveInstitutionalData(true);
    answer(() => undefined);

    expect(cards()).toHaveLength(4);
    cards().forEach((card) => {
      expect(card).toContain('No Data');
      expect(card).not.toMatch(/\d/);
    });
    expect(component.lastUpdatedTime).toBe('');
    expect(snackBar.open).not.toHaveBeenCalled();
    expect(component.isLoading).toBe(false);
  });

  it('keeps the other figures when one request fails', () => {
    answer((request) => (request.url === REPORT ? undefined : bank(request)));

    expect(component.loansKpi).toBeNull();
    expect(component.clientsKpi).toEqual({ total: 525, active: 364 });
    expect(component.shareAccounts).toBe(7);
  });

  it('handles a failed loan report on the page, but keeps the handling of an expired session', () => {
    answer(bank);

    const reports = requests.filter((request) => request.url === REPORT);
    expect(reports).toHaveLength(3);
    reports.forEach(({ context }) => {
      expect(context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
      expect(context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    });
  });

  it('shows "No Data" when an answer has another format', () => {
    answer((request) => {
      if (request.url === REPORT) return [{ Office: 'Head Office' }];
      return request.url === '/clients' ? {} : bank(request);
    });

    expect(component.loansKpi).toBeNull();
    expect(component.clientsKpi).toBeNull();
  });

  it('filters clients and loans by office, and hides the figures that cannot be filtered', () => {
    answer(bank);
    requests = [];

    component.selectedOfficeId = '2';
    component.onOfficeChange();
    expect(component.depositsKpi).toBeNull();
    answer(bank);

    const byUrl = (url: string) => requests.filter((request) => request.url === url);
    byUrl('/clients').forEach((request) => expect(request.params.get('underHierarchy')).toBe('.2.'));
    byUrl(REPORT).forEach((request) => expect(request.params.get('R_officeId')).toBe('2'));
    expect(byUrl('/clients')).toHaveLength(2);
    expect(byUrl(REPORT)).toHaveLength(3);
    expect(byUrl('/savingsaccounts')).toHaveLength(0);
    expect(byUrl('/accounts/share')).toHaveLength(0);
    expect(cards()[2]).toContain('No Data');
    expect(cards()[3]).toContain('No Data');
  });

  it('ignores a late answer for the previous office', () => {
    const late = http.match((request) => request.url === '/clients');

    component.selectedOfficeId = '2';
    component.onOfficeChange();

    expect(late.every((test) => test.cancelled)).toBe(true);
    answer(bank);
    expect(component.clientsKpi).toEqual({ total: 525, active: 364 });
  });

  it('confirms a manual refresh only when all figures were loaded', () => {
    component.fetchLiveInstitutionalData(true);
    answer(bank);
    expect(snackBar.open).toHaveBeenCalledTimes(1);

    const incomplete: Answers[] = [
      (request) => (request.url === '/clients' ? undefined : bank(request)),
      (request) => (request.params.get('R_currencyId') === 'USD' ? undefined : bank(request)),
      (request) => (request.url === '/savingsaccounts' ? count(33) : bank(request))
    ];
    incomplete.forEach((answers) => {
      component.fetchLiveInstitutionalData(true);
      answer(answers);
      expect(snackBar.open).toHaveBeenCalledTimes(1);
    });

    component.selectedOfficeId = '2';
    component.fetchLiveInstitutionalData(true);
    answer(bank);
    expect(snackBar.open).toHaveBeenCalledTimes(2);
  });
});
