/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { Subject, takeUntil, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { environment } from 'environments/environment';
import { CreditBureauService } from './credit-bureau.service';
import { CBILD_CREDENTIALS_KEY, CBILD_LEGACY_ROLE_KEY, CBILD_USERNAME_KEY } from './credit-bureau.models';

/**
 * The shared Jest setup replaces storage with call spies that keep nothing, so these tests install
 * a real in-memory one to verify credentials are never written to browser storage and legacy keys
 * are removed on sign-in and sign-out.
 */
function installInMemorySessionStorage(): void {
  const entries = new Map<string, string>();
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (entries.has(key) ? entries.get(key) : null),
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
      clear: () => entries.clear(),
      key: (index: number) => [...entries.keys()][index] ?? null,
      get length() {
        return entries.size;
      }
    }
  });
}

describe('CreditBureauService', () => {
  let service: CreditBureauService;
  let httpTesting: HttpTestingController;
  const baseUrl = environment.pluginBaseUrl;

  beforeEach(() => {
    installInMemorySessionStorage();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        CreditBureauService
      ]
    });
    service = TestBed.inject(CreditBureauService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.clear();
  });

  it('starts signed out and sends no Authorization header when unauthenticated', () => {
    expect(service.isSignedIn()).toBe(false);
    expect(service.username()).toBeNull();
    expect(service.getHeaders().has('Authorization')).toBe(false);
    expect(service.getHeaders().get('Content-Type')).toBe('application/json');
  });

  it('verifies credentials via submissions/history and keeps them only in memory on 200', () => {
    sessionStorage.setItem(CBILD_CREDENTIALS_KEY, 'legacy-token');
    sessionStorage.setItem(CBILD_USERNAME_KEY, 'legacy-user');
    sessionStorage.setItem(CBILD_LEGACY_ROLE_KEY, 'COMPLIANCE');

    let completed = false;
    service.signIn('analyst_one', 's3cr3t').subscribe(() => {
      completed = true;
    });

    const req = httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`);
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe(`Basic ${btoa('analyst_one:s3cr3t')}`);
    req.flush({ _embedded: {}, page: { size: 1, totalElements: 0, totalPages: 0, number: 0 } });

    expect(completed).toBe(true);
    expect(service.isSignedIn()).toBe(true);
    expect(service.username()).toBe('analyst_one');
    expect(sessionStorage.getItem(CBILD_CREDENTIALS_KEY)).toBeNull();
    expect(sessionStorage.getItem(CBILD_USERNAME_KEY)).toBeNull();
    expect(sessionStorage.getItem(CBILD_LEGACY_ROLE_KEY)).toBeNull();
    expect(service.getHeaders().get('Authorization')).toBe(`Basic ${btoa('analyst_one:s3cr3t')}`);
  });

  it('accepts 403 during signIn so valid non-submission roles (e.g. KYC_OFFICER) can authenticate', () => {
    sessionStorage.setItem(CBILD_LEGACY_ROLE_KEY, 'COMPLIANCE');
    let completed = false;
    service.signIn('kyc_user', 'real-pass').subscribe(() => {
      completed = true;
    });

    const req = httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`);
    req.flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

    expect(completed).toBe(true);
    expect(service.isSignedIn()).toBe(true);
    expect(service.username()).toBe('kyc_user');
    expect(sessionStorage.getItem(CBILD_CREDENTIALS_KEY)).toBeNull();
    expect(sessionStorage.getItem(CBILD_USERNAME_KEY)).toBeNull();
    expect(sessionStorage.getItem(CBILD_LEGACY_ROLE_KEY)).toBeNull();
  });

  it('rejects signIn on 401 without storing credentials', () => {
    let status = 0;
    service.signIn('bad_user', 'wrong').subscribe({
      error: (err) => {
        status = err.status;
      }
    });

    const req = httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`);
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(service.isSignedIn()).toBe(false);
    expect(service.username()).toBeNull();
  });

  it('does not let a late signIn restore the session after signOut', () => {
    let emitted = false;
    service.signIn('user_a', 'secret_a').subscribe(() => {
      emitted = true;
    });

    const req = httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`);
    service.signOut();

    expect(req.cancelled).toBe(true);
    expect(emitted).toBe(false);
    expect(service.isSignedIn()).toBe(false);
    expect(service.username()).toBeNull();
  });

  it('does not let a late 401 from an earlier generation sign out a replacement session', () => {
    // Sign in user A, capture the internal session-generation guard directly with a stubbed late 401.
    service.signIn('user_a', 'secret_a').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });

    const staleRequest = new Subject<unknown>();
    const wrapped$ = (service as any).handleAuthErrors(staleRequest.asObservable());
    let errors = 0;
    wrapped$.subscribe({ error: () => errors++ });

    service.signOut();
    service.signIn('user_b', 'secret_b').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });

    // Even if a stale 401 arrives after unsubscription boundary, replacement session stays intact.
    staleRequest.error(new HttpErrorResponse({ status: 401 }));
    expect(errors).toBe(0);
    expect(service.isSignedIn()).toBe(true);
    expect(service.username()).toBe('user_b');

    // A 401 from the current generation still signs out user B.
    const current$ = (service as any).handleAuthErrors(throwError(() => new HttpErrorResponse({ status: 401 })));
    current$.subscribe({ error: () => errors++ });
    expect(errors).toBe(1);
    expect(service.isSignedIn()).toBe(false);
  });

  it('encodes UTF-8 passwords safely', () => {
    service.signIn('officer', 'pässwörd').subscribe();

    const expectedBytes = new TextEncoder().encode('officer:pässwörd');
    let binary = '';
    expectedBytes.forEach((b) => (binary += String.fromCharCode(b)));
    const expectedToken = btoa(binary);

    const req = httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`);
    expect(req.request.headers.get('Authorization')).toBe(`Basic ${expectedToken}`);
    req.flush({ _embedded: {}, page: { size: 1, totalElements: 0, totalPages: 0, number: 0 } });
  });

  it('clears in-memory credentials, legacy keys, and emits sessionEnded$ on signOut', () => {
    service.signIn('analyst_one', 's3cr3t').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });
    sessionStorage.setItem(CBILD_CREDENTIALS_KEY, 'stale');
    sessionStorage.setItem(CBILD_USERNAME_KEY, 'stale');
    sessionStorage.setItem(CBILD_LEGACY_ROLE_KEY, 'COMPLIANCE');

    let endedCount = 0;
    service.sessionEnded$.subscribe(() => endedCount++);

    service.signOut();

    expect(endedCount).toBe(1);
    expect(service.isSignedIn()).toBe(false);
    expect(service.username()).toBeNull();
    expect(sessionStorage.getItem(CBILD_CREDENTIALS_KEY)).toBeNull();
    expect(sessionStorage.getItem(CBILD_USERNAME_KEY)).toBeNull();
    expect(sessionStorage.getItem(CBILD_LEGACY_ROLE_KEY)).toBeNull();
    expect(service.getHeaders().has('Authorization')).toBe(false);
  });

  it('signs out automatically and emits sessionEnded$ when a current-session API call returns 401', () => {
    service.signIn('analyst_one', 's3cr3t').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });

    let endedCount = 0;
    service.sessionEnded$.subscribe(() => endedCount++);

    let errStatus = 0;
    service.getBureauReadiness(42).subscribe({
      error: (err) => {
        errStatus = err.status;
      }
    });

    const req = httpTesting.expectOne(`${baseUrl}/api/clients/42/bureau-readiness`);
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(errStatus).toBe(401);
    expect(endedCount).toBe(1);
    expect(service.isSignedIn()).toBe(false);
    expect(service.sessionExpired()).toBe(true);
  });

  it('keeps sessionExpired available when a gated view cancels its request on sessionEnded$, and clears it on next signIn', () => {
    service.signIn('analyst_one', 's3cr3t').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });

    const sessionReset$ = new Subject<void>();
    service.sessionEnded$.subscribe(() => sessionReset$.next());

    let errorHandlerCalled = false;
    service
      .getBureauReadiness(42)
      .pipe(takeUntil(sessionReset$))
      .subscribe({
        error: () => {
          errorHandlerCalled = true;
        }
      });

    httpTesting
      .expectOne(`${baseUrl}/api/clients/42/bureau-readiness`)
      .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    // The view subscription completed via sessionReset$, so its error callback never ran —
    // the login card can still display the expiry message from service state.
    expect(errorHandlerCalled).toBe(false);
    expect(service.isSignedIn()).toBe(false);
    expect(service.sessionExpired()).toBe(true);

    // Explicit sign-out clears the expiry banner.
    service.signOut();
    expect(service.sessionExpired()).toBe(false);

    // Re-entering 401 state then signing in successfully also clears sessionExpired.
    service.signIn('analyst_one', 's3cr3t').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });
    service.getBureauReadiness(42).subscribe({ error: () => undefined });
    httpTesting
      .expectOne(`${baseUrl}/api/clients/42/bureau-readiness`)
      .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(service.sessionExpired()).toBe(true);

    service.signIn('analyst_two', 's3cr3t2').subscribe();
    httpTesting.expectOne(`${baseUrl}/api/submissions/history?page=0&size=1`).flush({
      _embedded: {},
      page: { size: 1, totalElements: 0, totalPages: 0, number: 0 }
    });
    expect(service.sessionExpired()).toBe(false);
  });

  it('rejects non-HTTPS and lookalike loopback pluginBaseUrl values before sending credentials', () => {
    const disallowedUrls = [
      'http://cbild.example.com',
      'http://localhost.example.com',
      'http://127.0.0.1.example.com',
      'not-a-url'
    ];

    for (const url of disallowedUrls) {
      (service as any).baseUrl = url;
      let capturedStatus = 0;
      service.signIn('analyst_one', 's3cr3t').subscribe({
        error: (err) => {
          capturedStatus = err.status;
        }
      });
      expect(capturedStatus).toBe(400);
      httpTesting.expectNone(() => true);

      let requestStatus = 0;
      service.getBureauReadiness(1).subscribe({
        error: (err) => {
          requestStatus = err.status;
        }
      });
      expect(requestStatus).toBe(400);
      httpTesting.expectNone(() => true);
    }

    // Exact loopback hosts are allowed for local development.
    for (const url of [
      'http://localhost:8084',
      'http://127.0.0.1:8084',
      'http://[::1]:8084',
      'https://cbild.mifos.community'
    ]) {
      (service as any).baseUrl = url;
      service.signIn('analyst_one', 's3cr3t').subscribe();
      const req = httpTesting.expectOne(`${url}/api/submissions/history?page=0&size=1`);
      req.flush({ _embedded: {}, page: { size: 1, totalElements: 0, totalPages: 0, number: 0 } });
      service.signOut();
    }
  });
});
