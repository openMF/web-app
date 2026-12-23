/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { BehaviorSubject, catchError, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';
import { ClientEconomicActivityService } from './client-economic-activity.service';
import { economicActivityReadable } from './economic-activity-access';
import { Completeness } from './economic-activity.models';

export interface CompletenessState {
  clientId: number | null;
  loading: boolean;
  value: Completeness | null;
  failed: boolean;
}

const IDLE: CompletenessState = { clientId: null, loading: false, value: null, failed: false };

/**
 * The client's file completeness ("Expediente"), read once per client view and shared by the header
 * and the tabs, so switching tabs sends no further request. A tab refreshes it after a committed
 * write that can change it. Responses for a client the view no longer shows are dropped.
 */
@Injectable()
export class ClientFileCompleteness {
  private readonly api = inject(ClientEconomicActivityService);
  private readonly auth = inject(AuthenticationService);
  private readonly requests = new BehaviorSubject<{ clientId: number | null; generation: number }>({
    clientId: null,
    generation: 0
  });

  readonly enabled = economicActivityReadable(this.auth);
  /** Last answer, kept on screen while a refresh for the same client loads. */
  private last: CompletenessState = IDLE;

  readonly state = toSignal(
    this.requests.pipe(
      distinctUntilChanged((a, b) => a.clientId === b.clientId && a.generation === b.generation),
      switchMap(({ clientId }) => {
        if (!this.enabled || clientId === null) return of(IDLE);
        const previous = this.last.clientId === clientId ? this.last.value : null;
        return this.api.completeness(clientId).pipe(
          map((value): CompletenessState => ({ clientId, loading: false, value, failed: false })),
          catchError(() => of<CompletenessState>({ clientId, loading: false, value: null, failed: true })),
          startWith<CompletenessState>({ clientId, loading: true, value: previous, failed: false })
        );
      }),
      tap((state) => (this.last = state))
    ),
    { initialValue: IDLE }
  );

  setClient(clientId: number | null | undefined): void {
    const id = clientId && Number.isSafeInteger(clientId) ? clientId : null;
    if (id !== this.requests.value.clientId) this.requests.next({ clientId: id, generation: 0 });
  }

  refresh(): void {
    const current = this.requests.value;
    this.requests.next({ clientId: current.clientId, generation: current.generation + 1 });
  }
}
