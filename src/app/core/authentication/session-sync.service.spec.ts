/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { SessionSyncService } from './session-sync.service';

class MockBroadcastChannel {
  static instances: MockBroadcastChannel[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  postMessage = jest.fn();
  close = jest.fn();

  constructor(public readonly name: string) {
    MockBroadcastChannel.instances.push(this);
  }
}

function bindInMemoryStorage(storage: Storage, store: Map<string, string>): void {
  (storage.getItem as jest.Mock).mockImplementation((key: string) => store.get(key) ?? null);
  (storage.setItem as jest.Mock).mockImplementation((key: string, value: string) => {
    store.set(key, String(value));
  });
  (storage.removeItem as jest.Mock).mockImplementation((key: string) => {
    store.delete(key);
  });
  (storage.clear as jest.Mock).mockImplementation(() => {
    store.clear();
  });
}

describe('SessionSyncService', () => {
  const credentialsKey = 'mifosXCredentials';
  const twoFactorKey = 'mifosXTwoFactorAuthenticationToken';
  const lastActivityKey = 'mifosXLastActivity';
  const validBasicCreds = JSON.stringify({ username: 'mifos', base64EncodedAuthenticationKey: 'a2V5' });
  const validOAuthCreds = JSON.stringify({ username: 'mifos', accessToken: 'new-token' });
  const validTwoFactor = JSON.stringify({ token: '2fa-1', validTo: 1800000000000 });
  const originalBroadcastChannel = (globalThis as any).BroadcastChannel;

  let sessionStore: Map<string, string>;
  let localStore: Map<string, string>;

  beforeEach(() => {
    MockBroadcastChannel.instances = [];
    sessionStore = new Map<string, string>();
    localStore = new Map<string, string>();
    bindInMemoryStorage(sessionStorage, sessionStore);
    bindInMemoryStorage(localStorage, localStore);

    (globalThis as any).BroadcastChannel = MockBroadcastChannel;
    TestBed.configureTestingModule({ providers: [SessionSyncService] });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
    if (originalBroadcastChannel === undefined) {
      delete (globalThis as any).BroadcastChannel;
    } else {
      (globalThis as any).BroadcastChannel = originalBroadcastChannel;
    }
  });

  it('constructs and tears down cleanly when BroadcastChannel is unavailable or throws', () => {
    delete (globalThis as any).BroadcastChannel;

    const noChannelService = TestBed.inject(SessionSyncService);
    expect(() => noChannelService.broadcastSessionStorageChange('LOGOUT')).not.toThrow();
    expect(() => noChannelService.ngOnDestroy()).not.toThrow();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [SessionSyncService] });
    (globalThis as any).BroadcastChannel = jest.fn(() => {
      throw new Error('Blocked');
    });

    const throwingChannelService = TestBed.inject(SessionSyncService);
    expect(() => throwingChannelService.broadcastSessionStorageChange('LOGOUT')).not.toThrow();
    expect(() => throwingChannelService.ngOnDestroy()).not.toThrow();
  });

  it('requests session on startup when neither storage holds credentials, and skips when credentials exist', () => {
    TestBed.inject(SessionSyncService);
    expect(MockBroadcastChannel.instances[0].name).toBe('mifosX_session_sync');
    expect(MockBroadcastChannel.instances[0].postMessage).toHaveBeenCalledWith({ type: 'REQUEST_SESSION' });

    TestBed.resetTestingModule();
    MockBroadcastChannel.instances = [];
    sessionStore.set(credentialsKey, validBasicCreds);
    TestBed.configureTestingModule({ providers: [SessionSyncService] });

    TestBed.inject(SessionSyncService);
    expect(MockBroadcastChannel.instances[0].postMessage).not.toHaveBeenCalled();
  });

  it('responds to REQUEST_SESSION only when sessionStorage has credentials', () => {
    sessionStore.set(credentialsKey, validBasicCreds);
    sessionStore.set(twoFactorKey, validTwoFactor);
    TestBed.inject(SessionSyncService);
    const channel = MockBroadcastChannel.instances[0];

    channel.onmessage?.({ data: { type: 'REQUEST_SESSION' } } as MessageEvent);
    expect(channel.postMessage).toHaveBeenCalledWith({
      type: 'PROVIDE_SESSION',
      payload: { creds: validBasicCreds, twoFactor: validTwoFactor }
    });
  });

  it('ignores malformed BroadcastChannel events, non-JSON credentials, missing credential fields, and malformed twoFactor tokens', () => {
    const service = TestBed.inject(SessionSyncService);
    const channel = MockBroadcastChannel.instances[0];
    const loginEvents: Storage[] = [];
    const refreshEvents: Storage[] = [];
    service.onCrossTabLogin$.subscribe((s) => loginEvents.push(s));
    service.onCrossTabTokenRefresh$.subscribe((s) => refreshEvents.push(s));

    for (const badData of [
      null,
      undefined,
      'raw-string',
      {},
      { type: 'LOGIN' },
      { type: 'LOGIN', payload: { creds: '' } },
      { type: 'REFRESH', payload: { creds: 123 } },
      { type: 'LOGIN', payload: { creds: 'not json' } },
      { type: 'LOGIN', payload: { creds: 'null' } },
      { type: 'LOGIN', payload: { creds: '[]' } },
      { type: 'LOGIN', payload: { creds: '{}' } },
      { type: 'LOGIN', payload: { creds: JSON.stringify({ username: 'mifos' }) } },
      { type: 'LOGIN', payload: { creds: JSON.stringify({ base64EncodedAuthenticationKey: 'a2V5' }) } },
      { type: 'LOGIN', payload: { creds: validBasicCreds, twoFactor: 'not json' } },
      { type: 'LOGIN', payload: { creds: validBasicCreds, twoFactor: '{}' } },
      { type: 'LOGIN', payload: { creds: validBasicCreds, twoFactor: JSON.stringify({ token: '' }) } },
      { type: 'REFRESH', payload: { creds: validOAuthCreds, twoFactor: 42 } }
    ]) {
      expect(() => channel.onmessage?.({ data: badData } as MessageEvent)).not.toThrow();
    }

    expect(sessionStorage.getItem(credentialsKey)).toBeNull();
    expect(sessionStorage.getItem(twoFactorKey)).toBeNull();
    expect(loginEvents.length).toBe(0);
    expect(refreshEvents.length).toBe(0);
  });

  it('syncs valid credentials and 2FA token on LOGIN/REFRESH and clears both on LOGOUT', () => {
    const service = TestBed.inject(SessionSyncService);
    const channel = MockBroadcastChannel.instances[0];
    const loginEvents: Storage[] = [];
    const refreshEvents: Storage[] = [];
    const logoutEvents: Storage[] = [];
    service.onCrossTabLogin$.subscribe((s) => loginEvents.push(s));
    service.onCrossTabTokenRefresh$.subscribe((s) => refreshEvents.push(s));
    service.onCrossTabLogout$.subscribe((s) => logoutEvents.push(s));

    channel.onmessage?.({
      data: { type: 'LOGIN', payload: { creds: validBasicCreds, twoFactor: validTwoFactor } }
    } as MessageEvent);
    expect(sessionStorage.getItem(credentialsKey)).toBe(validBasicCreds);
    expect(sessionStorage.getItem(twoFactorKey)).toBe(validTwoFactor);
    expect(loginEvents).toEqual([sessionStorage]);

    channel.onmessage?.({
      data: { type: 'REFRESH', payload: { creds: validOAuthCreds, twoFactor: '' } }
    } as MessageEvent);
    expect(sessionStorage.getItem(credentialsKey)).toBe(validOAuthCreds);
    expect(sessionStorage.getItem(twoFactorKey)).toBeNull();
    expect(refreshEvents).toEqual([sessionStorage]);

    sessionStore.set(twoFactorKey, validTwoFactor);
    channel.onmessage?.({ data: { type: 'LOGOUT' } } as MessageEvent);
    expect(sessionStorage.getItem(credentialsKey)).toBeNull();
    expect(sessionStorage.getItem(twoFactorKey)).toBeNull();
    expect(logoutEvents).toEqual([sessionStorage]);
  });

  it('handles cross-tab localStorage storage events for login, refresh, logout, and unrelated keys', () => {
    const service = TestBed.inject(SessionSyncService);
    const loginEvents: Storage[] = [];
    const refreshEvents: Storage[] = [];
    const logoutEvents: Storage[] = [];
    service.onCrossTabLogin$.subscribe((s) => loginEvents.push(s));
    service.onCrossTabTokenRefresh$.subscribe((s) => refreshEvents.push(s));
    service.onCrossTabLogout$.subscribe((s) => logoutEvents.push(s));

    window.dispatchEvent(new StorageEvent('storage', { key: 'otherKey', oldValue: null, newValue: 'x' }));
    window.dispatchEvent(
      new StorageEvent('storage', { key: credentialsKey, oldValue: null, newValue: validBasicCreds })
    );
    window.dispatchEvent(
      new StorageEvent('storage', { key: credentialsKey, oldValue: validBasicCreds, newValue: validOAuthCreds })
    );
    window.dispatchEvent(
      new StorageEvent('storage', { key: credentialsKey, oldValue: validOAuthCreds, newValue: null })
    );

    expect(loginEvents).toEqual([localStorage]);
    expect(refreshEvents).toEqual([localStorage]);
    expect(logoutEvents).toEqual([localStorage]);
  });

  it('reads and updates finite positive activity timestamps and tolerates storage errors', () => {
    const service = TestBed.inject(SessionSyncService);
    jest.spyOn(Date, 'now').mockReturnValue(1700000000000);

    service.updateActivity();
    expect(service.getLastActivity()).toBe(1700000000000);

    for (const invalid of [
      'not-a-number',
      'Infinity',
      '-50',
      '0'
    ]) {
      localStore.set(lastActivityKey, invalid);
      expect(service.getLastActivity()).toBe(0);
    }

    (localStorage.getItem as jest.Mock).mockImplementation(() => {
      throw new Error('SecurityError');
    });
    (localStorage.setItem as jest.Mock).mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => service.updateActivity()).not.toThrow();
    expect(service.getLastActivity()).toBe(0);
  });

  it('survives throwing storage getters during construction, activity tracking, and sync events', () => {
    TestBed.resetTestingModule();
    MockBroadcastChannel.instances = [];
    TestBed.configureTestingModule({ providers: [SessionSyncService] });

    jest.spyOn(SessionSyncService.prototype as any, 'getSessionStorage').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    jest.spyOn(SessionSyncService.prototype as any, 'getLocalStorage').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    const service = TestBed.inject(SessionSyncService);
    const channel = MockBroadcastChannel.instances[0];
    const events: Storage[] = [];
    service.onCrossTabLogin$.subscribe((s) => events.push(s));
    service.onCrossTabLogout$.subscribe((s) => events.push(s));

    expect(() => service.updateActivity()).not.toThrow();
    expect(service.getLastActivity()).toBe(0);
    expect(() => channel.onmessage?.({ data: { type: 'REQUEST_SESSION' } } as MessageEvent)).not.toThrow();
    expect(() =>
      channel.onmessage?.({ data: { type: 'LOGIN', payload: { creds: validBasicCreds } } } as MessageEvent)
    ).not.toThrow();
    expect(() => channel.onmessage?.({ data: { type: 'LOGOUT' } } as MessageEvent)).not.toThrow();
    expect(() =>
      window.dispatchEvent(
        new StorageEvent('storage', { key: credentialsKey, oldValue: null, newValue: validBasicCreds })
      )
    ).not.toThrow();
    expect(events.length).toBe(0);
  });

  it('aborts and rolls back without emitting when writing credentials or 2FA token fails', () => {
    const service = TestBed.inject(SessionSyncService);
    const channel = MockBroadcastChannel.instances[0];
    const loginEvents: Storage[] = [];
    const refreshEvents: Storage[] = [];
    service.onCrossTabLogin$.subscribe((s) => loginEvents.push(s));
    service.onCrossTabTokenRefresh$.subscribe((s) => refreshEvents.push(s));

    // 1. Credentials write failure skips 2FA mutation and notification.
    sessionStore.set(twoFactorKey, validTwoFactor);
    (sessionStorage.setItem as jest.Mock).mockImplementationOnce(() => {
      throw new Error('QuotaExceededError');
    });
    channel.onmessage?.({
      data: { type: 'LOGIN', payload: { creds: validBasicCreds, twoFactor: JSON.stringify({ token: 'new-2fa' }) } }
    } as MessageEvent);
    expect(sessionStore.get(credentialsKey)).toBeUndefined();
    expect(sessionStore.get(twoFactorKey)).toBe(validTwoFactor);
    expect(loginEvents.length).toBe(0);

    // 2. 2FA write failure rolls back credentials to previous value and skips notification.
    sessionStore.set(credentialsKey, validBasicCreds);
    (sessionStorage.setItem as jest.Mock)
      .mockImplementationOnce((key: string, value: string) => sessionStore.set(key, value))
      .mockImplementationOnce(() => {
        throw new Error('QuotaExceededError');
      });
    channel.onmessage?.({
      data: { type: 'REFRESH', payload: { creds: validOAuthCreds, twoFactor: JSON.stringify({ token: '2fa-fail' }) } }
    } as MessageEvent);
    expect(sessionStore.get(credentialsKey)).toBe(validBasicCreds);
    expect(refreshEvents.length).toBe(0);

    // 3. 2FA removal failure rolls back newly written credentials (when none existed) and skips notification.
    sessionStore.delete(credentialsKey);
    (sessionStorage.removeItem as jest.Mock).mockImplementationOnce(() => {
      throw new Error('SecurityError');
    });
    channel.onmessage?.({
      data: { type: 'LOGIN', payload: { creds: validBasicCreds, twoFactor: null } }
    } as MessageEvent);
    expect(sessionStore.get(credentialsKey)).toBeUndefined();
    expect(loginEvents.length).toBe(0);
  });

  it('closes BroadcastChannel, removes storage listener, and completes observables on ngOnDestroy', () => {
    const removeListenerSpy = jest.spyOn(window, 'removeEventListener');
    const service = TestBed.inject(SessionSyncService);
    const channel = MockBroadcastChannel.instances[0];
    let completed = 0;
    service.onCrossTabLogin$.subscribe({ complete: () => completed++ });
    service.onCrossTabLogout$.subscribe({ complete: () => completed++ });
    service.onCrossTabTokenRefresh$.subscribe({ complete: () => completed++ });

    service.ngOnDestroy();

    expect(channel.close).toHaveBeenCalledTimes(1);
    expect(removeListenerSpy).toHaveBeenCalledWith('storage', expect.any(Function));
    expect(completed).toBe(3);
  });
});
