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

interface CompanyScope {
  key: string;
  companyId: number;
  canRemove: boolean;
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
  private readonly company = new BehaviorSubject<number | null>(null);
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
        companyId,
        authenticated
      ]): CompanyScope | null => {
        if (!environment.enableLegalFigures || !companyId || !authenticated) return null;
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
          canRemove: hasLegalFigurePermission(credentials.permissions, 'DELETE_LEGALFIGURE')
        };
      }
    ),
    distinctUntilChanged((a, b) => a?.key === b?.key && a?.canRemove === b?.canRemove),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  readonly scope = toSignal(this.scope$);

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

  setCompany(companyId: number | null) {
    this.company.next(companyId);
  }

  refreshSummary() {
    this.reload.next(this.reload.value + 1);
  }
}
