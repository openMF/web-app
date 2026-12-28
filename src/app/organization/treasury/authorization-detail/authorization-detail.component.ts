/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CheckerDecision, DecisionAttempt, checkerDecisions, decisionKey } from '../shared/treasury-decision';
import {
  TreasuryDecisionDialogComponent,
  TreasuryDecisionDialogData,
  TreasuryDecisionDialogResult
} from '../shared/treasury-decision-dialog.component';
import { TreasuryCodeGroup, TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { PAGE_SIZES } from '../shared/treasury-table-query';
import { canUseTreasury } from '../treasury-access';
import { TreasuryNotice, decisionRefusal, isOutcomeUnknown, needsNewReview } from '../treasury-errors';
import { AuthorizationDetail, AuthorizationLine, Page, TreasuryEvent } from '../treasury.models';
import { TreasuryService } from '../treasury.service';

const HISTORY_SIZE = 50;
/** Limits on the number of movements; every other limit is an amount. */
const COUNT_LIMITS = [
  'ITEM',
  'DAILY_OPERATION'
];

const LIMIT_REASONS: Record<string, string> = {
  _WARNING_REACHED: 'WARNING',
  _LIMIT_EXCEEDED: 'EXCEEDED',
  _CEILING_EXCEEDED: 'PROHIBITED',
  _LIMIT_NOT_CONFIGURED: 'NOT_CONFIGURED'
};

/** Everything a checker reviews before signing a batch, and the signature itself (WEB-1704). */
@Component({
  selector: 'mifosx-authorization-detail',
  templateUrl: './authorization-detail.component.html',
  styleUrls: ['./authorization-detail.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatIcon,
    MatPaginatorModule,
    MatProgressBar,
    MatTableModule,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuthorizationDetailComponent {
  private readonly api = inject(TreasuryService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthenticationService);
  private readonly credentials = this.auth.getCredentials();

  readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('authorizationId'));
  readonly pageSizes = PAGE_SIZES;
  readonly limitColumns = [
    'limit',
    'evaluated',
    'warning',
    'maximum',
    'ceiling',
    'outcome'
  ];
  readonly lineColumns = [
    'reference',
    'transactionType',
    'customer',
    'destination',
    'amount',
    'processingStatus'
  ];

  readonly detail = new TreasurySection<AuthorizationDetail>(this.destroyRef);
  readonly lines = new TreasurySection<Page<AuthorizationLine>>(this.destroyRef);
  readonly linesPage = signal({ pageIndex: 0, pageSize: 25 });
  readonly history = new TreasurySection<TreasuryEvent[]>(this.destroyRef);
  readonly moreHistory = signal(false);

  readonly busy = signal(false);
  readonly notice = signal<TreasuryNotice | null>(null);
  /** A decision the server never answered. It can only be sent again as it was, or checked. */
  readonly unanswered = signal<DecisionAttempt | null>(null);
  /** The request changed under the user, who has to confirm having looked at it again. */
  readonly reviewRequired = signal(false);
  readonly signInChanged = signal(false);

  readonly reviewReady = computed(
    () =>
      !this.busy() &&
      !this.signInChanged() &&
      !!this.detail.value() &&
      !this.detail.loading() &&
      !this.detail.failure() &&
      !!this.lines.value() &&
      !this.lines.loading() &&
      !this.lines.failure()
  );

  readonly decisions = computed<CheckerDecision[]>(() => {
    const request = this.detail.value()?.request;
    return request && this.credentials ? checkerDecisions(request, this.credentials) : [];
  });
  /** Why a pending request offers no decision to this user. */
  readonly undecidable = computed(() => {
    const request = this.detail.value()?.request;
    if (!request || this.decisions().length) {
      return null;
    }
    if (request.status === 'PENDING_EXCEPTION') {
      return 'treasury.detail.waitingForExecutive';
    }
    if (request.status !== 'PENDING_CHECKER') {
      return null;
    }
    if (request.maker.id === this.credentials?.userId) {
      return 'treasury.detail.own';
    }
    return canUseTreasury(this.credentials?.permissions ?? [], 'APPROVE_TREASURY_BATCH')
      ? 'treasury.detail.notPermitted'
      : 'treasury.detail.noPermission';
  });

  constructor() {
    this.load();
  }

  load(done?: (error?: unknown) => void): void {
    const previousHash = this.detail.value()?.contentHash;
    this.detail.load(this.api.getAuthorization(this.id), (error) => {
      this.reloadLines(previousHash);
      done?.(error);
    });
    this.loadHistory();
  }

  refresh(): void {
    this.notice.set(null);
    this.load();
  }

  loadLines(): void {
    const { pageIndex, pageSize } = this.linesPage();
    this.lines.load(this.api.getTransactions(this.id, { offset: pageIndex * pageSize, limit: pageSize }));
  }

  changeLinesPage({ pageIndex, pageSize }: PageEvent): void {
    this.linesPage.set({ pageIndex, pageSize });
    this.loadLines();
  }

  loadHistory(earlier: TreasuryEvent[] = []): void {
    this.history.load(
      this.api.getHistory(this.id, HISTORY_SIZE, earlier[earlier.length - 1]?.id).pipe(
        map((events) => {
          this.moreHistory.set(events.length === HISTORY_SIZE);
          return [
            ...earlier,
            ...events
          ];
        })
      )
    );
  }

  /** Splits a reason such as `DAILY_LIMIT_EXCEEDED` into the limit and what happened to it. */
  limitReason(code: string): { limit: string; outcome: string } | null {
    if (code === 'WARNING_AMOUNT_REACHED') {
      return { limit: 'BATCH', outcome: 'WARNING' };
    }
    const suffix = Object.keys(LIMIT_REASONS).find((ending) => code.endsWith(ending));
    return suffix ? { limit: code.slice(0, -suffix.length), outcome: LIMIT_REASONS[suffix] } : null;
  }

  hasMasked(page: Page<AuthorizationLine>): boolean {
    return page.pageItems.some((line) => line.masked);
  }

  countsMovements(limit: string): boolean {
    return COUNT_LIMITS.includes(limit);
  }

  /** The statuses of an event belong to its dimension, and only two of them have texts here. */
  eventGroup(event: TreasuryEvent): TreasuryCodeGroup {
    return event.dimension === 'AUTHORIZATION' ? 'authorization' : 'processing';
  }

  canDecide(action: CheckerDecision): boolean {
    return this.decisions().includes(action) && this.reviewReady() && !this.unanswered() && !this.reviewRequired();
  }

  decide(action: CheckerDecision): void {
    const detail = this.detail.value();
    if (!detail || !this.canDecide(action) || !this.checkSignIn()) {
      return;
    }
    this.dialog
      .open<TreasuryDecisionDialogComponent, TreasuryDecisionDialogData, TreasuryDecisionDialogResult>(
        TreasuryDecisionDialogComponent,
        { data: { action, request: detail.request }, width: '560px', maxWidth: '96vw' }
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        // Signs what the dialog showed, and nothing that arrived meanwhile.
        if (result && this.detail.value() === detail && this.canDecide(action)) {
          this.send({
            action,
            body: { contentHash: detail.contentHash, reason: result.reason, idempotencyKey: decisionKey() }
          });
        }
      });
  }

  /** The same decision with the same key: the backend counts it once, however often it arrives. */
  sendAgain(): void {
    const attempt = this.unanswered();
    if (attempt) {
      this.send(attempt);
    }
  }

  /** Looks up what became of a decision without an answer. */
  checkOutcome(): void {
    if (this.busy() || !this.unanswered()) {
      return;
    }
    this.load((error) => {
      if (error) {
        return;
      }
      this.unanswered.set(null);
      const pending = this.detail.value()?.request.status === 'PENDING_CHECKER';
      this.reviewRequired.set(pending);
      this.notice.set({
        key: pending ? 'treasury.decision.stillPending' : 'treasury.decision.noLongerPending',
        tone: 'info'
      });
    });
  }

  confirmReview(): void {
    if (!this.reviewRequired() || !this.reviewReady() || !this.checkSignIn()) {
      return;
    }
    this.reviewRequired.set(false);
    this.notice.set(null);
  }

  private reloadLines(previousHash: string | undefined): void {
    const detail = this.detail.value();
    if (detail && previousHash !== undefined && detail.contentHash !== previousHash) {
      this.lines.value.set(undefined);
      this.linesPage.update((page) => ({ ...page, pageIndex: 0 }));
      if (detail.request.status === 'PENDING_CHECKER') {
        this.reviewRequired.set(true);
      }
    }
    this.loadLines();
  }

  private checkSignIn(): boolean {
    const current = this.auth.getCredentials();
    if (!current || current.userId !== this.credentials?.userId || current.sessionId !== this.credentials?.sessionId) {
      this.signInChanged.set(true);
    }
    return !this.signInChanged();
  }

  private send(attempt: DecisionAttempt): void {
    if (this.busy() || !this.checkSignIn()) {
      return;
    }
    this.busy.set(true);
    this.notice.set(null);
    const { action, body } = attempt;
    // Referring to an executive is the checker's approval of a batch over its limits.
    (action === 'REJECT' ? this.api.reject(this.id, body) : this.api.approve(this.id, body))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.busy.set(false);
          this.unanswered.set(null);
          const previousHash = this.detail.value()?.contentHash;
          this.detail.value.set(detail);
          this.notice.set({ key: `treasury.decision.done.${detail.request.status}`, tone: 'success' });
          this.reloadLines(previousHash);
          this.loadHistory();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          if (isOutcomeUnknown(error)) {
            this.unanswered.set(attempt);
            return;
          }
          this.unanswered.set(null);
          this.notice.set(decisionRefusal(error));
          this.reviewRequired.set(needsNewReview(error));
          this.load();
        }
      });
  }
}
