/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Credentials } from 'app/core/authentication/credentials.model';
import { environment } from 'environments/environment';
import { canReadCashTransfers, cashTransferGuard } from './cash-transfer.guard';

describe('canReadCashTransfers', () => {
  it.each([
    ['ALL_FUNCTIONS'],
    ['ALL_FUNCTIONS_READ'],
    ['READ_BASE_TELLER_CASH_TRANSFER']
  ])('returns true when %s permission is present', (permission) => {
    expect(canReadCashTransfers([permission])).toBe(true);
  });

  it.each([
    [
      'ALL_FUNCTIONS',
      [
        'READ_CLIENT',
        'ALL_FUNCTIONS',
        'READ_OFFICE'
      ]
    ],
    [
      'ALL_FUNCTIONS_READ',
      [
        'READ_OFFICE',
        'ALL_FUNCTIONS_READ'
      ]
    ],
    [
      'READ_BASE_TELLER_CASH_TRANSFER',
      [
        'READ_TELLER',
        'READ_BASE_TELLER_CASH_TRANSFER'
      ]
    ]
  ])('returns true when %s is present alongside other permissions', (_label, permissions) => {
    expect(canReadCashTransfers(permissions)).toBe(true);
  });

  it.each<[
      string,
      string[]
    ]>([
    [
      'empty permissions array',
      []
    ],
    [
      'unrelated teller permission',
      ['READ_TELLER']
    ],
    [
      'write-only transfer permission',
      ['CREATE_BASE_TELLER_CASH_TRANSFER']
    ],
    [
      'multiple unrelated permissions',
      [
        'READ_CLIENT',
        'READ_LOAN',
        'READ_OFFICE'
      ]
    ]
  ])('returns false for %s', (_label, permissions) => {
    expect(canReadCashTransfers(permissions)).toBe(false);
  });
});

describe('cashTransferGuard', () => {
  const originalRbac = environment.productionModeEnableRBAC;
  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = {} as RouterStateSnapshot;

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
    TestBed.resetTestingModule();
  });

  function setupGuard(credentials: Partial<Credentials> | null): {
    result: ReturnType<typeof cashTransferGuard>;
    router: Router;
    getCredentials: jest.Mock<() => Partial<Credentials> | null>;
  } {
    const getCredentials = jest.fn<() => Partial<Credentials> | null>(() => credentials);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthenticationService,
          useValue: { getCredentials }
        }
      ]
    });

    const router = TestBed.inject(Router);
    const result = TestBed.runInInjectionContext(() => cashTransferGuard(mockRoute, mockState));

    return { result, router, getCredentials };
  }

  it.each([
    ['ALL_FUNCTIONS'],
    ['ALL_FUNCTIONS_READ'],
    ['READ_BASE_TELLER_CASH_TRANSFER']
  ])('returns true when user has %s permission', (permission) => {
    const { result, getCredentials } = setupGuard({ permissions: [permission] });

    expect(getCredentials).toHaveBeenCalledTimes(1);
    expect(result).toBe(true);
  });

  it.each<[
      string,
      Partial<Credentials> | null
    ]>([
    [
      'unrelated permissions',
      { permissions: ['READ_TELLER'] }
    ],
    [
      'empty permissions',
      { permissions: [] }
    ],
    [
      'null credentials',
      null
    ],
    [
      'empty credentials object',
      {}
    ]
  ])('redirects to /organization/base-teller when given %s', (_label, credentials) => {
    const { result, router } = setupGuard(credentials);

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/organization/base-teller');
  });

  it('enforces authorization even when legacy RBAC flag is disabled', () => {
    environment.productionModeEnableRBAC = false;

    const { result, router } = setupGuard({ permissions: [] });

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/organization/base-teller');
  });
});
