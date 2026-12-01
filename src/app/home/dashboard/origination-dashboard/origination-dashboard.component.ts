/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe, NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { _ as extract } from '@ngx-translate/core';
import { Subject, TimeoutError, catchError, map, merge, of, startWith, switchMap, tap, timeout } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { hasCreditOriginationBoardPermission } from 'app/loans/loans-view/credit-origination-status/credit-origination-status.guard';
import {
  stageLabel,
  stageStatusLabel,
  statusClass
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { isPositiveId } from 'app/loans/models/credit-origination-board.model';
import {
  CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET,
  CreditOriginationDashboard,
  CreditOriginationDashboardQuery,
  CreditOriginationStalledApplication,
  normalizeCreditOriginationDashboard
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

@Component({
  selector: 'mifosx-origination-dashboard',
  standalone: true,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DecimalPipe,
    MatIcon,
    MatPaginator,
    MatProgressBar,
    MatProgressSpinner,
    MatTableModule,
    NgClass
  ],
  templateUrl: './origination-dashboard.component.html',
  styleUrls: ['./origination-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OriginationDashboardComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder);
  private readonly loansService = inject(LoansService);
  private readonly auth = inject(AuthenticationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly requests = new Subject<RequestCause>();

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
  pageIndex = 0;
  pageSize = 10;
  maxProspects = 1;

  ngOnInit(): void {
    this.canRead = this.hasPermission(hasCreditOriginationBoardPermission);
    this.canReadClient = this.hasPermission(
      (permissions) =>
        permissions.includes('ALL_FUNCTIONS') ||
        permissions.includes('ALL_FUNCTIONS_READ') ||
        permissions.includes('READ_CLIENT')
    );
    if (!this.canRead) return;

    merge(
      merge(this.office.valueChanges, this.product.valueChanges).pipe(map((): RequestCause => 'filter')),
      this.requests
    )
      .pipe(
        startWith<RequestCause>('filter'),
        tap((cause) => {
          if (cause === 'filter') {
            // KPIs, stages and the table must always describe the same filter context.
            this.pageIndex = 0;
            this.data = null;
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
            timeout(30000),
            map((response) => normalizeCreditOriginationDashboard(response, query) ?? ('invalid' as const)),
            catchError((error: unknown) => of(originationDashboardError(error)))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (typeof result === 'string') {
          this.error = result;
          this.data = null;
        } else {
          const total = result.stalledApplications.totalFilteredRecords;
          if (!result.stalledApplications.pageItems.length && this.pageIndex > 0 && this.offset >= total) {
            // The stalled set shrank under the current page: reload the last page that still exists.
            this.pageIndex = Math.max(0, Math.ceil(total / this.pageSize) - 1);
            this.requests.next('page');
            return;
          }
          this.data = result;
          this.maxProspects = Math.max(1, ...result.stages.map((stage) => stage.prospectCount));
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
    this.requests.next('filter');
  }

  changePage(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.requests.next('page');
  }

  /** Pages whose offset the backend would reject are not offered. */
  get pageLength(): number {
    const total = this.data?.stalledApplications.totalFilteredRecords ?? 0;
    const lastPage = Math.floor(CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET / this.pageSize);
    return Math.min(total, (lastPage + 1) * this.pageSize);
  }

  get pageCapped(): boolean {
    return (this.data?.stalledApplications.totalFilteredRecords ?? 0) > this.pageLength;
  }

  get hasFilters(): boolean {
    return this.office.value !== null || this.product.value !== null;
  }

  get progressRateAvailable(): boolean {
    const summary = this.data?.summary;
    return !!summary && summary.progressRate !== null && summary.progressRateAvailability !== 'UNDEFINED';
  }

  barWidth(count: number): number {
    return Math.round((count / this.maxProspects) * 100);
  }

  optionName(options: OriginationFilterOption[], id: number | null): string | null {
    return options.find((option) => option.id === id)?.name ?? null;
  }

  applicationRoute(row: CreditOriginationStalledApplication): (string | number)[] {
    return [
      '/clients',
      row.clientId,
      'loans-accounts',
      row.creditApplicationId,
      'origination-status'
    ];
  }

  clientRoute(row: CreditOriginationStalledApplication): (string | number)[] | null {
    return this.canReadClient ? [
          '/clients',
          row.clientId,
          'general'
        ] : null;
  }

  private get offset(): number {
    return this.pageIndex * this.pageSize;
  }

  private query(): CreditOriginationDashboardQuery {
    return {
      officeId: this.office.value,
      productId: this.product.value,
      offset: Math.min(this.offset, CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET),
      limit: this.pageSize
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
