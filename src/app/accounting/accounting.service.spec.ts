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
import { Observable } from 'rxjs';
import { AccountingService } from './accounting.service';

describe('AccountingService', () => {
  let service: AccountingService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(AccountingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests reference endpoints with expected query parameters', () => {
    service.getOffices().subscribe();
    const officesReq = http.expectOne((r) => r.url === '/offices');
    expect(officesReq.request.method).toBe('GET');
    expect(officesReq.request.params.get('orderBy')).toBe('id');
    officesReq.flush([]);

    service.getAccountingRules().subscribe();
    const rulesReq = http.expectOne('/accountingrules');
    expect(rulesReq.request.params.keys()).toEqual([]);
    rulesReq.flush([]);

    service.getAccountingRules(true).subscribe();
    const assocRulesReq = http.expectOne((r) => r.url === '/accountingrules');
    expect(assocRulesReq.request.params.get('associations')).toBe('all');
    assocRulesReq.flush([]);

    service.getCurrencies().subscribe();
    http.expectOne('/currencies').flush({});

    service.getPaymentTypes().subscribe();
    http.expectOne('/paymenttypes').flush([]);

    service.getGlAccounts().subscribe();
    const glReq = http.expectOne((r) => r.url === '/glaccounts');
    expect(glReq.request.params.get('manualEntriesAllowed')).toBe('true');
    expect(glReq.request.params.get('usage')).toBe('1');
    expect(glReq.request.params.get('disabled')).toBe('false');
    glReq.flush([]);
  });

  it('forwards trimmed Idempotency-Key header only when non-blank in createJournalEntry', () => {
    const payload = { officeId: 1, transactionDate: '2026-01-01' };

    service.createJournalEntry(payload, '  idem-123  ').subscribe();
    const withKeyReq = http.expectOne('/journalentries');
    expect(withKeyReq.request.method).toBe('POST');
    expect(withKeyReq.request.body).toEqual(payload);
    expect(withKeyReq.request.headers.get('Idempotency-Key')).toBe('idem-123');
    withKeyReq.flush({});

    service.createJournalEntry(payload, '   ').subscribe();
    const blankKeyReq = http.expectOne('/journalentries');
    expect(blankKeyReq.request.headers.has('Idempotency-Key')).toBe(false);
    blankKeyReq.flush({});

    service.createJournalEntry(payload).subscribe();
    const noKeyReq = http.expectOne('/journalentries');
    expect(noKeyReq.request.headers.has('Idempotency-Key')).toBe(false);
    noKeyReq.flush({});
  });

  describe('getJournalEntry', () => {
    /** Lines of a balanced entry, numbered from the given id. */
    const lines = (count: number, firstId = 1) =>
      Array.from({ length: count }, (_, index) => ({ id: firstId + index, transactionId: 'TX-42', amount: 10 }));

    const expectPage = (offset: string) => {
      const request = http.expectOne((r) => r.url === '/journalentries');
      expect(request.request.params.get('transactionId')).toBe('TX-42');
      expect(request.request.params.get('transactionDetails')).toBe('true');
      expect(request.request.params.get('offset')).toBe(offset);
      expect(request.request.params.get('limit')).toBe('100');
      return request;
    };

    it('loads an entry with more than 10 lines in one request', () => {
      const loaded = jest.fn();
      service.getJournalEntry('TX-42').subscribe(loaded);

      expectPage('0').flush({ totalFilteredRecords: 12, pageItems: lines(12) });

      expect(loaded).toHaveBeenCalledTimes(1);
      expect(loaded.mock.calls[0][0].pageItems).toEqual(lines(12));
    });

    it('loads every page of an entry with more than 100 lines, in order', () => {
      const loaded = jest.fn();
      service.getJournalEntry('TX-42').subscribe(loaded);

      expectPage('0').flush({ totalFilteredRecords: 250, pageItems: lines(100, 1) });
      expectPage('100').flush({ totalFilteredRecords: 250, pageItems: lines(100, 101) });
      expect(loaded).not.toHaveBeenCalled();
      expectPage('200').flush({ totalFilteredRecords: 250, pageItems: lines(50, 201) });

      expect(loaded).toHaveBeenCalledTimes(1);
      expect(loaded.mock.calls[0][0].pageItems).toEqual(lines(250));
    });

    it('stops at an empty page when the total says that there are more lines', () => {
      const loaded = jest.fn();
      service.getJournalEntry('TX-42').subscribe(loaded);

      expectPage('0').flush({ totalFilteredRecords: 150, pageItems: lines(100) });
      expectPage('100').flush({ totalFilteredRecords: 150, pageItems: [] });

      expect(loaded).toHaveBeenCalledTimes(1);
      expect(loaded.mock.calls[0][0].pageItems).toEqual(lines(100));
    });

    it('fails instead of returning a part of the entry when a later page fails', () => {
      const loaded = jest.fn();
      const failed = jest.fn();
      service.getJournalEntry('TX-42').subscribe({ next: loaded, error: failed });

      expectPage('0').flush({ totalFilteredRecords: 120, pageItems: lines(100) });
      expectPage('100').flush(null, { status: 500, statusText: 'Server Error' });

      expect(loaded).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledTimes(1);
    });
  });

  it.each<[
      string,
      () => Observable<any>,
      string | null
    ]>([
    [
      '/provisioningentries',
      () => service.getProvisioningEntries(),
      null
    ],
    [
      '/provisioningentries/entries',
      () => service.getProvisioningEntryEntries('5'),
      '5'
    ],
    [
      '/journalentries/provisioning',
      () => service.getProvisioningJournalEntries('5'),
      '5'
    ]
  ])('loads every row of %s', (url, load, entryId) => {
    const rows = Array.from({ length: 112 }, (_, index) => ({ id: index + 1 }));
    const loaded = jest.fn();
    load().subscribe(loaded);

    [
      0,
      100
    ].forEach((offset) => {
      const request = http.expectOne((r) => r.url === url);
      expect(request.request.params.get('entryId')).toBe(entryId);
      expect(request.request.params.get('offset')).toBe(`${offset}`);
      expect(request.request.params.get('limit')).toBe('100');
      request.flush({ totalFilteredRecords: 112, pageItems: rows.slice(offset, offset + 100) });
    });

    expect(loaded).toHaveBeenCalledTimes(1);
    expect(loaded).toHaveBeenCalledWith({ totalFilteredRecords: 112, pageItems: rows });
  });

  it('handles journal entry lookup, safe pagination, optional sorting, and falsy filters in getJournalEntries', () => {
    service.getJournalEntry('TX-42').subscribe();
    const singleReq = http.expectOne((r) => r.url === '/journalentries');
    expect(singleReq.request.params.get('transactionId')).toBe('TX-42');
    expect(singleReq.request.params.get('transactionDetails')).toBe('true');
    singleReq.flush({});

    service
      .getJournalEntries(
        [
          { type: 'officeId', value: 0 },
          { type: 'manualEntriesOnly', value: false },
          { type: 'transactionId', value: '' },
          { type: 'fromDate', value: null },
          null,
          { value: 'missing-type' }
        ],
        'transactionDate',
        'DESC',
        20,
        25
      )
      .subscribe();
    const filteredReq = http.expectOne((r) => r.url === '/journalentries');
    expect(filteredReq.request.params.get('offset')).toBe('20');
    expect(filteredReq.request.params.get('limit')).toBe('25');
    expect(filteredReq.request.params.get('orderBy')).toBe('transactionDate');
    expect(filteredReq.request.params.get('sortOrder')).toBe('DESC');
    expect(filteredReq.request.params.get('officeId')).toBe('0');
    expect(filteredReq.request.params.get('manualEntriesOnly')).toBe('false');
    expect(filteredReq.request.params.has('transactionId')).toBe(false);
    expect(filteredReq.request.params.has('fromDate')).toBe(false);
    filteredReq.flush({});

    service.getJournalEntries(null, '', '  ', -5, Number.NaN).subscribe();
    const fallbackReq = http.expectOne((r) => r.url === '/journalentries');
    expect(fallbackReq.request.params.get('offset')).toBe('0');
    expect(fallbackReq.request.params.get('limit')).toBe('10');
    expect(fallbackReq.request.params.has('orderBy')).toBe(false);
    expect(fallbackReq.request.params.has('sortOrder')).toBe(false);
    fallbackReq.flush({});
  });

  it('trims comments and omits blank comments in revertTransaction', () => {
    service.revertTransaction('TX-1', '  Reversed by auditor  ').subscribe();
    const commentedReq = http.expectOne((r) => r.url === '/journalentries/TX-1');
    expect(commentedReq.request.method).toBe('POST');
    expect(commentedReq.request.params.get('command')).toBe('reverse');
    expect(commentedReq.request.body).toEqual({ comments: 'Reversed by auditor' });
    commentedReq.flush({});

    service.revertTransaction('TX-2', '   ').subscribe();
    const blankReq = http.expectOne((r) => r.url === '/journalentries/TX-2');
    expect(blankReq.request.body).toEqual({});
    blankReq.flush({});

    service.revertTransaction('TX-3').subscribe();
    const omittedReq = http.expectOne((r) => r.url === '/journalentries/TX-3');
    expect(omittedReq.request.body).toEqual({});
    omittedReq.flush({});
  });

  it('calls financial activity mappings and opening balance endpoints correctly', () => {
    service.getFinancialActivityAccounts().subscribe();
    http.expectOne('/financialactivityaccounts').flush([]);

    service.getFinancialActivityAccountsTemplate().subscribe();
    http.expectOne('/financialactivityaccounts/template').flush({});

    service.createFinancialActivityAccount({ financialActivityId: 100 }).subscribe();
    const createFaReq = http.expectOne('/financialactivityaccounts');
    expect(createFaReq.request.method).toBe('POST');
    createFaReq.flush({});

    service.getFinancialActivityAccount('7').subscribe();
    const getFaReq = http.expectOne((r) => r.url === '/financialactivityaccounts/7');
    expect(getFaReq.request.params.get('template')).toBe('false');
    getFaReq.flush({});

    service.getFinancialActivityAccount('7', true).subscribe();
    const getFaTplReq = http.expectOne((r) => r.url === '/financialactivityaccounts/7');
    expect(getFaTplReq.request.params.get('template')).toBe('true');
    getFaTplReq.flush({});

    service.updateFinancialActivityAccount('7', { glAccountId: 5 }).subscribe();
    const updFaReq = http.expectOne('/financialactivityaccounts/7');
    expect(updFaReq.request.method).toBe('PUT');
    updFaReq.flush({});

    service.deleteFinancialActivityAccount('7').subscribe();
    const delFaReq = http.expectOne('/financialactivityaccounts/7');
    expect(delFaReq.request.method).toBe('DELETE');
    delFaReq.flush({});

    service.retrieveOpeningBalances('3').subscribe();
    const openReq = http.expectOne((r) => r.url === '/journalentries/openingbalance');
    expect(openReq.request.params.get('officeId')).toBe('3');
    openReq.flush({});

    service.defineOpeningBalances({ officeId: 3 }).subscribe();
    const defReq = http.expectOne((r) => r.url === '/journalentries');
    expect(defReq.request.method).toBe('POST');
    expect(defReq.request.params.get('command')).toBe('defineOpeningBalance');
    defReq.flush({});
  });

  it('calls chart of accounts, closures, rules, accruals, and provisioning endpoints', () => {
    const assertEndpoint = (method: string, url: string, body: unknown = {}) => {
      const req = http.expectOne(url);
      expect(req.request.method).toBe(method);
      req.flush(body);
    };

    service.getChartOfAccounts().subscribe();
    assertEndpoint('GET', '/glaccounts', []);

    service.getChartOfAccountsTemplate().subscribe();
    assertEndpoint('GET', '/glaccounts/template');

    service.createGlAccount({ name: 'Cash' }).subscribe();
    assertEndpoint('POST', '/glaccounts');

    service.getGlAccount('11', true).subscribe();
    const glItemReq = http.expectOne((r) => r.url === '/glaccounts/11');
    expect(glItemReq.request.params.get('template')).toBe('true');
    glItemReq.flush({});

    service.updateGlAccount('11', { name: 'Bank' }).subscribe();
    assertEndpoint('PUT', '/glaccounts/11');

    service.deleteGlAccount('11').subscribe();
    assertEndpoint('DELETE', '/glaccounts/11');

    service.getAccountingClosures().subscribe();
    assertEndpoint('GET', '/glclosures', []);

    service.createAccountingClosure({ officeId: 1 }).subscribe();
    assertEndpoint('POST', '/glclosures');

    service.getAccountingClosure('4').subscribe();
    assertEndpoint('GET', '/glclosures/4');

    service.updateAccountingClosure('4', { comments: 'ok' }).subscribe();
    assertEndpoint('PUT', '/glclosures/4');

    service.deleteAccountingClosure('4').subscribe();
    assertEndpoint('DELETE', '/glclosures/4');

    service.getAccountingRulesTemplate().subscribe();
    assertEndpoint('GET', '/accountingrules/template');

    service.createAccountingRule({ name: 'Rule 1' }).subscribe();
    assertEndpoint('POST', '/accountingrules');

    service.getAccountingRule('9').subscribe();
    assertEndpoint('GET', '/accountingrules/9');

    service.updateAccountingRule('9', { name: 'Rule 2' }).subscribe();
    assertEndpoint('PUT', '/accountingrules/9');

    service.deleteAccountingRule('9').subscribe();
    assertEndpoint('DELETE', '/accountingrules/9');

    service.executePeriodicAccruals({ tillDate: '2026-01-31' }).subscribe();
    assertEndpoint('POST', '/runaccruals');

    service.getProvisioningEntries().subscribe();
    http.expectOne((r) => r.method === 'GET' && r.url === '/provisioningentries').flush({});

    service.createProvisioningEntry({ date: '2026-01-31' }).subscribe();
    assertEndpoint('POST', '/provisioningentries');

    service.getProvisioningEntry('5').subscribe();
    assertEndpoint('GET', '/provisioningentries/5');

    service.getLoanProducts().subscribe();
    assertEndpoint('GET', '/loanproducts', []);

    service.getProvisioningCategories().subscribe();
    assertEndpoint('GET', '/provisioningcategory', []);

    service.getProvisioningEntryEntries('5').subscribe();
    http.expectOne((r) => r.url === '/provisioningentries/entries' && r.params.get('entryId') === '5').flush({});

    service.getProvisioningJournalEntries('5').subscribe();
    http.expectOne((r) => r.url === '/journalentries/provisioning' && r.params.get('entryId') === '5').flush({});

    service.createProvisioningJournalEntries('5').subscribe();
    const createProvJe = http.expectOne((r) => r.url === '/provisioningentries/5');
    expect(createProvJe.request.method).toBe('POST');
    expect(createProvJe.request.params.get('command')).toBe('createjournalentry');
    createProvJe.flush({});

    service.recreateProvisioningEntries('5').subscribe();
    const recreateProv = http.expectOne((r) => r.url === '/provisioningentries/5');
    expect(recreateProv.request.method).toBe('POST');
    expect(recreateProv.request.params.get('command')).toBe('recreateprovisioningentry');
    recreateProv.flush({});
  });
});
