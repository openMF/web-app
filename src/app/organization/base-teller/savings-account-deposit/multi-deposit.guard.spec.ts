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
import {
  canReadDepositSessions,
  hasTellerPermission,
  multiDepositGuard,
  SESSION_RESOURCE
} from './multi-deposit.guard';

type MockCredentials = Partial<Credentials> | null;

const READ_SESSION = `READ_${SESSION_RESOURCE}`;
const CREATE_SESSION = `CREATE_${SESSION_RESOURCE}`;
const REQUIRED_READ_PERMISSIONS = [
  READ_SESSION,
  'READ_CLIENT',
  'READ_SAVINGSACCOUNT'
] as const;

describe('hasTellerPermission', () => {
  it.each([
    READ_SESSION,
    'READ_CLIENT',
    'READ_SAVINGSACCOUNT',
    CREATE_SESSION
  ])('should grant %s when user has ALL_FUNCTIONS', (permission) => {
    expect(hasTellerPermission(['ALL_FUNCTIONS'], permission)).toBe(true);
  });

  it.each([
    READ_SESSION,
    'READ_CLIENT',
    'READ_SAVINGSACCOUNT'
  ])('should grant read permission %s when user has ALL_FUNCTIONS_READ', (permission) => {
    expect(hasTellerPermission(['ALL_FUNCTIONS_READ'], permission)).toBe(true);
  });

  it.each([
    CREATE_SESSION,
    `UPDATE_${SESSION_RESOURCE}`,
    `DELETE_${SESSION_RESOURCE}`
  ])('should deny non-READ permission %s when user only has ALL_FUNCTIONS_READ', (permission) => {
    expect(hasTellerPermission(['ALL_FUNCTIONS_READ'], permission)).toBe(false);
  });

  it.each([
    READ_SESSION,
    CREATE_SESSION
  ])('should grant %s when exact permission is present', (permission) => {
    expect(
      hasTellerPermission(
        [
          'READ_TELLER',
          permission
        ],
        permission
      )
    ).toBe(true);
  });

  it.each<{ label: string; permissions: readonly string[]; target: string }>([
    { label: 'unrelated permissions', permissions: [
        'READ_TELLER',
        'READ_CLIENT'
      ], target: READ_SESSION },
    { label: 'empty permissions', permissions: [], target: READ_SESSION }
  ])('should deny when user has $label', ({ permissions, target }) => {
    expect(hasTellerPermission(permissions, target)).toBe(false);
  });
});

describe('canReadDepositSessions', () => {
  it('should return true when all three required permissions are present', () => {
    expect(canReadDepositSessions([...REQUIRED_READ_PERMISSIONS])).toBe(true);
  });

  it.each([
    'ALL_FUNCTIONS',
    'ALL_FUNCTIONS_READ'
  ])('should return true when user has %s', (permission) => {
    expect(canReadDepositSessions([permission])).toBe(true);
  });

  it.each<{ label: string; permissions: readonly string[] }>([
    { label: 'missing READ_BASE_TELLER_DEPOSIT_SESSION', permissions: [
        'READ_CLIENT',
        'READ_SAVINGSACCOUNT'
      ] },
    { label: 'missing READ_CLIENT', permissions: [
        READ_SESSION,
        'READ_SAVINGSACCOUNT'
      ] },
    { label: 'missing READ_SAVINGSACCOUNT', permissions: [
        READ_SESSION,
        'READ_CLIENT'
      ] },
    { label: 'only non-READ session permission', permissions: [
        CREATE_SESSION,
        'READ_CLIENT',
        'READ_SAVINGSACCOUNT'
      ] },
    { label: 'empty permissions array', permissions: [] }
  ])('should return false when $label', ({ permissions }) => {
    expect(canReadDepositSessions(permissions)).toBe(false);
  });
});

describe('multiDepositGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function runGuard(credentials: MockCredentials): {
    result: ReturnType<typeof multiDepositGuard>;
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
    const result = TestBed.runInInjectionContext(() => multiDepositGuard(route, state));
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
    { label: 'unrelated permissions', credentials: { permissions: [
          'READ_TELLER',
          CREATE_SESSION
        ] } },
    { label: 'missing READ_SAVINGSACCOUNT', credentials: { permissions: [
          READ_SESSION,
          'READ_CLIENT'
        ] } },
    { label: 'missing READ_CLIENT', credentials: { permissions: [
          READ_SESSION,
          'READ_SAVINGSACCOUNT'
        ] } },
    {
      label: 'missing READ_BASE_TELLER_DEPOSIT_SESSION',
      credentials: { permissions: [
          'READ_CLIENT',
          'READ_SAVINGSACCOUNT'
        ] }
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
