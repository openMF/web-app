/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { CatalogAction, serviceCatalogGuard } from './service-catalog.guard';

describe('serviceCatalogGuard', () => {
  const rbac = environment.productionModeEnableRBAC;

  function run(permissions: string[], ...actions: CatalogAction[]): string | boolean {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    const result = TestBed.runInInjectionContext(() =>
      serviceCatalogGuard(...actions)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );
    return result === true ? true : TestBed.inject(Router).serializeUrl(result as never);
  }

  beforeEach(() => (environment.productionModeEnableRBAC = true));
  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  it('needs every permission the page uses', () => {
    expect(
      run(
        [
          'READ_SERVICECATALOG',
          'CREATE_SERVICECATALOG'
        ],
        'READ',
        'CREATE'
      )
    ).toBe(true);
  });

  it('sends a reader back to the list', () => {
    expect(run(['READ_SERVICECATALOG'], 'READ', 'UPDATE')).toBe('/organization/service-management');
  });

  it('never lets ALL_FUNCTIONS_READ write', () => {
    expect(run(['ALL_FUNCTIONS_READ'], 'READ', 'CREATE')).toBe('/organization/service-management');
  });

  it('sends everyone else to Organization', () => {
    expect(run([], 'READ')).toBe('/organization');
  });
});
