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
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { TranslateModule } from '@ngx-translate/core';
import { map } from 'rxjs';
import { compareDecimal } from '../investment-json';
import { Decimal } from '../investment-product.models';
import { InvestmentAccountState } from './investment-account.state';
import { CursorFeed } from './investment-cursor-feed';
import { transactionState } from './investment-interest-history.component';
import { ReconciliationReport } from './investment-servicing.models';
import { servicingRead } from './investment-servicing-read';
import { NativeTransaction, NativeTransfer } from './investment-management.models';
import {
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';

export type LedgerCategory = 'INTEREST_POSTING' | 'WITHHOLD_TAX' | 'INTEREST_PAYOUT' | 'MATURITY_TRANSFER' | string;

/** One verified native record. Projected schedule periods are never ledger rows. */
export interface LedgerRow {
  key: string;
  category: LedgerCategory;
  date: string;
  reference: number;
  legs: { source: number; destination: number } | null;
  amount: Decimal;
  state: 'EFFECTIVE' | 'REVERSED' | 'REVERSAL' | 'CANDIDATE';
  original: number | null;
}

export function postingRow(row: NativeTransaction): LedgerRow {
  return {
    key: 'posting-' + row.id,
    category: row.type,
    date: row.date,
    reference: row.id,
    legs: null,
    amount: row.amount,
    state: transactionState(row),
    original: row.originalTransactionId
  };
}

export function transferRow(row: NativeTransfer, category: 'INTEREST_PAYOUT' | 'MATURITY_TRANSFER'): LedgerRow {
  return {
    key: category + '-' + row.id,
    category,
    date: row.date,
    reference: row.id,
    legs: { source: row.sourceTransactionId, destination: row.destinationTransactionId },
    amount: row.amount,
    // A matching maturity transfer is only a candidate until attribution is verified.
    state: !row.effective ? 'REVERSED' : category === 'MATURITY_TRANSFER' ? 'CANDIDATE' : 'EFFECTIVE',
    original: null
  };
}

/** Orders signed exact decimals (the JSON codec accepts negative amounts): negatives first, by value. */
export function compareSignedDecimal(a: Decimal, b: Decimal): number {
  const negative = (value: Decimal) => value.startsWith('-');
  const magnitude = compareDecimal(a.replace(/^-/, ''), b.replace(/^-/, ''));
  // Both negative: the larger magnitude is the smaller value (0 - 0 keeps equal amounts at 0, never -0).
  if (negative(a) === negative(b)) return negative(a) ? 0 - magnitude : magnitude;
  // Opposite signs differ unless both are zero ("-0" equals "0").
  const zero = compareDecimal(a.replace(/^-/, ''), '0') === 0 && compareDecimal(b.replace(/^-/, ''), '0') === 0;
  return zero ? 0 : negative(a) ? -1 : 1;
}

export function compareLedger(a: LedgerRow, b: LedgerRow, column: string): number {
  switch (column) {
    case 'amount':
      try {
        return compareSignedDecimal(a.amount, b.amount);
      } catch {
        return 0;
      }
    case 'category':
      return a.category.localeCompare(b.category);
    case 'reference':
      return a.reference - b.reference;
    default:
      return a.date.localeCompare(b.date) || a.reference - b.reference;
  }
}

@Component({
  selector: 'mifosx-investment-transactions',
  imports: [
    ReactiveFormsModule,
    TranslateModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatSortModule,
    MatTableModule,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-transactions.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentTransactionsComponent {
  readonly state = inject(InvestmentAccountState);
  readonly canReadInterest = this.state.can('interestAudit');
  readonly canReadSettlement = this.state.can('settlementAudit');
  readonly reconciliation = servicingRead<ReconciliationReport>();
  readonly columns = [
    'date',
    'category',
    'reference',
    'amount',
    'state',
    'reconciliation'
  ];
  readonly categories: LedgerCategory[] = [
    'INTEREST_POSTING',
    'WITHHOLD_TAX',
    'INTEREST_PAYOUT',
    'MATURITY_TRANSFER'
  ];
  readonly states: LedgerRow['state'][] = [
    'EFFECTIVE',
    'CANDIDATE',
    'REVERSED',
    'REVERSAL'
  ];
  readonly postings = new CursorFeed<NativeTransaction>(
    (after) => this.state.inScope(this.state.api.interestPostings(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly payouts = new CursorFeed<NativeTransfer>(
    (after) => this.state.inScope(this.state.api.interestPayouts(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly transfers = new CursorFeed<NativeTransfer>(
    (after) => this.state.inScope(this.state.api.transferEvidence(this.state.verifiedId()!, after)),
    (row) => row.id
  );
  readonly feeds = [
    this.postings,
    this.payouts,
    this.transfers
  ] as const;
  readonly sort = signal<Sort>({ active: 'date', direction: 'desc' });
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly filters;
  private readonly filterValue;

  readonly currency = computed(() => this.state.application().value?.currencyCode ?? '');
  readonly loading = computed(() => this.feeds.some((feed) => feed.loading()));
  readonly more = computed(() => this.feeds.some((feed) => feed.more()));
  readonly errors = computed(() => [...new Set(this.feeds.map((feed) => feed.error()).filter(Boolean))]);
  readonly rows = computed<LedgerRow[]>(() => [
    ...this.postings.rows().map(postingRow),
    ...this.payouts.rows().map((row) => transferRow(row, 'INTEREST_PAYOUT')),
    ...this.transfers.rows().map((row) => transferRow(row, 'MATURITY_TRANSFER'))
  ]);
  readonly filtered = computed(() => {
    const { search, category, state, from, through } = this.filterValue();
    const query = (search ?? '').trim().toLowerCase();
    const rows = this.rows().filter(
      (row) =>
        (!from || row.date >= from) &&
        (!through || row.date <= through) &&
        (!category || row.category === category) &&
        (!state || row.state === state) &&
        (!query || [
            row.date,
            row.amount,
            String(row.reference),
            row.legs ? `${row.legs.source} ${row.legs.destination}` : '',
            row.category
          ].some((value) => value.toLowerCase().includes(query)))
    );
    const { active, direction } = this.sort();
    if (!active || !direction) return rows;
    const factor = direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => factor * compareLedger(a, b, active));
  });
  readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  constructor() {
    const fb = inject(FormBuilder);
    this.filters = fb.nonNullable.group({ search: '', category: '', state: '', from: '', through: '' });
    this.filterValue = toSignal(this.filters.valueChanges.pipe(map(() => this.filters.getRawValue())), {
      initialValue: this.filters.getRawValue()
    });
    this.filters.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.pageIndex.set(0));
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        this.pageIndex.set(0);
        if (!id) return;
        if (this.canReadInterest) {
          this.postings.reload();
          this.payouts.reload();
        }
        if (this.canReadSettlement) this.transfers.reload();
        if (this.canReadInterest || this.canReadSettlement) {
          this.reconciliation.load(this.state.can('financialReconciliation'), () =>
            this.state.inScope(this.state.api.financialReconciliation(id))
          );
        }
      });
    });
    inject(DestroyRef).onDestroy(() => this.feeds.forEach((feed) => feed.cancel()));
  }

  reconciliationStatus(row: LedgerRow): string {
    const report = this.reconciliation.result().value;
    if (!report) return 'UNVERIFIED';
    const issues = report.discrepancies.some((finding) =>
      finding.nativeReferences.some((ref) =>
        row.legs
          ? (ref.type === 'TRANSFER' && ref.id === row.reference) ||
            (ref.type === 'SAVINGS_TRANSACTION' && (ref.id === row.legs.source || ref.id === row.legs.destination))
          : ref.type === 'SAVINGS_TRANSACTION' && ref.id === row.reference
      )
    );
    return issues ? 'OPEN' : report.complete ? 'NO_MATCHING_FINDING' : 'UNVERIFIED';
  }

  loadMore(): void {
    this.feeds.filter((feed) => feed.more() || feed.error()).forEach((feed) => feed.next());
  }

  onSort(sort: Sort): void {
    this.sort.set(sort);
    this.pageIndex.set(0);
  }

  onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
  }
}
