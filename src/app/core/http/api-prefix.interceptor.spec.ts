/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpRequest, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { ApiPrefixInterceptor } from './api-prefix.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';

describe('ApiPrefixInterceptor', () => {
  let interceptor: ApiPrefixInterceptor;
  let mockSettingsService: {
    server: string;
    serverHost: string;
    baseServerUrl: string;
    serverUrl: string;
  };
  let nextHandler: { handle: jest.Mock };

  beforeEach(() => {
    mockSettingsService = {
      server: 'https://demo.mifos.community',
      serverHost: 'https://demo.mifos.community',
      baseServerUrl: 'https://demo.mifos.community/fineract-provider/api',
      serverUrl: 'https://demo.mifos.community/fineract-provider/api/v1'
    };

    nextHandler = {
      handle: jest.fn().mockImplementation((req: HttpRequest<any>) => of(new HttpResponse({ status: 200 })))
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ApiPrefixInterceptor,
        { provide: SettingsService, useValue: mockSettingsService }
      ]
    });

    interceptor = TestBed.inject(ApiPrefixInterceptor);
  });

  describe('standard relative URLs', () => {
    it('prefixes standard relative URL with default serverUrl', (done) => {
      const request = new HttpRequest('GET', '/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v1/clients');
        done();
      });
    });

    it('prefixes relative URL without leading slash cleanly', (done) => {
      const request = new HttpRequest('GET', 'offices');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v1/offices');
        done();
      });
    });
  });

  describe('explicit versioned URLs', () => {
    it('prefixes versioned URL with baseServerUrl (e.g. /v2/clients/search)', (done) => {
      const request = new HttpRequest('POST', '/v2/clients/search', {});

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v2/clients/search');
        done();
      });
    });

    it('prefixes versioned URL without leading slash with baseServerUrl (e.g. v2/clients/search)', (done) => {
      const request = new HttpRequest('POST', 'v2/clients/search', {});

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v2/clients/search');
        done();
      });
    });

    it('prefixes explicit /v1/... versioned URL with baseServerUrl', (done) => {
      const request = new HttpRequest('GET', '/v1/loans');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v1/loans');
        done();
      });
    });

    it('prefixes explicit v1/... URL without leading slash with baseServerUrl', (done) => {
      const request = new HttpRequest('GET', 'v1/loans');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v1/loans');
        done();
      });
    });
  });

  describe('actuator endpoints', () => {
    it('prefixes actuator endpoint with serverHost (e.g. /actuator/health)', (done) => {
      const request = new HttpRequest('GET', '/actuator/health');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/actuator/health');
        done();
      });
    });

    it('prefixes /fineract-provider/actuator/info with serverHost', (done) => {
      const request = new HttpRequest('GET', '/fineract-provider/actuator/info');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/actuator/info');
        done();
      });
    });

    it('prefixes actuator endpoint without leading slash with serverHost', (done) => {
      const request = new HttpRequest('GET', 'actuator/info');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/actuator/info');
        done();
      });
    });

    it('does not treat query parameters containing actuator as actuator endpoints', (done) => {
      const request = new HttpRequest('GET', '/clients?search=actuator');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe(
          'https://demo.mifos.community/fineract-provider/api/v1/clients?search=actuator'
        );
        done();
      });
    });
  });

  describe('query parameters containing schemes', () => {
    it('correctly prefixes relative requests when query parameter contains https://', (done) => {
      const request = new HttpRequest('GET', '/external-services?url=https://webhook.site/abc');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe(
          'https://demo.mifos.community/fineract-provider/api/v1/external-services?url=https://webhook.site/abc'
        );
        done();
      });
    });

    it('correctly prefixes relative requests when query parameter contains http://', (done) => {
      const request = new HttpRequest('GET', '/audit?message=Redirected%20to%20http://external.org');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe(
          'https://demo.mifos.community/fineract-provider/api/v1/audit?message=Redirected%20to%20http://external.org'
        );
        done();
      });
    });
  });

  describe('absolute and external URLs', () => {
    it('does not prefix absolute http URLs', (done) => {
      const request = new HttpRequest('GET', 'http://external.api.org/v1/data');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('http://external.api.org/v1/data');
        done();
      });
    });

    it('does not prefix absolute https URLs', (done) => {
      const request = new HttpRequest('GET', 'https://external.api.org/v1/data');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://external.api.org/v1/data');
        done();
      });
    });

    it('does not prefix protocol-relative URLs', (done) => {
      const request = new HttpRequest('GET', '//cdn.example.com/bundle.js');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('//cdn.example.com/bundle.js');
        done();
      });
    });

    it('does not prefix blob URLs', (done) => {
      const request = new HttpRequest('GET', 'blob:http://localhost:4200/uuid-1234');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('blob:http://localhost:4200/uuid-1234');
        done();
      });
    });

    it('does not prefix data URLs', (done) => {
      const request = new HttpRequest('GET', 'data:application/json;base64,eyJpZCI6MX0=');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('data:application/json;base64,eyJpZCI6MX0=');
        done();
      });
    });

    it('handles empty URL safely', (done) => {
      const request = new HttpRequest('GET', '');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('');
        done();
      });
    });
  });

  describe('trailing slash normalization and fallback', () => {
    it('normalizes trailing slash on base URL and leading slash on request', (done) => {
      mockSettingsService.serverUrl = 'https://demo.mifos.community/fineract-provider/api/v1/';
      const request = new HttpRequest('GET', '/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe('https://demo.mifos.community/fineract-provider/api/v1/clients');
        done();
      });
    });

    it('falls back to environment settings when settingsService returns empty strings', (done) => {
      mockSettingsService.server = '';
      mockSettingsService.serverHost = '';
      mockSettingsService.baseServerUrl = '';
      mockSettingsService.serverUrl = '';

      const expectedBase = `${environment.baseApiUrl || ''}${environment.apiProvider || ''}${environment.apiVersion || ''}`;
      const request = new HttpRequest('GET', '/clients');

      interceptor.intercept(request, nextHandler as any).subscribe(() => {
        expect(nextHandler.handle).toHaveBeenCalledTimes(1);
        const modifiedRequest: HttpRequest<any> = nextHandler.handle.mock.calls[0][0];
        expect(modifiedRequest.url).toBe(`${expectedBase}/clients`);
        done();
      });
    });
  });
});
