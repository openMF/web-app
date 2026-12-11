/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LOAN_PRODUCT_TYPE } from '../models/loan-product.model';
import { LoanProductService } from '../services/loan-product.service';
import { CREDIT_POLICY_PERMISSIONS, creditPolicyPermission } from './credit-product-policy.model';

/**
 * Unified credit configuration exists only for term loan products and needs READ_CREDIT_PRODUCT_POLICY. Hiding the
 * tab is a convenience: the plugin authorizes every request again.
 */
export const creditProductPolicyGuard: CanActivateFn = (route) => {
  const productType = LoanProductService.fromQueryParam(route.queryParamMap.get('productType'));
  const permitted = creditPolicyPermission(
    inject(AuthenticationService).getCredentials()?.permissions,
    CREDIT_POLICY_PERMISSIONS.read
  );
  if (productType === LOAN_PRODUCT_TYPE.LOAN && permitted) return true;
  const productId = route.parent?.paramMap.get('productId');
  return inject(Router).createUrlTree(
    productId ? [
          '/products/loan-products',
          productId,
          'general'
        ] : ['/products/loan-products'],
    { queryParams: { productType: route.queryParamMap.get('productType') } }
  );
};

/** Asks before unsaved policy edits are discarded by navigation. */
export const creditProductPolicyLeaveGuard: CanDeactivateFn<{ readonly hasUnsavedChanges: boolean }> = (component) =>
  !component?.hasUnsavedChanges ||
  window.confirm(inject(TranslateService).instant('creditProductPolicy.messages.discard'));
