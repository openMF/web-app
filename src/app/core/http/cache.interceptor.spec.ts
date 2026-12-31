/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpContext, HttpErrorResponse, HttpHeaders, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, of, Subject, throwError } from 'rxjs';
import { BYPASS_HTTP_CACHE, CacheInterceptor, READ_ONLY_REQUEST, cacheKey } from './cache.interceptor';
import { HttpCacheService } from './http-cache.service';
import { nextSessionEpoch } from '../authentication/session-epoch';
import { environment } from '../../../environments/environment';

describe('CacheInterceptor', () => {
  let httpCacheService: HttpCacheService;
  let interceptor: CacheInterceptor;
  let nextHandler: { handle: jest.Mock };
  let prevCacheSetting: boolean;
  let prevCacheTtl: number;

  const tenantRequest = (url: string, tenantId: string) =>
    new HttpRequest('GET', url, { headers: new HttpHeaders({ 'Fineract-Platform-TenantId': tenantId }) });

  beforeEach(() => {
    prevCacheSetting = environment.httpCacheEnabled;
    prevCacheTtl = environment.httpCacheTtlSeconds;
    environment.httpCacheEnabled = true;
    environment.httpCacheTtlSeconds = 300;
    httpCacheService = new HttpCacheService();
    interceptor = new CacheInterceptor(httpCacheService);
    nextHandler = {
      handle: jest.fn()
    };
  });

  afterEach(() => {
    environment.httpCacheEnabled = prevCacheSetting;
    environment.httpCacheTtlSeconds = prevCacheTtl;
  });

  it('neither reads nor stores the cache when the HTTP cache is disabled', (done) => {
    environment.httpCacheEnabled = false;
    const request = new HttpRequest('GET', '/api/v1/clients/1');
    const stale = new HttpResponse({ body: { displayName: 'Asha Rao' }, status: 200 });
    const fresh = new HttpResponse({ body: { displayName: 'Asha Kumar' }, status: 200 });
    httpCacheService.setCacheData(cacheKey(request), stale);
    nextHandler.handle.mockReturnValue(of(fresh));

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect(event).toBe(fresh);
      expect(httpCacheService.getCacheData(cacheKey(request))).toBe(stale);
      done();
    });
  });

  it('passes non-GET requests directly without caching them', (done) => {
    const request = new HttpRequest('POST', '/api/v1/clients', { name: 'Client' });
    const response = new HttpResponse({ status: 201 });
    nextHandler.handle.mockReturnValue(of(response));

    const spy = jest.spyOn(httpCacheService, 'setCacheData');

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect(event).toBe(response);
      expect(nextHandler.handle).toHaveBeenCalledWith(request);
      expect(spy).not.toHaveBeenCalled();
      done();
    });
  });

  it('returns cached response when available without calling handler', (done) => {
    const url = '/api/v1/users';
    const request = new HttpRequest('GET', url);
    const headers = new HttpHeaders({ 'X-Custom': 'val' });
    const cachedResponse = new HttpResponse({ body: { id: 1 }, headers, status: 200, url });

    httpCacheService.setCacheData(cacheKey(request), cachedResponse);

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect(event).toBeInstanceOf(HttpResponse);
      const res = event as HttpResponse<any>;
      expect(res.body).toEqual({ id: 1 });
      expect(res.headers.get('X-Custom')).toBe('val');
      expect(nextHandler.handle).not.toHaveBeenCalled();
      done();
    });
  });

  it('fetches and caches response on cache miss', (done) => {
    const url = '/api/v1/clients';
    const request = new HttpRequest('GET', url);
    const response = new HttpResponse({ body: [{ id: 10 }], status: 200 });
    nextHandler.handle.mockReturnValue(of(response));

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect(event).toBe(response);
      expect(nextHandler.handle).toHaveBeenCalledWith(request);
      expect(httpCacheService.getCacheData(cacheKey(request))?.body).toEqual([{ id: 10 }]);
      done();
    });
  });

  it('keeps the entries of each tenant apart', (done) => {
    const tenantA = tenantRequest('/api/v1/clients/1', 'default');
    const tenantB = tenantRequest('/api/v1/clients/1', 'other');
    httpCacheService.setCacheData(cacheKey(tenantA), new HttpResponse({ body: { tenant: 'default' }, status: 200 }));
    const fresh = new HttpResponse({ body: { tenant: 'other' }, status: 200 });
    nextHandler.handle.mockReturnValue(of(fresh));

    expect(cacheKey(tenantA)).not.toBe(cacheKey(tenantB));
    interceptor.intercept(tenantB, nextHandler as any).subscribe((event) => {
      expect(event).toBe(fresh);
      expect(nextHandler.handle).toHaveBeenCalledWith(tenantB);
      done();
    });
  });

  it('does not serve a response cached before a login or logout', (done) => {
    const request = new HttpRequest('GET', '/api/v1/clients/1');
    httpCacheService.setCacheData(cacheKey(request), new HttpResponse({ body: { user: 'previous' }, status: 200 }));
    const fresh = new HttpResponse({ body: { user: 'current' }, status: 200 });
    nextHandler.handle.mockReturnValue(of(fresh));

    nextSessionEpoch();

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect(event).toBe(fresh);
      expect(nextHandler.handle).toHaveBeenCalledWith(request);
      done();
    });
  });

  it('does not store a response that arrives after the session changed', () => {
    const request = new HttpRequest('GET', '/api/v1/clients/1');
    const response$ = new Subject<HttpResponse<any>>();
    nextHandler.handle.mockReturnValue(response$);

    interceptor.intercept(request, nextHandler as any).subscribe();
    nextSessionEpoch();
    response$.next(new HttpResponse({ body: { user: 'previous' }, status: 200 }));
    response$.complete();

    expect(httpCacheService.getCacheData(cacheKey(request))).toBeNull();
  });

  it('does not store a read that was still pending when a write completed', () => {
    const read = new HttpRequest('GET', '/api/v1/clients/1');
    const readResponse$ = new Subject<HttpResponse<any>>();
    nextHandler.handle.mockReturnValueOnce(readResponse$);
    interceptor.intercept(read, nextHandler as any).subscribe();

    const write = new HttpRequest('PUT', '/api/v1/clients/1', { lastname: 'Kumar' });
    nextHandler.handle.mockReturnValueOnce(of(new HttpResponse({ status: 200 })));
    interceptor.intercept(write, nextHandler as any).subscribe();

    readResponse$.next(new HttpResponse({ body: { lastname: 'Rao' }, status: 200 }));
    readResponse$.complete();

    expect(httpCacheService.getCacheData(cacheKey(read))).toBeNull();
  });

  it('stores a read that started after the last write completed', () => {
    nextHandler.handle.mockReturnValueOnce(of(new HttpResponse({ status: 200 })));
    interceptor.intercept(new HttpRequest('PUT', '/api/v1/clients/1', {}), nextHandler as any).subscribe();

    const read = new HttpRequest('GET', '/api/v1/clients/1');
    const response = new HttpResponse({ body: { lastname: 'Kumar' }, status: 200 });
    nextHandler.handle.mockReturnValueOnce(of(response));
    interceptor.intercept(read, nextHandler as any).subscribe();

    expect(httpCacheService.getCacheData(cacheKey(read))).toBe(response);
  });

  it.each([
    'POST',
    'PUT',
    'PATCH',
    'DELETE'
  ])('empties the cache after a successful %s', (method) => {
    const read = new HttpRequest('GET', '/api/v1/clients/1');
    httpCacheService.setCacheData(cacheKey(read), new HttpResponse({ body: { lastname: 'Rao' }, status: 200 }));
    const write = new HttpRequest(method, '/api/v1/clients/1', { lastname: 'Kumar' });
    nextHandler.handle.mockReturnValue(of(new HttpResponse({ status: 200 })));

    interceptor.intercept(write, nextHandler as any).subscribe();

    expect(httpCacheService.getCacheData(cacheKey(read))).toBeNull();
  });

  it('empties the cache after a failed write, since the server may have applied it', (done) => {
    const read = new HttpRequest('GET', '/api/v1/loans/1');
    httpCacheService.setCacheData(cacheKey(read), new HttpResponse({ body: { id: 1 }, status: 200 }));
    const write = new HttpRequest('POST', '/api/v1/loans/1/transactions', {});
    const error = new HttpErrorResponse({ status: 504 });
    nextHandler.handle.mockReturnValue(throwError(() => error));

    interceptor.intercept(write, nextHandler as any).subscribe({
      error: (err) => {
        expect(err).toBe(error);
        expect(httpCacheService.getCacheData(cacheKey(read))).toBeNull();
        done();
      }
    });
  });

  it('empties the cache when a write is cancelled before its response arrives', () => {
    const read = new HttpRequest('GET', '/api/v1/clients/1/notes');
    httpCacheService.setCacheData(cacheKey(read), new HttpResponse({ body: [], status: 200 }));
    nextHandler.handle.mockReturnValue(new Subject<HttpResponse<any>>());

    const subscription = interceptor
      .intercept(new HttpRequest('POST', '/api/v1/clients/1/notes', { note: 'Called' }), nextHandler as any)
      .subscribe();
    subscription.unsubscribe();

    expect(httpCacheService.getCacheData(cacheKey(read))).toBeNull();
  });

  it('empties the cache once for a write that completed before it was unsubscribed', () => {
    const cleanCache = jest.spyOn(httpCacheService, 'cleanCache');
    nextHandler.handle.mockReturnValue(of(new HttpResponse({ status: 200 })));

    const subscription = interceptor
      .intercept(new HttpRequest('POST', '/api/v1/clients/1/notes', { note: 'Called' }), nextHandler as any)
      .subscribe();
    subscription.unsubscribe();

    expect(cleanCache).toHaveBeenCalledTimes(1);
  });

  it('keeps the cache, and the reads in flight, after a POST that only reads data', () => {
    const cached = new HttpRequest('GET', '/api/v1/clients/1');
    const pending = new HttpRequest('GET', '/api/v1/clients/2');
    const response = new HttpResponse({ body: {}, status: 200 });
    const pendingResponse = new Subject<HttpResponse<unknown>>();
    const search = new HttpRequest(
      'POST',
      '/api/v1/search',
      {},
      { context: new HttpContext().set(READ_ONLY_REQUEST, true) }
    );
    httpCacheService.setCacheData(cacheKey(cached), response);
    nextHandler.handle.mockReturnValueOnce(pendingResponse);
    interceptor.intercept(pending, nextHandler as any).subscribe();

    nextHandler.handle.mockReturnValueOnce(of(response));
    interceptor.intercept(search, nextHandler as any).subscribe();
    nextHandler.handle.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    interceptor.intercept(search, nextHandler as any).subscribe({ error: () => {} });
    nextHandler.handle.mockReturnValueOnce(new Subject());
    interceptor
      .intercept(search, nextHandler as any)
      .subscribe()
      .unsubscribe();
    pendingResponse.next(response);

    expect(httpCacheService.getCacheData(cacheKey(cached))).toBe(response);
    expect(httpCacheService.getCacheData(cacheKey(pending))).toBe(response);
    expect(httpCacheService.getCacheData(cacheKey(search))).toBeNull();
  });

  it('keeps the cache while a write is still in flight', () => {
    const read = new HttpRequest('GET', '/api/v1/clients/1');
    const cached = new HttpResponse({ body: { id: 1 }, status: 200 });
    httpCacheService.setCacheData(cacheKey(read), cached);
    nextHandler.handle.mockReturnValue(new Subject<HttpResponse<any>>());

    interceptor.intercept(new HttpRequest('PUT', '/api/v1/clients/1', {}), nextHandler as any).subscribe();

    expect(httpCacheService.getCacheData(cacheKey(read))).toBe(cached);
  });

  it('reads an entry older than the configured time to live from the server again', (done) => {
    environment.httpCacheTtlSeconds = 60;
    const request = new HttpRequest('GET', '/api/v1/offices');
    httpCacheService.setCacheData(
      cacheKey(request),
      new HttpResponse({ body: 'old-data', status: 200 }),
      new Date(Date.now() - 61 * 1000)
    );
    nextHandler.handle.mockReturnValue(of(new HttpResponse({ body: 'fresh-data', status: 200 })));

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect((event as HttpResponse<any>).body).toBe('fresh-data');
      expect(nextHandler.handle).toHaveBeenCalledWith(request);
      done();
    });
  });

  it('only stores 200 responses', (done) => {
    const request = new HttpRequest('GET', '/api/v1/clients/1/images');
    nextHandler.handle.mockReturnValue(of(new HttpResponse({ body: null, status: 204 })));

    interceptor.intercept(request, nextHandler as any).subscribe(() => {
      expect(httpCacheService.getCacheData(cacheKey(request))).toBeNull();
      done();
    });
  });

  it('neither reads nor stores the cache for a request marked to bypass it', (done) => {
    const context = new HttpContext().set(BYPASS_HTTP_CACHE, true);
    const request = new HttpRequest('GET', '/api/v1/charges', { context, responseType: 'text' });
    const stale = new HttpResponse({ body: '[]', status: 200 });
    const fresh = new HttpResponse({ body: '[{"id":77}]', status: 200 });
    httpCacheService.setCacheData(cacheKey(request), stale);
    nextHandler.handle.mockReturnValue(of(fresh));

    interceptor.intercept(request, nextHandler as any).subscribe((event) => {
      expect(event).toBe(fresh);
      expect(nextHandler.handle).toHaveBeenCalledWith(request);
      expect(httpCacheService.getCacheData(cacheKey(request))).toBe(stale);
      done();
    });
  });

  it('forces update and bypasses cache when configured with update: true', (done) => {
    const url = '/api/v1/offices';
    const request = new HttpRequest('GET', url);
    const cachedResponse = new HttpResponse({ body: 'old-data' });
    const freshResponse = new HttpResponse({ body: 'fresh-data' });

    httpCacheService.setCacheData(cacheKey(request), cachedResponse);
    nextHandler.handle.mockReturnValue(of(freshResponse));

    const configured = interceptor.configure({ update: true });

    configured.intercept(request, nextHandler as any).subscribe((event) => {
      expect((event as HttpResponse<any>).body).toBe('fresh-data');
      expect(nextHandler.handle).toHaveBeenCalledWith(request);
      done();
    });
  });

  it('propagates errors from handler', (done) => {
    const request = new HttpRequest('GET', '/api/v1/error');
    const error = new Error('Network failure');
    nextHandler.handle.mockReturnValue(throwError(() => error));

    interceptor.intercept(request, nextHandler as any).subscribe({
      next: () => done.fail('Should have failed'),
      error: (err) => {
        expect(err).toBe(error);
        done();
      }
    });
  });

  it('unsubscribes upstream request when downstream subscription is cancelled', () => {
    const request = new HttpRequest('GET', '/api/v1/cancelable');
    let unsubscribed = false;

    const source$ = new Observable<HttpResponse<any>>(() => {
      return () => {
        unsubscribed = true;
      };
    });
    nextHandler.handle.mockReturnValue(source$);

    const subscription = interceptor.intercept(request, nextHandler as any).subscribe();
    expect(unsubscribed).toBe(false);

    subscription.unsubscribe();
    expect(unsubscribed).toBe(true);
  });

  it('delivers successful HTTP response even if cache persistence fails', (done) => {
    httpCacheService.setPersistence('local');
    (window.localStorage.setItem as jest.Mock).mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    const url = '/api/v1/clients';
    const request = new HttpRequest('GET', url);
    const response = new HttpResponse({ body: [{ id: 1 }], status: 200 });
    nextHandler.handle.mockReturnValue(of(response));

    interceptor.intercept(request, nextHandler as any).subscribe({
      next: (event) => {
        expect(event).toBe(response);
        expect(httpCacheService.getCacheData(cacheKey(request))).toBe(response);
        done();
      },
      error: () => done.fail('Request should have succeeded despite cache failure')
    });
  });
});
