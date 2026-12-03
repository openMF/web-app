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
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { InvestmentAccessService } from '../investment-access.service';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentAccountState } from './investment-account.state';
import { CursorFeed } from './investment-cursor-feed';
import { ServicingObservation } from './investment-management.models';
import { SERVICING_PERMISSIONS } from './investment-management.service';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';
import { NativeJournalEntry, ReconciliationReport } from './investment-servicing.models';
import { servicingRead } from './investment-servicing-read';

@Component({
  selector: 'mifosx-investment-reconciliation',
  imports: [
    MatButtonModule,
    MatPaginatorModule,
    TranslateModule,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-reconciliation.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentReconciliationComponent {
  readonly state = inject(InvestmentAccountState);
  readonly canRead = this.state.can('financialReconciliation');
  private readonly access = inject(InvestmentAccessService);
  readonly canReadJournal = this.access.has('READ_JOURNALENTRY');
  readonly permission = SERVICING_PERMISSIONS.financialReconciliation;
  readonly report = servicingRead<ReconciliationReport>();
  readonly journal = servicingRead<NativeJournalEntry>();
  readonly history = new CursorFeed<ServicingObservation<'FINANCIAL_RECONCILIATION'>>(
    (after) => this.state.inScope(this.state.api.financialReconciliationHistory(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly index = signal(0);
  readonly size = signal(10);
  readonly page = computed(() => {
    const start = this.index() * this.size();
    return this.report.result().value?.discrepancies.slice(start, start + this.size()) ?? [];
  });

  constructor() {
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        if (id) this.reload();
      });
    });
    inject(DestroyRef).onDestroy(() => this.history.cancel());
  }

  reload(): void {
    const id = this.state.verifiedId();
    if (!id) return;
    this.index.set(0);
    this.journal.clear();
    this.report.load(this.canRead, () => this.state.inScope(this.state.api.financialReconciliation(id)));
  }

  inspectJournal(id: number): void {
    if (
      !this.canReadJournal ||
      !this.report
        .result()
        .value?.discrepancies.some((finding) =>
          finding.nativeReferences.some((ref) => ref.type === 'JOURNAL' && ref.id === id)
        )
    )
      return;
    this.journal.load(true, () => this.state.inScope(this.state.api.nativeJournalEntry(id)));
  }

  journalDate(date: NativeJournalEntry['transactionDate']): string {
    return Array.isArray(date)
      ? date.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-')
      : date;
  }

  onPage(event: PageEvent): void {
    this.index.set(event.pageIndex);
    this.size.set(event.pageSize);
  }

  findingCount(observation: ServicingObservation<'FINANCIAL_RECONCILIATION'>): number | null {
    const report = observation.assessment as Partial<ReconciliationReport> | null;
    return report?.applicationId === observation.applicationId && Array.isArray(report.discrepancies)
      ? report.discrepancies.length
      : null;
  }
}
