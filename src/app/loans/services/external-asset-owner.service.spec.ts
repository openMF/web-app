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
import { of } from 'rxjs';

import { LoansService } from '../loans.service';
import { AssetTransferState } from '../models/external-asset-owner.model';
import { ExternalAssetOwnerService } from './external-asset-owner.service';

describe('ExternalAssetOwnerService', () => {
  const BASE = '/external-asset-owners';
  let service: ExternalAssetOwnerService;
  let http: HttpTestingController;
  let loansService: { getLoanAccountResource: jest.Mock };

  beforeEach(() => {
    loansService = { getLoanAccountResource: jest.fn(() => of({ loanProductId: 7 })) };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LoansService, useValue: loansService }
      ]
    });
    service = TestBed.inject(ExternalAssetOwnerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const delayed = [{ attributeId: 1, attributeKey: 'SETTLEMENT_MODEL', attributeValue: 'DELAYED_SETTLEMENT' }];

  /** Asks for the state of loan 5, which has no transfers yet. */
  function askState(): () => AssetTransferState {
    let state: AssetTransferState;
    service.retrieveTransferState('5').subscribe((result) => (state = result));
    http.expectOne(`${BASE}/transfers?loanId=5`).flush({ content: [], empty: true });
    return () => state;
  }

  const loanAttributes = () => http.expectOne(`${BASE}/loans/5/attributes`);
  const productAttributes = () => http.expectOne(`${BASE}/loan-product/7/attributes`);
  const notFound = { status: 404, statusText: 'Not Found' };

  it('uses the settings of the product before the first sale', () => {
    const state = askState();
    loanAttributes().flush({ loanId: 5, hasLoanLevelCopy: false, attributes: [] });
    productAttributes().flush({ pageItems: delayed });

    expect(state().commands).toEqual(['intermediarySale']);
  });

  it('uses the copy on the loan once it was sold, whatever the product says now', () => {
    const state = askState();
    loanAttributes().flush({ loanId: 5, hasLoanLevelCopy: true, attributes: [] });

    expect(state().commands).toEqual(['sale']);
    expect(loansService.getLoanAccountResource).not.toHaveBeenCalled();
  });

  it('uses the settings of the product when Fineract has no settings on loans', () => {
    const state = askState();
    loanAttributes().flush(null, notFound);
    productAttributes().flush({ pageItems: delayed });

    expect(state().delayedSettlement).toBe(true);
  });

  it('sells directly when Fineract has no asset owner settings at all', () => {
    const state = askState();
    loanAttributes().flush(null, notFound);
    productAttributes().flush(null, notFound);

    expect(state().commands).toEqual(['sale']);
  });

  const serverError = { status: 500, statusText: 'Server Error' };

  it('does not fall back to the product when the settings of the loan fail to load', () => {
    const state = askState();
    loanAttributes().flush(null, serverError);
    http.expectNone(`${BASE}/loan-product/7/attributes`);

    expect(state()).toMatchObject({ delayedSettlement: null, commands: [] });
  });

  it('does not assume a direct sale when the settings of the product fail to load', () => {
    const state = askState();
    loanAttributes().flush({ loanId: 5, hasLoanLevelCopy: false, attributes: [] });
    productAttributes().flush(null, serverError);

    expect(state()).toMatchObject({ delayedSettlement: null, commands: [] });
  });

  it('reads every page, since the transfer in effect is on the last one', () => {
    let state: AssetTransferState;
    service.retrieveTransferState('5').subscribe((result) => (state = result));
    loanAttributes().flush({ loanId: 5, hasLoanLevelCopy: true, attributes: delayed });
    const old = { transferId: 1, status: 'BUYBACK', effectiveTo: '2026-12-01' };
    const current = { transferId: 2, status: 'ACTIVE_INTERMEDIATE', effectiveTo: '9999-12-31' };
    http.expectOne(`${BASE}/transfers?loanId=5`).flush({ content: [old], last: false, number: 0, size: 200 });
    expect(state).toBeUndefined();
    http
      .expectOne(`${BASE}/transfers?loanId=5&offset=1&limit=200`)
      .flush({ content: [current], last: true, number: 1, size: 200 });

    expect(state.transfers).toEqual([
      old,
      current
    ]);
    expect(state.commands).toEqual([
      'sale',
      'buyback'
    ]);
  });

  it('keeps the transfers it read but offers nothing when a later page fails', () => {
    let state: AssetTransferState;
    service.retrieveTransferState('5').subscribe((result) => (state = result));
    loanAttributes().flush({ loanId: 5, hasLoanLevelCopy: true, attributes: delayed });
    const first = { transferId: 1, status: 'ACTIVE', effectiveTo: '9999-12-31' };
    http.expectOne(`${BASE}/transfers?loanId=5`).flush({ content: [first], last: false, number: 0, size: 10 });
    http.expectOne(`${BASE}/transfers?loanId=5&offset=1&limit=10`).flush(null, serverError);

    expect(state).toMatchObject({ transfers: [first], commands: [], transfersIncomplete: true });
  });

  it('creates, changes and deletes a setting of a loan product', () => {
    const attribute = { attributeKey: 'SETTLEMENT_MODEL', attributeValue: 'DELAYED_SETTLEMENT' };
    service.createLoanProductAttribute(7, attribute).subscribe();
    service.updateLoanProductAttribute(7, 3, attribute).subscribe();
    service.deleteLoanProductAttribute(7, 3).subscribe();

    const url = `${BASE}/loan-product/7/attributes`;
    expect(http.expectOne({ method: 'POST', url }).request.body).toEqual(attribute);
    expect(http.expectOne({ method: 'PUT', url: `${url}/3` }).request.body).toEqual(attribute);
    http.expectOne({ method: 'DELETE', url: `${url}/3` });
  });
});
