/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router, UrlTree } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { OAuthService } from 'angular-oauth2-oidc';
import { Subject, of } from 'rxjs';

import { AuthenticationService } from './authentication.service';
import { AuthenticationInterceptor } from './authentication.interceptor';
import { SessionSyncService } from './session-sync.service';
import { AlertService } from '../alert/alert.service';
import { TENANT_MASTER_CREDENTIALS_KEY } from 'app/system/tenant-management/models/tenant.model';
import { environment } from '../../../environments/environment';
import { currentSessionEpoch, nextSessionEpoch } from './session-epoch';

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
  let oauth: {
    refreshToken: jest.Mock;
    getAccessToken: jest.Mock;
    getRefreshToken: jest.Mock;
    logOut: jest.Mock;
    tokenEndpoint?: string;
  };

  /** The global setup stubs both storages with one set of no-op mocks; back them with a map here. */
  function useInMemoryStorage(): void {
    const items = new Map<string, string>();
    const storage = sessionStorage as unknown as Record<'getItem' | 'setItem' | 'removeItem' | 'clear', jest.Mock>;
    storage.getItem.mockImplementation((key: string) => (items.has(key) ? items.get(key) : null));
    storage.setItem.mockImplementation((key: string, value: string) => items.set(key, String(value)));
    storage.removeItem.mockImplementation((key: string) => items.delete(key));
    storage.clear.mockImplementation(() => items.clear());
  }

  beforeEach(() => {
    useInMemoryStorage();
    // A Basic Auth session kept for this tab only.
    sessionStorage.setItem(
      credentialsKey,
      JSON.stringify({ username: 'mifos', base64EncodedAuthenticationKey: 'a2V5' })
    );
    sessionStorage.setItem(twoFactorKey, JSON.stringify({ token: 'tfa', validTo: Date.now() + 60000 }));
    sessionStorage.setItem(TENANT_MASTER_CREDENTIALS_KEY, 'master');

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
    oauth = {
      refreshToken: jest.fn(),
      getAccessToken: jest.fn(),
      getRefreshToken: jest.fn(),
      logOut: jest.fn()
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
        { provide: Router, useValue: router }
      ]
    });
    service = TestBed.inject(AuthenticationService);
  });

  afterEach(() => {
    const storage = sessionStorage as unknown as Record<'getItem' | 'setItem' | 'removeItem' | 'clear', jest.Mock>;
    [
      storage.getItem,
      storage.setItem,
      storage.removeItem,
      storage.clear
    ].forEach((mock) => mock.mockReset());
  });

  describe('invalidateSession', () => {
    it('clears the credentials, the two-factor token and the tenant master key', () => {
      expect(service.isAuthenticated()).toBe(true);

      service.invalidateSession();

      expect(sessionStorage.getItem(credentialsKey)).toBeNull();
      expect(sessionStorage.getItem(twoFactorKey)).toBeNull();
      expect(sessionStorage.getItem(TENANT_MASTER_CREDENTIALS_KEY)).toBeNull();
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

    it('keeps the token of a refresh started by an ended session out of the authorization header', () => {
      let completeRefresh: () => void = () => undefined;
      requestToken.mockReturnValue(new Promise<void>((resolve) => (completeRefresh = resolve)));
      oauth.getAccessToken.mockReturnValue('late-token');
      const events = (oauth as unknown as { events: Subject<{ type: string }> }).events;

      service.refreshSession();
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
    });

    it('keeps the session when another tab only refreshes the same user', () => {
      const before = currentSessionEpoch();

      sessionSync.onCrossTabTokenRefresh$.next(sessionStorage);

      expect(currentSessionEpoch()).toBe(before);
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
  });
});
