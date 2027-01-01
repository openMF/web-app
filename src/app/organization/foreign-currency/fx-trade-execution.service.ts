/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, retry, tap, throwError, timer } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { FxOperation } from './foreign-currency.models';
import { ForeignCurrencyService } from './foreign-currency.service';
import { FxTradeError, fxTradeError, isFxDomainError, isKeyConflict, isTradeNotFound } from './fx-trade-error';
import { FxTrade, FxTradeRequest, isCompletedTrade } from './fx-trade.models';

/** An execution whose result is not known yet. It holds no customer or amount, only what the status lookup needs. */
export interface FxPendingTrade {
  operation: FxOperation;
  idempotencyKey: string;
}
export type FxTradeOutcome =
  | { kind: 'completed'; trade: FxTrade }
  | { kind: 'rejected'; error: FxTradeError }
  /** The backend confirmed that the key committed nothing. The same request may be sent again. */
  | { kind: 'not-executed' }
  /** Neither the execution nor the lookup answered. The cash may already be registered. */
  | { kind: 'unknown' };

/** Statuses after which the execution may still have been committed. */
const AMBIGUOUS = [
  408,
  409,
  425,
  429
];
const LOOKUP_RETRIES = 2;
const LOOKUP_DELAY_MS = 1500;

/**
 * Executes a reviewed trade once and always finds out what became of it. The pending key is kept in this browser tab
 * until the outcome is known, so a reload after the confirmation does not lose the trade either.
 */
@Injectable({ providedIn: 'root' })
export class FxTradeExecutionService {
  private readonly api = inject(ForeignCurrencyService);
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  /** The last key the backend did not know. Its request may still be on the way. */
  private unused: FxPendingTrade | null = null;

  get pending(): FxPendingTrade | null {
    try {
      const pending = JSON.parse(sessionStorage.getItem(this.storageKey) ?? 'null') as FxPendingTrade | null;
      return pending?.idempotencyKey && (pending.operation === 'SALE' || pending.operation === 'PURCHASE')
        ? pending
        : null;
    } catch {
      return null;
    }
  }

  /**
   * One key for each intended trade. A key whose execution got lost is used again for the next trade of its kind: if the
   * lost request arrives after all, the backend refuses the second one instead of registering both.
   */
  keyFor(operation: FxOperation): string {
    if (this.unused?.operation === operation) return this.unused.idempotencyKey;
    return (
      globalThis.crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('-')
    );
  }

  /**
   * `again` marks a repetition of a request that was already sent. Only a rule of the trade proves then that the first
   * one committed nothing; a missing permission, for example, says nothing about it.
   */
  execute(operation: FxOperation, request: FxTradeRequest, again = false): Observable<FxTradeOutcome> {
    const pending: FxPendingTrade = { operation, idempotencyKey: request.idempotencyKey! };
    sessionStorage.setItem(this.storageKey, JSON.stringify(pending));
    return this.api.execute(operation, request).pipe(
      map((trade) => this.completed(trade, operation)),
      tap(() => this.settle()),
      catchError((error) => {
        // The key did commit a trade, which is the one that the teller has to see.
        if (isKeyConflict(error)) return this.resolve(pending);
        const refused = error?.status >= 400 && error.status < 500 && !AMBIGUOUS.includes(error.status);
        if (isFxDomainError(error) || (refused && !again)) {
          this.settle();
          return of<FxTradeOutcome>({ kind: 'rejected', error: fxTradeError(error) });
        }
        return this.resolve(pending);
      })
    );
  }

  /** Asks the backend what the execution with this key committed. */
  resolve(pending: FxPendingTrade): Observable<FxTradeOutcome> {
    const { operation, idempotencyKey } = pending;
    return this.api.findTrade(idempotencyKey).pipe(
      map((trade) => this.completed(trade, operation)),
      catchError((error) =>
        isTradeNotFound(error) ? of<FxTradeOutcome>({ kind: 'not-executed' }) : throwError(() => error)
      ),
      retry({
        count: LOOKUP_RETRIES,
        delay: (error, attempt) =>
          error?.status === 401 || error?.status === 403 ? throwError(() => error) : timer(attempt * LOOKUP_DELAY_MS)
      }),
      tap((outcome) => {
        this.settle();
        if (outcome.kind === 'not-executed') this.unused = pending;
      }),
      catchError(() => of<FxTradeOutcome>({ kind: 'unknown' }))
    );
  }

  private completed(trade: FxTrade, operation: FxOperation): FxTradeOutcome {
    if (!isCompletedTrade(trade, operation)) throw new Error('The response is not a completed trade');
    return { kind: 'completed', trade };
  }

  private settle(): void {
    this.unused = null;
    sessionStorage.removeItem(this.storageKey);
  }

  private get storageKey(): string {
    return (
      'mifosFxTrade:' +
      JSON.stringify([
        this.settings.baseServerUrl,
        this.settings.tenantIdentifier,
        this.auth.getCredentials()?.userId
      ])
    );
  }
}
