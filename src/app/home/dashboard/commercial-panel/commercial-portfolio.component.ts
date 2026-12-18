/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, Input, OnInit, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { _ as extract } from '@ngx-translate/core';
import {
  Subject,
  catchError,
  filter,
  fromEvent,
  interval,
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
import { stageStatusLabel } from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import { COMMERCIAL_STAGES } from './commercial-pipeline.model';
import { COMMERCIAL_PORTFOLIO_SOURCE } from './commercial-portfolio-source';
import {
  CommercialPortfolio,
  CommercialStageCode,
  PortfolioAging,
  PortfolioApplication,
  PortfolioDetail,
  PortfolioFilterOption,
  PortfolioQuery,
  SCORE_BUCKETS,
  portfolioAging
} from './commercial-portfolio.model';

type RequestState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unavailable';

const REQUEST_TIMEOUT_MS = 25000;

@Component({
  selector: 'mifosx-commercial-portfolio',
  standalone: true,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatPaginator,
    MatProgressBar,
    MatTableModule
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
  private portfolioConfirmed = false;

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
  readonly fullPortfolio = this.source.scope === 'portfolio';
  readonly listLabel = this.fullPortfolio
    ? extract('commercialPortfolio.applications')
    : extract('commercialPortfolio.overdueList');
  readonly agingOptions: PortfolioAging[] = [
    'attention',
    'atRisk',
    'overdue',
    'recent',
    'unknown'
  ];
  readonly executives = signal<PortfolioFilterOption[]>([]);
  readonly agingOrder = signal<PortfolioQuery['agingOrder']>('DESC');
  readonly profiles = CREDIT_CUSTOMER_PROFILES;
  readonly stages = COMMERCIAL_STAGES;
  readonly columns = [
    'application',
    'progress',
    'inactivity',
    'crm',
    'score',
    'responsible'
  ];
  readonly buckets = SCORE_BUCKETS;
  readonly statusLabel = stageStatusLabel;

  readonly data = signal<CommercialPortfolio | null>(null);
  readonly state = signal<RequestState>('loading');
  readonly selected = signal<PortfolioApplication | null>(null);
  readonly detail = signal<PortfolioDetail | null>(null);
  readonly detailState = signal<RequestState>('unavailable');
  pageIndex = 0;
  pageSize = 10;

  ngOnInit(): void {
    this.selection
      .pipe(
        switchMap((row) => {
          if (!row) return of(null);
          this.detailState.set('loading');
          return this.source.detail(row).pipe(
            timeout(REQUEST_TIMEOUT_MS),
            map((detail) => {
              this.detailState.set(detail ? 'ready' : 'error');
              return detail;
            }),
            catchError((error: unknown) => {
              const state = this.failureState(error);
              this.detailState.set(state);
              if (state === 'error' && this.detail()) return of(this.detail());
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((detail) => this.detail.set(detail));

    const background = merge(interval(60000), fromEvent(this.document, 'visibilitychange')).pipe(
      filter(() => !this.document.hidden)
    );
    merge(
      this.filters.valueChanges.pipe(map(() => 'filters')),
      this.search.valueChanges.pipe(map(() => 'search')),
      this.pageChanges.pipe(map(() => 'page')),
      merge(this.reload, background).pipe(
        filter(() => this.state() !== 'loading' && this.state() !== 'forbidden'),
        map(() => 'refresh')
      )
    )
      .pipe(
        startWith('filters'),
        switchMap((cause) => {
          if (cause === 'filters' || cause === 'search') this.pageIndex = 0;
          if (cause !== 'refresh') {
            this.data.set(null);
            this.select(null);
          }
          this.state.set('loading');
          const query = this.query();
          const request =
            cause === 'search' ? timer(300).pipe(switchMap(() => this.source.list(query))) : this.source.list(query);
          return request.pipe(
            timeout(REQUEST_TIMEOUT_MS),
            map((data) => {
              if (data === 'legacy' && this.canFallBack(query)) return { state: 'legacy' } as const;
              return data && data !== 'legacy' ? ({ state: 'ready', data } as const) : ({ state: 'error' } as const);
            }),
            catchError((error: unknown) => {
              if (
                this.canFallBack(query) &&
                error instanceof HttpErrorResponse &&
                (error.status === 404 || error.status === 501)
              )
                return of({ state: 'legacy' } as const);
              return of({ state: this.failureState(error) } as const);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (result.state === 'legacy') {
          if (this.allowLegacy) this.legacy.emit();
          else this.state.set('unavailable');
          return;
        }
        if ('data' in result) {
          const data = result.data;
          this.portfolioConfirmed = true;
          if (this.pageIndex > 0 && this.pageIndex * this.pageSize >= data.total) {
            this.pageIndex = Math.max(0, Math.ceil(data.total / this.pageSize) - 1);
            this.pageChanges.next();
            return;
          }
          this.data.set(data);
          this.executives.set(data.executives);
          const selected = this.selected();
          const row = data.rows.find((item) => item.key === selected?.key) ?? data.rows[0] ?? null;
          if (!hasMatchingDetail(row, selected) || this.detailState() !== 'loading') this.select(row);
          else this.selected.set(row);
        } else if (result.state === 'forbidden') {
          this.data.set(null);
          this.select(null);
        }
        this.state.set(result.state);
      });
  }

  get hasFilters(): boolean {
    return !!this.search.value.trim() || Object.values(this.filters.getRawValue()).some((value) => value !== null);
  }

  get pageLength(): number {
    if (this.fullPortfolio) return this.data()?.total ?? 0;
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

  toggleAgingOrder(): void {
    this.agingOrder.update((order) => (order === 'DESC' ? 'ASC' : 'DESC'));
    this.pageIndex = 0;
    this.pageChanges.next();
  }

  aging(row: PortfolioApplication): PortfolioAging {
    return portfolioAging(row);
  }

  agingLabel(aging: PortfolioAging): string {
    switch (aging) {
      case 'attention':
        return extract('commercialPortfolio.agingAttention');
      case 'atRisk':
        return extract('commercialPipeline.atRisk');
      case 'overdue':
        return extract('commercialPipeline.overdue');
      case 'recent':
        return extract('commercialPortfolio.agingRecent');
      case 'unknown':
        return extract('commercialPipeline.durationUnknown');
    }
  }

  select(row: PortfolioApplication | null): void {
    if (!row || !hasMatchingDetail(row, this.selected())) this.detail.set(null);
    this.selected.set(row);
    this.selection.next(row);
  }

  phaseStatus(row: PortfolioApplication, code: CommercialStageCode): string | null {
    if (row.key === this.selected()?.key) {
      const status = this.detail()?.stages.find((stage) => stage.code === code)?.status;
      if (status) return status;
    }
    return row.progress?.[code] ?? (row.currentStage === code ? row.currentStageStatus : null);
  }

  private get canReadClient(): boolean {
    const permissions = this.auth.getCredentials()?.permissions ?? [];
    return !environment.productionModeEnableRBAC || [
        'READ_CLIENT',
        'ALL_FUNCTIONS',
        'ALL_FUNCTIONS_READ'
      ].some((permission) => permissions.includes(permission));
  }

  applicationRoute(row: PortfolioApplication): (string | number)[] | null {
    if (!this.canReadClient || !row.clientId || !row.creditApplicationId) return null;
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

  private canFallBack(query: PortfolioQuery): boolean {
    return !this.fullPortfolio && !this.portfolioConfirmed && query.offset === 0 && !this.hasFilters;
  }

  private query(): PortfolioQuery {
    const { officeId, productId, customerProfile, executiveId, stage, aging } = this.filters.getRawValue();
    return {
      officeId: officeId === null ? null : Number(officeId),
      productId: productId === null ? null : Number(productId),
      customerProfile,
      search: this.search.value.trim(),
      executiveId,
      stage,
      aging,
      agingOrder: this.agingOrder(),
      offset: this.pageIndex * this.pageSize,
      limit: this.pageSize
    };
  }

  private failureState(error: unknown): 'forbidden' | 'unavailable' | 'error' {
    if (!(error instanceof HttpErrorResponse)) return 'error';
    if (error.status === 401 || error.status === 403) return 'forbidden';
    return error.status === 404 || error.status === 501 ? 'unavailable' : 'error';
  }
}

function hasMatchingDetail(row: PortfolioApplication | null, selected: PortfolioApplication | null): boolean {
  return (
    row?.key === selected?.key &&
    row?.currentStage === selected?.currentStage &&
    row?.currentStageStatus === selected?.currentStageStatus
  );
}
