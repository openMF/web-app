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
import { Observable, map } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ExceededLimitsComponent } from '../exceptions/exceeded-limits.component';
import {
  DecisionAttempt,
  TreasuryDecision,
  decisionKey,
  isExecutive,
  isRejection,
  treasuryDecisions
} from '../shared/treasury-decision';
import {
  TreasuryDecisionDialogComponent,
  TreasuryDecisionDialogData,
  TreasuryDecisionDialogResult
} from '../shared/treasury-decision-dialog.component';
import { TreasuryCodeGroup, TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { limitReason } from '../shared/treasury-limit-reasons.component';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { PAGE_SIZES } from '../shared/treasury-table-query';
import { canUseTreasury } from '../treasury-access';
import { TreasuryNotice, decisionRefusal, isOutcomeUnknown, needsNewReview } from '../treasury-errors';
import { AuthorizationDetail, AuthorizationLine, COUNT_LIMITS, Page, TreasuryEvent } from '../treasury.models';
import { TreasuryService } from '../treasury.service';

const HISTORY_SIZE = 50;

/** Everything a checker or an executive reviews before signing a batch, and the signature itself (WEB-1704). */
@Component({
  selector: 'mifosx-authorization-detail',
  templateUrl: './authorization-detail.component.html',
  styleUrls: ['./authorization-detail.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    ExceededLimitsComponent,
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

  readonly isRejection = isRejection;
  readonly limitReason = limitReason;
  readonly decisions = computed<TreasuryDecision[]>(() => {
    const detail = this.detail.value();
    return detail && this.credentials
      ? treasuryDecisions(detail.request, this.credentials, detail.checker?.user.id)
      : [];
  });
  /** Why a pending request offers no decision to this user. */
  readonly undecidable = computed(() => {
    const { request, checker } = this.detail.value() ?? {};
    if (!request || this.decisions().length) {
      return null;
    }
    if (request.status === 'PENDING_EXCEPTION') {
      if (!canUseTreasury(this.credentials?.permissions ?? [], 'APPROVE_TREASURY_EXCEPTION')) {
        return 'treasury.detail.waitingForExecutive';
      }
      if (request.maker.id === this.credentials?.userId) {
        return 'treasury.detail.own';
      }
      return checker?.user.id === this.credentials?.userId
        ? 'treasury.exceptions.checkedByYou'
        : 'treasury.detail.notPermitted';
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

  canDecide(action: TreasuryDecision): boolean {
    return this.decisions().includes(action) && this.reviewReady() && !this.unanswered() && !this.reviewRequired();
  }

  decide(action: TreasuryDecision): void {
    const detail = this.detail.value();
    if (!detail || !this.canDecide(action) || !this.checkSignIn()) {
      return;
    }
    this.dialog
      .open<TreasuryDecisionDialogComponent, TreasuryDecisionDialogData, TreasuryDecisionDialogResult>(
        TreasuryDecisionDialogComponent,
        { data: { action, request: detail.request, limits: detail.limits }, width: '560px', maxWidth: '96vw' }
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
    const attempt = this.unanswered();
    if (this.busy() || !attempt) {
      return;
    }
    this.load((error) => {
      if (error) {
        return;
      }
      this.unanswered.set(null);
      const pending =
        this.detail.value()?.request.status === (isExecutive(attempt.action) ? 'PENDING_EXCEPTION' : 'PENDING_CHECKER');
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
      if (detail.request.status === 'PENDING_CHECKER' || detail.request.status === 'PENDING_EXCEPTION') {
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
    this.answer(attempt)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.busy.set(false);
          this.unanswered.set(null);
          const previousHash = this.detail.value()?.contentHash;
          this.detail.value.set(detail);
          this.detail.failure.set(null);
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

  private answer({ action, body }: DecisionAttempt): Observable<AuthorizationDetail> {
    switch (action) {
      case 'APPROVE_EXCEPTION':
        return this.api.approveException(this.id, body);
      case 'REJECT_EXCEPTION':
        return this.api.rejectException(this.id, body);
      case 'REJECT':
        return this.api.reject(this.id, body);
      default:
        // Referring to an executive is the checker's approval of a batch over its limits.
        return this.api.approve(this.id, body);
    }
  }
}
