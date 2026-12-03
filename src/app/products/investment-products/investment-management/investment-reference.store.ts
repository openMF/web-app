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
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import { isSimulationId } from '../investment-simulator/investment-simulator-validation';
import type { RequestKeySlot } from './investment-evidence-recorder';

export const MAX_TRACKED_REFERENCES = 100;

/** Same storage as the session credentials: kept across browser restarts only when the user chose to be remembered. */
function credentialStorage(authentication: AuthenticationService): Storage {
  return authentication.getCredentials()?.rememberMe ? localStorage : sessionStorage;
}

/**
 * The backend exposes no customer investment listing, so the portfolio is built from application references
 * the signed-in user has opened or tracked. Only opaque IDs are kept, partitioned by tenant, user and customer,
 * in the same storage as the session credentials; every entry is re-verified against the backend before display.
 */
@Injectable({ providedIn: 'root' })
export class InvestmentReferenceStore {
  private readonly authentication = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);

  list(clientId: number): string[] {
    const key = this.key(clientId);
    if (!key) return [];
    try {
      const stored = JSON.parse(this.storage().getItem(key) ?? '[]');
      return Array.isArray(stored) ? [...new Set(stored.filter(isSimulationId))].slice(0, MAX_TRACKED_REFERENCES) : [];
    } catch {
      return [];
    }
  }

  remember(clientId: number, applicationId: string): void {
    if (!isSimulationId(applicationId)) return;
    this.write(clientId, [
      applicationId,
      ...this.list(clientId).filter((id) => id !== applicationId)
    ]);
  }

  forget(clientId: number, applicationId: string): void {
    this.write(
      clientId,
      this.list(clientId).filter((id) => id !== applicationId)
    );
  }

  private write(clientId: number, ids: string[]): void {
    const key = this.key(clientId);
    if (!key) return;
    try {
      if (ids.length) this.storage().setItem(key, JSON.stringify(ids.slice(0, MAX_TRACKED_REFERENCES)));
      else this.storage().removeItem(key);
    } catch {
      // Storage may be full or disabled; the portfolio then works for this page view only.
    }
  }

  private key(clientId: number): string | null {
    const userId = this.authentication.getCredentials()?.userId;
    const tenant = this.settings.tenantIdentifier || 'default';
    return positiveId(clientId) && positiveId(userId) ? [
          'mifosXInvestmentReferences',
          tenant,
          userId,
          clientId
        ].join(':') : null;
  }

  private storage(): Storage {
    return credentialStorage(this.authentication);
  }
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
