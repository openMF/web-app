/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { currentSessionEpoch } from 'app/core/authentication/session-epoch';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { EconomicActivityValue } from './economic-activity-form';
import { WriteFailure } from './economic-activity-write';
import { EconomicActivityUpdate } from './economic-activity.models';

/** What the creation page could not save, for the client's Economic activity tab to offer again. */
export interface EconomicActivityDraft {
  value: EconomicActivityValue;
  /** Why the save after creating the client did not complete. */
  failure: WriteFailure;
  /** The Idempotency-Key of that save, for retrying the identical request when its outcome is unknown. */
  idempotencyKey: string;
  /** The request sent with `idempotencyKey`; the key is reused only for exactly this request. */
  request: EconomicActivityUpdate;
}

interface Entry {
  scope: string;
  clientId: number;
  draft: EconomicActivityDraft;
}

/**
 * Hands the activity entered while creating a client to the client's tab when saving it failed after
 * the client was created. Held in memory only, never in storage; bound to the server, tenant, user and
 * sign-in that entered it, and given out once.
 */
@Injectable({ providedIn: 'root' })
export class EconomicActivityDraftStore {
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private entry: Entry | null = null;

  keep(clientId: number, draft: EconomicActivityDraft): void {
    this.entry = { scope: this.scope(), clientId, draft };
  }

  /**
   * The draft for `clientId`, once; a draft of another context or client is dropped. Call it only
   * when the draft can be restored: taking it removes it.
   */
  take(clientId: number): EconomicActivityDraft | null {
    const entry = this.entry;
    if (!entry || entry.clientId !== clientId) return null;
    this.entry = null;
    return entry.scope === this.scope() ? entry.draft : null;
  }

  private scope(): string {
    const credentials = this.auth.getCredentials();
    return JSON.stringify([
      this.settings.server,
      this.settings.tenantIdentifier || environment.fineractPlatformTenantId,
      credentials?.userId,
      credentials?.sessionId,
      currentSessionEpoch()
    ]);
  }
}
