/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
import { ShowOnDirtyErrorStateMatcher } from '@angular/material/core';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProduct } from '../../../models/loan-product.model';
import { RepaymentChartComponent } from '../repayment-chart/repayment-chart.component';
import {
  CHARGE_TIME,
  LoanRequest,
  annualRate,
  estimateRepayments,
  smallestAmount,
  usualPayment
} from '../repayment-estimate';
import { TermRange, positionOf, sliderScale, valueAt } from './term-range';

type Term = keyof LoanRequest;

/** Keeps the page responsive when a product sets no highest number of repayments. */
const MOST_REPAYMENTS = 1000;

const IN_ESTIMATE: number[] = [
  CHARGE_TIME.DISBURSEMENT,
  CHARGE_TIME.TRANCHE_DISBURSEMENT,
  CHARGE_TIME.DOWN_PAYMENT,
  CHARGE_TIME.INSTALLMENT
];

/** Lets staff try an amount, a term and a rate within the product's limits and see what a borrower would pay. */
@Component({
  selector: 'mifosx-repayment-estimator',
  templateUrl: './repayment-estimator.component.html',
  styleUrls: ['./repayment-estimator.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    DateFormatPipe,
    DecimalPipe,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatRow,
    MatRowDef,
    MatSlider,
    MatSliderThumb,
    MatTable,
    RepaymentChartComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RepaymentEstimatorComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly settingsService = inject(SettingsService);

  readonly product = input.required<LoanProduct>();

  readonly form = this.formBuilder.nonNullable.group({ principal: 0, repayments: 1, rate: 0 });
  private readonly typed = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Shows while typing why the result no longer follows. */
  readonly errorStateMatcher = new ShowOnDirtyErrorStateMatcher();

  /** The last terms within the limits, so a half-typed number does not clear the result. */
  readonly request = signal<LoanRequest | null>(null);
  readonly showsSchedule = signal(false);

  readonly currencyCode = computed(() => this.product().currency.code);
  readonly digits = computed(() => {
    const decimals = this.product().currency.decimalPlaces ?? 2;
    return `1.${decimals}-${decimals}`;
  });

  /** Fineract keeps no rate of its own for a product that follows a floating rate. */
  readonly isFloating = computed(() => this.product().isLinkedToFloatingInterestRates);

  readonly defaults = computed<LoanRequest>(() => ({
    principal: this.product().principal ?? 0,
    repayments: this.product().numberOfRepayments ?? 1,
    rate: this.isFloating() ? null : (this.product().interestRatePerPeriod ?? this.product().annualInterestRate ?? 0)
  }));

  readonly ranges = computed<Record<Term, TermRange>>(() => {
    const product = this.product();
    return {
      principal: { min: product.minPrincipal ?? null, max: product.maxPrincipal ?? null },
      repayments: { min: product.minNumberOfRepayments ?? null, max: product.maxNumberOfRepayments ?? null },
      rate: { min: product.minInterestRatePerPeriod ?? null, max: product.maxInterestRatePerPeriod ?? null }
    };
  });

  readonly sliders = computed(() => ({
    principal: sliderScale(this.ranges().principal, 1),
    repayments: sliderScale(this.ranges().repayments, 1),
    rate: sliderScale(this.ranges().rate, 0.01)
  }));

  readonly yearlyRate = computed(() =>
    annualRate(this.product(), this.request()?.rate ?? 0, this.request()?.repayments ?? 1)
  );
  /** The yearly rate is only worth a line when the product states its rate another way. */
  readonly showsYearlyRate = computed(() => this.yearlyRate().toFixed(4) !== (this.request()?.rate ?? 0).toFixed(4));

  readonly estimate = computed(() => {
    const request = this.request();
    return request ? estimateRepayments(this.product(), request, this.settingsService.businessDate) : null;
  });
  readonly payment = computed(() => usualPayment(this.estimate()));
  readonly lastPayment = computed(() => this.estimate().installments.at(-1));
  readonly paidPerHundred = computed(() => (this.estimate().total / this.estimate().principal) * 100);

  readonly isChanged = computed(() => {
    const typed = this.typed();
    const defaults = this.defaults();
    return (Object.keys(defaults) as Term[]).some((term) => typed[term] !== defaults[term]);
  });

  /** What the estimate leaves out for this product. */
  readonly notes = computed(() => {
    const product = this.product();
    const hasDatedFees = (product.charges ?? []).some(
      (charge) => !charge.penalty && !IN_ESTIMATE.includes(charge.chargeTimeType?.id)
    );
    return [
      hasDatedFees && 'productEstimate.noteDatedFees',
      product.multiDisburseLoan && 'productEstimate.noteTranches',
      product.isLinkedToFloatingInterestRates && 'productEstimate.noteFloating',
      product.useBorrowerCycle && 'productEstimate.noteLoanCycle'
    ].filter(Boolean) as string[];
  });

  readonly scheduleColumns = computed(() => [
    'number',
    'dueDate',
    'principal',
    'interest',
    ...(this.estimate()?.fees ? ['fees'] : []),
    'total',
    'balance'
  ]);

  constructor() {
    effect(() => {
      const { principal, repayments, rate } = this.ranges();
      untracked(() => {
        this.limit(
          this.form.controls.principal,
          principal.min ?? smallestAmount(this.product().currency),
          principal.max
        );
        this.limit(this.form.controls.repayments, repayments.min ?? 1, repayments.max ?? MOST_REPAYMENTS, [
          Validators.pattern(/^\d+$/)
        ]);
        this.limit(this.form.controls.rate, rate.min ?? 0, rate.max);
        this.reset();
      });
    });
    effect(() => {
      this.typed();
      untracked(() => {
        if (this.form.valid) {
          this.request.set(this.form.getRawValue());
        }
      });
    });
  }

  position(term: Term): number {
    return positionOf(this.request()?.[term] ?? 0, this.ranges()[term], this.sliders()[term]);
  }

  slide(term: Term, position: number): void {
    this.form.controls[term].setValue(valueAt(position, this.ranges()[term], this.sliders()[term]));
  }

  /** Read out by screen readers in place of the slider position. */
  sliderText(term: Term): (position: number) => string {
    return (position) => String(valueAt(position, this.ranges()[term], this.sliders()[term]));
  }

  reset(): void {
    this.form.reset(this.defaults());
    // Products saved before their limits were set can have a default outside them.
    if (this.form.invalid) {
      this.request.set(this.isFloating() ? null : this.defaults());
      Object.values(this.form.controls)
        .filter((control) => control.value !== null)
        .forEach((control) => control.markAsDirty());
    }
  }

  private limit(control: FormControl<number>, min: number, max: number | null, more: any[] = []): void {
    control.setValidators([
      Validators.required,
      Validators.min(min),
      ...(max === null ? [] : [Validators.max(max)]),
      ...more
    ]);
    control.updateValueAndValidity({ emitEvent: false });
  }
}
