/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef, Signal, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';
import { ActivatedRoute, ParamMap, Params, Router } from '@angular/router';
import moment from 'moment';
import { debounceTime, filter, map, tap } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { Page, PageQuery } from '../treasury.models';

export const PAGE_SIZES = [
  10,
  25,
  50,
  100
];
const DEFAULT_PAGE_SIZE = 25;
const FILTER_DELAY_MS = 300;

export interface TableState<F extends string> {
  filters: Partial<Record<F, string>>;
  page: Required<PageQuery>;
}

/**
 * Filters, order and page of a server-side table, kept in the URL: they survive a reload, opening a
 * detail and coming back. Create it in an injection context.
 */
export class TreasuryTableQuery<F extends string> {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dates = inject(Dates);
  private readonly destroyRef = inject(DestroyRef);
  readonly state: Signal<TableState<F>>;
  /** The filters alone: ordering the list or turning its page does not change them. */
  readonly filters = computed<TableState<F>['filters']>(() => this.state().filters, { equal: same });
  /** Filters as the connected form has them now; `null` while it is not valid. */
  private readonly typed = signal<Partial<Record<F, string>> | null>(null);
  /** Whether the list has every filter of the form: none is still being typed, and none is refused. */
  readonly settled = computed(() => {
    const applied = this.filters();
    return same(
      this.typed(),
      this.written((name) => formValue(name, applied[name]))
    );
  });

  constructor(
    private readonly filterNames: readonly F[],
    private readonly sortable: readonly string[]
  ) {
    this.state = toSignal(this.route.queryParamMap.pipe(map((params) => this.read(params))), {
      initialValue: this.read(this.route.snapshot.queryParamMap),
      equal: same
    });
  }

  /**
   * Keeps a form with one control per filter the same as the URL. Dates are `Date` in the form and
   * `yyyy-MM-dd` in the URL. Call it in an injection context.
   */
  connect(form: FormGroup): void {
    let known = '';
    const read = () => this.typed.set(form.valid ? this.written((name) => form.get(name)?.value) : null);
    effect(() => {
      const { filters } = this.state();
      const current = JSON.stringify(filters);
      // The user may have typed on since the form wrote this state, so it is not written back.
      if (current !== known) {
        known = current;
        const values = Object.entries<string>(filters as Record<string, string>).map(
          ([
            name,
            value
          ]) => [
            name,
            formValue(name, value)
          ]
        );
        form.reset(Object.fromEntries(values), { emitEvent: false });
      }
      read();
    });
    form.valueChanges
      .pipe(
        tap(read),
        debounceTime(FILTER_DELAY_MS),
        filter(() => form.valid),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        const filters = this.written((name) => form.get(name)?.value);
        const current = JSON.stringify(filters);
        if (current !== known) {
          known = current;
          // Another filter shows another list, so it starts at the first page.
          const cleared: Params = Object.fromEntries(
            this.filterNames.map(
              (name): [
                string,
                null
              ] => [
                name,
                null
              ]
            )
          );
          this.navigate({ ...cleared, ...filters, page: null });
        }
      });
  }

  sort({ active, direction }: Sort): void {
    this.navigate({ sort: direction ? active : null, order: direction || null, page: null });
  }

  paginate({ pageIndex, pageSize }: Pick<PageEvent, 'pageIndex' | 'pageSize'>): void {
    this.navigate({ page: pageIndex || null, size: pageSize === DEFAULT_PAGE_SIZE ? null : pageSize });
  }

  /** Goes to the last page with rows when changes made meanwhile have emptied the current one. */
  leaveEmptyPage({ totalFilteredRecords, pageItems }: Page<unknown>): void {
    const { offset, limit } = this.state().page;
    if (offset && !pageItems.length) {
      this.paginate({ pageIndex: Math.max(Math.ceil(totalFilteredRecords / limit) - 1, 0), pageSize: limit });
    }
  }

  /** Filters as the URL gets them from a form: without empty ones and spaces around, dates as `yyyy-MM-dd`. */
  private written(valueOf: (name: F) => unknown): Partial<Record<F, string>> {
    const filters: Partial<Record<F, string>> = {};
    for (const name of this.filterNames) {
      const value = valueOf(name);
      const text = value instanceof Date ? this.dates.getDate(value) : String(value ?? '').trim();
      if (text) {
        filters[name] = text;
      }
    }
    return filters;
  }

  private navigate(queryParams: Params): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  private read(params: ParamMap): TableState<F> {
    const filters: Partial<Record<F, string>> = {};
    for (const name of this.filterNames) {
      const value = params.get(name);
      // A date that does not exist is left out: the form could not show it, but the list would be asked with it.
      if (value && formValue(name, value) !== null) {
        filters[name] = value;
      }
    }
    const size = Number(params.get('size'));
    const limit = PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE;
    const page = Number(params.get('page'));
    const sort = params.get('sort') ?? '';
    return {
      filters,
      page: {
        offset: Number.isSafeInteger(page) && page > 0 ? page * limit : 0,
        limit,
        orderBy: this.sortable.includes(sort) ? sort : this.sortable[0],
        sortOrder: params.get('order') === 'asc' ? 'ASC' : 'DESC'
      }
    };
  }
}

function same(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** Filter of the URL as a form control holds it. */
function formValue(name: string, value: string | undefined): string | Date | null {
  return name.endsWith('Date') ? toDate(value ?? '') : (value ?? null);
}

function toDate(text: string): Date | null {
  const date = moment(text, 'YYYY-MM-DD', true);
  return date.isValid() ? date.toDate() : null;
}
