/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { creditProductPolicyGuard, creditProductPolicyLeaveGuard } from './credit-product-policy.guard';

describe('credit product policy guards', () => {
  const rbac = environment.productionModeEnableRBAC;
  let permissions: string[];

  function activate(productType: string | null): boolean | string {
    const route = {
      queryParamMap: convertToParamMap(productType ? { productType } : {}),
      parent: { paramMap: convertToParamMap({ productId: '7' }) }
    } as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => creditProductPolicyGuard(route, {} as never)) as
      boolean | UrlTree;
    return typeof result === 'boolean' ? result : TestBed.inject(Router).serializeUrl(result);
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_CREDIT_PRODUCT_POLICY'];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
  });
  afterEach(() => {
    environment.productionModeEnableRBAC = rbac;
    jest.restoreAllMocks();
  });

  it('opens the configuration for term loan products with read permission', () => {
    expect(activate('loan')).toBe(true);
    expect(activate(null)).toBe(true);
  });

  it('sends working capital products back to the product details', () => {
    expect(activate('working-capital')).toBe('/products/loan-products/7/general?productType=working-capital');
  });

  it('requires READ_CREDIT_PRODUCT_POLICY or ALL_FUNCTIONS when permissions are enforced', () => {
    permissions = ['READ_LOANPRODUCT'];
    expect(activate('loan')).toBe('/products/loan-products/7/general?productType=loan');
    permissions = ['ALL_FUNCTIONS_READ'];
    expect(activate('loan')).toBe('/products/loan-products/7/general?productType=loan');
    permissions = ['ALL_FUNCTIONS'];
    expect(activate('loan')).toBe(true);
    environment.productionModeEnableRBAC = false;
    permissions = [];
    expect(activate('loan')).toBe(true);
  });

  it('asks before discarding unsaved policy edits', () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const leave = (hasUnsavedChanges: boolean) =>
      TestBed.runInInjectionContext(() =>
        creditProductPolicyLeaveGuard({ hasUnsavedChanges }, {} as never, {} as never, {} as never)
      );
    expect(leave(false)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(leave(true)).toBe(false);
    expect(confirm).toHaveBeenCalledWith('creditProductPolicy.messages.discard');
    confirm.mockReturnValue(true);
    expect(leave(true)).toBe(true);
  });
});
