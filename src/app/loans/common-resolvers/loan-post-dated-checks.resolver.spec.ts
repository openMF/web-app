/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LoansService } from '../loans.service';
import { LoanPostDatedChecksResolver } from './loan-post-dated-checks.resolver';

describe('LoanPostDatedChecksResolver', () => {
  function routeFor(productType?: string): ActivatedRouteSnapshot {
    return {
      paramMap: convertToParamMap({}),
      queryParamMap: convertToParamMap(productType ? { productType } : {}),
      parent: { paramMap: convertToParamMap({ loanId: '4' }) }
    } as unknown as ActivatedRouteSnapshot;
  }

  function resolve(response: ReturnType<LoansService['getPostDatedChecks']>, route = routeFor('loan')) {
    const getPostDatedChecks = jest.fn(() => response);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: LoansService, useValue: { getPostDatedChecks } }]
    });
    let result: unknown;
    TestBed.inject(LoanPostDatedChecksResolver)
      .resolve(route)
      .subscribe((value) => (result = value));
    return { result, getPostDatedChecks };
  }

  it('reads the checks of the loan in the parent route', () => {
    const { result, getPostDatedChecks } = resolve(of([]));

    expect(getPostDatedChecks).toHaveBeenCalledWith('4');
    expect(result).toEqual([]);
  });

  it('resolves null when the checks can not be read, so the tab does not report "no checks"', () => {
    const { result } = resolve(throwError(() => new Error('500')));

    expect(result).toBeNull();
  });

  it('reads nothing for a Working Capital loan, whose id belongs to another sequence', () => {
    const { result, getPostDatedChecks } = resolve(of([]), routeFor('working-capital'));

    expect(getPostDatedChecks).not.toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('treats a missing product type as a loan', () => {
    const { getPostDatedChecks } = resolve(of([]), routeFor());

    expect(getPostDatedChecks).toHaveBeenCalledWith('4');
  });
});
