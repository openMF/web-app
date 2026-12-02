/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { Observable, Subscription, finalize } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { SERVICING_PAGE_SIZE } from './investment-management.service';

/**
 * One cursor-paginated backend source (`after` = last row's key). A reload cancels any read in flight, so
 * rows from a previous application or refresh can never be appended to the current list.
 */
export class CursorFeed<T> {
  readonly rows = signal<T[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly more = signal(false);
  readonly loaded = signal(false);
  private request?: Subscription;

  constructor(
    private readonly fetch: (after: number) => Observable<T[]>,
    private readonly cursor: (row: T) => number,
    private readonly initial = 0
  ) {}

  reload(): void {
    this.cancel();
    this.rows.set([]);
    this.more.set(false);
    this.loaded.set(false);
    this.load(this.initial);
  }

  /** Next page, or a retry of the page that failed. */
  next(): void {
    if (this.loading() || (!this.more() && !this.error())) return;
    const last = this.rows().at(-1);
    this.load(last === undefined ? this.initial : this.cursor(last));
  }

  cancel(): void {
    this.request?.unsubscribe();
    this.loading.set(false);
  }

  clear(): void {
    this.cancel();
    this.rows.set([]);
    this.more.set(false);
    this.loaded.set(false);
    this.error.set('');
  }

  private load(after: number): void {
    this.request?.unsubscribe();
    this.error.set('');
    this.loading.set(true);
    this.request = this.fetch(after)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (rows) => {
          this.rows.update((current) => [
            ...current,
            ...rows
          ]);
          this.more.set(rows.length === SERVICING_PAGE_SIZE);
          this.loaded.set(true);
        },
        error: (error) => this.error.set(investmentError(error))
      });
  }
}
