/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { OfficeDisabledService } from './office-disabled.service';
import { Injectable, Injector, inject } from '@angular/core';
import {
  HttpEvent,
  HttpInterceptor,
  HttpHandler,
  HttpRequest,
  HttpErrorResponse,
  HttpContext,
  HttpContextToken
} from '@angular/common/http';

/** rxjs Imports */
import { Observable, from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

/** Environment Configuration */
import { environment } from '../../../environments/environment';

/** Custom Services */
import { Logger } from '../logger/logger.service';
import { AlertService } from '../alert/alert.service';
import { TranslateService } from '@ngx-translate/core';
import { AuthenticationService, SessionRefreshResult } from '../authentication/authentication.service';
import { currentSessionEpoch } from '../authentication/session-epoch';

/** Custom Models */
import { financialRestrictionError } from 'app/savings/shared/financial-restriction-error';
import { ACCOUNT_MANAGEMENT_REQUEST } from './account-management-request';
import { BRANDING_API_PATH } from 'app/shared/theme-picker/theme.model';

/** Initialize Logger */
const log = new Logger('ErrorHandlerInterceptor');

/** Screens with complete inline error states may suppress duplicate global alerts. */
export const HANDLE_HTTP_ERROR_LOCALLY = new HttpContextToken<boolean>(() => false);

/** Preserves shared renewal and session cleanup for 401s on locally handled requests. */
export const HANDLE_SESSION_EXPIRY = new HttpContextToken<boolean>(() => false);

/** Marks a request already retried after a token refresh, so it is never retried twice. */
const RETRIED_AFTER_REFRESH = new HttpContextToken<boolean>(() => false);

/** Session generation a request was sent in, so a late 401 cannot end a newer session. */
const SESSION_EPOCH = new HttpContextToken<number | null>(() => null);

/**
 * Http Request interceptor to add a default error handler to requests.
 */
@Injectable()
export class ErrorHandlerInterceptor implements HttpInterceptor {
  private alertService = inject(AlertService);
  private translate = inject(TranslateService);
  /**
   * AuthenticationService sends its requests through HttpClient, which runs this
   * interceptor, so it is looked up on first use instead of injected up front.
   */
  private injector = inject(Injector);
  /** Failed refreshes already reported, so requests sharing one refresh report it once. */
  private readonly reportedRefreshFailures = new WeakSet<SessionRefreshResult>();
  private databaseErrorCodes: string[] = [
    'error.msg.data.integrity.issue.entity.duplicated',
    'error.msg.data.integrity.issue'
  ];

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (request.context.get(SESSION_EPOCH) === null) {
      request = this.withContextValue(request, SESSION_EPOCH, currentSessionEpoch());
    }
    return next.handle(request).pipe(catchError((error) => this.routeError(error, request, next)));
  }

  /**
   * Sends a failure to the handler that owns it: the caller for screens that render
   * their own errors, otherwise the shared handler.
   * @param error The failure
   * @param request Request that failed
   * @param next Handler, for a retry after a token refresh
   */
  private routeError(error: any, request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (error?.status === 403 && request.method !== 'GET') this.injector.get(OfficeDisabledService).report(error.error);
    if (request.context.get(HANDLE_HTTP_ERROR_LOCALLY)) {
      const handlesSessionExpiry =
        request.context.get(HANDLE_SESSION_EXPIRY) ||
        /\/base-teller\/(?:cash-allocations|transaction-reversals|transaction-history)(?:[/?]|$)/.test(request.url) ||
        /\/users\/\d+(?:\?|$)/.test(request.url);
      if (error?.status === 401 && handlesSessionExpiry) {
        return this.handleSessionExpired(request, next, error);
      }
      if (error?.status === 401 && !this.isTellerAuthorizationFailure(error.error)) {
        // The screen shows the failure itself, but an expired OIDC token is still renewed
        // silently and the request sent again first.
        return this.handleSessionExpired(request, next, error, 'leaveToCaller');
      }
      return throwError(() => error);
    }
    return this.handleError(error, request, next);
  }

  /**
   * Returns a copy of the request with one context value set, leaving the caller's
   * context object untouched in case it is reused for other requests.
   */
  private withContextValue<T>(request: HttpRequest<any>, token: HttpContextToken<T>, value: T): HttpRequest<any> {
    const context = new HttpContext();
    for (const key of request.context.keys()) {
      context.set(key as HttpContextToken<unknown>, request.context.get(key));
    }
    return request.clone({ context: context.set(token, value) });
  }

  /**
   * Parses the error body from an HttpErrorResponse.
   * When a request uses responseType 'arraybuffer' or 'blob', Angular stores the
   * raw binary data in response.error instead of a parsed JSON object. This method
   * decodes it so the rest of the error handler can read structured fields like
   * userMessageGlobalisationCode.
   */
  private parseErrorBody(error: any): any {
    if (error instanceof ArrayBuffer) {
      try {
        return JSON.parse(new TextDecoder().decode(error));
      } catch {
        return null;
      }
    }
    return error;
  }

  /**
   * Decodes a binary Blob error body into a structured JSON payload or string.
   * Falls back to null if reading fails.
   */
  private async parseBlob(blob: Blob): Promise<unknown> {
    try {
      let text: string;
      if (typeof blob.text === 'function') {
        text = await blob.text();
      } else {
        text = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsText(blob);
        });
      }
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch {
      return null;
    }
  }

  /**
   * Resolves a backend globalisation code against the `errors` section, where
   * the codes are stored as flat dotted keys. Returns null when the code has no
   * translation, so the caller can fall back to the server message.
   * @param code Globalisation code sent by the backend
   * @param args Values the backend sent with the error, shown in the message
   */
  private translateErrorCode(code: string | undefined, args?: unknown): string | null {
    if (!code) {
      return null;
    }
    const key = `errors.${code}`;
    const params = Array.isArray(args) ? this.toTranslationParams(args) : {};
    const translated = this.translate.instant(key, params);
    return translated && translated !== key ? translated : null;
  }

  /**
   * Message for one entry of the `errors` list of a Fineract error response. A domain rule
   * violation carries the meaningful code on the entry, not on the envelope, so the code is
   * looked up first, then the raw message the server sent.
   * @param entry One entry of the response's `errors` list
   */
  private nestedErrorMessage(entry: any): string | null {
    const code = entry.userMessageGlobalisationCode;
    if (code && this.databaseErrorCodes.includes(code)) {
      return this.translate.instant('errors.error.msg.data.integrity.issue');
    }
    return (
      this.translateErrorCode(code, entry.args) ||
      (typeof entry.defaultUserMessage === 'string' ? entry.defaultUserMessage.replace(/\\./g, ' ') : null) ||
      (typeof entry.developerMessage === 'string' ? entry.developerMessage.replace(/\\./g, ' ') : null)
    );
  }

  /**
   * One line of the message shown for a 400. The line starts with the rejected parameter in
   * brackets when the error names one, so an empty or missing name never shows as `[]`.
   * @param parameterName Parameter the error is about, as the server sent it
   * @param message Text of the error
   */
  private validationErrorLine(parameterName: unknown, message: string): string {
    return typeof parameterName === 'string' && parameterName !== '' ? `[${parameterName}] ${message}` : message;
  }

  /**
   * The error texts show the backend's `args` as `{{params[0].value}}`. The translate parser
   * reads `params[0]` as a plain key, not as an array index, so each arg is set under that key.
   * @param args Values the backend sent with the error
   */
  private toTranslationParams(args: { value?: unknown }[]): Record<string, unknown> {
    const params: Record<string, unknown> = {};
    if (Array.isArray(args)) {
      args.forEach((arg, index) => {
        params[`params[${index}]`] = arg;
      });
    }
    return params;
  }

  /**
   * Whether the request is the Basic Auth login call. The URL may or may not
   * carry the API prefix at this point, so only the path suffix is compared.
   * @param request Request that failed
   */
  private isLoginRequest(request: HttpRequest<any>): boolean {
    return request.method === 'POST' && request.url.split('?')[0].endsWith('/authentication');
  }

  private isTellerAuthorizationFailure(error: unknown): boolean {
    let body = this.parseErrorBody(error);
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return false;
      }
    }
    const codes = [
      body?.userMessageGlobalisationCode,
      ...(Array.isArray(body?.errors) ? body.errors.map((item: any) => item?.userMessageGlobalisationCode) : [])
    ];
    return codes.some((code) => typeof code === 'string' && code.includes('authorization.'));
  }

  /**
   * Handles a request rejected because the session is no longer valid. An OAuth2/OIDC
   * session first gets one silent token refresh, after which the request is sent again.
   * Otherwise the session is ended: credentials are cleared and the user is sent to
   * the login page. Requests rejected in parallel share one alert and one redirect.
   * @param request Request that failed
   * @param next Handler to send the request again after a refresh
   * @param response The 401 response
   * @param whenNotRenewed `endSession` ends the session when no refresh succeeds;
   * `leaveToCaller` only returns the 401, for screens that show it themselves
   */
  private handleSessionExpired(
    request: HttpRequest<any>,
    next: HttpHandler,
    response: HttpErrorResponse,
    whenNotRenewed: 'endSession' | 'leaveToCaller' = 'endSession'
  ): Observable<HttpEvent<any>> {
    const authenticationService = this.injector.get(AuthenticationService, null);
    const notRenewed = (): Observable<never> =>
      whenNotRenewed === 'endSession'
        ? this.endSession(authenticationService, request, response)
        : throwError(() => response);
    // A request sent by a session that has ended since is neither refreshed, resent
    // with the current session's token, nor allowed to end the current session.
    if (this.isFromEarlierSession(request)) {
      return throwError(() => response);
    }
    if (
      authenticationService &&
      !request.context.get(RETRIED_AFTER_REFRESH) &&
      authenticationService.canRefreshSession(request.url)
    ) {
      return from(authenticationService.refreshSession()).pipe(
        switchMap((result) => {
          if (result.outcome === 'stale' || this.isFromEarlierSession(request)) {
            return throwError(() => response);
          }
          if (result.outcome === 'unavailable') {
            // The token endpoint could not be reached, which says nothing about the
            // session: keep it and report the outage once for all requests that waited.
            // A screen that shows its own errors gets the 401 back without an alert, and
            // the outage is left unreported so an ordinary request sharing it still alerts.
            if (whenNotRenewed === 'endSession' && !this.reportedRefreshFailures.has(result)) {
              this.reportedRefreshFailures.add(result);
              this.alertService.alert({
                type: this.translate.instant('errors.http.serviceUnavailable.title'),
                message: this.translate.instant('errors.http.serviceUnavailable.message')
              });
            }
            return throwError(() => response);
          }
          if (result.outcome === 'rejected') {
            return notRenewed();
          }
          let retry = this.withContextValue(request, RETRIED_AFTER_REFRESH, true);
          if (retry.headers.has('Authorization')) {
            retry = retry.clone({ setHeaders: { Authorization: `Bearer ${result.accessToken}` } });
          }
          // The retry's failure goes through the usual classification, so a teller
          // authorization failure stays local and a second 401 ends the session.
          return next.handle(retry).pipe(catchError((error) => this.routeError(error, retry, next)));
        })
      );
    }
    return notRenewed();
  }

  /**
   * Whether the request was sent by a session that has ended since.
   * @param request Request that failed
   */
  private isFromEarlierSession(request: HttpRequest<any>): boolean {
    const epoch = request.context.get(SESSION_EPOCH);
    return epoch !== null && epoch !== currentSessionEpoch();
  }

  private alertSessionExpired(): void {
    this.alertService.alert({
      type: this.translate.instant('errors.error.auth.sessionExpired.type'),
      message: this.translate.instant('errors.error.auth.sessionExpired.message')
    });
  }

  /**
   * Ends the rejected session and shows the session-expired alert, once per session.
   * @param authenticationService Service owning the session, if available
   * @param request Request that failed, carrying the session it was sent in
   * @param response The 401 response, rethrown to the caller
   */
  private endSession(
    authenticationService: AuthenticationService | null,
    request: HttpRequest<any>,
    response: HttpErrorResponse
  ): Observable<never> {
    if (!authenticationService || authenticationService.invalidateSession(request.context.get(SESSION_EPOCH))) {
      this.alertSessionExpired();
    }
    return throwError(() => response);
  }

  private handleError(
    response: HttpErrorResponse,
    request: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    if (response.error instanceof Blob) {
      return from(this.parseBlob(response.error)).pipe(
        switchMap((parsedError) => {
          const resolvedResponse = new HttpErrorResponse({
            error: parsedError ?? response.error,
            headers: response.headers,
            status: response.status,
            statusText: response.statusText,
            url: response.url ?? undefined
          });
          return this.processError(resolvedResponse, request, next);
        })
      );
    }
    return this.processError(response, request, next);
  }

  private processError(
    response: HttpErrorResponse,
    request: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    const status = response.status;
    const authenticationService = this.injector.get(AuthenticationService, null);
    // A token request that fails while a rejected request waits for it belongs to that
    // refresh: its owner decides whether the session ends and reports the outcome once.
    // Handling it here too would end the session before the owner can check whether
    // another tab renewed it, and would add a second alert.
    if (authenticationService?.isRefreshingSession() && authenticationService.isTokenEndpoint(request.url)) {
      return throwError(() => response);
    }
    // ANPA renders sanitized translated errors and never exposes raw accounting exceptions.
    if (/\/v1\/loans\/anpa-writeoff(?:[/?]|$)/.test(request.url)) {
      if (status === 401) {
        // An expired OIDC token is still renewed silently before the screen shows the failure.
        return this.handleSessionExpired(request, next, response, 'leaveToCaller');
      }
      return throwError(() => response);
    }

    // Account management renders allowlisted localized errors, including optional endpoint 404s.
    // Never send its financial payloads to the generic response logger or raw server-message alerts.
    if (
      request.context.get(ACCOUNT_MANAGEMENT_REQUEST) ||
      /\/savings\/(?:account-relationships|guarantee-sweeps|planned-savings)(?:[/?]|$)/.test(request.url)
    ) {
      if (status === 401) {
        return this.handleSessionExpired(request, next, response);
      }
      return throwError(() => response);
    }
    const restriction = financialRestrictionError(response);
    if (
      restriction &&
      (/\/base-teller\/(?:withdrawals|account-transfers)(?:[/?]|$)/.test(request.url) ||
        (request.method === 'POST' && /\/savingsaccounts\/[^/?]+\/transactions\/?(?:\?|$)/.test(request.url)))
    ) {
      // These workflows render known restrictions locally. Preserve the rejection without a duplicate alert.
      return throwError(() => response);
    }
    if (restriction) {
      // Domain rejection may be HTTP 403. Preserve the response without exposing server internals.
      this.alertService.alert({
        type: this.translate.instant('FinancialControls.TransactionRejected'),
        message: this.translate.instant(restriction)
      });
      return throwError(() => response);
    }
    if (status !== 401 && /\/savings\/monthly-fees(?:[/?]|$)/.test(request.url)) {
      // This optional administrative panel renders its own safe error and reload controls.
      return throwError(() => response);
    }
    // These teller workflows render safe localized errors, including text response bodies.
    if (
      /\/base-teller\/(?:account-transfers|cash-transfers|withdrawals|vault|vault-cash-deposits)(?:[/?]|$)/.test(
        request.url
      )
    ) {
      if (status === 401) {
        return this.handleSessionExpired(request, next, response);
      }
      return throwError(() => response);
    }
    // Pickup authorization bodies must never reach generic logging or raw error alerts.
    if (/\/base-teller\/cash-drawer-pickups(?:[/?]|$)/.test(request.url)) {
      if (status === 401 && !this.isTellerAuthorizationFailure(response.error)) {
        return this.handleSessionExpired(request, next, response);
      }
      return throwError(() => response);
    }
    // Keep credential-bearing closing errors out of the generic response-body logger.
    if (/\/base-teller\/end-of-day-closing(?:[/?]|$)/.test(request.url)) {
      if (status === 401 && !this.isTellerAuthorizationFailure(response.error)) {
        return this.handleSessionExpired(request, next, response);
      }
      return throwError(() => response);
    }
    // Cash Exchange maps backend failures to safe, localized messages in its workflow.
    // Match the endpoint regardless of the API prefix used by a gateway.
    // A 401 still needs the shared session-expired alert.
    if (status !== 401 && /\/base-teller\/cash-exchanges(?:[/?]|$)/.test(request.url)) {
      return throwError(() => response);
    }

    // FX renders allowlisted translated domain errors; never surface SQL or server messages.
    if (
      status !== 401 &&
      /\/v2\/(?:foreign-currency\/rates|base-teller\/foreign-currency)(?:[/?]|$)/.test(request.url)
    ) {
      return throwError(() => response);
    }

    // Tenant branding is cosmetic and optional: the endpoint is absent on
    // deployments without the self-service plugin. Let the caller fall back to
    // the default colour silently instead of interrupting the user with an
    // alert. Only reads are suppressed, so a failed save still surfaces.
    // Checked before the error body is parsed, since none of that work is
    // needed here.
    const isTenantThemeLookup = request.method === 'GET' && request.url.endsWith(BRANDING_API_PATH);
    if (isTenantThemeLookup) {
      return throwError(() => response);
    }

    const errorBody = this.parseErrorBody(response.error);

    // Translate top-level globalisation code if present
    const rawTopLevelMessage = errorBody?.defaultUserMessage || errorBody?.developerMessage;
    let topLevelMessage = rawTopLevelMessage || response.message;
    if (errorBody?.userMessageGlobalisationCode) {
      const topCode = errorBody.userMessageGlobalisationCode;
      const translated = this.translate.instant(topCode, errorBody || {});
      if (translated !== topCode) {
        topLevelMessage = translated;
      }
    }

    // Translate nested globalisation code if present
    let nestedMessage: string | null = null;
    const firstNested = errorBody?.errors?.[0];
    if (firstNested && typeof firstNested === 'object' && firstNested.userMessageGlobalisationCode) {
      const nestedCode = firstNested.userMessageGlobalisationCode;
      const translated = this.translate.instant(nestedCode, firstNested || {});
      nestedMessage = translated !== nestedCode ? translated : firstNested.defaultUserMessage || null;
    }

    // Combine both messages if both exist and are distinct.
    // Prefer translated messages; only fall back to raw defaultUserMessage when no translation was resolved.
    const hasTopLevelPayload = Boolean(rawTopLevelMessage || errorBody?.userMessageGlobalisationCode);

    let errorMessage = nestedMessage
      ? hasTopLevelPayload && nestedMessage !== topLevelMessage
        ? `${topLevelMessage} ${nestedMessage}`
        : nestedMessage
      : topLevelMessage;
    let parameterName: string | null = null;
    // Read the nested errors from the parsed body rather than from the raw
    // response, so a body delivered as an ArrayBuffer goes through the same
    // lookup instead of falling back to the untranslated server message.
    const nestedErrors: any[] = Array.isArray(errorBody?.errors)
      ? errorBody.errors.filter((entry: unknown) => entry && typeof entry === 'object')
      : [];
    const nestedError = nestedErrors[0];
    if (nestedError) {
      errorMessage = this.nestedErrorMessage(nestedError);
      if ('parameterName' in nestedError) {
        parameterName = nestedError.parameterName;
      }
    }
    const isClientImage404 = status === 404 && request.url.includes('/clients/') && request.url.includes('/images');
    // Analytics dashboard reports that don't exist on this server are silently handled by the data service fallbacks
    const isAnalyticsReport404 = status === 404 && request.url.includes('/runreports/');
    // A business date exists only once it has been set on this instance, so its absence is a valid
    // state: the footer falls back to the system date instead of interrupting the user with an
    // alert. The trailing slash keeps the business date list lookup out of this exception.
    const isBusinessDate404 = status === 404 && request.method === 'GET' && request.url.includes('/businessdate/');
    // Manage Offices falls back to the directory and the extension tabs show their own missing-plugin message.
    const isOfficePluginLookup404 =
      status === 404 &&
      request.method === 'GET' &&
      /\/v2\/offices(?:\/[^/]+\/(?:addresses|services|schedules))?(?:\?|$)/.test(request.url);

    if (
      !environment.production &&
      !isClientImage404 &&
      !isAnalyticsReport404 &&
      !isBusinessDate404 &&
      !isOfficePluginLookup404
    ) {
      log.error(`Request Error: ${errorMessage}`);
    }

    if (status === 401 || (environment.oauth.enabled && status === 400)) {
      // A rejected Basic Auth login has no session to expire, so it gets its own
      // wording. OAuth signs in on the provider's page, so there every 401 or 400
      // means the token held by the user is no longer valid, as does any other 401.
      const isRejectedBasicLogin = !environment.oauth.enabled && status === 401 && this.isLoginRequest(request);
      if (status === 401 && !isRejectedBasicLogin) {
        // Any other 401 means the server no longer accepts this session.
        return this.handleSessionExpired(request, next, response);
      }
      const authKey = isRejectedBasicLogin ? 'invalidCredentials' : 'sessionExpired';
      this.alertService.alert({
        type: this.translate.instant(`errors.error.auth.${authKey}.type`),
        message: this.translate.instant(`errors.error.auth.${authKey}.message`)
      });
    } else if (
      status === 403 &&
      errorBody?.errors?.[0]?.defaultUserMessage === 'The provided one time token is invalid'
    ) {
      this.alertService.alert({
        type: this.translate.instant('errors.error.token.invalid.type'),
        message: this.translate.instant('errors.error.token.invalid.message')
      });
    } else if (status === 400) {
      const fallback = this.translate.instant('errors.interceptor.invalidParams');
      const firstLine = this.validationErrorLine(parameterName, errorMessage || fallback);
      // Fineract validates the whole request before it answers, so a 400 lists every
      // rejected parameter. All of them are shown, one per line, so the user can fix
      // them in one go instead of finding them one submit at a time.
      const lines = [firstLine];
      for (const entry of nestedErrors.slice(1)) {
        const entryMessage = this.nestedErrorMessage(entry) || fallback;
        const line = this.validationErrorLine(entry.parameterName, entryMessage);
        if (!lines.includes(line)) {
          lines.push(line);
        }
      }
      const message = lines.join('\n');
      this.alertService.alert({
        type: this.translate.instant('errors.error.bad.request.type'),
        message: message || this.translate.instant('errors.error.bad.request.message')
      });
    } else if (status === 403) {
      this.alertService.alert({
        type: this.translate.instant('errors.error.unauthorized.type'),
        message: errorMessage || this.translate.instant('errors.error.unauthorized.message')
      });
    } else if (status === 404) {
      if (isClientImage404 || isAnalyticsReport404 || isBusinessDate404 || isOfficePluginLookup404) {
        return throwError(() => response);
      } else {
        this.alertService.alert({
          type: this.translate.instant('errors.error.resource.not.found.type'),
          message: errorMessage || this.translate.instant('errors.error.resource.not.found.message')
        });
      }
    } else if (status === 500) {
      this.alertService.alert({
        type: this.translate.instant('errors.error.server.internal.type'),
        message: errorMessage || this.translate.instant('errors.error.server.internal.message')
      });
    } else if (status === 501) {
      this.alertService.alert({
        type: this.translate.instant('errors.error.resource.notImplemented.type'),
        message: this.translate.instant('errors.error.resource.notImplemented.message')
      });
    } else {
      this.alertService.alert({
        type: this.translate.instant('errors.error.unknown.type'),
        message: errorMessage || this.translate.instant('errors.error.unknown.message')
      });
    }

    throw response;
  }
}
