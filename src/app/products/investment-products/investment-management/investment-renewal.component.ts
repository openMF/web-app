/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { InvestmentAccountState } from './investment-account.state';
import { CursorFeed } from './investment-cursor-feed';
import { EvidenceRecorder, summarizeObservation } from './investment-evidence-recorder';
import { ServicingCycle, ServicingObservation } from './investment-management.models';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';
import { InvestmentRequestKeyStore } from './investment-request-key.store';

export function confirmServicingRecord(dialog: MatDialog, translate: TranslateService, kind: 'renewal' | 'reconcile') {
  return dialog
    .open(ConfirmationDialogComponent, {
      data: {
        heading: translate.instant(`Investment.management.confirm.${kind}Heading`),
        dialogContext: translate.instant(`Investment.management.confirm.${kind}`),
        type: 'Basic'
      }
    })
    .afterClosed();
}

@Component({
  selector: 'mifosx-investment-renewal',
  imports: [
    RouterLink,
    TranslateModule,
    MatButtonModule,
    InvestmentCodePipe,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-renewal.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentRenewalComponent {
  readonly state = inject(InvestmentAccountState);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requestKeys = inject(InvestmentRequestKeyStore);
  readonly canAudit = this.state.can('renewalAudit');
  readonly canManage = this.state.can('manageRenewal');
  readonly summarize = summarizeObservation;
  readonly application = computed(() => this.state.application().value!);
  readonly currency = computed(() => this.application().currencyCode);
  /** Draft preferences remain editable through FE-03; nothing else here changes a reinvestment instruction. */
  readonly canEditDraft = computed(
    () => this.application().applicationStatus === 'DRAFT' && this.state.can('updateApplication')
  );
  readonly cycles = new CursorFeed<ServicingCycle>(
    (after) => this.state.inScope(this.state.api.renewalCycles(this.state.verifiedId()!, after)),
    (row) => row.number,
    -1
  );
  readonly history = new CursorFeed<ServicingObservation>(
    (after) => this.state.inScope(this.state.api.renewalHistory(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly recorder = new EvidenceRecorder(
    (key) => this.state.inScope(this.state.api.prepareRenewal(this.state.verifiedId()!, key)),
    () => {
      if (this.canAudit) this.history.reload();
    },
    () => this.requestKeys.slot(this.state.verifiedId()!, 'RENEWAL_PREPARE')
  );

  constructor() {
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        if (!id || !this.canAudit) return;
        this.cycles.reload();
        this.history.reload();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.cycles.cancel();
      this.history.cancel();
      this.recorder.cancel();
    });
  }

  prepare(): void {
    if (!this.canManage || this.recorder.busy()) return;
    confirmServicingRecord(this.dialog, this.translate, 'renewal').subscribe((result) => {
      if (result?.confirm) this.recorder.record();
    });
  }
}
