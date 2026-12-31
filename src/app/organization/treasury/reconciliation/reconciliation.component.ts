/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { DateFormatPipe } from '@pipes/date-format.pipe';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import {
  TreasuryOperationsFiltersComponent,
  TreasuryFilter,
  treasuryFilterForm
} from '../shared/treasury-operations-filters.component';
import {
  TreasuryOperationsTableComponent,
  TreasuryRow,
  cell,
  columns
} from '../shared/treasury-operations-table.component';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryTableQuery } from '../shared/treasury-table-query';
import { CHANNELS, CLASSIFICATIONS, PROCESSING_STATUSES, Page, TRANSACTION_TYPES } from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import {
  DIRECTIONS,
  FINDINGS,
  MOVEMENT_STATUSES,
  Movement,
  ReconciliationSummary,
  STATEMENT_SOURCES,
  STATEMENT_STATUSES,
  StatementRecord
} from './reconciliation.models';

const ROOT = '/organization/treasury/reconciliation';
const SHARED_FILTERS: TreasuryFilter[] = [
  { key: 'businessDate' },
  { key: 'reference' },
  { key: 'externalReference' },
  { key: 'accountReference' },
  { key: 'officeId', label: 'treasury.operations.officeId' },
  { key: 'channel', group: 'channel', options: CHANNELS },
  { key: 'transactionType', group: 'transactionType', options: TRANSACTION_TYPES },
  { key: 'classification', group: 'classification', options: CLASSIFICATIONS },
  { key: 'direction', group: 'direction', options: DIRECTIONS },
  { key: 'currencyCode' }
];
const RECORD_FILTERS: TreasuryFilter[] = [
  { key: 'source', group: 'source', options: STATEMENT_SOURCES },
  { key: 'matchingStatus', group: 'statement', options: STATEMENT_STATUSES },
  { key: 'reasonCode', group: 'finding', options: FINDINGS }
];
const MOVEMENT_FILTERS: TreasuryFilter[] = [
  { key: 'processingStatus', group: 'processing', options: PROCESSING_STATUSES },
  { key: 'reconciliationStatus', group: 'reconciliation', options: MOVEMENT_STATUSES }
];
const RECORD_SORTS = [
  'receivedAt',
  'operationDate',
  'amount',
  'status',
  'source',
  'accountReference'
];
const MOVEMENT_SORTS = [
  'createdAt',
  'businessDate',
  'reference',
  'amount',
  'currencyCode',
  'classification',
  'processingStatus',
  'reconciliationStatus'
];

export const STATEMENT_COLUMNS = columns(
  ['entryReference'],
  ['statementReference'],
  [
    'source',
    undefined,
    'source'
  ],
  [
    'accountReference',
    undefined,
    'accountReference'
  ],
  ['internalReference'],
  ['externalReference'],
  [
    'operationDate',
    undefined,
    'operationDate'
  ],
  ['valueDate'],
  ['direction'],
  ['currencyCode'],
  [
    'amount',
    undefined,
    'amount'
  ],
  ['resultCode'],
  [
    'receivedAt',
    undefined,
    'receivedAt'
  ],
  [
    'matchingStatus',
    undefined,
    'status'
  ],
  ['reasonCode'],
  ['method']
);

const MOVEMENT_COLUMNS = columns(
  [
    'reference',
    undefined,
    'reference'
  ],
  ['transactionType'],
  [
    'classification',
    undefined,
    'classification'
  ],
  [
    'businessDate',
    undefined,
    'businessDate'
  ],
  ['channel'],
  ['direction'],
  [
    'currencyCode',
    undefined,
    'currencyCode'
  ],
  [
    'amount',
    undefined,
    'amount'
  ],
  [
    'processingStatus',
    undefined,
    'processingStatus'
  ],
  [
    'reconciliationStatus',
    undefined,
    'reconciliationStatus'
  ],
  ['matchedRecords'],
  ['blockers']
);

export function statementRow(record: StatementRecord): TreasuryRow {
  return {
    id: record.id,
    cells: {
      statementReference: cell.text(record.statementReference),
      entryReference: cell.link(record.entryReference || record.id, ROOT, 'records', record.id),
      source: cell.code(record.source, 'source'),
      accountReference: cell.text(record.accountReference),
      internalReference: cell.text(record.internalReference),
      externalReference: cell.text(record.externalReference),
      operationDate: cell.date(record.operationDate),
      valueDate: cell.date(record.valueDate),
      direction: cell.code(record.direction, 'direction'),
      currencyCode: cell.text(record.currencyCode),
      amount: cell.money(record.amount, record.currencyCode),
      resultCode: cell.text(record.resultCode),
      receivedAt: cell.time(record.receivedAt),
      matchingStatus: cell.code(record.status, 'statement', true),
      reasonCode: cell.code(record.reasonCode, 'finding'),
      method: cell.code(record.method, 'method')
    }
  };
}

function movementRow({ transaction: t, blockers, matchedRecords }: Movement): TreasuryRow {
  return {
    id: t.id,
    cells: {
      reference: cell.link(t.internalReference, ROOT, 'transactions', t.id),
      transactionType: cell.code(t.type, 'transactionType'),
      classification: cell.code(t.classification, 'classification'),
      businessDate: cell.date(t.businessDate),
      channel: cell.code(t.channel, 'channel'),
      direction: cell.code(t.direction, 'direction'),
      currencyCode: cell.text(t.currencyCode),
      amount: cell.money(t.amount, t.currencyCode),
      processingStatus: cell.code(t.processingStatus, 'processing', true),
      reconciliationStatus: cell.code(t.reconciliationStatus, 'reconciliation', true),
      matchedRecords: cell.text(matchedRecords),
      blockers: cell.codes(blockers, 'blocker')
    }
  };
}

@Component({
  selector: 'mifosx-treasury-reconciliation',
  templateUrl: './reconciliation.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DateFormatPipe,
    MatButton,
    MatCard,
    MatProgressBar,
    MatTabsModule,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    TreasuryLabelPipe,
    TreasuryOperationsFiltersComponent,
    TreasuryOperationsTableComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReconciliationComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(TreasuryService);
  private readonly destroy = inject(DestroyRef);
  readonly root = ROOT;
  readonly records = this.route.snapshot.data['list'] !== 'transactions';
  readonly filters = [
    ...SHARED_FILTERS,
    ...(this.records ? RECORD_FILTERS : MOVEMENT_FILTERS)
  ];
  readonly form = treasuryFilterForm(inject(FormBuilder), this.filters);
  readonly query = new TreasuryTableQuery(
    this.filters.map(({ key }) => key),
    this.records ? RECORD_SORTS : MOVEMENT_SORTS
  );
  readonly selected = toSignal(this.route.queryParamMap.pipe(map((params) => Number(params.get('selected')) || null)));
  readonly tableColumns = this.records ? STATEMENT_COLUMNS : MOVEMENT_COLUMNS;
  readonly summary = new TreasurySection<ReconciliationSummary>(this.destroy);
  readonly result = new TreasurySection<Page<TreasuryRow>>(this.destroy);
  readonly listLabel = this.records ? 'treasury.operations.records' : 'treasury.operations.movements';
  readonly date = computed(() => this.query.filters().businessDate);
  /** Without a date of its own, the list is about the date that the backend summarizes. */
  readonly listDate = computed(() => this.date() ?? this.summary.value()?.businessDate);
  readonly metrics = computed(() => {
    const summary = this.summary.value();
    if (!summary) {
      return [];
    }
    const counts = new Map<string, number>();
    let total = 0;
    for (const { status, records } of summary.records) {
      total += records;
      counts.set(status, (counts.get(status) ?? 0) + records);
    }
    return [
      { label: 'treasury.operations.totalRecords', value: total },
      ...STATEMENT_STATUSES.map((status) => ({
        label: `treasury.codes.statement.${status}`,
        value: counts.get(status) ?? 0
      })),
      { label: 'treasury.operations.awaitingSettlement', value: summary.awaitingSettlement }
    ];
  });
  readonly groupedStatements = computed(() =>
    (this.summary.value()?.records ?? []).map((record, id) => ({
      id,
      cells: {
        channel: cell.code(record.channel, 'channel'),
        accountReference: cell.text(record.accountReference),
        direction: cell.code(record.direction, 'direction'),
        currencyCode: cell.text(record.currencyCode),
        matchingStatus: cell.code(record.status, 'statement', true),
        count: cell.text(record.records),
        amount: cell.money(record.amount, record.currencyCode)
      }
    }))
  );
  readonly groupedMovements = computed(() =>
    (this.summary.value()?.movements ?? []).map((movement, id) => ({
      id,
      cells: {
        classification: cell.code(movement.classification, 'classification'),
        channel: cell.code(movement.channel, 'channel'),
        direction: cell.code(movement.direction, 'direction'),
        currencyCode: cell.text(movement.currencyCode),
        reconciliationStatus: cell.code(movement.reconciliationStatus, 'reconciliation', true),
        count: cell.text(movement.transactions),
        amount: cell.money(movement.amount, movement.currencyCode)
      }
    }))
  );
  readonly statementGroups = columns(
    ['channel'],
    ['accountReference'],
    ['direction'],
    ['currencyCode'],
    ['matchingStatus'],
    ['count'],
    ['amount']
  );
  readonly movementGroups = columns(
    ['classification'],
    ['channel'],
    ['direction'],
    ['currencyCode'],
    ['reconciliationStatus'],
    ['count'],
    ['amount']
  );

  constructor() {
    this.query.connect(this.form);
    effect(() => {
      this.date();
      untracked(() => {
        this.summary.clear();
        this.loadSummary();
      });
    });
    effect(() => {
      this.query.filters();
      this.listDate();
      // Rows of another date or other filters must not stand below the new ones, also when these cannot be loaded.
      untracked(() => this.result.clear());
    });
    effect(() => this.loadList());
  }

  refresh(): void {
    this.loadSummary();
    this.loadList();
  }

  private loadSummary(): void {
    this.summary.load(this.api.getReconciliationSummary(this.date()));
  }

  private loadList(): void {
    const {
      filters: { matchingStatus, ...filters },
      page
    } = this.query.state();
    const businessDate = this.listDate();
    if (!businessDate) {
      return;
    }
    const request = this.records
      ? this.api
          .getStatements({ ...filters, businessDate, status: matchingStatus }, page)
          .pipe(map((result) => ({ ...result, pageItems: result.pageItems.map(statementRow) })))
      : this.api
          .getMovements({ ...filters, businessDate }, page)
          .pipe(map((result) => ({ ...result, pageItems: result.pageItems.map(movementRow) })));
    this.result.loadPage(
      request.pipe(
        map((result) => {
          this.query.leaveEmptyPage(result);
          return result;
        })
      ),
      page
    );
  }
}
