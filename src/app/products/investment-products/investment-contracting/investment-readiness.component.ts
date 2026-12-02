/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { InvestmentContractingBlockersComponent } from './investment-contracting-blockers.component';
import { InvestmentContractingHistoryComponent } from './investment-contracting-history.component';
import { InvestmentContractingState } from './investment-contracting.state';

@Component({
  selector: 'mifosx-investment-readiness',
  imports: [
    MatButtonModule,
    MatCardModule,
    TranslateModule,
    InvestmentFeedbackComponent,
    InvestmentContractingBlockersComponent,
    InvestmentContractingHistoryComponent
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
          <mifosx-investment-feedback [error]="workflow.readinessError()" />
          <div class="section-actions">
            <button
              mat-stroked-button
              type="button"
              [disabled]="workflow.saving() || !!workflow.issue()"
              (click)="workflow.checkLatest()"
            >
              {{ 'Investment.contracting.refresh' | translate }}
            </button>
            @if (workflow.canUpdate) {
              <button mat-flat-button color="primary" type="button" [disabled]="locked()" (click)="workflow.validate()">
                {{ 'Investment.contracting.validate' | translate }}
              </button>
            }
          </div>
          @if (workflow.readiness(); as readiness) {
            <div class="investment-grid">
              @for (action of actions; track action.field) {
                <section>
                  <h3>{{ 'Investment.contracting.actionsByType.' + action.field | translate }}</h3>
                  <p>
                    {{
                      (readiness[action.field] ? 'Investment.contracting.ready' : 'Investment.contracting.blocked')
                        | translate
                    }}
                  </p>
                  @if (action.capability && workflow.template()?.[action.capability] === false) {
                    <p>{{ 'Investment.contracting.financialUnavailable' | translate }}</p>
                  } @else if (action.field === 'readyForFunding' && !readiness.readyForFunding) {
                    <p>{{ 'Investment.contracting.fundingUnavailable' | translate }}</p>
                  }
                </section>
              }
            </div>
            <mifosx-investment-contracting-blockers [blockers]="readiness.blockers" />
            @if (readiness.submissionBlockers.length) {
              <details>
                <summary>{{ 'Investment.contracting.submissionBlockers' | translate }}</summary>
                <mifosx-investment-contracting-blockers [blockers]="readiness.submissionBlockers" />
              </details>
            }
            @if (readiness.approvalBlockers.length) {
              <details>
                <summary>{{ 'Investment.contracting.approvalBlockers' | translate }}</summary>
                <mifosx-investment-contracting-blockers [blockers]="readiness.approvalBlockers" />
              </details>
            }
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
  readonly actions = [
    { field: 'readyForSubmission', capability: 'nativeSubmissionSupported' },
    { field: 'readyForApproval', capability: 'approvalSupported' },
    { field: 'readyForActivation', capability: 'activationSupported' },
    { field: 'readyForFunding', capability: undefined as undefined }
  ] as const;
}
