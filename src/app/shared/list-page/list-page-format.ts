/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { Injectable, Provider, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { ListBadge, ListColumn, ListFilter } from './list-page.model';

const STATUS_LABELS: Record<ListBadge, string> = {
  active: 'labels.inputs.Active',
  pending: 'labels.status.Pending',
  inactive: 'labels.catalogs.Inactive'
};

/** Turns the values of an item into the text that a list page shows. Missing values become empty text. */
@Injectable()
export class ListPageFormat {
  private dateFormatPipe = inject(DateFormatPipe);
  private decimalPipe = inject(DecimalPipe);
  private formatNumberPipe = inject(FormatNumberPipe);
  private translateService = inject(TranslateService);

  translate(key: string): string {
    return this.translateService.instant(key);
  }

  date(value: string | number[] | null | undefined): string {
    return this.dateFormatPipe.transform(value);
  }

  /**
   * @param value The amount.
   * @param currency Code of its currency, if it has one.
   */
  amount(value: string | number | null | undefined, currency?: string | null): string {
    const amount = this.formatNumberPipe.transform(value);
    return amount && `${amount} ${currency ?? ''}`.trim();
  }

  percent(value: string | number | null | undefined): string {
    return value == null || value === '' ? '' : `${this.decimalPipe.transform(value, '1.0-6')}%`;
  }

  /**
   * Name of an option that Fineract returns as a code, such as `OFFICE_NAME`.
   * Codes without a translation are shown as words.
   */
  catalog(code: string | null | undefined): string {
    if (!code) {
      return '';
    }
    const name = code
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
    const key = `labels.catalogs.${name}`;
    const translation = this.translate(key);
    return translation === key ? name : translation;
  }

  yesNo(value: boolean | null | undefined): string {
    return this.translate(value ? 'labels.buttons.Yes' : 'labels.buttons.No');
  }

  /** Column with the status of an item, as a badge. */
  statusColumn<T>(status: (item: T) => ListBadge): ListColumn<T> {
    return {
      id: 'status',
      label: 'labels.inputs.Status',
      value: (item) => this.translate(STATUS_LABELS[status(item)]),
      badge: status
    };
  }

  /** Chips to filter by the status of an item. */
  statusFilter<T>(status: (item: T) => ListBadge, options: ListBadge[] = [
      'active',
      'inactive'
    ]): ListFilter<T> {
    return {
      id: 'status',
      label: 'labels.inputs.Status',
      kind: 'chips',
      value: status,
      optionLabel: (value: ListBadge) => this.translate(STATUS_LABELS[value]),
      options
    };
  }
}

/** Providers for a page that uses ListPageFormat. */
export const LIST_PAGE_FORMAT_PROVIDERS: Provider[] = [
  ListPageFormat,
  DateFormatPipe,
  DecimalPipe,
  FormatNumberPipe
];

/**
 * Time of a date, to sort by. Items without the date come first.
 * @param date A date, as `[year, month, day]` or text.
 */
export function dateTime(date: string | number[] | null | undefined): number {
  if (!date) {
    return 0;
  }
  const time = Array.isArray(date) ? new Date(date[0], date[1] - 1, date[2]).getTime() : new Date(date).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/**
 * Whether every word of the search is in the text.
 * @param text The text to look in.
 * @param search The search, as typed.
 */
export function matchesSearch(text: string, search: string): boolean {
  const lowerCaseText = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lowerCaseText.includes(word));
}
