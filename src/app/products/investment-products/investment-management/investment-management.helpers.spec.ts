/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';
import { InvestmentApplication } from '../investment-contracting/investment-contracting.models';
import { CursorFeed } from './investment-cursor-feed';
import { EvidenceRecorder, RequestKeySlot, summarizeObservation } from './investment-evidence-recorder';
import {
  servicingAccount,
  servicingApplication,
  servicingObservation,
  servicingPosting,
  servicingTransfer
} from './investment-management.fixtures';
import { ServicingObservation } from './investment-management.models';
import {
  ServicingCodePipe,
  ServicingMoneyPipe,
  exactScale,
  nativeStatusCode,
  onOrAfter,
  servicingTone
} from './investment-management.shared';
import { errorKey } from './investment-account.state';
import { applicationAuditRow, observationRow } from './investment-audit.component';
import { transactionState } from './investment-interest-history.component';
import { PortfolioEntry, comparePortfolio, nativeStatus } from './investment-portfolio.component';
import { compareLedger, compareSignedDecimal, postingRow, transferRow } from './investment-transactions.component';

function entry(patch: Partial<PortfolioEntry> & { amount?: string; termDays?: number } = {}): PortfolioEntry {
  const { amount, termDays, ...rest } = patch;
  return {
    applicationId: servicingApplication.applicationId,
    state: 'ready',
    error: '',
    application: {
      ...servicingApplication,
      request: {
        ...servicingApplication.request,
        investmentAmount: amount ?? servicingApplication.request.investmentAmount,
        termDays: termDays ?? servicingApplication.request.termDays
      }
    },
    rate: '7.125',
    nativeAccount: null,
    renewal: null,
    evidenceError: '',
    ...rest
  };
}

describe('Investment servicing display helpers', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] }));

  it.each([
    [
      '125.000000',
      2,
      2
    ],
    [
      '125.123456',
      2,
      6
    ],
    [
      '125',
      2,
      2
    ],
    [
      '0.5',
      null,
      1
    ],
    [
      '10000.015',
      2,
      3
    ],
    [
      '-1.10',
      0,
      1
    ]
  ])('keeps every significant digit of %s (currency digits %s)', (value, digits, scale) =>
    expect(exactScale(value, digits)).toBe(scale)
  );

  it('formats exact decimals without floating-point rounding', () => {
    const pipe = TestBed.runInInjectionContext(() => new ServicingMoneyPipe());
    expect(pipe.transform('12345678901234567.015', 'USD', 2)).toBe('12,345,678,901,234,567.015 USD');
    expect(pipe.transform('0.1000000', 'USD', 2)).toBe('0.10 USD');
    expect(pipe.transform('175.684193', 'USD', 2)).toBe('175.684193 USD');
    expect(pipe.transform(null, 'USD', 2)).toBe('Investment.simulator.unavailable');
  });

  it('translates servicing codes through the fallback chain and never hides unknown codes', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', {
      Investment: {
        codes: { SHARED_CODE: 'Shared message' },
        contracting: { events: { CREATE: 'Created' } },
        management: {
          unknownCode: 'Unrecognized ({{code}})',
          notAvailable: 'Not available',
          blockers: { MATURITY_NOT_DUE: 'Not due yet' }
        }
      }
    });
    translate.use('en-US');
    const pipe = TestBed.runInInjectionContext(() => new ServicingCodePipe());
    expect(pipe.transform('MATURITY_NOT_DUE', 'blockers')).toBe('Not due yet');
    expect(pipe.transform('SHARED_CODE', 'blockers')).toBe('Shared message');
    expect(pipe.transform('CREATE', 'events')).toBe('Created');
    expect(pipe.transform('NEW_BACKEND_CODE', 'blockers')).toBe('Unrecognized (NEW_BACKEND_CODE)');
    expect(pipe.transform(null)).toBe('Not available');
  });

  it('assigns neutral tones to unknown statuses', () => {
    expect(servicingTone('ACTIVE')).toBe('complete');
    expect(servicingTone('REVIEW_REQUIRED')).toBe('blocked');
    expect(servicingTone('SOMETHING_NEW')).toBe('neutral');
    expect(servicingTone(null)).toBe('neutral');
  });

  it('compares ISO dates without time-zone conversion', () => {
    expect(onOrAfter('2026-12-02', '2026-12-02')).toBe(true);
    expect(onOrAfter('2026-12-01', '2026-12-02')).toBe(false);
    expect(onOrAfter('2027-02-17T00:00:00Z', '2026-12-02')).toBe(true);
    expect(onOrAfter(null, '2026-12-02')).toBe(false);
  });

  it('maps the wrong-customer rejection to a customer-scoped message', () => {
    expect(errorKey(new Error('Investment.contracting.wrongApplication'))).toBe('Investment.management.wrongCustomer');
    expect(errorKey(new HttpErrorResponse({ status: 403 }))).toBe('Investment.forbidden');
    expect(errorKey(new HttpErrorResponse({ status: 404 }))).toBe('Investment.notFound');
  });
});

describe('Investment portfolio ordering', () => {
  it('sorts principal and rate as exact decimals', () => {
    const small = entry({ amount: '999.999999' });
    const large = entry({ amount: '1000.000001' });
    expect(comparePortfolio(small, large, 'principal', new Map())).toBeLessThan(0);
    expect(comparePortfolio(entry({ rate: '10.5' }), entry({ rate: '9.75' }), 'rate', new Map())).toBeGreaterThan(0);
    expect(comparePortfolio(entry({ rate: null }), entry({ rate: '0' }), 'rate', new Map())).toBeGreaterThan(0);
  });

  it('places missing terms and maturities last without NaN', () => {
    const missing = entry({ application: null });
    expect(comparePortfolio(missing, missing, 'term', new Map())).toBe(0);
    expect(comparePortfolio(entry({ termDays: 30 }), missing, 'term', new Map())).toBeLessThan(0);
    const dated = entry({ nativeAccount: servicingAccount });
    expect(comparePortfolio(dated, entry(), 'maturity', new Map())).toBeLessThan(0);
  });

  it('sorts by product name and reports unlinked native status explicitly', () => {
    const products = new Map([
      [
        41,
        'Zeta Note'
      ],
      [
        42,
        'Alpha CEDE'
      ]
    ]);
    const other = entry();
    other.application = { ...other.application!, request: { ...other.application!.request, productId: 42 } };
    expect(comparePortfolio(entry(), other, 'product', products)).toBeGreaterThan(0);
    expect(nativeStatus(entry({ nativeAccount: { ...servicingAccount, status: 'MATURED' } }))).toBe('MATURED');
  });

  it('reserves NOT_LINKED for applications without a linked native account ID', () => {
    const unlinked: InvestmentApplication = {
      ...servicingApplication,
      nativeFixedDepositAccountId: null,
      nativeAccountStatus: null
    };
    expect(nativeStatus(entry({ application: unlinked }))).toBe('NOT_LINKED');
    // Linked (account 55) but the status was not reported: unavailable, never "not linked".
    expect(nativeStatus(entry({ application: { ...servicingApplication, nativeAccountStatus: null } }))).toBe(
      'UNVERIFIED'
    );
    expect(nativeStatus(entry({ application: unlinked, nativeAccount: { ...servicingAccount, status: '' } }))).toBe(
      'UNVERIFIED'
    );
    expect(nativeStatusCode(null, null, 0, -1)).toBe('NOT_LINKED');
    expect(nativeStatusCode('ACTIVE', null)).toBe('ACTIVE');
  });
});

describe('Investment ledger evidence', () => {
  it('never shows reversals or reversed originals as effective interest', () => {
    expect(transactionState(servicingPosting)).toBe('EFFECTIVE');
    expect(transactionState({ ...servicingPosting, reversed: true })).toBe('REVERSED');
    expect(transactionState({ ...servicingPosting, reversal: true, originalTransactionId: 900 })).toBe('REVERSAL');
    expect(postingRow({ ...servicingPosting, reversal: true, originalTransactionId: 900 })).toMatchObject({
      state: 'REVERSAL',
      original: 900,
      amount: '12.340000'
    });
  });

  it('keeps maturity transfers as attribution candidates', () => {
    expect(transferRow(servicingTransfer, 'INTEREST_PAYOUT').state).toBe('EFFECTIVE');
    expect(transferRow(servicingTransfer, 'MATURITY_TRANSFER').state).toBe('CANDIDATE');
    expect(transferRow({ ...servicingTransfer, effective: false }, 'MATURITY_TRANSFER').state).toBe('REVERSED');
    expect(transferRow(servicingTransfer, 'INTEREST_PAYOUT').legs).toEqual({ source: 902, destination: 903 });
  });

  it('orders ledger rows by exact amount, date then reference', () => {
    const a = postingRow({ ...servicingPosting, id: 1, amount: '0.10' });
    const b = postingRow({ ...servicingPosting, id: 2, amount: '0.09999999' });
    expect(compareLedger(a, b, 'amount')).toBeGreaterThan(0);
    expect(compareLedger(a, b, 'date')).toBeLessThan(0);
    expect(compareLedger(a, { ...b, date: '2026-12-01' }, 'date')).toBeLessThan(0);
  });

  it('orders signed amounts by value, negatives first', () => {
    const sorted = [
      '1.5',
      '-0.25',
      '0',
      '-12.340000',
      '0.25'
    ].sort(compareSignedDecimal);
    expect(sorted).toEqual([
      '-12.340000',
      '-0.25',
      '0',
      '0.25',
      '1.5'
    ]);
    expect(compareSignedDecimal('-0', '0')).toBe(0);
    expect(compareSignedDecimal('-1.0', '-1')).toBe(0);
    const negative = postingRow({ ...servicingPosting, id: 1, amount: '-100' });
    const positive = postingRow({ ...servicingPosting, id: 2, amount: '1' });
    expect(compareLedger(negative, positive, 'amount')).toBeLessThan(0);
  });
});

describe('Recorded servicing observations', () => {
  it('summarizes renewal, maturity and interest snapshots defensively', () => {
    expect(
      summarizeObservation(
        servicingObservation('RENEWAL', 1, { mode: 'PRINCIPAL_ONLY', dueStatus: 'DUE', blockers: [
            'X',
            3
          ] })
      )
    ).toEqual({ outcome: 'PRINCIPAL_ONLY', detail: 'DUE', blockers: ['X'] });
    expect(
      summarizeObservation(
        servicingObservation('MATURITY', 2, {
          status: { proposedPath: 'RENEW', blockers: ['MATURITY_NOT_DUE'] },
          settlementEvidenceStatus: 'NO_EFFECTIVE_MATCHING_TRANSFER_OBSERVED'
        })
      )
    ).toEqual({ outcome: 'RENEW', detail: 'NO_EFFECTIVE_MATCHING_TRANSFER_OBSERVED', blockers: ['MATURITY_NOT_DUE'] });
    expect(summarizeObservation(servicingObservation('INTEREST', 3, 'not an object'))).toEqual({
      outcome: null,
      detail: null,
      blockers: []
    });
  });

  it('maps application audit and servicing observations to one audit timeline', () => {
    expect(
      applicationAuditRow({
        id: 4,
        event: 'UPDATE',
        applicationRevision: 2,
        status: 'DRAFT',
        blockers: null as unknown as string[],
        actorId: 1,
        recordedAtUtc: '2026-11-20T09:30:00Z',
        businessDate: '2026-11-20'
      })
    ).toMatchObject({ key: 'APPLICATION-4', source: 'APPLICATION', outcome: 'DRAFT', blockers: [] });
    expect(observationRow(servicingObservation('RENEWAL', 5, { mode: 'NONE', blockers: ['Y'] }))).toMatchObject({
      key: 'RENEWAL-5',
      event: 'PREPARE',
      outcome: 'NONE',
      cycle: 0,
      blockers: ['Y']
    });
  });
});

describe('CursorFeed', () => {
  it('pages with the last row cursor, retries the failed page and cancels stale reads on reload', () => {
    const calls: number[] = [];
    const pages: Subject<number[]>[] = [];
    const feed = new CursorFeed<number>(
      (after) => {
        calls.push(after);
        const page = new Subject<number[]>();
        pages.push(page);
        return page;
      },
      (row) => row,
      -1
    );
    feed.reload();
    expect(calls).toEqual([-1]);
    pages[0].next(Array.from({ length: 20 }, (_, index) => index));
    pages[0].complete();
    expect(feed.more()).toBe(true);

    feed.next();
    expect(calls).toEqual([
      -1,
      19
    ]);
    pages[1].error(new HttpErrorResponse({ status: 503 }));
    expect(feed.error()).toBe('Investment.unavailable');
    feed.next();
    expect(calls.at(-1)).toBe(19);

    feed.reload();
    pages[2].next([999]);
    expect(feed.rows()).toEqual([]);
    pages[3].next([0]);
    pages[3].complete();
    expect(feed.rows()).toEqual([0]);
    expect(feed.more()).toBe(false);
    feed.next();
    expect(calls).toHaveLength(4);
  });
});

describe('EvidenceRecorder', () => {
  /** Stands in for the persistent store: it outlives any one recorder, as storage outlives a page. */
  function memorySlot(): RequestKeySlot & { value: string | null } {
    const slot: RequestKeySlot & { value: string | null } = {
      value: null,
      get: () => slot.value,
      set: (key) => {
        slot.value = key;
      },
      clear: () => {
        slot.value = null;
      }
    };
    return slot;
  }

  function recorder(responses: Observable<ServicingObservation>[], slot = memorySlot()) {
    const keys: string[] = [];
    const recorded = jest.fn();
    const subject = new EvidenceRecorder(
      (key) => {
        keys.push(key);
        return responses.shift()!;
      },
      recorded,
      () => slot
    );
    return { subject, keys, recorded, slot };
  }

  it('reuses the Idempotency-Key after an uncertain outcome so a retry replays the same record', () => {
    const { subject, keys, recorded } = recorder([
      throwError(() => new HttpErrorResponse({ status: 504 })),
      of(servicingObservation('RENEWAL', 9))
    ]);
    subject.record();
    expect(subject.uncertain()).toBe(true);
    expect(subject.error()).toBe('Investment.management.recordUncertain');
    subject.record();
    expect(keys[0]).toBe(keys[1]);
    expect(subject.result()?.id).toBe(9);
    expect(recorded).toHaveBeenCalledTimes(1);
  });

  it('uses a fresh key after a definite rejection and reports conflicts', () => {
    const { subject, keys } = recorder([
      throwError(() => new HttpErrorResponse({ status: 409 })),
      throwError(() => new HttpErrorResponse({ status: 403 })),
      of(servicingObservation('MATURITY', 2))
    ]);
    subject.record();
    expect(subject.error()).toBe('Investment.management.recordConflict');
    expect(subject.uncertain()).toBe(false);
    subject.record();
    expect(subject.error()).toBe('Investment.forbidden');
    subject.record();
    expect(new Set(keys).size).toBe(3);
    expect(subject.result()?.subject).toBe('MATURITY');
  });

  it('keeps the unresolved key outside the recorder so a new page replays the same record', () => {
    const first = recorder([throwError(() => new HttpErrorResponse({ status: 0 }))]);
    first.subject.record();
    expect(first.slot.value).toBe(first.keys[0]);
    // A refresh or tab switch builds a new recorder over the same stored slot.
    const second = recorder([of(servicingObservation('RENEWAL', 4))], first.slot);
    second.subject.record();
    expect(second.keys).toEqual(first.keys);
    expect(second.slot.value).toBeNull();
  });

  it('stores the key before sending and clears it after success or a definite rejection', () => {
    const pending = new Subject<ServicingObservation>();
    const { subject, keys, slot } = recorder([
      pending,
      throwError(() => new HttpErrorResponse({ status: 422 }))
    ]);
    subject.record();
    expect(slot.value).toBe(keys[0]);
    pending.next(servicingObservation('MATURITY', 3));
    expect(slot.value).toBeNull();
    subject.record();
    expect(slot.value).toBeNull();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('ignores a second record while one is in flight', () => {
    const pending = new Subject<ServicingObservation>();
    const { subject, keys } = recorder([pending]);
    subject.record();
    subject.record();
    expect(keys).toHaveLength(1);
    subject.cancel();
    expect(subject.busy()).toBe(false);
  });
});
