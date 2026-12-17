/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatStepperPrevious } from '@angular/material/stepper';
import { MatTableModule } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { translatedCode } from 'app/products/loan-products/credit-product-policy/credit-product-policy-readiness.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CreditMoneyPipe } from './credit-origination-step.component';
import { CreditOriginationState } from './credit-origination.state';
import { DatedCashFlow, FinancialSummary, FinancingAmounts, QuotationRate } from './credit-quotation.model';

@Component({
  selector: 'mifosx-credit-quotation-summary',
  templateUrl: './credit-quotation-summary.component.html',
  styleUrls: [
    './credit-origination-step.component.scss',
    './credit-review.scss'
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatExpansionModule,
    MatProgressBar,
    MatStepperPrevious,
    MatTableModule,
    CreditMoneyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditQuotationSummaryComponent {
  readonly state = inject(CreditOriginationState);
  private readonly translate = inject(TranslateService);
  readonly customerName = input<string>();
  readonly financingFields: (keyof FinancingAmounts)[] = [
    'quotationAmount',
    'downPaymentAmount',
    'renewalSettlementAmount',
    'baseAmountToFinance',
    'totalFinancedPrincipal',
    'grossDisbursement',
    'customerPaidDeductions',
    'netCustomerProceeds'
  ];
  readonly analysisFields: (keyof FinancialSummary)[] = [
    'initialCustomerCashFlow',
    'netDisbursement',
    'totalRepaymentPrincipal',
    'totalInterest',
    'totalGraceInterest',
    'totalCommissions',
    'totalVat',
    'totalRecurringCharges',
    'totalCustomerFinancingCost'
  ];

  readonly cashFlowRows = computed(() =>
    (this.state.analysis()?.cashFlows ?? []).flatMap((day) => [
      ...day.lines.map((line) => ({ date: day.date, line, amount: line.amount })),
      { date: day.date, line: null as DatedCashFlow['lines'][number] | null, amount: day.signedNetAmount }
    ])
  );
  readonly cashFlowColumns = [
    'date',
    'category',
    'amount'
  ];

  /** A finding without backend detail text, labelled as in the earlier steps (the code if it has no label). */
  blockerLabel(code: string): string {
    return translatedCode(this.translate, 'creditProductPolicy.blockers.' + code, code);
  }

  rateValue(rate?: QuotationRate | null): string | null {
    return rate?.status === 'CALCULATED' &&
      typeof rate.annualPercentage === 'string' &&
      /^-?\d+(?:\.\d+)?$/.test(rate.annualPercentage)
      ? rate.annualPercentage
      : null;
  }

  assess() {
    this.state.loadAssessment();
  }
}
