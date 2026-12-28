/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot } from '@angular/router';

import { remittanceConfig } from './remittance.config';
import { remittanceEnabledGuard } from './remittance-enabled.guard';

describe('remittanceEnabledGuard', () => {
  const originalIsRemittanceEnabled = remittanceConfig.isRemittanceEnabled;
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  let router: Router;
  let navigateSpy: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])]
    });

    router = TestBed.inject(Router);
    navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    remittanceConfig.isRemittanceEnabled = originalIsRemittanceEnabled;
    jest.restoreAllMocks();
  });

  const executeGuard = () => TestBed.runInInjectionContext(() => remittanceEnabledGuard(route, state));

  it('should allow activation without navigating when remittance is enabled', () => {
    remittanceConfig.isRemittanceEnabled = true;

    expect(executeGuard()).toBe(true);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('should redirect to /home with replaceUrl and block activation when remittance is disabled', () => {
    remittanceConfig.isRemittanceEnabled = false;

    expect(executeGuard()).toBe(false);
    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith(['/home'], { replaceUrl: true });
  });
});
