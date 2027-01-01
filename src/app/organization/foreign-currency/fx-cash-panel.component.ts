/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { _ as extract } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CONFIGURATION_LINKS, ConfigurationLink } from '../base-teller/workspace/teller-configuration-links';
import { absDecimal, Decimal } from '../base-teller/workspace/teller-decimal';
import { FxAmountPipe } from './fx-amount.pipe';
import { FxBreakdown, FxBreakdownRow } from './fx-breakdown';

/** Bills and coins of one currency that enter or leave the drawer, with their reconciliation. */
@Component({
  selector: 'mifosx-fx-cash-panel',
  templateUrl: './fx-cash-panel.component.html',
  styleUrls: ['./fx-cash-panel.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    FxAmountPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FxCashPanelComponent {
  private readonly auth = inject(AuthenticationService);
  readonly breakdown = input.required<FxBreakdown>();
  readonly retry = output<void>();

  readonly inflow = computed(() => this.breakdown().direction === 'INFLOW');
  readonly titleId = computed(() => 'fx-cash-' + this.breakdown().direction.toLowerCase());
  readonly groups = computed(() => {
    const breakdown = this.breakdown();
    return [
      { label: extract('fx.bills'), coin: false, rows: breakdown.bills(), total: breakdown.billsTotal() },
      { label: extract('fx.coins'), coin: true, rows: breakdown.coins(), total: breakdown.coinsTotal() }
    ].filter((group) => group.rows.length);
  });
  readonly missing = computed(() => {
    const difference = this.breakdown().difference();
    return difference && absDecimal(difference);
  });
  /** The administration screen that resolves the panel's problem, for users who may use it. */
  readonly link = computed<ConfigurationLink | undefined>(() => {
    const status = this.breakdown().status();
    const link =
      status === 'unconfigured'
        ? CONFIGURATION_LINKS.catalog
        : status === 'insufficient'
          ? CONFIGURATION_LINKS.provisioning
          : this.breakdown().error()?.link;
    return link?.allowed(this.auth.getCredentials()?.permissions ?? []) ? link : undefined;
  });

  /** Whole denominations read `500`; fractions keep the decimals of their currency, as in `0.50`. */
  valuePlaces(value: Decimal): number {
    return value.units % 10n ** BigInt(value.scale) === 0n ? 0 : this.breakdown().decimalPlaces;
  }

  /** An emptied field means no pieces. */
  settle({ control }: FxBreakdownRow): void {
    if (control.value === null) control.setValue(0);
  }
}
