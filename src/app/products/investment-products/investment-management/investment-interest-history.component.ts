/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { InvestmentAccountState } from './investment-account.state';
import { CursorFeed } from './investment-cursor-feed';
import { NativeTransaction, NativeTransfer } from './investment-management.models';
import {
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';

/** Native state of a posting row; reversal rows and reversed originals are never shown as effective interest. */
export function transactionState(row: NativeTransaction): 'REVERSED' | 'REVERSAL' | 'EFFECTIVE' {
  return row.reversed ? 'REVERSED' : row.reversal ? 'REVERSAL' : 'EFFECTIVE';
}

@Component({
  selector: 'mifosx-investment-interest-history',
  imports: [
    TranslateModule,
    MatButtonModule,
    InvestmentCodePipe,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-interest-history.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentInterestHistoryComponent {
  readonly state = inject(InvestmentAccountState);
  readonly canAudit = this.state.can('interestAudit');
  readonly stateOf = transactionState;
  readonly postings = new CursorFeed<NativeTransaction>(
    (after) => this.state.inScope(this.state.api.interestPostings(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly payouts = new CursorFeed<NativeTransfer>(
    (after) => this.state.inScope(this.state.api.interestPayouts(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly application = computed(() => this.state.application().value!);
  readonly currency = computed(() => this.application().currencyCode);
  /** Null until BE-06 readiness provides the capability; never assumed unsupported while evidence is unavailable. */
  readonly capitalizationSupported = computed(
    () => this.state.interest().value?.capabilities.capitalizationSupported ?? null
  );

  constructor() {
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        if (!id || !this.canAudit) return;
        this.postings.reload();
        this.payouts.reload();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.postings.cancel();
      this.payouts.cancel();
    });
  }
}
