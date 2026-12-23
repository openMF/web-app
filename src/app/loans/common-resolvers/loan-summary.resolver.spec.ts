/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot } from '@angular/router';
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { LoansService } from '../loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanSummaryResolver } from './loan-summary.resolver';

describe('LoanSummaryResolver', () => {
  let resolver: LoanSummaryResolver;
  let loansService: jest.Mocked<
    Pick<LoansService, 'getLoanAccountDetails' | 'getWorkingCapitalLoanDetails' | 'getLoanAccountAssociationDetails'>
  >;
  let loanProductService: { initialize: jest.Mock };

  /** The route `:loanId/transactions/:id`, optionally for a Working Capital loan. */
  const routeFor = (loanId: string, productType?: string) =>
    ({
      paramMap: { get: jest.fn((key: string) => ({ loanId, id: '50' })[key] ?? null) },
      queryParams: productType ? { productType } : {}
    }) as unknown as ActivatedRouteSnapshot;

  beforeEach(() => {
    loansService = {
      getLoanAccountDetails: jest.fn(),
      getWorkingCapitalLoanDetails: jest.fn(),
      getLoanAccountAssociationDetails: jest.fn()
    } as any;
    loanProductService = { initialize: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        LoanSummaryResolver,
        { provide: LoansService, useValue: loansService },
        { provide: LoanProductService, useValue: loanProductService }
      ]
    });

    resolver = TestBed.inject(LoanSummaryResolver);
  });

  it('loads a loan without its transactions and schedule', () => {
    const loan = { id: 2, status: { active: true }, loanScheduleType: { code: 'CUMULATIVE' } };
    const emitted: any[] = [];
    loansService.getLoanAccountDetails.mockReturnValue(of(loan));

    resolver.resolve(routeFor('2')).subscribe((data) => emitted.push(data));

    expect(loansService.getLoanAccountDetails).toHaveBeenCalledWith('2');
    expect(loansService.getLoanAccountAssociationDetails).not.toHaveBeenCalled();
    expect(loanProductService.initialize).toHaveBeenCalledWith(LOAN_PRODUCT_TYPE.LOAN);
    expect(emitted).toEqual([loan]);
  });

  it('keeps the Working Capital request for Working Capital loans', () => {
    const loan = { id: 3, discountFee: 25 };
    const emitted: any[] = [];
    loansService.getWorkingCapitalLoanDetails.mockReturnValue(of(loan));

    resolver.resolve(routeFor('3', LOAN_PRODUCT_TYPE.WORKING_CAPITAL)).subscribe((data) => emitted.push(data));

    expect(loansService.getWorkingCapitalLoanDetails).toHaveBeenCalledWith('3');
    expect(loansService.getLoanAccountDetails).not.toHaveBeenCalled();
    expect(loanProductService.initialize).toHaveBeenCalledWith(LOAN_PRODUCT_TYPE.WORKING_CAPITAL);
    expect(emitted).toEqual([loan]);
  });

  it('loads nothing for a loan id that is not a number', () => {
    expect(resolver.resolve(routeFor('abc'))).toBeUndefined();
    expect(loansService.getLoanAccountDetails).not.toHaveBeenCalled();
  });
});
