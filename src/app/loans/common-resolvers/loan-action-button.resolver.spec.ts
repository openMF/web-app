/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { LoansService } from '../loans.service';
import { OrganizationService } from 'app/organization/organization.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { ProductsService } from 'app/products/products.service';
import { LoanActionButtonResolver } from './loan-action-button.resolver';

describe('LoanActionButtonResolver', () => {
  let resolver: LoanActionButtonResolver;
  let loansService: jest.Mocked<LoansService>;
  let productsService: { getLoanProduct: jest.Mock<any> };

  const routeFor = (action: string) =>
    ({
      paramMap: {
        get: jest.fn((key: string) => ({ loanId: '7', action })[key])
      }
    }) as unknown as ActivatedRouteSnapshot;

  beforeEach(() => {
    loansService = {
      getLoanAccountDetails: jest.fn(),
      getLoanAccountAssociationDetails: jest.fn(),
      getLoanApprovedAmountHistory: jest.fn()
    } as any;
    productsService = { getLoanProduct: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        LoanActionButtonResolver,
        { provide: LoansService, useValue: loansService },
        { provide: OrganizationService, useValue: {} },
        { provide: LoanProductService, useValue: { isLoanProduct: true } },
        { provide: ProductsService, useValue: productsService }
      ]
    });

    resolver = TestBed.inject(LoanActionButtonResolver);
  });

  it('loads the loan for Add Interest Pause so the page works after a reload', () => {
    const loan = { id: 7, timeline: { expectedMaturityDate: '2027-01-15' } };
    const emitted: any[] = [];
    loansService.getLoanAccountDetails.mockReturnValue(of(loan));

    resolver.resolve(routeFor('Add Interest Pause')).subscribe((data) => emitted.push(data));

    expect(loansService.getLoanAccountDetails).toHaveBeenCalledWith('7');
    expect(emitted).toEqual([loan]);
  });

  it.each([
    'Modify Approved Amount',
    'Modify Available Disbursement Amount'
  ])('loads the loan, its product and the approved amount history for %s', (action) => {
    const loan = { id: 7, loanProductId: 2 };
    const product = { allowApprovedDisbursedAmountsOverApplied: true };
    const history = [{ loanId: 7, oldApprovedAmount: 1, newApprovedAmount: 2, dateOfChange: 'x' }];
    loansService.getLoanAccountAssociationDetails.mockReturnValue(of(loan));
    loansService.getLoanApprovedAmountHistory.mockReturnValue(of(history));
    productsService.getLoanProduct.mockReturnValue(of(product));
    const emitted: any[] = [];

    resolver.resolve(routeFor(action)).subscribe((data) => emitted.push(data));

    expect(loansService.getLoanAccountAssociationDetails).toHaveBeenCalledWith('7');
    expect(productsService.getLoanProduct).toHaveBeenCalledWith('loanproducts', '2');
    expect(emitted).toEqual([{ loan, product, productUnavailable: false, history }]);
  });

  it('still opens the amount page when the product or the history cannot be read', () => {
    const loan = { id: 7, loanProductId: 2 };
    loansService.getLoanAccountAssociationDetails.mockReturnValue(of(loan));
    loansService.getLoanApprovedAmountHistory.mockReturnValue(throwError(() => new Error('403')));
    productsService.getLoanProduct.mockReturnValue(throwError(() => new Error('403')));
    const emitted: any[] = [];

    resolver.resolve(routeFor('Modify Approved Amount')).subscribe((data) => emitted.push(data));

    // `null`, not `[]`: the page then says the history could not be loaded instead of calling it empty.
    expect(emitted).toEqual([{ loan, product: null, productUnavailable: true, history: null }]);
  });

  it('does not call a product without over-applied amounts unavailable', () => {
    const loan = { id: 7, loanProductId: 2 };
    const product = { allowApprovedDisbursedAmountsOverApplied: false };
    loansService.getLoanAccountAssociationDetails.mockReturnValue(of(loan));
    loansService.getLoanApprovedAmountHistory.mockReturnValue(of([]));
    productsService.getLoanProduct.mockReturnValue(of(product));
    const emitted: any[] = [];

    resolver.resolve(routeFor('Modify Approved Amount')).subscribe((data) => emitted.push(data));

    expect(emitted).toEqual([{ loan, product, productUnavailable: false, history: [] }]);
  });
});
