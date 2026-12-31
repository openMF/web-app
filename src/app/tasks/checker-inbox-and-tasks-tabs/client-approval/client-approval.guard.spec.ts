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
import { clientApprovalBatchGuard, clientApprovalReadGuard } from './client-approval.guard';

type MockCredentials = Partial<Credentials> | null;

describe('clientApprovalReadGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function runReadGuard(credentials: MockCredentials): {
    result: ReturnType<typeof clientApprovalReadGuard>;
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
    const result = TestBed.runInInjectionContext(() => clientApprovalReadGuard(route, state));
    return { result, router };
  }

  it.each([
    'ALL_FUNCTIONS',
    'ALL_FUNCTIONS_READ',
    'READ_CLIENT'
  ])('should allow access when user has %s permission', (permission) => {
    const { result } = runReadGuard({ permissions: [permission] });
    expect(result).toBe(true);
  });

  it('should allow access when an allowed permission is present alongside unrelated permissions', () => {
    const { result } = runReadGuard({ permissions: [
        'READ_LOAN',
        'READ_CLIENT'
      ] });
    expect(result).toBe(true);
  });

  it.each<{ label: string; credentials: MockCredentials }>([
    { label: 'unrelated permissions', credentials: { permissions: [
          'READ_LOAN',
          'CREATE_CLIENT'
        ] } },
    { label: 'empty permissions', credentials: { permissions: [] } },
    { label: 'null credentials', credentials: null },
    { label: 'missing permissions field', credentials: {} }
  ])('should redirect to root when credentials have $label', ({ credentials }) => {
    const { result, router } = runReadGuard(credentials);
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/');
  });
});

describe('clientApprovalBatchGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const currentState = {} as RouterStateSnapshot;
  const nextState = {} as RouterStateSnapshot;

  it('should prevent navigation while a batch approval is in flight', () => {
    expect(clientApprovalBatchGuard({ busy: true }, route, currentState, nextState)).toBe(false);
  });

  it('should allow navigation when no batch approval is in flight', () => {
    expect(clientApprovalBatchGuard({ busy: false }, route, currentState, nextState)).toBe(true);
  });
});
