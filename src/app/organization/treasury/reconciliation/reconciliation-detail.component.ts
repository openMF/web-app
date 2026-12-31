/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { TreasuryHistoryComponent } from '../shared/treasury-history.component';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasuryOperationsDecision } from '../shared/treasury-operations-decision';
import { TreasuryOperationsTableComponent, columns } from '../shared/treasury-operations-table.component';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { canUseTreasury } from '../treasury-access';
import { TreasuryEvent } from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import { statementRow } from './reconciliation.component';
import {
  Candidate,
  FINDINGS,
  Finding,
  MovementDetail,
  ReconciliationTransaction,
  StatementDecision,
  StatementDetail,
  StatementStatus
} from './reconciliation.models';

const HISTORY_SIZE = 50;

export function openStatement(status: StatementStatus): boolean {
  return status === 'UNMATCHED' || status === 'SUGGESTED' || status === 'DISCREPANCY';
}

@Component({
  selector: 'mifosx-treasury-reconciliation-detail',
  templateUrl: './reconciliation-detail.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DateFormatPipe,
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatProgressBar,
    NgTemplateOutlet,
    RouterLink,
    TranslatePipe,
    TreasuryHistoryComponent,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryOperationsTableComponent,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReconciliationDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(TreasuryService);
  private readonly destroy = inject(DestroyRef);
  private readonly credentials = inject(AuthenticationService).getCredentials();
  readonly root = '/organization/treasury/reconciliation';
  readonly kind: 'records' | 'transactions' = this.route.snapshot.data['list'];
  readonly id = Number(this.route.snapshot.paramMap.get('entryId'));
  readonly statement = new TreasurySection<StatementDetail>(this.destroy);
  readonly movement = new TreasurySection<MovementDetail>(this.destroy);
  readonly history = new TreasurySection<TreasuryEvent[]>(this.destroy);
  readonly decision = new TreasuryOperationsDecision();
  readonly canDecide = signal(false);
  readonly moreHistory = signal(false);
  readonly records = computed(() => this.movement.value()?.records.map(statementRow) ?? []);
  readonly openStatement = openStatement;
  readonly evidenceColumns = columns(
    ['statementReference'],
    ['entryReference'],
    ['source'],
    ['accountReference'],
    ['operationDate'],
    ['amount'],
    ['matchingStatus'],
    ['reasonCode']
  );

  constructor() {
    this.refresh();
    if (canUseTreasury(this.credentials?.permissions ?? [], 'RECONCILE_TREASURY_TRANSACTION')) {
      // The processing status endpoint is restricted to head office. Credential office IDs alone do not establish scope.
      const office = new TreasurySection(this.destroy);
      office.load(this.api.getProcessingStatus(), (error) => this.canDecide.set(!error));
    }
  }

  participant(transaction: ReconciliationTransaction | undefined): boolean {
    return !!transaction && transaction.createdBy === this.credentials?.userId;
  }

  refresh(): void {
    if (this.kind === 'records') {
      this.statement.value.set(undefined);
      this.statement.load(this.api.getStatement(this.id));
    } else {
      this.movement.value.set(undefined);
      this.movement.load(this.api.getMovement(this.id));
    }
    this.history.value.set(undefined);
    this.moreHistory.set(false);
    this.loadHistory();
  }

  loadHistory(previous: TreasuryEvent[] = []): void {
    this.history.load(
      this.api.getReconciliationHistory(this.kind, this.id, HISTORY_SIZE, previous.at(-1)?.id).pipe(
        map((events) => {
          this.moreHistory.set(events.length === HISTORY_SIZE);
          return [
            ...previous,
            ...events
          ];
        })
      )
    );
  }

  match(data: StatementDetail, candidate: Candidate, action: 'confirm' | 'reject'): void {
    if (!openStatement(data.record.status) || candidate.rejected || (action === 'confirm' && !candidate.confirmable)) {
      return;
    }
    this.statementDecision(data, { action, transactionId: candidate.transaction.id }, candidate.transaction);
  }

  undoMatch(data: StatementDetail): void {
    const transaction = data.movement?.transaction;
    if (
      transaction &&
      data.record.status === 'MATCHED' &&
      transaction.processingStatus !== 'SETTLED' &&
      transaction.reconciliationStatus !== 'RECONCILED'
    ) {
      this.statementDecision(data, { action: 'reject', transactionId: transaction.id }, transaction);
    }
  }

  resolveStatement(data: StatementDetail, resolution: 'EXPLAINED' | 'REEVALUATE'): void {
    if (openStatement(data.record.status) || (resolution === 'REEVALUATE' && data.record.status === 'EXPLAINED')) {
      this.statementDecision(data, { action: 'resolve', resolution }, data.movement?.transaction);
    }
  }

  disputeStatement(data: StatementDetail): void {
    if (openStatement(data.record.status)) {
      this.statementDecision(data, { action: 'discrepancy', code: 'OTHER' }, data.movement?.transaction);
    }
  }

  canDisputeMovement(data: MovementDetail): boolean {
    const { reconciliationStatus } = data.movement.transaction;
    return reconciliationStatus === 'PENDING' || reconciliationStatus === 'SUGGESTED';
  }

  canResolveMovement(data: MovementDetail): boolean {
    return (
      data.movement.transaction.reconciliationStatus === 'DISCREPANCY' &&
      !data.records.some(({ status }) => status === 'DISCREPANCY')
    );
  }

  decideMovement(data: MovementDetail, action: 'discrepancy' | 'resolve'): void {
    const { transaction } = data.movement;
    if (
      !this.canDecide() ||
      this.movement.value() !== data ||
      this.participant(transaction) ||
      !(action === 'resolve' ? this.canResolveMovement(data) : this.canDisputeMovement(data))
    ) {
      return;
    }
    this.decision.open(
      {
        title: action === 'resolve' ? 'treasury.operations.resolveMovement' : 'treasury.operations.disputeMovement',
        reference: transaction.internalReference
      },
      ({ reason }) => this.api.decideMovement(transaction.id, action, { reason, version: transaction.version }),
      () => this.refresh()
    );
  }

  private statementDecision(
    data: StatementDetail,
    decision: StatementDecision,
    transaction?: ReconciliationTransaction
  ): void {
    if (!this.canDecide() || this.statement.value() !== data || this.participant(transaction)) {
      return;
    }
    const { record } = data;
    const action = decision.action === 'resolve' ? decision.resolution : decision.action;
    const reference = record.statementReference ?? record.entryReference ?? record.id;
    this.decision.open(
      {
        title: `treasury.operations.statementAction.${action}`,
        reference: transaction ? `${reference} · ${transaction.internalReference}` : reference,
        message: action === 'confirm' ? 'treasury.operations.matchingAndSettlement' : undefined,
        findings: action === 'discrepancy' ? FINDINGS : undefined
      },
      ({ reason, finding }) =>
        this.api.decideStatement(record.id, {
          ...decision,
          ...(decision.action === 'discrepancy' ? { code: finding as Finding } : {}),
          reason,
          version: record.version
        }),
      () => this.refresh()
    );
  }
}
