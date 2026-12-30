/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Params, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { Page, PageQuery } from '../treasury.models';
import { TreasuryCodeGroup, TreasuryLabelPipe } from './treasury-label.pipe';
import { TreasuryMoneyPipe } from './treasury-money.pipe';
import { TreasuryStatusComponent } from './treasury-status.component';
import { PAGE_SIZES } from './treasury-table-query';

export interface TreasuryColumn {
  key: string;
  label: string;
  sort?: string;
}

export interface TreasuryCell {
  value?: string | number | null;
  code?: TreasuryCodeGroup;
  codes?: readonly string[];
  badge?: boolean;
  format?: 'date' | 'time';
  currency?: string | null;
  link?: (string | number)[];
  /** Opens the link with these parameters only. Without them, it keeps the filters of the list. */
  params?: Params;
  select?: boolean;
}

export interface TreasuryRow {
  id: number | string;
  cells: Record<string, TreasuryCell | undefined>;
}

export function columns(...definitions: [
    string,
    string?,
    string?
  ][]): TreasuryColumn[] {
  return definitions.map(
    ([
      key,
      label,
      sort
    ]) => ({ key, label: label ?? `treasury.fields.${key}`, sort })
  );
}

export const cell = {
  text: (value: TreasuryCell['value']): TreasuryCell => ({ value }),
  code: (value: string | null, code: TreasuryCodeGroup, badge = false): TreasuryCell => ({ value, code, badge }),
  codes: (codes: readonly string[], code: TreasuryCodeGroup): TreasuryCell => ({ codes, code }),
  date: (value: string | null): TreasuryCell => ({ value, format: 'date' }),
  time: (value: string | null): TreasuryCell => ({ value, format: 'time' }),
  money: (value: string | null, currency: string | null): TreasuryCell => ({ value, currency }),
  link: (value: TreasuryCell['value'], ...link: (string | number)[]): TreasuryCell => ({ value, link }),
  /** Leads to another part of treasury, where the filters of this list mean nothing. */
  leave: (value: TreasuryCell['value'], link: (string | number)[], params: Params = {}): TreasuryCell => ({
    value,
    link,
    params
  }),
  select: (value: TreasuryCell['value']): TreasuryCell => ({ value, select: true })
};

@Component({
  selector: 'mifosx-treasury-operations-table',
  templateUrl: './treasury-operations-table.component.html',
  styleUrl: './treasury-operations-table.component.scss',
  imports: [
    DateFormatPipe,
    DatetimeFormatPipe,
    MatPaginator,
    MatSortModule,
    MatTableModule,
    RouterLink,
    TranslatePipe,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryOperationsTableComponent {
  readonly columns = input.required<TreasuryColumn[]>();
  readonly keys = computed(() => this.columns().map(({ key }) => key));
  readonly rows = input.required<TreasuryRow[]>();
  readonly label = input.required<string>();
  readonly selection = input<number | string | null>(null);
  readonly paging = input<PageQuery>();
  readonly total = input<Page<unknown>['totalFilteredRecords']>(0);
  readonly pageSizes = PAGE_SIZES;
  readonly pageChange = output<PageEvent>();
  readonly sortChange = output<Sort>();
}
