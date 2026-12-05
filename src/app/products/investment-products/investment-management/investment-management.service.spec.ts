/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { SettingsService } from 'app/settings/settings.service';
import { InvestmentAccessService } from '../investment-access.service';
import { serializeInvestmentJson } from '../investment-json';
import {
  servicingApplication,
  servicingClientId,
  servicingId,
  servicingObservation,
  servicingPosting,
  servicingPreview,
  servicingReadiness,
  servicingRenewal,
  servicingSchedule,
  servicingTransfer
} from './investment-management.fixtures';
import {
  InvestmentManagementService,
  SERVICING_PAGE_SIZE,
  SERVICING_PERMISSIONS,
  servicingRequestKey
} from './investment-management.service';

import { CancellationObservation, CancellationPreview } from './investment-servicing.models';
import { applicablePenaltyBand } from './investment-cancellation-preview.component';

const root = '/v1/investment-applications/' + servicingId;

describe('InvestmentManagementService (BE-06/07/08 transport)', () => {
  let http: HttpTestingController;
  let api: InvestmentManagementService;
  let granted: Set<string>;
  let tenant: string | null;
  let checks: [
    string,
    boolean | undefined
  ][];

  beforeEach(() => {
    granted = new Set(Object.values(SERVICING_PERMISSIONS));
    tenant = 'default';
    checks = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: InvestmentAccessService,
          useValue: {
            has: (permission: string, readAll?: boolean) => {
              checks.push([
                permission,
                readAll
              ]);
              return granted.has(permission);
            }
          }
        },
        {
          provide: SettingsService,
          useValue: {
            get tenantIdentifier() {
              return tenant;
            }
          }
        }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(InvestmentManagementService);
  });
  afterEach(() => http.verify());

  function reply(url: string, body: unknown, method = 'GET'): TestRequest {
    const request = http.expectOne((candidate) => candidate.method === method && candidate.url === url);
    request.flush(serializeInvestmentJson(body));
    return request;
  }

  function capture<T>(source: { subscribe: (observer: object) => unknown }) {
    const result: { value?: T; error?: unknown } = {};
    source.subscribe({ next: (value: T) => (result.value = value), error: (error: unknown) => (result.error = error) });
    return result;
  }

  it('checks exact servicing authorities without honoring ALL_FUNCTIONS_READ', () => {
    granted.delete(SERVICING_PERMISSIONS.manageRenewal);
    expect(api.can('interest')).toBe(true);
    expect(api.can('manageRenewal')).toBe(false);
    expect(checks).toEqual([
      [
        'READ_INVESTMENT_INTEREST',
        false
      ],
      [
        'MANAGE_INVESTMENT_RENEWAL',
        false
      ]
    ]);
  });

  it('rejects an application that belongs to another customer before any servicing read', () => {
    const result = capture(api.application(servicingId, 8));
    reply(root, servicingApplication);
    expect(result.error).toEqual(new Error('Investment.contracting.wrongApplication'));
    http.expectNone((request) => request.url.includes('/interest') || request.url.includes('/renewals'));
  });

  it('accepts the routed customer and keeps exact decimal text', () => {
    const result = capture<typeof servicingApplication>(api.application(servicingId, servicingClientId));
    reply(root, servicingApplication);
    expect(result.value?.request.investmentAmount).toBe('10000.015');
  });

  it('parses BE-06 decimals as exact strings and validates the response belongs to the application', () => {
    const readiness = capture<typeof servicingReadiness>(api.interestReadiness(servicingId));
    http
      .expectOne(root + '/interest/readiness')
      .flush(
        JSON.stringify(servicingReadiness)
          .replace('"configuredRate":"7.125"', '"configuredRate":7.125')
          .replace('"interestPostedToDate":"12.340000"', '"interestPostedToDate":12.340000')
      );
    expect(readiness.value?.configuredRate).toBe('7.125');
    expect(readiness.value?.nativeAccount?.interestPostedToDate).toBe('12.340000');

    const mismatch = capture(api.interestSchedule(servicingId));
    reply(root + '/interest/schedule', { ...servicingSchedule, applicationId: 'another' });
    expect(mismatch.error).toEqual(new Error('Investment.invalidResponse'));
  });

  it('rejects unexpected non-integer numbers instead of rounding them through floating point', () => {
    const result = capture(api.interestSchedule(servicingId));
    http
      .expectOne(root + '/interest/schedule')
      .flush(JSON.stringify(servicingSchedule).replace('"basis":"', '"unexpected":0.1,"basis":"'));
    expect(result.error).toBeTruthy();
  });

  it('reads one period and verifies the period number', () => {
    const ok = capture(api.interestPeriod(servicingId, 1));
    reply(root + '/interest/periods/1', servicingSchedule.periods[0]);
    expect(ok.value).toEqual(servicingSchedule.periods[0]);

    const wrong = capture(api.interestPeriod(servicingId, 2));
    reply(root + '/interest/periods/2', servicingSchedule.periods[0]);
    expect(wrong.error).toEqual(new Error('Investment.invalidResponse'));

    const invalid = capture(api.interestPeriod(servicingId, 0));
    expect(invalid.error).toEqual(new Error('Investment.invalidResponse'));
    http.expectNone(root + '/interest/periods/0');
  });

  it('pages native evidence with after and limit cursors', () => {
    capture(api.interestPostings(servicingId, 901));
    const postings = reply(root + '/interest/postings', [servicingPosting]);
    expect(postings.request.params.get('after')).toBe('901');
    expect(postings.request.params.get('limit')).toBe(String(SERVICING_PAGE_SIZE));

    capture(api.interestPayouts(servicingId));
    expect(reply(root + '/interest/payouts', [servicingTransfer]).request.params.get('after')).toBe('0');

    capture(api.transferEvidence(servicingId));
    expect(reply(root + '/maturity/transfer-evidence', []).request.params.get('limit')).toBe('20');
  });

  it('starts renewal cycles at -1 so the original contract cycle 0 is included', () => {
    capture(api.renewalCycles(servicingId));
    expect(reply(root + '/renewals/cycles', []).request.params.get('after')).toBe('-1');
  });

  it('rejects a list response that is not an array', () => {
    const result = capture(api.interestPostings(servicingId));
    reply(root + '/interest/postings', { rows: [] });
    expect(result.error).toEqual(new Error('Investment.invalidResponse'));
  });

  it('rejects observations from another application, subject or tenant', () => {
    const wrongSubject = capture(api.renewalHistory(servicingId));
    reply(root + '/renewals/history', [servicingObservation('MATURITY')]);
    expect(wrongSubject.error).toEqual(new Error('Investment.invalidResponse'));

    const wrongTenant = capture(api.maturityHistory(servicingId));
    reply(root + '/maturity/history', [{ ...servicingObservation('MATURITY'), tenant: 'other' }]);
    expect(wrongTenant.error).toEqual(new Error('Investment.invalidResponse'));

    const ok = capture<unknown[]>(api.interestHistory(servicingId));
    reply(root + '/interest/history', [servicingObservation('INTEREST')]);
    expect(ok.value).toHaveLength(1);
  });

  it('records a renewal assessment with an Idempotency-Key and no body', () => {
    const result = capture(api.prepareRenewal(servicingId, 'fe04-key'));
    const request = reply(root + '/renewals/prepare', servicingObservation('RENEWAL', 9), 'POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe('fe04-key');
    expect(request.request.body).toBeNull();
    expect(result.value).toMatchObject({ id: 9, subject: 'RENEWAL' });
  });

  it('records reconciliation evidence and rejects a response for another subject', () => {
    const result = capture(api.reconcile(servicingId, 'fe04-key'));
    const request = reply(root + '/maturity/reconcile', servicingObservation('RENEWAL', 3), 'POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe('fe04-key');
    expect(result.error).toEqual(new Error('Investment.invalidResponse'));
  });

  it('keeps the BE-08 net values null and verifies the preview status', () => {
    const preview = capture<typeof servicingPreview>(api.settlementPreview(servicingId));
    reply(root + '/maturity/settlement-preview', servicingPreview);
    expect(preview.value?.netSettlementAmount).toBeNull();
    expect(preview.value?.observedFundedPrincipal).toBe('10000.015');

    const renewal = capture(api.renewal(servicingId));
    reply(root + '/renewals/current', { ...servicingRenewal, blockers: null });
    expect(renewal.error).toEqual(new Error('Investment.invalidResponse'));
  });

  it('rejects application audit rows from another tenant', () => {
    const result = capture(api.applicationAudit(servicingId));
    reply(root + '/audit', [
      {
        id: 1,
        event: 'CREATE',
        applicationRevision: 1,
        status: 'DRAFT',
        blockers: [],
        actorId: 1,
        recordedAtUtc: '2026-11-19T15:00:00Z',
        businessDate: '2026-11-19',
        tenantIdentifier: 'other'
      }
    ]);
    expect(result.error).toEqual(new Error('Investment.invalidResponse'));
  });

  it('summarizes native fixed deposits without classifying them as investments', () => {
    const result = capture<unknown[]>(api.nativeDeposits(servicingClientId));
    http.expectOne('/clients/7/accounts').flush({
      fixedDepositAccounts: [
        { id: 55, accountNo: '000055', productName: 'Synthetic FD', status: { value: 'Active' } },
        { id: 'not-an-id' }
      ],
      savingsAccounts: [{ id: 18 }]
    });
    expect(result.value).toEqual([{ id: 55, accountNo: '000055', productName: 'Synthetic FD', status: 'Active' }]);
  });

  it('generates keys in the backend Idempotency-Key grammar', () => {
    const key = servicingRequestKey();
    expect(key).toMatch(/^[A-Za-z0-9._:-]{1,100}$/);
    expect(key).not.toBe(servicingRequestKey());
  });
  it('preserves exact BE-09 numeric tokens and selects the inclusive band returned by the backend', () => {
    const result = capture<CancellationPreview>(api.cancellationPreview(servicingId));
    http.expectOne(root + '/cancellation/preview').flush(`{
      "applicationId":"${servicingId}","requestEligible":true,"financialExecutionSupported":false,
      "mode":"VERSIONED_REFERENCE","elapsedDays":30,"currency":"USD","blockers":[],
      "currentCyclePrincipal":1234567890123.123456789012,"interestPenalty":0.123456789012,
      "policy":{"code":"NOTE_90","version":4,"definition":{"bands":[
        {"firstDay":1,"lastDay":30,"interestPercent":100,"principalPercent":10},
        {"firstDay":31,"lastDay":60,"interestPercent":90,"principalPercent":9}
      ]}}
    }`);
    const quote = result.value!;
    expect(quote.currentCyclePrincipal).toBe('1234567890123.123456789012');
    expect(quote.interestPenalty).toBe('0.123456789012');
    expect(quote.estimatedNetSettlement).toBeUndefined();
    for (const day of [
      1,
      30,
      31,
      60
    ]) {
      expect(applicablePenaltyBand({ ...quote, elapsedDays: day })?.interestPercent).toBe(day <= 30 ? '100' : '90');
      expect(applicablePenaltyBand({ ...quote, elapsedDays: day })?.principalPercent).toBe(day <= 30 ? '10' : '9');
    }
    expect(applicablePenaltyBand({ ...quote, elapsedDays: 0 })).toBeUndefined();
    expect(applicablePenaltyBand({ ...quote, requestEligible: false })).toBeUndefined();
  });

  it('reads cancellation history through the final cursor before permitting a current status', () => {
    const result = capture<CancellationObservation[]>(api.cancellationHistory(servicingId, true));
    const row = { ...servicingObservation('RENEWAL'), subject: 'NON_RENEWAL', action: 'REQUEST' };
    const page = Array.from({ length: SERVICING_PAGE_SIZE }, (_, index) => ({ ...row, id: index + 1 }));
    const first = reply(root + '/cancellation/history', page);
    expect(first.request.params.get('nonRenewal')).toBe('true');
    expect(first.request.params.get('after')).toBe('0');
    expect(result.value).toBeUndefined();
    const second = reply(root + '/cancellation/history', [{ ...row, id: 21, action: 'APPROVE_20' }]);
    expect(second.request.params.get('after')).toBe('20');
    expect(result.value?.at(-1)?.action).toBe('APPROVE_20');
  });

  it('sends a decision for the exact request with its idempotency key and rejects other tenant evidence', () => {
    const result = capture(api.cancellationDecision(servicingId, false, 'REJECT_11', 'reused-key'));
    const row = {
      ...servicingObservation('RENEWAL'),
      subject: 'EARLY_CANCELLATION',
      action: 'REJECT_11',
      tenant: 'other'
    };
    const request = reply(root + '/cancellation/requests/11/reject', row, 'POST');
    expect(request.request.params.get('nonRenewal')).toBe('false');
    expect(request.request.headers.get('Idempotency-Key')).toBe('reused-key');
    expect(request.request.body).toBeNull();
    expect(result.error).toEqual(new Error('Investment.invalidResponse'));
  });

  it('uses the exact BE-10 date parameters and distinguishes absent tax from a decimal zero', () => {
    const result = capture<import('./investment-servicing.models').TaxAssessment>(
      api.taxAssessment(servicingId, '2026-11-01', '2026-11-30')
    );
    const response = reply(root + '/tax', {
      applicationId: servicingId,
      periodFrom: '2026-11-01',
      periodThrough: '2026-11-30',
      blockers: [],
      accounts: [],
      observedLedgerTotals: [{ observedLedgerBalance: '1234567890123.123456789012' }],
      amounts: [
        { kind: 'TAX_ESTIMATE', currency: 'USD' },
        { kind: 'NATIVE_TAX_WITHHELD', amount: '0.00', currency: 'USD', nativeReferences: [904] }
      ]
    });
    expect(response.request.params.get('from')).toBe('2026-11-01');
    expect(response.request.params.get('through')).toBe('2026-11-30');
    expect(result.value?.amounts[0].amount).toBeUndefined();
    expect(result.value?.amounts[1].amount).toBe('0.00');
    expect(result.value?.observedLedgerTotals[0].observedLedgerBalance).toBe('1234567890123.123456789012');
  });
});
