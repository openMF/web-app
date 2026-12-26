/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { InvestmentAccountState } from './investment-account.state';
import { CursorFeed } from './investment-cursor-feed';
import { EvidenceRecorder, summarizeObservation } from './investment-evidence-recorder';
import {
  Evidence,
  NativeTransfer,
  ServicingObservation,
  SettlementPreview,
  evidence
} from './investment-management.models';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent,
  nativeStatusCode
} from './investment-management.shared';
import { InvestmentRequestKeyStore } from './investment-request-key.store';
import { confirmServicingRecord } from './investment-renewal.component';

@Component({
  selector: 'mifosx-investment-maturity',
  imports: [
    RouterLink,
    TranslateModule,
    MatButtonModule,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-maturity.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentMaturityComponent {
  readonly state = inject(InvestmentAccountState);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  private readonly requestKeys = inject(InvestmentRequestKeyStore);
  readonly canAudit = this.state.can('settlementAudit');
  readonly canReconcile = this.state.can('reconcile');
  readonly summarize = summarizeObservation;
  readonly preview = signal<Evidence<SettlementPreview>>(evidence());
  readonly currency = computed(
    () => this.preview().value?.currency ?? this.state.application().value?.currencyCode ?? ''
  );
  readonly transfers = new CursorFeed<NativeTransfer>(
    (after) => this.state.inScope(this.state.api.transferEvidence(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly history = new CursorFeed<ServicingObservation>(
    (after) => this.state.inScope(this.state.api.maturityHistory(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly recorder = new EvidenceRecorder(
    (key) => this.state.inScope(this.state.api.reconcile(this.state.verifiedId()!, key)),
    () => {
      if (this.canAudit) this.history.reload();
    },
    () => this.requestKeys.slot(this.state.verifiedId()!, 'MATURITY_RECONCILE')
  );
  /** Native status from BE-08; a linked account whose status was not reported reads UNVERIFIED, not NOT_LINKED. */
  readonly nativeStatus = (reported: string | null) =>
    nativeStatusCode(
      reported,
      this.state.nativeAccount()?.id,
      this.state.application().value?.nativeFixedDepositAccountId
    );
  private previewRead?: Subscription;

  constructor() {
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        if (!id) return;
        this.loadPreview(id);
        if (!this.canAudit) return;
        this.transfers.reload();
        this.history.reload();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.previewRead?.unsubscribe();
      this.transfers.cancel();
      this.history.cancel();
      this.recorder.cancel();
    });
  }

  reconcile(): void {
    if (!this.canReconcile || this.recorder.busy()) return;
    confirmServicingRecord(this.dialog, this.translate, 'reconcile').subscribe((result) => {
      if (result?.confirm) this.recorder.record();
    });
  }

  retryPreview(): void {
    const id = this.state.verifiedId();
    if (id) this.loadPreview(id);
  }

  private loadPreview(id: string): void {
    this.previewRead?.unsubscribe();
    if (!this.state.can('maturity')) {
      this.preview.set(evidence({ denied: true }));
      return;
    }
    this.preview.set(evidence({ loading: true }));
    this.previewRead = this.state.inScope(this.state.api.settlementPreview(id)).subscribe({
      next: (value) => this.preview.set(evidence({ value })),
      error: (error) => this.preview.set(evidence({ error: investmentError(error) }))
    });
  }
}
