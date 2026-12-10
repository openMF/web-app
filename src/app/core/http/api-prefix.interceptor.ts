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

/** Environment Configuration */
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';

/**
 * Http request interceptor to prefix relative requests with the serverUrl.
 */
@Injectable()
export class ApiPrefixInterceptor implements HttpInterceptor {
  private settingsService = inject(SettingsService);

  /**
   * Intercepts a Http request and prefixes relative URLs with the appropriate server URL.
   */
  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (this.isAbsoluteOrExternal(request.url)) {
      return next.handle(request);
    }

    const path = request.url.split('?')[0];

    const serverHost = this.settingsService.serverHost || environment.baseApiUrl || environment.serverUrl || '';
    const baseServerUrl =
      this.settingsService.baseServerUrl || (serverHost ? `${serverHost}${environment.apiProvider || ''}` : '');
    const defaultServerUrl =
      this.settingsService.serverUrl || (baseServerUrl ? `${baseServerUrl}${environment.apiVersion || ''}` : '');

    let baseUrl = defaultServerUrl;

    // Requests with an explicit API version (e.g. /v1/..., /v2/..., v2/...) use baseServerUrl
    const versionRegex = /^\/?v[1-9][0-9]*(\/|$)/;
    if (versionRegex.test(path)) {
      baseUrl = baseServerUrl;
    }

    // Actuator endpoints target serverHost
    if (/(^|\/)actuator(\/|$)/.test(path)) {
      baseUrl = serverHost;
    }

    const prefixedUrl = this.prefixUrl(baseUrl, request.url);
    request = request.clone({ url: prefixedUrl });

    return next.handle(request);
  }

  /**
   * Determines if a URL is already absolute, protocol-relative, or a browser-native scheme.
   */
  private isAbsoluteOrExternal(url: string): boolean {
    if (!url || typeof url !== 'string') {
      return true;
    }

    // Protocol-relative URLs (e.g. //api.external.com)
    if (url.startsWith('//')) {
      return true;
    }

    // Blob and data URLs
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      return true;
    }

    // URLs with an absolute scheme (e.g. http://, https://, ftp://)
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      return true;
    }

    return false;
  }

  /**
   * Combines a base URL and relative URL cleanly without double or missing slashes.
   */
  private prefixUrl(baseUrl: string, url: string): string {
    if (!baseUrl) {
      return url;
    }
    if (baseUrl.endsWith('/') && url.startsWith('/')) {
      return `${baseUrl}${url.slice(1)}`;
    }
    if (!baseUrl.endsWith('/') && !url.startsWith('/')) {
      return `${baseUrl}/${url}`;
    }
    return `${baseUrl}${url}`;
  }
}
