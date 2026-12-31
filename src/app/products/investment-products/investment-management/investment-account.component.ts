/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabChangeEvent, MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from 'environments/environment';
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import { isSimulationId } from '../investment-simulator/investment-simulator-validation';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { InvestmentAccountState } from './investment-account.state';
import { InvestmentAccountOverviewComponent } from './investment-account-overview.component';
import { InvestmentAuditComponent } from './investment-audit.component';
import { InvestmentInterestHistoryComponent } from './investment-interest-history.component';
import { InvestmentInterestScheduleComponent } from './investment-interest-schedule.component';
import { InvestmentMaturityComponent } from './investment-maturity.component';
import { ServicingStatusComponent, nativeStatusCode } from './investment-management.shared';
import { InvestmentRenewalComponent } from './investment-renewal.component';
import { InvestmentTransactionsComponent } from './investment-transactions.component';

import { InvestmentCancellationComponent } from './investment-cancellation.component';
import { InvestmentFinancialReportComponent } from './investment-financial-report.component';
import { InvestmentReconciliationComponent } from './investment-reconciliation.component';

export const ACCOUNT_TABS = [
  'overview',
  'schedule',
  'interest',
  'reinvestment',
  'maturity',
  'transactions',
  'audit',
  'cancellation',
  'financial',
  'reconciliation'
] as const;
export type AccountTab = (typeof ACCOUNT_TABS)[number];

@Component({
  selector: 'mifosx-investment-account',
  imports: [
    RouterLink,
    TranslateModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    MatTabsModule,
    InvestmentCodePipe,
    ServicingStatusComponent,
    InvestmentAccountOverviewComponent,
    InvestmentInterestScheduleComponent,
    InvestmentInterestHistoryComponent,
    InvestmentRenewalComponent,
    InvestmentMaturityComponent,
    InvestmentTransactionsComponent,
    InvestmentAuditComponent,
    InvestmentCancellationComponent,
    InvestmentFinancialReportComponent,
    InvestmentReconciliationComponent
  ],
  providers: [InvestmentAccountState],
  templateUrl: './investment-account.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss',
    './investment-account.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentAccountComponent {
  readonly state = inject(InvestmentAccountState);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly tabs = ACCOUNT_TABS;
  readonly selectedIndex = signal(0);
  readonly customer = signal<{ id: number; displayName: string } | null>(null);
  readonly routeError = signal('');
  readonly application = computed(() => this.state.application().value);
  readonly nativeStatus = computed(() =>
    nativeStatusCode(
      this.state.nativeAccount()?.status ?? this.application()?.nativeAccountStatus,
      this.state.nativeAccount()?.id,
      this.application()?.nativeFixedDepositAccountId
    )
  );
  private routeKey = '';

  constructor() {
    // Params change on every navigation between investments (the reused component sees no new route data then);
    // resolved data is read from the snapshot, and routeKey ignores navigations that change only the query.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.enter());
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const index = ACCOUNT_TABS.indexOf(params.get('tab') as AccountTab);
      this.selectedIndex.set(Math.max(0, index));
    });
    inject(DestroyRef).onDestroy(() => this.state.reset());
  }

  selectTab(event: MatTabChangeEvent): void {
    if (event.index === this.selectedIndex()) return;
    this.selectedIndex.set(event.index);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: ACCOUNT_TABS[event.index] },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  private enter(): void {
    const snapshot = this.route.snapshot;
    const id = Number(snapshot.paramMap.get('clientId'));
    const applicationId = snapshot.paramMap.get('applicationId') ?? '';
    const client = snapshot.data['clientViewData'];
    const key = id + '/' + applicationId;
    if (key === this.routeKey) return;
    this.routeKey = key;
    this.state.reset();
    this.customer.set(null);
    this.routeError.set('');
    if (!positiveId(id) || client?.id !== id) {
      this.routeError.set('Investment.simulator.customerUnverified');
      return;
    }
    if (!isSimulationId(applicationId)) {
      this.routeError.set('Investment.contracting.invalidId');
      return;
    }
    this.customer.set({
      id,
      displayName: environment.complianceHideClientData ? '' : (client.displayName ?? '')
    });
    this.state.open(id, applicationId);
  }
}
