/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ServicingMoneyPipe } from '../investment-management/investment-management.shared';
import { Investment } from './investment-contracting.models';

/** What the backend opened: shown only for an application whose native account exists and was funded. */
@Component({
  selector: 'mifosx-investment-opened',
  imports: [
    MatButtonModule,
    RouterLink,
    TranslateModule,
    ServicingMoneyPipe
  ],
  styleUrls: [
    '../investment-products.scss',
    './investment-contracting-section.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let opened = investment();
    <section class="opened" role="status">
      <h3>{{ 'Investment.contracting.openedTitle' | translate }}</h3>
      <dl class="investment-metadata">
        <div>
          <dt>{{ 'Investment.contracting.fields.applicationId' | translate }}</dt>
          <dd>{{ opened.applicationId }}</dd>
        </div>
        <div>
          <dt>{{ 'Investment.contracting.investmentAccount' | translate }}</dt>
          <dd>{{ opened.nativeAccountNo }}</dd>
        </div>
        <div>
          <dt>{{ 'labels.inputs.Status' | translate }}</dt>
          <dd>{{ 'Investment.management.status.' + opened.lifecycle | translate }}</dd>
        </div>
        <div>
          <dt>{{ 'Investment.amount' | translate }}</dt>
          <dd>{{ opened.principal | servicingMoney: opened.currencyCode : opened.currencyDigits }}</dd>
        </div>
        <div>
          <dt>{{ 'Investment.management.fields.contractualRate' | translate }}</dt>
          <dd>{{ opened.annualRatePercent | servicingMoney: '%' }}</dd>
        </div>
        <div>
          <dt>{{ 'Investment.contracting.fundingStatus' | translate }}</dt>
          <dd>
            {{
              'Investment.contracting.fundedFrom'
                | translate: { account: opened.mainAccountNo, transfer: opened.fundingTransferId }
            }}
          </dd>
        </div>
        <div>
          <dt>{{ 'Investment.contracting.openingDate' | translate }}</dt>
          <dd>{{ opened.openingDate }}</dd>
        </div>
        <div>
          <dt>{{ 'Investment.management.fields.maturityDate' | translate }}</dt>
          <dd>{{ opened.maturityDate }}</dd>
        </div>
      </dl>
      <div class="section-actions">
        <a
          mat-flat-button
          color="primary"
          [routerLink]="['/clients', opened.clientId, 'investments', opened.applicationId]"
          >{{ 'Investment.contracting.viewInvestment' | translate }}</a
        >
        <a mat-stroked-button [routerLink]="['/clients', opened.clientId, 'investments']">{{
          'Investment.management.portfolio.title' | translate
        }}</a>
      </div>
    </section>
  `
})
export class InvestmentOpenedComponent {
  readonly investment = input.required<Investment>();
}
