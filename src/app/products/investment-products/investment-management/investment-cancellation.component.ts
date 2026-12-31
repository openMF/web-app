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
  input,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { TranslateModule } from '@ngx-translate/core';
import { finalize, switchMap, filter, map, timeout } from 'rxjs';
import { InvestmentAccessService } from '../investment-access.service';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { InvestmentProductService, investmentError, requiresInvestmentReload } from '../investment-product.service';
import { outcomeUncertain } from '../investment-simulator/investment-simulator.service';
import { InvestmentAccountState } from './investment-account.state';
import { SERVICING_PERMISSIONS, servicingRequestKey } from './investment-management.service';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';
import { InvestmentRequestKeyStore } from './investment-request-key.store';
import {
  CancellationEvent,
  CancellationObservation,
  CancellationPreview,
  ClosureEvidence,
  NonRenewalAssessment,
  cancellationStatus,
  latestCancellation
} from './investment-servicing.models';
import { servicingRead } from './investment-servicing-read';
import { InvestmentCancellationPreviewComponent } from './investment-cancellation-preview.component';

interface DecisionConfirmation {
  action: CancellationEvent;
  accountId: number | null;
  reference: string;
  preview: CancellationPreview | null;
}

@Component({
  selector: 'mifosx-investment-cancellation-confirmation',
  imports: [
    MatButtonModule,
    MatDialogModule,
    TranslateModule,
    ServicingMoneyPipe
  ],
  template: `
    <h2 mat-dialog-title>{{ 'Investment.management.servicing.confirmTitle' | translate }}</h2>
    <mat-dialog-content>
      <p>
        {{
          'Investment.management.servicing.confirmAccount'
            | translate
              : {
                  reference: data.reference,
                  accountId: data.accountId ?? ('Investment.management.notAvailable' | translate)
                }
        }}
      </p>
      <p>
        {{
          (data.action === 'REQUEST'
            ? data.preview
              ? 'Investment.management.servicing.requestEarly'
              : 'Investment.management.servicing.requestNonRenewal'
            : data.action.startsWith('APPROVE_')
              ? 'Investment.management.servicing.approve'
              : 'Investment.management.servicing.reject'
          ) | translate
        }}
      </p>
      @if (data.preview; as quote) {
        <p>
          {{ 'Investment.management.servicing.interestPenalty' | translate }}:
          {{ quote.interestPenalty | servicingMoney: quote.currency }}
        </p>
        <p>
          {{ 'Investment.management.servicing.principalPenalty' | translate }}:
          {{ quote.principalPenalty | servicingMoney: quote.currency }}
        </p>
        <p>
          {{ 'Investment.management.servicing.netSettlement' | translate }}:
          {{ quote.estimatedNetSettlement | servicingMoney: quote.currency }}
        </p>
      }
      <p>{{ 'Investment.management.servicing.confirmDecision' | translate }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false" cdkFocusInitial>{{ 'labels.buttons.Cancel' | translate }}</button>
      <button mat-flat-button color="primary" [mat-dialog-close]="true">
        {{ 'Investment.management.servicing.confirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentCancellationConfirmationComponent {
  readonly data = inject<DecisionConfirmation>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'mifosx-investment-cancellation',
  imports: [
    MatButtonModule,
    MatPaginatorModule,
    TranslateModule,
    InvestmentCodePipe,
    InvestmentCancellationPreviewComponent,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-cancellation.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentCancellationComponent {
  readonly nonRenewal = input(false);
  readonly state = inject(InvestmentAccountState);
  private readonly access = inject(InvestmentAccessService);
  private readonly keys = inject(InvestmentRequestKeyStore);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly products = inject(InvestmentProductService);
  readonly permissions = SERVICING_PERMISSIONS;
  readonly application = computed(() => this.state.application().value);
  readonly preview = servicingRead<CancellationPreview>();
  readonly notice = servicingRead<NonRenewalAssessment>();
  readonly history = servicingRead<CancellationObservation[]>();
  readonly closure = servicingRead<ClosureEvidence>();
  private readonly product = servicingRead<string>();
  readonly productName = this.product.result;
  readonly assessment = computed(() => (this.nonRenewal() ? this.notice.result() : this.preview.result()));
  readonly busy = signal(false);
  readonly error = signal('');
  readonly pageIndex = signal(0);
  readonly pageSize = signal(5);
  readonly identifyStatus = cancellationStatus;
  readonly page = computed(() => {
    const rows = this.history.result().value ?? [];
    const end = rows.length - this.pageIndex() * this.pageSize();
    return rows.slice(Math.max(0, end - this.pageSize()), Math.max(0, end)).reverse();
  });
  readonly nativeAccountId = computed(() => this.preview.result().value?.nativeAccountId ?? null);
  readonly activationDate = computed(() => {
    const account = this.state.nativeAccount();
    return account?.id === this.nativeAccountId() ? account?.activationDate : null;
  });
  readonly latest = computed(() => {
    const revision = this.application()?.revision;
    const notice = this.notice.result().value;
    const nativeAccountId = this.nativeAccountId();
    return latestCancellation(
      this.history.result().value,
      revision,
      this.nonRenewal()
        ? notice?.cycle == null
          ? null
          : { cycle: notice.cycle }
        : nativeAccountId == null
          ? null
          : { account: nativeAccountId }
    );
  });

  constructor() {
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      const productId = this.application()?.request.productId;
      this.nonRenewal();
      untracked(() => {
        if (!id) return;
        this.error.set('');
        this.reload();
        if (productId && !this.nonRenewal()) {
          this.product.load(this.access.has('READ_FIXEDDEPOSITPRODUCT'), () =>
            this.state.inScope(this.products.getNativeFixedDepositProducts()).pipe(
              // Product discovery is optional; the verified application always supplies the product ID.
              map((products) => products?.find((product) => product.id === productId)?.name ?? '')
            )
          );
        }
      });
    });
  }

  reload(): void {
    const id = this.state.verifiedId();
    if (!id) return;
    const nonRenewal = this.nonRenewal();
    const api = this.state.api;
    const canRead = this.state.can('cancellation');
    const canAudit = this.state.can('cancellationAudit');
    if (nonRenewal) {
      this.notice.load(canRead, () => this.state.inScope(api.nonRenewal(id)));
    } else {
      this.preview.load(canRead, () => this.state.inScope(api.cancellationPreview(id)));
      this.closure.load(canAudit, () => this.state.inScope(api.closureEvidence(id)));
    }
    this.pageIndex.set(0);
    this.history.load(canAudit, () => this.state.inScope(api.cancellationHistory(id, nonRenewal)));
  }

  onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
  }

  canRequest(): boolean {
    const latest = this.latest();
    return (
      !!this.history.result().value &&
      !!this.assessment().value?.requestEligible &&
      this.state.can('requestCancellation') &&
      (!latest || cancellationStatus(latest) === 'REQUEST_REJECTED')
    );
  }

  canDecide(approve: boolean): boolean {
    const latest = this.latest();
    const actor = this.access.userId;
    return (
      !!latest &&
      latest.action === 'REQUEST' &&
      !!actor &&
      actor !== latest.actorId &&
      this.state.can('decideCancellation') &&
      (!approve || this.assessment().value?.requestEligible === true)
    );
  }

  confirm(decision: 'request' | 'approve' | 'reject'): void {
    const application = this.application();
    const assessment = this.assessment().value;
    if (!application || !assessment || this.busy() || !this.allowed(decision)) return;
    const latest = this.latest();
    const nonRenewal = this.nonRenewal();
    const action: CancellationEvent =
      decision === 'request' ? 'REQUEST' : decision === 'approve' ? `APPROVE_${latest!.id}` : `REJECT_${latest!.id}`;
    const nativeId = nonRenewal
      ? (this.state.renewal().value?.lineage?.nativeAccountId ?? null)
      : this.nativeAccountId();
    const cycleKey = nonRenewal ? this.notice.result().value?.cycle : nativeId;
    if (cycleKey == null) return;
    // A rejection opens a new request attempt. An uncertain retry keeps the same audit reference.
    const attempt = action === 'REQUEST' && latest ? `${action}:${latest.id}` : action;
    const slot = this.keys.slot(
      application.applicationId,
      `cancellation:${nonRenewal ? 'renewal' : 'early'}:${application.revision}:${cycleKey}:${attempt}`
    );
    this.busy.set(true);
    this.error.set('');
    const dialog = this.dialog.open(InvestmentCancellationConfirmationComponent, {
      data: {
        action,
        accountId: nativeId,
        reference: application.applicationId,
        preview: this.preview.result().value
      } satisfies DecisionConfirmation
    });
    this.state
      .inScope(dialog.afterClosed())
      .pipe(
        filter(
          (confirmed) =>
            confirmed === true &&
            this.application() === application &&
            this.assessment().value === assessment &&
            this.latest() === latest &&
            this.allowed(decision)
        ),
        switchMap(() => {
          const key = slot.get() ?? servicingRequestKey();
          slot.set(key);
          return this.state.inScope(
            this.state.api.cancellationDecision(application.applicationId, nonRenewal, action, key).pipe(timeout(30000))
          );
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          dialog.close();
          this.busy.set(false);
        })
      )
      .subscribe({
        next: () => {
          slot.clear();
          this.reload();
          if (nonRenewal) this.state.refreshRenewal();
        },
        error: (error: unknown) => {
          const uncertain = outcomeUncertain(error);
          if (!uncertain) slot.clear();
          this.error.set(uncertain ? 'Investment.management.servicing.reconcilingDecision' : investmentError(error));
          if (requiresInvestmentReload(error, true)) {
            this.reload();
            if (nonRenewal) this.state.refreshRenewal();
          }
        }
      });
  }

  private allowed(decision: 'request' | 'approve' | 'reject'): boolean {
    return decision === 'request' ? this.canRequest() : this.canDecide(decision === 'approve');
  }
}
