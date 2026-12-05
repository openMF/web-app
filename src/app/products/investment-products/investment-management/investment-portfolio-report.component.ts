/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentManagementService, SERVICING_PERMISSIONS } from './investment-management.service';
import { NativeTransfer } from './investment-management.models';
import { ServicingEvidenceStateComponent, ServicingStatusComponent } from './investment-management.shared';
import {
  CancellationObservation,
  ReconciliationReport,
  cancellationStatus,
  latestCancellation
} from './investment-servicing.models';
import { servicingRead } from './investment-servicing-read';
import type { PortfolioEntry } from './investment-portfolio.component';

@Component({
  selector: 'mifosx-investment-portfolio-report',
  imports: [
    MatButtonModule,
    MatCardModule,
    RouterLink,
    TranslateModule,
    ServicingEvidenceStateComponent,
    ServicingStatusComponent
  ],
  template: `
    <mat-card appearance="outlined" class="servicing-detail">
      <h2>{{ 'Investment.management.servicing.activityReport' | translate }}</h2>
      <p>
        <code>{{ entry().applicationId }}</code>
      </p>
      <dl class="servicing-facts">
        <div>
          <dt>{{ 'Investment.management.tabs.cancellation' | translate }}</dt>
          <dd>
            @if (currentCancellation(); as request) {
              <mifosx-servicing-status [code]="status(request)" />
            } @else if (cancellation.result().value && cancellationAccountId() !== null) {
              {{ 'Investment.management.servicing.noCurrentRequest' | translate }}
            }
            <mifosx-servicing-evidence-state
              [loading]="cancellation.result().loading"
              [denied]="cancellation.result().denied"
              [error]="cancellation.result().error"
              [permission]="permissions.cancellationAudit"
              [retryable]="false"
            />
            <a mat-button [routerLink]="accountRoute()" [queryParams]="{ tab: 'cancellation' }">
              {{ 'Investment.management.tabs.cancellation' | translate }}
            </a>
          </dd>
        </div>
        @for (activity of activities; track activity.tab) {
          @let data = activity.read.result();
          <div>
            <dt>{{ activity.label | translate }}</dt>
            <dd>
              @if (data.value; as rows) {
                {{
                  (rows.length
                    ? 'Investment.management.servicing.transferEvidenceCount'
                    : 'Investment.management.servicing.noTransferEvidence'
                  ) | translate: { count: rows.length }
                }}
              }
              <mifosx-servicing-evidence-state
                [loading]="data.loading"
                [denied]="data.denied"
                [error]="data.error"
                [permission]="permissions[activity.permission]"
                [retryable]="false"
              />
              <a mat-button [routerLink]="accountRoute()" [queryParams]="{ tab: activity.tab }">{{
                activity.label | translate
              }}</a>
            </dd>
          </div>
        }
        <div>
          <dt>{{ 'Investment.management.tabs.reconciliation' | translate }}</dt>
          <dd>
            @if (reconciliation.result().value; as current) {
              {{ 'Investment.management.servicing.findingCount' | translate: { count: current.discrepancies.length } }}
              @if (!current.complete) {
                <span class="figure-note">{{ 'Investment.management.servicing.partialEvidence' | translate }}</span>
              }
            }
            <mifosx-servicing-evidence-state
              [loading]="reconciliation.result().loading"
              [denied]="reconciliation.result().denied"
              [error]="reconciliation.result().error"
              [permission]="permissions.financialReconciliation"
              [retryable]="false"
            />
            <a mat-button [routerLink]="accountRoute()" [queryParams]="{ tab: 'reconciliation' }">
              {{ 'Investment.management.tabs.reconciliation' | translate }}
            </a>
          </dd>
        </div>
      </dl>
    </mat-card>
  `,
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentPortfolioReportComponent {
  readonly entry = input.required<PortfolioEntry>();
  readonly clientId = input.required<number>();
  private readonly api = inject(InvestmentManagementService);
  readonly permissions = SERVICING_PERMISSIONS;
  readonly accountRoute = computed(() => [
    '/clients',
    this.clientId(),
    'investments',
    this.entry().applicationId
  ]);
  readonly cancellation = servicingRead<CancellationObservation[]>();
  readonly reconciliation = servicingRead<ReconciliationReport>();
  readonly activities = [
    {
      tab: 'interest',
      label: 'Investment.management.tabs.interest',
      permission: 'interestAudit',
      read: servicingRead<NativeTransfer[]>(),
      fetch: (id: string) => this.api.interestPayouts(id)
    },
    {
      tab: 'maturity',
      label: 'Investment.management.tabs.maturity',
      permission: 'settlementAudit',
      read: servicingRead<NativeTransfer[]>(),
      fetch: (id: string) => this.api.transferEvidence(id)
    }
  ] as const;
  readonly cancellationAccountId = computed(() => {
    const entry = this.entry();
    return entry.nativeAccount?.id ?? entry.application?.nativeFixedDepositAccountId ?? null;
  });
  readonly currentCancellation = computed(() => {
    const accountId = this.cancellationAccountId();
    return latestCancellation(
      this.cancellation.result().value,
      this.entry().application?.revision,
      accountId == null ? null : { account: accountId }
    );
  });
  readonly status = cancellationStatus;

  constructor() {
    effect(() => {
      const entry = this.entry();
      const client = this.clientId();
      untracked(() => {
        this.cancellation.clear();
        this.reconciliation.clear();
        this.activities.forEach((activity) => activity.read.clear());
        if (entry.state !== 'ready' || entry.application?.request.clientId !== client) return;
        const id = entry.applicationId;
        this.cancellation.load(this.api.can('cancellationAudit'), () => this.api.cancellationHistory(id, false));
        this.reconciliation.load(this.api.can('financialReconciliation'), () => this.api.financialReconciliation(id));
        for (const activity of this.activities) {
          activity.read.load(this.api.can(activity.permission), () => activity.fetch(id));
        }
      });
    });
  }
}
