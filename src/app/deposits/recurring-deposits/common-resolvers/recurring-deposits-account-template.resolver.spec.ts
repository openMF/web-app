/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';

import { RecurringDepositsService } from '../recurring-deposits.service';
import { RecurringDepositsAccountTemplateResolver } from './recurring-deposits-account-template.resolver';

describe('RecurringDepositsAccountTemplateResolver', () => {
  /** Resolves the template under an owner route and returns the query of the request. */
  function requestedParams(ownerParams: Record<string, string>): string {
    TestBed.configureTestingModule({
      providers: [
        RecurringDepositsAccountTemplateResolver,
        RecurringDepositsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    const route = { parent: { parent: { paramMap: convertToParamMap(ownerParams) } } };
    TestBed.inject(RecurringDepositsAccountTemplateResolver)
      .resolve(route as unknown as ActivatedRouteSnapshot)
      .subscribe();
    return TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url === '/recurringdepositaccounts/template')
      .request.params.toString();
  }

  it('asks for the template of the client', () => {
    expect(requestedParams({ clientId: '4' })).toBe('clientId=4');
  });

  it('asks for the template of the group', () => {
    expect(requestedParams({ groupId: '13' })).toBe('groupId=13');
  });
});
