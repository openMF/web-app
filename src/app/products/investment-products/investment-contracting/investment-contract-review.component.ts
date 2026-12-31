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
import { InvestmentContractFactsComponent } from './investment-contract-facts.component';
import { InvestmentContractingBlockersComponent } from './investment-contracting-blockers.component';
import { InvestmentContractingHistoryComponent } from './investment-contracting-history.component';
import { ContractReadiness } from './investment-contracting.models';
import { InvestmentContractingState } from './investment-contracting.state';
import { InvestmentSignedDocumentComponent } from './investment-signed-document.component';

@Component({
  selector: 'mifosx-investment-contract-review',
  imports: [
    MatButtonModule,
    MatCardModule,
    TranslateModule,
    InvestmentFeedbackComponent,
    InvestmentContractFactsComponent,
    InvestmentContractingBlockersComponent,
    InvestmentContractingHistoryComponent,
    InvestmentSignedDocumentComponent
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
              <mifosx-investment-contract-facts
                [application]="app"
                [productName]="productName()"
                [investment]="workflow.investment()"
              />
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
              @if (workflow.canPrepare && workflow.editable()) {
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
              @if (contract.contractStatus === 'PREPARATION_DRAFT') {
                <mifosx-investment-signed-document [locked]="locked()" />
              }
              @if (workflow.contractTemplate(); as template) {
                @if (!template.approvedTemplateAvailable) {
                  <p>{{ 'Investment.contracting.documentUnavailable' | translate }}</p>
                }
              }
              <mifosx-investment-contracting-blockers
                current="contract"
                [blockers]="otherBlockers(contract)"
                (goTo)="goTo.emit($event)"
              />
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
  readonly goTo = output<number>();

  /** The signed document section already asks for the missing document. */
  otherBlockers(contract: ContractReadiness): string[] {
    return contract.contractStatus === 'PREPARATION_DRAFT'
      ? contract.blockers.filter((code) => code !== 'CONTRACT_DOCUMENT_REQUIRED')
      : contract.blockers;
  }
}
