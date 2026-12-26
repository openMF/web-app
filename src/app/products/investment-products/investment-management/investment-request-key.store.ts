/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import type { RequestKeySlot } from './investment-evidence-recorder';

/** Same storage as the session credentials: kept across browser restarts only when the user chose to be remembered. */
function credentialStorage(authentication: AuthenticationService): Storage {
  return authentication.getCredentials()?.rememberMe ? localStorage : sessionStorage;
}

export type ServicingRecordAction =
  'RENEWAL_PREPARE' | 'MATURITY_RECONCILE' | `cancellation:${'early' | 'renewal'}:${number}:${number}:${string}`;

const REQUEST_KEY = /^[A-Za-z0-9._:-]{1,100}$/;

/**
 * Idempotency-Keys of servicing records whose outcome is not yet known, held outside the tab components so a retry
 * after a tab switch or page refresh replays the stored observation instead of recording a second one. Keys are
 * partitioned by tenant and user and scoped by application and action; an in-memory copy covers refused storage.
 */
@Injectable({ providedIn: 'root' })
export class InvestmentRequestKeyStore {
  private readonly authentication = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private readonly memory = new Map<string, string>();

  slot(applicationId: string, action: ServicingRecordAction): RequestKeySlot {
    return {
      get: () => this.read(this.id(applicationId, action)),
      set: (key) => this.write(this.id(applicationId, action), key),
      clear: () => this.write(this.id(applicationId, action), null)
    };
  }

  private read(id: string): string | null {
    let stored: string | null = null;
    try {
      stored = credentialStorage(this.authentication).getItem(id);
    } catch {
      // Storage disabled: fall back to the in-memory copy.
    }
    const key = stored ?? this.memory.get(id) ?? null;
    return key && REQUEST_KEY.test(key) ? key : null;
  }

  private write(id: string, key: string | null): void {
    if (key) this.memory.set(id, key);
    else this.memory.delete(id);
    try {
      const storage = credentialStorage(this.authentication);
      if (key) storage.setItem(id, key);
      else storage.removeItem(id);
    } catch {
      // Storage may be full or disabled; the key then survives tab switches but not a page refresh.
    }
  }

  private id(applicationId: string, action: ServicingRecordAction): string {
    return [
      'mifosXInvestmentRequestKeys',
      this.settings.tenantIdentifier || 'default',
      this.authentication.getCredentials()?.userId ?? 'anonymous',
      applicationId,
      action
    ].join(':');
  }
}
