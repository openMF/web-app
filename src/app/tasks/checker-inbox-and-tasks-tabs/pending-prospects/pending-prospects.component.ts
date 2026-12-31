/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { of, Subscription, switchMap, timeout, TimeoutError } from 'rxjs';
import { _ as extract } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { Router } from '@angular/router';

/** Angular Material Imports */
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatSort, MatSortHeader, Sort } from '@angular/material/sort';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  InvalidPendingProspectsResponse,
  PendingProspect,
  PendingProspectsSearchParams,
  TasksService
} from '../../tasks.service';

import { resolveProspectProgress } from './pending-prospects-progress';

interface RegistrationStatusOption {
  value: string;
  labelKey: string;
}

// Exact values from Savings Plugin ProspectRegistrationStatus; no catalog endpoint is exposed.
const REGISTRATION_STATUS_OPTIONS: RegistrationStatusOption[] = [
  { value: 'PENDING', labelKey: 'labels.inputs.Pending' },
  { value: 'IN_PROGRESS', labelKey: 'labels.inputs.In Progress' },
  { value: 'SUBMITTED', labelKey: 'labels.inputs.Submitted' },
  { value: 'COMPLETED', labelKey: 'labels.inputs.Completed' },
  { value: 'REJECTED', labelKey: 'labels.inputs.Rejected' },
  { value: 'WITHDRAWN', labelKey: 'labels.inputs.Withdrawn' }
];

const SORT_FIELDS = new Set([
  'displayName',
  'externalRef',
  'registrationStatus',
  'currentStage',
  'lastCompletedStage',
  'stoppedAtStage',
  'pendingCreditCount',
  'createdAt',
  'lastUpdatedAt'
]);

const STAGE_LABELS: Readonly<Record<string, string>> = {
  COMMERCIAL_REGISTRATION: extract('labels.inputs.Commercial Registration'),
  KYC_LEVEL_1: extract('labels.inputs.KYC Level 1'),
  KYC_LEVEL_2: extract('labels.inputs.KYC Level 2'),
  KYC_LEVEL_3: extract('labels.inputs.KYC Level 3'),
  COMPLIANCE: extract('labels.inputs.Compliance'),
  ACTIVATION: extract('labels.inputs.Activation')
};

@Component({
  selector: 'mifosx-pending-prospects',
  templateUrl: './pending-prospects.component.html',
  styleUrls: ['./pending-prospects.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    MatSort,
    MatSortHeader,
    MatIcon
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PendingProspectsComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private authenticationService = inject(AuthenticationService);
  private searchSubscription?: Subscription;
  private appliedFilters: PendingProspectsSearchParams = {};
  private tasksService = inject(TasksService);
  private dateUtils = inject(Dates);
  private router = inject(Router);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  pendingProspectsForm = this.formBuilder.group({
    createdFrom: this.formBuilder.control<Date | null>(null),
    createdTo: this.formBuilder.control<Date | null>(null),
    registrationStatus: this.formBuilder.nonNullable.control('')
  });

  prospects: PendingProspect[] = [];
  displayedColumns: string[] = [
    'displayName',
    'externalRef',
    'registrationStatus',
    'currentStage',
    'lastCompletedStage',
    'stoppedAtStage',
    'pendingCreditCount',
    'createdAt',
    'lastUpdatedAt'
  ];
  registrationStatusOptions = REGISTRATION_STATUS_OPTIONS;

  pageSize = 10;
  pageIndex = 0;
  totalFilteredRecords: number | null = null;
  orderBy = 'lastUpdatedAt';
  sortOrder = 'DESC';
  loading = false;
  loadError = '';
  canRetry = false;
  filterError = '';

  ngOnInit(): void {
    this.loadPendingProspects();
  }

  applyFilters(): void {
    if (!this.validateFilters()) {
      return;
    }
    this.appliedFilters = this.buildFilters();
    this.resetPage();
    this.loadPendingProspects();
  }

  clearFilters(): void {
    this.pendingProspectsForm.reset();
    this.appliedFilters = {};
    this.filterError = '';
    this.resetPage();
    this.loadPendingProspects();
  }

  changePaging(event: PageEvent): void {
    this.pageSize = event.pageSize;
    this.pageIndex = event.pageIndex;
    this.loadPendingProspects();
  }

  sortData(sort: Sort): void {
    const useSelectedSort = !!sort.direction && SORT_FIELDS.has(sort.active);
    this.orderBy = useSelectedSort ? sort.active : 'lastUpdatedAt';
    this.sortOrder = useSelectedSort && sort.direction === 'asc' ? 'ASC' : 'DESC';
    this.resetPage();
    this.loadPendingProspects();
  }

  viewClient(prospect: PendingProspect): void {
    if (this.hasClientLink(prospect)) {
      this.router.navigate([
        '/clients',
        prospect.clientId,
        'general'
      ]);
    }
  }

  hasClientLink(prospect: PendingProspect): boolean {
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return (
      !!prospect.clientId &&
      (!environment.productionModeEnableRBAC ||
        permissions.some((permission) => [
            'ALL_FUNCTIONS',
            'ALL_FUNCTIONS_READ',
            'READ_CLIENT'
          ].includes(permission)))
    );
  }

  registrationStatusLabel(status?: string | null): string {
    const normalized = `${status || ''}`.trim().toUpperCase();
    const option = this.registrationStatusOptions.find((statusOption) => statusOption.value === normalized);
    return option?.labelKey || this.readableCode(status) || extract('pendingProspects.statusUnavailable');
  }

  stageLabel(stage?: string | null): string {
    return this.stageTranslation(stage) || extract('pendingProspects.stageUnavailable');
  }

  progress(prospect: PendingProspect) {
    return resolveProspectProgress(prospect);
  }

  pendingStepLabel(prospect: PendingProspect): string {
    return this.stageTranslation(this.progress(prospect).pendingStep) || extract('pendingProspects.stepUnavailable');
  }

  registrationDate(prospect: PendingProspect): string | number[] | null | undefined {
    // Search is over UTC technical creation dates. Keep the displayed date in that same calendar.
    return typeof prospect.createdAt === 'string' ? prospect.createdAt.slice(0, 10) : prospect.createdAt;
  }

  pendingCreditCount(prospect: PendingProspect): number | string {
    return prospect.pendingCreditCount ?? '—';
  }

  loadPendingProspects(): void {
    this.searchSubscription?.unsubscribe();
    this.prospects = [];
    this.totalFilteredRecords = null;
    this.loading = true;
    this.loadError = '';
    this.canRetry = false;

    const params = this.buildSearchParams();
    this.searchSubscription = this.tasksService
      .getPendingProspectsPage(params)
      .pipe(
        switchMap((page) => {
          if (params.offset === 0 || page.pageItems.length > 0) {
            return of(page);
          }
          // The selected page disappeared. A first-page read cannot repeat this recovery.
          this.resetPage();
          return page.totalFilteredRecords === 0
            ? of(page)
            : this.tasksService.getPendingProspectsPage({ ...params, offset: 0 });
        }),
        timeout({ first: 30000 }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (page) => {
          this.prospects = page.pageItems;
          this.totalFilteredRecords = page.totalFilteredRecords;
          this.loading = false;
          this.changeDetectorRef.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          const status = error?.status;
          this.canRetry = status !== 401 && status !== 403 && status !== 400;
          this.loadError = this.loadErrorLabel(error, status);
          this.changeDetectorRef.markForCheck();
        }
      });
  }

  private loadErrorLabel(error: unknown, status?: number): string {
    if (error instanceof TimeoutError || status === 408 || status === 504) {
      return extract('pendingProspects.timeout');
    }
    if (error instanceof InvalidPendingProspectsResponse || (status >= 200 && status < 300)) {
      return extract('pendingProspects.invalidResponse');
    }
    switch (status) {
      case 401:
      case 403:
        return extract('pendingProspects.permissionDenied');
      case 400:
        return extract('pendingProspects.invalidFilters');
      case 404:
      case 405:
      case 501:
      case 503:
        return extract('pendingProspects.endpointUnavailable');
      case 0:
        return extract('pendingProspects.networkError');
      default:
        return extract('labels.text.Unable to load pending prospects');
    }
  }

  private buildFilters(): PendingProspectsSearchParams {
    const formValue = this.pendingProspectsForm.getRawValue();
    return {
      createdFrom: this.formatApiDate(formValue.createdFrom),
      createdTo: this.formatApiDate(formValue.createdTo),
      registrationStatus: formValue.registrationStatus || undefined
    };
  }

  private buildSearchParams(): PendingProspectsSearchParams & { offset: number } {
    return {
      ...this.appliedFilters,
      offset: this.pageIndex * this.pageSize,
      limit: this.pageSize,
      orderBy: this.orderBy,
      sortOrder: this.sortOrder
    };
  }

  private validateFilters(): boolean {
    const { createdFrom, createdTo, registrationStatus } = this.pendingProspectsForm.getRawValue();
    this.filterError = '';
    const invalidDate = (value: Date | null) =>
      value !== null && (!(value instanceof Date) || !Number.isFinite(value.getTime()));
    if (this.pendingProspectsForm.invalid || invalidDate(createdFrom) || invalidDate(createdTo)) {
      this.filterError = extract('pendingProspects.invalidDate');
    } else if (
      registrationStatus &&
      !this.registrationStatusOptions.some((option) => option.value === registrationStatus)
    ) {
      this.filterError = extract('pendingProspects.invalidFilters');
    } else if (createdFrom && createdTo && this.dateUtils.isAfter(createdFrom, createdTo)) {
      this.filterError = 'labels.text.From Date cannot be after To Date';
    }
    this.changeDetectorRef.markForCheck();
    return !this.filterError;
  }

  private formatApiDate(date: Date | null): string | undefined {
    // Local calendar selection -> ASCII yyyy-MM-dd, without UTC conversion or localized digits.
    return date
      ? `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      : undefined;
  }

  private resetPage(): void {
    this.pageIndex = 0;
  }

  private stageTranslation(stage?: string | null): string {
    const code = stage?.trim().toUpperCase();
    return Object.hasOwn(STAGE_LABELS, code) ? STAGE_LABELS[code] : this.readableCode(stage);
  }

  private readableCode(value?: string | null): string {
    const rawValue = `${value || ''}`.trim();
    if (!rawValue || rawValue.toUpperCase() === 'UNKNOWN') {
      return '';
    }

    return rawValue
      .toLowerCase()
      .split(/[_\s-]+/)
      .filter((part) => !!part)
      .map((part) => (part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
      .join(' ');
  }
}
