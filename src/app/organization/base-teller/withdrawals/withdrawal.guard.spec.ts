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
import { canReadWithdrawals, withdrawalGuard } from './withdrawal.guard';

type MockCredentials = Partial<Credentials> | null;

const REQUIRED_READ_PERMISSIONS = [
  'READ_BASE_TELLER_WITHDRAWAL',
  'READ_CLIENT',
  'READ_SAVINGSACCOUNT'
] as const;

describe('canReadWithdrawals', () => {
  it('should return true when all three required permissions are present', () => {
    expect(canReadWithdrawals([...REQUIRED_READ_PERMISSIONS])).toBe(true);
  });

  it.each([
    'ALL_FUNCTIONS',
    'ALL_FUNCTIONS_READ'
  ])('should return true when user has %s', (permission) => {
    expect(canReadWithdrawals([permission])).toBe(true);
  });

  it.each<{ label: string; permissions: readonly string[] }>([
    {
      label: 'missing READ_BASE_TELLER_WITHDRAWAL',
      permissions: [
        'READ_CLIENT',
        'READ_SAVINGSACCOUNT'
      ]
    },
    {
      label: 'missing READ_CLIENT',
      permissions: [
        'READ_BASE_TELLER_WITHDRAWAL',
        'READ_SAVINGSACCOUNT'
      ]
    },
    {
      label: 'missing READ_SAVINGSACCOUNT',
      permissions: [
        'READ_BASE_TELLER_WITHDRAWAL',
        'READ_CLIENT'
      ]
    },
    {
      label: 'only non-READ withdrawal permission',
      permissions: [
        'CREATE_BASE_TELLER_WITHDRAWAL',
        'READ_CLIENT',
        'READ_SAVINGSACCOUNT'
      ]
    },
    {
      label: 'empty permissions array',
      permissions: []
    }
  ])('should return false when $label', ({ permissions }) => {
    expect(canReadWithdrawals(permissions)).toBe(false);
  });
});

describe('withdrawalGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function runGuard(credentials: MockCredentials): {
    result: ReturnType<typeof withdrawalGuard>;
    router: Router;
  } {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => credentials) }
        }
      ]
    });

    const router = TestBed.inject(Router);
    const result = TestBed.runInInjectionContext(() => withdrawalGuard(route, state));
    return { result, router };
  }

  it.each<{ label: string; permissions: string[] }>([
    { label: 'all three required permissions', permissions: [...REQUIRED_READ_PERMISSIONS] },
    { label: 'ALL_FUNCTIONS', permissions: ['ALL_FUNCTIONS'] },
    { label: 'ALL_FUNCTIONS_READ', permissions: ['ALL_FUNCTIONS_READ'] }
  ])('should allow access when user has $label', ({ permissions }) => {
    const { result } = runGuard({ permissions });
    expect(result).toBe(true);
  });

  it.each<{ label: string; credentials: MockCredentials }>([
    {
      label: 'unrelated permissions',
      credentials: {
        permissions: [
          'READ_TELLER',
          'CREATE_BASE_TELLER_WITHDRAWAL'
        ]
      }
    },
    {
      label: 'missing READ_BASE_TELLER_WITHDRAWAL',
      credentials: {
        permissions: [
          'READ_CLIENT',
          'READ_SAVINGSACCOUNT'
        ]
      }
    },
    {
      label: 'missing READ_CLIENT',
      credentials: {
        permissions: [
          'READ_BASE_TELLER_WITHDRAWAL',
          'READ_SAVINGSACCOUNT'
        ]
      }
    },
    {
      label: 'missing READ_SAVINGSACCOUNT',
      credentials: {
        permissions: [
          'READ_BASE_TELLER_WITHDRAWAL',
          'READ_CLIENT'
        ]
      }
    },
    { label: 'empty permissions', credentials: { permissions: [] } },
    { label: 'null credentials', credentials: null },
    { label: 'missing permissions field', credentials: {} }
  ])('should redirect to /organization/base-teller when credentials have $label', ({ credentials }) => {
    const { result, router } = runGuard(credentials);
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/organization/base-teller');
  });
});
