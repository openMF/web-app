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
import { canReadClosing, endOfDayClosingGuard } from './end-of-day-closing.guard';

type MockCredentials = { permissions?: string[] } | null;

describe('canReadClosing', () => {
  it.each<{ label: string; permissions: readonly string[] }>([
    { label: 'ALL_FUNCTIONS', permissions: ['ALL_FUNCTIONS'] },
    { label: 'ALL_FUNCTIONS_READ', permissions: ['ALL_FUNCTIONS_READ'] },
    { label: 'READ_BASE_TELLER_END_OF_DAY_CLOSING', permissions: ['READ_BASE_TELLER_END_OF_DAY_CLOSING'] },
    {
      label: 'authorized permission mixed with unrelated permissions',
      permissions: [
        'READ_TELLER',
        'READ_BASE_TELLER_END_OF_DAY_CLOSING',
        'UPDATE_CLIENT'
      ]
    }
  ])('returns true when permissions include $label', ({ permissions }) => {
    expect(canReadClosing(permissions)).toBe(true);
  });

  it.each<{ label: string; permissions: readonly string[] }>([
    { label: 'empty permissions list', permissions: [] },
    { label: 'unrelated teller permission', permissions: ['READ_TELLER'] },
    { label: 'create closing permission only', permissions: ['CREATE_BASE_TELLER_END_OF_DAY_CLOSING'] },
    { label: 'reprint closing permission only', permissions: ['REPRINT_BASE_TELLER_END_OF_DAY_CLOSING'] },
    { label: 'lowercase permission string', permissions: ['read_base_teller_end_of_day_closing'] }
  ])('returns false for $label', ({ permissions }) => {
    expect(canReadClosing(permissions)).toBe(false);
  });
});

describe('endOfDayClosingGuard', () => {
  const originalRbac = environment.productionModeEnableRBAC;
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  let getCredentialsMock: jest.Mock<() => MockCredentials>;
  let router: Router;

  beforeEach(() => {
    getCredentialsMock = jest.fn<() => MockCredentials>(() => null);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthenticationService,
          useValue: { getCredentials: getCredentialsMock }
        }
      ]
    });

    router = TestBed.inject(Router);
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function runGuard(): ReturnType<typeof endOfDayClosingGuard> {
    return TestBed.runInInjectionContext(() => endOfDayClosingGuard(route, state));
  }

  it('returns true immediately when productionModeEnableRBAC is false', () => {
    environment.productionModeEnableRBAC = false;

    expect(runGuard()).toBe(true);
    expect(getCredentialsMock).not.toHaveBeenCalled();
  });

  it.each<{ label: string; permissions: string[] }>([
    { label: 'ALL_FUNCTIONS', permissions: ['ALL_FUNCTIONS'] },
    { label: 'ALL_FUNCTIONS_READ', permissions: ['ALL_FUNCTIONS_READ'] },
    { label: 'READ_BASE_TELLER_END_OF_DAY_CLOSING', permissions: ['READ_BASE_TELLER_END_OF_DAY_CLOSING'] },
    {
      label: 'authorized permission alongside unrelated permissions',
      permissions: [
        'READ_TELLER',
        'ALL_FUNCTIONS_READ'
      ]
    }
  ])('returns true when RBAC is enabled and user has $label', ({ permissions }) => {
    environment.productionModeEnableRBAC = true;
    getCredentialsMock.mockReturnValue({ permissions });

    expect(runGuard()).toBe(true);
    expect(getCredentialsMock).toHaveBeenCalledTimes(1);
  });

  it.each<{ label: string; credentials: MockCredentials }>([
    { label: 'unrelated permissions', credentials: { permissions: ['READ_TELLER'] } },
    {
      label: 'create-only closing permission',
      credentials: { permissions: ['CREATE_BASE_TELLER_END_OF_DAY_CLOSING'] }
    },
    { label: 'empty permissions array', credentials: { permissions: [] } },
    { label: 'credentials without permissions property', credentials: {} },
    { label: 'null credentials', credentials: null }
  ])(
    'returns UrlTree redirecting to /organization/base-teller when RBAC is enabled and user has $label',
    ({ credentials }) => {
      environment.productionModeEnableRBAC = true;
      getCredentialsMock.mockReturnValue(credentials);

      const result = runGuard();

      expect(result).toBeInstanceOf(UrlTree);
      expect(router.serializeUrl(result as UrlTree)).toBe('/organization/base-teller');
      expect(getCredentialsMock).toHaveBeenCalledTimes(1);
    }
  );
});
