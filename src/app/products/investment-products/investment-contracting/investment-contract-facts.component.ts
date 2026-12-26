/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { ServicingMoneyPipe } from '../investment-management/investment-management.shared';
import { Investment, InvestmentApplication } from './investment-contracting.models';

@Component({
  selector: 'mifosx-investment-contract-facts',
  imports: [
    TranslateModule,
    InvestmentCodePipe,
    ServicingMoneyPipe
  ],
  styleUrl: '../investment-products.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let draft = application();
    <dl class="investment-metadata">
      <div>
        <dt>{{ 'labels.inputs.Product' | translate }}</dt>
        <dd>{{ productName() || draft.request.productId }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.type' | translate }}</dt>
        <dd>{{ draft.investmentType | investmentCode }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.amount' | translate }}</dt>
        <dd>
          {{ draft.request.investmentAmount | servicingMoney: draft.currencyCode : investment()?.currencyDigits }}
        </dd>
      </div>
      <div>
        <dt>{{ 'Investment.simulator.term' | translate }}</dt>
        <dd>{{ 'Investment.simulator.days' | translate: { days: draft.request.termDays } }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.contracting.fields.requestedStartDate' | translate }}</dt>
        <dd>{{ draft.request.requestedStartDate }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.contracting.fields.fundingAccountId' | translate }}</dt>
        <dd>{{ investment()?.mainAccountNo || draft.request.fundingAccountId }}</dd>
      </div>
      @if (draft.annualRatePercent) {
        <div>
          <dt>{{ 'Investment.management.fields.contractualRate' | translate }}</dt>
          <dd>{{ draft.annualRatePercent | servicingMoney: '%' }}</dd>
        </div>
      }
      <div>
        <dt>{{ 'Investment.contracting.fields.interestPayoutMode' | translate }}</dt>
        <dd>{{ draft.request.interestPayoutMode | investmentCode }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.contracting.fields.capitalizationEnabled' | translate }}</dt>
        <dd>{{ draft.request.capitalizationEnabled | investmentCode }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.reinvestment' | translate }}</dt>
        <dd>{{ draft.request.automaticReinvestment | investmentCode }}</dd>
      </div>
      <div>
        <dt>{{ 'Investment.contracting.fields.requestedReinvestmentCount' | translate }}</dt>
        <dd>{{ draft.request.requestedReinvestmentCount }}</dd>
      </div>
      @if (draft.request.simulationId) {
        <div>
          <dt>{{ 'Investment.contracting.fields.simulationId' | translate }}</dt>
          <dd>{{ draft.request.simulationId }}</dd>
        </div>
      }
    </dl>
  `
})
export class InvestmentContractFactsComponent {
  readonly application = input.required<InvestmentApplication>();
  readonly productName = input<string | null>(null);
  /** The listing entry of the application: account number and currency digits. */
  readonly investment = input<Investment | null>(null);
}
