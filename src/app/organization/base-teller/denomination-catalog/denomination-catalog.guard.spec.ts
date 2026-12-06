/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import {
  ACTIVATE_DENOMINATION_CATALOG,
  CREATE_DENOMINATION_CATALOG,
  canChangeDenominationCatalog,
  canConfigureDenominationCatalog,
  canReadDenominationCatalog,
  denominationCatalogGuard
} from './denomination-catalog.guard';

const TELLER = [
  'READ_BASE_TELLER_CASH_ALLOCATION',
  'CREATE_BASE_TELLER_CASH_ALLOCATION'
];

describe('denomination catalog permissions', () => {
  const originalRbac = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  function guard(permissions: string[]): boolean | UrlTree {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    return TestBed.runInInjectionContext(
      () => denominationCatalogGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot) as boolean | UrlTree
    );
  }

  it('reads the catalog with the read permission, ALL_FUNCTIONS or ALL_FUNCTIONS_READ', () => {
    expect(canReadDenominationCatalog(['READ_BASE_TELLER_DENOMINATION_CATALOG'])).toBe(true);
    expect(canReadDenominationCatalog(['ALL_FUNCTIONS'])).toBe(true);
    expect(canReadDenominationCatalog(['ALL_FUNCTIONS_READ'])).toBe(true);
    expect(canReadDenominationCatalog(TELLER)).toBe(false);
  });

  it('grants writes only for ALL_FUNCTIONS or the exact permission, matching the plugin', () => {
    expect(canChangeDenominationCatalog(['ALL_FUNCTIONS'], CREATE_DENOMINATION_CATALOG)).toBe(true);
    expect(canChangeDenominationCatalog([CREATE_DENOMINATION_CATALOG], CREATE_DENOMINATION_CATALOG)).toBe(true);
    expect(canChangeDenominationCatalog([CREATE_DENOMINATION_CATALOG], ACTIVATE_DENOMINATION_CATALOG)).toBe(false);
    expect(canChangeDenominationCatalog(['ALL_FUNCTIONS_READ'], CREATE_DENOMINATION_CATALOG)).toBe(false);
    expect(canChangeDenominationCatalog(['ALL_FUNCTIONS_READ'], ACTIVATE_DENOMINATION_CATALOG)).toBe(false);
  });

  it('offers configuration only to readers who can also register or activate', () => {
    expect(canConfigureDenominationCatalog(['READ_BASE_TELLER_DENOMINATION_CATALOG'])).toBe(false);
    expect(canConfigureDenominationCatalog(['ALL_FUNCTIONS_READ'])).toBe(false);
    expect(canConfigureDenominationCatalog([CREATE_DENOMINATION_CATALOG])).toBe(false);
    expect(
      canConfigureDenominationCatalog([
        'READ_BASE_TELLER_DENOMINATION_CATALOG',
        ACTIVATE_DENOMINATION_CATALOG
      ])
    ).toBe(true);
    expect(canConfigureDenominationCatalog(['ALL_FUNCTIONS'])).toBe(true);
  });

  it('redirects an ordinary teller to Base Teller even when the legacy RBAC flag is off', () => {
    environment.productionModeEnableRBAC = false;

    const result = guard(TELLER);

    expect(result instanceof UrlTree).toBe(true);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/organization/base-teller');
  });

  it('opens for a catalog reader', () => {
    expect(guard(['READ_BASE_TELLER_DENOMINATION_CATALOG'])).toBe(true);
  });
});
