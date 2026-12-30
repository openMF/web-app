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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, map } from 'rxjs';

import { downloadBlob } from 'app/core/utils/file-download.utils';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { TreasuryCountPipe } from '../shared/treasury-count.pipe';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import {
  TreasuryFilter,
  TreasuryOperationsFiltersComponent,
  treasuryFilterForm
} from '../shared/treasury-operations-filters.component';
import {
  TreasuryOperationsTableComponent,
  TreasuryRow,
  cell,
  columns
} from '../shared/treasury-operations-table.component';
import { periodProblem } from '../shared/treasury-period';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryTableQuery } from '../shared/treasury-table-query';
import { ANY_STATUS } from '../authorization-inbox/authorization-inbox.component';
import { TreasuryNotice, treasuryErrorCode } from '../treasury-errors';
import { Page } from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import { TreasuryFiguresComponent } from './treasury-figures.component';
import { REPORT_FILTERS, ReportOptions, ReportQuery, ReportSummary, ReportTransaction } from './treasury-report.models';
import { TreasuryTotalsComponent } from './treasury-totals.component';

const SORTABLE = [
  'recordedAt',
  'businessDate',
  'reference',
  'transactionType',
  'classification',
  'channel',
  'direction',
  'currencyCode',
  'amount',
  'authorizationStatus',
  'processingStatus',
  'reconciliationStatus'
];
const COLUMNS = [
  'reference',
  'externalReference',
  'trackingReference',
  'businessDate',
  'transactionType',
  'classification',
  'office',
  'channel',
  'direction',
  'currencyCode',
  'amount',
  'authorizationStatus',
  'processingStatus',
  'reconciliationStatus',
  'batch',
  'customer',
  'loan',
  'folio',
  'recordedAt'
];
const CLIENT_COLUMNS = [
  'customer',
  'loan',
  'folio'
];

/** Treasury Operations > Reports: transactions of a report, what they add up to, and the spreadsheet (WEB-1704). */
@Component({
  selector: 'mifosx-treasury-reports',
  templateUrl: './treasury-reports.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DateFormatPipe,
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
    TreasuryCountPipe,
    TreasuryFiguresComponent,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryOperationsFiltersComponent,
    TreasuryOperationsTableComponent,
    TreasuryTotalsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryReportsComponent {
  private readonly api = inject(TreasuryService);
  private readonly destroyRef = inject(DestroyRef);

  readonly options = new TreasurySection<ReportOptions>(this.destroyRef);
  readonly summary = new TreasurySection<ReportSummary>(this.destroyRef);
  readonly transactions = new TreasurySection<Page<TreasuryRow>>(this.destroyRef);
  readonly query = new TreasuryTableQuery(REPORT_FILTERS, SORTABLE);
  readonly form = treasuryFilterForm(
    inject(FormBuilder),
    REPORT_FILTERS.map((key) => ({ key }))
  );

  readonly filters = computed<TreasuryFilter[]>(() => {
    const options = this.options.value();
    if (!options) {
      return [];
    }
    const filters: TreasuryFilter[] = [
      { key: 'report', group: 'report', options: options.reports },
      { key: 'fromDate' },
      { key: 'toDate' },
      { key: 'reference' },
      { key: 'externalReference' },
      { key: 'folio' },
      { key: 'transactionType', group: 'transactionType', options: options.transactionTypes },
      { key: 'classification', group: 'classification', options: options.classifications },
      { key: 'channel', group: 'channel', options: options.channels },
      { key: 'direction', group: 'direction', options: options.directions },
      { key: 'currencyCode', choices: options.currencies.map((code) => ({ value: code, label: code })) },
      {
        key: 'officeId',
        label: 'treasury.fields.office',
        choices: options.offices.map(({ id, name }) => ({ value: String(id), label: name }))
      },
      { key: 'authorizationStatus', group: 'authorization', options: options.authorizationStatuses },
      { key: 'processingStatus', group: 'processing', options: options.processingStatuses },
      { key: 'reconciliationStatus', group: 'reconciliation', options: options.reconciliationStatuses }
    ];
    return filters.filter(({ key }) => key !== 'folio' || options.canReadClients);
  });
  readonly columns = computed(() => {
    const options = this.options.value();
    return columns(
      ...COLUMNS.filter((key) => options?.canReadClients || !CLIENT_COLUMNS.includes(key)).map(
        (key): [
          string,
          undefined,
          string | undefined
        ] => [
          key,
          undefined,
          options?.orderBy.includes(key) ? key : undefined
        ]
      )
    );
  });
  /** What the summary, the list and the spreadsheet are all asked with. */
  readonly applied = computed<ReportQuery>(
    () => {
      const { folio, ...filters } = this.query.state().filters;
      // Without the permission the backend refuses every search by folio, also one from a link.
      return folio && this.options.value()?.canReadClients ? { ...filters, folio } : filters;
    },
    { equal: (one, other) => JSON.stringify(one) === JSON.stringify(other) }
  );
  readonly problem = computed(() => {
    const options = this.options.value();
    const { fromDate, toDate } = this.applied();
    return periodProblem(fromDate, toDate ?? options?.businessDate, options?.maximumDays);
  });
  private readonly ready = computed(() => !!this.options.value() && !this.problem());

  readonly exporting = signal(false);
  readonly notice = signal<TreasuryNotice | null>(null);
  readonly tooLarge = computed(() => {
    const options = this.options.value();
    const summary = this.summary.value();
    return !!options && !!summary && summary.transactions > options.maximumExportedTransactions;
  });
  readonly canExport = computed(
    () =>
      !!this.options.value()?.canExport &&
      !this.exporting() &&
      // The file has the filters of the list, so the form must not already show others.
      this.query.settled() &&
      !this.problem() &&
      !this.summary.loading() &&
      !this.tooLarge()
  );

  constructor() {
    this.query.connect(this.form);
    this.loadOptions();
    effect(() => {
      this.applied();
      if (this.ready()) {
        untracked(() => {
          // Totals of other filters must not stand above the new ones, not even while they load.
          this.summary.clear();
          this.transactions.clear();
          this.notice.set(null);
          this.loadSummary();
        });
      }
    });
    effect(() => {
      this.applied();
      this.query.state();
      if (this.ready()) {
        untracked(() => this.loadTransactions());
      }
    });
  }

  loadOptions(): void {
    this.options.load(this.api.getReportOptions());
  }

  refresh(): void {
    // The business date, on which a period without an end depends, may have moved on.
    this.loadOptions();
    if (this.ready()) {
      this.loadSummary();
      this.loadTransactions();
    }
  }

  /** Takes out what the list shows, on all of its pages, as the backend writes it. */
  export(): void {
    if (!this.canExport()) {
      return;
    }
    const { fromDate, toDate } = this.summary.value() ?? {};
    const period = fromDate ? `-${fromDate}-to-${toDate}` : '';
    // A period without an end follows the business date, which may have moved on since the totals were loaded.
    const query: ReportQuery = fromDate ? { ...this.applied(), fromDate, toDate } : this.applied();
    this.notice.set(null);
    this.exporting.set(true);
    this.api
      .exportReport(query, `treasury-report${period}.xlsx`)
      .pipe(
        finalize(() => this.exporting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ content, name }) => {
          downloadBlob(content, name);
          this.notice.set({ key: 'treasury.reports.exported', params: { name }, tone: 'success' });
        },
        error: (error: unknown) => this.notice.set(this.exportFailure(error))
      });
  }

  private exportFailure(error: unknown): TreasuryNotice {
    if (treasuryErrorCode(error) === 'export.too.large') {
      return {
        key: 'treasury.reports.exportLimit',
        params: { max: this.options.value()?.maximumExportedTransactions },
        tone: 'error'
      };
    }
    return {
      key:
        (error as { status?: number } | null)?.status === 403
          ? 'treasury.reports.exportForbidden'
          : 'treasury.reports.exportFailed',
      tone: 'error'
    };
  }

  private loadSummary(): void {
    this.summary.load(this.api.getReportSummary(this.applied()));
  }

  private loadTransactions(): void {
    const { page } = this.query.state();
    this.transactions.loadPage(
      this.api.getReportTransactions(this.applied(), page).pipe(
        map((result) => {
          this.query.leaveEmptyPage(result);
          return { ...result, pageItems: result.pageItems.map(transactionRow) };
        })
      ),
      page
    );
  }
}

function transactionRow(row: ReportTransaction): TreasuryRow {
  return {
    id: row.id,
    cells: {
      reference: cell.leave(row.reference, [
        '/organization/treasury/reconciliation/transactions',
        row.id
      ]),
      externalReference: cell.text(row.externalReference),
      trackingReference: cell.text(row.trackingReference),
      businessDate: cell.date(row.businessDate),
      transactionType: cell.code(row.transactionType, 'transactionType'),
      classification: cell.code(row.classification, 'classification'),
      office: cell.text(row.officeName),
      channel: cell.code(row.channel, 'channel'),
      direction: cell.code(row.direction, 'direction'),
      currencyCode: cell.text(row.currencyCode),
      amount: cell.money(row.amount, row.currencyCode),
      authorizationStatus: cell.code(row.authorizationStatus, 'authorization', true),
      processingStatus: cell.code(row.processingStatus, 'processing', true),
      reconciliationStatus: cell.code(row.reconciliationStatus, 'reconciliation', true),
      // The backend names the batch without its number, which its own page would need.
      batch: row.batchReference
        ? cell.leave(row.batchReference, ['/organization/treasury/authorizations'], {
            reference: row.batchReference,
            status: ANY_STATUS
          })
        : cell.text(null),
      customer: cell.text(row.clientId),
      loan: cell.text(row.loanId),
      folio: cell.text(row.accessoryFolio),
      recordedAt: cell.time(row.recordedAt)
    }
  };
}
