/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { officeAuditGuard } from './office-audit.guard';

interface AuditCredentials {
  authenticated: boolean;
  permissions: string[];
}

describe('officeAuditGuard', () => {
  const redirectTree = {} as UrlTree;
  const mockState = {} as RouterStateSnapshot;

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function runGuard(
    credentials: AuditCredentials | null,
    parentParams: Record<string, string> | null
  ): { result: boolean | UrlTree; createUrlTree: jest.Mock<(commands: unknown[]) => UrlTree> } {
    const createUrlTree = jest.fn<(commands: unknown[]) => UrlTree>(() => redirectTree);

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } },
        { provide: Router, useValue: { createUrlTree } }
      ]
    });

    const parent =
      parentParams === null
        ? null
        : ({ paramMap: convertToParamMap(parentParams) } as unknown as ActivatedRouteSnapshot);
    const route = { parent } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() => officeAuditGuard(route, mockState)) as boolean | UrlTree;

    return { result, createUrlTree };
  }

  it.each([
    'READ_AUDIT',
    'ALL_FUNCTIONS_READ',
    'ALL_FUNCTIONS'
  ])('allows access when authenticated with %s permission', (permission) => {
    const { result, createUrlTree } = runGuard({ authenticated: true, permissions: [permission] }, { officeId: '42' });

    expect(result).toBe(true);
    expect(createUrlTree).not.toHaveBeenCalled();
  });

  it.each<{ label: string; credentials: AuditCredentials | null }>([
    { label: 'lacking audit permissions', credentials: { authenticated: true, permissions: ['READ_OFFICE'] } },
    { label: 'unauthenticated', credentials: { authenticated: false, permissions: ['READ_AUDIT'] } },
    { label: 'missing credentials', credentials: null }
  ])('redirects to office general tab when $label and officeId is present', ({ credentials }) => {
    const { result, createUrlTree } = runGuard(credentials, { officeId: '42' });

    expect(result).toBe(redirectTree);
    expect(createUrlTree).toHaveBeenCalledWith([
      '/organization/offices',
      '42',
      'general'
    ]);
  });

  it.each<{ label: string; parentParams: Record<string, string> | null }>([
    { label: 'route.parent is null', parentParams: null },
    { label: 'officeId param is missing', parentParams: {} },
    { label: 'officeId param is empty', parentParams: { officeId: '' } }
  ])('falls back to offices list when unauthorized and $label', ({ parentParams }) => {
    const { result, createUrlTree } = runGuard({ authenticated: true, permissions: ['READ_OFFICE'] }, parentParams);

    expect(result).toBe(redirectTree);
    expect(createUrlTree).toHaveBeenCalledWith(['/organization/offices']);
  });
});
