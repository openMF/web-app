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
import { refusal } from './testing/treasury.fixtures';
import {
  decisionRefusal,
  isOutcomeUnknown,
  loadFailureKey,
  needsNewReview,
  treasuryErrorCode
} from './treasury-errors';
import { TreasuryService } from './treasury.service';

describe('TreasuryService', () => {
  let api: TreasuryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    api = TestBed.inject(TreasuryService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function failWith(status: number, body: string): unknown {
    let caught: unknown;
    api.getAuthorization(3).subscribe({ error: (error) => (caught = error) });
    http.expectOne('/v2/treasury/authorizations/3').flush(body, { status, statusText: 'Error' });
    return caught;
  }

  it('sends filters, page and order to the backend and leaves empty ones out', () => {
    api
      .getAuthorizations(
        { status: 'PENDING_CHECKER', channel: '', submittedByMe: undefined },
        { offset: 50, limit: 25, orderBy: 'amount', sortOrder: 'ASC' }
      )
      .subscribe();

    const { request } = http.expectOne((sent) => sent.url === '/v2/treasury/authorizations');
    expect(request.params.toString()).toBe('status=PENDING_CHECKER&offset=50&limit=25&orderBy=amount&sortOrder=ASC');
    expect(request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
  });

  it('keeps every digit of an amount', () => {
    const amounts: string[] = [];
    api.getTransactions(3, { offset: 0, limit: 25 }).subscribe((page) => amounts.push(page.pageItems[0].amount));

    http
      .expectOne((sent) => sent.url === '/v2/treasury/authorizations/3/transactions')
      .flush('{"totalFilteredRecords":1,"pageItems":[{"lineNumber":1,"amount":9007199254740993.123456}]}');

    expect(amounts).toEqual(['9007199254740993.123456']);
  });

  it('requests the statement page with reconciliation filters and preserves exact amounts and pagination', () => {
    api
      .getStatements(
        { businessDate: '2026-12-29', source: 'SYM', status: 'SUGGESTED', accountReference: 'BANORTE-CUSTOMERS' },
        { offset: 25, limit: 25, orderBy: 'amount', sortOrder: 'DESC' }
      )
      .subscribe(({ totalFilteredRecords, pageItems }) => {
        expect(totalFilteredRecords).toBe(72);
        expect(pageItems[0].amount).toBe('9007199254740993.123456');
      });
    const request = http.expectOne(({ url }) => url === '/v2/treasury/reconciliation/records');
    expect(request.request.params.toString()).toBe(
      'businessDate=2026-12-29&source=SYM&status=SUGGESTED&accountReference=BANORTE-CUSTOMERS&offset=25&limit=25&orderBy=amount&sortOrder=DESC'
    );
    request.flush('{"totalFilteredRecords":72,"pageItems":[{"amount":9007199254740993.123456}]}');
  });

  it('sends the currently reviewed version and a documented match decision', () => {
    api
      .decideStatement(8, { action: 'confirm', version: 3, transactionId: 12, reason: 'Synthetic evidence reviewed' })
      .subscribe();

    const request = http.expectOne('/v2/treasury/reconciliation/records/8/confirm');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ version: 3, transactionId: 12, reason: 'Synthetic evidence reviewed' });
    request.flush('{"record":{"version":4}}');
  });

  it('uses the event cursor for each kind of reconciliation history', () => {
    api.getReconciliationHistory('records', 8, 50, 270).subscribe();
    api.getReconciliationHistory('transactions', 12, 50, 870).subscribe();

    http.expectOne('/v2/treasury/reconciliation/records/8/history?limit=50&afterId=270').flush('[]');
    http.expectOne('/v2/treasury/transactions/12/history?limit=50&afterId=870').flush('[]');
  });

  it('sends review-only closure with the current issue version', () => {
    api.closeIssue(22, { version: 3, resolution: 'REVIEWED', reason: 'Synthetic exception reviewed' }).subscribe();

    const request = http.expectOne('/v2/treasury/processing/issues/22/close');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      version: 3,
      resolution: 'REVIEWED',
      reason: 'Synthetic exception reviewed'
    });
    request.flush('{"status":"CLOSED","version":4}');
  });

  it('sends exactly the three fields of a decision', () => {
    const decision = {
      contentHash: 'abc',
      reason: null as string | null,
      idempotencyKey: 'key-1',
      status: 'AUTHORIZED'
    };
    api.approve(3, decision).subscribe();
    api.reject(3, { ...decision, reason: 'Wrong account' }).subscribe();

    expect(http.expectOne('/v2/treasury/authorizations/3/approve').request.body).toEqual({
      contentHash: 'abc',
      reason: null,
      idempotencyKey: 'key-1'
    });
    expect(http.expectOne('/v2/treasury/authorizations/3/reject').request.body).toEqual({
      contentHash: 'abc',
      reason: 'Wrong account',
      idempotencyKey: 'key-1'
    });
  });

  describe('reports and audit log', () => {
    it('reads the summary with the filters that are set and every digit of the totals', () => {
      let amount: unknown;
      api
        .getReportSummary({ fromDate: '2026-12-01', toDate: '2026-12-28', report: 'CREDIT_ACCESSORIES', folio: '' })
        .subscribe(({ totals }) => (amount = totals[0].amount));

      const { request } = http.expectOne(({ url }) => url === '/v2/treasury/reports/summary');
      expect(request.method).toBe('GET');
      expect(request.params.toString()).toBe('fromDate=2026-12-01&toDate=2026-12-28&report=CREDIT_ACCESSORIES');
      http.match(() => true);
      expect(amount).toBeUndefined();

      api.getReportSummary({}).subscribe(({ totals }) => (amount = totals[0].amount));
      http.expectOne('/v2/treasury/reports/summary').flush('{"totals":[{"amount":9007199254740993.123456}]}');
      expect(amount).toBe('9007199254740993.123456');
    });

    it('reads each list with its page and order', () => {
      const page = { offset: 25, limit: 25, orderBy: 'recordedAt', sortOrder: 'DESC' as const };
      const paged = 'offset=25&limit=25&orderBy=recordedAt&sortOrder=DESC';
      api.getReportTransactions({ currencyCode: 'MXN' }, page).subscribe();
      api.getAuditEntries({ actorId: '5' }, page).subscribe();
      api.getAuditOptions({ fromDate: '2026-12-01', reference: 'LOT' }).subscribe();
      api.getDayReport('2026-12-28').subscribe();
      api.getReportOptions().subscribe();

      const reads = [
        `/v2/treasury/reports/transactions?currencyCode=MXN&${paged}`,
        `/v2/treasury/audit?actorId=5&${paged}`,
        '/v2/treasury/audit/filters?fromDate=2026-12-01',
        '/v2/treasury/reports/days/2026-12-28',
        '/v2/treasury/reports/filters'
      ].map((url) => http.expectOne(({ urlWithParams }) => urlWithParams === url).request);
      expect(reads.map(({ method }) => method)).toEqual(Array(5).fill('GET'));
      expect(reads.every(({ body }) => body === null)).toBe(true);
    });

    it('takes out the spreadsheet of the backend', () => {
      let name: string | undefined;
      api.exportReport({ report: 'STP_INCOMING' }, 'fallback.xlsx').subscribe((file) => (name = file.name));

      const sent = http.expectOne('/v2/treasury/reports/export?report=STP_INCOMING');
      expect(sent.request.method).toBe('GET');
      expect(sent.request.responseType).toBe('blob');
      expect(sent.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
      expect(sent.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
      sent.flush(new Blob(['PK']), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="treasury-report.xlsx"'
        }
      });

      expect(name).toBe('treasury-report.xlsx');
    });

    it('gives up on a spreadsheet that never comes, without asking twice', () => {
      jest.useFakeTimers();
      let failed = false;
      api.exportReport({}, 'fallback.xlsx').subscribe({ error: () => (failed = true) });
      const sent = http.expectOne('/v2/treasury/reports/export');
      jest.advanceTimersByTime(179_000);
      expect(sent.cancelled).toBe(false);

      jest.advanceTimersByTime(1_000);
      expect(sent.cancelled).toBe(true);
      jest.useRealTimers();
      http.expectNone(() => true);
      return new Promise<void>((resolve) => setTimeout(() => resolve(expect(failed).toBe(true))));
    });
  });

  it('reads the last closed day, or null before the first one', () => {
    const days: unknown[] = [];
    api.getLatestDay().subscribe((day) => days.push(day));

    http.expectOne('/v2/treasury/processing/days?limit=1').flush('{"totalFilteredRecords":0,"pageItems":[]}');

    expect(days).toEqual([null]);
  });

  it('works without the currencies and offices a user may not read', () => {
    const lists: unknown[] = [];
    api.getCurrencyCodes().subscribe((codes) => lists.push(codes));
    api.getOffices().subscribe((offices) => lists.push(offices));

    http.expectOne((sent) => sent.url === '/currencies').flush('{}', { status: 403, statusText: 'Forbidden' });
    http.expectOne((sent) => sent.url === '/offices').flush('{}', { status: 403, statusText: 'Forbidden' });

    expect(lists).toEqual([
      null,
      null
    ]);
  });

  it('gives up on an answer that never comes', () => {
    jest.useFakeTimers();
    try {
      let caught: unknown;
      api
        .approve(3, { contentHash: 'abc', reason: null, idempotencyKey: 'key-1' })
        .subscribe({ error: (error) => (caught = error) });
      jest.advanceTimersByTime(60_000);

      expect(http.expectOne('/v2/treasury/authorizations/3/approve').cancelled).toBe(true);
      expect(isOutcomeUnknown(caught)).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('failures', () => {
    it('finds the specific code of a refusal', () => {
      const error = failWith(403, JSON.stringify(refusal('self.approval')));

      expect(treasuryErrorCode(error)).toBe('self.approval');
      expect(isOutcomeUnknown(error)).toBe(false);
      expect(needsNewReview(error)).toBe(false);
      expect(decisionRefusal(error)).toEqual({ key: 'treasury.decision.refused.self_approval', tone: 'error' });
    });

    it.each([
      'configuration.changed',
      'content.changed',
      'authorization.expired',
      'limits.not.evaluated'
    ])('asks for a new review after %s', (code) => {
      const error = failWith(403, JSON.stringify(refusal(code)));

      expect(needsNewReview(error)).toBe(true);
      expect(decisionRefusal(error).key).toBe(`treasury.decision.refused.${code.replace(/\./g, '_')}`);
    });

    it('treats every conflict as a change of the request', () => {
      const error = failWith(409, '{}');

      expect(needsNewReview(error)).toBe(true);
      expect(decisionRefusal(error).key).toBe('treasury.decision.refused.conflict');
    });

    it('passes on what the backend says about an unknown refusal', () => {
      const body = { errors: [{ userMessageGlobalisationCode: 'error.msg.other', defaultUserMessage: 'Try later.' }] };

      expect(decisionRefusal(failWith(403, JSON.stringify(body)))).toEqual({
        key: 'treasury.decision.refused.other',
        detail: 'Try later.',
        tone: 'error'
      });
    });

    it.each([
      [
        400,
        '{}',
        'filters'
      ],
      [
        403,
        '{}',
        'forbidden'
      ],
      [
        403,
        JSON.stringify(refusal('head.office.required')),
        'headOffice'
      ],
      [
        404,
        JSON.stringify(refusal('authorization.not.found')),
        'notFound'
      ],
      [
        404,
        'not json',
        'notInstalled'
      ],
      [
        500,
        '<html></html>',
        'load'
      ]
    ])('explains a failed read with status %i %s', (status, body, key) => {
      expect(loadFailureKey(failWith(status, body))).toBe(`treasury.errors.${key}`);
    });
  });
});
