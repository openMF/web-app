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
import { TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { ClientsService } from 'app/clients/clients.service';
import { LoansService } from '../loans.service';
import { OrganizationService } from 'app/organization/organization.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { ProductsService } from 'app/products/products.service';
import { ExternalAssetOwnerService } from '../services/external-asset-owner.service';
import { LoanActionButtonResolver } from './loan-action-button.resolver';

describe('LoanActionButtonResolver', () => {
  let resolver: LoanActionButtonResolver;
  let loansService: jest.Mocked<LoansService>;
  let productsService: { getLoanProduct: jest.Mock<any> };
  let clientsService: { getClientAccountData: jest.Mock<any> };
  let externalAssetOwnerService: { retrieveTransferState: jest.Mock<any> };

  const routeFor = (action: string, productType: string | null = null) =>
    ({
      queryParamMap: { get: () => productType },
      paramMap: {
        get: jest.fn((key: string) => ({ loanId: '7', action })[key])
      }
    }) as unknown as ActivatedRouteSnapshot;

  beforeEach(() => {
    loansService = {
      getLoanActionTemplate: jest.fn(),
      getWorkingCapitalLoanTransactionTemplate: jest.fn(),
      getLoanAccountDetails: jest.fn(),
      getLoanAccountAssociationDetails: jest.fn(),
      getLoanApprovedAmountHistory: jest.fn()
    } as any;
    productsService = { getLoanProduct: jest.fn() };
    clientsService = { getClientAccountData: jest.fn() };
    externalAssetOwnerService = { retrieveTransferState: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        LoanActionButtonResolver,
        { provide: LoansService, useValue: loansService },
        { provide: OrganizationService, useValue: {} },
        LoanProductService,
        { provide: TranslateService, useValue: {} },
        { provide: ProductsService, useValue: productsService },
        { provide: ClientsService, useValue: clientsService },
        { provide: ExternalAssetOwnerService, useValue: externalAssetOwnerService }
      ]
    });

    resolver = TestBed.inject(LoanActionButtonResolver);
  });

  describe('product type after a reload', () => {
    it('loads the Working Capital template when the URL says working-capital', () => {
      resolver.resolve(routeFor('Make Repayment', 'working-capital'));

      expect(loansService.getWorkingCapitalLoanTransactionTemplate).toHaveBeenCalledWith('7', 'repayment');
      expect(loansService.getLoanActionTemplate).not.toHaveBeenCalled();
      expect(TestBed.inject(LoanProductService).isWorkingCapital).toBe(true);
    });

    it.each([
      'loan',
      null
    ])('loads the term loan template when the product type in the URL is %s', (productType) => {
      // Left over from a Working Capital loan that was open before.
      TestBed.inject(LoanProductService).initialize('working-capital');

      resolver.resolve(routeFor('Make Repayment', productType));

      expect(loansService.getLoanActionTemplate).toHaveBeenCalledWith('7', 'repayment');
      expect(loansService.getWorkingCapitalLoanTransactionTemplate).not.toHaveBeenCalled();
    });
  });

  it.each([
    'Sell Loan',
    'Sell to Intermediary',
    'Buy Back Loan'
  ])('loads what Fineract accepts next for %s', (action) => {
    const state = { delayedSettlement: true, current: null as any, commands: ['intermediarySale'] };
    externalAssetOwnerService.retrieveTransferState.mockReturnValue(of(state));
    const emitted: any[] = [];

    resolver.resolve(routeFor(action)).subscribe((data) => emitted.push(data));

    expect(externalAssetOwnerService.retrieveTransferState).toHaveBeenCalledWith('7');
    expect(emitted).toEqual([state]);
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

  describe('Refund Advance Payment', () => {
    const resolveRefund = (productType?: string): any[] => {
      const emitted: any[] = [];
      resolver.resolve(routeFor('Refund Advance Payment', productType)).subscribe((data) => emitted.push(data));
      return emitted;
    };

    it('loads the loan and the savings accounts of its client', () => {
      const loan = { id: 7, clientId: 2 };
      loansService.getLoanAccountAssociationDetails.mockReturnValue(of(loan));
      clientsService.getClientAccountData.mockReturnValue(of({ savingsAccounts: [{ id: 9 }] }));

      expect(resolveRefund()).toEqual([{ loan, savingsAccounts: [{ id: 9 }] }]);
      expect(clientsService.getClientAccountData).toHaveBeenCalledWith('2');
    });

    it('still opens the page when the accounts cannot be read', () => {
      const loan = { id: 7, clientId: 2 };
      loansService.getLoanAccountAssociationDetails.mockReturnValue(of(loan));
      clientsService.getClientAccountData.mockReturnValue(throwError(() => new Error('403')));

      expect(resolveRefund()).toEqual([{ loan, savingsAccounts: null }]);
    });

    it('does not load the loan that shares the id of a Working Capital loan', () => {
      expect(resolveRefund('working-capital')).toEqual([{ loan: null, savingsAccounts: [] }]);
      expect(loansService.getLoanAccountAssociationDetails).not.toHaveBeenCalled();
    });

    it('asks for no accounts on a group loan', () => {
      const loan = { id: 7 };
      loansService.getLoanAccountAssociationDetails.mockReturnValue(of(loan));

      expect(resolveRefund()).toEqual([{ loan, savingsAccounts: [] }]);
      expect(clientsService.getClientAccountData).not.toHaveBeenCalled();
    });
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
