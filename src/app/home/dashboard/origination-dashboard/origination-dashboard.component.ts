/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, DecimalPipe, NgClass, PercentPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  Injectable,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { Subject, TimeoutError, catchError, filter, map, merge, of, startWith, switchMap, tap, timeout } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { MifosxPaginatorIntl } from 'app/core/i18n/mifosx-paginator-intl';
import { LoansService } from 'app/loans/loans.service';
import { hasCreditOriginationBoardPermission } from 'app/loans/loans-view/credit-origination-status/credit-origination-status.guard';
import {
  CRM_SYNC_LABELS,
  CUSTOMER_PROFILE_LABELS,
  SCORE_OUTCOME_LABELS,
  stageLabel,
  stageStatusLabel,
  statusClass
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import {
  CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS,
  creditOriginationRefresh
} from 'app/loans/loans-view/credit-origination-status/credit-origination-refresh';
import {
  CREDIT_CUSTOMER_PROFILES,
  CreditCustomerProfile,
  isPositiveId
} from 'app/loans/models/credit-origination-board.model';
import {
  CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET,
  CREDIT_ORIGINATION_RED_STALLED_DAYS,
  CreditOriginationDashboard,
  CreditOriginationDashboardQuery,
  CreditOriginationStageDistribution,
  CreditOriginationStalledApplication,
  normalizeCreditOriginationDashboard,
  stalledApplicationAge
} from 'app/loans/models/credit-origination-dashboard.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';

export interface OriginationFilterOption {
  id: number;
  name: string;
}

export type OriginationDashboardError =
  'unauthorized' | 'forbidden' | 'unsupported' | 'validation' | 'network' | 'invalid' | 'generic';

type RequestCause = 'filter' | 'refresh' | 'page';

export const DASHBOARD_ERROR_LABELS: Record<OriginationDashboardError, string> = {
  unauthorized: extract('creditOrigination.dashboard.errors.unauthorized'),
  forbidden: extract('creditOrigination.dashboard.errors.forbidden'),
  unsupported: extract('creditOrigination.dashboard.errors.unsupported'),
  validation: extract('creditOrigination.dashboard.errors.validation'),
  network: extract('creditOrigination.dashboard.errors.network'),
  invalid: extract('creditOrigination.dashboard.errors.invalid'),
  generic: extract('creditOrigination.dashboard.errors.generic')
};

export function originationDashboardError(error: unknown): OriginationDashboardError {
  if (error instanceof TimeoutError) return 'network';
  const status = error instanceof HttpErrorResponse ? error.status : -1;
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  // A missing endpoint means an older plugin, never zero prospects.
  if (status === 404 || status === 405 || status === 501) return 'unsupported';
  if (status === 400) return 'validation';
  return status === 0 ? 'network' : 'generic';
}

/** On legacy servers the red prefix length is only known when the last red row is fetched. */
@Injectable()
class RedStalledPaginatorIntl extends MifosxPaginatorIntl {
  private readonly translate = inject(TranslateService);

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    const number = new Intl.NumberFormat(this.translate.currentLang || 'en-US');
    return length
      ? `${number.format(page * pageSize + 1)}–${number.format(Math.min(length, (page + 1) * pageSize))}`
      : number.format(0);
  };
}

@Component({
  selector: 'mifosx-origination-dashboard',
  standalone: true,
  providers: [{ provide: MatPaginatorIntl, useClass: RedStalledPaginatorIntl }],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    DecimalPipe,
    MatIcon,
    MatPaginator,
    MatProgressBar,
    MatProgressSpinner,
    MatTableModule,
    NgClass,
    PercentPipe
  ],
  templateUrl: './origination-dashboard.component.html',
  styleUrls: ['./origination-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OriginationDashboardComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly formBuilder = inject(FormBuilder);
  private readonly loansService = inject(LoansService);
  private readonly auth = inject(AuthenticationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly requests = new Subject<RequestCause>();
  private readonly route = inject(ActivatedRoute, { optional: true });

  /** True on its own page, which the side menu opens; false inside the dashboard tabs. */
  readonly standalonePage = this.route?.component === OriginationDashboardComponent;

  officeOptions: OriginationFilterOption[] = [];
  productOptions: OriginationFilterOption[] = [];

  /** Offices come from the authorized `/offices` resolver; the server still enforces the hierarchy. */
  @Input() set offices(value: { id: unknown; name: unknown }[] | null) {
    this.officeOptions = this.options(value);
  }

  @Input() set products(value: { id: unknown; name: unknown }[] | null) {
    this.productOptions = this.options(value);
  }

  readonly office = this.formBuilder.control<number | null>(null);
  readonly product = this.formBuilder.control<number | null>(null);
  readonly customerProfile = this.formBuilder.control<CreditCustomerProfile | null>({ value: null, disabled: true });
  readonly profileOptions = CREDIT_CUSTOMER_PROFILES;
  readonly profileLabels = CUSTOMER_PROFILE_LABELS;
  readonly scoreOutcomeLabels = SCORE_OUTCOME_LABELS;
  readonly syncLabels = CRM_SYNC_LABELS;
  readonly pageSizeOptions = [
    10,
    25,
    50
  ];
  readonly columns = [
    'application',
    'customer',
    'stage',
    'days',
    'staff',
    'status'
  ];
  readonly stageLabel = stageLabel;
  readonly stageStatusLabel = stageStatusLabel;
  readonly statusClass = statusClass;
  readonly errorLabels = DASHBOARD_ERROR_LABELS;

  canRead = false;
  canReadClient = false;
  data: CreditOriginationDashboard | null = null;
  loading = false;
  refreshing = false;
  error: OriginationDashboardError | null = null;
  /** The page whose rows are shown; it moves only when the rows of the requested page arrive. */
  pageIndex = 0;
  pageSize = 10;
  /** The paginator moved before its rows arrived, so the retained rows are hidden behind a loading state. */
  pageLoading = false;
  private requestedPageIndex = 0;
  private requestedPageSize = 10;
  readonly redStalledDays = CREDIT_ORIGINATION_RED_STALLED_DAYS;
  redStalledRows: CreditOriginationStalledApplication[] = [];
  maxApplications = 1;
  private redTableTotal = 0;

  ngOnInit(): void {
    this.canRead = this.hasPermission(hasCreditOriginationBoardPermission);
    this.canReadClient = this.hasPermission(
      (permissions) =>
        permissions.includes('ALL_FUNCTIONS') ||
        permissions.includes('ALL_FUNCTIONS_READ') ||
        permissions.includes('READ_CLIENT')
    );
    if (this.standalonePage) {
      const { offices, products } = this.route?.snapshot.data ?? {};
      this.offices = offices;
      this.products = products;
    }
    if (!this.canRead) return;

    merge(
      merge(this.office.valueChanges, this.product.valueChanges, this.customerProfile.valueChanges).pipe(
        map((): RequestCause => 'filter')
      ),
      this.requests,
      creditOriginationRefresh(this.document).pipe(
        filter(
          () =>
            !this.loading &&
            !this.refreshing &&
            this.error !== 'unauthorized' &&
            this.error !== 'forbidden' &&
            this.error !== 'unsupported'
        ),
        map((): RequestCause => 'refresh')
      )
    )
      .pipe(
        startWith<RequestCause>('filter'),
        tap((cause) => {
          if (cause === 'filter') {
            // KPIs, stages and the table must always describe the same filter context.
            this.pageIndex = 0;
            this.requestedPageIndex = 0;
            this.data = null;
            this.redTableTotal = 0;
          }
          this.loading = !this.data;
          this.refreshing = !!this.data;
          this.error = null;
          this.cdr.markForCheck();
        }),
        // switchMap drops any response that belongs to an earlier filter, page or refresh.
        switchMap(() => {
          const query = this.query();
          return this.loansService.getCreditOriginationDashboard(query).pipe(
            timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS),
            map((response) => normalizeCreditOriginationDashboard(response, query) ?? ('invalid' as const)),
            catchError((error: unknown) => of(originationDashboardError(error)))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (typeof result === 'string') {
          this.pageLoading = false;
          this.error = result;
          this.data = null;
          this.redTableTotal = 0;
        } else {
          const { totalFilteredRecords: total, pageItems } = result.stalledApplications;
          // While another page is requested, the retained rows keep their own page index.
          if (!pageItems.length && this.requestedPageIndex > 0 && this.offset >= total) {
            // The stalled set shrank under the current page: reload the last page that still exists.
            this.requestedPageIndex = Math.max(0, Math.ceil(total / this.requestedPageSize) - 1);
            this.requests.next('page');
            return;
          }
          // Rows are ordered by the same age they are filtered and labelled by, so red rows form a prefix.
          const redRows = pageItems.filter(
            (row) => (stalledApplicationAge(row, result.inactiveThresholdDays) ?? 0) > this.redStalledDays
          );
          if (pageItems.length && !redRows.length && this.requestedPageIndex > 0) {
            this.requestedPageIndex = 0;
            this.requests.next('page');
            return;
          }
          this.pageIndex = this.requestedPageIndex;
          this.pageSize = this.requestedPageSize;
          this.pageLoading = false;
          this.redStalledRows = redRows.slice(0, this.pageSize);
          // On older servers only the fetched red rows, including the lookahead, count toward pagination.
          this.redTableTotal =
            result.inactiveThresholdDays === this.redStalledDays
              ? total
              : Math.min(total, this.offset + redRows.length);
          this.data = result;
          if (result.inactiveThresholdDays != null) {
            this.customerProfile.enable({ emitEvent: false });
          } else {
            this.customerProfile.disable({ emitEvent: false });
          }
          this.maxApplications = Math.max(1, ...result.stages.map((stage) => stage.applicationCount));
        }
        this.loading = false;
        this.refreshing = false;
        this.cdr.markForCheck();
      });
  }

  refresh(): void {
    this.requests.next('refresh');
  }

  resetFilters(): void {
    this.office.setValue(null, { emitEvent: false });
    this.product.setValue(null, { emitEvent: false });
    this.customerProfile.setValue(null, { emitEvent: false });
    this.requests.next('filter');
  }

  changePage(event: PageEvent): void {
    // The paginator already shows the new range, which the retained rows do not match.
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.pageLoading = true;
    this.requestedPageIndex = event.pageIndex;
    this.requestedPageSize = event.pageSize;
    this.requests.next('page');
  }

  /** Pages whose offset the backend would reject are not offered. */
  get pageLength(): number {
    const total = this.redTableTotal;
    const lastPage = Math.floor(CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET / this.pageSize);
    return Math.min(total, (lastPage + 1) * this.pageSize);
  }

  get pageCapped(): boolean {
    return this.redTableTotal > this.pageLength;
  }

  get hasFilters(): boolean {
    return this.office.value !== null || this.product.value !== null || this.customerProfile.value !== null;
  }

  get progressRateAvailable(): boolean {
    const summary = this.data?.summary;
    return !!summary && summary.progressRate !== null && summary.progressRateAvailability !== 'UNDEFINED';
  }

  get hasSplitAging(): boolean {
    return (
      this.data?.stages.some((stage) => this.hasApplicableAging(stage) && this.hasSplitAgingCounts(stage)) ?? false
    );
  }

  get hasCombinedAging(): boolean {
    return (
      this.data?.stages.some((stage) => this.hasApplicableAging(stage) && !this.hasSplitAgingCounts(stage)) ?? false
    );
  }

  hasApplicableAging(stage: CreditOriginationStageDistribution): boolean {
    return stage.code !== 'RECOVERY';
  }

  hasSplitAgingCounts(stage: CreditOriginationStageDistribution): boolean {
    return (
      (stage.stalledOrangeApplicationCount ?? null) !== null && (stage.stalledRedApplicationCount ?? null) !== null
    );
  }

  barWidth(count: number): number {
    return (count / this.maxApplications) * 100;
  }

  onTimeApplications(stage: CreditOriginationStageDistribution): number {
    return this.hasApplicableAging(stage)
      ? Math.max(0, stage.applicationCount - stage.stalledApplicationCount - stage.unknownAgingApplicationCount)
      : 0;
  }

  optionName(options: OriginationFilterOption[], id: number | null): string | null {
    return options.find((option) => option.id === id)?.name ?? null;
  }

  /** Days without action on v1.3 servers, days in stage on older ones, matching the table description. */
  stalledAge(row: CreditOriginationStalledApplication): number | null {
    return stalledApplicationAge(row, this.data?.inactiveThresholdDays);
  }

  /** True when the shown response was scoped by a filter, so an empty population is a filter result. */
  get filteredResponse(): boolean {
    const data = this.data;
    return !!data && (data.officeId !== null || data.productId !== null || (data.customerProfile ?? null) !== null);
  }

  applicationRoute(row: CreditOriginationStalledApplication): (string | number)[] | null {
    if (row.clientId !== null && row.creditApplicationId !== null) {
      return [
        '/clients',
        row.clientId,
        'loans-accounts',
        row.creditApplicationId,
        'origination-status'
      ];
    }
    // A CRM application without a Fineract loan opens its own read-only board; its ID never forms a loan route.
    return row.creditApplicationId === null && row.applicationId ? [
          '/dashboard',
          'origination',
          'prospects',
          row.applicationId
        ] : null;
  }

  clientRoute(row: CreditOriginationStalledApplication): (string | number)[] | null {
    return this.canReadClient && row.clientId !== null ? [
          '/clients',
          row.clientId,
          'general'
        ] : null;
  }

  private get offset(): number {
    return this.requestedPageIndex * this.requestedPageSize;
  }

  private query(): CreditOriginationDashboardQuery {
    return {
      officeId: this.office.value,
      productId: this.product.value,
      ...(this.customerProfile.value ? { customerProfile: this.customerProfile.value } : {}),
      offset: Math.min(this.offset, CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET),
      // Look ahead one row so a page ending on the red boundary has no orange-only next page.
      limit: this.requestedPageSize + 1
    };
  }

  private options(value: { id: unknown; name: unknown }[] | null): OriginationFilterOption[] {
    return (Array.isArray(value) ? value : [])
      .filter((option) => isPositiveId(option?.id) && typeof option?.name === 'string')
      .map((option) => ({ id: option.id as number, name: option.name as string }));
  }

  private hasPermission(check: (permissions: string[]) => boolean): boolean {
    return !environment.productionModeEnableRBAC || check(this.auth.getCredentials()?.permissions ?? []);
  }
}
