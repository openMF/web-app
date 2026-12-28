/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree
} from '@angular/router';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Credentials } from 'app/core/authentication/credentials.model';
import { fxRateGuard, fxTellerGuard, hasFxPermission } from './foreign-currency.guard';

type CredentialsLike = Partial<Pick<Credentials, 'permissions'>> | null;

describe('foreign-currency guards', () => {
  describe('hasFxPermission', () => {
    it.each<{
      description: string;
      permissions: readonly string[];
      permission: string;
    }>([
      {
        description: 'exact matching rate permission',
        permissions: ['READ_BASE_TELLER_FX_RATE'],
        permission: 'READ_BASE_TELLER_FX_RATE'
      },
      {
        description: 'exact matching teller permission among multiple permissions',
        permissions: [
          'READ_OFFICE',
          'READ_BASE_TELLER_FX'
        ],
        permission: 'READ_BASE_TELLER_FX'
      },
      {
        description: 'ALL_FUNCTIONS wildcard',
        permissions: ['ALL_FUNCTIONS'],
        permission: 'READ_BASE_TELLER_FX_RATE'
      }
    ])('allows $description', ({ permissions, permission }) => {
      expect(hasFxPermission(permissions, permission)).toBe(true);
    });

    it.each<{
      description: string;
      permissions: readonly string[];
      permission: string;
    }>([
      {
        description: 'ALL_FUNCTIONS_READ',
        permissions: ['ALL_FUNCTIONS_READ'],
        permission: 'READ_BASE_TELLER_FX_RATE'
      },
      {
        description: 'ALL_FUNCTIONS_READ for teller permission',
        permissions: ['ALL_FUNCTIONS_READ'],
        permission: 'READ_BASE_TELLER_FX'
      },
      {
        description: 'unrelated permissions',
        permissions: [
          'READ_OFFICE',
          'READ_TELLER'
        ],
        permission: 'READ_BASE_TELLER_FX_RATE'
      },
      {
        description: 'different FX permission',
        permissions: ['READ_BASE_TELLER_FX'],
        permission: 'READ_BASE_TELLER_FX_RATE'
      },
      {
        description: 'empty permissions',
        permissions: [],
        permission: 'READ_BASE_TELLER_FX_RATE'
      }
    ])('denies $description', ({ permissions, permission }) => {
      expect(hasFxPermission(permissions, permission)).toBe(false);
    });
  });

  describe('route guards', () => {
    const getCredentials = jest.fn<() => CredentialsLike>();
    let router: Router;

    beforeEach(() => {
      getCredentials.mockReset();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          {
            provide: AuthenticationService,
            useValue: { getCredentials }
          }
        ]
      });
      router = TestBed.inject(Router);
    });

    function runGuard(guard: CanActivateFn): boolean | UrlTree {
      return TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)) as
        boolean | UrlTree;
    }

    describe('fxRateGuard', () => {
      it.each<{ description: string; permissions: string[] }>([
        {
          description: 'READ_BASE_TELLER_FX_RATE',
          permissions: ['READ_BASE_TELLER_FX_RATE']
        },
        {
          description: 'ALL_FUNCTIONS',
          permissions: ['ALL_FUNCTIONS']
        }
      ])('allows navigation when user has $description', ({ permissions }) => {
        getCredentials.mockReturnValue({ permissions });

        expect(runGuard(fxRateGuard)).toBe(true);
      });

      it.each<{ description: string; credentials: CredentialsLike }>([
        {
          description: 'ALL_FUNCTIONS_READ only',
          credentials: { permissions: ['ALL_FUNCTIONS_READ'] }
        },
        {
          description: 'READ_BASE_TELLER_FX without rate permission',
          credentials: { permissions: ['READ_BASE_TELLER_FX'] }
        },
        {
          description: 'unrelated permissions',
          credentials: { permissions: ['READ_OFFICE'] }
        },
        {
          description: 'empty permissions',
          credentials: { permissions: [] }
        },
        {
          description: 'missing permissions property ({})',
          credentials: {}
        },
        {
          description: 'null credentials',
          credentials: null
        }
      ])('redirects to /organization when $description', ({ credentials }) => {
        getCredentials.mockReturnValue(credentials);

        const result = runGuard(fxRateGuard);

        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe('/organization');
      });
    });

    describe('fxTellerGuard', () => {
      it.each<{ description: string; permissions: string[] }>([
        {
          description: 'READ_BASE_TELLER_FX',
          permissions: ['READ_BASE_TELLER_FX']
        },
        {
          description: 'ALL_FUNCTIONS',
          permissions: ['ALL_FUNCTIONS']
        }
      ])('allows navigation when user has $description', ({ permissions }) => {
        getCredentials.mockReturnValue({ permissions });

        expect(runGuard(fxTellerGuard)).toBe(true);
      });

      it.each<{ description: string; credentials: CredentialsLike }>([
        {
          description: 'ALL_FUNCTIONS_READ only',
          credentials: { permissions: ['ALL_FUNCTIONS_READ'] }
        },
        {
          description: 'READ_BASE_TELLER_FX_RATE without teller permission',
          credentials: { permissions: ['READ_BASE_TELLER_FX_RATE'] }
        },
        {
          description: 'unrelated permissions',
          credentials: { permissions: ['READ_OFFICE'] }
        },
        {
          description: 'empty permissions',
          credentials: { permissions: [] }
        },
        {
          description: 'missing permissions property ({})',
          credentials: {}
        },
        {
          description: 'null credentials',
          credentials: null
        }
      ])('redirects to /organization/base-teller when $description', ({ credentials }) => {
        getCredentials.mockReturnValue(credentials);

        const result = runGuard(fxTellerGuard);

        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe('/organization/base-teller');
      });
    });
  });
});
