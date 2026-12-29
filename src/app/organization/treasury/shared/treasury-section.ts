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

/**
 * One independently loaded part of a screen. The last answer stays visible while a newer one is on its
 * way and after a newer one failed, so that a refresh never empties the page.
 */
export class TreasurySection<T> {
  readonly value = signal<T | undefined>(undefined);
  /** Translation key of the last failure. */
  readonly failure = signal<string | null>(null);
  readonly loading = signal(false);
  private request?: Subscription;

  constructor(destroyRef: DestroyRef) {
    destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  /** Drops an earlier request, whose answer is no longer the wanted one. */
  load(source: Observable<T>, done: (error?: unknown) => void = () => undefined): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = source.subscribe({
      next: (value) => {
        this.value.set(value);
        this.failure.set(null);
        this.loading.set(false);
        done();
      },
      error: (error: unknown) => {
        this.failure.set(loadFailureKey(error));
        this.loading.set(false);
        done(error);
      }
    });
  }

  /** Asks again, unless the answer to the same question is already on its way. */
  refresh(source: Observable<T>, done?: (error?: unknown) => void): void {
    if (!this.loading()) {
      this.load(source, done);
    }
  }
}
