/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatStepper, MatStepperPrevious } from '@angular/material/stepper';
import { MatTableModule } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { translatedCode } from 'app/products/loan-products/credit-product-policy/credit-product-policy-readiness.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CalendarRow } from './credit-calendar';
import { CreditMoneyPipe } from './credit-origination-step.component';
import { CreditOriginationState } from './credit-origination.state';
import { Money, ScheduleTotals } from './credit-quotation.model';

type PeriodAmount = {
  [Key in keyof CalendarRow['period']]-?: CalendarRow['period'][Key] extends Money ? Key : never;
}[keyof CalendarRow['period']];

@Component({
  selector: 'mifosx-credit-payment-calendar',
  templateUrl: './credit-payment-calendar.component.html',
  styleUrls: [
    './credit-origination-step.component.scss',
    './credit-review.scss'
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatStepperPrevious,
    MatTableModule,
    CreditMoneyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditPaymentCalendarComponent {
  readonly state = inject(CreditOriginationState);
  private readonly stepper = inject(MatStepper);
  private readonly translate = inject(TranslateService);

  readonly amounts: { key: PeriodAmount; total?: keyof ScheduleTotals }[] = [
    { key: 'openingPrincipal' },
    { key: 'principal', total: 'principal' },
    { key: 'interest', total: 'interest' },
    { key: 'interestAccrued', total: 'interestAccrued' },
    { key: 'deferredInterest', total: 'deferredInterest' },
    { key: 'interestVat', total: 'interestVat' },
    { key: 'totalPayment', total: 'payments' },
    { key: 'closingPrincipal', total: 'finalOutstandingPrincipal' },
    { key: 'deferredInterestBalance', total: 'finalDeferredInterestBalance' },
    { key: 'capitalizedInterest', total: 'capitalizedInterest' },
    { key: 'waivedInterest', total: 'waivedInterest' }
  ];

  get columns(): string[] {
    const columns = [
      'period',
      'dueDate',
      ...this.amounts.slice(0, 6).map(({ key }) => key),
      'feeAmount',
      'feeVat',
      ...this.amounts.slice(6, 9).map(({ key }) => key)
    ];
    const treatment = this.state.schedule()?.terms.deferredInterestTreatment;
    if (treatment === 'CAPITALIZE') columns.push('capitalizedInterest');
    if (treatment === 'WAIVE') columns.push('waivedInterest');
    return columns;
  }

  next() {
    if (this.state.reviewCalendar()) this.stepper.next();
  }

  retry() {
    this.state.recalculate('charges');
    if (!this.state.chargesGate.valid) this.stepper.previous();
  }

  /** A finding without backend detail text, labelled as in the earlier steps (the code if it has no label). */
  blockerLabel(code: string): string {
    return translatedCode(this.translate, 'creditProductPolicy.blockers.' + code, code);
  }
}
