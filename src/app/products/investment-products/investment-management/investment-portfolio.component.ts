/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgTemplateOutlet } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { Observable, Subject, catchError, forkJoin, from, map, mergeMap, of, switchMap, takeUntil } from 'rxjs';
import { environment } from 'environments/environment';
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import { compareDecimal } from '../investment-json';
import { InvestmentProductService, investmentError } from '../investment-product.service';
import { Decimal, InvestmentType } from '../investment-product.models';
import { InvestmentApplication } from '../investment-contracting/investment-contracting.models';
import { isSimulationId } from '../investment-simulator/investment-simulator-validation';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { errorKey } from './investment-account.state';
import { RenewalAssessment, ServicingAccount } from './investment-management.models';
import { InvestmentManagementService, NativeDepositSummary } from './investment-management.service';
import {
  ServicingCodePipe,
  ServicingMoneyPipe,
  ServicingStatusComponent,
  nativeStatusCode
} from './investment-management.shared';
import { InvestmentPortfolioReportComponent } from './investment-portfolio-report.component';
import { InvestmentReferenceStore } from './investment-reference.store';

export interface PortfolioEntry {
  applicationId: string;
  state: 'loading' | 'ready' | 'error';
  error: string;
  application: InvestmentApplication | null;
  /** Rate selected from the application's published rate version (BE-06 readiness); null when unavailable. */
  rate: Decimal | null;
  nativeAccount: ServicingAccount | null;
  renewal: RenewalAssessment | null;
  evidenceError: string;
}

export type PortfolioSort =
  'reference' | 'product' | 'type' | 'principal' | 'rate' | 'term' | 'maturity' | 'applicationStatus' | 'nativeStatus';

/** Native status for display; only an application without a linked account ID reads NOT_LINKED. */
export function nativeStatus(entry: PortfolioEntry): string {
  return nativeStatusCode(
    entry.nativeAccount?.status ?? entry.application?.nativeAccountStatus,
    entry.nativeAccount?.id,
    entry.application?.nativeFixedDepositAccountId
  );
}

function safeCompareDecimal(a: string | null | undefined, b: string | null | undefined): number {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
  try {
    return compareDecimal(a, b);
  } catch {
    return 0;
  }
}

/** Sorting never converts amounts or rates to binary floating point. */
export function comparePortfolio(
  a: PortfolioEntry,
  b: PortfolioEntry,
  column: PortfolioSort,
  products: Map<number, string>
) {
  const text = (value: string | null | undefined) => value ?? '';
  const app = (entry: PortfolioEntry) => entry.application;
  switch (column) {
    case 'principal':
      return safeCompareDecimal(app(a)?.request.investmentAmount, app(b)?.request.investmentAmount);
    case 'rate':
      return safeCompareDecimal(a.rate, b.rate);
    case 'term':
      return (
        (app(a)?.request.termDays ?? Number.MAX_SAFE_INTEGER) - (app(b)?.request.termDays ?? Number.MAX_SAFE_INTEGER)
      );
    case 'maturity':
      return text(a.nativeAccount?.maturityDate || '9999').localeCompare(text(b.nativeAccount?.maturityDate || '9999'));
    case 'product':
      return text(products.get(app(a)?.request.productId ?? 0)).localeCompare(
        text(products.get(app(b)?.request.productId ?? 0))
      );
    case 'type':
      return text(app(a)?.investmentType).localeCompare(text(app(b)?.investmentType));
    case 'applicationStatus':
      return text(app(a)?.applicationStatus).localeCompare(text(app(b)?.applicationStatus));
    case 'nativeStatus':
      return nativeStatus(a).localeCompare(nativeStatus(b));
    default:
      return a.applicationId.localeCompare(b.applicationId);
  }
}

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
    ServicingCodePipe,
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
  private readonly products = inject(InvestmentProductService);
  private readonly references = inject(InvestmentReferenceStore);
  private readonly route = inject(ActivatedRoute);
  private readonly scopeEnded = new Subject<void>();

  readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 959px)')
      .pipe(map((result) => result.matches)),
    { initialValue: false }
  );
  readonly nativeStatusOf = nativeStatus;
  readonly canRead = this.api.can('application');
  readonly canCreate = this.api.can('createApplication');
  readonly customer = signal<{ id: number; displayName: string } | null>(null);
  readonly routeError = signal('');
  readonly entries = signal<PortfolioEntry[]>([]);
  readonly reportId = signal<string | null>(null);
  readonly reportEntry = computed(() =>
    this.filtered().find((entry) => entry.state === 'ready' && entry.applicationId === this.reportId())
  );
  readonly canReport =
    this.api.can('cancellationAudit') ||
    this.api.can('financialReconciliation') ||
    this.api.can('interestAudit') ||
    this.api.can('settlementAudit');
  readonly productNames = signal(new Map<number, string>());
  readonly nativeDeposits = signal<NativeDepositSummary[] | null>(null);
  readonly trackError = signal('');
  readonly trackMessage = signal('');
  readonly sort = signal<Sort>({ active: '', direction: '' });
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly columns = [
    'reference',
    'product',
    'type',
    'principal',
    'rate',
    'term',
    'maturity',
    'applicationStatus',
    'fundingStatus',
    'nativeStatus',
    'renewal',
    'actions'
  ];
  /** Sortable columns offered by the compact (card) layout, labelled like the table headers. */
  readonly sortOptions: { column: PortfolioSort; label: string }[] = [
    { column: 'reference', label: 'Investment.management.columns.reference' },
    { column: 'product', label: 'labels.inputs.Product' },
    { column: 'type', label: 'Investment.type' },
    { column: 'principal', label: 'Investment.management.fields.principal' },
    { column: 'rate', label: 'Investment.management.fields.contractualRate' },
    { column: 'term', label: 'Investment.management.fields.term' },
    { column: 'maturity', label: 'Investment.management.fields.maturityDate' },
    { column: 'applicationStatus', label: 'Investment.management.fields.applicationStatus' },
    { column: 'nativeStatus', label: 'Investment.management.fields.nativeStatus' }
  ];

  readonly filters;
  readonly referenceInput;
  /** Hosts the reference control so submitting (button or Enter) goes through ngSubmit, never a native submit. */
  readonly trackForm;
  private readonly filterValue;

  readonly loading = computed(() => this.entries().some((entry) => entry.state === 'loading'));
  readonly reportProducts = computed(() => [
    ...new Set(this.entries().flatMap((entry) => (entry.application ? [entry.application.request.productId] : [])))
  ]);
  readonly statuses = computed(() => [
    ...new Set(
      this.entries()
        .filter((entry) => entry.application)
        .flatMap((entry) => [
          entry.application!.applicationStatus,
          nativeStatus(entry)
        ])
    )
  ]);
  readonly filtered = computed(() => {
    const { search, type, status, product, from, through } = this.filterValue();
    const query = (search ?? '').trim().toLowerCase();
    const names = this.productNames();
    const rows = this.entries().filter((entry) => {
      const application = entry.application;
      const maturity = entry.nativeAccount?.maturityDate;
      if (product && application?.request.productId !== product) return false;
      if ((from || through) && (!maturity || (from && maturity < from) || (through && maturity > through)))
        return false;
      if (type && application?.investmentType !== type) return false;
      if (status && application?.applicationStatus !== status && nativeStatus(entry) !== status) return false;
      if (!query) return true;
      return [
        entry.applicationId,
        application?.investmentType,
        application?.currencyCode,
        application?.request.investmentAmount,
        application?.applicationStatus,
        nativeStatus(entry),
        names.get(application?.request.productId ?? 0),
        entry.nativeAccount?.id?.toString()
      ].some((value) => value?.toLowerCase().includes(query));
    });
    const { active, direction } = this.sort();
    if (!active || !direction) return rows;
    const factor = direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => factor * comparePortfolio(a, b, active as PortfolioSort, names));
  });
  readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });
  /** Native fixed deposits not linked to a verified investment application; they are never classified here. */
  readonly unclassifiedDeposits = computed(() => {
    const deposits = this.nativeDeposits();
    if (!deposits) return null;
    const linked = new Set(this.entries().flatMap((entry) => this.linkedAccountIds(entry)));
    return deposits.filter((deposit) => !linked.has(deposit.id)).length;
  });

  constructor() {
    const fb = inject(FormBuilder);
    this.filters = fb.group({
      search: fb.nonNullable.control(''),
      type: fb.nonNullable.control<InvestmentType | ''>(''),
      status: fb.nonNullable.control(''),
      product: fb.nonNullable.control<number | ''>(''),
      from: fb.nonNullable.control(''),
      through: fb.nonNullable.control('')
    });
    this.referenceInput = fb.nonNullable.control('');
    this.trackForm = fb.group({ reference: this.referenceInput });
    this.filterValue = toSignal(this.filters.valueChanges.pipe(map(() => this.filters.getRawValue())), {
      initialValue: this.filters.getRawValue()
    });
    this.filters.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.pageIndex.set(0));
    this.route.data.pipe(takeUntilDestroyed()).subscribe(() => this.enter());
    inject(DestroyRef).onDestroy(() => this.scopeEnded.next());
  }

  productName(entry: PortfolioEntry): string | null {
    const id = entry.application?.request.productId;
    return id ? (this.productNames().get(id) ?? null) : null;
  }

  /** True when the linked native account is among the customer's native fixed deposits (null: not checked). */
  nativeOwned(entry: PortfolioEntry): boolean | null {
    const deposits = this.nativeDeposits();
    const ids = this.linkedAccountIds(entry);
    if (!deposits || !ids.length) return null;
    return ids.every((id) => deposits.some((deposit) => deposit.id === id));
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

  track(): void {
    const customer = this.customer();
    const id = this.referenceInput.value.trim().toLowerCase();
    this.trackError.set('');
    this.trackMessage.set('');
    if (!customer) return;
    if (!isSimulationId(id)) {
      this.referenceInput.setErrors({ invalidId: true });
      this.referenceInput.markAsTouched();
      return;
    }
    if (this.entries().some((entry) => entry.applicationId === id)) {
      this.trackMessage.set('Investment.management.portfolio.alreadyTracked');
      return;
    }
    this.referenceInput.disable();
    this.load(customer.id, id).subscribe((entry) => {
      this.referenceInput.enable();
      if (entry.state !== 'ready') {
        // A reference that cannot be verified for this customer is never stored.
        this.trackError.set(entry.error);
        return;
      }
      this.references.remember(customer.id, id);
      this.entries.update((entries) => [
        entry,
        ...entries
      ]);
      this.referenceInput.reset();
      this.trackMessage.set('Investment.management.portfolio.tracked');
    });
  }

  untrack(entry: PortfolioEntry): void {
    const customer = this.customer();
    if (!customer) return;
    this.references.forget(customer.id, entry.applicationId);
    this.entries.update((entries) => entries.filter((row) => row.applicationId !== entry.applicationId));
    const lastPage = Math.max(0, Math.ceil(this.filtered().length / this.pageSize()) - 1);
    if (this.pageIndex() > lastPage) this.pageIndex.set(lastPage);
  }

  retry(): void {
    const customer = this.customer();
    if (customer) this.loadEntries(customer.id);
  }

  private enter(): void {
    this.scopeEnded.next();
    const snapshot = this.route.snapshot;
    const id = Number(snapshot.paramMap.get('clientId'));
    const client = snapshot.data['clientViewData'];
    this.customer.set(null);
    this.entries.set([]);
    this.nativeDeposits.set(null);
    this.routeError.set('');
    this.trackError.set('');
    this.trackMessage.set('');
    this.referenceInput.reset();
    this.referenceInput.enable();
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
    this.scoped(this.products.getNativeFixedDepositProducts())
      .pipe(catchError(() => of([])))
      .subscribe((products) =>
        this.productNames.set(
          new Map(
            (products ?? []).map((product) => [
              product.id,
              product.name
            ])
          )
        )
      );
    this.scoped(this.api.nativeDeposits(id))
      .pipe(catchError(() => of(null)))
      .subscribe((deposits) => this.nativeDeposits.set(deposits));
    this.loadEntries(id);
  }

  private loadEntries(clientId: number): void {
    const ids = this.references.list(clientId);
    this.entries.set(ids.map((applicationId) => this.blank(applicationId)));
    from(ids)
      .pipe(
        mergeMap((applicationId) => this.load(clientId, applicationId), 3),
        // Ending the scope also drops references still buffered behind the concurrency limit.
        takeUntil(this.scopeEnded)
      )
      .subscribe((entry) =>
        this.entries.update((entries) =>
          entries.map((row) => (row.applicationId === entry.applicationId ? entry : row))
        )
      );
  }

  /** Ownership first: servicing evidence is requested only for an application verified for this customer. */
  private load(clientId: number, applicationId: string): Observable<PortfolioEntry> {
    const optional = <T>(allowed: boolean, source: () => Observable<T>) =>
      allowed
        ? source().pipe(
            map((value) => ({ value, error: '' })),
            catchError((error) => of({ value: null, error: investmentError(error) }))
          )
        : of({ value: null, error: '' });
    return this.scoped(
      this.api.application(applicationId, clientId).pipe(
        switchMap((application) =>
          forkJoin({
            interest: optional(this.api.can('interest'), () => this.api.interestReadiness(applicationId)),
            renewal: optional(this.api.can('renewal'), () => this.api.renewal(applicationId))
          }).pipe(
            map(({ interest, renewal }): PortfolioEntry => ({
              ...this.blank(applicationId),
              state: 'ready',
              application,
              rate: interest.value?.configuredRate ?? null,
              nativeAccount: interest.value?.nativeAccount ?? null,
              renewal: renewal.value,
              evidenceError: interest.error || renewal.error
            }))
          )
        ),
        catchError((error) => of({ ...this.blank(applicationId), state: 'error' as const, error: errorKey(error) }))
      )
    );
  }

  private blank(applicationId: string): PortfolioEntry {
    return {
      applicationId,
      state: 'loading',
      error: '',
      application: null,
      rate: null,
      nativeAccount: null,
      renewal: null,
      evidenceError: ''
    };
  }

  private linkedAccountIds(entry: PortfolioEntry): number[] {
    return [
      ...new Set(
        [
          entry.nativeAccount?.id,
          entry.application?.nativeFixedDepositAccountId
        ].filter((id): id is number => positiveId(id))
      )
    ];
  }

  private scoped<T>(source: Observable<T>): Observable<T> {
    return source.pipe(takeUntil(this.scopeEnded));
  }
}
