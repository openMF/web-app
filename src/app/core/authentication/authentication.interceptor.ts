/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpEvent, HttpInterceptor, HttpHandler, HttpRequest } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';

/** Custom Imports */
import { environment } from '../../../environments/environment';
import { SettingsService } from 'app/settings/settings.service';

/** Http request (default) options headers. */
const httpOptions: { headers: { [key: string]: string } } = {
  headers: {
    'Fineract-Platform-TenantId': environment.fineractPlatformTenantId
  }
};

/** Authorization header. */
const authorizationHeader = 'Authorization';
const authorizationTenantHeader = 'Fineract-Platform-TenantId';
/** Two factor access token header. */
const twoFactorAccessTokenHeader = 'Fineract-Platform-TFA-Token';

/**
 * Http Request interceptor to set the request headers.
 */
@Injectable()
export class AuthenticationInterceptor implements HttpInterceptor {
  private settingsService = inject(SettingsService);

  /**
   * Intercepts a Http request and sets the request headers.
   */
  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (this.isExternalUrl(request.url)) {
      return next.handle(request);
    }

    const tenantId = this.settingsService.tenantIdentifier || environment.fineractPlatformTenantId;
    const headersToSet: { [key: string]: string } = {};

    if (tenantId) {
      headersToSet[authorizationTenantHeader] = tenantId;
    }
    if (httpOptions.headers[authorizationHeader]) {
      headersToSet[authorizationHeader] = httpOptions.headers[authorizationHeader];
    }
    if (httpOptions.headers[twoFactorAccessTokenHeader]) {
      headersToSet[twoFactorAccessTokenHeader] = httpOptions.headers[twoFactorAccessTokenHeader];
    }

    request = request.clone({ setHeaders: headersToSet });
    return next.handle(request);
  }

  /**
   * Absolute URLs pointing at our own Fineract server are internal — ApiPrefixInterceptor
   * (in HttpService's dynamic chain) may have already converted relative URLs to absolute ones.
   */
  private isExternalUrl(rawUrl: string): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return false;
    }

    const url = this.normalizeUrl(rawUrl);
    if (!url) {
      return false;
    }

    // Protocol-relative URLs (e.g. //api.external.com/path) must be evaluated against scheme to prevent credential leakage
    if (url.startsWith('//')) {
      const requestOrigin = this.resolveOrigin(url);
      return requestOrigin ? this.isOriginExternal(requestOrigin) : true;
    }

    // Blob and data URLs should never receive Fineract authentication headers
    if (/^(blob|data):/i.test(url)) {
      return true;
    }

    // Check if the URL has an absolute scheme
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      const requestOrigin = this.resolveOrigin(url);
      return requestOrigin ? this.isOriginExternal(requestOrigin) : true;
    }

    // Relative URLs (e.g. /clients, v1/clients) are internal Fineract requests
    return false;
  }

  private isOriginExternal(requestOrigin: string): boolean {
    const server = this.settingsService.server || environment.baseApiUrl || environment.serverUrl;
    if (!server) {
      return true;
    }
    const serverOrigin = this.resolveOrigin(this.normalizeUrl(server));
    return serverOrigin ? requestOrigin !== serverOrigin : true;
  }

  private normalizeUrl(rawUrl: string): string {
    // Strip leading/trailing C0 controls and whitespace, interior tabs/newlines, and convert backslashes like browser URL parsers
    let start = 0;
    let end = rawUrl.length;
    while (start < end && rawUrl.charCodeAt(start) <= 0x20) {
      start++;
    }
    while (end > start && rawUrl.charCodeAt(end - 1) <= 0x20) {
      end--;
    }
    return rawUrl
      .slice(start, end)
      .trim()
      .replace(/[\t\n\r]/g, '')
      .replace(/\\/g, '/');
  }

  private resolveOrigin(url: string): string | null {
    try {
      if (url.startsWith('//')) {
        const base =
          typeof window !== 'undefined' && window.location?.href ? window.location.href : 'https://localhost';
        return new URL(url, base).origin;
      }
      return new URL(url).origin;
    } catch {
      return null;
    }
  }

  /**
   * Sets the basic/oauth authorization header depending on the configuration.
   * @param {string} authenticationKey Authentication key.
   */
  setAuthorizationToken(authenticationKey: string) {
    if (!authenticationKey) {
      this.removeAuthorization();
      return;
    }
    if (environment.oauth.enabled) {
      httpOptions.headers[authorizationHeader] = `Bearer ${authenticationKey}`;
    } else {
      httpOptions.headers[authorizationHeader] = `Basic ${authenticationKey}`;
    }
  }

  /**
   * Sets the two factor access token header.
   * @param {string} twoFactorAccessToken Two factor access token.
   */
  setTwoFactorAccessToken(twoFactorAccessToken: string) {
    if (!twoFactorAccessToken) {
      this.removeTwoFactorAuthorization();
      return;
    }
    httpOptions.headers[twoFactorAccessTokenHeader] = twoFactorAccessToken;
  }

  /**
   * Removes the authorization header.
   */
  removeAuthorization() {
    delete httpOptions.headers[authorizationHeader];
  }

  /**
   * Removes the authorization and tenant header.
   */
  removeAuthorizationTenant() {
    delete httpOptions.headers[authorizationHeader];
    delete httpOptions.headers[authorizationTenantHeader];
  }

  /**
   * Removes the two factor access token header.
   */
  removeTwoFactorAuthorization() {
    delete httpOptions.headers[twoFactorAccessTokenHeader];
  }
}
