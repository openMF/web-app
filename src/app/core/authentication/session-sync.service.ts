/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import { Subject, Observable } from 'rxjs';

/**
 * Synchronizes authentication state across browser tabs
 * via localStorage storage events.
 */
@Injectable({ providedIn: 'root' })
export class SessionSyncService implements OnDestroy {
  private ngZone = inject(NgZone);

  private readonly credentialsKey = 'mifosXCredentials';
  private readonly twoFactorKey = 'mifosXTwoFactorAuthenticationToken';
  private readonly lastActivityKey = 'mifosXLastActivity';

  private readonly channel: BroadcastChannel | null;

  private readonly crossTabLogout = new Subject<Storage>();
  private readonly crossTabLogin = new Subject<Storage>();
  private readonly crossTabTokenRefresh = new Subject<Storage>();

  readonly onCrossTabLogout$: Observable<Storage> = this.crossTabLogout.asObservable();
  readonly onCrossTabLogin$: Observable<Storage> = this.crossTabLogin.asObservable();
  readonly onCrossTabTokenRefresh$: Observable<Storage> = this.crossTabTokenRefresh.asObservable();

  private readonly storageListener = (event: StorageEvent) => this.onStorageEvent(event);

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.storageListener);
    }

    this.channel = this.createChannel();
    if (this.channel) {
      this.channel.onmessage = (event) => this.onChannelMessage(event);
    }

    // If opening a new tab without credentials, ask other tabs if they have a sessionStorage session
    if (
      this.channel &&
      !this.safeGetItem(() => this.getSessionStorage(), this.credentialsKey) &&
      !this.safeGetItem(() => this.getLocalStorage(), this.credentialsKey)
    ) {
      this.postMessage({ type: 'REQUEST_SESSION' });
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
    }
    this.channel?.close();
    this.crossTabLogout.complete();
    this.crossTabLogin.complete();
    this.crossTabTokenRefresh.complete();
  }

  /** Writes current timestamp so other tabs know the user is active. */
  updateActivity(): void {
    this.safeSetItem(() => this.getLocalStorage(), this.lastActivityKey, Date.now().toString());
  }

  /** Returns the most recent cross-tab activity timestamp (epoch ms). */
  getLastActivity(): number {
    const raw = this.safeGetItem(() => this.getLocalStorage(), this.lastActivityKey);
    if (!raw) {
      return 0;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  /** Manually broadcasts a sessionStorage change since it doesn't fire storage events. */
  broadcastSessionStorageChange(
    action: 'LOGIN' | 'LOGOUT' | 'REFRESH',
    payload?: { creds: string; twoFactor?: string | null }
  ): void {
    this.postMessage({ type: action, payload });
  }

  private createChannel(): BroadcastChannel | null {
    if (typeof BroadcastChannel === 'undefined') {
      return null;
    }
    try {
      return new BroadcastChannel('mifosX_session_sync');
    } catch {
      return null;
    }
  }

  private postMessage(message: unknown): void {
    try {
      this.channel?.postMessage(message);
    } catch {
      // Channel may already be closed during teardown or blocked by the host context.
    }
  }

  private onChannelMessage(event: MessageEvent): void {
    const msg = event?.data as
      { type?: unknown; payload?: { creds?: unknown; twoFactor?: unknown } } | null | undefined;
    if (!msg || typeof msg !== 'object') {
      return;
    }

    if (msg.type === 'REQUEST_SESSION') {
      const creds = this.safeGetItem(() => this.getSessionStorage(), this.credentialsKey);
      const twoFactor = this.safeGetItem(() => this.getSessionStorage(), this.twoFactorKey);
      if (creds) {
        this.postMessage({ type: 'PROVIDE_SESSION', payload: { creds, twoFactor } });
      }
    } else if (msg.type === 'PROVIDE_SESSION' || msg.type === 'LOGIN' || msg.type === 'REFRESH') {
      const creds = msg.payload?.creds;
      const twoFactor = msg.payload?.twoFactor;
      if (!this.isValidCredentialsJson(creds) || !this.isValidTwoFactorJson(twoFactor)) {
        return;
      }
      const getSession = () => this.getSessionStorage();
      const previousCreds = this.safeGetItem(getSession, this.credentialsKey);
      if (!this.safeSetItem(getSession, this.credentialsKey, creds)) {
        return;
      }
      const twoFactorUpdated =
        typeof twoFactor === 'string' && twoFactor.length > 0
          ? this.safeSetItem(getSession, this.twoFactorKey, twoFactor)
          : this.safeRemoveItem(getSession, this.twoFactorKey);
      if (!twoFactorUpdated) {
        if (previousCreds !== null) {
          this.safeSetItem(getSession, this.credentialsKey, previousCreds);
        } else {
          this.safeRemoveItem(getSession, this.credentialsKey);
        }
        return;
      }
      const storage = this.safeGetStorage(getSession);
      if (!storage) {
        return;
      }
      this.ngZone.run(() => {
        if (msg.type === 'REFRESH') {
          this.crossTabTokenRefresh.next(storage);
        } else {
          this.crossTabLogin.next(storage);
        }
      });
    } else if (msg.type === 'LOGOUT') {
      const getSession = () => this.getSessionStorage();
      this.safeRemoveItem(getSession, this.credentialsKey);
      this.safeRemoveItem(getSession, this.twoFactorKey);
      const storage = this.safeGetStorage(getSession);
      if (storage) {
        this.ngZone.run(() => this.crossTabLogout.next(storage));
      }
    }
  }

  private parseJsonObject(raw: unknown): Record<string, unknown> | null {
    if (typeof raw !== 'string' || raw.length === 0) {
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }

  private isValidCredentialsJson(creds: unknown): creds is string {
    const parsed = this.parseJsonObject(creds);
    if (!parsed || typeof parsed['username'] !== 'string' || parsed['username'].length === 0) {
      return false;
    }
    const hasBasicKey =
      typeof parsed['base64EncodedAuthenticationKey'] === 'string' &&
      parsed['base64EncodedAuthenticationKey'].length > 0;
    const hasAccessToken = typeof parsed['accessToken'] === 'string' && parsed['accessToken'].length > 0;
    return hasBasicKey || hasAccessToken;
  }

  private isValidTwoFactorJson(twoFactor: unknown): boolean {
    if (twoFactor === undefined || twoFactor === null || twoFactor === '') {
      return true;
    }
    const parsed = this.parseJsonObject(twoFactor);
    return !!parsed && typeof parsed['token'] === 'string' && parsed['token'].length > 0;
  }

  private getSessionStorage(): Storage {
    return sessionStorage;
  }

  private getLocalStorage(): Storage {
    return localStorage;
  }

  private safeGetStorage(getStorage: () => Storage): Storage | null {
    try {
      return getStorage();
    } catch {
      return null;
    }
  }

  private safeGetItem(getStorage: () => Storage, key: string): string | null {
    try {
      return getStorage().getItem(key);
    } catch {
      return null;
    }
  }

  private safeSetItem(getStorage: () => Storage, key: string, value: string): boolean {
    try {
      getStorage().setItem(key, value);
      return true;
    } catch {
      // Ignore unavailable or quota-exceeded Web Storage.
      return false;
    }
  }

  private safeRemoveItem(getStorage: () => Storage, key: string): boolean {
    try {
      getStorage().removeItem(key);
      return true;
    } catch {
      // Ignore unavailable Web Storage.
      return false;
    }
  }

  private onStorageEvent(event: StorageEvent): void {
    if (event.key !== this.credentialsKey) return;
    const storage = this.safeGetStorage(() => this.getLocalStorage());
    if (!storage) return;

    this.ngZone.run(() => {
      if (event.oldValue && !event.newValue) {
        this.crossTabLogout.next(storage);
      } else if (!event.oldValue && event.newValue) {
        this.crossTabLogin.next(storage);
      } else if (event.oldValue && event.newValue && event.oldValue !== event.newValue) {
        this.crossTabTokenRefresh.next(storage);
      }
    });
  }
}
