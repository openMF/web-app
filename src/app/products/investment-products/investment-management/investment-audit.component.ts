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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, map } from 'rxjs';
import { ApplicationAudit } from '../investment-contracting/investment-contracting.models';
import { InvestmentAccountState } from './investment-account.state';
import { CursorFeed } from './investment-cursor-feed';
import { summarizeObservation } from './investment-evidence-recorder';
import { ServicingObservation } from './investment-management.models';
import { ServicingPermission } from './investment-management.service';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingStatusComponent
} from './investment-management.shared';

export type AuditSource = 'APPLICATION' | 'INTEREST' | 'RENEWAL' | 'MATURITY';

export interface AuditRow {
  key: string;
  source: AuditSource;
  id: number;
  event: string;
  recordedAt: string;
  actor: number;
  revision: number;
  cycle: number | null;
  businessDate: string | null;
  outcome: string | null;
  blockers: string[];
}

export function applicationAuditRow(row: ApplicationAudit): AuditRow {
  return {
    key: 'APPLICATION-' + row.id,
    source: 'APPLICATION',
    id: row.id,
    event: row.event,
    recordedAt: row.recordedAtUtc,
    actor: row.actorId,
    revision: row.applicationRevision,
    cycle: null,
    businessDate: row.businessDate,
    outcome: row.status,
    blockers: row.blockers ?? []
  };
}

export function observationRow(row: ServicingObservation): AuditRow {
  const summary = summarizeObservation(row);
  return {
    key: row.subject + '-' + row.id,
    source: row.subject,
    id: row.id,
    event: row.action,
    recordedAt: row.recordedAtUtc,
    actor: row.actorId,
    revision: row.applicationRevision,
    cycle: row.cycleNumber,
    businessDate: row.businessDate,
    outcome: summary.outcome,
    blockers: summary.blockers
  };
}

interface AuditFeed {
  source: AuditSource;
  permission: ServicingPermission;
  backend: string;
  feed: CursorFeed<AuditRow>;
}

@Component({
  selector: 'mifosx-investment-audit',
  imports: [
    ReactiveFormsModule,
    TranslateModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatTableModule,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingStatusComponent
  ],
  templateUrl: './investment-audit.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentAuditComponent {
  readonly state = inject(InvestmentAccountState);
  readonly columns = [
    'recordedAt',
    'source',
    'event',
    'actor',
    'revision',
    'outcome',
    'actions'
  ];
  readonly sources: AuditFeed[] = [
    this.source('APPLICATION', 'applicationAudit', 'READ_INVESTMENT_APPLICATION_AUDIT', (id, after) =>
      this.state.api.applicationAudit(id, after).pipe(map((rows) => rows.map(applicationAuditRow)))
    ),
    this.source('INTEREST', 'interestAudit', 'READ_INVESTMENT_INTEREST_AUDIT', (id, after) =>
      this.state.api.interestHistory(id, after).pipe(map((rows) => rows.map(observationRow)))
    ),
    this.source('RENEWAL', 'renewalAudit', 'READ_INVESTMENT_RENEWAL_AUDIT', (id, after) =>
      this.state.api.renewalHistory(id, after).pipe(map((rows) => rows.map(observationRow)))
    ),
    this.source('MATURITY', 'settlementAudit', 'READ_INVESTMENT_SETTLEMENT_AUDIT', (id, after) =>
      this.state.api.maturityHistory(id, after).pipe(map((rows) => rows.map(observationRow)))
    )
  ];
  readonly allowed = this.sources.filter((source) => this.state.can(source.permission));
  readonly denied = this.sources.filter((source) => !this.state.can(source.permission));
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly selected = signal<AuditRow | null>(null);
  readonly filters;
  private readonly filterValue;

  readonly loading = computed(() => this.allowed.some(({ feed }) => feed.loading()));
  readonly more = computed(() => this.allowed.some(({ feed }) => feed.more()));
  readonly errors = computed(() => [
    ...new Set(this.allowed.map(({ feed }) => feed.error()).filter(Boolean))
  ]);
  /** Newest first across sources; ties keep a stable source and ID order. */
  readonly rows = computed(() =>
    this.allowed
      .flatMap(({ feed }) => feed.rows())
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || a.key.localeCompare(b.key))
  );
  readonly filtered = computed(() => {
    const { search, source } = this.filterValue();
    const query = (search ?? '').trim().toLowerCase();
    return this.rows().filter(
      (row) => (!source || row.source === source) && (!query || [
            row.event,
            row.recordedAt,
            String(row.actor),
            String(row.id),
            row.outcome ?? '',
            row.businessDate ?? '',
            ...row.blockers
          ].some((value) => value.toLowerCase().includes(query)))
    );
  });
  readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  constructor() {
    const fb = inject(FormBuilder);
    this.filters = fb.nonNullable.group({ search: '', source: '' });
    this.filterValue = toSignal(this.filters.valueChanges.pipe(map(() => this.filters.getRawValue())), {
      initialValue: this.filters.getRawValue()
    });
    this.filters.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.pageIndex.set(0));
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        this.pageIndex.set(0);
        this.selected.set(null);
        if (id) this.allowed.forEach(({ feed }) => feed.reload());
      });
    });
    inject(DestroyRef).onDestroy(() => this.sources.forEach(({ feed }) => feed.cancel()));
  }

  loadMore(): void {
    this.allowed.filter(({ feed }) => feed.more() || feed.error()).forEach(({ feed }) => feed.next());
  }

  onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
  }

  toggle(row: AuditRow): void {
    this.selected.update((current) => (current?.key === row.key ? null : row));
  }

  private source(
    source: AuditSource,
    permission: ServicingPermission,
    backend: string,
    fetch: (id: string, after: number) => Observable<AuditRow[]>
  ): AuditFeed {
    return {
      source,
      permission,
      backend,
      feed: new CursorFeed<AuditRow>(
        (after) => this.state.inScope(fetch(this.state.verifiedId()!, after)),
        (row) => row.id
      )
    };
  }
}
