/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { SavingsAliasesService } from './savings-aliases.service';

describe('SavingsAliasesService', () => {
  const phone = { idType: 'MSISDN', idValue: '+50688871187' };
  const phoneUrl = '/interoperation/parties/MSISDN/%2B50688871187';
  let service: SavingsAliasesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(SavingsAliasesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the aliases of the account with this external id, never from the cache', () => {
    const result = jest.fn();
    service.getAliases('SAV/2026 1').subscribe(result);

    const call = http.expectOne('/interoperation/accounts/SAV%2F2026%201/identifiers');
    expect(call.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(call.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(call.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    call.flush({ identifiers: [phone] });
    expect(result).toHaveBeenCalledWith([phone]);
  });

  it('reads an answer without a list as no aliases', () => {
    const result = jest.fn();
    service.getAliases('SAV-1').subscribe(result);
    http.expectOne('/interoperation/accounts/SAV-1/identifiers').flush({});
    expect(result).toHaveBeenCalledWith([]);
  });

  it('encodes every part of the address', () => {
    service.findOwner({ idType: 'BUSINESS', idValue: 'a+b@c d', subIdOrType: 'till #1' }).subscribe();
    http.expectOne('/interoperation/parties/BUSINESS/a%2Bb%40c%20d/till%20%231').flush({ accountId: 'SAV-1' });
  });

  it('names the account that has the alias', () => {
    const result = jest.fn();
    service.findOwner(phone).subscribe(result);
    const call = http.expectOne(phoneUrl);
    expect(call.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    call.flush({ accountId: 'SAV-1' });
    expect(result).toHaveBeenCalledWith('SAV-1');
  });

  it('reads only a 404 as a free alias', () => {
    const result = jest.fn();
    service.findOwner(phone).subscribe(result);
    http.expectOne(phoneUrl).flush(null, { status: 404, statusText: 'Not Found' });
    expect(result).toHaveBeenCalledWith(null);
  });

  it.each([
    400,
    403,
    500
  ])('fails when the lookup answers %s', (status) => {
    const result = jest.fn();
    const error = jest.fn();
    service.findOwner(phone).subscribe({ next: result, error });
    http.expectOne(phoneUrl).flush(null, { status, statusText: 'Error' });
    expect(result).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('fails when the connection is lost or the lookup names no account', () => {
    const result = jest.fn();
    const error = jest.fn();
    service.findOwner(phone).subscribe({ next: result, error });
    http.expectOne(phoneUrl).error(new ProgressEvent('error'));
    service.findOwner(phone).subscribe({ next: result, error });
    http.expectOne(phoneUrl).flush({});
    expect(result).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('adds and removes an alias', () => {
    service.addAlias('SAV-1', phone).subscribe();
    const add = http.expectOne({ method: 'POST', url: phoneUrl });
    expect(add.request.body).toEqual({ accountId: 'SAV-1' });
    add.flush({ resourceId: 1, accountId: 'SAV-1' });

    service.removeAlias(phone).subscribe();
    http.expectOne({ method: 'DELETE', url: phoneUrl }).flush({ resourceId: 1, accountId: 'SAV-1' });
  });
});
