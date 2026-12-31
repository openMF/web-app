/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSort, MatSortHeader, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { _ as extract } from '@ngx-translate/core';
import { Subject, debounceTime, filter, fromEvent, interval, map, merge, startWith, switchMap } from 'rxjs';
import {
  loanStatusLabel,
  sourceStatusLabel
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { isPositiveId } from 'app/loans/models/credit-origination-board.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Failure, OperationsDataService, REFRESH_INTERVAL_MS } from '../operations-dashboard/operations-data.service';
import {
  FILE_FILTER_NAMES,
  FileFilter,
  FileOrder,
  MAX_FILES_OFFSET,
  RegulatoryDeadline,
  RegulatoryFile,
  RegulatoryFilesPage,
  RegulatoryFilesQuery,
  RegulatorySummary,
  quarterOptions,
  share
} from './regulatory-file.model';
import {
  FILTER_LABELS,
  applicationTypeLabel,
  deadlineBadge,
  fileBadge,
  filterOptions,
  recipientLabel,
  shownName,
  submissionBadge
} from './regulatory-labels';

type LoadState = 'loading' | 'ready' | Failure;
/** A refresh keeps the figures on screen; any other cause belongs to another query and clears them. */
type Cause = 'query' | 'page' | 'refresh';

const NO_FILTERS = {
  q: '',
  creditStatus: '',
  completeness: '',
  certification: '',
  retentionStatus: '',
  legalHold: '',
  c0441: '',
  quarter: ''
};

interface Tile {
  id: string;
  title: string;
  value: number | null;
  /** What the value is a part of. The meter shows the share; null when either is unknown. */
  total: number | null;
  share: number | null;
  rows: { label: string; value: number | null }[];
  note: string | null;
}

/** The figures of the four regulatory cards. A null figure was not reported and is shown as such. */
function tilesOf(summary: RegulatorySummary | null): Tile[] {
  if (!summary) return [];
  const { files, completeness, certification, cnbv, retention } = summary;
  const documents = [
    certification.certified,
    certification.missing,
    certification.unknown
  ];
  const applicable = documents.some((count) => count === null)
    ? null
    : documents.reduce<number>((sum, count) => sum + count!, 0);
  return [
    {
      id: 'completeness',
      title: extract('filesRetention.tiles.completeness'),
      value: completeness.complete,
      total: files,
      share: share(completeness.complete, files),
      rows: [
        { label: extract('creditOrigination.regulatory.incomplete'), value: completeness.incomplete },
        { label: extract('filesRetention.missingDocuments'), value: completeness.missingItems },
        { label: extract('creditOrigination.guidance.notVerified'), value: completeness.unknown }
      ],
      note: null
    },
    {
      id: 'certification',
      title: extract('filesRetention.tiles.certification'),
      value: certification.certified,
      total: applicable,
      share: share(certification.certified, applicable),
      rows: [
        { label: extract('creditOrigination.fileIndex.certification.MISSING'), value: certification.missing },
        { label: extract('creditOrigination.guidance.notVerified'), value: certification.unknown },
        { label: extract('creditOrigination.scoring.statuses.NOT_APPLICABLE'), value: certification.notApplicable },
        { label: extract('filesRetention.filesWithoutIndex'), value: certification.filesWithoutIndex }
      ],
      note: extract('filesRetention.certificationNote')
    },
    {
      id: 'cnbv',
      title: extract('filesRetention.tiles.cnbv'),
      value: cnbv.fulfilled,
      total: cnbv.recorded,
      share: share(cnbv.fulfilled, cnbv.recorded),
      rows: !cnbv.authorized
        ? []
        : [
            ...(cnbv.available
              ? [
                  { label: extract('filesRetention.deadlineStatuses.FULFILLED_ON_TIME'), value: cnbv.fulfilledOnTime },
                  { label: extract('filesRetention.cnbv.pending'), value: cnbv.pending },
                  { label: extract('filesRetention.deadlineStatuses.OVERDUE'), value: cnbv.overdue },
                  { label: extract('filesRetention.cnbv.withoutDeadline'), value: cnbv.withoutDeadline }
                ]
              : []),
            { label: extract('filesRetention.cnbv.logged'), value: cnbv.loggedConsultations }
          ],
      note: !cnbv.authorized
        ? extract('filesRetention.cnbv.forbidden')
        : cnbv.available
          ? extract('filesRetention.cnbv.note')
          : extract('filesRetention.cnbv.unavailable')
    },
    {
      id: 'retention',
      title: extract('filesRetention.tiles.retention'),
      value: retention.active,
      total: null,
      share: null,
      rows: [
        { label: extract('creditOrigination.regulatory.retention.legalHold'), value: retention.legalHold },
        { label: extract('filesRetention.extended'), value: retention.extended },
        { label: extract('creditOrigination.regulatory.retention.periodEnded'), value: retention.periodEnded },
        { label: extract('creditOrigination.regulatory.retention.notStarted'), value: retention.notStarted },
        { label: extract('creditOrigination.guidance.notVerified'), value: retention.unknown },
        { label: extract('filesRetention.legalHoldUnknown'), value: retention.legalHoldUnknown }
      ],
      note: null
    }
  ];
}

/**
 * Regulatory state of every credit file, settled ones included (WEB-1841). It is part of the financial panel and
 * read-only. Its figures come from the server for the whole population and are never added to the operational counts.
 */
@Component({
  selector: 'mifosx-files-retention',
  templateUrl: './files-retention.component.html',
  styleUrls: [
    './regulatory-shared.scss',
    './files-retention.component.scss'
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatPaginator,
    MatProgressSpinner,
    MatSort,
    MatSortHeader,
    MatTableModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FilesRetentionComponent implements OnInit {
  private readonly data = inject(OperationsDataService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  readonly offices = input<{ id: number | string; name: string }[]>([]);
  protected readonly branches = computed(() => this.offices().filter((office) => isPositiveId(Number(office.id))));

  protected readonly filterNames = FILE_FILTER_NAMES;
  protected readonly filterLabels = FILTER_LABELS;
  protected readonly filterOptions = Object.fromEntries(
    FILE_FILTER_NAMES.map((name) => [
      name,
      filterOptions(name)
    ])
  ) as Record<FileFilter, ReturnType<typeof filterOptions>>;
  private readonly eventShown = signal(false);
  protected readonly applicationTypeLabel = applicationTypeLabel;
  protected readonly fileBadge = fileBadge;
  protected readonly shownName = shownName;
  protected readonly submissionBadge = submissionBadge;
  protected readonly recipientLabel = recipientLabel;
  protected readonly loanStatusLabel = loanStatusLabel;
  protected readonly sourceStatusLabel = sourceStatusLabel;
  /** A list narrowed to a reporting period or a C-0441 status also shows the credit event it was matched by. */
  protected readonly columns = computed(() => [
    'applicationId',
    'credit',
    ...(this.eventShown() ? ['creditEvent'] : []),
    'branch',
    'status',
    'index',
    'certification',
    'terminatedOn',
    'retainUntil',
    'retention',
    'legalHold'
  ]);
  protected readonly pageSizes = [
    10,
    25,
    50
  ];

  readonly office = this.formBuilder.control<number | null>(null);
  readonly quarter = this.formBuilder.nonNullable.control('');
  readonly filters = this.formBuilder.nonNullable.group({ ...NO_FILTERS });

  readonly summary = signal<RegulatorySummary | null>(null);
  private readonly quarterChange = toSignal(this.quarter.valueChanges.pipe(startWith('')), { requireSync: true });
  /** The report of the selected quarter, or null while only another quarter's has been read. */
  protected readonly c0441 = computed(() => {
    const report = this.summary()?.c0441 ?? null;
    return this.quarterChange() && report?.quarter !== this.quarterChange() ? null : report;
  });
  readonly summaryState = signal<LoadState>('loading');
  readonly page = signal<RegulatoryFilesPage | null>(null);
  readonly listState = signal<LoadState>('loading');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(10);
  protected readonly orderBy = signal<FileOrder>('retainUntil');
  protected readonly sortOrder = signal<'ASC' | 'DESC'>('ASC');

  protected readonly quarters = computed(() => {
    const summary = this.summary();
    return summary
      ? quarterOptions(summary.businessDate, summary.c0441.effectiveFrom, summary.c0441.quarter)
      : [this.quarter.value].filter(Boolean);
  });
  protected readonly tiles = computed(() => tilesOf(this.summary()));
  /** R1 to R6. R7 is the submission of the C-0441 report. */
  protected readonly deadlines = computed(() =>
    (this.summary()?.deadlines ?? []).map((deadline: RegulatoryDeadline) => ({
      ...deadline,
      badge: deadlineBadge(deadline.status, deadline.reason)
    }))
  );
  protected readonly undefinedDeadlines = computed(() =>
    this.deadlines().some((deadline) => deadline.reason === 'NOT_DEFINED')
  );
  /** The pages the backend serves. A longer list has to be filtered. */
  protected readonly pagedTotal = computed(() => Math.min(this.page()?.total ?? 0, MAX_FILES_OFFSET + this.pageSize()));
  protected readonly summaryStale = computed(() => this.summaryState() === 'error' && !!this.summary());
  protected readonly listStale = computed(() => this.listState() === 'error' && !!this.page());

  private readonly summaryLoads = new Subject<Cause>();
  private readonly listLoads = new Subject<Cause>();
  /** The query that the rows on screen answer. */
  private loadedQuery: RegulatoryFilesQuery | null = null;

  ngOnInit(): void {
    this.restore();

    this.summaryLoads
      .pipe(
        switchMap((cause) => {
          if (cause !== 'refresh') this.summary.set(null);
          this.summaryState.set('loading');
          return this.data.regulatorySummary({ officeId: this.office.value, quarter: this.quarter.value });
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (result.state === 'ready') {
          this.summary.set(result.data);
          // Without a selection the server answers with the quarter whose submission is due next.
          if (!this.quarter.value) this.quarter.setValue(result.data.c0441.quarter, { emitEvent: false });
        } else if (result.state !== 'error') this.summary.set(null);
        this.summaryState.set(result.state);
      });

    this.listLoads
      .pipe(
        switchMap((cause) => {
          if (cause === 'query') this.page.set(null);
          this.eventShown.set(!!(this.filters.value.quarter || this.filters.value.c0441));
          this.listState.set('loading');
          const query = this.query();
          return this.data.regulatoryFiles(query).pipe(map((result) => ({ result, query })));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ result, query }) => {
        if (result.state === 'ready') {
          const last = Math.max(0, Math.ceil(result.data.total / this.pageSize()) - 1);
          if (this.pageIndex() > last) {
            // The last page may be gone after a refresh. Load the last one that still exists.
            this.pageIndex.set(last);
            this.listLoads.next('page');
            return;
          }
          this.page.set(result.data);
          this.loadedQuery = query;
        } else if (result.state !== 'error') this.page.set(null);
        // The last rows stay on screen, so the page number and the order go back to theirs.
        else if (this.page() && this.loadedQuery) this.showPosition(this.loadedQuery);
        this.listState.set(result.state);
      });

    this.office.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.summaryLoads.next('query');
      this.changeQuery();
    });
    this.quarter.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.summaryLoads.next('refresh'));
    const { q, ...codes } = this.filters.controls;
    merge(q.valueChanges.pipe(debounceTime(300)), ...Object.values(codes).map((control) => control.valueChanges))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.changeQuery());

    // Refresh while visible, as the rest of the panel, and never over a request that is still running.
    merge(interval(REFRESH_INTERVAL_MS), fromEvent(this.document, 'visibilitychange'))
      .pipe(
        filter(() => !this.document.hidden),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.refresh(false));
    this.refresh();
    // A sign-out destroys this list too, so the view belongs to the user it was opened by.
    const identity = this.data.identity();
    this.destroyRef.onDestroy(() =>
      this.data.saveFilesView({ query: this.query(), quarter: this.quarter.value }, identity)
    );
  }

  refresh(force = true): void {
    if (force || this.summaryState() !== 'loading') this.summaryLoads.next('refresh');
    if (force || this.listState() !== 'loading') this.listLoads.next('refresh');
  }

  protected clearFilters(): void {
    this.filters.reset(NO_FILTERS, { emitEvent: false });
    this.changeQuery();
  }

  /** The credits behind the C-0441 figures of the selected quarter. */
  protected showQuarter(): void {
    this.filters.reset({ ...NO_FILTERS, quarter: this.quarter.value, c0441: 'APPLICABLE' }, { emitEvent: false });
    this.changeQuery();
  }

  protected open(file: RegulatoryFile): void {
    this.router.navigate([
      '/dashboard/files',
      file.fileKey
    ]);
  }

  protected changePage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.listLoads.next('page');
  }

  protected changeSort(sort: Sort): void {
    this.orderBy.set(sort.active as FileOrder);
    this.sortOrder.set(sort.direction === 'desc' ? 'DESC' : 'ASC');
    this.pageIndex.set(0);
    this.listLoads.next('page');
  }

  /** How many files of the current search have a status, whatever else is selected. */
  protected facetCount(filterName: FileFilter, code: string): number | null {
    return this.page()?.facets[filterName].find((item) => item.code === code)?.count ?? null;
  }

  private changeQuery(): void {
    this.pageIndex.set(0);
    this.listLoads.next('query');
  }

  private query(): RegulatoryFilesQuery {
    return {
      ...this.filters.getRawValue(),
      q: this.filters.controls.q.value.slice(0, 100),
      officeId: this.office.value,
      orderBy: this.orderBy(),
      sortOrder: this.sortOrder(),
      offset: this.pageIndex() * this.pageSize(),
      limit: this.pageSize()
    };
  }

  /** Returning from a file shows the list as it was left. The service drops it for another user or tenant. */
  private restore(): void {
    const view = this.data.filesView();
    if (!view) return;
    const { officeId, orderBy, sortOrder, offset, limit, ...filters } = view.query;
    this.office.setValue(officeId);
    this.quarter.setValue(view.quarter);
    this.filters.setValue(filters);
    this.showPosition({ orderBy, sortOrder, offset, limit });
  }

  private showPosition(query: Pick<RegulatoryFilesQuery, 'orderBy' | 'sortOrder' | 'offset' | 'limit'>): void {
    this.orderBy.set(query.orderBy);
    this.sortOrder.set(query.sortOrder);
    this.pageSize.set(query.limit);
    this.pageIndex.set(query.offset / query.limit);
  }
}
