/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeFR from '@angular/common/locales/fr';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DateAdapter, provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { CustomDateAdapter } from 'app/core/utils/custom-date-adapter';
import { LoansService } from 'app/loans/loans.service';
import { LoanAtDate } from 'app/loans/models/loan-at-date.model';
import { MxIvaStatement } from 'app/loans/mx-iva/mx-iva-statement.model';
import { MxIvaService, MxIvaStatementResult } from 'app/loans/mx-iva/mx-iva.service';
import { SettingsService } from 'app/settings/settings.service';
import { BALANCE_ON_DATE_DELAY_MS, BalanceOnDateTabComponent } from './balance-on-date-tab.component';

describe('BalanceOnDateTabComponent', () => {
  const loan = {
    id: 4,
    currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' },
    timeline: { actualDisbursementDate: [
        2026,
        11,
        1
      ] }
  };
  const summary = {
    principalOutstanding: 200,
    interestOutstanding: 0,
    feeChargesOutstanding: 0,
    penaltyChargesOutstanding: 0,
    totalOutstanding: 200,
    totalOverdue: 0
  };

  let fixture: ComponentFixture<BalanceOnDateTabComponent>;
  let parentData$: BehaviorSubject<{ loanDetailsData: any }>;
  let dateFormat: string;
  let language: string;
  let businessDate: ReturnType<typeof signal<Date>>;
  /** Answer for the current balances of the loan. */
  let currentBalance: Observable<{ summary: Partial<typeof summary> }>;
  let requests: { loanId: number; date: Date; answer: Subject<LoanAtDate> }[];
  /** MX IVA plugin: off unless a test turns it on. */
  let mxIvaEnabled: boolean;
  let statementRequests: { loanId: number; date: Date; answer: Subject<MxIvaStatementResult> }[];

  function createTab(loanDetailsData: any = loan, productType = 'loan'): void {
    parentData$ = new BehaviorSubject({ loanDetailsData });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        { provide: DateAdapter, useClass: CustomDateAdapter },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ productType }) }, parent: { data: parentData$ } }
        },
        {
          provide: LoansService,
          useValue: {
            getLoanAtDate: jest.fn((loanId: number, date: Date) => {
              const answer = new Subject<LoanAtDate>();
              requests.push({ loanId, date, answer });
              return answer;
            }),
            getCurrentLoanBalance: jest.fn(() => currentBalance)
          }
        },
        {
          provide: MxIvaService,
          useValue: {
            get enabled() {
              return mxIvaEnabled;
            },
            getStatement: jest.fn((loanId: number, date: Date) => {
              const answer = new Subject<MxIvaStatementResult>();
              statementRequests.push({ loanId, date, answer });
              return answer;
            })
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        {
          provide: SettingsService,
          useValue: {
            get businessDate() {
              return businessDate();
            },
            dateFormat,
            language: { code: language }
          }
        }
      ]
    });
    fixture = TestBed.createComponent(BalanceOnDateTabComponent);
    fixture.detectChanges();
  }

  function atDate(outstanding: number): LoanAtDate {
    return {
      id: 4,
      principal: { principalOutstanding: outstanding },
      interest: { interestOutstanding: 0 },
      fee: { feeChargesOutstanding: 0 },
      penalty: { penaltyChargesOutstanding: 0 },
      total: { totalOutstanding: outstanding },
      arrears: { totalOverdue: 0 }
    };
  }

  /** Sets the date as the date picker does, without waiting for the request. */
  function pick(date: Date | null): void {
    fixture.componentInstance.dateControl.setValue(date);
    fixture.componentInstance.dateControl.markAsDirty();
    fixture.detectChanges();
  }

  function waitForRequest(): void {
    jest.advanceTimersByTime(BALANCE_ON_DATE_DELAY_MS);
    fixture.detectChanges();
  }

  function answer(index: number, value: LoanAtDate): void {
    requests[index].answer.next(value);
    requests[index].answer.complete();
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const query = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const rows = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tr'), (row) =>
      Array.from(row.querySelectorAll('th, td'), (cell) => cell.textContent.trim())
    );

  beforeEach(() => {
    jest.useFakeTimers();
    requests = [];
    statementRequests = [];
    mxIvaEnabled = false;
    dateFormat = 'yyyy-MM-dd';
    language = 'en';
    businessDate = signal(new Date(2026, 11, 27));
    currentBalance = of({ summary });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends nothing until a date is chosen', () => {
    createTab();
    waitForRequest();

    expect(requests).toHaveLength(0);
    expect(query('table')).toBeNull();
  });

  it('shows the balances on the chosen date next to the ones of today', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    expect(
      requests.map(({ loanId, date }) => [
        loanId,
        date
      ])
    ).toEqual([[
        4,
        new Date(2026, 10, 15)
      ]]);

    answer(0, { ...atDate(300), arrears: { totalOverdue: 100, overDueSince: '2026-11-10' } });

    expect(rows()).toEqual([
      [
        'labels.inputs.Outstanding Balance',
        '2026-11-15',
        'labels.inputs.Today (2026-12-27)'
      ],
      [
        'labels.inputs.Principal',
        '$300.00',
        '$200.00'
      ],
      [
        'labels.inputs.Interest',
        '$0.00',
        '$0.00'
      ],
      [
        'labels.inputs.Fees',
        '$0.00',
        '$0.00'
      ],
      [
        'labels.inputs.Penalties',
        '$0.00',
        '$0.00'
      ],
      [
        'labels.inputs.Total Outstanding',
        '$300.00',
        '$200.00'
      ],
      [
        'labels.inputs.In Arrears',
        '$100.00',
        '$0.00'
      ],
      [
        'labels.inputs.Arrears Since',
        '2026-11-10',
        '-'
      ]
    ]);
  });

  it.each([
    { decimalPlaces: 0, shown: '¥300' },
    { decimalPlaces: 3, shown: '¥300.000' }
  ])('uses the currency of the loan with $decimalPlaces decimals', ({ decimalPlaces, shown }) => {
    createTab({ ...loan, currency: { code: 'XYZ', name: 'Test', decimalPlaces, displaySymbol: '¥' } });
    pick(new Date(2026, 10, 15));
    waitForRequest();
    answer(0, atDate(300));

    expect(rows()[1][1]).toBe(shown);
  });

  it.each([
    { day: 'the disbursement date', date: new Date(2026, 10, 1) },
    { day: 'the business date', date: new Date(2026, 11, 27) }
  ])('accepts $day', ({ date }) => {
    createTab();
    pick(date);
    waitForRequest();

    expect(requests).toHaveLength(1);
  });

  it.each([
    { day: 'before the disbursement', date: new Date(2026, 9, 31), message: 'Date before the loan was disbursed' },
    { day: 'after the business date', date: new Date(2026, 11, 28), message: 'Date after the business date' }
  ])('explains a date $day and does not read it', ({ date, message }) => {
    createTab();
    pick(date);
    waitForRequest();

    expect(requests).toHaveLength(0);
    expect(query('mat-error').textContent).toContain(`labels.text.${message}`);
  });

  it('clears the figures when the date becomes one that is not allowed', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    answer(0, atDate(300));
    pick(new Date(2026, 9, 31));

    expect(query('table')).toBeNull();
  });

  it('removes the old figures as soon as the date changes and shows that it is loading', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    answer(0, atDate(300));
    pick(new Date(2026, 11, 15));

    expect(query('table')).toBeNull();
    expect(query('[role="status"]')).not.toBeNull();
  });

  it('never shows the answer of an older date', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    pick(new Date(2026, 11, 15));
    answer(0, atDate(300));
    expect(query('table')).toBeNull();

    waitForRequest();
    answer(1, atDate(200));

    expect(rows()[0][1]).toBe('2026-12-15');
    expect(rows()[1][1]).toBe('$200.00');
  });

  it('reads only the last of several dates changed quickly', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    pick(new Date(2026, 10, 16));
    pick(new Date(2026, 10, 17));
    waitForRequest();

    expect(requests.map(({ date }) => date)).toEqual([new Date(2026, 10, 17)]);
  });

  it('shows a failed request in place of the figures, and reads the date again on Retry', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    requests[0].answer.error(new Error('500'));
    fixture.detectChanges();

    expect(query('[role="alert"]').textContent).toContain('labels.text.Balance on this date could not be loaded');
    expect(query('table')).toBeNull();

    query('[role="alert"] button').click();
    waitForRequest();
    answer(1, atDate(300));

    expect(query('[role="alert"]')).toBeNull();
    expect(rows()[1][1]).toBe('$300.00');
  });

  it('reads both balances again when the business date moves on, so today and its figures match', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    answer(0, atDate(300));

    currentBalance = of({ summary: { ...summary, principalOutstanding: 150 } });
    businessDate.set(new Date(2026, 11, 28));
    fixture.detectChanges();
    expect(query('table')).toBeNull();

    waitForRequest();
    answer(1, atDate(300));
    expect(rows()[0][2]).toBe('labels.inputs.Today (2026-12-28)');
    expect(rows()[1]).toEqual([
      'labels.inputs.Principal',
      '$300.00',
      '$150.00'
    ]);
  });

  it('reads a date typed with the month names of the language', () => {
    registerLocaleData(localeFR);
    dateFormat = 'dd MMMM yyyy';
    language = 'fr';
    createTab();
    pick(new Date(2026, 11, 15));
    const input = query('input') as HTMLInputElement;
    expect(input.value).toBe('15 décembre 2026');

    input.value = '16 décembre 2026';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    waitForRequest();

    expect(query('mat-error')).toBeNull();
    expect(requests.map(({ date }) => date)).toEqual([new Date(2026, 11, 16)]);
  });

  it('accepts the new day after midnight when the business date is the day of the computer', () => {
    jest.setSystemTime(new Date(2026, 11, 27, 23, 59));
    createTab();
    // As SettingsService does without a configured business date: no signal announces the new day.
    Object.defineProperty(TestBed.inject(SettingsService), 'businessDate', {
      get: () => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return today;
      }
    });
    jest.advanceTimersByTime(2 * 60 * 1000);
    fixture.detectChanges();
    pick(new Date(2026, 11, 28));
    waitForRequest();

    expect(query('mat-error')).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it('lets the other read finish when one fails', () => {
    createTab();
    const pending = new Subject<{ summary: typeof summary }>();
    currentBalance = pending;
    pick(new Date(2026, 10, 15));
    waitForRequest();
    requests[0].answer.error(new Error('500'));

    expect(pending.observed).toBe(true);
    pending.error(new Error('401'));
    fixture.detectChanges();
    expect(query('[role="alert"]')).not.toBeNull();
  });

  it('shows an error instead of half the comparison when the current balance cannot be read', () => {
    createTab();
    currentBalance = throwError(() => new Error('500'));
    pick(new Date(2026, 10, 15));
    waitForRequest();
    answer(0, atDate(300));

    expect(query('[role="alert"]')).not.toBeNull();
    expect(query('table')).toBeNull();
  });

  it('starts again without a date when it is reused for another loan', () => {
    createTab();
    pick(new Date(2026, 10, 15));
    waitForRequest();
    parentData$.next({ loanDetailsData: { ...loan, id: 5 } });
    answer(0, atDate(300));

    expect(fixture.componentInstance.dateControl.value).toBeNull();
    expect(query('table')).toBeNull();

    pick(new Date(2026, 10, 20));
    waitForRequest();
    expect(requests[1].loanId).toBe(5);
  });

  describe('with the MX IVA plugin', () => {
    const statement: MxIvaStatement = {
      loanId: 4,
      currencyCode: 'USD',
      currencyDigits: 2,
      fecha: '2027-12-28',
      fechaNegocio: '2026-12-27',
      proyeccion: true,
      importeCredito: '715993.05',
      montoPorDisponer: '0.00',
      fechaAlta: '2025-12-09',
      fechaVencimiento: '2030-12-09',
      proximaAmortizacion: '2028-01-10',
      proximosIntereses: '2028-01-10',
      numeroAmortizacion: 25,
      numPagosVencidos: 12,
      saldoInsoluto: '513691.18',
      saldoInteresComisionesHoy: '169283.74',
      vigente: {
        pagoCapital: '10383.49',
        intereses: '4880.07',
        ivaIntereses: '780.81',
        seguro: '0.00',
        inicioPeriodo: '2027-12-09',
        diasDevengados: 19
      },
      vencido: {
        saldoVencido: '111583.03',
        interesVencido: '103687.58',
        ivaInteresesVencidos: '16590.02',
        interesMoratorio: '40134.50',
        ivaMoratorios: '3210.76',
        ivaComisiones: '0.00',
        moratorioCargado: '0.00',
        moratorioProyectado: '20067.25',
        interesSaldoVencidoProyectado: '20067.25'
      },
      avisos: [
        'FECHA_FUTURA',
        'MORATORIO_PROYECTADO'
      ],
      general: {
        credito: '627',
        tipoConsulta: 'NORMAL',
        sucursal: '1-1.CORPORATIVO',
        cliente: '194 - OPERACIONES DE TU LADO SA DE CV SFP',
        estatus: 'VIGENTE',
        tipoCredito: 'Crédito Comercial PyME',
        empresa: '1-DETULADO 01',
        moneda: '1-PESOS',
        modalidad: '21000-PYME',
        descuentoPagoOportuno: 'NO',
        solicitadoAl: '2027-12-28',
        fechaUsgaap: null,
        saldoBanco: '513691.18',
        saldoFondo: '0.00',
        fondo: null
      }
    };

    function answerStatement(index: number, value: MxIvaStatementResult): void {
      statementRequests[index].answer.next(value);
      statementRequests[index].answer.complete();
      fixture.detectChanges();
    }

    const statementRow = (label: string) => rows().find((row) => row[0] === `mxIva.statement.${label}`)?.[1];

    beforeEach(() => {
      mxIvaEnabled = true;
    });

    it('allows dates after the business date', () => {
      createTab();
      pick(new Date(2027, 11, 28));

      expect(fixture.componentInstance.maxDate()).toBeNull();
      expect(fixture.componentInstance.dateControl.valid).toBe(true);
      expect(text()).toContain('mxIva.statement.range');
    });

    it('shows the statement of the plugin with the layout of the source system', () => {
      createTab();
      pick(new Date(2027, 11, 28));
      waitForRequest();
      expect(
        statementRequests.map(({ loanId, date }) => [
          loanId,
          date
        ])
      ).toEqual([[
          4,
          new Date(2027, 11, 28)
        ]]);
      answerStatement(0, { state: 'ready', statement });

      expect(query('[data-testid="mx-iva-statement"]')).not.toBeNull();
      expect(requests).toHaveLength(0);
      expect(statementRow('outstandingPrincipal')).toBe('$513,691.18');
      expect(statementRow('principalPayment')).toBe('$10,383.49');
      expect(statementRow('interest')).toBe('$4,880.07');
      expect(statementRow('interestVat')).toBe('$780.81');
      expect(statementRow('overduePrincipal')).toBe('$111,583.03');
      expect(statementRow('overdueInterest')).toBe('$103,687.58');
      expect(statementRow('overdueInterestVat')).toBe('$16,590.02');
      expect(statementRow('lateInterest')).toBe('$40,134.50');
      expect(statementRow('lateInterestVat')).toBe('$3,210.76');
      expect(statementRow('interestAndCharges')).toBe('$169,283.74');
      expect(statementRow('nextInstallment')).toBe('2028-01-10');
      expect(statementRow('installmentNumber')).toBe('25');
      expect(statementRow('overdueInstallments')).toBe('12');
      expect(text()).toContain('mxIva.statement.projection');
      expect(text()).toContain('mxIva.statement.lateInterestProjected');
    });

    it('shows every field of the header of the source system', () => {
      createTab();
      pick(new Date(2027, 11, 28));
      waitForRequest();
      answerStatement(0, { state: 'ready', statement });

      const labels = (selector: string) =>
        Array.from(query(selector).querySelectorAll('th'), (cell) =>
          cell.textContent.trim().replace('mxIva.statement.', '')
        );
      expect(labels('[data-testid="mx-iva-statement-general"]')).toEqual([
        'credit',
        'queryType',
        'branch',
        'client',
        'status',
        'loanAmount',
        'loanType',
        'installmentNumber',
        'company',
        'currency',
        'modality',
        'onTimePaymentDiscount'
      ]);
      expect(labels('[data-testid="mx-iva-statement-dates"]')).toEqual([
        'date',
        'requestedAsOf',
        'disbursedOn',
        'maturityDate',
        'nextInstallment',
        'nextInterest',
        'usgaapDate',
        'overdueInstallments'
      ]);
      expect(statementRow('credit')).toBe('627');
      expect(statementRow('queryType')).toBe('mxIva.statement.codes.NORMAL');
      expect(statementRow('branch')).toBe('1-1.CORPORATIVO');
      expect(statementRow('client')).toBe('194 - OPERACIONES DE TU LADO SA DE CV SFP');
      expect(statementRow('status')).toBe('mxIva.statement.codes.VIGENTE');
      expect(statementRow('loanAmount')).toBe('$715,993.05');
      expect(statementRow('loanType')).toBe('Crédito Comercial PyME');
      expect(statementRow('company')).toBe('1-DETULADO 01');
      expect(statementRow('currency')).toBe('1-PESOS');
      expect(statementRow('modality')).toBe('21000-PYME');
      expect(statementRow('onTimePaymentDiscount')).toBe('mxIva.statement.codes.NO');
      expect(statementRow('date')).toBe('2027-12-28');
      expect(statementRow('requestedAsOf')).toBe('2027-12-28');
      expect(statementRow('disbursedOn')).toBe('2025-12-09');
      expect(statementRow('maturityDate')).toBe('2030-12-09');
      expect(statementRow('usgaapDate')).toBe('-');
      expect(statementRow('bankBalance')).toBe('$513,691.18');
      expect(statementRow('fundBalance')).toBe('$0.00');
      expect(statementRow('availableToDisburse')).toBe('$0.00');
      expect(statementRow('insurance')).toBe('$0.00');
      expect(statementRow('chargesVat')).toBe('$0.00');
    });

    it('shows the header with dashes when the plugin does not send it yet', () => {
      createTab();
      pick(new Date(2027, 11, 28));
      waitForRequest();
      answerStatement(0, { state: 'ready', statement: { ...statement, general: undefined, externalId: 'MEBA-627' } });

      expect(statementRow('credit')).toBe('MEBA-627');
      expect(statementRow('company')).toBe('-');
      expect(statementRow('bankBalance')).toBe('-');
      expect(statementRow('outstandingPrincipal')).toBe('$513,691.18');
      expect(text()).toContain('mxIva.statement.lateInterestProjected');
    });

    it('falls back to the native balance for a past date when the plugin does not answer', () => {
      createTab();
      pick(new Date(2026, 10, 15));
      waitForRequest();
      answerStatement(0, { state: 'unavailable' });
      fixture.detectChanges();

      expect(requests).toHaveLength(1);
      answer(0, atDate(300));
      expect(rows()[1]).toEqual([
        'labels.inputs.Principal',
        '$300.00',
        '$200.00'
      ]);
      expect(query('[data-testid="mx-iva-statement-issue"]').textContent.trim()).toBe(
        'mxIva.statement.issue.unavailable'
      );
    });

    it('says when the user cannot read the statement, next to the native balance', () => {
      createTab();
      pick(new Date(2026, 10, 15));
      waitForRequest();
      answerStatement(0, { state: 'forbidden' });
      answer(0, atDate(300));

      expect(query('[data-testid="mx-iva-statement-issue"]').textContent.trim()).toBe(
        'mxIva.statement.issue.forbidden'
      );
    });

    it('says that a later date cannot be shown when the plugin does not answer', () => {
      createTab();
      pick(new Date(2027, 11, 28));
      waitForRequest();
      answerStatement(0, { state: 'unavailable' });

      expect(requests).toHaveLength(0);
      expect(text()).toContain('mxIva.statement.futureUnavailable');
    });
  });

  it.each([
    { name: 'a loan that is not disbursed', details: { ...loan, timeline: {} }, productType: 'loan' },
    { name: 'a Working Capital loan', details: loan, productType: 'working-capital' }
  ])('offers no date for $name', ({ details, productType }) => {
    createTab(details, productType);

    expect(query('input')).toBeNull();
    expect(text()).toContain('labels.text.Balance on date is only available for disbursed loans');
  });
});
