/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgTemplateOutlet } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSortModule, Sort, SortDirection } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, catchError, debounceTime, map, of, startWith, switchMap, tap } from 'rxjs';
import { environment } from 'environments/environment';
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import {
  Investment,
  InvestmentLifecycle,
  InvestmentPage,
  InvestmentProductOption,
  InvestmentQuery,
  InvestmentSort
} from '../investment-contracting/investment-contracting.models';
import { InvestmentContractingService } from '../investment-contracting/investment-contracting.service';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { InvestmentType } from '../investment-product.models';
import { investmentError } from '../investment-product.service';
import { InvestmentManagementService } from './investment-management.service';
import { ServicingMoneyPipe, ServicingStatusComponent } from './investment-management.shared';
import { InvestmentPortfolioReportComponent } from './investment-portfolio-report.component';

interface PortfolioResult {
  page: InvestmentPage | null;
  loading: boolean;
  error: string;
}

/** Filters settle before the backend is asked again. */
export const PORTFOLIO_FILTER_DELAY = 300;
export const PORTFOLIO_STATUSES: InvestmentLifecycle[] = [
  'DRAFT',
  'PENDING_AUTHORIZATION',
  'ACTIVE',
  'MATURED',
  'CLOSED'
];

/** The customer's investments as the backend lists them; filtering, sorting and paging happen there. */
@Component({
  selector: 'mifosx-investment-portfolio',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    TranslateModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSortModule,
    MatTableModule,
    InvestmentCodePipe,
    ServicingMoneyPipe,
    ServicingStatusComponent,
    InvestmentPortfolioReportComponent
  ],
  templateUrl: './investment-portfolio.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss',
    './investment-portfolio.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentPortfolioComponent {
  private readonly api = inject(InvestmentManagementService);
  private readonly contracting = inject(InvestmentContractingService);
  private readonly route = inject(ActivatedRoute);

  readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 959px)')
      .pipe(map((result) => result.matches)),
    { initialValue: false }
  );
  readonly canRead = this.api.can('application');
  readonly canCreate = this.api.can('createApplication');
  readonly canReport =
    this.api.can('cancellationAudit') ||
    this.api.can('financialReconciliation') ||
    this.api.can('interestAudit') ||
    this.api.can('settlementAudit');
  readonly customer = signal<{ id: number; displayName: string } | null>(null);
  readonly routeError = signal('');
  readonly result = signal<PortfolioResult>({ page: null, loading: false, error: '' });
  /** Products among all of this customer's investments, whatever the current filters show. */
  readonly products = signal<InvestmentProductOption[]>([]);
  readonly reportId = signal<string | null>(null);
  readonly sort = signal<Sort>({ active: '', direction: '' });
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly statuses = PORTFOLIO_STATUSES;
  readonly columns = [
    'reference',
    'productName',
    'principal',
    'rate',
    'term',
    'openingDate',
    'maturityDate',
    'status',
    'mainAccount',
    'actions'
  ];
  /** The orders the backend offers, for the compact (card) layout. */
  readonly sortOptions: { column: InvestmentSort; label: string }[] = [
    { column: 'productName', label: 'labels.inputs.Product' },
    { column: 'openingDate', label: 'Investment.contracting.openingDate' },
    { column: 'maturityDate', label: 'Investment.management.fields.maturityDate' }
  ];

  readonly filters;
  private readonly filterValue;
  private readonly epoch = signal(0);

  readonly rows = computed(() => this.result().page?.pageItems ?? []);
  readonly total = computed(() => this.result().page?.totalFilteredRecords ?? 0);
  readonly filtered = computed(() => Object.values(this.filterValue()).some((value) => !!value));
  readonly rangeInvalid = computed(() => {
    const { from, through } = this.filterValue();
    return !!from && !!through && from > through;
  });
  readonly reportEntry = computed(() => this.rows().find((row) => row.applicationId === this.reportId()));
  private readonly request = computed(() => {
    const customer = this.customer();
    this.epoch();
    if (!customer || this.rangeInvalid()) return null;
    const { search, type, status, product, from, through } = this.filterValue();
    const { active, direction } = this.sort();
    const query: InvestmentQuery = {
      clientId: customer.id,
      search: search.trim(),
      investmentType: type || undefined,
      productId: product || undefined,
      status: status ? [status] : undefined,
      maturityFrom: from,
      maturityTo: through,
      orderBy: active && direction ? (active as InvestmentSort) : 'createdAtUtc',
      sortOrder: active && direction === 'asc' ? 'ASC' : 'DESC',
      offset: this.pageIndex() * this.pageSize(),
      limit: this.pageSize()
    };
    return query;
  });

  constructor() {
    const fb = inject(FormBuilder);
    this.filters = fb.group({
      search: fb.nonNullable.control(''),
      type: fb.nonNullable.control<InvestmentType | ''>(''),
      status: fb.nonNullable.control<InvestmentLifecycle | ''>(''),
      product: fb.nonNullable.control<number | ''>(''),
      from: fb.nonNullable.control(''),
      through: fb.nonNullable.control('')
    });
    this.filterValue = toSignal(
      this.filters.valueChanges.pipe(
        debounceTime(PORTFOLIO_FILTER_DELAY),
        map(() => this.filters.getRawValue()),
        tap(() => this.pageIndex.set(0))
      ),
      { initialValue: this.filters.getRawValue() }
    );
    this.route.data.pipe(takeUntilDestroyed()).subscribe(() => this.enter());
    // A newer request replaces the one in flight, so rows of an earlier customer or filter never appear.
    toObservable(this.request)
      .pipe(
        switchMap((query) => (query ? this.load(query) : of({ page: null, loading: false, error: '' }))),
        takeUntilDestroyed()
      )
      .subscribe((result) => this.result.set(result));
  }

  /** An application is completed in contracting; an opened investment is managed on its account page. */
  target(row: Investment): (string | number)[] {
    const unopened = row.lifecycle === 'DRAFT' || row.lifecycle === 'PENDING_AUTHORIZATION';
    return [
      '/clients',
      row.clientId,
      unopened ? 'investment-contracting' : 'investments',
      row.applicationId
    ];
  }

  actionLabel(row: Investment): string {
    if (row.lifecycle === 'DRAFT') return 'Investment.contracting.resume';
    return row.lifecycle === 'PENDING_AUTHORIZATION'
      ? 'Investment.contracting.review'
      : 'Investment.management.portfolio.open';
  }

  onSort(sort: Sort): void {
    this.sort.set(sort);
    this.pageIndex.set(0);
  }

  /** Card-layout sort controls: choosing a column keeps the current direction, ascending by default. */
  compactSort(active: string, direction: SortDirection): void {
    this.onSort({ active, direction: active ? direction || 'asc' : '' });
  }

  onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
  }

  refresh(): void {
    this.epoch.update((epoch) => epoch + 1);
  }

  private load(query: InvestmentQuery): Observable<PortfolioResult> {
    return this.contracting.list(query).pipe(
      tap((page) => {
        this.products.set(page.products ?? []);
        // The last page emptied while it was open: go back to one that exists.
        if (!page.pageItems.length && page.totalFilteredRecords)
          this.pageIndex.set(Math.ceil(page.totalFilteredRecords / this.pageSize()) - 1);
      }),
      map((page): PortfolioResult => ({ page, loading: false, error: '' })),
      catchError((error) => of({ page: null, loading: false, error: investmentError(error) })),
      startWith({ page: this.sameCustomer(query) ? this.result().page : null, loading: true, error: '' })
    );
  }

  private sameCustomer(query: InvestmentQuery): boolean {
    return this.rows().every((row) => row.clientId === query.clientId);
  }

  private enter(): void {
    const snapshot = this.route.snapshot;
    const id = Number(snapshot.paramMap.get('clientId'));
    const client = snapshot.data['clientViewData'];
    this.customer.set(null);
    this.products.set([]);
    this.routeError.set('');
    this.reportId.set(null);
    this.pageIndex.set(0);
    if (!positiveId(id) || client?.id !== id) {
      this.routeError.set('Investment.simulator.customerUnverified');
      return;
    }
    if (!this.canRead) {
      this.routeError.set('Investment.forbidden');
      return;
    }
    this.customer.set({
      id,
      displayName: environment.complianceHideClientData ? '' : (client.displayName ?? '')
    });
  }
}
