/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { loadFailureKey } from '../treasury-errors';
import { PageQuery } from '../treasury.models';

/**
 * One independently loaded part of a screen. The last answer stays visible while a newer one is on its
 * way and after a newer one failed, so that a refresh never empties the page. That is only right while the
 * question stays the same: `clear` before asking with other filters, and `loadPage` for a list in pages.
 */
export class TreasurySection<T> {
  readonly value = signal<T | undefined>(undefined);
  /** Translation key of the last failure. */
  readonly failure = signal<string | null>(null);
  readonly loading = signal(false);
  private request?: Subscription;
  /** Page of the list that was asked for last. */
  private asked = '';
  /** Page of the list that the value is. */
  private shown = '';

  constructor(destroyRef: DestroyRef) {
    destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  /** Drops an earlier request, whose answer is no longer the wanted one. */
  load(source: Observable<T>, done: (error?: unknown) => void = () => undefined): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = source.subscribe({
      next: (value) => {
        this.shown = this.asked;
        this.value.set(value);
        this.failure.set(null);
        this.loading.set(false);
        done();
      },
      error: (error: unknown) => {
        if (this.asked !== this.shown) {
          this.value.set(undefined);
        }
        this.failure.set(loadFailureKey(error));
        this.loading.set(false);
        done(error);
      }
    });
  }

  /**
   * Loads a page of a list. The rows of another page or order stay while it loads, which keeps the focus
   * on the paginator, but not when it fails: they would stand under the wrong page.
   */
  loadPage(source: Observable<T>, query: PageQuery, done?: (error?: unknown) => void): void {
    const page = JSON.stringify(query);
    if (page !== this.asked) {
      this.asked = page;
      this.failure.set(null);
    }
    this.load(source, done);
  }

  /** Forgets the answer, its failure and a request on its way, because something else is asked now. */
  clear(): void {
    this.request?.unsubscribe();
    this.value.set(undefined);
    this.failure.set(null);
    this.loading.set(false);
  }

  /** Asks again, unless the answer to the same question is already on its way. */
  refresh(source: Observable<T>, done?: (error?: unknown) => void): void {
    if (!this.loading()) {
      this.load(source, done);
    }
  }
}
