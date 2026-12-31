/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryCountPipe } from '../shared/treasury-count.pipe';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { TreasuryUserComponent } from '../shared/treasury-user.component';
import { canUseTreasury } from '../treasury-access';
import { TreasuryService } from '../treasury.service';
import { activeVersion, pendingVersion, policyDifferences, previousVersion, serviceCurrency } from './treasury-policy';
import { ConfigurationVersion, isCount } from './treasury-policy.models';

/** Older versions stay one click away, so that the policy in force is not lost below its history. */
const RECENT_VERSIONS = 10;

/** Limits, risk colours and signature rules in force, and every version of them (WEB-1704). */
@Component({
  selector: 'mifosx-treasury-configuration',
  templateUrl: './treasury-configuration.component.html',
  styleUrls: ['./treasury-configuration.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatIcon,
    MatProgressBar,
    MatTableModule,
    TreasuryCountPipe,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryStatusComponent,
    TreasuryUserComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryConfigurationComponent {
  private readonly api = inject(TreasuryService);
  private readonly permissions = inject(AuthenticationService).getCredentials()?.permissions ?? [];

  readonly limitFields = [
    'warningBatchAmount',
    'maximumBatchAmount',
    'ceilingBatchAmount',
    'maximumTransactionAmount',
    'ceilingTransactionAmount',
    'maximumBatchItems',
    'ceilingBatchItems'
  ] as const;
  readonly dailyFields = [
    'warningAmount',
    'maximumAmount',
    'ceilingAmount',
    'maximumOperations',
    'ceilingOperations'
  ] as const;
  readonly limitColumns = [
    'service',
    'classification',
    ...this.limitFields
  ];
  readonly dailyColumns = [
    'currency',
    'classification',
    ...this.dailyFields
  ];
  readonly historyColumns = [
    'version',
    'status',
    'maker',
    'checker',
    'reason',
    'changes'
  ];
  readonly isCount = isCount;

  readonly versions = new TreasurySection<ConfigurationVersion[]>(inject(DestroyRef));
  readonly active = computed(() => activeVersion(this.versions.value() ?? []));
  readonly pending = computed(() => pendingVersion(this.versions.value() ?? []));
  readonly canPropose = computed(
    () => canUseTreasury(this.permissions, 'UPDATE_TREASURY_CONFIGURATION') && !!this.active() && !this.pending()
  );
  readonly services = computed(() => {
    const configuration = this.active()?.configuration;
    return (configuration?.services ?? []).map((service) => ({
      ...service,
      currencyCode: serviceCurrency(configuration, service.accountReference) ?? ''
    }));
  });
  readonly allVersions = signal(false);
  readonly history = computed(() => {
    const versions = this.versions.value() ?? [];
    return versions.slice(0, this.allVersions() ? undefined : RECENT_VERSIONS).map((version) => {
      const previous = previousVersion(versions, version);
      const { groups, otherSections } = policyDifferences(previous?.configuration ?? null, version.configuration);
      return {
        ...version,
        first: !previous,
        changes: groups.reduce((total, group) => total + (group.changes.length || 1), 0),
        otherSections: otherSections.length > 0
      };
    });
  });
  readonly olderVersions = computed(() => (this.versions.value()?.length ?? 0) - this.history().length);

  constructor() {
    this.load();
  }

  load(): void {
    this.versions.load(this.api.getConfigurationVersions());
  }
}
