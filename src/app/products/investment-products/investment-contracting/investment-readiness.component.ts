/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { InvestmentAuthorizationComponent } from './investment-authorization.component';
import { InvestmentContractingHistoryComponent } from './investment-contracting-history.component';
import { InvestmentContractingState } from './investment-contracting.state';
import { InvestmentOpenedComponent } from './investment-opened.component';

@Component({
  selector: 'mifosx-investment-readiness',
  imports: [
    MatButtonModule,
    MatCardModule,
    TranslateModule,
    InvestmentFeedbackComponent,
    InvestmentAuthorizationComponent,
    InvestmentContractingHistoryComponent,
    InvestmentOpenedComponent
  ],
  styleUrls: [
    '../investment-products.scss',
    './investment-contracting-section.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-card appearance="outlined">
      <mat-card-header
        ><h2 mat-card-title>{{ 'Investment.contracting.readiness' | translate }}</h2></mat-card-header
      >
      <mat-card-content>
        @if (workflow.application(); as app) {
          <dl class="investment-metadata">
            <div>
              <dt>{{ 'Investment.contracting.applicationStatus' | translate }}</dt>
              <dd>{{ 'Investment.contracting.status.' + app.applicationStatus | translate }}</dd>
            </div>
            <div>
              <dt>{{ 'Investment.contracting.fundingStatus' | translate }}</dt>
              <dd>{{ 'Investment.contracting.status.' + app.fundingStatus | translate }}</dd>
            </div>
          </dl>
          <mifosx-investment-feedback [error]="workflow.readinessError() || workflow.investmentError()" />
          <div class="section-actions">
            <button
              mat-stroked-button
              type="button"
              [disabled]="workflow.saving() || !!workflow.issue()"
              (click)="workflow.checkLatest()"
            >
              {{ 'Investment.contracting.refresh' | translate }}
            </button>
            @if (workflow.canUpdate && workflow.editable()) {
              <button mat-stroked-button type="button" [disabled]="locked()" (click)="workflow.validate()">
                {{ 'Investment.contracting.validate' | translate }}
              </button>
            }
          </div>
          @if (app.applicationStatus === 'ACTIVE') {
            @if (workflow.investment(); as investment) {
              <mifosx-investment-opened [investment]="investment" />
            }
          } @else {
            <mifosx-investment-authorization [locked]="locked()" (goTo)="goTo.emit($event)" />
          }
          @if (workflow.has('READ_INVESTMENT_APPLICATION_AUDIT')) {
            <mifosx-investment-contracting-history section="application" />
          }
        } @else {
          <p>{{ 'Investment.contracting.saveFirst' | translate }}</p>
        }
      </mat-card-content>
    </mat-card>
  `
})
export class InvestmentReadinessComponent {
  readonly workflow = inject(InvestmentContractingState);
  readonly locked = input(false);
  readonly goTo = output<number>();
}
