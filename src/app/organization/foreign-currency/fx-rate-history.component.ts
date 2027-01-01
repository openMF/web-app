/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, inject, Input, OnChanges } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { firstValueFrom, forkJoin, Observable, of } from 'rxjs';
import { TreasuryUserComponent } from '../treasury/shared/treasury-user.component';
import { fxError } from './foreign-currency-error';
import { FxAudit, FxBranch, FxDraft } from './foreign-currency.models';
import { ForeignCurrencyService, FxRevisionQuery } from './foreign-currency.service';
import { FxRatePipe, sameDecimal } from './fx-rate-math';

export const FX_HISTORY_PAGE_SIZE = 20;

const COMPARED = [
  'dailyBaseRate',
  'buyPoints',
  'sellPoints',
  'purchaseRate',
  'saleRate'
] as const;

/** Every saved revision, newest first, and the audit trail of the one the user opens. Nothing here can be changed. */
@Component({
  selector: 'mifosx-fx-rate-history',
  templateUrl: './fx-rate-history.component.html',
  styleUrls: ['./foreign-currency.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    FxRatePipe,
    MatIcon,
    MatProgressBar,
    MatTableModule,
    TreasuryUserComponent
  ]
})
export class FxRateHistoryComponent implements OnChanges {
  @Input({ required: true }) branches!: FxBranch[];
  @Input({ required: true }) decimals!: number;
  @Input({ required: true }) effectiveDate!: string;
  /** False where the plugin knows neither published revisions nor the filter for them. */
  @Input() publication = true;
  /** A new value reads the page again, because something was saved. */
  @Input() version = 0;

  private readonly api = inject(ForeignCurrencyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly filters;
  readonly columns = [
    'effectiveDate',
    'branch',
    'status',
    'dailyBaseRate',
    'points',
    'previous',
    'rates',
    'operator',
    'review'
  ];
  rows: { revision: FxDraft; previous?: FxDraft }[] = [];
  selected?: FxDraft;
  audit: FxAudit[] = [];
  offset = 0;
  more = false;
  busy = false;
  error = '';
  /** Only the answer to the newest question is shown. */
  private request = 0;

  constructor() {
    this.filters = inject(FormBuilder).nonNullable.group({
      officeId: [0],
      status: ['' as FxDraft['status'] | ''],
      allDates: [true]
    });
    this.filters.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => void this.load());
  }

  ngOnChanges() {
    void this.load(this.offset);
  }

  load(offset = 0) {
    return this.run(async (current) => {
      const { officeId, status, allDates } = this.filters.getRawValue();
      const query: FxRevisionQuery = {
        offset,
        // One more than the page shows tells whether there is a next page.
        limit: FX_HISTORY_PAGE_SIZE + 1,
        ...(officeId ? { officeId } : {}),
        ...(status ? { status } : {}),
        ...(allDates ? {} : { effectiveDate: this.effectiveDate })
      };
      const revisions = await this.read(this.api.getRateRevisions(query));
      const known = new Map(
        revisions.map((revision) => [
          revision.id,
          revision
        ])
      );
      const shown = revisions.slice(0, FX_HISTORY_PAGE_SIZE);
      const missing = shown
        .map(({ previousRevisionId }) => previousRevisionId)
        .filter((id): id is number => !!id && !known.has(id));
      const previous = await this.read(
        missing.length ? forkJoin(missing.map((id) => this.api.getRateDraft(id))) : of<FxDraft[]>([])
      );
      if (!current()) return;
      previous.forEach((revision) => known.set(revision.id, revision));
      this.rows = shown.map((revision) => ({ revision, previous: known.get(revision.previousRevisionId!) }));
      this.more = revisions.length > FX_HISTORY_PAGE_SIZE;
      this.offset = offset;
    });
  }

  previousPage() {
    return this.load(Math.max(0, this.offset - FX_HISTORY_PAGE_SIZE));
  }

  nextPage() {
    return this.load(this.offset + FX_HISTORY_PAGE_SIZE);
  }

  inspect(revision: FxDraft) {
    return this.run(async (current) => {
      const audit = await this.read(this.api.getRateAudit(revision.id));
      if (!current()) return;
      this.selected = revision;
      this.audit = [...audit].reverse();
    });
  }

  changes({ previous, proposed }: FxAudit) {
    return COMPARED.filter((field) => !previous || !sameDecimal(previous[field], proposed[field])).map((field) => ({
      label: field === 'purchaseRate' || field === 'saleRate' ? 'fx.rates.' + field : 'fx.' + field,
      signed: field === 'buyPoints' || field === 'sellPoints',
      before: previous?.[field],
      after: proposed[field]
    }));
  }

  private read<T>(source: Observable<T>) {
    return firstValueFrom(source.pipe(takeUntilDestroyed(this.destroyRef)));
  }

  private async run(action: (current: () => boolean) => Promise<void>) {
    const request = ++this.request;
    const current = () => request === this.request;
    this.busy = true;
    this.error = '';
    try {
      await action(current);
    } catch (error) {
      if (current()) this.error = fxError(error);
    } finally {
      if (current()) this.busy = false;
      if (!this.destroyRef.destroyed) this.cdr.markForCheck();
    }
  }
}
