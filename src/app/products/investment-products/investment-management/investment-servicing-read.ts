/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { evidence, Evidence } from './investment-management.models';

export function servicingRead<T>(): {
  result: Signal<Evidence<T>>;
  load: (allowed: boolean, read: () => Observable<T>) => void;
  clear: () => void;
} {
  const result = signal<Evidence<T>>(evidence());
  let subscription: Subscription | undefined;
  inject(DestroyRef).onDestroy(() => subscription?.unsubscribe());
  return {
    result: result.asReadonly(),
    clear() {
      subscription?.unsubscribe();
      result.set(evidence());
    },
    load(allowed, read) {
      subscription?.unsubscribe();
      result.set(evidence({ denied: !allowed, loading: allowed }));
      if (!allowed) return;
      subscription = read().subscribe({
        next: (value) => result.set(evidence({ value })),
        error: (error: unknown) =>
          result.set(
            evidence({
              error: error instanceof HttpErrorResponse && [
                  404,
                  405,
                  501
                ].includes(
                  error.status
                ) ? 'Investment.management.servicing.endpointUnavailable' : investmentError(error)
            })
          )
      });
    }
  };
}
