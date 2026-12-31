/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { TreasuryFiguresComponent } from '../reports/treasury-figures.component';
import { DayReport, ReportOptions } from '../reports/treasury-report.models';
import { TreasuryTotalsComponent } from '../reports/treasury-totals.component';
import { TreasuryCountPipe } from '../shared/treasury-count.pipe';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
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
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { TreasuryTableQuery } from '../shared/treasury-table-query';
import { DayBatchTotal, DayFigures, DayMovementTotal } from '../treasury.models';
import { TreasuryService } from '../treasury.service';

const FILTERS: TreasuryFilter[] = [{ key: 'businessDate' }];

/** The end of day also counts payroll, which no treasury report shows. */
const isReported = ({ classification }: { classification: string }) => classification !== 'ADMINISTRATIVE';

/** What keeps a date open, as the end of day counts it. */
const COUNTS: { key: string; value: (figures: DayFigures) => number | null }[] = [
  { key: 'batches', value: ({ batches }) => batches.filter(isReported).reduce((all, total) => all + total.batches, 0) },
  { key: 'notBatched', value: ({ notBatched }) => notBatched },
  { key: 'nextCycle', value: ({ nextCycle }) => nextCycle },
  { key: 'rejectedMovements', value: ({ rejectedMovements }) => rejectedMovements },
  { key: 'openIssues', value: ({ openIssues }) => openIssues },
  { key: 'earlierBatchesOpen', value: ({ earlierBatchesOpen }) => earlierBatchesOpen },
  { key: 'toReconcile', value: ({ toReconcile }) => toReconcile },
  { key: 'statementsMatched', value: ({ statements }) => statements?.matched ?? null },
  { key: 'statementsOpen', value: ({ statements }) => statements?.open ?? null },
  { key: 'statementsDiscrepancies', value: ({ statements }) => statements?.discrepancies ?? null },
  { key: 'awaitingSettlement', value: ({ statements }) => statements?.awaitingSettlement ?? null }
];

/**
 * Treasury Operations > Daily Summary: how a business date stands now, next to what its end of day wrote
 * down (WEB-1704). It only reads: no date moves, no teller closes and nothing is sent.
 */
@Component({
  selector: 'mifosx-treasury-day',
  templateUrl: './treasury-day.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DateFormatPipe,
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatProgressBar,
    RouterLink,
    TranslatePipe,
    TreasuryCountPipe,
    TreasuryFiguresComponent,
    TreasuryLabelPipe,
    TreasuryOperationsFiltersComponent,
    TreasuryOperationsTableComponent,
    TreasuryStatusComponent,
    TreasuryTotalsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryDayComponent {
  private readonly api = inject(TreasuryService);
  private readonly destroyRef = inject(DestroyRef);

  readonly reports = ['/organization/treasury/reports'];
  readonly filters = FILTERS;
  readonly form = treasuryFilterForm(inject(FormBuilder), FILTERS);
  readonly query = new TreasuryTableQuery(['businessDate'], ['businessDate']);
  readonly options = new TreasurySection<ReportOptions>(this.destroyRef);
  readonly day = new TreasurySection<DayReport>(this.destroyRef);

  readonly headOffice = computed(() => this.options.value()?.canReadInstitution);
  readonly businessDate = computed(() => this.query.state().filters.businessDate ?? this.options.value()?.businessDate);
  /** The backend refuses a date that has not begun. */
  readonly future = computed(() => {
    const today = this.options.value()?.businessDate;
    return !!today && (this.businessDate() ?? '') > today;
  });

  readonly counts = computed(() => {
    const day = this.day.value();
    return COUNTS.map(({ key, value }) => ({
      key,
      now: day?.figures ? value(day.figures) : null,
      recorded: day?.recorded ? value(day.recorded.figures) : null
    }));
  });
  readonly batchColumns = columns(
    ['service'],
    ['classification'],
    ['channel'],
    ['currencyCode'],
    ['authorizationStatus'],
    ['processingStatus'],
    [
      'batches',
      'treasury.operations.batches'
    ],
    ['transactions'],
    ['amount']
  );
  readonly movementColumns = columns(
    ['transactionType'],
    ['classification'],
    ['channel'],
    ['currencyCode'],
    ['processingStatus'],
    ['transactions'],
    ['amount']
  );
  readonly batchRows = computed(() => (this.day.value()?.figures?.batches ?? []).filter(isReported).map(batchRow));
  readonly movementRows = computed(() =>
    (this.day.value()?.figures?.externalMovements ?? []).filter(isReported).map(movementRow)
  );
  /** Period of the report that lists what earlier dates left open. */
  readonly earlierPeriod = computed(() => {
    const day = this.day.value();
    return day?.earlier.oldestBusinessDate
      ? {
          fromDate: day.earlier.oldestBusinessDate,
          toDate: moment(day.businessDate, 'YYYY-MM-DD').subtract(1, 'day').format('YYYY-MM-DD')
        }
      : null;
  });

  constructor() {
    this.query.connect(this.form);
    this.options.load(this.api.getReportOptions());
    effect(() => {
      const businessDate = this.businessDate();
      if (businessDate && this.headOffice() && !this.future()) {
        untracked(() => {
          // Another date must not be shown with the numbers of this one, nor with its failure.
          this.day.clear();
          this.day.load(this.api.getDayReport(businessDate));
        });
      }
    });
  }

  refresh(): void {
    // The business date may have moved on while the screen was open.
    this.options.load(this.api.getReportOptions());
    const businessDate = this.businessDate();
    if (businessDate && this.headOffice() && !this.future()) {
      this.day.load(this.api.getDayReport(businessDate));
    }
  }
}

function batchRow(total: DayBatchTotal, id: number): TreasuryRow {
  return {
    id,
    cells: {
      service: cell.text(total.serviceCode),
      classification: cell.code(total.classification, 'classification'),
      channel: cell.code(total.channel, 'channel'),
      currencyCode: cell.text(total.currencyCode),
      authorizationStatus: cell.code(total.authorizationStatus, 'authorization', true),
      processingStatus: cell.code(total.processingStatus, 'processing', true),
      batches: cell.text(total.batches),
      transactions: cell.text(total.transactions),
      amount: cell.money(total.amount, total.currencyCode)
    }
  };
}

function movementRow(total: DayMovementTotal, id: number): TreasuryRow {
  return {
    id,
    cells: {
      transactionType: cell.code(total.transactionType, 'transactionType'),
      classification: cell.code(total.classification, 'classification'),
      channel: cell.code(total.channel, 'channel'),
      currencyCode: cell.text(total.currencyCode),
      processingStatus: cell.code(total.processingStatus, 'processing', true),
      transactions: cell.text(total.transactions),
      amount: cell.money(total.amount, total.currencyCode)
    }
  };
}
