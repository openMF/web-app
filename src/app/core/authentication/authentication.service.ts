/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient, HttpContext, HttpErrorResponse, HttpParams, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
/** rxjs Imports */
import { BehaviorSubject, Observable, of, from } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';

/** 3rd party Imports */
import { OAuthService } from 'angular-oauth2-oidc';
/** Custom Services */
import { AlertService } from '../alert/alert.service';
import { TranslateService } from '@ngx-translate/core';

/** Custom Interceptors */
import { AuthenticationInterceptor } from './authentication.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from '../http/error-handler.interceptor';
import { SessionSyncService } from './session-sync.service';
import { currentSessionEpoch, nextSessionEpoch } from './session-epoch';

/** Environment Configuration */
import { environment } from '../../../environments/environment';

/** Custom Models */
import { LoginContext } from './login-context.model';
import { Credentials } from './credentials.model';
import { PasswordChangeRequest } from './password-change-request.model';
import { getOAuthConfig, getActiveAuthMode, AuthMode } from './oauth.config';
import {
  TENANT_MASTER_CREDENTIALS_KEY,
  TENANT_MASTER_USERNAME_KEY
} from 'app/system/tenant-management/models/tenant.model';
import {
  CBILD_CREDENTIALS_KEY,
  CBILD_LEGACY_ROLE_KEY,
  CBILD_USERNAME_KEY
} from 'app/credit-bureau/credit-bureau.models';
import { CreditBureauService } from 'app/credit-bureau/credit-bureau.service';

/** Custom Utilities */
import { DEFAULT_RETURN_URL, sanitizeReturnUrl } from '../utils/return-url.utils';
import { IdleTimeoutService } from '../../home/timeout-dialog/idle-timeout.service';

/**
 * Result of a silent token refresh:
 * - `refreshed`: a new access token is available.
 * - `rejected`: the provider refused the refresh, so the session is over.
 * - `unavailable`: the token endpoint could not be reached; the session is kept.
 * - `stale`: the session changed while the refresh ran, so the result belongs to no one.
 */
export type SessionRefreshResult =
  | { outcome: 'refreshed'; accessToken: string }
  | { outcome: 'rejected' }
  | { outcome: 'unavailable' }
  | { outcome: 'stale' };

/**
 * Authentication workflow.
 */
@Injectable()
export class AuthenticationService {
  private http = inject(HttpClient);
  private alertService = inject(AlertService);
  private authenticationInterceptor = inject(AuthenticationInterceptor);
  private oauthService = inject(OAuthService);
  private translateService = inject(TranslateService);
  private sessionSyncService = inject(SessionSyncService);
  private idleTimeoutService = inject(IdleTimeoutService);
  private creditBureauService = inject(CreditBureauService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  /**
   * Updates the password for the specified user.
   * @param {string} userId Target user identifier.
   * @param {*} passwordObj Payload containing the new password fields.
   * @returns Updated user response observable.
   */
  changePassword(userId: string, passwordObj: any) {
    return this.http.put(`/users/${userId}`, passwordObj);
  }

  /**
   * Changes the password of the signed-in user, then ends the session so they sign in again
   * with the new password.
   * @param {string | number} userId Identifier of the signed-in user.
   * @param {PasswordChangeRequest} passwordObj Payload containing the new password fields.
   * @returns Observable that emits once the password has been changed.
   */
  changeOwnPassword(userId: string | number, passwordObj: PasswordChangeRequest): Observable<unknown> {
    return this.http.put(`/users/${userId}`, passwordObj).pipe(
      tap(() => {
        this.alertService.alert({
          type: this.translateService.instant('errors.auth.passwordReset.type'),
          message: this.translateService.instant('errors.auth.passwordReset.message')
        });
        if (this.authMode === AuthMode.Basic) {
          this.invalidateTwoFactorTokenAfterPasswordChange(passwordObj.password);
        }
        this.logout().subscribe();
        // OIDC and OAuth2 logouts redirect to the login page themselves.
        if (this.authMode === AuthMode.Basic) {
          this.router.navigate(['/login'], { replaceUrl: true });
        }
      })
    );
  }

  /**
   * Invalidates the two-factor token once the password has changed under Basic authentication.
   *
   * The stored key still holds the old password, so the request is signed with a key for the new
   * one. Its errors are handled here, so a rejected request can't show a session-expired alert.
   * @param {string} newPassword The password that was just set.
   */
  /**
   * Parses a JSON value from storage, returning null when absent or malformed.
   */
  private readStoredJson<T>(storage: Storage, key: string): T | null {
    const raw = storage.getItem(key);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private invalidateTwoFactorTokenAfterPasswordChange(newPassword: string): void {
    const twoFactorToken = this.readStoredJson<{ token: string }>(
      this.storage,
      this.twoFactorAuthenticationTokenStorageKey
    );
    const username = this.getCredentials()?.username;
    if (!twoFactorToken || !username) {
      return;
    }
    const authenticationKey = btoa(String.fromCharCode(...new TextEncoder().encode(`${username}:${newPassword}`)));
    this.authenticationInterceptor.removeAuthorization();
    this.http
      .post(
        '/twofactor/invalidate',
        { token: twoFactorToken.token },
        {
          headers: new HttpHeaders({ Authorization: `Basic ${authenticationKey}` }),
          context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
        }
      )
      .subscribe({ error: () => undefined });
    this.authenticationInterceptor.removeTwoFactorAuthorization();
    // logout() then has no token left to invalidate with the old key.
    this.storage.removeItem(this.twoFactorAuthenticationTokenStorageKey);
  }

  private userLoggedIn$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  /** Observable that emits authentication state changes. */
  public readonly isAuthenticated$ = this.userLoggedIn$.asObservable();

  /** Denotes whether the user credentials should persist through sessions. */
  private rememberMe = false;
  /**
   * Denotes the type of storage:
   *
   * Session Storage: User credentials should not persist through sessions.
   *
   * Local Storage: User credentials should persist through sessions.
   */
  private storage: Storage = localStorage;
  private credentials: Credentials;
  private dialogShown = false;
  private authMode: AuthMode = AuthMode.Basic;
  /** Set once a rejected session has been ended, so parallel 401s end it only once. */
  private sessionInvalidated = false;
  /** Token refresh shared by the requests of this session that are rejected while it runs. */
  private pendingRefresh: Promise<SessionRefreshResult> | null = null;
  /** Session generations of the token requests that have not settled yet. */
  private readonly refreshesInFlight: number[] = [];
  /**
   * Token request shared by every caller of `refreshToken()` in one session generation,
   * with the refresh token it was sent with.
   */
  private tokenRequest: { epoch: number; promise: Promise<unknown>; refreshToken: string | null } | null = null;
  /** Sign-in this tab holds, to tell a refresh in another tab from a new sign-in there. */
  private sessionIdentity: string | null = null;

  /** Promise that resolves once the OIDC discovery document has been loaded. */
  private discoveryDocumentLoaded: Promise<boolean> = Promise.resolve(false);

  /** Key to store credentials in storage. */
  private readonly credentialsStorageKey = 'mifosXCredentials';
  /** Key to store two factor authentication token in storage. */
  private readonly twoFactorAuthenticationTokenStorageKey = 'mifosXTwoFactorAuthenticationToken';
  /** Key to keep the page to return to across the OAuth/OIDC redirect. */
  private readonly oauthReturnUrlStorageKey = 'mifosXOAuthReturnUrl';
  /** Key to store the refresh token that the stored OAuth tokens were renewed from. */
  private readonly renewedFromStorageKey = 'mifosXOAuthRenewedFrom';
  /** Wait before restoring a session again after the token endpoint could not be reached. */
  private readonly restoreRetryDelayMs = 30000;

  /**
   * Initializes the type of storage and authorization headers depending on whether
   * credentials are presently in storage or not.
   * @param {HttpClient} http Http Client to send requests.
   * @param {AlertService} alertService Alert Service.
   * @param {AuthenticationInterceptor} authenticationInterceptor Authentication Interceptor.
   * @param {OAuthService} oauthService OAuth Service.
   */
  constructor() {
    this.authMode = getActiveAuthMode();

    if (this.authMode !== AuthMode.Basic) {
      this.initializeOAuthService();
    }

    this.restoreSession();
    this.subscribeToCrossTabEvents();
  }

  /**
   * Configures the OAuth service with runtime settings and hooks up token listeners.
   */
  private initializeOAuthService(): void {
    const sessionKeys = [
      'nonce',
      'PKCE_verifier',
      'state'
    ];
    this.oauthService.configure(getOAuthConfig());
    this.shareTokenRequests();
    this.oauthService.setStorage({
      getItem: (key: string) =>
        sessionKeys.some((k) => key.includes(k)) ? sessionStorage.getItem(key) : localStorage.getItem(key),
      setItem: (key: string, value: string) => {
        if (sessionKeys.some((k) => key.includes(k))) {
          sessionStorage.setItem(key, value);
        } else if (!this.isOnlyStaleRefreshInFlight()) {
          // Tokens of a refresh started by a session that has ended since are dropped,
          // so they cannot overwrite those of a session that started meanwhile.
          localStorage.setItem(key, value);
          if (key === 'refresh_token') {
            // Records which refresh token a renewal replaced, so another tab of the same
            // sign-in can recognise it. Tokens from a sign-in replace no refresh token.
            if (this.tokenRequest?.refreshToken) {
              localStorage.setItem(this.renewedFromStorageKey, this.tokenRequest.refreshToken);
            } else {
              localStorage.removeItem(this.renewedFromStorageKey);
            }
          }
        }
      },
      removeItem: (key: string) => {
        if (sessionKeys.some((k) => key.includes(k))) {
          sessionStorage.removeItem(key);
        } else {
          localStorage.removeItem(key);
          if (key === 'refresh_token') {
            localStorage.removeItem(this.renewedFromStorageKey);
          }
        }
      }
    });

    // Load the OIDC discovery document so the library knows the authorization/token endpoints.
    // This must complete before initCodeFlow() or tryLoginCodeFlow() can work.
    this.discoveryDocumentLoaded = this.oauthService
      .loadDiscoveryDocumentAndTryLogin()
      .then(() => {
        this.oauthService.setupAutomaticSilentRefresh();
        return true;
      })
      .catch((err) => {
        console.error('Failed to load OIDC discovery document:', err);
        return false;
      });

    this.oauthService.events.subscribe((event) => {
      if (event.type !== 'token_received' && event.type !== 'token_refreshed') {
        return;
      }
      // A refresh emits token_received and then token_refreshed. When it was started by a
      // session that has ended since, neither may make its token the current authorization.
      if (!this.isOnlyStaleRefreshInFlight()) {
        this.updateCredentialsToken();
      }
    });

    this.cleanupLegacyStorage();
  }

  /**
   * Restores persisted credentials/tokens from storage and rehydrates the session state.
   */
  private restoreSession(sourceStorage?: Storage): void {
    const savedCredentials = this.getSavedCredentials(sourceStorage);
    if (!savedCredentials) return;

    this.rememberMe = !!savedCredentials.rememberMe;
    this.storage = this.authMode !== AuthMode.Basic || this.rememberMe ? localStorage : sessionStorage;
    this.sessionIdentity = this.identityOf(savedCredentials);

    if (this.authMode !== AuthMode.Basic) {
      // OAuth2/OIDC: Wait for discovery document before attempting token refresh
      this.discoveryDocumentLoaded.then((loaded) => {
        if (!loaded) return;
        if (this.oauthService.hasValidAccessToken()) {
          this.authenticationInterceptor.setAuthorizationToken(this.oauthService.getAccessToken());
          this.oauthService.setupAutomaticSilentRefresh();
          this.userLoggedIn$.next(true);
        } else if (this.oauthService.getRefreshToken()) {
          const epoch = currentSessionEpoch();
          this.refreshSession().then((result) => {
            if (result.outcome === 'refreshed') {
              this.userLoggedIn$.next(true);
            } else if (result.outcome === 'rejected') {
              this.logout().subscribe();
            } else if (result.outcome === 'unavailable') {
              // The token endpoint could not be reached, so the stored session may still be
              // valid: try again later unless the session changed or was restored meanwhile.
              setTimeout(() => {
                if (epoch === currentSessionEpoch() && !this.userLoggedIn$.value) {
                  this.restoreSession(sourceStorage);
                }
              }, this.restoreRetryDelayMs);
            }
          });
        }
      });
    } else {
      // Basic Auth
      this.authenticationInterceptor.setAuthorizationToken(savedCredentials.base64EncodedAuthenticationKey);

      const twoFactorToken = this.readStoredJson<{ token: string }>(
        this.storage,
        this.twoFactorAuthenticationTokenStorageKey
      );
      if (twoFactorToken) {
        this.authenticationInterceptor.setTwoFactorAccessToken(twoFactorToken.token);
      }

      this.userLoggedIn$.next(true);
    }
  }

  /** Reacts to login/logout/token-refresh events from other tabs. */
  private subscribeToCrossTabEvents(): void {
    this.sessionSyncService.onCrossTabLogin$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((sourceStorage) => {
      const incoming = this.identityOf(this.getSavedCredentials(sourceStorage));
      const replaced = !!this.credentials || (!!this.sessionIdentity && incoming !== this.sessionIdentity);
      this.sessionInvalidated = false;
      this.startSessionEpoch();
      // This tab takes over the other tab's sign-in, so a login here that stopped at the second factor
      // or a password change is abandoned.
      delete this.credentials;
      if (replaced) {
        // Its idle time and CB-ILD session belong to the sign-in it replaces. A copy of the same sign-in keeps them.
        this.idleTimeoutService.discardSignIn();
        this.creditBureauService.signOut();
      }
      this.restoreSession(sourceStorage);
      if (this.router.url.startsWith('/login')) {
        const returnUrl = sanitizeReturnUrl(this.router.parseUrl(this.router.url).queryParams['returnUrl']);
        this.router.navigateByUrl(returnUrl, { replaceUrl: true });
      }
    });

    this.sessionSyncService.onCrossTabLogout$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.startSessionEpoch();
      // A login waiting for its one-time password or a password change ends with the session.
      delete this.credentials;
      this.authenticationInterceptor.removeAuthorization();
      this.authenticationInterceptor.removeTwoFactorAuthorization();
      this.setCredentials(undefined, false);
      if (this.authMode !== AuthMode.Basic) {
        this.oauthService.logOut(true);
      }
      this.userLoggedIn$.next(false);
      this.router.navigate(['/login'], { replaceUrl: true, queryParams: { returnUrl: this.router.url } });
    });

    this.sessionSyncService.onCrossTabTokenRefresh$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((sourceStorage) => {
        const incoming = this.identityOf(this.getSavedCredentials(sourceStorage));
        if (this.sessionIdentity && incoming && incoming !== this.sessionIdentity) {
          // Another tab signed in again, as the same or a different user: that is a new
          // session, not a refresh.
          this.sessionInvalidated = false;
          this.startSessionEpoch();
          delete this.credentials;
          this.idleTimeoutService.discardSignIn();
          this.creditBureauService.signOut();
        }
        this.restoreSession(sourceStorage);
      });
  }

  /**
   * Persists the latest OAuth access token in both the interceptor and stored credentials.
   */
  private updateCredentialsToken(): void {
    const accessToken = this.oauthService.getAccessToken();
    if (!accessToken) return;

    this.authenticationInterceptor.setAuthorizationToken(accessToken);

    const credentials = this.getCredentials();
    if (credentials) {
      credentials.accessToken = accessToken;
      const payload = JSON.stringify(credentials);
      this.storage.setItem(this.credentialsStorageKey, payload);

      if (this.storage === sessionStorage) {
        this.sessionSyncService.broadcastSessionStorageChange('REFRESH', {
          creds: payload,
          twoFactor: this.storage.getItem(this.twoFactorAuthenticationTokenStorageKey)
        });
      }
    }
  }

  /**
   * Identifies the current sign-in, or null when signed out. A copy of the same sign-in received
   * from another tab keeps the id; signing in again gives a new one. A sign-in still waiting for its
   * second factor or a password change already has its id, and keeps it once it completes.
   */
  get currentSignIn(): string | null {
    // A pending sign-in replaces whatever session this tab had, so it comes first.
    return this.identityOf(this.credentials) ?? this.sessionIdentity;
  }

  /**
   * Identifies the sign-in the credentials belong to.
   * @param {Credentials} credentials Stored credentials, if any.
   * @returns {string | null} The sign-in's id, or null without credentials.
   */
  private identityOf(credentials: Credentials | null | undefined): string | null {
    if (!credentials) {
      return null;
    }
    // Credentials stored before sign-ins carried an id fall back to the user.
    return credentials.sessionId ?? (credentials.username ? `user:${credentials.username}` : null);
  }

  /**
   * Reads the cached credentials from session or local storage, if present.
   * @returns {Credentials | null} Stored credentials or null when absent.
   */
  private getSavedCredentials(sourceStorage?: Storage): Credentials | null {
    if (sourceStorage) {
      return this.readStoredJson<Credentials>(sourceStorage, this.credentialsStorageKey);
    }
    return (
      this.readStoredJson<Credentials>(sessionStorage, this.credentialsStorageKey) ??
      this.readStoredJson<Credentials>(localStorage, this.credentialsStorageKey)
    );
  }

  /**
   * Authenticates the user.
   * @param {LoginContext} loginContext Login parameters.
   * @returns {Observable<boolean>} True if authentication is successful.
   */
  login(loginContext?: LoginContext): Observable<boolean> {
    this.alertService.alert({
      type: this.translateService.instant('errors.auth.startType'),
      message: this.translateService.instant('errors.auth.pleaseWait')
    });

    if (this.authMode !== AuthMode.Basic) {
      // OAuth2/OIDC: Wait for the discovery document, then redirect to authorization server with PKCE
      // Read now: the route can change while discovery is pending (e.g. a login in another tab).
      const returnUrl = sanitizeReturnUrl(this.router.parseUrl(this.router.url).queryParams['returnUrl']);
      return from(
        this.discoveryDocumentLoaded.then((loaded) => {
          if (!loaded) {
            throw new Error('OIDC discovery document failed to load. Cannot redirect to login.');
          }
          this.storeOAuthReturnUrl(returnUrl);
          this.oauthService.initCodeFlow();
          return true;
        })
      );
    }

    if (!loginContext) {
      throw new Error('loginContext is required when using Basic authentication');
    }

    this.rememberMe = environment.enableRememberMe ? (loginContext?.remember ?? false) : false;
    this.storage = this.rememberMe ? localStorage : sessionStorage;

    // Basic Auth: Direct authentication with Fineract
    return this.http
      .post('/authentication', {
        username: loginContext.username,
        password: loginContext.password,
        remember: this.rememberMe
      })
      .pipe(
        map((credentials: Credentials) => {
          this.onLoginSuccess(credentials);
          return true;
        })
      );
  }

  /**
   * Fetches user details from the server.
   * @returns {Promise<void>} Promise that resolves when user details are fetched.
   */
  private async getUserDetails(): Promise<void> {
    const accessToken = this.oauthService.getAccessToken();

    return new Promise((resolve, reject) => {
      if (this.authMode === AuthMode.OIDC) {
        const url = `${environment.OIDC.oidcApiUrl}authentication/userdetails`;
        this.http.post<{ object: Credentials }>(url, { token: accessToken }).subscribe({
          next: (response) => {
            const credentials = response.object;
            credentials.accessToken = accessToken;
            this.onLoginSuccess(credentials);
            resolve();
          },
          error: (error) => {
            console.error('Failed to fetch user details:', error);
            reject(error);
          }
        });
      } else if (this.authMode === AuthMode.OAuth2) {
        const headers = new HttpHeaders().set('Authorization', `Bearer ${accessToken}`);
        const url = `${environment.oauth.serverUrl}/userdetails`;
        this.http.get<Credentials>(url, { headers }).subscribe({
          next: (credentials) => {
            credentials.accessToken = accessToken;
            this.onLoginSuccess(credentials);
            resolve();
          },
          error: (error) => {
            console.error('Failed to fetch user details:', error);
            reject(error);
          }
        });
      }
    });
  }

  /**
   * Sets the authorization token followed by one of the following:
   *
   * Sends an alert if two factor authentication is required.
   *
   * Sends an alert if password has expired and requires a reset.
   *
   * Sends an alert on successful login.
   * @param {Credentials} credentials Authenticated user credentials.
   */
  private onLoginSuccess(credentials: Credentials): void {
    this.sessionInvalidated = false;
    this.startSessionEpoch();
    // A new id for every sign-in, so other tabs tell it from a token refresh even for the same user.
    // randomUUID() exists only in secure contexts, so plain HTTP from another host uses the fallback.
    credentials.sessionId =
      globalThis.crypto?.randomUUID?.() ?? `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    // A new sign-in starts a new idle period; a restored session keeps the one it had.
    this.idleTimeoutService.startSignIn();
    this.userLoggedIn$.next(true); // ✅ notify observers
    // Ensure the rememberMe value is preserved in credentials
    credentials.rememberMe = this.rememberMe;

    if (this.authMode !== AuthMode.Basic) {
      this.authenticationInterceptor.setAuthorizationToken(credentials.accessToken);
    } else {
      this.authenticationInterceptor.setAuthorizationToken(credentials.base64EncodedAuthenticationKey);
    }
    if (credentials.isTwoFactorAuthenticationRequired) {
      this.credentials = credentials;
      this.alertService.alert({
        type: this.translateService.instant('errors.auth.twoFactor.type'),
        message: this.translateService.instant('errors.auth.twoFactor.message')
      });
    } else {
      if (credentials.shouldRenewPassword) {
        this.credentials = credentials;
        this.alertService.alert({
          type: this.translateService.instant('errors.auth.passwordExpired.type'),
          message: this.translateService.instant('errors.auth.passwordExpired.message')
        });
      } else {
        this.idleTimeoutService.completeSignIn();
        this.setCredentials(credentials);
        this.alertService.alert({
          type: this.translateService.instant('errors.auth.success.type'),
          message: this.translateService.instant('errors.auth.success.message', { username: credentials.username })
        });
        delete this.credentials;
      }
    }
  }

  /**
   * Keeps the login page's `returnUrl` in session storage, which survives the redirect to the
   * authorization server and back in this tab, so the callback can send the user back there.
   * @param {string} returnUrl Sanitized destination captured when login started.
   */
  private storeOAuthReturnUrl(returnUrl: string): void {
    if (returnUrl === DEFAULT_RETURN_URL) {
      sessionStorage.removeItem(this.oauthReturnUrlStorageKey);
    } else {
      sessionStorage.setItem(this.oauthReturnUrlStorageKey, returnUrl);
    }
  }

  /**
   * Reads and removes the destination kept by {@link login} before the OAuth/OIDC redirect.
   * @returns {string} The preserved route, or `/home` when none is safe to restore.
   */
  consumeOAuthReturnUrl(): string {
    const stored = sessionStorage.getItem(this.oauthReturnUrlStorageKey);
    sessionStorage.removeItem(this.oauthReturnUrlStorageKey);
    const returnUrl = sanitizeReturnUrl(stored);
    return returnUrl === DEFAULT_RETURN_URL ? '/home' : returnUrl;
  }

  /**
   * Handles the OAuth callback.
   * @returns {Promise<boolean>} True if the OAuth callback was successful.
   */
  async handleOAuthCallback(): Promise<boolean> {
    try {
      // Ensure the discovery document is loaded so the library knows the token endpoint
      const discoveryLoaded = await this.discoveryDocumentLoaded;
      if (!discoveryLoaded) {
        console.error('OIDC discovery document not loaded. Cannot process OAuth callback.');
        return false;
      }

      // index.html preserves the OAuth callback query string in sessionStorage before redirecting to /#/callback, since Angular routing consumes query params before the OAuth library can process them.
      let queryString = sessionStorage.getItem('oauth_callback_query');

      if (queryString) {
        sessionStorage.removeItem('oauth_callback_query');
        await this.oauthService.tryLoginCodeFlow({ customHashFragment: queryString });
      } else {
        await this.oauthService.tryLoginCodeFlow();
      }

      if (this.oauthService.hasValidAccessToken()) {
        await this.getUserDetails();
        return true;
      }

      return false;
    } catch (error) {
      console.error('OAuth callback failed:', error);
      return false;
    }
  }

  /**
   * Logs out the authenticated user and clears the credentials from storage.
   * @param {string} returnUrl Optional deep link to preserve after login.
   * @returns {Observable<boolean>} True if the user was logged out successfully.
   */
  logout(returnUrl?: string): Observable<boolean> {
    const twoFactorToken = this.readStoredJson<{ token: string }>(
      this.storage,
      this.twoFactorAuthenticationTokenStorageKey
    );
    if (twoFactorToken) {
      this.http.post('/twofactor/invalidate', { token: twoFactorToken.token }).subscribe();
    }
    this.authenticationInterceptor.removeTwoFactorAuthorization();

    // Clear any pending OAuth callback data
    sessionStorage.removeItem('oauth_callback_query');

    this.startSessionEpoch();
    // A login waiting for its one-time password or a password change ends with the session.
    delete this.credentials;
    this.authenticationInterceptor.removeAuthorization();
    this.setCredentials();
    this.resetDialog();
    this.userLoggedIn$.next(false);

    if (this.authMode === AuthMode.OIDC) {
      // OIDC: Use library to handle logout (redirects to OIDC provider)
      const baseRedirectUrl = `${window.location.origin}/#/login`;
      this.oauthService.postLogoutRedirectUri = returnUrl
        ? `${baseRedirectUrl}?returnUrl=${encodeURIComponent(returnUrl)}`
        : baseRedirectUrl;
      this.oauthService.logOut();
    } else if (this.authMode === AuthMode.OAuth2) {
      // OAuth2 (Fineract): Clear library tokens and server session
      this.oauthService.logOut(true); // true = don't redirect
      // Call Fineract logout endpoint in a popup to clear server session (includes JSESSIONID cookie)
      // Then close the popup and navigate to login page
      const logoutWindow = window.open(environment.oauth.logoutUrl, '_blank', 'width=100,height=100');
      setTimeout(() => {
        if (logoutWindow) {
          logoutWindow.close();
        }
        let targetUrl = `${window.location.origin}/#/login`;
        if (returnUrl) {
          targetUrl += `?returnUrl=${encodeURIComponent(returnUrl)}`;
        }
        window.location.href = targetUrl;
      }, 500);
    }
    return of(true);
  }

  /**
   * Whether a rejected request may be retried after a silent token refresh.
   * Only OAuth2/OIDC sessions holding a refresh token can be refreshed, and a
   * rejected call to the token endpoint itself never is: that call is the refresh.
   * @param {string} requestUrl URL of the rejected request.
   * @returns {boolean} True if a refresh can be attempted.
   */
  canRefreshSession(requestUrl: string): boolean {
    return (
      this.authMode !== AuthMode.Basic &&
      !this.sessionInvalidated &&
      // Before OIDC discovery completes there is no token endpoint to refresh against.
      !!this.oauthService.tokenEndpoint &&
      !this.isTokenEndpoint(requestUrl) &&
      !!this.oauthService.getRefreshToken()
    );
  }

  /**
   * Whether the URL is the OAuth token endpoint, which refreshes run against.
   *
   * An absolute endpoint is the exact URL the library posts to, so origin and path must
   * both match. A relative endpoint gets the API prefix added before it is sent, so only
   * the ending of the request path is compared.
   * @param {string} url Request URL.
   */
  isTokenEndpoint(url: string): boolean {
    const tokenEndpoint = this.oauthService.tokenEndpoint;
    if (!tokenEndpoint || !url) {
      return false;
    }
    const parse = (value: string): { origin: string; path: string } => {
      try {
        const parsed = new URL(value, window.location.origin);
        return { origin: parsed.origin, path: parsed.pathname.replace(/\/+$/, '') };
      } catch {
        return { origin: '', path: value.split(/[?#]/)[0].replace(/\/+$/, '') };
      }
    };
    const endpoint = parse(tokenEndpoint);
    const request = parse(url);
    if (!endpoint.path) {
      return false;
    }
    if (/^[a-z][a-z\d+.-]*:\/\//i.test(tokenEndpoint)) {
      return request.origin === endpoint.origin && request.path === endpoint.path;
    }
    return request.path === endpoint.path || request.path.endsWith(endpoint.path);
  }

  /**
   * Silently refreshes the OAuth2/OIDC access token. Requests of this session that are
   * rejected while a refresh is running share it instead of starting their own.
   * @returns {Promise<SessionRefreshResult>} What came of the refresh.
   */
  refreshSession(): Promise<SessionRefreshResult> {
    if (this.pendingRefresh) {
      return this.pendingRefresh;
    }
    const epoch = currentSessionEpoch();
    /** Refresh token the shared token request was sent with. */
    let sentWith: string | null = null;
    const refresh: Promise<SessionRefreshResult> = Promise.resolve()
      // Started inside the chain, so a configuration error is caught like a failed refresh.
      .then(() => {
        if (epoch !== currentSessionEpoch()) {
          // The session ended before the request was sent: it is not sent for the next one.
          throw new Error('Session ended before the token refresh started');
        }
        const request = this.oauthService.refreshToken();
        sentWith = this.tokenRequest?.refreshToken ?? null;
        return request;
      })
      .then((): SessionRefreshResult => {
        if (epoch !== currentSessionEpoch()) {
          // Its tokens were neither stored nor used, so there is nothing to undo.
          return { outcome: 'stale' };
        }
        const accessToken = this.oauthService.getAccessToken();
        if (!accessToken) {
          return { outcome: 'rejected' };
        }
        this.updateCredentialsToken();
        return { outcome: 'refreshed', accessToken };
      })
      .catch((error: unknown): SessionRefreshResult => {
        if (epoch !== currentSessionEpoch()) {
          return { outcome: 'stale' };
        }
        if (this.isTransientFailure(error)) {
          return { outcome: 'unavailable' };
        }
        // With single-use refresh tokens, another tab may have renewed the session with the
        // same token first. The provider then refuses this request, but the tokens that tab
        // stored are valid, so the session goes on with them.
        // Only tokens renewed from the refresh token this request sent belong to its sign-in;
        // tokens another tab stored for a new sign-in are never taken over.
        const accessToken = this.oauthService.getAccessToken();
        if (
          sentWith &&
          accessToken &&
          this.oauthService.getRefreshToken() !== sentWith &&
          localStorage.getItem(this.renewedFromStorageKey) === sentWith
        ) {
          this.updateCredentialsToken();
          return { outcome: 'refreshed', accessToken };
        }
        return { outcome: 'rejected' };
      })
      .finally(() => {
        if (this.pendingRefresh === refresh) {
          this.pendingRefresh = null;
        }
      });
    this.pendingRefresh = refresh;
    return refresh;
  }

  /** Whether a refresh started by a rejected request is running. */
  isRefreshingSession(): boolean {
    return this.pendingRefresh !== null;
  }

  /**
   * Whether a failed refresh says nothing about the session: the token endpoint was
   * unreachable, rate limited the request or had a server error, so the refresh token
   * may still be valid.
   * @param {unknown} error Rejection from the refresh.
   */
  private isTransientFailure(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.status === 0 || error.status === 429 || error.status >= 500);
  }

  /**
   * Makes every caller of `oauthService.refreshToken()` in one session generation share a
   * single token request: the library's automatic renewal, `refreshSession()` and the OIDC
   * services. With single-use refresh tokens a second request for the same token would be
   * refused and end a session that has just been renewed.
   *
   * Each request is recorded with its session generation until it settles, whoever started
   * it. The library stores the new tokens and emits its token events before the request
   * settles, so a request that outlives its session must already be known as stale then.
   */
  private shareTokenRequests(): void {
    const requestToken = this.oauthService.refreshToken.bind(this.oauthService);
    this.oauthService.refreshToken = () => {
      const epoch = currentSessionEpoch();
      if (!this.tokenRequest || this.tokenRequest.epoch !== epoch) {
        const refreshToken = this.oauthService.getRefreshToken() ?? null;
        this.refreshesInFlight.push(epoch);
        const promise = Promise.resolve()
          .then(() => requestToken())
          .finally(() => {
            this.refreshesInFlight.splice(this.refreshesInFlight.indexOf(epoch), 1);
            if (this.tokenRequest?.promise === promise) {
              this.tokenRequest = null;
            }
          });
        this.tokenRequest = { epoch, promise, refreshToken };
      }
      return this.tokenRequest.promise as ReturnType<OAuthService['refreshToken']>;
    };
  }

  /** Whether every refresh still running was started by a session that has ended since. */
  private isOnlyStaleRefreshInFlight(): boolean {
    const epoch = currentSessionEpoch();
    return this.refreshesInFlight.length > 0 && this.refreshesInFlight.every((started) => started !== epoch);
  }

  /**
   * Starts a new session generation. A refresh still running belongs to the session that
   * just ended, so requests of the new one start their own instead of joining it.
   */
  private startSessionEpoch(): void {
    nextSessionEpoch();
    this.pendingRefresh = null;
  }

  /**
   * Ends a session the server no longer accepts (for example the user was disabled,
   * the password was reset by an administrator or the token was revoked): clears the
   * stored credentials, tells other tabs and sends the user to the login page with
   * the current page kept as the return URL.
   *
   * Only the first call after a login does this, so requests rejected in parallel
   * lead to a single redirect. A rejection of a request sent before the current
   * session started (see {@link currentSessionEpoch}) is ignored, so it cannot end a
   * session the user has signed in to since.
   * @param {number | null} requestEpoch Session generation the rejected request was sent in, if known.
   * @returns {boolean} True if this call ended the session, false if it had already been ended.
   */
  invalidateSession(requestEpoch: number | null = null): boolean {
    if (this.sessionInvalidated || (requestEpoch !== null && requestEpoch !== currentSessionEpoch())) {
      return false;
    }
    this.sessionInvalidated = true;
    this.startSessionEpoch();
    // A login waiting for its one-time password belongs to the session that just ended.
    delete this.credentials;

    // A 401 raised by a resolver arrives before the navigation completes, so the
    // page being opened is the one to come back to.
    const navigation = this.router.currentNavigation();
    const currentUrl = navigation ? this.router.serializeUrl(navigation.extractedUrl) : this.router.url;
    const returnUrl = sanitizeReturnUrl(currentUrl);

    // The server already rejects the credentials, so nothing is sent to it here.
    sessionStorage.removeItem('oauth_callback_query');
    this.authenticationInterceptor.removeAuthorization();
    this.authenticationInterceptor.removeTwoFactorAuthorization();
    this.setCredentials();
    this.resetDialog();
    if (this.authMode !== AuthMode.Basic) {
      this.oauthService.logOut(true);
    }
    this.userLoggedIn$.next(false);

    this.router.navigate(['/login'], {
      replaceUrl: true,
      queryParams: returnUrl === DEFAULT_RETURN_URL ? {} : { returnUrl }
    });
    return true;
  }

  /**
   * Checks if the two factor access token for authenticated user is valid.
   * @returns {boolean} True if the two factor access token is valid or two factor authentication is not required.
   */
  twoFactorAccessTokenIsValid(): boolean {
    const twoFactorAccessToken = this.readStoredJson<{ validTo: number }>(
      this.storage,
      this.twoFactorAuthenticationTokenStorageKey
    );
    if (twoFactorAccessToken) {
      return new Date().getTime() < twoFactorAccessToken.validTo;
    }
    return true;
  }

  /**
   * Checks if the user is authenticated.
   * @returns {boolean} True if the user is authenticated.
   */
  isAuthenticated(): boolean {
    if (this.authMode !== AuthMode.Basic) {
      return this.oauthService.hasValidAccessToken();
    }
    return !!(this.getSavedCredentials() && this.twoFactorAccessTokenIsValid());
  }

  /**
   * Gets the user credentials.
   * @returns {Credentials} The user credentials if the user is authenticated otherwise null.
   */
  getCredentials(): Credentials | null {
    return this.readStoredJson<Credentials>(this.storage, this.credentialsStorageKey);
  }

  /**
   * Sets the user credentials.
   *
   * The credentials may be persisted across sessions by setting the `rememberMe` parameter to true.
   * Otherwise, the credentials are only persisted for the current session.
   *
   * @param {Credentials} credentials Authenticated user credentials.
   * @param {boolean} broadcast Whether to broadcast storage changes to other tabs.
   */
  private setCredentials(credentials?: Credentials, broadcast = true): void {
    if (credentials) {
      this.sessionIdentity = this.identityOf(credentials);
      credentials.rememberMe = this.rememberMe;
      if (this.authMode !== AuthMode.Basic) {
        this.storage = localStorage;
      } else {
        this.storage = this.rememberMe ? localStorage : sessionStorage;
      }
      const payload = JSON.stringify(credentials);
      this.storage.setItem(this.credentialsStorageKey, payload);

      if (broadcast && this.storage === sessionStorage) {
        this.sessionSyncService.broadcastSessionStorageChange('LOGIN', {
          creds: payload,
          twoFactor: this.storage.getItem(this.twoFactorAuthenticationTokenStorageKey)
        });
      }
    } else {
      this.sessionIdentity = null;
      // Clear credentials from both storage types to ensure complete logout
      [
        localStorage,
        sessionStorage
      ].forEach((store) => {
        store.removeItem(this.credentialsStorageKey);
        store.removeItem(this.twoFactorAuthenticationTokenStorageKey);
        // The tenant management master credential is a separate, higher-privilege session held in
        // this tab. Leaving it behind would let whoever logs in next administer every tenant.
        store.removeItem(TENANT_MASTER_CREDENTIALS_KEY);
        store.removeItem(TENANT_MASTER_USERNAME_KEY);
        // CB-ILD uses a separate in-memory credential; clear it (and any legacy storage keys)
        // on logout so the next signed-in user cannot reuse the previous CB-ILD session.
        store.removeItem(CBILD_CREDENTIALS_KEY);
        store.removeItem(CBILD_USERNAME_KEY);
        store.removeItem(CBILD_LEGACY_ROLE_KEY);
      });
      this.creditBureauService.signOut();
      this.cleanupLegacyStorage();

      if (broadcast && this.storage === sessionStorage) {
        this.sessionSyncService.broadcastSessionStorageChange('LOGOUT');
      }
    }
  }

  private cleanupLegacyStorage(): void {
    const legacyKeys = [
      'mifosXZitadelTokenDetails',
      'mifosXOAuthTokenDetails',
      'token_start_time',
      'refresh_expires_in',
      'mifosXZitadel',
      'auth_code'
      // Note: Do NOT remove 'PKCE_verifier' here - it's needed by angular-oauth2-oidc for the callback
    ];
    legacyKeys.forEach((key) => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
  }

  /**
   * Following functions are for two factor authentication and require
   * first level authorization headers to be setup for the requests.
   */

  /**
   * Gets the two factor authentication delivery methods available for the user.
   */
  getDeliveryMethods() {
    return this.http.get('/twofactor');
  }

  showDialog() {
    this.dialogShown = true;
  }

  resetDialog() {
    this.dialogShown = false;
  }

  hasDialogBeenShown() {
    return this.dialogShown;
  }

  /**
   * Requests OTP to be sent via the given delivery method.
   * @param {any} deliveryMethod Delivery method for the OTP.
   */
  requestOTP(deliveryMethod: any) {
    let httpParams = new HttpParams();
    httpParams = httpParams.set('deliveryMethod', deliveryMethod.name);
    httpParams = httpParams.set('extendedToken', this.rememberMe.toString());
    return this.http.post(`/twofactor`, {}, { params: httpParams });
  }

  /**
   * Validates the OTP and authenticates the user on success.
   * @param {string} otp
   */
  validateOTP(otp: string) {
    const httpParams = new HttpParams().set('token', otp);
    const epoch = currentSessionEpoch();
    return this.http.post(`/twofactor/validate`, {}, { params: httpParams }).pipe(
      map((response) => {
        // The login this password completes was ended while it was being checked.
        if (epoch !== currentSessionEpoch() || !this.credentials) {
          return;
        }
        this.onOTPValidateSuccess(response);
      })
    );
  }

  /**
   * Sets the two factor authorization token followed by one of the following:
   *
   * Sends an alert if password has expired and requires a reset.
   *
   * Sends an alert on successful login.
   * @param {any} response Two factor authentication token details.
   */
  private onOTPValidateSuccess(response: any): void {
    this.authenticationInterceptor.setTwoFactorAccessToken(response.token);
    if (this.credentials.shouldRenewPassword) {
      this.alertService.alert({
        type: this.translateService.instant('errors.auth.passwordExpired.type'),
        message: this.translateService.instant('errors.auth.passwordExpired.message')
      });
    } else {
      this.storage.setItem(this.twoFactorAuthenticationTokenStorageKey, JSON.stringify(response));
      this.idleTimeoutService.completeSignIn();
      this.setCredentials(this.credentials);
      this.alertService.alert({
        type: this.translateService.instant('errors.auth.success.type'),
        message: this.translateService.instant('errors.auth.success.message', { username: this.credentials.username })
      });
      delete this.credentials;
    }
  }

  /**
   * Resets the user's password and authenticates the user.
   * @param {any} passwordDetails New password.
   */
  resetPassword(passwordDetails: any) {
    const credentials = this.credentials;
    const epoch = currentSessionEpoch();
    return this.http.put(`/users/${credentials.userId}`, passwordDetails).pipe(
      map(() => {
        this.alertService.alert({
          type: this.translateService.instant('errors.auth.passwordReset.type'),
          message: this.translateService.instant('errors.auth.passwordReset.message')
        });
        if (epoch !== currentSessionEpoch()) {
          // The session ended while the password was being changed. The new password is
          // set; the user signs in with it, and a session started meanwhile is left alone.
          return;
        }
        this.authenticationInterceptor.removeAuthorization();
        this.authenticationInterceptor.removeTwoFactorAuthorization();
        const loginContext: LoginContext = {
          username: credentials.username,
          password: passwordDetails.password,
          remember: this.rememberMe
        };
        this.login(loginContext).subscribe();
      })
    );
  }

  /*
   * Get user logged in
   */
  getUserLoggedIn(): boolean {
    return this.userLoggedIn$.value;
  }
}
