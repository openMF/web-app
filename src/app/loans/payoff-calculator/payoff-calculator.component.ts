/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatFooterCell,
  MatFooterCellDef,
  MatFooterRow,
  MatFooterRowDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';

/** rxjs Imports */
import { finalize, takeUntil } from 'rxjs/operators';

/** Custom Imports */
import { Dates } from 'app/core/utils/dates';
import { PositiveIntegerDirective } from 'app/directives/positive-integer.directive';
import { PositiveNumberDirective } from 'app/directives/positive-number.directive';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  MAX_PERIOD_UNITS,
  PayoffCalculationMode,
  PayoffCalculatorFormValue,
  PayoffFrequencyUnit,
  PayoffSchedulePreview,
  buildPayoffScheduleRequest
} from './payoff-calculator.model';
import { PayoffCalculatorService, PayoffCurrency } from './payoff-calculator.service';

/** Decimal places used until the currencies are loaded, and for a currency that gives none. */
const DEFAULT_DECIMAL_PLACES = 2;

/**
 * Accepts amounts with no more decimal places than the currency has. Fineract rejects the others.
 * @param {() => number} decimals Decimal places of the selected currency.
 */
export function maxDecimalsValidator(decimals: () => number): ValidatorFn {
  return ({ value }: AbstractControl<number | null>) => {
    if (value === null || value === undefined || `${value}` === '') {
      return null;
    }
    const places = decimals();
    return Number(Number(value).toFixed(places)) === Number(value) ? null : { maxDecimals: { decimals: places } };
  };
}

/**
 * Accepts a term of at most 9999 units in one ISO-8601 period, the most Fineract parses.
 * The term is the repayment frequency times the number of installments.
 */
export function termLengthValidator(): ValidatorFn {
  return (group: AbstractControl) => {
    const every = Number(group.get('repaymentEvery')?.value);
    const installments = Number(group.get('numberOfInstallments')?.value);
    if (group.get('mode')?.value !== 'term' || !every || !installments) {
      return null;
    }
    return every * installments > MAX_PERIOD_UNITS
      ? { termTooLong: { max: Math.floor(MAX_PERIOD_UNITS / every) } }
      : null;
  };
}

/**
 * Previews a repayment schedule from an amount, rate and start date, over a number of installments or by a fixed
 * payment per period, without choosing a client or product and without creating a loan.
 */
@Component({
  selector: 'mifosx-payoff-calculator',
  templateUrl: './payoff-calculator.component.html',
  styleUrl: './payoff-calculator.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatRadioGroup,
    MatRadioButton,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatFooterCellDef,
    MatFooterCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatFooterRowDef,
    MatFooterRow,
    PositiveIntegerDirective,
    PositiveNumberDirective,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PayoffCalculatorComponent implements OnInit {
  private payoffCalculatorService = inject(PayoffCalculatorService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);

  /** Currencies the organisation uses. */
  readonly currencies = signal<PayoffCurrency[]>([]);
  /** Schedule of the last calculation; cleared as soon as an input changes, so it never shows stale figures. */
  readonly schedule = signal<PayoffSchedulePreview | null>(null);
  /** True while the schedule is computed. */
  readonly isCalculating = signal(false);
  /** Code of the selected currency, kept as a signal so the decimal places follow it. */
  private readonly currencyCode = signal<string | null>(null);

  /**
   * Selected currency. A shown schedule is always for it, since any input change drops the
   * schedule, and reading only the selection keeps the decimal check on the new currency.
   */
  readonly currency = computed(() => this.currencies().find((currency) => currency.code === this.currencyCode()));
  /** Decimal places amounts are entered and shown with. */
  readonly decimalPlaces = computed(() => this.currency()?.decimalPlaces ?? DEFAULT_DECIMAL_PLACES);

  readonly frequencyUnits: { value: PayoffFrequencyUnit; label: string }[] = [
    { value: 'D', label: 'labels.inputs.Days' },
    { value: 'W', label: 'labels.payoffCalculator.Weeks' },
    { value: 'M', label: 'labels.payoffCalculator.Months' }
  ];
  /** Values of `daysInMonthType` that Fineract accepts. */
  readonly daysInMonthOptions: { value: number; label: string }[] = [
    { value: 1, label: 'labels.payoffCalculator.Actual' },
    { value: 30, label: '30' }
  ];
  /** Values of `daysInYearType` that Fineract accepts. */
  readonly daysInYearOptions: { value: number; label: string }[] = [
    { value: 1, label: 'labels.payoffCalculator.Actual' },
    { value: 360, label: '360' },
    { value: 364, label: '364' },
    { value: 365, label: '365' }
  ];
  readonly displayedColumns = [
    'installmentNumber',
    'fromDate',
    'dueDate',
    'principalDue',
    'interestDue',
    'totalDue',
    'outstandingPrincipalBalance'
  ];

  readonly form = new FormGroup(
    {
      currencyCode: new FormControl<string | null>(null, Validators.required),
      amount: new FormControl<number | null>(null, [
        Validators.required,
        Validators.min(0.000001),
        maxDecimalsValidator(() => this.decimalPlaces())
      ]),
      annualNominalInterestRate: new FormControl<number | null>(0, [
        Validators.required,
        Validators.min(0)
      ]),
      startDate: new FormControl<Date | null>(this.settingsService.businessDate, Validators.required),
      repaymentEvery: new FormControl<number | null>(1, [
        Validators.required,
        Validators.min(1),
        Validators.max(MAX_PERIOD_UNITS)
      ]),
      repaymentFrequencyUnit: new FormControl<PayoffFrequencyUnit>('M', { nonNullable: true }),
      mode: new FormControl<PayoffCalculationMode>('term', { nonNullable: true }),
      numberOfInstallments: new FormControl<number | null>(12),
      fixedPaymentAmount: new FormControl<number | null>(null),
      daysInMonthType: new FormControl<number>(1, { nonNullable: true }),
      daysInYearType: new FormControl<number>(1, { nonNullable: true })
    },
    { validators: termLengthValidator() }
  );

  ngOnInit(): void {
    this.applyModeValidators(this.form.controls.mode.value);
    this.form.controls.mode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((mode) => this.applyModeValidators(mode));
    this.form.controls.currencyCode.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((code) => {
      this.currencyCode.set(code);
      // Amounts valid for one currency may have too many decimals for another.
      this.form.controls.amount.updateValueAndValidity({ emitEvent: false });
      this.form.controls.fixedPaymentAmount.updateValueAndValidity({ emitEvent: false });
    });
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.schedule.set(null));

    this.payoffCalculatorService
      .getCurrencies()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((currencies) => {
        this.currencies.set(currencies);
        if (currencies.length > 0 && !this.form.controls.currencyCode.value) {
          this.form.controls.currencyCode.setValue(currencies[0].code);
        }
      });
  }

  get isTermMode(): boolean {
    return this.form.controls.mode.value === 'term';
  }

  /**
   * Requires the field of the chosen mode and drops the other one, which Fineract would reject if sent.
   * @param {PayoffCalculationMode} mode Calculation mode.
   */
  private applyModeValidators(mode: PayoffCalculationMode): void {
    const { numberOfInstallments, fixedPaymentAmount } = this.form.controls;
    if (mode === 'term') {
      numberOfInstallments.setValidators([
        Validators.required,
        Validators.min(1)
      ]);
      fixedPaymentAmount.clearValidators();
    } else {
      fixedPaymentAmount.setValidators([
        Validators.required,
        Validators.min(0.000001),
        maxDecimalsValidator(() => this.decimalPlaces())
      ]);
      numberOfInstallments.clearValidators();
    }
    numberOfInstallments.updateValueAndValidity({ emitEvent: false });
    fixedPaymentAmount.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Computes the schedule. Fineract's validation errors, such as a fixed payment that does not cover a period's
   * interest or a schedule longer than the configured limit, are shown by the global error handler.
   */
  calculate(): void {
    if (this.form.invalid || this.isCalculating()) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue() as PayoffCalculatorFormValue;
    const dateFormat = this.settingsService.dateFormat;
    const request = buildPayoffScheduleRequest(
      value,
      this.dateUtils.formatDate(value.startDate, dateFormat),
      dateFormat,
      this.settingsService.language.code
    );
    this.isCalculating.set(true);
    this.schedule.set(null);
    this.payoffCalculatorService
      .previewSchedule(request)
      .pipe(
        // An input change or a reset cancels the request, so its answer never shows next to other inputs.
        takeUntil(this.form.valueChanges),
        finalize(() => this.isCalculating.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (schedule) => this.schedule.set(schedule),
        // The global error handler already reports the error; the form stays as it is to be corrected.
        error: () => undefined
      });
  }

  /** Clears the inputs back to their defaults and drops the schedule. */
  reset(): void {
    this.form.reset({
      currencyCode: this.currencies()[0]?.code ?? null,
      amount: null,
      annualNominalInterestRate: 0,
      startDate: this.settingsService.businessDate,
      repaymentEvery: 1,
      repaymentFrequencyUnit: 'M',
      mode: 'term',
      numberOfInstallments: 12,
      fixedPaymentAmount: null,
      daysInMonthType: 1,
      daysInYearType: 1
    });
    this.schedule.set(null);
  }
}
