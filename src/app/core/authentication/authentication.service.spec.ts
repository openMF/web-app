/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, DefaultUrlSerializer } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { OAuthService } from 'angular-oauth2-oidc';
import { firstValueFrom, Subject } from 'rxjs';

import { AlertService } from '../alert/alert.service';
import { AuthenticationInterceptor } from './authentication.interceptor';
import { AuthenticationService } from './authentication.service';
import { AuthMode } from './oauth.config';
import { SessionSyncService } from './session-sync.service';

let mockAuthMode: AuthMode = AuthMode.Basic;

jest.mock('./oauth.config', () => ({
  ...jest.requireActual('./oauth.config'),
  getActiveAuthMode: () => mockAuthMode,
  getOAuthConfig: () => ({})
}));

describe('AuthenticationService', () => {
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
      initCodeFlow: jest.fn()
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
        { provide: Router, useValue: router }
      ]
    });

    const service = TestBed.runInInjectionContext(() => new AuthenticationService());
    return { service, oauthService, http, router };
  }

  beforeEach(() => {
    // The global Jest setup stubs Web Storage; back it with a map so values survive between calls.
    const store = new Map<string, string>();
    (sessionStorage.getItem as jest.Mock).mockImplementation((key: string) => store.get(key) ?? null);
    (sessionStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) =>
      store.set(key, String(value))
    );
    (sessionStorage.removeItem as jest.Mock).mockImplementation((key: string) => store.delete(key));
    (sessionStorage.clear as jest.Mock).mockImplementation(() => store.clear());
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
