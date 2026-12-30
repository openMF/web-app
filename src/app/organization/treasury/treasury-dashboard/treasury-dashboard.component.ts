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
  DOCUMENT,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { filter, forkJoin, fromEvent, interval, map, merge } from 'rxjs';

import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ReportSummary } from '../reports/treasury-report.models';
import { TreasuryTotalsComponent } from '../reports/treasury-totals.component';
import { TreasuryCodeGroup, TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { PAGE_SIZES, TreasuryTableQuery } from '../shared/treasury-table-query';
import { treasuryErrorCode } from '../treasury-errors';
import {
  BATCH_AUTHORIZATION_STATUSES,
  BatchProgress,
  CHANNELS,
  CLASSIFICATIONS,
  DaySummary,
  PROCESSING_STATUSES,
  Page,
  ProcessingFigures,
  ProcessingRun,
  ProcessingStatus,
  TreasuryJob
} from '../treasury.models';
import { TreasuryService } from '../treasury.service';

export const DASHBOARD_REFRESH_MS = 60_000;
const RECENT_RUNS = 5;

interface Card {
  key: string;
  icon: string;
  figures: (keyof ProcessingFigures)[];
  /** Smaller figures that explain the main ones. */
  more: (keyof ProcessingFigures)[];
  /** Page with the records behind the figures. */
  link: { path: string; label: string };
}

interface StatusCode {
  group: TreasuryCodeGroup;
  code: string;
}

interface DayRow {
  name: string;
  /** Batches name their service, single movements their type. */
  nameGroup: TreasuryCodeGroup | null;
  channel: string;
  classification: string;
  currencyCode: string;
  amount: string;
  transactions: number;
  processingStatus: string;
  authorizationStatus: string | null;
}

/** Kinds of money the operation keeps apart. The last two appear only when there is something in them. */
const SEPARATIONS = [
  'CUSTOMER',
  'ENTITY',
  'CREDIT_ACCESSORY',
  'STP',
  'ADMINISTRATIVE',
  'UNCLASSIFIED'
];
const ALWAYS_SHOWN = 4;

/** Treasury Operations > Dashboard: figures, integrations, movements of a day and batches (WEB-1704). */
@Component({
  selector: 'mifosx-treasury-dashboard',
  templateUrl: './treasury-dashboard.component.html',
  styleUrls: ['./treasury-dashboard.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatIcon,
    MatPaginatorModule,
    MatProgressBar,
    MatSortModule,
    MatTableModule,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryStatusComponent,
    TreasuryTotalsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryDashboardComponent {
  private readonly api = inject(TreasuryService);
  private readonly destroyRef = inject(DestroyRef);

  readonly classifications = CLASSIFICATIONS;
  readonly channels = CHANNELS;
  readonly authorizationStatuses = BATCH_AUTHORIZATION_STATUSES;
  readonly processingStatuses = PROCESSING_STATUSES;
  readonly pageSizes = PAGE_SIZES;
  readonly columns = [
    'reference',
    'businessDate',
    'serviceCode',
    'classification',
    'transactionCount',
    'amount',
    'authorizationStatus',
    'processingStatus'
  ];
  readonly cards: Card[] = [
    {
      key: 'pendingAuthorization',
      icon: 'draw',
      figures: ['pendingAuthorizationBatches'],
      more: ['expiredBatches'],
      link: { path: 'authorizations', label: 'treasury.dashboard.openInbox' }
    },
    {
      key: 'awaitingTransmission',
      icon: 'outbox',
      figures: ['authorizedAwaitingProcessing'],
      more: [],
      link: { path: 'processing/batches', label: 'treasury.nav.processing' }
    },
    {
      key: 'pendingResponses',
      icon: 'hourglass_top',
      figures: ['pendingBankResponses'],
      more: ['unknownOutcomes'],
      link: { path: 'processing/batches', label: 'treasury.nav.processing' }
    },
    {
      key: 'rejectedOrFailed',
      icon: 'report',
      figures: [
        'rejectedBatches',
        'failedBatches'
      ],
      more: ['rejectedMovements'],
      link: { path: 'processing/batches', label: 'treasury.nav.processing' }
    },
    {
      key: 'reconciliation',
      icon: 'rule',
      figures: ['readyForReconciliation'],
      more: [],
      link: { path: 'reconciliation', label: 'treasury.nav.reconciliation' }
    },
    {
      key: 'issues',
      icon: 'build_circle',
      figures: ['requiringReview'],
      more: ['waitingRetries'],
      link: { path: 'processing/issues', label: 'treasury.operations.issues' }
    }
  ];

  readonly status = new TreasurySection<ProcessingStatus>(this.destroyRef);
  readonly day = new TreasurySection<DaySummary | null>(this.destroyRef);
  /** Transactions of the current business date, for the branches this user can see. */
  readonly today = new TreasurySection<ReportSummary>(this.destroyRef);
  readonly runs = new TreasurySection<Page<ProcessingRun>>(this.destroyRef);
  readonly batches = new TreasurySection<Page<BatchProgress>>(this.destroyRef);
  /** Requests of the user's own branches, for users who may not see the processing of the whole entity. */
  readonly branch = new TreasurySection<{ checker: number; exception: number }>(this.destroyRef);
  /** Unknown until the first answer of the backend, which alone decides it. */
  readonly headOffice = signal<boolean | null>(null);
  readonly updatedAt = signal<Date | null>(null);
  readonly currencies = toSignal(this.api.getCurrencyCodes(), { initialValue: null });

  readonly table = new TreasuryTableQuery(
    [
      'scope',
      'businessDate',
      'authorizationStatus',
      'processingStatus',
      'classification',
      'channel',
      'currencyCode'
    ],
    [
      'createdAt',
      'reference',
      'businessDate',
      'serviceCode',
      'classification',
      'amount',
      'authorizationStatus',
      'processingStatus'
    ]
  );
  readonly filters = new FormGroup({
    scope: text(),
    businessDate: new FormControl<Date | null>(null),
    authorizationStatus: text(),
    processingStatus: text(),
    classification: text(),
    channel: text(),
    currencyCode: text()
  });
  readonly filtered = computed(() => Object.keys(this.table.state().filters).length > 0);

  readonly hostToHost = computed<StatusCode>(() => {
    const integration = this.status.value()?.integration;
    let code = integration?.environment ?? 'NOT_CONFIGURED';
    if (integration && code !== 'NOT_CONFIGURED') {
      if (!integration.treasuryEnabled || integration.problems.includes('TRANSMISSION_DISABLED')) {
        code = 'DISABLED';
      } else if (integration.problems.length && code !== 'DISABLED') {
        code = 'UNAVAILABLE';
      }
    }
    return { group: 'integration', code };
  });
  readonly stp = computed<StatusCode>(() => {
    const stp = this.status.value()?.stp;
    let code = stp?.environment ?? 'NOT_CONFIGURED';
    if (stp && !stp.enabled) {
      code = 'DISABLED';
    } else if (stp?.problems.length) {
      code = 'UNAVAILABLE';
    }
    return { group: 'integration', code };
  });
  readonly agent = computed(() => this.job('AGENT_CYCLE'));
  readonly agentStatus = computed(() => this.jobStatus(this.agent()));
  readonly endOfDay = computed(() => this.job('END_OF_DAY'));
  readonly endOfDayStatus = computed(() => this.jobStatus(this.endOfDay()));

  /** Totals of the last closed day as the backend formed them: per currency, never added up here. */
  readonly separation = computed(() => {
    const figures = this.day.value()?.figures;
    if (!figures) {
      return [];
    }
    const rows: DayRow[] = [
      ...figures.batches.map((total): DayRow => ({ ...total, name: total.serviceCode, nameGroup: null })),
      ...figures.externalMovements.map((total): DayRow => ({
        ...total,
        name: total.transactionType,
        nameGroup: 'transactionType',
        authorizationStatus: null
      }))
    ].sort((one, other) => one.currencyCode.localeCompare(other.currencyCode));
    return SEPARATIONS.map((code, index) => ({
      code,
      always: index < ALWAYS_SHOWN,
      rows: rows.filter((row) => (row.channel === 'STP' ? 'STP' : row.classification) === code)
    })).filter((group) => group.always || group.rows.length);
  });

  constructor() {
    this.table.connect(this.filters);
    this.loadStatus();
    this.today.load(this.api.getReportSummary({}));
    effect(() => {
      const headOffice = this.headOffice();
      untracked(() => {
        if (headOffice) {
          this.day.load(this.api.getLatestDay());
          this.runs.load(this.api.getRuns(RECENT_RUNS));
        } else if (headOffice === false) {
          this.refreshBranch();
        }
      });
    });
    effect(() => {
      this.table.state();
      if (this.headOffice()) {
        untracked(() => this.loadBatches());
      }
    });
    const document = inject(DOCUMENT);
    merge(interval(DASHBOARD_REFRESH_MS), fromEvent(document, 'visibilitychange'))
      .pipe(
        filter(() => !document.hidden),
        takeUntilDestroyed()
      )
      .subscribe(() => this.refresh());
  }

  /** Every part on its own, and none that is still waiting for its last answer. */
  refresh(): void {
    this.loadStatus();
    this.today.refresh(this.api.getReportSummary({}));
    if (this.headOffice()) {
      this.day.refresh(this.api.getLatestDay());
      this.runs.refresh(this.api.getRuns(RECENT_RUNS));
      this.batches.refresh(this.batchPage(), (error) => this.batchesLoaded(error));
    } else if (this.headOffice() === false) {
      this.refreshBranch();
    }
  }

  loadBatches(): void {
    this.batches.load(this.batchPage(), (error) => this.batchesLoaded(error));
  }

  clear(): void {
    this.filters.reset();
  }

  private batchesLoaded(error: unknown): void {
    if (!error) {
      this.table.leaveEmptyPage(this.batches.value()!);
    }
  }

  private loadStatus(): void {
    this.status.refresh(this.api.getProcessingStatus(), (error) => {
      if (treasuryErrorCode(error) === 'head.office.required') {
        this.headOffice.set(false);
        return;
      }
      if (!error || this.headOffice() === null) {
        this.headOffice.set(true);
      }
      this.markUpdated(error);
    });
  }

  /** Does not wait for the status, which such a user may not see and whose failure is not shown to them. */
  private refreshBranch(): void {
    this.branch.refresh(this.branchRequests(), (error) => this.markUpdated(error));
  }

  private markUpdated(error: unknown): void {
    if (!error) {
      this.updatedAt.set(new Date());
    }
  }

  private batchPage() {
    const { filters, page } = this.table.state();
    const { scope, ...query } = filters;
    return this.api.getBatches({ ...query, daily: scope === 'ALL' ? undefined : true }, page);
  }

  /** Counts of the backend, not of a page: only the totals of both answers are used. */
  private branchRequests() {
    const count = (status: string) =>
      this.api.getAuthorizations({ status }, { offset: 0, limit: 1 }).pipe(map((page) => page.totalFilteredRecords));
    return forkJoin({ checker: count('PENDING_CHECKER'), exception: count('PENDING_EXCEPTION') });
  }

  private job(name: string): TreasuryJob | undefined {
    return this.status.value()?.jobs.find((job) => job.job === name);
  }

  /** What is known from executions. A schedule alone never counts as working. */
  private jobStatus(job: TreasuryJob | undefined): StatusCode {
    if (!job) {
      return { group: 'integration', code: 'UNAVAILABLE' };
    }
    if (this.status.value()?.running?.job === job.job) {
      return { group: 'run', code: 'RUNNING' };
    }
    if (!job.active) {
      return { group: 'integration', code: 'STOPPED' };
    }
    return job.lastAttempt ? { group: 'run', code: job.lastAttempt.status } : { group: 'integration', code: 'NOT_RUN' };
  }
}

function text(): FormControl<string> {
  return new FormControl('', { nonNullable: true });
}
