/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SharedModule } from 'app/shared/shared.module';
import { AccountStatusComponent } from 'app/clients/clients-view/account-management/account-status.component';
import { Decimal } from '../investment-product.models';
import { fundingBalance, simulatesWithoutFunds } from './investment-simulator-validation';
import { FundingAssessment, FundingState } from './investment-simulator.models';
import { SimulationMoneyPipe } from './investment-simulation-result.component';

const MESSAGES: Record<FundingAssessment, string> = {
  NO_CUSTOMER: '',
  LOADING: 'Investment.simulator.funding.loading',
  PERMISSION_DENIED: 'Investment.simulator.funding.permissionDenied',
  NO_MAIN_ACCOUNT: 'Investment.simulator.funding.noMainAccount',
  BALANCE_UNAVAILABLE: 'Investment.simulator.funding.balanceUnavailable',
  ACCOUNT_INACTIVE: 'Investment.simulator.funding.inactive',
  CURRENCY_MISMATCH: 'Investment.simulator.funding.currencyMismatch',
  NOT_ASSESSED: 'Investment.simulator.funding.notAssessed',
  INSUFFICIENT_FUNDS: 'Investment.simulator.funding.insufficientHint',
  COVERED_UNVERIFIED: 'Investment.simulator.funding.covered'
};
/** Shows only the last four characters of a native account number. */
export function maskAccountNumber(value: string | null | undefined): string {
  if (!value) return '';
  return '•••• ' + value.slice(-4);
}

let nextFundingId = 0;
/** Read-only customer funding context. It never gates a quote and never implies funds are reserved. */
@Component({
  selector: 'mifosx-investment-funding-context',
  standalone: true,
  imports: [
    SharedModule,
    AccountStatusComponent,
    SimulationMoneyPipe
  ],
  templateUrl: './investment-funding-context.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-simulator.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentFundingContextComponent {
  readonly state = input.required<FundingState>();
  readonly assessment = input.required<FundingAssessment | null>();
  readonly showQuoteGuidance = input(true);
  readonly amount = input<Decimal | null>(null);
  readonly currencyCode = input<string | null>(null);
  /** Compact variant for the results step: assessment only, no account details. */
  readonly compact = input(false);
  /** Contracting shows the full number of the account that will be debited. */
  readonly showAccountNumber = input(false);
  readonly retry = output<void>();
  readonly headingId = 'investment-funding-context-' + nextFundingId++;
  readonly balance = computed(() => fundingBalance(this.state()));
  readonly message = computed(() => (this.assessment() ? MESSAGES[this.assessment()] : ''));
  readonly withoutFunds = computed(
    () => this.showQuoteGuidance() && !!this.assessment() && simulatesWithoutFunds(this.assessment())
  );
  readonly failure = computed(() => {
    const state = this.state();
    return state.kind === 'UNAVAILABLE' ? state.error : '';
  });
  readonly account = computed(() => {
    const state = this.state();
    return state.kind === 'AVAILABLE' ? state : null;
  });
  readonly maskAccountNumber = maskAccountNumber;
}
