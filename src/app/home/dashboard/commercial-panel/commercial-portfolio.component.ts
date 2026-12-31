/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnInit,
  computed,
  inject,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { _ as extract } from '@ngx-translate/core';
import {
  Observable,
  Subject,
  catchError,
  filter,
  forkJoin,
  map,
  merge,
  of,
  startWith,
  switchMap,
  timeout,
  timer
} from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import {
  CREDIT_CUSTOMER_PROFILES,
  CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET,
  CreditCustomerProfile
} from 'app/loans/models/credit-origination-dashboard.model';
import { CreditOriginationFileIndexComponent } from 'app/loans/loans-view/credit-origination-status/credit-origination-file-index.component';
import { historyEntry } from 'app/loans/loans-view/credit-origination-status/credit-origination-history';
import {
  APPLICATION_TYPE_LABELS,
  COMPONENT_LABELS,
  CreditOriginationBadge,
  bureauReasonLabel,
  evidenceSourceLabel,
  fileDocumentLabel,
  fileIndexBadge,
  historyReasonLabel,
  regulatoryReasonLabel,
  requirementBadge,
  sourceStatusLabel,
  stageStatusLabel
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { CreditOriginationMomentPipe } from 'app/loans/loans-view/credit-origination-status/credit-origination-moment.pipe';
import {
  CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS,
  creditOriginationRefresh
} from 'app/loans/loans-view/credit-origination-status/credit-origination-refresh';
import { CreditOriginationRegulatoryComponent } from 'app/loans/loans-view/credit-origination-status/credit-origination-regulatory.component';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import { COMMERCIAL_STAGES } from './commercial-pipeline.model';
import { CommercialPortfolioRegulatoryComponent } from './commercial-portfolio-regulatory.component';
import { COMMERCIAL_PORTFOLIO_SOURCE, PortfolioListResult } from './commercial-portfolio-source';
import {
  CommercialPortfolio,
  CommercialStageCode,
  PORTFOLIO_AGING_CATEGORIES,
  PortfolioAging,
  PortfolioAgingCounts,
  PortfolioApplication,
  PortfolioDetail,
  PortfolioFilterOption,
  PortfolioPendingItem,
  PortfolioQuery,
  PortfolioScope,
  SCORE_BUCKETS
} from './commercial-portfolio.model';

type RequestState =
  'loading' | 'ready' | 'error' | 'offline' | 'busy' | 'forbidden' | 'unavailable' | 'invalid' | 'validation';
type DetailState = RequestState | 'crmUnavailable';
type AttentionReason = 'atRisk' | 'overdue' | 'blocked' | 'paused' | 'actionRequired' | 'pending';

/** Aggregates of the active filters without the aging category, for the category controls. */
interface CategoryCounts {
  key: string;
  all: number | null;
  counts: PortfolioAgingCounts;
}

type LoadResult =
  | { state: 'ready'; data: CommercialPortfolio; counts: CategoryCounts | null | undefined }
  | { state: 'legacy' }
  | { state: Exclude<RequestState, 'loading' | 'ready'> };

/** Failures that may pass: the last history read for the application stays visible, marked as stale. */
const KEEPS_LAST_DETAIL = new Set<DetailState>([
  'error',
  'busy',
  'offline'
]);

const HALTED_STATUSES = new Set([
  'BLOCKED',
  'REJECTED',
  'FAILED',
  'CANCELLED',
  'WITHDRAWN',
  'WRITTEN_OFF',
  'LOST'
]);

@Component({
  selector: 'mifosx-commercial-portfolio',
  standalone: true,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatIconButton,
    MatPaginator,
    MatProgressBar,
    MatTableModule,
    CommercialPortfolioRegulatoryComponent,
    CreditOriginationFileIndexComponent,
    CreditOriginationMomentPipe,
    CreditOriginationRegulatoryComponent,
    DateFormatPipe,
    DatetimeFormatPipe
  ],
  providers: [
    DateFormatPipe,
    DatetimeFormatPipe
  ],
  templateUrl: './commercial-portfolio.component.html',
  styleUrls: ['./commercial-portfolio.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CommercialPortfolioComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthenticationService);
  private readonly source = inject(COMMERCIAL_PORTFOLIO_SOURCE);
  private readonly formBuilder = inject(FormBuilder);
  private readonly pageChanges = new Subject<void>();
  private readonly reload = new Subject<void>();
  private readonly selection = new Subject<PortfolioApplication | null>();
  private readonly staffOffice = new Subject<{ officeId: number | null; retry: boolean }>();
  /** Office of the executive options shown or in flight; a failed lookup is retried on the next refresh. */
  private staffLookup: { officeId: number | null; failed: boolean } | null = null;
  private loadCause = 'filters';

  @Input() offices: PortfolioFilterOption[] = [];
  @Input() products: PortfolioFilterOption[] = [];
  @Input() allowLegacy = false;
  readonly legacy = output<void>();

  readonly filters = this.formBuilder.group({
    officeId: this.formBuilder.control<number | string | null>(null),
    productId: this.formBuilder.control<number | string | null>(null),
    customerProfile: this.formBuilder.control<CreditCustomerProfile | null>(null),
    executiveId: this.formBuilder.control<number | string | null>(null),
    stage: this.formBuilder.control<CommercialStageCode | null>(null),
    aging: this.formBuilder.control<PortfolioAging | null>(null)
  });
  readonly search = this.formBuilder.nonNullable.control('');
  /** Scope confirmed by the first valid response; null until then. Fallback is only possible while null. */
  readonly scope = signal<PortfolioScope | null>(null);
  readonly fullPortfolio = computed(() => this.scope() === 'portfolio');
  readonly listLabel = computed(() =>
    this.fullPortfolio() ? extract('commercialPortfolio.applications') : extract('commercialPortfolio.overdueList')
  );
  readonly agingCategories = PORTFOLIO_AGING_CATEGORIES;
  /** The category controls: All (no aging parameter), then On time, At risk and Overdue. */
  readonly agingFilters: readonly (PortfolioAging | null)[] = [
    null,
    ...PORTFOLIO_AGING_CATEGORIES
  ];
  /** Rows are tracked by their verified Fineract loan or CRM Application identity. */
  readonly trackRow = (_index: number, row: PortfolioApplication) => row.key;
  /** Null while unavailable: no staff read permission or the staff list failed. */
  readonly executives = signal<PortfolioFilterOption[] | null>([]);
  readonly agingOrder = signal<PortfolioQuery['agingOrder']>('DESC');
  readonly profiles = CREDIT_CUSTOMER_PROFILES;
  readonly stages = COMMERCIAL_STAGES;
  readonly columns = [
    'application',
    'progress',
    'inactivity',
    'crm',
    'score',
    'file',
    'responsible',
    'summary'
  ];
  readonly buckets = SCORE_BUCKETS;
  readonly statusLabel = stageStatusLabel;
  readonly crmStatusLabel = sourceStatusLabel;
  readonly fileDocumentLabel = fileDocumentLabel;
  readonly fileIndexBadge = fileIndexBadge;
  readonly evidenceSourceLabel = evidenceSourceLabel;

  readonly data = signal<CommercialPortfolio | null>(null);
  readonly state = signal<RequestState>('loading');
  readonly selected = signal<PortfolioApplication | null>(null);
  readonly detail = signal<PortfolioDetail | null>(null);
  readonly detailState = signal<DetailState>('unavailable');
  readonly categoryCounts = signal<CategoryCounts | null>(null);
  /** Recorded events with the labels of the individual board. */
  readonly timeline = computed(() => (this.detail()?.timeline ?? []).map(historyEntry));
  /** Rebuilds the file index of the summary for every selected application, so an open index is never carried over. */
  readonly fileOwner = computed(() => {
    const row = this.selected();
    return row && this.fullPortfolio() ? [row] : [];
  });
  /** Applications of the current page that need attention; portfolio-wide counts come from the metrics. */
  readonly attention = computed(() =>
    (this.data()?.rows ?? []).flatMap((row) => {
      const reasons = attentionReasons(row);
      return reasons.length ? [{ row, reasons }] : [];
    })
  );
  pageIndex = 0;
  pageSize = 10;

  ngOnInit(): void {
    this.selection
      .pipe(
        switchMap((row) => {
          if (!row) return of(null);
          this.detailState.set('loading');
          const scope = this.scope() ?? 'overdue';
          return this.source.detail(row, scope).pipe(
            timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS),
            map((detail) => {
              this.detailState.set(detail ? 'ready' : 'invalid');
              return detail;
            }),
            catchError((error: unknown) => {
              const state =
                scope === 'portfolio' &&
                !row.creditApplicationId &&
                error instanceof HttpErrorResponse &&
                error.status === 503
                  ? 'crmUnavailable'
                  : this.failureState(error);
              this.detailState.set(state);
              if (KEEPS_LAST_DETAIL.has(state) && this.detail()) return of(this.detail());
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((detail) => this.detail.set(detail));

    // Executive options are scoped to the branch, so a branch change clears the executive in the same reload.
    this.filters.controls.officeId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((officeId) => {
      this.filters.controls.executiveId.setValue(null, { emitEvent: false });
      if (this.fullPortfolio()) {
        this.staffOffice.next({ officeId: officeId === null ? null : Number(officeId), retry: false });
      }
    });
    // A successful lookup is reused for its office. A new branch clears the options at once and switchMap drops the
    // previous branch's lookup; a failed or timed-out lookup is retried by the next refresh.
    this.staffOffice
      .pipe(
        filter(({ officeId, retry }) => this.staffLookup?.officeId !== officeId || (this.staffLookup.failed && retry)),
        switchMap(({ officeId }) => {
          if (this.staffLookup?.officeId !== officeId) this.executives.set([]);
          this.staffLookup = { officeId, failed: false };
          return this.canReadStaff
            ? this.source.executives(officeId).pipe(
                timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS),
                catchError(() => of(null))
              )
            : of(null);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((options) => {
        if (options === null && this.canReadStaff && this.staffLookup) this.staffLookup.failed = true;
        this.executives.set(options);
      });

    merge(
      this.filters.valueChanges.pipe(map(() => 'filters')),
      this.search.valueChanges.pipe(map(() => 'search')),
      this.pageChanges.pipe(map(() => 'page')),
      merge(this.reload, creditOriginationRefresh(this.document)).pipe(
        filter(() => this.state() !== 'loading' && this.state() !== 'forbidden'),
        map(() => 'refresh')
      )
    )
      .pipe(
        startWith('filters'),
        switchMap((cause) => {
          if (cause === 'filters' || cause === 'search') this.pageIndex = 0;
          if (cause !== 'refresh') {
            // Never leave rows of another category, search or page visible under the new query.
            this.data.set(null);
            this.select(null);
          }
          this.state.set('loading');
          this.loadCause = cause;
          return cause === 'search'
            ? timer(300).pipe(switchMap(() => this.load(this.query(), cause)))
            : this.load(this.query(), cause);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (result.state === 'legacy') {
          if (this.allowLegacy) this.legacy.emit();
          else this.state.set('unavailable');
          return;
        }
        if (result.state === 'ready') {
          const data = result.data;
          // After a rollback to the WEB-1669 overdue scope the portfolio-wide category counts no longer apply.
          if (data.scope !== 'portfolio') this.categoryCounts.set(null);
          this.scope.set(data.scope);
          if (this.pageIndex > 0 && this.pageIndex * this.pageSize >= data.total) {
            this.pageIndex = Math.max(0, Math.ceil(data.total / this.pageSize) - 1);
            this.pageChanges.next();
            return;
          }
          this.data.set(data);
          if (result.counts !== undefined) this.categoryCounts.set(result.counts);
          if (data.scope === 'portfolio') {
            this.staffOffice.next({ officeId: this.query().officeId ?? null, retry: this.loadCause === 'refresh' });
          }
          const selected = this.selected();
          const row =
            data.rows.find((item) => item.key === selected?.key) ??
            (data.scope === 'overdue' ? data.rows[0] : null) ??
            null;
          if (!hasMatchingDetail(row, selected) || this.detailState() !== 'loading') this.select(row);
          else this.selected.set(row);
        } else if (result.state === 'forbidden') {
          // Access denial clears every previously authorized value.
          this.data.set(null);
          this.categoryCounts.set(null);
          this.select(null);
        }
        this.state.set(result.state);
      });
  }

  get hasFilters(): boolean {
    return !!this.search.value.trim() || Object.values(this.filters.getRawValue()).some((value) => value !== null);
  }

  get pageLength(): number {
    const lastOffset = Math.floor(CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET / this.pageSize) * this.pageSize;
    return Math.min(this.data()?.total ?? 0, lastOffset + this.pageSize);
  }

  refresh(): void {
    this.reload.next();
  }

  changePage(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.pageChanges.next();
  }

  clearFilters(): void {
    this.search.setValue('', { emitEvent: false });
    this.filters.reset();
  }

  toggleStage(code: CommercialStageCode): void {
    const control = this.filters.controls.stage;
    control.setValue(control.value === code ? null : code);
  }

  /** Selects an inactivity category; null shows every application (All). */
  selectAging(aging: PortfolioAging | null): void {
    if (this.filters.controls.aging.value !== aging) this.filters.controls.aging.setValue(aging);
  }

  /** Count of a category for the other active filters, or null when no verified aggregate is loaded for them. */
  categoryCount(aging: PortfolioAging | null): number | null {
    const cached = this.categoryCounts();
    if (!cached || cached.key !== baselineKey(this.query())) return null;
    if (aging === null) return cached.all;
    return aging === 'NOT_APPLICABLE' ? null : cached.counts[aging];
  }

  toggleAgingOrder(): void {
    this.agingOrder.update((order) => (order === 'DESC' ? 'ASC' : 'DESC'));
    this.pageIndex = 0;
    this.pageChanges.next();
  }

  agingLabel(aging: PortfolioAging): string {
    switch (aging) {
      case 'NONE':
        return extract('commercialPortfolio.agingToday');
      case 'YELLOW':
        return extract('commercialPipeline.onTime');
      case 'ORANGE':
        return extract('commercialPipeline.atRisk');
      case 'RED':
        return extract('commercialPipeline.overdue');
      case 'NOT_APPLICABLE':
        return extract('commercialPortfolio.agingCompleted');
      default:
        return extract('commercialPipeline.durationUnknown');
    }
  }

  /** Semantic colour of a traffic light; unknown, same-day and completed applications stay neutral. */
  agingDot(aging: PortfolioAging): string | null {
    return aging === 'YELLOW' ? 'yellow' : aging === 'ORANGE' ? 'orange' : aging === 'RED' ? 'red' : null;
  }

  attentionLabel(reason: AttentionReason): string {
    switch (reason) {
      case 'atRisk':
        return extract('commercialPipeline.atRisk');
      case 'overdue':
        return extract('commercialPipeline.overdue');
      case 'blocked':
        return extract('creditOrigination.statuses.BLOCKED');
      case 'paused':
        return extract('creditOrigination.scoring.paused');
      case 'actionRequired':
        return extract('commercialPortfolio.actionRequired');
      default:
        return extract('commercialPortfolio.pendingItems');
    }
  }

  emptyLabel(): string {
    const data = this.data();
    if (this.isCrmIncomplete(data?.crmStatus, data?.crmStaleCount))
      return extract('commercialPortfolio.noVisibleApplications');
    if (!this.fullPortfolio()) return extract('commercialPortfolio.empty');
    if (this.search.value.trim()) return extract('commercialPortfolio.noSearchResults');
    if (this.filters.controls.aging.value) return extract('commercialPortfolio.noCategoryApplications');
    return this.hasFilters
      ? extract('commercialPortfolio.noApplications')
      : extract('commercialPortfolio.emptyPortfolio');
  }

  errorLabel(): string {
    switch (this.state()) {
      case 'unavailable':
        return extract('creditOrigination.dashboard.errors.unsupported');
      case 'invalid':
        return extract('creditOrigination.dashboard.errors.invalid');
      case 'validation':
        return extract('creditOrigination.dashboard.errors.validation');
      default:
        return this.passingCause(this.state()) ?? extract('commercialPortfolio.error');
    }
  }

  /** Why a read failed when trying again later may work. Results that stay visible are shown with it. */
  passingCause(state: DetailState): string | null {
    if (state === 'busy') return extract('commercialPortfolio.serviceUnavailable');
    return state === 'offline' ? extract('creditOrigination.dashboard.errors.network') : null;
  }

  /** A pending item names a score component, a rule or the CRM status that recorded it. */
  pendingLabel(item: PortfolioPendingItem): string {
    const code = item.code ?? '';
    return Object.hasOwn(COMPONENT_LABELS, code) ? COMPONENT_LABELS[code] : sourceStatusLabel(code);
  }

  /** The label of a known reason code, or the recorded text. A code without a label, like SOME_CODE, is left out. */
  reasonText(reason: string | null): string | null {
    const label = historyReasonLabel(reason) ?? bureauReasonLabel(reason) ?? regulatoryReasonLabel(reason);
    return label ?? (reason && /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(reason) ? null : reason);
  }

  /** A decision that Twenty CRM sends as a known code, or the text it recorded. */
  decisionText(decision: string): string {
    const label = sourceStatusLabel(decision);
    return label === stageStatusLabel(null) ? decision : label;
  }

  typeLabel(row: PortfolioApplication): string | null {
    const type = row.application?.type;
    return type && Object.hasOwn(APPLICATION_TYPE_LABELS, type) ? APPLICATION_TYPE_LABELS[type] : null;
  }

  /** Account of the verified previous loan, or the reference that Twenty CRM gives for it. */
  previousLoan(row: PortfolioApplication): string | null {
    const previous = row.application?.previousLoan;
    return previous?.accountNo ?? previous?.reference ?? null;
  }

  /** What an unmet regulatory rule holds back, else a stage recorded as blocked. It ignores the inactivity. */
  blockBadge(row: PortfolioApplication): CreditOriginationBadge | null {
    const step = blockedStep(row);
    if (step) return requirementBadge('', step);
    return row.currentStageStatus === 'BLOCKED' ? { label: stageStatusLabel('BLOCKED'), status: 'rejected' } : null;
  }

  /** The reason of the rule that blocks, or null: a rule that blocks nothing explains no block. */
  blockReason(row: PortfolioApplication): string | null {
    const { updatedBureau, c0441 } = row.regulatory ?? {};
    if (updatedBureau?.blocks) return bureauReasonLabel(updatedBureau.reason);
    return c0441?.blocks ? regulatoryReasonLabel(c0441.reason) : null;
  }

  select(row: PortfolioApplication | null): void {
    if (!row || !hasMatchingDetail(row, this.selected())) this.detail.set(null);
    this.selected.set(row);
    this.selection.next(row);
  }

  phaseStatus(row: PortfolioApplication, code: CommercialStageCode): string | null {
    if (row.progress) return row.progress[code] ?? null;
    if (row.key === this.selected()?.key) {
      const status = this.detail()?.stages.find((stage) => stage.code === code)?.status;
      if (status) return status;
    }
    return row.currentStage === code ? row.currentStageStatus : null;
  }

  /** A stage that ended without completing. */
  isHalted(status: string | null): boolean {
    return !!status && HALTED_STATUSES.has(status);
  }

  private hasPermission(...permissions: string[]): boolean {
    const granted = this.auth.getCredentials()?.permissions ?? [];
    return !environment.productionModeEnableRBAC || permissions.some((permission) => granted.includes(permission));
  }

  private get canReadClient(): boolean {
    return this.hasPermission('READ_CLIENT', 'ALL_FUNCTIONS', 'ALL_FUNCTIONS_READ');
  }

  private get canReadStaff(): boolean {
    return this.hasPermission('READ_STAFF', 'ALL_FUNCTIONS', 'ALL_FUNCTIONS_READ');
  }

  /** The board of the loan, or of the CRM Application ID while there is no loan. That ID never forms a loan route. */
  applicationRoute(row: PortfolioApplication): (string | number)[] | null {
    if (!row.creditApplicationId) {
      return row.applicationId ? [
            '/dashboard',
            'origination',
            'prospects',
            row.applicationId
          ] : null;
    }
    if (!this.canReadClient || !row.clientId) return null;
    return [
      '/clients',
      row.clientId,
      'loans-accounts',
      row.creditApplicationId,
      'origination-status'
    ];
  }

  encryptedFileRoute(): (string | number)[] | null {
    return this.canReadClient ? (this.detail()?.encryptedFileRoute ?? null) : null;
  }

  folio(row: PortfolioApplication): string | number {
    return row.applicationId || row.loanAccountNo || row.creditApplicationId || '';
  }

  displayScore(row: PortfolioApplication): number | null {
    return (row.key === this.selected()?.key ? this.detail()?.finalScore : null) ?? row.finalScore;
  }

  displayOutcome(row: PortfolioApplication): string | null {
    return (row.key === this.selected()?.key ? this.detail()?.outcome : null) ?? row.outcome;
  }

  stageStats(code: string): CommercialPortfolio['stages'][number] | undefined {
    return this.data()?.stages.find((stage) => stage.code === code);
  }

  departmentLabel(code: string): string {
    const department = this.stages.find((stage) => stage.code === code)?.department;
    return department === 'operations'
      ? extract('commercialPortfolio.operations')
      : department
        ? `commercialPipeline.departments.${department}`
        : extract('commercialPipeline.unavailable');
  }

  stageLabel(code: string | null): string {
    return code && this.stages.some((stage) => stage.code === code)
      ? `commercialPipeline.stages.${code}`
      : extract('commercialPipeline.unknown');
  }

  currentCrmStage() {
    return this.detail()?.stages.find(
      (stage) => stage.code === this.selected()?.currentStage && stage.details?.source === 'TWENTY_CRM'
    );
  }

  optionName(options: PortfolioFilterOption[], id: number | null): string | null {
    return id === null ? null : (options.find((option) => Number(option.id) === id)?.name ?? null);
  }

  profileLabel(code: string | null): string {
    return this.profiles.some((profile) => profile === code)
      ? `commercialPortfolio.profiles.${code}`
      : extract('commercialPipeline.unavailable');
  }

  scoreLabel(code: string | null): string {
    return code && this.buckets.some((bucket) => bucket.outcome === code)
      ? `commercialPortfolio.scores.${code}`
      : extract('commercialPortfolio.scores.notFinalized');
  }

  isCrmIncomplete(status: string | null | undefined, staleCount?: number | null): boolean {
    return status === 'STALE' || status === 'UNAVAILABLE' || (staleCount ?? 0) > 0;
  }

  /** Before a scope is confirmed, only an unfiltered first page may open the WEB-1479 prospect view. */
  private canFallBack(query: PortfolioQuery): boolean {
    return this.scope() === null && query.offset === 0 && !this.hasFilters;
  }

  /**
   * The full WEB-1670 portfolio when the backend provides it, else the WEB-1669 overdue scope. Only an absent
   * endpoint moves to the next contract. If the portfolio endpoint disappears after a confirmed portfolio scope
   * (a backend rollback), the overdue scope is read again, but only when no portfolio-only filter is active, so
   * overdue rows never answer a search, executive, stage or inactivity query.
   */
  private load(query: PortfolioQuery, cause: string): Observable<LoadResult> {
    const scope = this.scope();
    const list = (request: PortfolioQuery, target: PortfolioScope) =>
      this.source.list(request, target).pipe(timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS));
    const main: Observable<PortfolioListResult> =
      scope === null
        ? list(query, 'portfolio').pipe(
            switchMap((result) => (result === 'unsupported' ? list(query, 'overdue') : of(result)))
          )
        : scope === 'portfolio' && !hasPortfolioOnlyFilters(query)
          ? list(query, scope).pipe(
              switchMap((result) => (result === 'unsupported' ? list(query, 'overdue') : of(result)))
            )
          : list(query, scope);
    const key = baselineKey(query);
    const counts: Observable<CategoryCounts | null | undefined> =
      scope === 'portfolio' && query.aging !== null && (cause === 'refresh' || this.categoryCounts()?.key !== key)
        ? list({ ...query, aging: null, offset: 0, limit: 1 }, 'portfolio').pipe(
            map((result) =>
              result && typeof result === 'object' && result.agingCounts
                ? { key, all: result.totalApplications, counts: result.agingCounts }
                : null
            ),
            catchError(() => of(null))
          )
        : of(undefined);
    return forkJoin([
      main,
      counts
    ]).pipe(
      map(
        ([
          result,
          categories
        ]): LoadResult => {
          if (result && typeof result === 'object') {
            const own =
              result.scope === 'portfolio' && query.aging === null && result.agingCounts
                ? { key, all: result.totalApplications, counts: result.agingCounts }
                : categories;
            return { state: 'ready', data: result, counts: own };
          }
          if (result === 'legacy' || result === 'unsupported') {
            return this.canFallBack(query) ? { state: 'legacy' } : { state: 'unavailable' };
          }
          return { state: 'invalid' };
        }
      ),
      catchError((error: unknown) => of({ state: this.failureState(error) }))
    );
  }

  private query(): PortfolioQuery {
    const { officeId, productId, customerProfile, executiveId, stage, aging } = this.filters.getRawValue();
    return {
      officeId: officeId === null ? null : Number(officeId),
      productId: productId === null ? null : Number(productId),
      customerProfile,
      search: this.search.value.trim(),
      executiveId: executiveId === null ? null : Number(executiveId),
      stage,
      aging,
      agingOrder: this.agingOrder(),
      offset: this.pageIndex * this.pageSize,
      limit: this.pageSize
    };
  }

  private failureState(error: unknown): 'forbidden' | 'unavailable' | 'validation' | 'busy' | 'offline' | 'error' {
    if (!(error instanceof HttpErrorResponse)) return 'error';
    if (error.status === 401 || error.status === 403) return 'forbidden';
    if (error.status === 400) return 'validation';
    if (error.status === 503) return 'busy';
    if (error.status === 0) return 'offline';
    return error.status === 404 || error.status === 501 ? 'unavailable' : 'error';
  }
}

/** Filters the WEB-1669 overdue scope cannot apply. */
function hasPortfolioOnlyFilters(query: PortfolioQuery): boolean {
  return !!query.search.trim() || query.executiveId !== null || query.stage !== null || query.aging !== null;
}

function baselineKey(query: PortfolioQuery): string {
  return JSON.stringify([
    query.search,
    query.officeId,
    query.productId,
    query.customerProfile,
    query.executiveId,
    query.stage
  ]);
}

/** The step that an unmet regulatory rule holds back, as the backend reports it. The nearest one comes first. */
function blockedStep(row: PortfolioApplication): string | null {
  return row.regulatory?.updatedBureau?.blocks ?? row.regulatory?.c0441?.blocks ?? null;
}

/** Recorded evidence only: traffic light, blocked, paused or Action Required stage, and recorded pending items. */
function attentionReasons(row: PortfolioApplication): AttentionReason[] {
  const reasons: AttentionReason[] = [];
  if (row.aging === 'ORANGE') reasons.push('atRisk');
  if (row.aging === 'RED') reasons.push('overdue');
  if (row.currentStageStatus === 'BLOCKED' || blockedStep(row)) reasons.push('blocked');
  if (row.paused) reasons.push('paused');
  if (
    row.crmStatus === 'ACTION_REQUIRED' ||
    (row.currentStage === 'FILE_INTEGRATION' && row.aging !== 'NOT_APPLICABLE')
  )
    reasons.push('actionRequired');
  if (row.pendingItems.length) reasons.push('pending');
  return reasons;
}

function hasMatchingDetail(row: PortfolioApplication | null, selected: PortfolioApplication | null): boolean {
  return (
    row?.key === selected?.key &&
    row?.currentStage === selected?.currentStage &&
    row?.currentStageStatus === selected?.currentStageStatus
  );
}
