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
  RouterStateSnapshot,
  UrlTree,
  convertToParamMap,
  provideRouter
} from '@angular/router';
import { assetOwnerSettingsGuard } from './asset-owner-settings-tab.guard';

describe('assetOwnerSettingsGuard', () => {
  const run = (query: Record<string, string>) =>
    TestBed.runInInjectionContext(() =>
      assetOwnerSettingsGuard(
        {
          queryParamMap: convertToParamMap(query),
          parent: { paramMap: convertToParamMap({ productId: '7' }) }
        } as unknown as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot
      )
    );

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('opens for term loan products, also without a product type', () => {
    expect(run({ productType: 'loan' })).toBe(true);
    expect(run({})).toBe(true);
  });

  it('sends working capital products to their General tab', () => {
    const target = run({ productType: 'working-capital' }) as UrlTree;

    expect(target.toString()).toBe('/products/loan-products/7/general?productType=working-capital');
  });
});
