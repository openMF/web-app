/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanChargeAmortizationPeriod, LoanDeferredCharge } from 'app/loans/models/loan-charge-amortization.model';
import { SettingsService } from 'app/settings/settings.service';
import { ChargeAmortizationTabComponent } from './charge-amortization-tab.component';
import en from '../../../../assets/translations/en-US.json';
import de from '../../../../assets/translations/de-DE.json';

registerLocaleData(localeDe);

const USD = { code: 'USD', name: 'US Dollar', decimalPlaces: 2 };
const LOAN = {
  id: 47,
  currency: USD,
  charges: [
    { id: 11, name: 'Origination Fee' },
    { id: 12, name: 'Application Fee' },
    { id: 13, name: 'Processing Fee' }
  ]
};

const fee = (loanChargeId: number, values: Partial<LoanDeferredCharge> = {}): LoanDeferredCharge => ({
  loanChargeId,
  amount: 30,
  adjustment: 0,
  recognized: 20.22,
  unrecognized: 9.78,
  chargedOff: 0,
  date: '2026-11-01',
  ...values
});
const FEES = [
  fee(11),
  fee(13, { amount: 20, recognized: 20, unrecognized: 0 })
];

const periods = (projected: number[], actual: number[]): { periods: LoanChargeAmortizationPeriod[] } => ({
  periods: projected.map((projectedAmount, index) => ({
    period: index + 1,
    fromDate: [
      '2026-11-01',
      '2026-12-01',
      '2027-01-01'
    ][index],
    dueDate: [
      '2026-12-01',
      '2027-01-01',
      '2027-02-01'
    ][index],
    projectedAmount,
    actualAmount: actual[index]
  }))
});
const ALL_FEES_SCHEDULE = periods(
  [
    23.11,
    16.78,
    10.11
  ],
  [
    0,
    0,
    40.22
  ]
);
const domainError = (code: string) => ({ errors: [{ userMessageGlobalisationCode: code }] });

describe('ChargeAmortizationTabComponent', () => {
  let fixture: ComponentFixture<ChargeAmortizationTabComponent>;
  let http: HttpTestingController;
  let parentData: BehaviorSubject<unknown>;

  function create(options: { loan?: unknown; query?: Record<string, string>; locale?: string } = {}): void {
    parentData = new BehaviorSubject<unknown>({ loanDetailsData: options.loan === undefined ? LOAN : options.loan });
    const language = options.locale === 'de' ? { code: 'de' } : { code: 'en' };
    TestBed.configureTestingModule({
      imports: [
        ChargeAmortizationTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        Dates,
        LoansService,
        { provide: LOCALE_ID, useValue: options.locale ?? 'en-US' },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language, decimals: 2 } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: { data: parentData },
            snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) }
          }
        }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('de', de);
    translate.use(language.code);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChargeAmortizationTabComponent);
    fixture.detectChanges();
  }

  const expectFees = (loanId = 47): TestRequest => http.expectOne(`/loans/${loanId}/deferred-charges`);
  const expectSchedule = (feeId?: number, loanId = 47): TestRequest =>
    http.expectOne(`/loans/${loanId}/deferred-charges${feeId ? '/' + feeId : ''}/amortization-schedule`);

  function answer(request: TestRequest, body: unknown, status = 200): void {
    request.flush(body as object, { status, statusText: 'status' });
    fixture.detectChanges();
  }

  const host = (): HTMLElement => fixture.nativeElement;
  const text = (): string => host().textContent.replace(/\s+/g, ' ');
  const tables = (): HTMLTableElement[] => Array.from(host().querySelectorAll('table'));
  const cells = (table: HTMLTableElement): string[][] =>
    Array.from(table.rows, (row) => Array.from(row.cells, (cell) => cell.textContent.trim()));

  function choose(value: number | 'all'): void {
    fixture.componentInstance.feeControl.setValue(value);
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('shows the balance of each fee with its name, and the totals', () => {
    create();
    expect(host().querySelector('[role="status"]').textContent).toContain('Loading');
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    expect(cells(tables()[0])).toEqual([
      [
        'Fee',
        'Date',
        'Amount',
        'Adjustment',
        'Recognized',
        'Deferred',
        'Charged Off Amount'
      ],
      [
        'Origination Fee',
        '01 November 2026',
        '$30.00',
        '$0.00',
        '$20.22',
        '$9.78',
        '$0.00'
      ],
      [
        'Processing Fee',
        '01 November 2026',
        '$20.00',
        '$0.00',
        '$20.00',
        '$0.00',
        '$0.00'
      ],
      [
        'Total',
        '',
        '$50.00',
        '$0.00',
        '$40.22',
        '$9.78',
        '$0.00'
      ]
    ]);
  });

  it('shows the projected and actual amount of each period, and the days the server sent', () => {
    create();
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    expect(cells(tables()[1])).toEqual([
      [
        'Period',
        'From Date',
        'Due Date',
        'Projected',
        'Actual'
      ],
      [
        '1',
        '01 November 2026',
        '01 December 2026',
        '$23.11',
        '$0.00'
      ],
      [
        '2',
        '01 December 2026',
        '01 January 2027',
        '$16.78',
        '$0.00'
      ],
      [
        '3',
        '01 January 2027',
        '01 February 2027',
        '$10.11',
        '$40.22'
      ],
      [
        'Total',
        '',
        '',
        '$50.00',
        '$40.22'
      ]
    ]);
  });

  it('reads the schedule of one fee, and of all fees again', () => {
    create();
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    choose(13);
    answer(
      expectSchedule(13),
      periods(
        [
          13.33,
          6.67,
          0
        ],
        [
          0,
          0,
          20
        ]
      )
    );
    expect(cells(tables()[1])[4]).toEqual([
      'Total',
      '',
      '',
      '$20.00',
      '$20.00'
    ]);

    choose('all');
    answer(expectSchedule(), ALL_FEES_SCHEDULE);
    expect(cells(tables()[1])[4]).toEqual([
      'Total',
      '',
      '',
      '$50.00',
      '$40.22'
    ]);
  });

  it('cancels the pending schedule when another fee is chosen', () => {
    create();
    answer(expectFees(), FEES);
    const all = expectSchedule();
    choose(11);
    const first = expectSchedule(11);
    choose(13);

    expect(all.cancelled).toBe(true);
    expect(first.cancelled).toBe(true);
    expect(tables()).toHaveLength(1);
    answer(
      expectSchedule(13),
      periods(
        [
          13.33,
          6.67,
          0
        ],
        [
          0,
          0,
          20
        ]
      )
    );
    expect(text()).toContain('$13.33');
  });

  it('starts with the fee of the address, and with all fees when the loan does not have it', () => {
    create({ query: { loanChargeId: '13' } });
    answer(expectFees(), FEES);
    expectSchedule(13);
    expect(fixture.componentInstance.feeControl.value).toBe(13);

    TestBed.resetTestingModule();
    create({ query: { loanChargeId: '999' } });
    answer(expectFees(), FEES);
    expectSchedule();
    expect(fixture.componentInstance.feeControl.value).toBe('all');
  });

  it('does not ask which fee when there is only one', () => {
    create();
    answer(expectFees(), [fee(11)]);
    answer(
      expectSchedule(),
      periods(
        [
          9.78,
          10.11,
          10.11
        ],
        [
          0,
          0,
          20.22
        ]
      )
    );

    expect(host().querySelector('mat-select')).toBeNull();
    expect(tables()).toHaveLength(2);
  });

  it('shows the loan charge id when the same fee is on the loan twice', () => {
    create({
      loan: {
        ...LOAN,
        charges: [
          { id: 20, name: 'Insurance Fee' },
          { id: 21, name: 'Insurance Fee' },
          { id: 22, name: 'Origination Fee' }
        ]
      }
    });
    answer(expectFees(), [
      fee(20),
      fee(21),
      fee(22)
    ]);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    const names = cells(tables()[0]).map((row) => row[0]);
    expect(names).toEqual([
      'Fee',
      'Insurance Fee #20',
      'Insurance Fee #21',
      'Origination Fee',
      'Total'
    ]);
  });

  it('still shows a fee that is missing from the charges of the loan', () => {
    create({ loan: { ...LOAN, charges: null } });
    answer(expectFees(), [fee(11)]);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    expect(cells(tables()[0])[1][0]).toBe('Fee #11');
  });

  it('shows an adjusted fee, and zero for an amount the server left out', () => {
    create();
    answer(expectFees(), [
      fee(13, { amount: 20, adjustment: 10, recognized: 10, unrecognized: 0, chargedOff: undefined })
    ]);
    answer(expectSchedule(), { periods: [{ period: 1, fromDate: '2026-11-01', dueDate: '2026-12-01' }] });

    expect(cells(tables()[0])[1].slice(2)).toEqual([
      '$20.00',
      '$10.00',
      '$10.00',
      '$0.00',
      '$0.00'
    ]);
    expect(cells(tables()[1])[1].slice(3)).toEqual([
      '$0.00',
      '$0.00'
    ]);
  });

  it('says that the actual amounts include the charged off amount, only when they do', () => {
    const note = en.labels.text['Actual amounts include the charged off amount'];
    create();
    answer(expectFees(), [
      fee(11, { recognized: 19.89, unrecognized: 0, chargedOff: 10.11 }),
      fee(13, { amount: 20, recognized: 20, unrecognized: 0 })
    ]);
    answer(
      expectSchedule(),
      periods(
        [
          23.11,
          16.78,
          10.11
        ],
        [
          0,
          50,
          0
        ]
      )
    );
    expect(text()).toContain(note);

    choose(13);
    answer(
      expectSchedule(13),
      periods(
        [
          13.33,
          6.67,
          0
        ],
        [
          0,
          20,
          0
        ]
      )
    );
    expect(text()).not.toContain(note);

    choose(11);
    answer(
      expectSchedule(11),
      periods(
        [
          9.78,
          10.11,
          10.11
        ],
        [
          0,
          19.89,
          0
        ]
      )
    );
    expect(text()).not.toContain(note);
  });

  it.each([
    [[]],
    [null]
  ])('says that the loan has no deferred fee income when the answer is %p', (body) => {
    create();
    answer(expectFees(), body);

    expect(text()).toContain('This loan has no deferred fee income.');
    expect(tables()).toHaveLength(0);
  });

  it.each([
    [null],
    [{}],
    [{ periods: null }],
    [{ periods: [] }]
  ])('says that there is no data when the schedule is %p', (body) => {
    create();
    answer(expectFees(), FEES);
    answer(expectSchedule(), body);

    expect(tables()).toHaveLength(1);
    expect(text()).toContain('No Data Found');
  });

  it.each([
    {
      name: 'a server without the feature',
      status: 404,
      body: null as unknown,
      message: 'This loan has no deferred fee income.'
    },
    {
      name: 'a loan product without charge amortization',
      status: 403,
      body: domainError('error.msg.loan.is.not.enabled.charge.amortization'),
      message: 'This loan has no deferred fee income.'
    },
    {
      name: 'a user without permission',
      status: 403,
      body: domainError('error.msg.not.authorized'),
      message: 'You do not have permission to view the charge amortization.'
    }
  ])('shows a message without Retry for $name', ({ status, body, message }) => {
    create();
    answer(expectFees(), body, status);

    expect(text()).toContain(message);
    expect(host().querySelector('button')).toBeNull();
  });

  it('loads again after a server error', () => {
    create();
    answer(expectFees(), null, 500);
    expect(host().querySelector('[role="alert"]').textContent).toContain(
      'The charge amortization could not be loaded.'
    );

    host().querySelector('button').click();
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);
    expect(host().querySelector('[role="alert"]')).toBeNull();
    expect(tables()).toHaveLength(2);
  });

  it('keeps the chosen fee when its schedule is loaded again after an error', () => {
    create();
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);
    choose(13);
    answer(expectSchedule(13), null, 500);
    expect(tables()).toHaveLength(1);

    host().querySelector<HTMLButtonElement>('[role="alert"] button').click();
    answer(expectFees(), FEES);
    answer(
      expectSchedule(13),
      periods(
        [
          13.33,
          6.67,
          0
        ],
        [
          0,
          0,
          20
        ]
      )
    );
    expect(fixture.componentInstance.feeControl.value).toBe(13);
  });

  it('keeps the balances when the server has no schedule for the effective rate', () => {
    create();
    answer(expectFees(), FEES);
    answer(expectSchedule(), domainError('error.msg.loan.deferred.charge.schedule.effective.rate.not.supported'), 403);

    expect(tables()).toHaveLength(1);
    expect(text()).toContain(
      'The server does not provide a schedule for fees that are calculated with the effective rate.'
    );
    expect(host().querySelector('button')).toBeNull();
    expect(host().querySelector('mat-select')).not.toBeNull();
  });

  it('drops the fees and pending requests of the previous loan', () => {
    create();
    answer(expectFees(), FEES);
    choose(13);
    http.match(() => true);
    parentData.next({ loanDetailsData: { ...LOAN, id: 48, charges: [{ id: 15, name: 'Service Fee' }] } });
    fixture.detectChanges();
    expect(text()).not.toContain('Processing Fee');

    answer(expectFees(48), [fee(15)]);
    answer(expectSchedule(undefined, 48), ALL_FEES_SCHEDULE);
    expect(text()).toContain('Service Fee');
    expect(fixture.componentInstance.feeControl.value).toBe('all');
  });

  it('cancels the fees of the previous loan that are still loading', () => {
    create();
    const previous = expectFees();
    parentData.next({ loanDetailsData: { ...LOAN, id: 48 } });
    expect(previous.cancelled).toBe(true);
    expectFees(48);
  });

  it('reads nothing for a Working Capital loan or without a loan', () => {
    create({ query: { productType: 'working-capital' } });
    http.expectNone(() => true);
    expect(text()).toContain('This loan has no deferred fee income.');

    TestBed.resetTestingModule();
    create({ loan: null });
    http.expectNone(() => true);
  });

  it('uses the decimals of the currency', () => {
    create({ loan: { ...LOAN, currency: { code: 'JPY', name: 'Yen', decimalPlaces: 0 } } });
    answer(expectFees(), [fee(11, { amount: 3000, recognized: 2022, unrecognized: 978 })]);
    answer(
      expectSchedule(),
      periods(
        [
          978,
          1011,
          1011
        ],
        [
          0,
          0,
          2022
        ]
      )
    );
    expect(cells(tables()[1])[4]).toEqual([
      'Total',
      '',
      '',
      '¥3,000',
      '¥2,022'
    ]);
  });

  it('shows labels, dates and amounts in another language', () => {
    create({ locale: 'de' });
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    expect(cells(tables()[1])[2].slice(1, 3)).toEqual([
      '01 Dezember 2026',
      '01 Januar 2027'
    ]);
    expect(cells(tables()[1])[1][3].replace(/\s/g, ' ')).toBe('23,11 $');
    expect(text()).toContain('Gebührenamortisation');
  });

  it('names the tables and the scroll areas for a screen reader', () => {
    create();
    answer(expectFees(), FEES);
    answer(expectSchedule(), ALL_FEES_SCHEDULE);

    const regions = Array.from(host().querySelectorAll('[role="region"]'));
    expect(regions.map((region) => region.getAttribute('aria-label'))).toEqual([
      'Charge Amortization',
      'Amortization Schedule'
    ]);
    expect(regions.every((region) => region.getAttribute('tabindex') === '0')).toBe(true);
    expect(tables().every((table) => !!table.getAttribute('aria-label'))).toBe(true);
  });

  it('stops listening and cancels the pending request when it is closed', () => {
    create();
    const pending = expectFees();
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
    expect(parentData.observed).toBe(false);
  });
});
