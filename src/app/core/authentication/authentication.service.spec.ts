/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DefaultUrlSerializer, Router, UrlTree } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { OAuthService } from 'angular-oauth2-oidc';
import { Subject, firstValueFrom, of } from 'rxjs';

import { AuthenticationService } from './authentication.service';
import { AuthenticationInterceptor } from './authentication.interceptor';
import { SessionSyncService } from './session-sync.service';
import { IdleTimeoutService } from '../../home/timeout-dialog/idle-timeout.service';
import { AuthMode } from './oauth.config';
import { AlertService } from '../alert/alert.service';
import { HANDLE_HTTP_ERROR_LOCALLY } from '../http/error-handler.interceptor';
import { TENANT_MASTER_CREDENTIALS_KEY } from 'app/system/tenant-management/models/tenant.model';
import {
  CBILD_CREDENTIALS_KEY,
  CBILD_LEGACY_ROLE_KEY,
  CBILD_USERNAME_KEY
} from 'app/credit-bureau/credit-bureau.models';
import { CreditBureauService } from 'app/credit-bureau/credit-bureau.service';
import { environment } from '../../../environments/environment';
import { currentSessionEpoch, nextSessionEpoch } from './session-epoch';

/** Auth mode forced by a test; when unset, the mode comes from the environment as in the app. */
let mockAuthMode: AuthMode | undefined;

jest.mock('./oauth.config', () => {
  const actual = jest.requireActual('./oauth.config');
  return {
    ...actual,
    getActiveAuthMode: () => mockAuthMode ?? actual.getActiveAuthMode()
  };
});

describe('AuthenticationService', () => {
  const credentialsKey = 'mifosXCredentials';
  const twoFactorKey = 'mifosXTwoFactorAuthenticationToken';

  let service: AuthenticationService;
  let router: {
    url: string;
    navigate: jest.Mock;
    currentNavigation: jest.Mock;
    serializeUrl: jest.Mock;
    parseUrl: jest.Mock;
  };
  let interceptor: {
    setAuthorizationToken: jest.Mock;
    setTwoFactorAccessToken: jest.Mock;
    removeAuthorization: jest.Mock;
    removeTwoFactorAuthorization: jest.Mock;
  };
  let sessionSync: {
    broadcastSessionStorageChange: jest.Mock;
    onCrossTabLogin$: Subject<Storage>;
    onCrossTabLogout$: Subject<Storage>;
    onCrossTabTokenRefresh$: Subject<Storage>;
  };
  let idleTimeout: { startSignIn: jest.Mock; completeSignIn: jest.Mock; discardSignIn: jest.Mock };
  let oauth: {
    refreshToken: jest.Mock;
    getAccessToken: jest.Mock;
    getRefreshToken: jest.Mock;
    logOut: jest.Mock;
    tokenEndpoint?: string;
  };
  let creditBureauService: { signOut: jest.Mock };

  type StorageMock = Record<'getItem' | 'setItem' | 'removeItem' | 'clear', jest.Mock>;
  const storageMocks = (): StorageMock[] => [
    localStorage as unknown as StorageMock,
    sessionStorage as unknown as StorageMock
  ];

  /** The global setup stubs both storages with no-op mocks; back each with its own map here. */
  function useInMemoryStorage(): void {
    storageMocks().forEach((storage) => {
      const items = new Map<string, string>();
      storage.getItem.mockImplementation((key: string) => (items.has(key) ? items.get(key) : null));
      storage.setItem.mockImplementation((key: string, value: string) => items.set(key, String(value)));
      storage.removeItem.mockImplementation((key: string) => items.delete(key));
      storage.clear.mockImplementation(() => items.clear());
    });
  }

  /** Lets queued promise callbacks run, so a token request that was asked for has started. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    useInMemoryStorage();
    // A Basic Auth session kept for this tab only.
    sessionStorage.setItem(
      credentialsKey,
      JSON.stringify({ username: 'mifos', base64EncodedAuthenticationKey: 'a2V5' })
    );
    sessionStorage.setItem(twoFactorKey, JSON.stringify({ token: 'tfa', validTo: Date.now() + 60000 }));
    sessionStorage.setItem(TENANT_MASTER_CREDENTIALS_KEY, 'master');
    sessionStorage.setItem(CBILD_CREDENTIALS_KEY, 'cbild-token');
    sessionStorage.setItem(CBILD_USERNAME_KEY, 'analyst_user');
    sessionStorage.setItem(CBILD_LEGACY_ROLE_KEY, 'COMPLIANCE');

    router = {
      url: '/clients/1/general?tab=savings',
      navigate: jest.fn().mockResolvedValue(true),
      currentNavigation: jest.fn().mockReturnValue(null),
      serializeUrl: jest.fn((tree: UrlTree) => tree.toString()),
      parseUrl: jest.fn()
    };
    interceptor = {
      setAuthorizationToken: jest.fn(),
      setTwoFactorAccessToken: jest.fn(),
      removeAuthorization: jest.fn(),
      removeTwoFactorAuthorization: jest.fn()
    };
    sessionSync = {
      broadcastSessionStorageChange: jest.fn(),
      onCrossTabLogin$: new Subject<Storage>(),
      onCrossTabLogout$: new Subject<Storage>(),
      onCrossTabTokenRefresh$: new Subject<Storage>()
    };
    idleTimeout = { startSignIn: jest.fn(), completeSignIn: jest.fn(), discardSignIn: jest.fn() };
    oauth = {
      refreshToken: jest.fn(),
      getAccessToken: jest.fn(),
      getRefreshToken: jest.fn(),
      logOut: jest.fn()
    };
    creditBureauService = {
      signOut: jest.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        AuthenticationService,
        { provide: HttpClient, useValue: { post: jest.fn(), get: jest.fn(), put: jest.fn() } },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: AuthenticationInterceptor, useValue: interceptor },
        { provide: OAuthService, useValue: oauth },
        { provide: SessionSyncService, useValue: sessionSync },
        { provide: IdleTimeoutService, useValue: idleTimeout },
        { provide: CreditBureauService, useValue: creditBureauService },
        { provide: Router, useValue: router }
      ]
    });
    service = TestBed.inject(AuthenticationService);
  });

  afterEach(() => {
    storageMocks().forEach((storage) => [
        storage.getItem,
        storage.setItem,
        storage.removeItem,
        storage.clear
      ].forEach((mock) => mock.mockReset()));
  });

  describe('invalidateSession', () => {
    it('clears the credentials, the two-factor token, the tenant master key and CB-ILD session keys', () => {
      expect(service.isAuthenticated()).toBe(true);

      service.invalidateSession();

      expect(sessionStorage.getItem(credentialsKey)).toBeNull();
      expect(sessionStorage.getItem(twoFactorKey)).toBeNull();
      expect(sessionStorage.getItem(TENANT_MASTER_CREDENTIALS_KEY)).toBeNull();
      expect(sessionStorage.getItem(CBILD_CREDENTIALS_KEY)).toBeNull();
      expect(sessionStorage.getItem(CBILD_USERNAME_KEY)).toBeNull();
      expect(sessionStorage.getItem(CBILD_LEGACY_ROLE_KEY)).toBeNull();
      expect(creditBureauService.signOut).toHaveBeenCalledTimes(1);
      expect(interceptor.removeAuthorization).toHaveBeenCalled();
      expect(interceptor.removeTwoFactorAuthorization).toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(false);
      expect(service.getUserLoggedIn()).toBe(false);
    });

    it('sends the user to the login page with the current page as the return URL', () => {
      service.invalidateSession();

      expect(router.navigate).toHaveBeenCalledWith(['/login'], {
        replaceUrl: true,
        queryParams: { returnUrl: '/clients/1/general?tab=savings' }
      });
    });

    it('keeps the page being opened when a resolver is rejected mid-navigation', () => {
      router.currentNavigation.mockReturnValue({ extractedUrl: { toString: () => '/loans/9/general' } });

      service.invalidateSession();

      expect(router.navigate).toHaveBeenCalledWith(['/login'], {
        replaceUrl: true,
        queryParams: { returnUrl: '/loans/9/general' }
      });
    });

    it('does not keep the login page itself as the return URL', () => {
      router.url = '/login?returnUrl=%2Fclients';

      service.invalidateSession();

      expect(router.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true, queryParams: {} });
    });

    it('tells other tabs that the session ended', () => {
      service.invalidateSession();

      expect(sessionSync.broadcastSessionStorageChange).toHaveBeenCalledWith('LOGOUT');
    });

    it('ends the session only once for parallel rejections', () => {
      expect(service.invalidateSession()).toBe(true);
      expect(service.invalidateSession()).toBe(false);
      expect(service.invalidateSession()).toBe(false);

      expect(router.navigate).toHaveBeenCalledTimes(1);
      expect(sessionSync.broadcastSessionStorageChange).toHaveBeenCalledTimes(1);
    });

    it('does not contact the server, which already rejects the credentials', () => {
      service.invalidateSession();

      expect(TestBed.inject(HttpClient).post).not.toHaveBeenCalled();
    });

    it('ignores a late rejection of a request sent before the current session started', () => {
      const earlierSession = currentSessionEpoch() - 1;

      expect(service.invalidateSession(earlierSession)).toBe(false);

      expect(router.navigate).not.toHaveBeenCalled();
      expect(service.isAuthenticated()).toBe(true);
    });

    it('ends the session for a rejection of a request sent in it', () => {
      expect(service.invalidateSession(currentSessionEpoch())).toBe(true);
      expect(router.navigate).toHaveBeenCalledTimes(1);
    });
  });

  describe('refreshSession', () => {
    it('cannot refresh a Basic Auth session', () => {
      oauth.getRefreshToken.mockReturnValue('refresh');

      expect(service.canRefreshSession('/clients')).toBe(false);
    });

    it('shares one refresh between parallel callers and returns the new token', async () => {
      oauth.refreshToken.mockResolvedValue({});
      oauth.getAccessToken.mockReturnValue('new-token');

      const [
        first,
        second
      ] = await Promise.all([
        service.refreshSession(),
        service.refreshSession()
      ]);

      expect(oauth.refreshToken).toHaveBeenCalledTimes(1);
      expect(first).toEqual({ outcome: 'refreshed', accessToken: 'new-token' });
      expect(second).toEqual({ outcome: 'refreshed', accessToken: 'new-token' });
    });

    it('reports a refresh the provider refuses as rejected', async () => {
      oauth.refreshToken.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { error: 'invalid_grant' } }));

      await expect(service.refreshSession()).resolves.toEqual({ outcome: 'rejected' });
    });

    it.each([
      0,
      429,
      500,
      503
    ])('reports a token endpoint failure (HTTP %s) as unavailable, keeping the session', async (status) => {
      oauth.refreshToken.mockRejectedValue(new HttpErrorResponse({ status }));

      await expect(service.refreshSession()).resolves.toEqual({ outcome: 'unavailable' });
      expect(service.isAuthenticated()).toBe(true);
    });

    it('reports a refresh that cannot start as rejected instead of throwing', async () => {
      oauth.refreshToken.mockImplementation(() => {
        throw new Error("'tokenEndpoint' should not be null");
      });

      await expect(service.refreshSession()).resolves.toEqual({ outcome: 'rejected' });
    });

    it('does not let a request of a new session join the refresh of the one that ended', async () => {
      let completeFirst: () => void = () => undefined;
      oauth.refreshToken
        .mockReturnValueOnce(new Promise<void>((resolve) => (completeFirst = resolve)))
        .mockResolvedValueOnce({});
      oauth.getAccessToken.mockReturnValue('new-token');

      const first = service.refreshSession();
      await settle();
      expect(oauth.refreshToken).toHaveBeenCalledTimes(1);
      service.invalidateSession();
      const second = service.refreshSession();
      completeFirst();

      await expect(first).resolves.toEqual({ outcome: 'stale' });
      await expect(second).resolves.toEqual({ outcome: 'refreshed', accessToken: 'new-token' });
      expect(oauth.refreshToken).toHaveBeenCalledTimes(2);
    });

    it('ignores a refresh that completes after the session ended, without clearing tokens again', async () => {
      let completeRefresh: () => void = () => undefined;
      oauth.refreshToken.mockReturnValue(new Promise<void>((resolve) => (completeRefresh = resolve)));
      oauth.getAccessToken.mockReturnValue('late-token');

      const refresh = service.refreshSession();
      // The provider request is in flight when the session ends.
      await settle();
      expect(oauth.refreshToken).toHaveBeenCalledTimes(1);
      service.invalidateSession();
      oauth.logOut.mockClear();
      completeRefresh();

      await expect(refresh).resolves.toEqual({ outcome: 'stale' });
      expect(interceptor.setAuthorizationToken).not.toHaveBeenCalledWith('late-token');
      // Its tokens were never stored, so tokens a newer session may hold are left alone.
      expect(oauth.logOut).not.toHaveBeenCalled();
    });
  });

  describe('in OAuth2 mode', () => {
    const tokenEndpoint = 'https://auth.example.test/oauth2/token';
    let oauthEnabled: boolean;
    /** The library's own refreshToken(); the service replaces it with a shared wrapper. */
    let requestToken: jest.Mock;

    beforeEach(() => {
      oauthEnabled = environment.oauth.enabled;
      environment.oauth.enabled = true;
      // No stored session, so creating the service does not start a refresh.
      sessionStorage.clear();
      Object.assign(oauth, {
        configure: jest.fn(),
        setStorage: jest.fn(),
        loadDiscoveryDocumentAndTryLogin: jest.fn().mockResolvedValue(true),
        setupAutomaticSilentRefresh: jest.fn(),
        hasValidAccessToken: jest.fn().mockReturnValue(false),
        events: new Subject(),
        tokenEndpoint
      });
      oauth.getRefreshToken.mockReturnValue('refresh-token');
      requestToken = oauth.refreshToken;
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          AuthenticationService,
          { provide: HttpClient, useValue: { post: jest.fn(), get: jest.fn(), put: jest.fn() } },
          { provide: AlertService, useValue: { alert: jest.fn() } },
          { provide: TranslateService, useValue: { instant: (key: string) => key } },
          { provide: AuthenticationInterceptor, useValue: interceptor },
          { provide: OAuthService, useValue: oauth },
          { provide: SessionSyncService, useValue: sessionSync },
          { provide: IdleTimeoutService, useValue: idleTimeout },
          { provide: CreditBureauService, useValue: creditBureauService },
          { provide: Router, useValue: router }
        ]
      });
      service = TestBed.inject(AuthenticationService);
    });

    afterEach(() => {
      environment.oauth.enabled = oauthEnabled;
    });

    it('refreshes a session rejected on an API call', () => {
      expect(service.canRefreshSession('/fineract-provider/api/v1/clients')).toBe(true);
    });

    it('never refreshes when the token endpoint itself rejects the refresh', () => {
      expect(service.canRefreshSession(tokenEndpoint)).toBe(false);
      expect(service.canRefreshSession(`${tokenEndpoint}/`)).toBe(false);
    });

    it('does not refresh once the session has ended', () => {
      service.invalidateSession();

      expect(service.canRefreshSession('/fineract-provider/api/v1/clients')).toBe(false);
    });

    it('does not refresh before discovery has found the token endpoint', () => {
      oauth.tokenEndpoint = undefined;

      expect(service.canRefreshSession('/fineract-provider/api/v1/clients')).toBe(false);
    });

    it.each([
      'oauth2/token',
      '/oauth2/token'
    ])('recognises a relative token endpoint (%s) behind the API prefix', (endpoint) => {
      oauth.tokenEndpoint = endpoint;

      expect(service.canRefreshSession('https://fineract.example.test/fineract-provider/api/v1/oauth2/token')).toBe(
        false
      );
      expect(service.canRefreshSession('https://fineract.example.test/fineract-provider/api/v1/clients')).toBe(true);
    });

    it('matches an absolute token endpoint only on its own origin', () => {
      oauth.tokenEndpoint = 'https://issuer.example.test/clients';

      expect(service.isTokenEndpoint('https://issuer.example.test/clients/')).toBe(true);
      expect(service.isTokenEndpoint('https://api.example.test/fineract-provider/api/v1/clients')).toBe(false);
      expect(service.canRefreshSession('https://api.example.test/fineract-provider/api/v1/clients')).toBe(true);
    });

    it('keeps the token of a refresh started by an ended session out of the authorization header', async () => {
      let completeRefresh: () => void = () => undefined;
      requestToken.mockReturnValue(new Promise<void>((resolve) => (completeRefresh = resolve)));
      oauth.getAccessToken.mockReturnValue('late-token');
      const events = (oauth as unknown as { events: Subject<{ type: string }> }).events;

      service.refreshSession();
      await settle();
      expect(requestToken).toHaveBeenCalledTimes(1);
      service.invalidateSession();
      // The library emits this from inside refreshToken(), before its promise settles.
      events.next({ type: 'token_refreshed' });
      completeRefresh();

      expect(interceptor.setAuthorizationToken).not.toHaveBeenCalledWith('late-token');
    });

    it('keeps a newer session intact when a refresh of the previous one completes late', async () => {
      let completeRefresh: () => void = () => undefined;
      requestToken.mockReturnValue(new Promise<void>((resolve) => (completeRefresh = resolve)));
      const events = (oauth as unknown as { events: Subject<{ type: string }> }).events;
      const storage = (oauth as unknown as { setStorage: jest.Mock }).setStorage.mock.calls[0][0] as Storage;
      const tokenKeys = [
        'access_token',
        'refresh_token'
      ];
      // Like the library: the access token is whatever is stored, and logging out deletes it.
      oauth.getAccessToken.mockImplementation(() => storage.getItem('access_token'));
      oauth.logOut.mockImplementation(() => tokenKeys.forEach((key) => storage.removeItem(key)));

      const refresh = service.refreshSession();
      // The token request is sent before the session changes, so it is in flight across the change.
      await settle();
      expect(requestToken).toHaveBeenCalledTimes(1);

      // Another tab signs in as a different user while the refresh is still running.
      storage.setItem('access_token', 'newer-session-token');
      storage.setItem('refresh_token', 'newer-refresh-token');
      localStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({ username: 'other', accessToken: 'newer-session-token' })
      );
      (oauth as unknown as { hasValidAccessToken: jest.Mock }).hasValidAccessToken.mockReturnValue(true);
      sessionSync.onCrossTabLogin$.next(localStorage);
      await new Promise((resolve) => setTimeout(resolve));
      expect(service.getUserLoggedIn()).toBe(true);

      // The library writes the refreshed token and emits both events inside refreshToken().
      storage.setItem('access_token', 'stale-token');
      events.next({ type: 'token_received' });
      events.next({ type: 'token_refreshed' });
      completeRefresh();

      await expect(refresh).resolves.toEqual({ outcome: 'stale' });
      expect(storage.getItem('access_token')).toBe('newer-session-token');
      expect(storage.getItem('refresh_token')).toBe('newer-refresh-token');
      expect(interceptor.setAuthorizationToken).not.toHaveBeenCalledWith('stale-token');
      expect(oauth.logOut).not.toHaveBeenCalled();
    });

    it("shares one token request between the library's renewal and a rejected request", async () => {
      let completeRefresh: () => void = () => undefined;
      requestToken.mockReturnValue(new Promise<void>((resolve) => (completeRefresh = resolve)));
      oauth.getAccessToken.mockReturnValue('new-token');

      // Automatic renewal calls refreshToken() on the service instance.
      const renewal = (oauth.refreshToken as () => Promise<unknown>)();
      const refresh = service.refreshSession();
      await new Promise((resolve) => setTimeout(resolve));
      completeRefresh();

      await renewal;
      await expect(refresh).resolves.toEqual({ outcome: 'refreshed', accessToken: 'new-token' });
      expect(requestToken).toHaveBeenCalledTimes(1);
    });

    it("keeps the tokens of the library's own renewal out of a session that started meanwhile", async () => {
      let completeRenewal: () => void = () => undefined;
      requestToken.mockReturnValue(new Promise<void>((resolve) => (completeRenewal = resolve)));
      oauth.getAccessToken.mockReturnValue('late-token');
      const events = (oauth as unknown as { events: Subject<{ type: string }> }).events;
      const storage = (oauth as unknown as { setStorage: jest.Mock }).setStorage.mock.calls[0][0] as Storage;

      // Automatic renewal runs while no API request has been rejected.
      const renewal = (oauth.refreshToken as () => Promise<unknown>)();
      await settle();
      expect(requestToken).toHaveBeenCalledTimes(1);
      service.logout().subscribe();

      // The library stores the renewed tokens and emits its events before the request settles.
      storage.setItem('access_token', 'late-token');
      events.next({ type: 'token_received' });
      events.next({ type: 'token_refreshed' });
      completeRenewal();
      await renewal;

      expect(localStorage.getItem('access_token')).toBeNull();
      expect(interceptor.setAuthorizationToken).not.toHaveBeenCalledWith('late-token');
    });

    /** Stores tokens the way another tab does, in the shared storage, and makes the provider refuse this tab. */
    function otherTabStores(tokens: { access: string; refresh: string; renewedFrom?: string }): void {
      const storage = (oauth as unknown as { setStorage: jest.Mock }).setStorage.mock.calls[0][0] as Storage;
      storage.setItem('refresh_token', 'shared-refresh-token');
      oauth.getRefreshToken.mockImplementation(() => storage.getItem('refresh_token'));
      oauth.getAccessToken.mockImplementation(() => storage.getItem('access_token'));
      requestToken.mockImplementation(() => {
        localStorage.setItem('access_token', tokens.access);
        localStorage.setItem('refresh_token', tokens.refresh);
        if (tokens.renewedFrom) {
          localStorage.setItem('mifosXOAuthRenewedFrom', tokens.renewedFrom);
        } else {
          localStorage.removeItem('mifosXOAuthRenewedFrom');
        }
        return Promise.reject(new HttpErrorResponse({ status: 400, error: { error: 'invalid_grant' } }));
      });
    }

    it('keeps the session when another tab renewed it first with the same single-use refresh token', async () => {
      otherTabStores({
        access: 'other-tab-token',
        refresh: 'rotated-refresh-token',
        renewedFrom: 'shared-refresh-token'
      });

      await expect(service.refreshSession()).resolves.toEqual({
        outcome: 'refreshed',
        accessToken: 'other-tab-token'
      });
      expect(oauth.logOut).not.toHaveBeenCalled();
    });

    it('does not take over tokens another tab stored for a new sign-in', async () => {
      otherTabStores({ access: 'other-user-token', refresh: 'other-user-refresh-token' });

      await expect(service.refreshSession()).resolves.toEqual({ outcome: 'rejected' });
      expect(interceptor.setAuthorizationToken).not.toHaveBeenCalledWith('other-user-token');
    });

    it('records which refresh token a renewal replaced, and forgets it for tokens from a sign-in', async () => {
      const storage = (oauth as unknown as { setStorage: jest.Mock }).setStorage.mock.calls[0][0] as Storage;
      oauth.getRefreshToken.mockReturnValue('first-refresh-token');
      requestToken.mockImplementation(() => {
        storage.setItem('refresh_token', 'second-refresh-token');
        return Promise.resolve({});
      });

      await (oauth.refreshToken as () => Promise<unknown>)();
      expect(localStorage.getItem('mifosXOAuthRenewedFrom')).toBe('first-refresh-token');

      storage.setItem('refresh_token', 'sign-in-refresh-token');
      expect(localStorage.getItem('mifosXOAuthRenewedFrom')).toBeNull();
    });

    it('restores the session again after the token endpoint could not be reached', async () => {
      jest.useFakeTimers();
      try {
        localStorage.setItem('mifosXCredentials', JSON.stringify({ username: 'mifos', accessToken: 'old' }));
        const discovery = (oauth as unknown as { loadDiscoveryDocumentAndTryLogin: jest.Mock })
          .loadDiscoveryDocumentAndTryLogin;
        discovery.mockResolvedValue(true);
        requestToken.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 })).mockResolvedValueOnce({});
        oauth.getAccessToken.mockReturnValue('renewed-token');
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
          providers: [
            AuthenticationService,
            { provide: HttpClient, useValue: { post: jest.fn(), get: jest.fn(), put: jest.fn() } },
            { provide: AlertService, useValue: { alert: jest.fn() } },
            { provide: TranslateService, useValue: { instant: (key: string) => key } },
            { provide: AuthenticationInterceptor, useValue: interceptor },
            { provide: OAuthService, useValue: oauth },
            { provide: SessionSyncService, useValue: sessionSync },
            { provide: IdleTimeoutService, useValue: idleTimeout },
            { provide: CreditBureauService, useValue: creditBureauService },
            { provide: Router, useValue: router }
          ]
        });
        const restored = TestBed.inject(AuthenticationService);
        await jest.advanceTimersByTimeAsync(0);
        expect(restored.getUserLoggedIn()).toBe(false);

        await jest.advanceTimersByTimeAsync(30000);

        expect(requestToken).toHaveBeenCalledTimes(2);
        expect(restored.getUserLoggedIn()).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });

    it('reports the refresh as rejected when the refresh token it used is still the stored one', async () => {
      oauth.getRefreshToken.mockReturnValue('refresh-token');
      oauth.getAccessToken.mockReturnValue('old-token');
      requestToken.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { error: 'invalid_grant' } }));

      await expect(service.refreshSession()).resolves.toEqual({ outcome: 'rejected' });
    });

    it('does not send a refresh for a session that ended before the request started', async () => {
      const refresh = service.refreshSession();
      service.invalidateSession();

      await expect(refresh).resolves.toEqual({ outcome: 'stale' });
      expect(requestToken).not.toHaveBeenCalled();
    });

    it('starts a new token request for a new session instead of joining the old one', async () => {
      requestToken.mockReturnValue(new Promise<void>(() => undefined));

      (oauth.refreshToken as () => Promise<unknown>)();
      await new Promise((resolve) => setTimeout(resolve));
      nextSessionEpoch();
      (oauth.refreshToken as () => Promise<unknown>)();
      await new Promise((resolve) => setTimeout(resolve));

      expect(requestToken).toHaveBeenCalledTimes(2);
    });
  });

  describe('cross-tab credential changes', () => {
    it('starts a new session when another tab signs in as a different user', () => {
      const before = currentSessionEpoch();
      sessionStorage.setItem(
        credentialsKey,
        JSON.stringify({ username: 'other', base64EncodedAuthenticationKey: 'b3Ro' })
      );

      sessionSync.onCrossTabTokenRefresh$.next(sessionStorage);

      expect(currentSessionEpoch()).not.toBe(before);
      expect(creditBureauService.signOut).toHaveBeenCalledTimes(1);
    });

    it('keeps the session when another tab only refreshes the same user', () => {
      const before = currentSessionEpoch();

      sessionSync.onCrossTabTokenRefresh$.next(sessionStorage);

      expect(currentSessionEpoch()).toBe(before);
      expect(creditBureauService.signOut).not.toHaveBeenCalled();
    });

    it('ends the CB-ILD session on cross-tab LOGIN when the Fineract identity changes', () => {
      sessionStorage.setItem(
        credentialsKey,
        JSON.stringify({ username: 'different_user', base64EncodedAuthenticationKey: 'ZGlmZg==' })
      );

      sessionSync.onCrossTabLogin$.next(sessionStorage);

      expect(creditBureauService.signOut).toHaveBeenCalledTimes(1);
    });

    it('keeps the CB-ILD session on cross-tab LOGIN for the same Fineract identity', () => {
      sessionSync.onCrossTabLogin$.next(sessionStorage);

      expect(creditBureauService.signOut).not.toHaveBeenCalled();
    });

    describe('with sign-in ids', () => {
      const signIn = (sessionId: string, key = 'a2V5') =>
        sessionStorage.setItem(
          credentialsKey,
          JSON.stringify({ username: 'mifos', base64EncodedAuthenticationKey: key, sessionId })
        );

      beforeEach(() => {
        signIn('first-sign-in');
        sessionSync.onCrossTabLogin$.next(sessionStorage);
      });

      it('starts a new session when another tab signs in again as the same user', () => {
        const before = currentSessionEpoch();
        signIn('second-sign-in');

        sessionSync.onCrossTabTokenRefresh$.next(sessionStorage);

        expect(currentSessionEpoch()).not.toBe(before);
      });

      it('keeps the session when another tab refreshes the same sign-in', () => {
        const before = currentSessionEpoch();
        signIn('first-sign-in', 'cmVmcmVzaGVk');

        sessionSync.onCrossTabTokenRefresh$.next(sessionStorage);

        expect(currentSessionEpoch()).toBe(before);
      });
    });
  });

  describe('resetPassword', () => {
    it('does not sign in again when the session ended while the password was being changed', () => {
      const http = TestBed.inject(HttpClient) as unknown as { put: jest.Mock; post: jest.Mock };
      const response$ = new Subject<unknown>();
      http.put.mockReturnValue(response$);
      (service as unknown as { credentials: unknown }).credentials = { userId: 1, username: 'mifos' };
      const alert = TestBed.inject(AlertService).alert as jest.Mock;

      service.resetPassword({ password: 'new', repeatPassword: 'new' }).subscribe();
      service.invalidateSession();
      expect(() => response$.next({})).not.toThrow();

      expect(http.put).toHaveBeenCalledWith('/users/1', expect.anything());
      expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'errors.auth.passwordReset.type' }));
      expect(http.post).not.toHaveBeenCalled();
    });

    it('signs in with the new password when the session is still current', () => {
      const http = TestBed.inject(HttpClient) as unknown as { put: jest.Mock; post: jest.Mock };
      http.put.mockReturnValue(of({}));
      http.post.mockReturnValue(new Subject());
      (service as unknown as { credentials: unknown }).credentials = { userId: 1, username: 'mifos' };

      service.resetPassword({ password: 'new', repeatPassword: 'new' }).subscribe();

      expect(http.post).toHaveBeenCalledWith(
        '/authentication',
        expect.objectContaining({ username: 'mifos', password: 'new' })
      );
    });
  });

  describe('idle period', () => {
    function respondToLogin(response: object): void {
      const http = TestBed.inject(HttpClient) as unknown as { post: jest.Mock };
      http.post.mockReturnValue(of(response));
    }

    it('keeps the idle period of a restored session', () => {
      // beforeEach restored the stored session.
      expect(service.isAuthenticated()).toBe(true);
      expect(idleTimeout.startSignIn).not.toHaveBeenCalled();
      expect(idleTimeout.completeSignIn).not.toHaveBeenCalled();
    });

    it('starts a new idle period on a new sign-in, before announcing it', () => {
      respondToLogin({ username: 'mifos', base64EncodedAuthenticationKey: 'bWlmb3M6cGFzc3dvcmQ=' });
      const startedBeforeAnnounced: boolean[] = [];
      service.isAuthenticated$.subscribe(() =>
        startedBeforeAnnounced.push(idleTimeout.startSignIn.mock.calls.length > 0)
      );

      service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();

      expect(idleTimeout.startSignIn).toHaveBeenCalledTimes(1);
      expect(startedBeforeAnnounced[startedBeforeAnnounced.length - 1]).toBe(true);
    });

    it('shares the sign-in with other tabs before storing its credentials', () => {
      respondToLogin({ username: 'mifos', base64EncodedAuthenticationKey: 'bWlmb3M6cGFzc3dvcmQ=' });
      const sharedBeforeStored: boolean[] = [];
      sessionSync.broadcastSessionStorageChange.mockImplementation(() =>
        sharedBeforeStored.push(idleTimeout.completeSignIn.mock.calls.length > 0)
      );

      service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();

      expect(idleTimeout.completeSignIn).toHaveBeenCalledTimes(1);
      expect(sharedBeforeStored).toEqual([true]);
    });

    it('keeps the id of a sign-in waiting for its second factor once it completes', () => {
      respondToLogin({
        username: 'mifos',
        base64EncodedAuthenticationKey: 'bWlmb3M6cGFzc3dvcmQ=',
        isTwoFactorAuthenticationRequired: true
      });
      service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();
      const pending = service.currentSignIn;
      expect(pending).toBeTruthy();

      respondToLogin({ token: 'tfa', validTo: Date.now() + 60000 });
      service.validateOTP('123456').subscribe();

      expect(service.currentSignIn).toBe(pending);
    });

    describe('when another tab signs in while a sign-in here waits for its second factor', () => {
      const otherTabSignIn = () =>
        sessionStorage.setItem(
          credentialsKey,
          JSON.stringify({ username: 'other', base64EncodedAuthenticationKey: 'b3Ro', sessionId: 'other-tab' })
        );

      beforeEach(() => {
        respondToLogin({
          username: 'mifos',
          base64EncodedAuthenticationKey: 'bWlmb3M6cGFzc3dvcmQ=',
          isTwoFactorAuthenticationRequired: true
        });
        service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();
        expect(service.currentSignIn).not.toBe('other-tab');
      });

      it('reports the other tab sign-in once it is taken over', () => {
        otherTabSignIn();

        sessionSync.onCrossTabLogin$.next(sessionStorage);

        expect(service.currentSignIn).toBe('other-tab');
        expect(idleTimeout.discardSignIn).toHaveBeenCalledTimes(1);
      });

      it('reports the other tab sign-in when it arrives as a new sign-in over this session', () => {
        otherTabSignIn();

        sessionSync.onCrossTabTokenRefresh$.next(sessionStorage);

        expect(service.currentSignIn).toBe('other-tab');
        expect(idleTimeout.discardSignIn).toHaveBeenCalledTimes(1);
      });

      it('forgets the pending sign-in when another tab signs out', () => {
        sessionSync.onCrossTabLogout$.next(sessionStorage);

        expect(service.currentSignIn).toBeNull();
      });
    });

    it('keeps the idle time when another tab only shares the same sign-in again', () => {
      // beforeEach restored the stored session; another tab sends a copy of it.
      sessionSync.onCrossTabLogin$.next(sessionStorage);

      expect(idleTimeout.discardSignIn).not.toHaveBeenCalled();
    });

    it('forgets a sign-in waiting for its second factor on logout', () => {
      respondToLogin({
        username: 'mifos',
        base64EncodedAuthenticationKey: 'bWlmb3M6cGFzc3dvcmQ=',
        isTwoFactorAuthenticationRequired: true
      });
      service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();

      service.logout().subscribe();

      expect(service.currentSignIn).toBeNull();
    });

    it('does not share a sign-in that still needs a second factor', () => {
      respondToLogin({
        username: 'mifos',
        base64EncodedAuthenticationKey: 'bWlmb3M6cGFzc3dvcmQ=',
        isTwoFactorAuthenticationRequired: true
      });

      service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();

      expect(idleTimeout.startSignIn).toHaveBeenCalledTimes(1);
      expect(idleTimeout.completeSignIn).not.toHaveBeenCalled();
    });
  });

  describe('validateOTP', () => {
    it('ignores a one-time password accepted after the login it completes was ended', () => {
      const http = TestBed.inject(HttpClient) as unknown as { post: jest.Mock };
      const response$ = new Subject<unknown>();
      http.post.mockReturnValue(response$);
      (service as unknown as { credentials: unknown }).credentials = { username: 'mifos', shouldRenewPassword: false };
      // Restoring the stored session in beforeEach already set a two-factor token.
      interceptor.setTwoFactorAccessToken.mockClear();

      service.validateOTP('123456').subscribe();
      service.invalidateSession();
      sessionStorage.clear();
      response$.next({ token: 'tfa', validTo: Date.now() + 60000 });

      expect(interceptor.setTwoFactorAccessToken).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(credentialsKey)).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
    });

    it('shares the sign-in with other tabs once the second factor is accepted', () => {
      const http = TestBed.inject(HttpClient) as unknown as { post: jest.Mock };
      http.post.mockReturnValue(of({ token: 'tfa', validTo: Date.now() + 60000 }));
      (service as unknown as { credentials: unknown }).credentials = { username: 'mifos', shouldRenewPassword: false };

      service.validateOTP('123456').subscribe();

      expect(idleTimeout.completeSignIn).toHaveBeenCalledTimes(1);
    });
  });

  describe('OAuth return URL', () => {
    const returnUrlKey = 'mifosXOAuthReturnUrl';
    const urlSerializer = new DefaultUrlSerializer();

    function createService(options: { authMode: AuthMode; url?: string }): {
      service: AuthenticationService;
      oauthService: { initCodeFlow: jest.Mock };
      http: { post: jest.Mock };
      router: { url: string };
    } {
      mockAuthMode = options.authMode;

      const oauthService = {
        configure: jest.fn(),
        setStorage: jest.fn(),
        loadDiscoveryDocumentAndTryLogin: jest.fn(() => Promise.resolve(true)),
        setupAutomaticSilentRefresh: jest.fn(),
        events: new Subject(),
        initCodeFlow: jest.fn(),
        refreshToken: jest.fn(),
        getRefreshToken: jest.fn()
      };
      const http = { post: jest.fn(() => new Subject()) };
      const url = options.url ?? '/login';
      const router = {
        url,
        parseUrl: (value: string) => urlSerializer.parse(value),
        navigate: jest.fn(),
        navigateByUrl: jest.fn()
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: HttpClient, useValue: http },
          { provide: AlertService, useValue: { alert: jest.fn() } },
          {
            provide: AuthenticationInterceptor,
            useValue: { setAuthorizationToken: jest.fn(), setTwoFactorAccessToken: jest.fn() }
          },
          { provide: OAuthService, useValue: oauthService },
          { provide: TranslateService, useValue: { instant: (key: string) => key } },
          {
            provide: SessionSyncService,
            useValue: {
              onCrossTabLogin$: new Subject(),
              onCrossTabLogout$: new Subject(),
              onCrossTabTokenRefresh$: new Subject()
            }
          },
          {
            provide: IdleTimeoutService,
            useValue: { startSignIn: jest.fn(), completeSignIn: jest.fn(), discardSignIn: jest.fn() }
          },
          { provide: CreditBureauService, useValue: { signOut: jest.fn() } },
          { provide: Router, useValue: router }
        ]
      });

      const service = TestBed.runInInjectionContext(() => new AuthenticationService());
      return { service, oauthService, http, router };
    }

    beforeEach(() => {
      // These tests start without a stored session.
      sessionStorage.clear();
    });

    afterEach(() => {
      mockAuthMode = undefined;
    });

    it('should keep the return URL across the OAuth redirect and use it once', async () => {
      const { service, oauthService } = createService({
        authMode: AuthMode.OAuth2,
        url: '/login?returnUrl=%2Floans%2F9%2Fgeneral'
      });

      await firstValueFrom(service.login());

      expect(oauthService.initCodeFlow).toHaveBeenCalled();
      expect(sessionStorage.getItem(returnUrlKey)).toBe('/loans/9/general');

      // The page reloads on the way back from the authorization server.
      const { service: afterRedirect } = createService({ authMode: AuthMode.OAuth2, url: '/callback' });
      expect(afterRedirect.consumeOAuthReturnUrl()).toBe('/loans/9/general');
      expect(afterRedirect.consumeOAuthReturnUrl()).toBe('/home');
      expect(sessionStorage.getItem(returnUrlKey)).toBeNull();
    });

    it('should keep the return URL when the route changes while discovery is pending', async () => {
      const { service, router } = createService({
        authMode: AuthMode.OAuth2,
        url: '/login?returnUrl=%2Floans%2F9%2Fgeneral'
      });

      const login = firstValueFrom(service.login());
      // A login in another tab moves this tab off the login page before discovery resolves.
      router.url = '/clients';
      await login;

      expect(sessionStorage.getItem(returnUrlKey)).toBe('/loans/9/general');
    });

    it('should not keep an unsafe return URL', async () => {
      const { service } = createService({
        authMode: AuthMode.OIDC,
        url: '/login?returnUrl=%2F%2Fevil.example.com'
      });

      await firstValueFrom(service.login());

      expect(sessionStorage.getItem(returnUrlKey)).toBeNull();
      expect(service.consumeOAuthReturnUrl()).toBe('/home');
    });

    it('should fall back to the dashboard for an unsafe stored value', () => {
      const { service } = createService({ authMode: AuthMode.OAuth2, url: '/callback' });
      sessionStorage.setItem(returnUrlKey, 'https://evil.example.com');

      expect(service.consumeOAuthReturnUrl()).toBe('/home');
      expect(sessionStorage.getItem(returnUrlKey)).toBeNull();
    });

    it('should clear a stale return URL when signing in without one', async () => {
      sessionStorage.setItem(returnUrlKey, '/clients');
      const { service } = createService({ authMode: AuthMode.OAuth2, url: '/login' });

      await firstValueFrom(service.login());

      expect(sessionStorage.getItem(returnUrlKey)).toBeNull();
    });

    it('should leave Basic login unchanged', () => {
      const { service, oauthService, http } = createService({
        authMode: AuthMode.Basic,
        url: '/login?returnUrl=%2Fclients'
      });

      service.login({ username: 'mifos', password: 'password', remember: false }).subscribe();

      expect(http.post).toHaveBeenCalledWith('/authentication', {
        username: 'mifos',
        password: 'password',
        remember: false
      });
      expect(oauthService.initCodeFlow).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(returnUrlKey)).toBeNull();
    });
  });
});

const CREDENTIALS_KEY = 'mifosXCredentials';
const TWO_FACTOR_KEY = 'mifosXTwoFactorAuthenticationToken';

/* An in-memory map backs both localStorage and sessionStorage while these tests run,
   so the session is found whichever storage the "Remember me" choice selects. */
let store: Map<string, string>;

const mockInterceptor = {
  setAuthorizationToken: jest.fn(),
  setTwoFactorAccessToken: jest.fn(),
  removeAuthorization: jest.fn(),
  removeTwoFactorAuthorization: jest.fn()
};

const mockSessionSync = {
  onCrossTabLogin$: new Subject<Storage>(),
  onCrossTabLogout$: new Subject<Storage>(),
  onCrossTabTokenRefresh$: new Subject<Storage>(),
  broadcastSessionStorageChange: jest.fn()
};

const mockOAuthService = {
  configure: jest.fn(),
  setStorage: jest.fn(),
  loadDiscoveryDocumentAndTryLogin: jest.fn(() => Promise.resolve(false)),
  setupAutomaticSilentRefresh: jest.fn(),
  events: of(),
  hasValidAccessToken: jest.fn(() => false),
  getRefreshToken: jest.fn(() => null as string | null),
  getAccessToken: jest.fn(() => null as string | null),
  refreshToken: jest.fn(() => Promise.resolve({})),
  logOut: jest.fn()
};

const mockAlertService = { alert: jest.fn() };

const mockRouter = { url: '/profile', navigate: jest.fn(), navigateByUrl: jest.fn() };

const storedCredentials = () => ({
  userId: 1,
  username: 'mifos',
  authenticated: true,
  base64EncodedAuthenticationKey: 'b2xkLWtleQ==',
  officeId: 1,
  officeName: 'Head Office',
  permissions: ['ALL_FUNCTIONS'],
  roles: [] as unknown[],
  shouldRenewPassword: false,
  rememberMe: false
});

describe('AuthenticationService changeOwnPassword', () => {
  let service: AuthenticationService;
  let httpMock: HttpTestingController;

  const createService = (authMode: AuthMode) => {
    mockAuthMode = authMode;
    TestBed.configureTestingModule({
      providers: [
        AuthenticationService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthenticationInterceptor, useValue: mockInterceptor },
        { provide: SessionSyncService, useValue: mockSessionSync },
        { provide: OAuthService, useValue: mockOAuthService },
        { provide: AlertService, useValue: mockAlertService },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: Router, useValue: mockRouter }
      ]
    });
    service = TestBed.inject(AuthenticationService);
    httpMock = TestBed.inject(HttpTestingController);
  };

  beforeEach(() => {
    store = new Map<string, string>();
    store.set(CREDENTIALS_KEY, JSON.stringify(storedCredentials()));
    store.set(TWO_FACTOR_KEY, JSON.stringify({ token: '2fa-token', validTo: Date.now() + 60000 }));
    [
      localStorage,
      sessionStorage
    ].forEach((storage) => {
      (storage.getItem as jest.Mock).mockImplementation((key: string) => store.get(key) ?? null);
      (storage.setItem as jest.Mock).mockImplementation((key: string, value: string) => store.set(key, value));
      (storage.removeItem as jest.Mock).mockImplementation((key: string) => store.delete(key));
    });
  });

  afterEach(() => {
    httpMock.verify();
    [
      localStorage,
      sessionStorage
    ].forEach((storage) => {
      (storage.getItem as jest.Mock).mockReset();
      (storage.setItem as jest.Mock).mockReset();
      (storage.removeItem as jest.Mock).mockReset();
    });
  });

  describe('changeOwnPassword with Basic authentication', () => {
    const passwords = { password: 'new-password', repeatPassword: 'new-password' };

    beforeEach(() => createService(AuthMode.Basic));

    it('changes the password, ends the session and goes to the login page', () => {
      const done = jest.fn();
      service.changeOwnPassword(1, passwords).subscribe(done);

      const update = httpMock.expectOne('/users/1');
      expect(update.request.method).toBe('PUT');
      expect(update.request.body).toEqual(passwords);
      update.flush({ resourceId: 1 });
      const invalidate = httpMock.expectOne('/twofactor/invalidate');
      expect(invalidate.request.body).toEqual({ token: '2fa-token' });
      expect(invalidate.request.headers.get('Authorization')).toBe(`Basic ${btoa('mifos:new-password')}`);
      expect(invalidate.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
      invalidate.flush({});

      httpMock.expectNone('/authentication');
      expect(mockAlertService.alert).toHaveBeenCalledWith({
        type: 'errors.auth.passwordReset.type',
        message: 'errors.auth.passwordReset.message'
      });
      expect(mockInterceptor.removeAuthorization).toHaveBeenCalled();
      expect(mockInterceptor.removeTwoFactorAuthorization).toHaveBeenCalled();
      expect(store.has(CREDENTIALS_KEY)).toBe(false);
      expect(store.has(TWO_FACTOR_KEY)).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
      expect(done).toHaveBeenCalledWith({ resourceId: 1 });
    });

    it('still goes to the login page when invalidating the two-factor token is rejected', () => {
      const done = jest.fn();
      service.changeOwnPassword(1, passwords).subscribe(done);

      httpMock.expectOne('/users/1').flush({});
      httpMock.expectOne('/twofactor/invalidate').flush({}, { status: 401, statusText: 'Unauthorized' });
      httpMock.expectNone('/twofactor/invalidate');

      expect(done).toHaveBeenCalled();
      expect(store.has(CREDENTIALS_KEY)).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    });

    it('keeps the session when the password update fails', () => {
      const error = jest.fn();
      service.changeOwnPassword(1, passwords).subscribe({ error });

      httpMock.expectOne('/users/1').flush({}, { status: 403, statusText: 'Forbidden' });

      expect(error).toHaveBeenCalled();
      expect(mockAlertService.alert).not.toHaveBeenCalled();
      expect(mockInterceptor.removeAuthorization).not.toHaveBeenCalled();
      expect(JSON.parse(store.get(CREDENTIALS_KEY)).base64EncodedAuthenticationKey).toBe('b2xkLWtleQ==');
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });
  });

  describe('changeOwnPassword with OAuth2', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(window, 'open').mockReturnValue(null);
      createService(AuthMode.OAuth2);
    });

    afterEach(() => {
      jest.useRealTimers();
      (window.open as jest.Mock).mockRestore();
    });

    it('ends the session through the OAuth2 logout, which goes to the login page itself', () => {
      service.changeOwnPassword(1, { password: 'x', repeatPassword: 'x' }).subscribe();

      httpMock.expectOne('/users/1').flush({ resourceId: 1 });
      httpMock.match('/twofactor/invalidate').forEach((request) => request.flush({}));

      expect(mockOAuthService.logOut).toHaveBeenCalledWith(true);
      expect(store.has(CREDENTIALS_KEY)).toBe(false);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });
  });

  describe('corrupted storage JSON handling', () => {
    beforeEach(() => {
      mockInterceptor.removeTwoFactorAuthorization.mockClear();
      createService(AuthMode.Basic);
    });

    it('returns null from getCredentials and false from isAuthenticated when credentials JSON is corrupted', () => {
      store.set(CREDENTIALS_KEY, '{invalid-json');

      expect(() => service.getCredentials()).not.toThrow();
      expect(service.getCredentials()).toBeNull();
      expect(() => service.isAuthenticated()).not.toThrow();
      expect(service.isAuthenticated()).toBe(false);
    });

    it('treats corrupted two-factor token JSON as absent in twoFactorAccessTokenIsValid and logout', () => {
      store.set(TWO_FACTOR_KEY, '{invalid-json');

      expect(() => service.twoFactorAccessTokenIsValid()).not.toThrow();
      expect(service.twoFactorAccessTokenIsValid()).toBe(true);

      expect(() => service.logout()).not.toThrow();
      httpMock.expectNone('/twofactor/invalidate');
      expect(mockInterceptor.removeTwoFactorAuthorization).toHaveBeenCalledTimes(1);
      expect(store.has(CREDENTIALS_KEY)).toBe(false);
      expect(store.has(TWO_FACTOR_KEY)).toBe(false);
    });

    it('clears the two-factor header on logout when no two-factor token is stored', () => {
      store.delete(TWO_FACTOR_KEY);

      service.logout();
      httpMock.expectNone('/twofactor/invalidate');
      expect(mockInterceptor.removeTwoFactorAuthorization).toHaveBeenCalledTimes(1);
      expect(store.has(CREDENTIALS_KEY)).toBe(false);
    });
  });
});
