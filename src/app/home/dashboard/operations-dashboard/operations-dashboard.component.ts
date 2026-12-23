/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { _ as extract } from '@ngx-translate/core';
import {
  EMPTY,
  Subject,
  distinctUntilChanged,
  filter,
  fromEvent,
  interval,
  map,
  merge,
  of,
  startWith,
  switchMap,
  tap,
  timer
} from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Failure, Loaded, OperationsDataService, REFRESH_INTERVAL_MS } from './operations-data.service';
import {
  AGING_FILTERS,
  AgingFilter,
  PANEL_SECTIONS,
  PanelHistory,
  PanelSection,
  PanelSummary,
  PanelTask,
  PanelTasksPage,
  PanelTransition,
  SECTION_SOURCES,
  SECTION_STAGES,
  SectionSummary,
  TasksQuery,
  activationClientId,
  agingClass,
  agingSegments,
  isHumanDecision,
  panelTaskKey,
  reportCsv,
  validTaskKey
} from './operations-task.model';

type LoadState = 'idle' | 'loading' | 'ready' | Failure;
type Cause = 'query' | 'page' | 'search' | 'refresh' | 'link';
type RequestState = 'none' | 'loading' | 'missing' | 'activation' | 'failed';

const KNOWN_COVERAGE = [
  'COLLECTIONS_REQUIRE_READ_AUDIT',
  'CREDIT_PROSPECTS_REQUIRE_READ_LOAN',
  'DEPOSIT_INVESTMENT_PROSPECTS_UNAVAILABLE',
  'DEPOSIT_INVESTMENT_PROSPECTS_STALE',
  'DEPOSIT_INVESTMENT_PROSPECTS_MISSING'
];
const KNOWN_UNKNOWN_REASONS = [
  'NO_RECORDED_ACTION',
  'NO_COLLECTION_ACTION_RECORDED',
  'ACTION_AFTER_BUSINESS_DATE'
];
const REPORT_MAX_DAYS = 92;

@Component({
  selector: 'mifosx-operations-dashboard',
  standalone: true,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatChipListbox,
    MatChipOption,
    MatIcon,
    MatPaginator,
    MatProgressSpinner,
    MatTableModule
  ],
  templateUrl: './operations-dashboard.component.html',
  styleUrls: ['./operations-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OperationsDashboardComponent implements OnInit {
  readonly data = inject(OperationsDataService);
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly formBuilder = inject(FormBuilder);
  private readonly document = inject(DOCUMENT);

  readonly sections = PANEL_SECTIONS;
  readonly sources = SECTION_SOURCES;
  readonly agingFilters = AGING_FILTERS;
  /** The parametric score outcomes BE-01 defines; any other code is shown as received. */
  readonly scoreOutcomeLabels = new Map<string, string>([
    [
      'REJECTED',
      extract('operations.scoreOutcomes.REJECTED')
    ],
    [
      'HUMAN_REVIEW',
      extract('operations.scoreOutcomes.HUMAN_REVIEW')
    ],
    [
      'PRE_APPROVED',
      extract('operations.scoreOutcomes.PRE_APPROVED')
    ]
  ]);
  readonly agingLabels: Record<AgingFilter, string> = {
    YELLOW: extract('operations.agingFilters.YELLOW'),
    ORANGE: extract('operations.agingFilters.ORANGE'),
    RED: extract('operations.agingFilters.RED')
  };
  readonly columns = [
    'application',
    'stage',
    'responsible',
    'lastAction',
    'aging'
  ];
  readonly pageSizes = [
    10,
    25,
    50
  ];
  readonly agingClass = agingClass;
  readonly isHumanDecision = isHumanDecision;

  readonly search = this.formBuilder.nonNullable.control('');
  readonly responsible = this.formBuilder.control<number | null>(null);
  readonly reportForm = this.formBuilder.nonNullable.group({
    fromDate: '',
    toDate: '',
    scope: 'section' as 'section' | 'all'
  });

  readonly allowed = signal(true);
  readonly summary = signal<PanelSummary | null>(null);
  readonly summaryState = signal<LoadState>('idle');
  readonly summaryStale = signal(false);
  readonly page = signal<PanelTasksPage | null>(null);
  readonly listState = signal<LoadState>('idle');
  readonly listStale = signal(false);
  readonly section = signal<PanelSection>('PROSPECTS');
  readonly stage = signal<string | null>(null);
  readonly aging = signal<AgingFilter | null>(null);
  readonly sortOrder = signal<'ASC' | 'DESC'>('DESC');
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly selected = signal<PanelTask | null>(null);
  readonly history = signal<PanelHistory | null>(null);
  readonly historyState = signal<LoadState>('idle');
  readonly historyStale = signal(false);
  readonly requestState = signal<RequestState>('none');
  readonly activationClient = signal<number | null>(null);
  readonly staffOptions = signal<{ id: number; name: string }[]>([]);
  readonly reportOpen = signal(false);
  readonly reportState = signal<'idle' | 'loading' | 'done' | 'invalid' | Failure>('idle');
  readonly reportResult = signal<{ total: number; complete: boolean } | null>(null);

  readonly sectionSummary = computed(() => this.summary()?.sections.find((item) => item.section === this.section()));
  readonly stages = computed(() => SECTION_STAGES[this.section()]);
  readonly timeline = computed(() => [...(this.history()?.transitions ?? [])].reverse());
  readonly syncState = computed(() => {
    const crm = this.summary()?.sources.filter((source) => source.source === 'TWENTY_CRM') ?? [];
    if (!crm.length) return 'unknown';
    if (crm.some((source) => source.status !== 'AVAILABLE' && source.status !== 'STALE')) return 'unavailable';
    return crm.some((source) => source.status === 'STALE' || (source.staleCount ?? 0) > 0) ? 'stale' : 'synced';
  });
  /** The oldest CRM observation: the panel is only as fresh as its least recent snapshot. */
  readonly syncObservedAt = computed(
    () =>
      (this.summary()?.sources ?? [])
        .filter((source) => source.source === 'TWENTY_CRM' && source.observedAt)
        .map((source) => source.observedAt!)
        .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null
  );

  private readonly loads = new Subject<Cause>();
  private readonly summaryLoads = new Subject<void>();
  private readonly historyLoads = new Subject<PanelTask | null>();
  /** A report scope to request, or null to cancel the request in flight. */
  private readonly reportRequests = new Subject<{
    fromDate: string | null;
    toDate: string | null;
    section: PanelSection | null;
  } | null>();
  /** A deep-linked task stays selected while it is off the current page, and is refreshed by key. */
  private pinnedKey: string | null = null;
  /** The task key the shown history was requested for. A CRM row may answer with its loan's timeline key. */
  private historyKey: string | null = null;
  private currentScope = '';
  private currentIdentity = '';

  constructor() {
    // SettingsService exposes a signal-backed business date. Aging changes with it, so reload.
    effect(() => {
      const scope = this.data.scope();
      if (this.currentScope && scope !== this.currentScope) this.scopeChanged();
    });
  }

  ngOnInit(): void {
    this.historyLoads
      .pipe(
        switchMap((task) => {
          if (!task) {
            this.history.set(null);
            this.historyKey = null;
            this.historyState.set('idle');
            return of(null);
          }
          const same = !!this.history() && this.historyKey === task.taskKey;
          if (!same) {
            this.history.set(null);
            this.historyKey = null;
          }
          this.historyState.set('loading');
          return this.data.history(task.taskKey).pipe(map((result) => ({ result, same, key: task.taskKey })));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((outcome) => {
        if (!outcome) return;
        const { result, same, key } = outcome;
        if (result.state === 'ready') {
          this.history.set(result.data);
          this.historyKey = key;
          this.historyStale.set(false);
          this.historyState.set('ready');
          return;
        }
        // A failed refresh of the same task keeps its last recorded timeline, marked as stale.
        const keep = same && result.state === 'error' && !!this.history();
        if (!keep) {
          this.history.set(null);
          this.historyKey = null;
        }
        this.historyStale.set(keep);
        this.historyState.set(result.state);
      });

    this.summaryLoads
      .pipe(
        switchMap(() => {
          if (!this.allowed()) return EMPTY;
          this.summaryState.set('loading');
          return this.data.summary();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (result.state === 'ready') {
          this.summary.set(result.data);
          this.summaryStale.set(false);
          this.summaryState.set('ready');
          // Open the first section the user may read instead of a refused one.
          if (!this.pinnedKey && !this.isAuthorized(this.section())) {
            const first = result.data.sections.find((section) => section.authorized);
            if (first) this.setSection(first.section);
          }
          return;
        }
        const keep = result.state === 'error' && !!this.summary();
        if (!keep) this.summary.set(null);
        this.summaryStale.set(keep);
        this.summaryState.set(result.state);
      });

    this.loads
      .pipe(
        switchMap((cause) => {
          if (!this.allowed()) return EMPTY;
          if (cause !== 'refresh' && cause !== 'page') {
            this.page.set(null);
            this.listStale.set(false);
          }
          this.listState.set('loading');
          const pinned = this.pinnedKey;
          const lookup = pinned && (cause === 'link' || cause === 'refresh') ? this.data.lookup(pinned) : of(null);
          return (cause === 'search' ? timer(300) : of(0)).pipe(
            switchMap(() => lookup),
            switchMap((found) => {
              const task = found?.state === 'ready' ? found.data : null;
              if (cause === 'link' && task && this.pinnedKey === pinned) {
                // Open the task's own section with no filters, so its row can be on the first page.
                this.section.set(task.section);
                this.resetFilters();
              }
              return this.data.list(this.query()).pipe(map((list) => ({ cause, found, list, pinned })));
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ cause, found, list, pinned }) =>
        // A lookup for a link the user has since left (by choosing a row, a filter or a page) no longer applies.
        this.applyList(cause, pinned && pinned === this.pinnedKey ? found : null, list)
      );

    this.reportRequests
      .pipe(
        tap((scope) => {
          if (!scope) return;
          this.reportState.set('loading');
          this.reportResult.set(null);
        }),
        switchMap((scope) => {
          if (!scope) return EMPTY;
          const identity = this.currentIdentity;
          return this.data.report(scope).pipe(map((result) => ({ result, identity })));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ result, identity }) => {
        // Never download or show another user's or tenant's report in this view.
        if (identity !== this.currentIdentity) return;
        if (result.state !== 'ready') {
          this.reportState.set(result.state);
          return;
        }
        try {
          this.download(result.data);
          this.reportResult.set({ total: result.data.totalTransitions, complete: result.data.complete });
          this.reportState.set('done');
        } catch {
          this.reportState.set('error');
        }
      });

    this.search.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.leaveLink();
      this.pageIndex.set(0);
      this.loads.next('search');
    });
    this.responsible.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.changeQuery());

    this.route.queryParamMap
      .pipe(
        map((params) => params.get('operationsTask')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((key) => {
        if (key !== null) {
          this.openLink(key);
        } else if (this.pinnedKey || this.requestState() !== 'none') {
          this.leaveLink();
          this.select(null, false);
          if (this.currentIdentity && this.allowed() && this.listState() === 'loading') this.loads.next('query');
        }
      });

    // Refresh while visible, within the one-minute synchronization requirement. Never overlap requests.
    merge(interval(REFRESH_INTERVAL_MS), fromEvent(this.document, 'visibilitychange'))
      .pipe(
        filter(() => !this.document.hidden),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.refresh(false));

    merge(
      this.auth.isAuthenticated$,
      fromEvent<StorageEvent>(window, 'storage').pipe(
        filter((event) => [
            'mifosXTenantIdentifier',
            'mifosXServerURL',
            'mifosXCredentials',
            'mifosXServerDate'
          ].includes(event.key ?? '')),
        // Another tab changed the business date: refresh the cached date before scope() reads it.
        tap((event) => {
          if (event.key === 'mifosXServerDate' && event.newValue) this.settings.setBusinessDate(event.newValue);
        })
      )
    )
      .pipe(
        startWith(null),
        map(() => this.data.scope()),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.scopeChanged());
  }

  /** Runs on start, on tenant, server or user changes and on business-date changes. */
  private scopeChanged(): void {
    const identity = this.data.identity();
    const first = !this.currentIdentity;
    const newIdentity = identity !== this.currentIdentity;
    this.currentScope = this.data.scope();
    this.currentIdentity = identity;
    this.allowed.set(this.data.canRead());
    if (newIdentity) {
      // Never carry one user's or tenant's selection, filters or data into another's view.
      this.summary.set(null);
      this.page.set(null);
      this.select(null, false);
      this.resetFilters();
      this.search.setValue('', { emitEvent: false });
      this.staffOptions.set([]);
      this.reportRequests.next(null);
      this.reportOpen.set(false);
      this.reportState.set('idle');
      // On first load, keep the state of a deep link that arrived before the data scope was known.
      if (!first) {
        this.unpin();
        this.requestState.set('none');
        this.activationClient.set(null);
      }
    }
    if (!this.allowed()) {
      this.summaryState.set('forbidden');
      this.listState.set('forbidden');
      this.summaryLoads.next();
      this.loads.next('refresh');
      return;
    }
    if (newIdentity)
      this.data
        .staff()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((staff) => {
          // A roster read for a previous user or tenant must never fill this one's filter.
          if (identity !== this.currentIdentity) return;
          this.staffOptions.set(staff.filter((item) => item.id !== this.data.staffId()));
        });
    this.summaryLoads.next();
    this.loads.next(this.pinnedKey && this.requestState() === 'loading' ? 'link' : 'refresh');
  }

  private openLink(key: string): void {
    const panelKey = validTaskKey(key) ? panelTaskKey(key) : null;
    this.activationClient.set(null);
    if (!panelKey) {
      this.unpin();
      this.select(null, false);
      const clientId = activationClientId(key);
      this.activationClient.set(clientId);
      this.requestState.set(clientId ? 'activation' : 'missing');
      // Cancel a superseded lookup without issuing another request when the list is already loaded.
      if (this.currentIdentity && this.allowed() && this.listState() === 'loading') this.loads.next('refresh');
      return;
    }
    // Never keep showing the previous customer while a different linked task is resolved.
    if (this.selected()?.taskKey !== panelKey) this.select(null, false);
    this.pinnedKey = panelKey;
    this.requestState.set('loading');
    this.search.setValue('', { emitEvent: false });
    if (this.currentIdentity && this.allowed()) this.loads.next('link');
  }

  private applyList(cause: Cause, found: Loaded<PanelTask | null> | null, list: Loaded<PanelTasksPage>): void {
    if (found) {
      if (found.state === 'ready' && found.data) {
        this.requestState.set('none');
      } else if (found.state === 'ready' || found.state === 'forbidden' || found.state === 'unavailable') {
        if (cause === 'link' || this.pinnedKey) this.requestState.set('missing');
        this.unpin();
      } else if (cause === 'link') {
        this.requestState.set('failed');
      }
    }
    if (list.state !== 'ready') {
      const keep = list.state === 'error' && !!this.page();
      if (!keep) this.page.set(null);
      this.listStale.set(keep);
      this.listState.set(list.state);
      // A resolved link is its own source: show the linked task and its history even when its section list fails.
      const linked = found?.state === 'ready' ? found.data : null;
      if (linked) this.select(linked, false);
      else if (!keep && !this.pinnedKey) this.select(null, false);
      // The history is a separate source: a failed list refresh still refreshes the retained task's timeline.
      else if (cause === 'refresh' && this.selected()) this.historyLoads.next(this.selected());
      return;
    }
    const data = list.data;
    if (this.pageIndex() > 0 && this.pageIndex() * this.pageSize() >= data.total) {
      // A refresh may remove the last page. Load the last page that still exists.
      this.pageIndex.set(Math.max(0, Math.ceil(data.total / this.pageSize()) - 1));
      this.loads.next('refresh');
      return;
    }
    this.page.set(data);
    this.listStale.set(false);
    this.listState.set('ready');
    const current = this.selected();
    const pinned = found?.state === 'ready' ? found.data : null;
    // A link that could not be opened must not be replaced by another customer: wait for the user to choose.
    const linkUnresolved = [
      'missing',
      'failed',
      'activation'
    ].includes(this.requestState());
    const next =
      pinned ??
      data.items.find((task) => task.taskKey === current?.taskKey) ??
      (this.pinnedKey && current?.taskKey === this.pinnedKey ? current : null) ??
      (linkUnresolved ? null : data.items[0]) ??
      null;
    // Refreshing the same task keeps it selected and refreshes its timeline without clearing it.
    if (next?.taskKey !== current?.taskKey || cause === 'refresh' || cause === 'link') this.select(next, false);
    else this.selected.set(next);
  }

  private query(): TasksQuery {
    return {
      section: this.section(),
      q: this.search.value.slice(0, 100),
      stage: this.stage(),
      aging: this.aging(),
      responsibleStaffId: this.responsible.value,
      sortOrder: this.sortOrder(),
      offset: this.pageIndex() * this.pageSize(),
      limit: this.pageSize()
    };
  }

  private resetFilters(): void {
    this.stage.set(null);
    this.aging.set(null);
    this.sortOrder.set('DESC');
    this.pageIndex.set(0);
    this.responsible.setValue(null, { emitEvent: false });
  }

  private unpin(): void {
    this.pinnedKey = null;
  }

  /** The user moved on from a deep link: drop it, its pending lookup and its message. */
  private leaveLink(): void {
    this.unpin();
    this.requestState.set('none');
  }

  private changeQuery(cause: Cause = 'query'): void {
    this.leaveLink();
    this.pageIndex.set(0);
    this.loads.next(cause);
  }

  /** A user refresh reloads both sources; a timed refresh skips a source whose previous request is still running. */
  refresh(force = true): void {
    if (!this.allowed()) return;
    if (force || this.summaryState() !== 'loading') this.summaryLoads.next();
    if (force || this.listState() !== 'loading') this.loads.next('refresh');
  }

  setSection(section: PanelSection): void {
    if (!this.isAuthorized(section)) return;
    const changed = section !== this.section();
    this.section.set(section);
    this.stage.set(null);
    if (changed) this.aging.set(null);
    this.changeQuery();
  }

  /** The business-rule card opens prospects more than ten days without a recorded action. */
  showOverThreshold(): void {
    if (!this.isAuthorized('PROSPECTS')) return;
    this.section.set('PROSPECTS');
    this.stage.set(null);
    this.aging.set('RED');
    this.changeQuery();
  }

  setStage(stage: string | null): void {
    this.stage.set(stage);
    this.changeQuery();
  }

  setAging(aging: AgingFilter | null): void {
    this.aging.set(aging);
    this.changeQuery();
  }

  toggleSort(): void {
    this.sortOrder.set(this.sortOrder() === 'DESC' ? 'ASC' : 'DESC');
    this.changeQuery('page');
  }

  changePage(event: PageEvent): void {
    this.leaveLink();
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.loads.next('page');
  }

  select(task: PanelTask | null, user = true): void {
    if (user) this.leaveLink();
    this.selected.set(task);
    this.historyLoads.next(task);
  }

  isAuthorized(section: PanelSection): boolean {
    const summary = this.summary()?.sections.find((item) => item.section === section);
    // Before the summary arrives, or when its section could not be read, the server decides; a refused one answers 403.
    return summary && !summary.unavailable ? summary.authorized : true;
  }

  sectionOf(section: PanelSection): SectionSummary | undefined {
    return this.summary()?.sections.find((item) => item.section === section);
  }

  segments(section: SectionSummary | undefined) {
    return agingSegments(section?.aging ?? null, section?.pending ?? null);
  }

  stageCount(stage: string | null): number | null {
    const counts = this.page()?.stageCounts;
    if (!counts) return null;
    return stage === null
      ? counts.reduce((sum, item) => sum + item.count, 0)
      : (counts.find((item) => item.code === stage)?.count ?? 0);
  }

  agingCount(aging: AgingFilter | null): number | null {
    const counts = this.page()?.agingCounts;
    if (!counts) return null;
    return aging === null
      ? counts.reduce((sum, item) => sum + item.count, 0)
      : (counts.find((item) => item.code === aging)?.count ?? 0);
  }

  coverageKey(code: string): string {
    return KNOWN_COVERAGE.includes(code) ? `operations.coverage.${code}` : 'operations.coverage.other';
  }

  unknownReasonKey(reason: string | null): string {
    return KNOWN_UNKNOWN_REASONS.includes(reason ?? '')
      ? `operations.unknownReasons.${reason}`
      : 'operations.unknownReasons.NO_RECORDED_ACTION';
  }

  stageKey(code: string): string {
    return Object.values(SECTION_STAGES).some((stages) => stages.includes(code)) ? `operations.stages.${code}` : '';
  }

  responsibleOf(task: PanelTask): string | null {
    return task.responsibleName ?? task.responsibleDepartment;
  }

  actorType(transition: PanelTransition | PanelTask['lastAction']): string {
    return transition?.responsibleType === 'CRM_USER'
      ? 'operations.actor.CRM_USER'
      : transition?.responsibleType === 'SYSTEM'
        ? 'operations.actor.SYSTEM'
        : 'operations.actor.USER';
  }

  myStaffId(): number | null {
    return this.data.staffId();
  }

  fileRoute(task: PanelTask): (string | number)[] | null {
    return this.data.fileRoute(task);
  }

  activationRoute(): (string | number)[] | null {
    const clientId = this.activationClient();
    return clientId && this.data.hasPermission('READ_CLIENT') && this.data.hasPermission('READ_ENROLLMENT_STATUS') ? [
          '/clients',
          clientId,
          'general'
        ] : null;
  }

  toggleReport(): void {
    this.reportOpen.set(!this.reportOpen());
    if (this.reportOpen()) return;
    // Closing the form cancels a request in flight, so it can neither download later nor be submitted twice.
    this.reportRequests.next(null);
    this.reportState.set('idle');
  }

  downloadReport(): void {
    if (this.reportState() === 'loading') return;
    const { fromDate, toDate, scope } = this.reportForm.getRawValue();
    const from = fromDate ? Date.parse(fromDate) : null;
    const to = toDate ? Date.parse(toDate) : null;
    if (
      (from !== null && Number.isNaN(from)) ||
      (to !== null && Number.isNaN(to)) ||
      (from !== null && to !== null && (to < from || (to - from) / 86400000 > REPORT_MAX_DAYS))
    ) {
      this.reportState.set('invalid');
      return;
    }
    if (scope === 'section' && !this.isAuthorized(this.section())) {
      // Never widen a single-section export to every authorized section.
      this.reportState.set('forbidden');
      return;
    }
    const section = scope === 'section' ? this.section() : null;
    this.reportRequests.next({ fromDate: fromDate || null, toDate: toDate || null, section });
  }

  private download(report: Parameters<typeof reportCsv>[0]): void {
    const csv = reportCsv(report);
    let url = '';
    try {
      url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = this.document.createElement('a');
      link.href = url;
      link.download = `time-and-motion-${report.scope.from ?? 'start'}-${report.scope.to ?? 'end'}-${(
        report.scope.section ?? 'all'
      ).toLowerCase()}.csv`;
      link.click();
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
}
