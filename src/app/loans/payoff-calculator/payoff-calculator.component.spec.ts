/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { PayoffCalculatorComponent } from './payoff-calculator.component';
import { PayoffSchedulePreview } from './payoff-calculator.model';

const CURRENCIES = {
  selectedCurrencyOptions: [
    { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displayLabel: 'US Dollar ($)' },
    { code: 'JPY', name: 'Japanese Yen', decimalPlaces: 0, displayLabel: 'Japanese Yen (¥)' }
  ]
};

const SCHEDULE: PayoffSchedulePreview = {
  currencyCode: 'USD',
  amount: 1000,
  annualNominalInterestRate: 12,
  interestMethod: 'DECLINING_BALANCE',
  term: 'P2M',
  frequency: 'P1M',
  startDate: '2026-12-22',
  numberOfInstallments: 2,
  totalPrincipal: 1000,
  totalInterest: 15.04,
  totalRepayment: 1015.04,
  installments: [
    {
      installmentNumber: 1,
      fromDate: '2026-12-22',
      dueDate: '2027-01-22',
      principalDue: 497.5,
      interestDue: 10.02,
      totalDue: 507.52,
      outstandingPrincipalBalance: 502.5
    },
    {
      installmentNumber: 2,
      fromDate: '2027-01-22',
      dueDate: '2027-02-22',
      principalDue: 502.5,
      interestDue: 5.02,
      totalDue: 507.52,
      outstandingPrincipalBalance: 0
    }
  ]
};

describe('PayoffCalculatorComponent', () => {
  let fixture: ComponentFixture<PayoffCalculatorComponent>;
  let component: PayoffCalculatorComponent;
  let http: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        PayoffCalculatorComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 22),
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: '2'
          }
        }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PayoffCalculatorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne('/currencies').flush(CURRENCIES);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  /** Fills the inputs every calculation needs. */
  function fill(amount = 1000, rate = 12) {
    component.form.patchValue({ amount, annualNominalInterestRate: rate });
    fixture.detectChanges();
  }

  it('starts on the first organisation currency, the business date, monthly over 12 installments', () => {
    const value = component.form.getRawValue();
    expect(value.currencyCode).toBe('USD');
    expect(value.startDate).toEqual(new Date(2026, 11, 22));
    expect(value.repaymentEvery).toBe(1);
    expect(value.repaymentFrequencyUnit).toBe('M');
    expect(value.mode).toBe('term');
    expect(value.numberOfInstallments).toBe(12);
    expect(component.form.controls.amount.hasError('required')).toBe(true);
  });

  it('sends a term-mode request and shows the schedule with its totals', () => {
    fill();
    component.form.patchValue({ numberOfInstallments: 2 });
    component.calculate();

    const call = http.expectOne('/payoff-schedule-preview');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({
      currencyCode: 'USD',
      amount: 1000,
      annualNominalInterestRate: 12,
      startDate: '22 December 2026',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      frequency: 'P1M',
      term: 'P2M',
      daysInMonthType: 1,
      daysInYearType: 1
    });
    expect(component.isCalculating()).toBe(true);
    call.flush(SCHEDULE);
    fixture.detectChanges();

    expect(component.isCalculating()).toBe(false);
    const rows = element().querySelectorAll('tr.mat-mdc-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('507.52');
    expect(element().querySelector('.summary').textContent).toContain('1,015.04');
    expect(element().querySelector('tr.mat-mdc-footer-row').textContent).toContain('15.04');
  });

  it('sends only the fixed payment in fixed payment mode', () => {
    fill();
    component.form.patchValue({
      mode: 'fixedPayment',
      repaymentEvery: 2,
      repaymentFrequencyUnit: 'W',
      fixedPaymentAmount: 300
    });
    component.calculate();

    const body = http.expectOne('/payoff-schedule-preview').request.body;
    expect(body.frequency).toBe('P2W');
    expect(body.fixedPaymentAmount).toBe(300);
    expect(body).not.toHaveProperty('term');
  });

  it('requires the field of the chosen mode only', () => {
    fill();
    component.form.patchValue({ mode: 'fixedPayment', numberOfInstallments: null });
    expect(component.form.controls.fixedPaymentAmount.hasError('required')).toBe(true);
    expect(component.form.controls.numberOfInstallments.valid).toBe(true);

    component.form.patchValue({ mode: 'term', fixedPaymentAmount: null });
    expect(component.form.controls.numberOfInstallments.hasError('required')).toBe(true);
    expect(component.form.controls.fixedPaymentAmount.valid).toBe(true);
  });

  it('rejects more decimals than the currency has, and checks again when the currency changes', () => {
    fill(1000.5);
    expect(component.form.controls.amount.valid).toBe(true);

    component.form.patchValue({ currencyCode: 'JPY' });
    expect(component.decimalPlaces()).toBe(0);
    expect(component.form.controls.amount.getError('maxDecimals')).toEqual({ decimals: 0 });

    component.form.patchValue({ amount: 1000 });
    expect(component.form.controls.amount.valid).toBe(true);
  });

  it('checks the amount against the new currency even while a schedule is shown', () => {
    fill(1000.5);
    component.calculate();
    http.expectOne('/payoff-schedule-preview').flush(SCHEDULE);

    component.form.patchValue({ currencyCode: 'JPY' });

    expect(component.form.controls.amount.getError('maxDecimals')).toEqual({ decimals: 0 });
    expect(component.form.invalid).toBe(true);
  });

  it('keeps Reset enabled while a schedule is calculated', () => {
    fill();
    component.calculate();
    fixture.detectChanges();
    const resetButton = Array.from(element().querySelectorAll<HTMLButtonElement>('.actions button')).find(
      (button) => button.type === 'button'
    );
    expect(resetButton?.disabled).toBe(false);
    http.expectOne('/payoff-schedule-preview');
  });

  it('rejects a term longer than 9999 units, the most Fineract parses', () => {
    fill();
    component.form.patchValue({ repaymentEvery: 2, numberOfInstallments: 5000 });
    expect(component.form.getError('termTooLong')).toEqual({ max: 4999 });

    component.form.patchValue({ numberOfInstallments: 4999 });
    expect(component.form.hasError('termTooLong')).toBe(false);

    component.form.patchValue({ mode: 'fixedPayment', fixedPaymentAmount: 100, numberOfInstallments: 5000 });
    expect(component.form.hasError('termTooLong')).toBe(false);
  });

  it('does not send an invalid form', () => {
    component.calculate();
    http.expectNone('/payoff-schedule-preview');
    expect(component.form.controls.amount.touched).toBe(true);
  });

  it('drops the schedule when an input changes, so it never shows figures for other inputs', () => {
    fill();
    component.calculate();
    http.expectOne('/payoff-schedule-preview').flush(SCHEDULE);
    expect(component.schedule()).not.toBeNull();

    component.form.patchValue({ annualNominalInterestRate: 13 });
    expect(component.schedule()).toBeNull();
  });

  it('cancels a running request when an input changes, so its late answer is not shown', () => {
    fill(1000, 12);
    component.calculate();
    const call = http.expectOne('/payoff-schedule-preview');

    component.form.patchValue({ annualNominalInterestRate: 24 });

    expect(call.cancelled).toBe(true);
    expect(component.isCalculating()).toBe(false);
    expect(component.schedule()).toBeNull();
  });

  it('cancels a running request on reset', () => {
    fill();
    component.calculate();
    const call = http.expectOne('/payoff-schedule-preview');

    component.reset();

    expect(call.cancelled).toBe(true);
    expect(component.isCalculating()).toBe(false);
    expect(component.schedule()).toBeNull();
  });

  it('keeps the inputs and stops calculating when Fineract rejects the request', () => {
    fill();
    component.form.patchValue({ mode: 'fixedPayment', fixedPaymentAmount: 1 });
    component.calculate();
    http
      .expectOne('/payoff-schedule-preview')
      .flush({ errors: [{ parameterName: 'fixedPaymentAmount' }] }, { status: 400, statusText: 'Bad Request' });

    expect(component.isCalculating()).toBe(false);
    expect(component.schedule()).toBeNull();
    expect(component.form.controls.fixedPaymentAmount.value).toBe(1);
  });

  it('resets the inputs to their defaults', () => {
    fill();
    component.form.patchValue({ mode: 'fixedPayment', fixedPaymentAmount: 300, currencyCode: 'JPY' });
    component.reset();

    const value = component.form.getRawValue();
    expect(value.amount).toBeNull();
    expect(value.mode).toBe('term');
    expect(value.currencyCode).toBe('USD');
    expect(value.numberOfInstallments).toBe(12);
  });
});
