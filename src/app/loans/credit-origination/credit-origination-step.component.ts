/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Pipe, PipeTransform, inject, input } from '@angular/core';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatStepper, MatStepperNext } from '@angular/material/stepper';
import { TranslateService } from '@ngx-translate/core';
import { translatedCode } from 'app/products/loan-products/credit-product-policy/credit-product-policy-readiness.component';
import { AccountMoneyPipe } from 'app/clients/clients-view/account-management/account-money.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CreditOriginationState, CreditStage } from './credit-origination.state';
import { NativeCharge } from 'app/products/loan-products/credit-product-policy/credit-product-policy.model';
import { FinancingAmounts, FinancingPreview, availableTreatments } from './credit-quotation.model';

@Pipe({ name: 'creditMoney', pure: false })
export class CreditMoneyPipe extends AccountMoneyPipe implements PipeTransform {
  private readonly translation = inject(TranslateService);

  override transform(value: string | null | undefined, currency?: string, digits?: number): string {
    if (value == null || !this.accepts(value, digits)) return this.translation.instant('creditReview.unavailable');
    return super.transform(value, currency, digits);
  }

  /** Totals may have more digits than a single input. Keep the shared exact formatter. */
  protected override accepts(value: string, digits?: number): boolean {
    const match = /^-?\d+(?:\.(\d+))?$/.exec(value);
    return !!match && (match[1] ?? '').replace(/0+$/, '').length <= (digits ?? 6);
  }
}

@Pipe({ name: 'creditFee' })
export class CreditFeePipe implements PipeTransform {
  transform(charges: FinancingPreview['charges'], code: string) {
    return charges.find((charge) => charge.code === code);
  }
}

@Pipe({ name: 'creditNativeCharge' })
export class CreditNativeChargePipe implements PipeTransform {
  transform(charges: NativeCharge[], id: number) {
    return charges.find((charge) => charge.chargeId === id);
  }
}

@Component({
  selector: 'mifosx-credit-origination-step',
  templateUrl: './credit-origination-step.component.html',
  styleUrl: './credit-origination-step.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatRadioButton,
    MatRadioGroup,
    MatStepperNext,
    CreditMoneyPipe,
    CreditFeePipe,
    CreditNativeChargePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditOriginationStepComponent {
  private readonly translate = inject(TranslateService);
  private readonly stepper = inject(MatStepper);
  readonly stage = input.required<CreditStage>();
  readonly customerName = input<string>();
  readonly state = inject(CreditOriginationState);
  readonly treatments = availableTreatments;

  readonly financingFields: (keyof FinancingAmounts)[] = [
    'quotationAmount',
    'downPaymentAmount',
    'renewalSettlementAmount',
    'baseAmountToFinance',
    'financedCharges',
    'totalFinancedPrincipal',
    'grossDisbursement',
    'customerPaidDeductions',
    'netCustomerProceeds',
    'requiredLiquidCollateral',
    'verifiedLiquidCollateral',
    'liquidCollateralShortfall'
  ];

  readonly updatedFields: (keyof FinancingAmounts)[] = [
    'financedCharges',
    'customerPaidDeductions',
    'separatelyPaidCosts',
    'totalFinancedPrincipal',
    'grossDisbursement',
    'netCustomerProceeds',
    'requiredLiquidCollateral',
    'liquidCollateralShortfall'
  ];

  get calculating() {
    return this.state.mode() === 'checking' || this.state.calculating();
  }

  get failure() {
    return this.state.discoveryFailure() ?? this.state.failure();
  }

  get limits() {
    return this.state.policy()?.downPayment;
  }

  get downPaymentMode() {
    return this.state.financingForm.controls.downPaymentMode.value;
  }

  get blockers() {
    const financing = this.state.financing();
    const schedule = this.state.schedule();
    const cost = this.state.cost();
    if (this.stage() === 'details') return financing?.blockers ?? this.state.context()?.readiness.blockers ?? [];
    if (this.stage() === 'charges' && cost) return cost.blockers;
    if (!schedule) return financing?.blockers ?? [];
    return [
      ...schedule.financing.blockers,
      ...schedule.blockers
    ];
  }

  back() {
    if (this.state.detailsGate.invalid) this.stepper.selectedIndex = 0;
    else this.stepper.previous();
  }

  blockerLabel(code: string): string {
    return translatedCode(this.translate, 'creditProductPolicy.blockers.' + code, code);
  }

  reviewCalendar() {
    if (this.state.reviewCharges()) this.stepper.next();
  }

  recalculate() {
    if (this.state.mode() === 'blocked' || !this.state.inputReady || this.state.context()?.accountFailure) {
      this.state.reload();
    } else {
      this.state.recalculate(this.stage());
    }
  }
}
