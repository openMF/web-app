/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationInterceptor } from './authentication.interceptor';

describe('AuthenticationInterceptor', () => {
  let interceptor: AuthenticationInterceptor;
  let mockSettingsService: { tenantIdentifier: string; server: string };
  let nextHandler: { handle: jest.Mock };
  let originalOauthEnabled: boolean;
  let originalBaseApiUrl: string;

  beforeEach(() => {
    originalOauthEnabled = environment.oauth.enabled;
    originalBaseApiUrl = environment.baseApiUrl;
    mockSettingsService = {
      tenantIdentifier: '',
      server: 'https://demo.mifos.community'
    };
    nextHandler = {
      handle: jest.fn((_req: HttpRequest<any>) => of(new HttpResponse({ status: 200 })))
    };

    TestBed.configureTestingModule({
      providers: [
        AuthenticationInterceptor,
        { provide: SettingsService, useValue: mockSettingsService }
      ]
    });

    interceptor = TestBed.inject(AuthenticationInterceptor);
    interceptor.removeAuthorization();
    interceptor.removeTwoFactorAuthorization();
  });

  afterEach(() => {
    environment.oauth.enabled = originalOauthEnabled;
    environment.baseApiUrl = originalBaseApiUrl;
    interceptor.removeAuthorization();
    interceptor.removeTwoFactorAuthorization();
  });

  describe('tenant identification', () => {
    it('attaches default environment tenant ID to internal requests when settingsService has no custom tenant', (done) => {
      const request = new HttpRequest('GET', '/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Fineract-Platform-TenantId')).toBe(environment.fineractPlatformTenantId);
        done();
      });
    });

    it('attaches custom tenant ID when configured in settingsService', (done) => {
      mockSettingsService.tenantIdentifier = 'custom_tenant';
      const request = new HttpRequest('GET', '/api/v1/loans');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Fineract-Platform-TenantId')).toBe('custom_tenant');
        done();
      });
    });

    it('falls back to environment tenantId even if removeAuthorizationTenant() was previously called', (done) => {
      interceptor.removeAuthorizationTenant();
      const request = new HttpRequest('GET', '/api/v1/offices');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Fineract-Platform-TenantId')).toBe(environment.fineractPlatformTenantId);
        done();
      });
    });
  });

  describe('authorization tokens', () => {
    it('attaches Basic authorization header when authenticationKey is set and oauth is disabled', (done) => {
      environment.oauth.enabled = false;

      interceptor.setAuthorizationToken('dGVzdDp0ZXN0');
      const request = new HttpRequest('GET', '/api/v1/users');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Authorization')).toBe('Basic dGVzdDp0ZXN0');
        done();
      });
    });

    it('attaches Bearer authorization header when authenticationKey is set and oauth is enabled', (done) => {
      environment.oauth.enabled = true;

      interceptor.setAuthorizationToken('oauth-jwt-token-123');
      const request = new HttpRequest('GET', '/api/v1/users');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Authorization')).toBe('Bearer oauth-jwt-token-123');
        done();
      });
    });

    it('attaches two factor access token header when set', (done) => {
      interceptor.setTwoFactorAccessToken('tfa-token-456');
      const request = new HttpRequest('GET', '/api/v1/self/user');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Fineract-Platform-TFA-Token')).toBe('tfa-token-456');
        done();
      });
    });

    it('removes authorization header on removeAuthorization()', (done) => {
      interceptor.setAuthorizationToken('token-to-delete');
      interceptor.removeAuthorization();

      const request = new HttpRequest('GET', '/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        done();
      });
    });

    it('removes two factor authorization header on removeTwoFactorAuthorization()', (done) => {
      interceptor.setTwoFactorAccessToken('tfa-token');
      interceptor.removeTwoFactorAuthorization();

      const request = new HttpRequest('GET', '/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Fineract-Platform-TFA-Token')).toBe(false);
        done();
      });
    });

    it('clears authorization if an empty authentication key is passed', (done) => {
      interceptor.setAuthorizationToken('initial-token');
      interceptor.setAuthorizationToken('');

      const request = new HttpRequest('GET', '/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        done();
      });
    });
  });

  describe('external URL handling and credential security', () => {
    it('does not attach headers to external URLs pointing to different domains', (done) => {
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', 'https://api.zippopotam.us/us/90210');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        expect(passedRequest.headers.has('Fineract-Platform-TenantId')).toBe(false);
        done();
      });
    });

    it('prevents credential leakage on protocol-relative external URLs', (done) => {
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', '//api.external-service.org/v1/lookup');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        expect(passedRequest.headers.has('Fineract-Platform-TenantId')).toBe(false);
        done();
      });
    });

    it('does not attach headers to blob URLs or data URLs', (done) => {
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', 'blob:https://demo.mifos.community/1234-5678');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        expect(passedRequest.headers.has('Fineract-Platform-TenantId')).toBe(false);
        done();
      });
    });

    it('attaches headers to absolute URLs when origin matches the Fineract server', (done) => {
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', 'https://demo.mifos.community/fineract-provider/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Authorization')).toBe('Basic secret-auth-key');
        expect(passedRequest.headers.get('Fineract-Platform-TenantId')).toBe(environment.fineractPlatformTenantId);
        done();
      });
    });

    it('falls back to environment.baseApiUrl when settingsService.server is empty', (done) => {
      mockSettingsService.server = '';
      environment.baseApiUrl = 'https://demo.mifos.community';

      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', 'https://demo.mifos.community/fineract-provider/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Authorization')).toBe('Basic secret-auth-key');
        done();
      });
    });

    it.each([
      ' https://api.external-service.org/v1/lookup',
      'ht\ntps://api.external-service.org/v1/lookup',
      ' //api.external-service.org/v1/lookup',
      '\u0000https://api.external-service.org/v1/lookup',
      '\u0001//api.external-service.org/v1/lookup',
      '/\\api.external-service.org/https:lookup',
      '\\/api.external-service.org/v1/lookup',
      '\\\\api.external-service.org\\v1\\lookup'
    ])('prevents credential leakage for normalized external URL %j', (externalUrl, done: any) => {
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', externalUrl);

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        expect(passedRequest.headers.has('Fineract-Platform-TenantId')).toBe(false);
        done();
      });
    });

    it('attaches credentials when both settingsService.server and request URL are protocol-relative for the same host', (done) => {
      mockSettingsService.server = '//demo.mifos.community';
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', '//demo.mifos.community/fineract-provider/api/v1/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Authorization')).toBe('Basic secret-auth-key');
        expect(passedRequest.headers.get('Fineract-Platform-TenantId')).toBe(environment.fineractPlatformTenantId);
        done();
      });
    });

    it('does not attach credentials when settingsService.server is protocol-relative for a different host', (done) => {
      mockSettingsService.server = '//demo.mifos.community';
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', '//api.external-service.org/v1/lookup');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.has('Authorization')).toBe(false);
        expect(passedRequest.headers.has('Fineract-Platform-TenantId')).toBe(false);
        done();
      });
    });

    it.each([
      'v1/clients',
      '/clients'
    ])('attaches credentials to relative path %j', (relativeUrl, done: any) => {
      interceptor.setAuthorizationToken('secret-auth-key');
      const request = new HttpRequest('GET', relativeUrl);

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        const passedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(passedRequest.headers.get('Authorization')).toBe('Basic secret-auth-key');
        expect(passedRequest.headers.get('Fineract-Platform-TenantId')).toBe(environment.fineractPlatformTenantId);
        done();
      });
    });
  });
});
