/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';

export interface InvestmentEntries {
  productId: number | null;
  investmentAmount: string;
  termDays: number | null;
  requestedStartDate: string;
  automaticReinvestment: boolean;
  requestedReinvestmentCount: number | null;
}

/**
 * Keeps an unsaved application while the user opens or links a Main Account elsewhere. It lives in memory only, for
 * one customer of the signed-in user, and is handed back once; nothing is written to browser storage. Signing out
 * discards it, also for the same user.
 */
@Injectable({ providedIn: 'root' })
export class InvestmentEntriesStore {
  private readonly authentication = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private kept: { scope: string; entries: InvestmentEntries } | null = null;

  constructor() {
    this.authentication.isAuthenticated$.pipe(takeUntilDestroyed()).subscribe((authenticated) => {
      if (!authenticated) this.kept = null;
    });
  }

  keep(clientId: number, entries: InvestmentEntries): void {
    this.kept = { scope: this.scope(clientId), entries };
  }

  take(clientId: number): InvestmentEntries | null {
    if (this.kept?.scope !== this.scope(clientId)) return null;
    const { entries } = this.kept;
    this.kept = null;
    return entries;
  }

  private scope(clientId: number): string {
    return JSON.stringify([
      this.settings.server,
      this.settings.tenantIdentifier,
      this.authentication.getCredentials()?.userId ?? null,
      clientId
    ]);
  }
}
