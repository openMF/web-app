/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of, tap } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { currentSessionEpoch } from 'app/core/authentication/session-epoch';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { CatalogMetadata } from './economic-classification.models';
import { activeCatalogVersion } from './economic-classification.utils';

/** Upper bound on cached catalog reads, so browsing a large tree cannot grow memory without limit. */
const MAX_ENTRIES = 300;

/**
 * Reads the classification catalogs and keeps a small in-memory copy of tree reads.
 *
 * - Every request bypasses the app's URL-only HTTP cache. The catalog endpoints answer with an ETag
 *   and `Cache-Control: private, no-cache`, so the browser revalidates each read and the server
 *   answers 304 while the catalog is unchanged.
 * - Errors are left to the pickers, which show them inline.
 * - The in-memory copy is keyed by server, tenant, user, sign-in, catalog version and revision.
 *   A new metadata read with another revision, a login, a logout or a tenant switch empties it,
 *   so a Compliance risk change is never served from memory once metadata was read again.
 */
@Injectable({ providedIn: 'root' })
export class ClassificationCatalogClient {
  private readonly http = inject(HttpClient);
  private readonly settings = inject(SettingsService);
  private readonly authentication = inject(AuthenticationService);
  private readonly caches = new Map<string, { scope: string; entries: Map<string, unknown> }>();

  get<T>(path: string, params?: Record<string, string | number>): Observable<T> {
    return this.http.get<T>(path, {
      params: params ? new HttpParams({ fromObject: params }) : undefined,
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /** Reads `path` once per catalog revision and authenticated context. */
  cached<T>(metadata: CatalogMetadata, path: string): Observable<T> {
    const scope = this.scope(metadata);
    if (!scope) return this.get<T>(path);
    let cache = this.caches.get(metadata.code);
    if (!cache || cache.scope !== scope) {
      cache = { scope, entries: new Map() };
      this.caches.set(metadata.code, cache);
    }
    if (cache.entries.has(path)) return of(cache.entries.get(path) as T);
    const entries = cache.entries;
    return this.get<T>(path).pipe(
      tap((value) => {
        // A response that arrives after the context changed belongs to the old scope.
        if (this.caches.get(metadata.code)?.entries !== entries || this.scope(metadata) !== scope) return;
        if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value);
        entries.set(path, value);
      })
    );
  }

  /** Drops every cached catalog read. */
  clear(): void {
    this.caches.clear();
  }

  private scope(metadata: CatalogMetadata): string | null {
    const version = activeCatalogVersion(metadata);
    const credentials = this.authentication.getCredentials();
    if (!version || !credentials) return null;
    return [
      this.settings.server,
      this.settings.tenantIdentifier || environment.fineractPlatformTenantId,
      credentials.userId,
      credentials.sessionId ?? '',
      currentSessionEpoch(),
      metadata.code,
      version.version,
      version.revision
    ].join('|');
  }
}
