/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { InvestmentContractFactsComponent } from './investment-contract-facts.component';
import { InvestmentContractingBlockersComponent } from './investment-contracting-blockers.component';
import { InvestmentContractingHistoryComponent } from './investment-contracting-history.component';
import { InvestmentContractingState } from './investment-contracting.state';

@Component({
  selector: 'mifosx-investment-contract-review',
  imports: [
    MatButtonModule,
    MatCardModule,
    TranslateModule,
    InvestmentFeedbackComponent,
    InvestmentContractFactsComponent,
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
        ><h2 mat-card-title>{{ 'Investment.contracting.contract' | translate }}</h2></mat-card-header
      >
      <mat-card-content>
        @if (workflow.application(); as app) {
          @if (!workflow.canReadContract) {
            <mifosx-investment-feedback error="Investment.forbidden" />
          } @else {
            <mifosx-investment-feedback [error]="workflow.contractError()" />
            @if (workflow.contract(); as contract) {
              <mifosx-investment-contract-facts [application]="app" [productName]="productName()" />
              <dl class="investment-metadata">
                <div>
                  <dt>{{ 'Investment.contracting.fields.applicationRevision' | translate }}</dt>
                  <dd>{{ contract.applicationRevision }}</dd>
                </div>
                <div>
                  <dt>{{ 'Investment.contracting.fields.beneficiaryRevision' | translate }}</dt>
                  <dd>{{ contract.beneficiaryRevision }}</dd>
                </div>
                @if (workflow.allocation(); as allocation) {
                  <div>
                    <dt>{{ 'Investment.contracting.totalAllocation' | translate }}</dt>
                    <dd>{{ allocation.allocationTotal }}%</dd>
                  </div>
                }
                <div>
                  <dt>{{ 'Investment.contracting.fields.contractVersion' | translate }}</dt>
                  <dd>{{ contract.contractVersion ?? '—' }}</dd>
                </div>
                <div>
                  <dt>{{ 'Investment.contracting.contractStatus' | translate }}</dt>
                  <dd>{{ 'Investment.contracting.status.' + contract.contractStatus | translate }}</dd>
                </div>
              </dl>
              <p>{{ 'Investment.contracting.metadataHint' | translate }}</p>
              @if (workflow.canPrepare) {
                <div class="section-actions">
                  <button
                    mat-flat-button
                    color="primary"
                    type="button"
                    [disabled]="
                      locked() ||
                      !workflow.complete() ||
                      !workflow.contractTemplate() ||
                      contract.contractStatus === 'PREPARATION_DRAFT' ||
                      contract.applicationRevision !== app.revision ||
                      contract.beneficiaryRevision !== workflow.allocation()?.revision
                    "
                    (click)="workflow.prepareContract()"
                  >
                    {{ 'Investment.contracting.prepare' | translate }}
                  </button>
                </div>
              }
              <mifosx-investment-contracting-blockers [blockers]="blockers()" />
              @if (workflow.contractTemplate(); as template) {
                <dl class="investment-metadata">
                  <div>
                    <dt>{{ 'Investment.contracting.approvedTemplate' | translate }}</dt>
                    <dd>
                      {{
                        (template.approvedTemplateAvailable ? 'Investment.supported' : 'Investment.unsupported')
                          | translate
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>{{ 'Investment.contracting.upload' | translate }}</dt>
                    <dd>
                      {{ (template.uploadSupported ? 'Investment.supported' : 'Investment.unsupported') | translate }}
                    </dd>
                  </div>
                  <div>
                    <dt>{{ 'Investment.contracting.signature' | translate }}</dt>
                    <dd>
                      {{
                        (template.signatureVerificationSupported ? 'Investment.supported' : 'Investment.unsupported')
                          | translate
                      }}
                    </dd>
                  </div>
                </dl>
                @if (workflow.has('PREPARE_INVESTMENT_CONTRACT')) {
                  <button mat-stroked-button type="button" disabled aria-describedby="document-restriction">
                    {{ 'Investment.contracting.generate' | translate }}
                  </button>
                  <p id="document-restriction">{{ 'Investment.contracting.documentUnavailable' | translate }}</p>
                }
              }
            }
          }
          @if (workflow.has('READ_INVESTMENT_CONTRACT_AUDIT')) {
            <mifosx-investment-contracting-history section="contract" />
          }
        } @else {
          <p>{{ 'Investment.contracting.saveFirst' | translate }}</p>
        }
      </mat-card-content>
    </mat-card>
  `
})
export class InvestmentContractReviewComponent {
  readonly workflow = inject(InvestmentContractingState);
  readonly locked = input(false);
  readonly productName = input<string | null>(null);
  readonly blockers = computed(() => [
    ...(this.workflow.contract()?.blockers ?? []),
    ...(this.workflow.contractTemplate()?.blockers ?? [])
  ]);
}
