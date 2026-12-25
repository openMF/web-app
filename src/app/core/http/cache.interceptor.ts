/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable } from '@angular/core';
import {
  HttpContextToken,
  HttpEvent,
  HttpInterceptor,
  HttpHandler,
  HttpRequest,
  HttpResponse
} from '@angular/common/http';

/** rxjs Imports */
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';

/** Custom Services */
import { HttpCacheService } from './http-cache.service';
import { currentSessionEpoch } from '../authentication/session-epoch';
import { environment } from '../../../environments/environment';

/** Marks a GET whose response must be read fresh and never stored, e.g. a catalog re-read after a write. */
export const BYPASS_HTTP_CACHE = new HttpContextToken<boolean>(() => false);

/** Marks a POST that only reads data, e.g. a search with a request body, so it does not empty the cache. */
export const READ_ONLY_REQUEST = new HttpContextToken<boolean>(() => false);

/** Header that names the Fineract tenant a request is for. */
const TENANT_HEADER = 'Fineract-Platform-TenantId';

/** Methods that can change data on the server. */
const WRITE_METHODS = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE'
]);

/**
 * Caches the responses of GET requests when `MIFOS_HTTP_CACHE_ENABLED` is true.
 *
 * - Entries are kept per tenant and per session: a login or logout empties the cache.
 * - Any request that can change data (POST, PUT, PATCH, DELETE) empties the cache once it
 *   completes, whether it succeeded, failed or was cancelled, so a page re-read after a save shows
 *   the saved data. A request marked with `READ_ONLY_REQUEST` leaves the cache as it is.
 * - Entries older than `MIFOS_HTTP_CACHE_TTL_SECONDS` are read again from the server.
 * - Only 200 responses are stored.
 * Use ExtendedHttpClient fluent API to configure caching for each request.
 */
@Injectable()
export class CacheInterceptor implements HttpInterceptor {
  private forceUpdate = false;

  // eslint-disable-next-line @angular-eslint/prefer-inject
  constructor(private httpCacheService: HttpCacheService) {}

  /**
   * Configures interceptor options
   * @param {{update: boolean}} options If update option is enabled, forces request to be made and updates cache entry.
   * @return {CacheInterceptor} The configured instance.
   */
  configure(options?: { update?: boolean } | null): CacheInterceptor {
    const instance = new CacheInterceptor(this.httpCacheService);
    if (options && options.update) {
      instance.forceUpdate = true;
    }
    return instance;
  }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (!environment.httpCacheEnabled) {
      return next.handle(request);
    }

    if (WRITE_METHODS.has(request.method) && !request.context.get(READ_ONLY_REQUEST)) {
      const clearCache = () => this.httpCacheService.cleanCache();
      return next.handle(request).pipe(
        tap({
          next: (event) => {
            if (event instanceof HttpResponse) {
              clearCache();
            }
          },
          error: clearCache,
          // A write cancelled before its response (e.g. the user left the page) may still have
          // been applied by the server. tap only calls this when no response or error arrived first.
          unsubscribe: clearCache
        })
      );
    }

    if (request.method !== 'GET' || request.context.get(BYPASS_HTTP_CACHE)) {
      return next.handle(request);
    }

    const key = cacheKey(request);
    const cachedData = this.forceUpdate ? null : this.httpCacheService.getCacheData(key, cacheTtlMs());
    if (cachedData !== null) {
      // Create new response to avoid side-effects
      return of(cachedData instanceof HttpResponse ? cachedData.clone() : new HttpResponse(cachedData as any));
    }

    const sessionEpoch = currentSessionEpoch();
    const cacheGeneration = this.httpCacheService.currentGeneration();
    return next.handle(request).pipe(
      tap((event) => {
        // A response that arrives after a login or logout belongs to the session that ended,
        // and one that arrives after a write completed may hold the data from before the write.
        if (
          event instanceof HttpResponse &&
          event.status === 200 &&
          sessionEpoch === currentSessionEpoch() &&
          cacheGeneration === this.httpCacheService.currentGeneration()
        ) {
          this.httpCacheService.setCacheData(key, event);
        }
      })
    );
  }
}

/**
 * Builds the cache key of a GET request. The tenant travels in a header, not in the URL,
 * so it is part of the key: the same URL of two tenants never shares an entry.
 */
export function cacheKey(request: HttpRequest<any>): string {
  const tenantId = request.headers.get(TENANT_HEADER);
  return tenantId ? `${tenantId}|${request.urlWithParams}` : request.urlWithParams;
}

/** How long, in milliseconds, a cached response stays fresh. */
function cacheTtlMs(): number {
  return (environment.httpCacheTtlSeconds || 300) * 1000;
}
