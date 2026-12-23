/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { signal, computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { MatStepper } from '@angular/material/stepper';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { DatePipe } from '@angular/common';
import { SettingsService } from 'app/settings/settings.service';
import { readFileSync } from 'node:fs';
import { reconcileCalendar } from './credit-calendar';
import { CreditOriginationState } from './credit-origination.state';
import { CreditPaymentCalendarComponent } from './credit-payment-calendar.component';
import { CreditQuotationSummaryComponent } from './credit-quotation-summary.component';
import {
  analysisPreview,
  businessDate,
  costPreview,
  financingRequest,
  loanProduct,
  readinessPreview
} from './credit-quotation.fixtures';
import {
  AmortizationRequest,
  FinancialAnalysis,
  OriginationReadinessRequest,
  QuotationBlocker,
  RateStatus
} from './credit-quotation.model';

const pfRequest: AmortizationRequest = {
  financing: financingRequest({ quotationAmount: '512500.00' }),
  financingPreviewHash: 'a'.repeat(64),
  amortizationType: 'PF',
  annualInterestRate: '20.5',
  numberOfRepayments: 24,
  repaymentEvery: 1,
  repaymentFrequency: 'MONTHS',
  principalGracePeriods: 1,
  graceMode: 'ZERO_PAYMENT',
  deferredInterestTreatment: 'COLLECT_AT_FIRST_INSTALLMENT',
  expectedDisbursementDate: businessDate,
  firstRepaymentDate: null
};

describe('Credit quotation review', () => {
  const english = JSON.parse(readFileSync('src/assets/translations/en-US.json', 'utf8'));
  let preview: ReturnType<typeof costPreview>;
  let state: {
    cost: ReturnType<typeof signal<ReturnType<typeof costPreview>>>;
    analysis: ReturnType<typeof signal<FinancialAnalysis>>;
    assessment: ReturnType<typeof signal<ReturnType<typeof readinessPreview>>>;
    calculating: ReturnType<typeof signal<boolean>>;
  };

  beforeEach(() => {
    preview = costPreview(pfRequest);
    const analysis = { quotation: pfRequest, costPreviewHash: preview.previewHash };
    const readiness: OriginationReadinessRequest = {
      ...analysis,
      creditLine: 'AUTO',
      valuationReference: 'APP-99',
      previousAssessmentHash: null
    };
    state = {
      cost: signal(preview),
      analysis: signal(analysisPreview(analysis)),
      assessment: signal(readinessPreview(readiness)),
      calculating: signal(false)
    };
    const stepper = { next: jest.fn(), previous: jest.fn() };
    TestBed.configureTestingModule({
      imports: [
        CreditPaymentCalendarComponent,
        CreditQuotationSummaryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        { provide: SettingsService, useValue: { dateFormat: 'yyyy-MM-dd', language: { code: 'en-US' } } },
        { provide: MatStepper, useValue: stepper },
        { provide: CdkStepper, useValue: stepper },
        {
          provide: CreditOriginationState,
          useValue: {
            ...state,
            schedule: computed(() => state.cost().amortization),
            calendar: computed(() => reconcileCalendar(state.cost().amortization, state.cost())),
            failure: signal(null),
            loadingAnalysis: () => false,
            loadingAssessment: () => false,
            analysisFailure: signal(null),
            assessmentFailure: signal(null),
            assessmentAvailable: () => true,
            canAnalyze: true,
            canAssess: true,
            context: signal(null),
            policy: signal(null),
            product: () => loanProduct,
            chargesReviewed: signal(true),
            calendarReviewed: signal(true),
            assessmentForm: new FormGroup({
              creditLine: new FormControl('AUTO'),
              valuationReference: new FormControl('APP-99')
            })
          }
        }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });

  it('shows one PF schedule and backend values for grace, fee VAT and totals', () => {
    preview.payments[2].feeAmount = '689.66';
    preview.payments[2].feeVat = '110.34';
    const fixture = TestBed.createComponent(CreditPaymentCalendarComponent);
    fixture.detectChanges();
    const table: HTMLTableElement = fixture.nativeElement.querySelector('table');
    expect(table.getAttribute('aria-labelledby')).toBe('quotation-calendar-title');
    expect(fixture.nativeElement.querySelectorAll('table')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Fixed payments (PF)');
    expect(table.querySelector('.grace-row').textContent).toContain('Zero payment');
    expect(table.querySelector('.grace-row').textContent).toContain('6,800.00 MXN');
    expect(table.textContent).toContain('Recovered grace interest');
    expect(table.textContent).toContain('110.34 MXN');
    expect(table.tFoot.textContent).toContain('450,000.00 MXN');
  });

  it('labels backend findings without detail text as the earlier steps do', () => {
    const findings: QuotationBlocker[] = [
      { code: 'LTV_LIMIT_NOT_ENFORCED_NATIVELY', type: 'EXECUTION', field: null, detail: null, amount: null },
      { code: 'UNLISTED_FINDING', type: 'EXECUTION', field: null, detail: null, amount: null },
      { code: 'VAT_POSTING_UNVERIFIED', type: 'EXECUTION', field: null, detail: 'Backend detail text', amount: null }
    ];
    preview.blockers = findings;
    const calendar = TestBed.createComponent(CreditPaymentCalendarComponent);
    calendar.detectChanges();
    state.assessment.set({ ...state.assessment(), blockers: findings });
    const summary = TestBed.createComponent(CreditQuotationSummaryComponent);
    summary.detectChanges();
    for (const fixture of [
      calendar,
      summary
    ]) {
      const items = [...fixture.nativeElement.querySelectorAll('li')].map((item: HTMLElement) =>
        item.textContent.trim()
      );
      expect(items).toEqual(
        expect.arrayContaining([
          'LTV limit not enforced natively',
          'UNLISTED_FINDING',
          'Backend detail text'
        ])
      );
      expect(items).not.toContain('LTV_LIMIT_NOT_ENFORCED_NATIVELY');
    }
  });

  it('replaces PF with the PD schedule and shows interest-only grace', () => {
    const fixture = TestBed.createComponent(CreditPaymentCalendarComponent);
    fixture.detectChanges();
    state.cost.set(
      costPreview({
        ...pfRequest,
        amortizationType: 'PD',
        graceMode: 'INTEREST_ONLY',
        deferredInterestTreatment: 'NOT_APPLICABLE'
      })
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('table')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).not.toContain('Fixed payments (PF)');
    expect(fixture.nativeElement.textContent).toContain('Decreasing payments (PD)');
    const grace = fixture.nativeElement.querySelector('tr.grace-row').textContent;
    expect(grace).toContain('Interest only');
    expect(grace).toContain('1,088.00 MXN');
    expect(grace).toContain('7,888.00 MXN');
  });

  it('displays missing amounts and prevents combining mismatched periods and dates', () => {
    preview.payments[0].totalPayment = null;
    preview.amortization.schedule.periods[0].totalPayment = null;
    const fixture = TestBed.createComponent(CreditPaymentCalendarComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('tr.grace-row').textContent).toContain('Unavailable');
    state.cost.set({
      ...preview,
      payments: [
        { ...preview.payments[0], date: '2027-01-12' },
        ...preview.payments.slice(1)
      ]
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain(
      'schedule and cost preview disagree'
    );
  });

  it('rejects duplicate and nonmatching periods and reconciles equivalent decimal scales', () => {
    const { amortization } = preview;
    preview.payments[0].principal = '0.000000';
    expect(reconcileCalendar(amortization, preview)).toHaveLength(3);
    preview.payments[0].period = preview.payments[1].period;
    expect(reconcileCalendar(amortization, preview)).toBeNull();
    preview.payments[0].period = 1;
    preview.payments[0].principal = '0.01';
    expect(reconcileCalendar(amortization, preview)).toBeNull();
  });

  it('reconciles fees and fee VAT exactly even when the installment total alone would match', () => {
    const { amortization } = preview;
    const period = amortization.schedule.periods[2];
    const payment = preview.payments[2];
    period.otherCharges = '0.300';
    payment.feeAmount = '0.1';
    payment.feeVat = '0.20';
    expect(reconcileCalendar(amortization, preview)).toHaveLength(3);

    payment.feeAmount = '0.11';
    expect(payment.totalPayment).toBe(period.totalPayment);
    expect(reconcileCalendar(amortization, preview)).toBeNull();

    payment.feeAmount = null;
    expect(reconcileCalendar(amortization, preview)).toBeNull();

    period.otherCharges = null;
    expect(reconcileCalendar(amortization, preview)).toHaveLength(3);
  });

  it.each([
    [
      'METHODOLOGY_UNAPPROVED',
      'Methodology awaiting approval'
    ],
    [
      'INCOMPLETE_CASH_FLOW',
      'Incomplete cash flow'
    ],
    [
      'INVALID_CASH_FLOW',
      'Invalid cash flow'
    ],
    [
      'AMBIGUOUS_CASH_FLOW',
      'Ambiguous cash flow'
    ],
    [
      'NON_CONVERGENT',
      'Calculation did not converge'
    ]
  ] satisfies [
    RateStatus,
    string
  ][])('shows the %s status without a percentage', (status, description) => {
    state.analysis.update((analysis) => ({ ...analysis, tir: { ...analysis.tir, status } }));
    const fixture = TestBed.createComponent(CreditQuotationSummaryComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(description);
    expect(fixture.nativeElement.textContent).not.toContain('22.345678%');
  });

  it('shows the calculated TIR, LTV and collateral blocker with signed cash-flow rows', () => {
    const fixture = TestBed.createComponent(CreditQuotationSummaryComponent);
    fixture.componentRef.setInput('customerName', 'Andrea Rivera');
    fixture.detectChanges();
    const content: string = fixture.nativeElement.textContent;
    expect(content).toContain('Andrea Rivera (42)');
    expect(content).toContain('22.345678%');
    expect(content).toContain('80.232%');
    expect(content).toContain('500,000.00 MXN');
    expect(content).toContain('10,000.00 MXN');
    expect(content).toContain('The proposed loan-to-value exceeds the permitted limit');
    expect(content).toContain('Approval evidence unavailable');
    expect(content).toContain('Native schedule is not equivalent');
    const cashFlow: HTMLElement = fixture.nativeElement.querySelector('#credit-cash-flow');
    cashFlow.closest<HTMLElement>('mat-expansion-panel-header').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('table').textContent).toContain('-400,000.00 MXN');
    expect(fixture.nativeElement.querySelector('table').textContent).toContain('Reference only');
  });
});
