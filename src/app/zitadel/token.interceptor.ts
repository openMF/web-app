/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpEvent, HttpInterceptor, HttpHandler, HttpRequest } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

/**
 * Adds the OIDC bearer token and tenant header to requests.
 *
 * A 401 is not handled here: `ErrorHandlerInterceptor` refreshes the token once for all
 * requests of the session and sends the request again, or ends the session.
 */
@Injectable()
export class TokenInterceptor implements HttpInterceptor {
  private authService = inject(AuthService);

  public environment = environment;
  FINERACT_PLATFORM_TENANT_IDENTIFIER = environment.fineractPlatformTenantId;

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const token = this.authService.getAccessToken();
    let headersConfig: { [key: string]: string } = {
      'Fineract-Platform-TenantId': this.FINERACT_PLATFORM_TENANT_IDENTIFIER,
      'Content-Type': req.headers.get('Content-Type') || 'application/json'
    };
    const publicEndpoints = [
      '/auth/test',
      '/health'
    ];
    const isPublicEndpoint = publicEndpoints.some((url) => req.url.includes(url));

    if (token && !isPublicEndpoint) {
      headersConfig['Authorization'] = `Bearer ${token}`;
    }

    return next.handle(req.clone({ setHeaders: headersConfig }));
  }
}
