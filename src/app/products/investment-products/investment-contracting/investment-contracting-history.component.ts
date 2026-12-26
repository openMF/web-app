/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subscription, finalize, map } from 'rxjs';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { investmentError } from '../investment-product.service';
import { BeneficiaryAllocation, ContractVersion } from './investment-contracting.models';
import { CONTRACTING_PAGE_SIZE, InvestmentContractingService } from './investment-contracting.service';
import { InvestmentContractingState } from './investment-contracting.state';

type Section = 'application' | 'beneficiary' | 'contract';
interface HistoryRow {
  cursor: number;
  revision: number;
  actor: number;
  timestamp: string;
  operation?: string;
  status?: string;
  allocation?: string;
  beneficiary?: string;
  count?: number;
  beneficiaryRevision?: number;
  /** Reason for a return, or the authorizer's note. */
  note?: string;
}

@Component({
  selector: 'mifosx-investment-contracting-history',
  imports: [
    MatButtonModule,
    TranslateModule,
    InvestmentFeedbackComponent
  ],
  styleUrls: [
    '../investment-products.scss',
    './investment-contracting-section.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './investment-contracting-history.component.html'
})
export class InvestmentContractingHistoryComponent {
  readonly workflow = inject(InvestmentContractingState);
  private readonly api = inject(InvestmentContractingService);
  readonly section = input.required<Section>();
  readonly open = signal(false);
  readonly rows = signal<HistoryRow[]>([]);
  readonly more = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly detailLoading = signal(false);
  readonly detailError = signal('');
  readonly allocation = signal<BeneficiaryAllocation | null>(null);
  readonly contract = signal<ContractVersion | null>(null);
  private listRequest?: Subscription;
  private detailRequest?: Subscription;

  constructor() {
    effect((onCleanup) => {
      this.workflow.historyEpoch();
      const app = this.workflow.application();
      if (!app || !this.open()) return;
      this.rows.set([]);
      this.more.set(false);
      this.allocation.set(null);
      this.contract.set(null);
      this.load(app.applicationId, 0);
      onCleanup(() => {
        this.listRequest?.unsubscribe();
        this.detailRequest?.unsubscribe();
      });
    });
  }

  toggle(): void {
    this.open.update((open) => !open);
  }

  next(): void {
    const id = this.workflow.application()?.applicationId;
    if (id && !this.loading()) this.load(id, this.rows().at(-1)?.cursor ?? 0);
  }

  canReadDetail(): boolean {
    return this.section() === 'beneficiary'
      ? this.workflow.canReadBeneficiaries
      : this.section() === 'contract' && this.workflow.canReadContract;
  }

  detail(row: HistoryRow): void {
    const id = this.workflow.application()?.applicationId;
    if (!id || !this.canReadDetail()) return;
    this.detailRequest?.unsubscribe();
    this.detailError.set('');
    this.detailLoading.set(true);
    this.allocation.set(null);
    this.contract.set(null);
    const beneficiary = this.section() === 'beneficiary';
    const read: Observable<BeneficiaryAllocation | ContractVersion> = beneficiary
      ? this.api.getBeneficiaryRevision(id, row.cursor)
      : this.api.getContractVersion(id, row.cursor);
    this.detailRequest = this.workflow
      .inScope(read)
      .pipe(finalize(() => this.detailLoading.set(false)))
      .subscribe({
        next: (record) => {
          if (record && 'beneficiaries' in record && record.applicationId === id && record.revision === row.cursor)
            this.allocation.set(record);
          else if (record && 'contractVersion' in record && record.contractVersion === row.cursor)
            this.contract.set(record);
          else this.detailError.set('Investment.invalidResponse');
        },
        error: (error) => this.detailError.set(investmentError(error))
      });
  }

  closeDetail(): void {
    this.detailRequest?.unsubscribe();
    this.detailError.set('');
    this.allocation.set(null);
    this.contract.set(null);
  }

  private load(id: string, after: number): void {
    this.listRequest?.unsubscribe();
    this.error.set('');
    this.detailError.set('');
    this.loading.set(true);
    this.listRequest = this.workflow
      .inScope(this.fetch(id, after))
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (rows) => {
          this.rows.update((current) => (after ? [
                  ...current,
                  ...rows
                ] : rows));
          this.more.set(rows.length === CONTRACTING_PAGE_SIZE);
        },
        error: (error) => this.error.set(investmentError(error))
      });
  }

  private fetch(id: string, after: number): Observable<HistoryRow[]> {
    switch (this.section()) {
      case 'application':
        return this.api.getApplicationAudit(id, after).pipe(
          map((rows) =>
            rows.map((row) => ({
              cursor: row.id,
              revision: row.applicationRevision,
              actor: row.actorId,
              timestamp: row.recordedAtUtc,
              operation: row.event,
              status: row.status,
              note: row.detail?.reason ?? row.detail?.note
            }))
          )
        );
      case 'beneficiary':
        return this.api.getBeneficiaryHistory(id, after).pipe(
          map((rows) =>
            rows.map((row) => ({
              cursor: row.revision,
              revision: row.revision,
              actor: row.actorId,
              timestamp: row.recordedAtUtc,
              operation: row.event,
              beneficiary: row.beneficiaryId,
              count: row.beneficiaryCount,
              allocation: row.allocationTotal
            }))
          )
        );
      case 'contract':
        return this.api.getContractHistory(id, after).pipe(
          map((rows) =>
            rows.map((row) => ({
              cursor: row.contractVersion,
              revision: row.applicationRevision,
              actor: row.actorId,
              timestamp: row.recordedAtUtc,
              status: row.status,
              beneficiaryRevision: row.beneficiaryRevision
            }))
          )
        );
    }
  }
}
