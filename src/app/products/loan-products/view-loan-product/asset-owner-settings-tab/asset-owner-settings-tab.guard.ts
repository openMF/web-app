/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { LOAN_PRODUCT_TYPE } from '../../models/loan-product.model';
import { LoanProductService } from '../../services/loan-product.service';

/**
 * Asset owner settings exist only for term loan products. Working capital products have their own
 * ids, so opening the page for one would show and change the term product with the same id.
 */
export const assetOwnerSettingsGuard: CanActivateFn = (route) => {
  const productType = route.queryParamMap.get('productType');
  if (LoanProductService.fromQueryParam(productType) === LOAN_PRODUCT_TYPE.LOAN) {
    return true;
  }
  return inject(Router).createUrlTree(
    [
      '/products/loan-products',
      route.parent.paramMap.get('productId'),
      'general'
    ],
    { queryParams: { productType } }
  );
};
