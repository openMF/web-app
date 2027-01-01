/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { firstValueFrom } from 'rxjs';

import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SavingsAccountActionsResolver } from './savings-account-actions.resolver';

describe('SavingsAccountActionsResolver for Force Withdrawal', () => {
  let httpMock: HttpTestingController;
  let resolver: SavingsAccountActionsResolver;
  const account = { id: 42, summary: { accountBalance: 150, availableBalance: 150 } };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SavingsAccountActionsResolver,
        DatePipe,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    httpMock = TestBed.inject(HttpTestingController);
    resolver = TestBed.inject(SavingsAccountActionsResolver);
  });

  afterEach(() => httpMock.verify());

  const start = () => {
    const route = { paramMap: convertToParamMap({ name: 'Force Withdrawal', savingAccountId: '42' }) };
    const result = firstValueFrom(resolver.resolve(route as ActivatedRouteSnapshot));
    httpMock.expectOne('/savingsaccounts/42/transactions/template').flush({ paymentTypeOptions: [] });
    httpMock.expectOne('/savingsaccounts/42?associations=charges').flush(account);
    const setting = httpMock.expectOne('/configurations/name/allow-force-withdrawal-on-savings-account');
    return { result, setting };
  };

  it('loads the account and the limit with the form', async () => {
    const { result, setting } = start();
    setting.flush({ enabled: true, value: 100 });

    expect(await result).toEqual({
      paymentTypeOptions: [],
      forceWithdrawal: { account, setting: { enabled: true, limit: 100 } }
    });
  });

  it('still opens for a user who may not read global configurations', async () => {
    const { result, setting } = start();
    expect(setting.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    setting.flush({}, { status: 403, statusText: 'Forbidden' });

    expect((await result).forceWithdrawal.setting).toEqual({ enabled: false, limit: 0, lookupFailed: false });
  });
});
