/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { returnedCheckPaymentGuard } from './returned-check-payment.guard';

type MockCredentials = { permissions?: string[] } | null;

describe('returnedCheckPaymentGuard', () => {
  const originalRbac = environment.productionModeEnableRBAC;
  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = {} as RouterStateSnapshot;

  let authServiceMock: { getCredentials: jest.Mock<() => MockCredentials> };
  let router: Router;

  beforeEach(() => {
    authServiceMock = {
      getCredentials: jest.fn<() => MockCredentials>()
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: authServiceMock }
      ]
    });

    router = TestBed.inject(Router);
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
    TestBed.resetTestingModule();
  });

  function executeGuard(): boolean | UrlTree {
    return TestBed.runInInjectionContext(() => returnedCheckPaymentGuard(mockRoute, mockState)) as boolean | UrlTree;
  }

  it('returns true when RBAC is disabled without checking credentials', () => {
    environment.productionModeEnableRBAC = false;

    const result = executeGuard();

    expect(result).toBe(true);
    expect(authServiceMock.getCredentials).not.toHaveBeenCalled();
  });

  it.each([
    'ALL_FUNCTIONS',
    'ALL_FUNCTIONS_READ',
    'READ_BASE_TELLER_RETURNED_CHECK_PAYMENT'
  ])('returns true when RBAC is enabled and user has %s permission', (permission) => {
    environment.productionModeEnableRBAC = true;
    authServiceMock.getCredentials.mockReturnValue({ permissions: [permission] });

    const result = executeGuard();

    expect(result).toBe(true);
  });

  it.each<{ label: string; credentials: MockCredentials }>([
    { label: 'user lacks required permissions', credentials: { permissions: ['READ_TELLER'] } },
    { label: 'user has empty permissions', credentials: { permissions: [] } },
    { label: 'credentials omit permissions', credentials: {} },
    { label: 'credentials are null', credentials: null }
  ])('redirects to /organization when RBAC is enabled and $label', ({ credentials }) => {
    environment.productionModeEnableRBAC = true;
    authServiceMock.getCredentials.mockReturnValue(credentials);

    const result = executeGuard();

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/organization');
  });
});
