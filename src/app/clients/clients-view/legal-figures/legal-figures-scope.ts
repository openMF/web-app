/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  filter,
  fromEvent,
  map,
  merge,
  of,
  shareReplay,
  startWith,
  switchMap
} from 'rxjs';
import { environment } from 'environments/environment';
import { hasLegalFigurePermission } from './legal-figures.guard';
import { Summary } from './legal-figures.models';
import { LegalFiguresService } from './legal-figures.service';
import { figureReadError } from './legal-figure-labels';

export interface ApiTarget {
  serverUrl: string;
  tenantIdentifier: string;
}

interface ResolvedCompany extends ApiTarget {
  id: number;
  expired?: boolean;
}

const resolvedTargets = new WeakMap<object, ApiTarget>();

// Records the server and tenant a client read started against, so a later setCompany() can reject a
// response that completes after a tenant or server switch.
export function tagApiTarget<T>(data: T, target: ApiTarget): T {
  if (data && typeof data === 'object') resolvedTargets.set(data, target);
  return data;
}

export function apiTargetOf(data: unknown): ApiTarget | undefined {
  return data && typeof data === 'object' ? resolvedTargets.get(data) : undefined;
}

interface CompanyScope {
  key: string;
  companyId: number;
  canRemove: boolean;
  canUseTemplate: boolean;
}

interface SummaryState {
  value?: Summary;
  error?: string;
}

// Provided by the client view so the tab and its navigation label use the same request.
@Injectable()
export class LegalFiguresScope {
  private readonly api = inject(LegalFiguresService);
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private readonly company = new BehaviorSubject<ResolvedCompany | null>(null);
  private readonly reload = new BehaviorSubject(0);

  readonly scope$ = combineLatest([
    this.company,
    this.auth.isAuthenticated$,
    merge(
      this.settings.apiScopeChanged$,
      fromEvent<StorageEvent>(window, 'storage').pipe(
        filter(({ key }) => key === 'mifosXServerURL' || key === 'mifosXTenantIdentifier' || key === null)
      )
    ).pipe(startWith(undefined))
  ]).pipe(
    map(
      ([
        company,
        authenticated
      ]): CompanyScope | null => {
        if (!environment.enableLegalFigures || !company || !authenticated) return null;
        // The company was resolved against one server and tenant; another API scope needs it resolved again.
        if (
          company.serverUrl !== this.settings.serverUrl ||
          company.tenantIdentifier !== this.settings.tenantIdentifier
        ) {
          company.expired = true;
        }
        if (company.expired) return null;
        const companyId = company.id;
        const credentials = this.auth.getCredentials();
        if (!credentials || !hasLegalFigurePermission(credentials.permissions, 'READ_LEGALFIGURE')) return null;
        return {
          companyId,
          key: JSON.stringify([
            this.settings.serverUrl,
            this.settings.tenantIdentifier,
            credentials.userId,
            credentials.sessionId,
            companyId
          ]),
          canRemove: hasLegalFigurePermission(credentials.permissions, 'DELETE_LEGALFIGURE'),
          canUseTemplate: ([
              'CREATE_LEGALFIGURE',
              'UPDATE_LEGALFIGURE',
              'DELETE_LEGALFIGURE',
              'UPDATE_LEGALFIGURECAPITAL'
            ] as const).some((permission) => hasLegalFigurePermission(credentials.permissions, permission))
        };
      }
    ),
    distinctUntilChanged(
      (a, b) => a?.key === b?.key && a?.canRemove === b?.canRemove && a?.canUseTemplate === b?.canUseTemplate
    ),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  readonly scope = toSignal(this.scope$);
  companyName = '';

  readonly summary = toSignal(
    this.scope$.pipe(
      switchMap((scope) => {
        if (!scope) return of<SummaryState>({});
        return this.reload.pipe(
          switchMap(() =>
            this.api.summary(scope.companyId).pipe(
              map((value): SummaryState => ({ value })),
              catchError((error) => of<SummaryState>({ error: figureReadError(error, true) }))
            )
          ),
          startWith<SummaryState>({})
        );
      })
    ),
    { initialValue: {} as SummaryState }
  );

  // The target is where the client was read; one that no longer matches the active scope is rejected.
  setCompany(companyId: number | null, companyName: string, target: ApiTarget | undefined) {
    this.companyName = companyName;
    this.company.next(
      companyId && target
        ? { id: companyId, serverUrl: target.serverUrl, tenantIdentifier: target.tenantIdentifier }
        : null
    );
  }

  refreshSummary() {
    this.reload.next(this.reload.value + 1);
  }
}

export interface WriteAttempt<T> {
  payload: T;
  key: string;
}

export interface AttemptSlot<T> {
  get(): T | undefined;
  set(attempt?: T): void;
}

// Keeps unconfirmed commands outside the dialogs and workspace that sent them. Slots are keyed by
// the request scope (server, tenant, user, session and company), so only that scope can replay one.
@Injectable({ providedIn: 'root' })
export class LegalFigureAttempts {
  private readonly attempts = new Map<string, unknown>();
  private readonly version = signal(0);

  slot<T>(scopeKey: string, name: string): AttemptSlot<T> {
    const key = JSON.stringify([
      scopeKey,
      name
    ]);
    return {
      get: () => this.attempts.get(key) as T | undefined,
      set: (attempt?: T) => {
        if (attempt === this.attempts.get(key)) return;
        if (attempt) this.attempts.set(key, attempt);
        else this.attempts.delete(key);
        this.version.update((value) => value + 1);
      }
    };
  }

  // Slot names with an unconfirmed command in this scope; reactive to every change.
  pending(scopeKey: string) {
    this.version();
    return [...this.attempts.keys()]
      .map(
        (key) => JSON.parse(key) as [
            string,
            string
          ]
      )
      .filter(([scope]) => scope === scopeKey)
      .map(
        ([
          ,
          name
        ]) => name
      );
  }
}
