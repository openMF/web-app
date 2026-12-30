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
import { PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { TreasuryCountPipe } from '../shared/treasury-count.pipe';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasuryOperationsDecision } from '../shared/treasury-operations-decision';
import {
  TreasuryFilter,
  TreasuryOperationsFiltersComponent,
  treasuryFilterForm
} from '../shared/treasury-operations-filters.component';
import {
  TreasuryOperationsTableComponent,
  TreasuryRow,
  cell,
  columns
} from '../shared/treasury-operations-table.component';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { TreasuryTableQuery } from '../shared/treasury-table-query';
import { canUseTreasury } from '../treasury-access';
import {
  BATCH_AUTHORIZATION_STATUSES,
  BatchOutcome,
  BatchProgress,
  CHANNELS,
  CLASSIFICATIONS,
  PROCESSING_STATUSES,
  Page,
  ProcessingRun,
  ProcessingStatus
} from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import { ISSUE_KINDS, ISSUE_STATUSES, ProcessingIssue } from './processing.models';

const ROOT = '/organization/treasury/processing';
const OFFICE_ROOT = '/organization/treasury';
const VIEWS = [
  'batches',
  'issues',
  'runs'
] as const;
type View = (typeof VIEWS)[number];
const COMMON_FILTERS: TreasuryFilter[] = [
  { key: 'businessDate' },
  { key: 'serviceCode', label: 'treasury.fields.service' },
  { key: 'channel', group: 'channel', options: CHANNELS },
  { key: 'classification', group: 'classification', options: CLASSIFICATIONS },
  { key: 'currencyCode' }
];
const FILTERS: Record<View, TreasuryFilter[]> = {
  batches: [
    { key: 'processingStatus', group: 'processing', options: PROCESSING_STATUSES },
    { key: 'authorizationStatus', group: 'authorization', options: BATCH_AUTHORIZATION_STATUSES }
  ],
  issues: [
    { key: 'kind', group: 'issueKind', options: ISSUE_KINDS },
    { key: 'status', group: 'issue', options: ISSUE_STATUSES }
  ],
  runs: [
    { key: 'job', group: 'job', options: [
        'DAILY_BATCH',
        'AGENT_CYCLE',
        'END_OF_DAY',
        'STP_STATUS'
      ] },
    { key: 'status', group: 'run', options: [
        'RUNNING',
        'COMPLETED',
        'COMPLETED_WITH_EXCEPTIONS',
        'FAILED',
        'INTERRUPTED'
      ] }
  ]
};
const SORTS: Record<View, string[]> = {
  batches: [
    'businessDate',
    'reference',
    'serviceCode',
    'currencyCode',
    'classification',
    'amount',
    'processingStatus',
    'authorizationStatus'
  ],
  issues: [
    'updatedAt',
    'createdAt',
    'status',
    'errorCode',
    'nextAttemptAt'
  ],
  runs: [
    'startedAt',
    'businessDate',
    'job',
    'status'
  ]
};
const COLUMNS = {
  batches: columns(
    [
      'reference',
      undefined,
      'reference'
    ],
    ['fileName'],
    [
      'businessDate',
      undefined,
      'businessDate'
    ],
    [
      'service',
      undefined,
      'serviceCode'
    ],
    ['channel'],
    [
      'classification',
      undefined,
      'classification'
    ],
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
    ['transactions'],
    [
      'authorizationStatus',
      undefined,
      'authorizationStatus'
    ],
    [
      'processingStatus',
      undefined,
      'processingStatus'
    ],
    ['fileStatus'],
    ['errorCode'],
    ['attempts'],
    ['nextAttemptAt']
  ),
  issues: columns(
    ['issue'],
    ['kind'],
    ['batch'],
    ['fileId'],
    [
      'errorCode',
      undefined,
      'errorCode'
    ],
    [
      'status',
      undefined,
      'status'
    ],
    ['attempts'],
    [
      'nextAttemptAt',
      undefined,
      'nextAttemptAt'
    ],
    ['run']
  ),
  runs: columns(
    ['run'],
    [
      'job',
      undefined,
      'job'
    ],
    [
      'businessDate',
      undefined,
      'businessDate'
    ],
    [
      'status',
      undefined,
      'status'
    ],
    [
      'startedAt',
      undefined,
      'startedAt'
    ],
    ['completedAt'],
    ['transactions'],
    ['errorCode']
  )
};

function batchRow(batch: BatchProgress): TreasuryRow {
  return {
    id: batch.id,
    cells: {
      reference: cell.link(batch.reference, OFFICE_ROOT, 'batches', batch.id),
      fileName: cell.text(batch.fileName ?? batch.fileId),
      businessDate: cell.date(batch.businessDate),
      service: cell.text(batch.serviceCode),
      channel: cell.code(batch.channel, 'channel'),
      classification: cell.code(batch.classification, 'classification'),
      currencyCode: cell.text(batch.currencyCode),
      amount: cell.money(batch.totalAmount, batch.currencyCode),
      transactions: cell.text(batch.transactionCount),
      authorizationStatus: cell.code(batch.authorizationStatus, 'authorization', true),
      processingStatus: cell.code(batch.processingStatus, 'processing', true),
      fileStatus: cell.code(batch.fileStatus, 'file', true),
      errorCode: cell.text(batch.issueErrorCode ?? batch.fileErrorCode),
      attempts: cell.text(batch.fileAttempts),
      nextAttemptAt: cell.time(batch.fileNextAttemptAt)
    }
  };
}

function issueRow(issue: ProcessingIssue): TreasuryRow {
  return {
    id: issue.id,
    cells: {
      issue: cell.select(issue.id),
      kind: cell.code(issue.kind, 'issueKind'),
      batch: issue.batchId
        ? cell.leave(issue.batchReference ?? issue.batchId, [
            OFFICE_ROOT,
            'batches',
            issue.batchId
          ])
        : cell.text(null),
      fileId: cell.text(issue.fileId),
      errorCode: cell.text(issue.errorCode),
      status: cell.code(issue.status, 'issue', true),
      attempts: cell.text(issue.attempts),
      nextAttemptAt: cell.time(issue.nextAttemptAt),
      run: cell.leave(issue.lastRunId, [
        ROOT,
        'runs',
        issue.lastRunId
      ])
    }
  };
}

function runRow(run: ProcessingRun): TreasuryRow {
  return {
    id: run.id,
    cells: {
      run: cell.link(run.id, ROOT, 'runs', run.id),
      job: cell.code(run.job, 'job'),
      businessDate: cell.date(run.businessDate),
      status: cell.code(run.status, 'run', true),
      startedAt: cell.time(run.startedAt),
      completedAt: cell.time(run.completedAt),
      transactions: cell.text(run.transactionsProcessed),
      errorCode: cell.code(run.errorCode, 'problem')
    }
  };
}

export function outcomeRow(outcome: BatchOutcome): TreasuryRow {
  return {
    id: outcome.id,
    cells: {
      stage: cell.code(outcome.stage, 'stage'),
      outcome: cell.code(outcome.result, 'result'),
      service: cell.text(outcome.serviceCode),
      batch: outcome.batchId
        ? cell.leave(outcome.batchReference ?? outcome.batchId, [
            OFFICE_ROOT,
            'batches',
            outcome.batchId
          ])
        : cell.text(null),
      fileId: cell.text(outcome.fileId),
      transactions: cell.text(outcome.transactions),
      errorCode: cell.code(outcome.errorCode, 'problem'),
      recordedAt: cell.time(outcome.recordedAt)
    }
  };
}

export function canReviewIssue(issue: ProcessingIssue): boolean {
  return issue.status === 'OPEN' && issue.errorCode !== 'OUTCOME_UNKNOWN' && issue.kind !== 'STP_ORDER';
}

export function canRetryIssue(issue: ProcessingIssue): boolean {
  return canReviewIssue(issue) && issue.retryable && (issue.kind !== 'FILE' || issue.batchId === null);
}

@Component({
  selector: 'mifosx-treasury-processing',
  templateUrl: './processing.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatProgressBar,
    MatTabsModule,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    TreasuryCountPipe,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryOperationsFiltersComponent,
    TreasuryOperationsTableComponent,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProcessingComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(TreasuryService);
  private readonly destroy = inject(DestroyRef);
  private readonly credentials = inject(AuthenticationService).getCredentials();
  readonly view: View = this.route.snapshot.data['list'] ?? 'batches';
  readonly root = ROOT;
  readonly views = VIEWS;
  readonly filters = [
    ...COMMON_FILTERS,
    ...FILTERS[this.view]
  ];
  readonly form = treasuryFilterForm(inject(FormBuilder), this.filters);
  readonly query = new TreasuryTableQuery(
    this.filters.map(({ key }) => key),
    SORTS[this.view]
  );
  readonly selected = toSignal(this.route.queryParamMap.pipe(map((params) => Number(params.get('selected')) || null)));
  readonly status = new TreasurySection<ProcessingStatus>(this.destroy);
  readonly totals = new TreasurySection<{
    transmitted: number | null;
    acknowledged: number | null;
    accepted: number | null;
  }>(this.destroy);
  readonly list = new TreasurySection<Page<TreasuryRow>>(this.destroy);
  readonly issues = new TreasurySection<Page<ProcessingIssue>>(this.destroy);
  readonly selectedIssue = computed(() => this.issues.value()?.pageItems.find(({ id }) => id === this.selected()));
  readonly issueRows = computed(() => this.issues.value()?.pageItems.map(issueRow) ?? []);
  readonly permitsRecovery = canUseTreasury(this.credentials?.permissions ?? [], 'RECOVER_TREASURY_PROCESSING');
  readonly canRetryIssue = canRetryIssue;
  readonly canReviewIssue = canReviewIssue;
  readonly decision = new TreasuryOperationsDecision();
  readonly columns = COLUMNS[this.view];
  readonly label = `treasury.operations.${this.view}`;
  readonly latestAgent = computed(() => {
    const report = this.status.value();
    return report?.running?.job === 'AGENT_CYCLE'
      ? report.running
      : report?.jobs.find(({ job }) => job === 'AGENT_CYCLE')?.lastAttempt;
  });
  readonly metrics = computed(() => {
    const figures = this.status.value()?.figures;
    const totals = this.totals.value();
    return [
      { label: 'treasury.operations.transmitted', value: totals?.transmitted },
      { label: 'treasury.operations.acknowledged', value: totals?.acknowledged },
      { label: 'treasury.operations.accepted', value: totals?.accepted },
      { label: 'treasury.operations.rejected', value: figures?.rejectedMovements },
      { label: 'treasury.operations.pendingResponses', value: figures?.pendingBankResponses },
      { label: 'treasury.operations.uncertain', value: figures?.unknownOutcomes },
      { label: 'treasury.operations.openIssues', value: figures?.requiringReview },
      { label: 'treasury.operations.automaticRetries', value: figures?.waitingRetries }
    ];
  });

  constructor() {
    this.query.connect(this.form);
    this.loadStatus();
    effect(() => {
      this.query.filters();
      untracked(() => {
        // Rows of other filters must not stand below the new ones, also when these cannot be loaded.
        this.list.clear();
        this.issues.clear();
      });
    });
    effect(() => {
      const state = this.query.state();
      if (this.status.value()) {
        this.loadList(state);
      }
    });
  }

  refresh(): void {
    this.loadStatus();
  }

  recover(issue: ProcessingIssue, retry: boolean): void {
    if (
      !this.permitsRecovery ||
      this.issues.loading() ||
      this.issues.failure() ||
      !(retry ? canRetryIssue(issue) : canReviewIssue(issue))
    ) {
      return;
    }
    this.decision.open(
      {
        title: retry ? 'treasury.operations.retryIssue' : 'treasury.operations.closeIssue',
        reference: issue.id,
        message: retry ? 'treasury.operations.retryIssueHelp' : 'treasury.operations.closeIssueHelp'
      },
      ({ reason }) => {
        const payload = { version: issue.version, reason };
        return retry
          ? this.api.retryIssue(issue.id, payload)
          : this.api.closeIssue(issue.id, { ...payload, resolution: 'REVIEWED' });
      },
      () => this.refresh()
    );
  }

  private loadStatus(): void {
    this.status.load(this.api.getProcessingStatus(), (error) => {
      if (error) {
        this.status.value.set(undefined);
      } else {
        this.loadTotals();
      }
    });
  }

  private loadTotals(): void {
    const page = { offset: 0, limit: 1 };
    const count = <T>(request: Observable<Page<T>>) =>
      request.pipe(
        map(({ totalFilteredRecords }) => totalFilteredRecords),
        catchError(() => of(null))
      );
    this.totals.load(
      forkJoin({
        transmitted: count(this.api.getBatches({ channel: 'BANORTE', processingStatus: 'TRANSMITTED' }, page)),
        acknowledged: count(this.api.getBatches({ channel: 'BANORTE', processingStatus: 'ACKNOWLEDGED' }, page)),
        accepted: count(this.api.getMovements({ channel: 'BANORTE', processingStatus: 'ACCEPTED' }, page))
      })
    );
  }

  private loadList({ filters, page }: ReturnType<typeof this.query.state>): void {
    if (this.view === 'issues') {
      this.issues.loadPage(
        this.api.getIssues(filters, page).pipe(
          map((result) => {
            this.query.leaveEmptyPage(result);
            return result;
          })
        ),
        page
      );
      return;
    }
    const request =
      this.view === 'batches'
        ? this.api
            .getBatches(filters, page)
            .pipe(map((result) => ({ ...result, pageItems: result.pageItems.map(batchRow) })))
        : this.api
            .getProcessingRuns(filters, page)
            .pipe(map((result) => ({ ...result, pageItems: result.pageItems.map(runRow) })));
    this.list.loadPage(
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

@Component({
  selector: 'mifosx-treasury-processing-run',
  templateUrl: './processing-run.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatProgressBar,
    RouterLink,
    TranslatePipe,
    TreasuryLabelPipe,
    TreasuryOperationsTableComponent,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProcessingRunComponent {
  private readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('runId'));
  private readonly api = inject(TreasuryService);
  private readonly destroy = inject(DestroyRef);
  readonly back = [
    ROOT,
    'runs'
  ];
  readonly run = new TreasurySection<ProcessingRun>(this.destroy);
  readonly outcomes = new TreasurySection<Page<TreasuryRow>>(this.destroy);
  readonly columns = columns(
    ['stage'],
    ['outcome'],
    ['service'],
    ['batch'],
    ['fileId'],
    ['transactions'],
    ['errorCode'],
    ['recordedAt']
  );
  page = { offset: 0, limit: 25 };

  constructor() {
    this.refresh();
  }

  refresh(): void {
    this.run.load(this.api.getRun(this.id));
    this.loadOutcomes();
  }

  paginate({ pageIndex, pageSize }: PageEvent): void {
    this.page = { offset: pageIndex * pageSize, limit: pageSize };
    this.loadOutcomes();
  }

  private loadOutcomes(): void {
    this.outcomes.loadPage(
      this.api.getRunOutcomes(this.id, this.page).pipe(
        map((result) => ({
          ...result,
          pageItems: result.pageItems.map(outcomeRow)
        }))
      ),
      this.page
    );
  }
}
