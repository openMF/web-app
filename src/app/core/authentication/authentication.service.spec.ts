/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { OAuthService } from 'angular-oauth2-oidc';
import { Subject, of } from 'rxjs';

import { AuthenticationService } from './authentication.service';
import { AuthenticationInterceptor } from './authentication.interceptor';
import { SessionSyncService } from './session-sync.service';
import { AlertService } from '../alert/alert.service';
import { AuthMode, getActiveAuthMode } from './oauth.config';
import { HANDLE_HTTP_ERROR_LOCALLY } from '../http/error-handler.interceptor';

jest.mock('./oauth.config', () => ({
  ...jest.requireActual('./oauth.config'),
  getActiveAuthMode: jest.fn()
}));

const CREDENTIALS_KEY = 'mifosXCredentials';
const TWO_FACTOR_KEY = 'mifosXTwoFactorAuthenticationToken';

/* setup-jest.ts maps localStorage and sessionStorage to one jest mock,
   so an in-memory map stands in for both while these tests run. */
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

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let httpMock: HttpTestingController;

  const createService = (authMode: AuthMode) => {
    (getActiveAuthMode as jest.Mock).mockReturnValue(authMode);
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
    (localStorage.getItem as jest.Mock).mockImplementation((key: string) => store.get(key) ?? null);
    (localStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) => store.set(key, value));
    (localStorage.removeItem as jest.Mock).mockImplementation((key: string) => store.delete(key));
  });

  afterEach(() => {
    httpMock.verify();
    (localStorage.getItem as jest.Mock).mockReset();
    (localStorage.setItem as jest.Mock).mockReset();
    (localStorage.removeItem as jest.Mock).mockReset();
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
});
