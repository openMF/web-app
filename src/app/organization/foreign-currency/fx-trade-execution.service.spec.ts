/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { ForeignCurrencyService } from './foreign-currency.service';
import { fxTradeError } from './fx-trade-error';
import { FxTradeExecutionService, FxTradeOutcome } from './fx-trade-execution.service';
import { FxTradeRequest, usableIdentifiers } from './fx-trade.models';

const BASE = '/v2/base-teller/foreign-currency';
const KEY = 'synthetic-key-1';
const request: FxTradeRequest = {
  clientId: 1,
  quoteCurrency: 'MXN',
  usdAmount: '350.00',
  rateId: 7,
  usdDenominations: [{ denominationId: 'USD-100', quantity: 3 }],
  quoteDenominations: [{ denominationId: 'MXN-500', quantity: 13 }],
  previewToken: 'a'.repeat(64),
  idempotencyKey: KEY
};
const trade = { id: 9, folio: 'V-000001', operation: 'SALE', status: 'COMPLETED' };
const domain = (suffix: string, prefix = 'error.msg.base.teller.fx.') =>
  JSON.stringify({
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: prefix + suffix }]
  });
const rule = { status: 403, statusText: 'Forbidden' };

describe('FX trade requests', () => {
  let api: ForeignCurrencyService, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    api = TestBed.inject(ForeignCurrencyService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it.each([
    [
      'SALE',
      'sales'
    ],
    [
      'PURCHASE',
      'purchases'
    ]
  ] as const)('quotes, previews and executes a %s on its own resource with exact amounts', (operation, path) => {
    let amount: unknown;
    api.quote(operation, '350.00').subscribe((quote) => (amount = quote.quoteAmount));
    const quote = http.expectOne(`${BASE}/${path}/quote`);
    expect(quote.request.body).toBe('{"usdAmount":350.00}');
    quote.flush('{"quoteAmount":12345678901234567890.12}');
    expect(amount).toBe('12345678901234567890.12');

    const { previewToken, idempotencyKey, ...captured } = request;
    api.preview(operation, captured).subscribe();
    const preview = http.expectOne(`${BASE}/${path}/preview`);
    expect(preview.request.body).toContain('"usdAmount":350.00');
    expect(preview.request.body).not.toMatch(/previewToken|idempotencyKey/);
    preview.flush('{}');

    api.execute(operation, request).subscribe();
    const execution = http.expectOne(`${BASE}/${path}`);
    expect(execution.request.method).toBe('POST');
    expect(JSON.parse(execution.request.body)).toEqual({ ...request, usdAmount: 350 });
    execution.flush('{}');
  });

  it('looks up a trade, its receipt and the customer identifications without the HTTP cache', () => {
    api.findTrade(KEY).subscribe();
    const lookup = http.expectOne((r) => r.url === `${BASE}/transactions`);
    expect(lookup.request.params.get('idempotencyKey')).toBe(KEY);
    api.getReceipt(9).subscribe();
    const receipt = http.expectOne(`${BASE}/transactions/9/receipt`);
    api.getCustomerIdentifiers(4).subscribe();
    const identifiers = http.expectOne('/clients/4/identifiers');
    for (const sent of [
      lookup,
      receipt,
      identifiers
    ]) {
      expect(sent.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
      sent.flush('{}');
    }
  });

  it('offers only active, unexpired identifications and never their full number', () => {
    const identifier = (id: number, status: string, expiryDate?: number[]) => ({
      id,
      documentType: { id: 1, name: 'Voter ID' },
      documentKey: '000012345678',
      status: 'clientIdentifierStatusType.' + status,
      expiryDate
    });
    expect(
      usableIdentifiers(
        [
          identifier(1, 'active'),
          identifier(2, 'inactive'),
          identifier(
            3,
            'active',
            [
              2026,
              12,
              20
            ]
          ),
          identifier(
            4,
            'active',
            [
              2026,
              12,
              21
            ]
          )
        ],
        '2026-12-21'
      )
    ).toEqual([
      { id: 1, type: 'Voter ID', masked: '•••• 5678' },
      { id: 4, type: 'Voter ID', masked: '•••• 5678' }
    ]);
  });
});

describe('FxTradeExecutionService', () => {
  let service: FxTradeExecutionService, http: HttpTestingController;
  let outcomes: FxTradeOutcome[];
  let stored: Map<string, string>;
  const execution = () => http.expectOne(`${BASE}/sales`);
  const lookup = () => http.expectOne((r) => r.url === `${BASE}/transactions`);
  const execute = (again = false) =>
    service.execute('SALE', request, again).subscribe((outcome) => outcomes.push(outcome));

  beforeEach(() => {
    jest.useFakeTimers();
    stored = new Map<string, string>();
    (sessionStorage.getItem as jest.Mock).mockImplementation((key: string) => stored.get(key) ?? null);
    (sessionStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) => stored.set(key, value));
    (sessionStorage.removeItem as jest.Mock).mockImplementation((key: string) => stored.delete(key));
    outcomes = [];
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 5 }) } },
        { provide: SettingsService, useValue: { baseServerUrl: 'https://synthetic.test', tenantIdentifier: 'default' } }
      ] });
    service = TestBed.inject(FxTradeExecutionService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    jest.useRealTimers();
  });

  it('remembers only the key until the committed trade arrives', () => {
    execute();
    expect(service.pending).toEqual({ operation: 'SALE', idempotencyKey: KEY });
    expect(Array.from(stored.values()).join()).not.toMatch(/350|clientId/);
    execution().flush(JSON.stringify(trade));
    expect(outcomes).toEqual([{ kind: 'completed', trade }]);
    expect(service.pending).toBeNull();
  });

  it('reports a refused trade with its own reason and asks for nothing else', () => {
    execute();
    execution().flush(domain('preview.expired'), rule);
    expect(outcomes).toEqual([{ kind: 'rejected', error: { key: 'fx.trade.errors.previewExpired', link: undefined } }]);
    expect(service.pending).toBeNull();
  });

  it.each([
    'network',
    'timeout',
    'server error',
    'unusable answer'
  ])('finds the committed trade after a lost answer: %s', (failure) => {
    execute();
    const sent = execution();
    if (failure === 'network') sent.error(new ProgressEvent('error'));
    else if (failure === 'timeout') jest.advanceTimersByTime(30001);
    else if (failure === 'server error') sent.flush('', { status: 502, statusText: 'Bad Gateway' });
    else sent.flush('{"status":"PROCESSING"}');
    expect(outcomes).toEqual([]);
    const found = lookup();
    expect(found.request.params.get('idempotencyKey')).toBe(KEY);
    found.flush(JSON.stringify(trade));
    expect(outcomes).toEqual([{ kind: 'completed', trade }]);
  });

  it('only believes that nothing was registered when the backend says so', () => {
    execute();
    execution().error(new ProgressEvent('error'));
    lookup().flush(domain('transaction.not.found'), { status: 404, statusText: 'Not Found' });
    expect(outcomes).toEqual([{ kind: 'not-executed' }]);

    execute(true);
    const repeated = execution();
    expect(JSON.parse(repeated.request.body).idempotencyKey).toBe(KEY);
    repeated.flush(JSON.stringify(trade));
    expect(outcomes[1]).toEqual({ kind: 'completed', trade });
  });

  it('uses the key of a lost request again, so that a late arrival cannot register a second trade', () => {
    const fresh = service.keyFor('SALE');
    expect(fresh).toMatch(/^[A-Za-z0-9._:-]{1,100}$/);
    expect(service.keyFor('SALE')).not.toBe(fresh);
    execute();
    execution().error(new ProgressEvent('error'));
    lookup().flush(domain('transaction.not.found'), { status: 404, statusText: 'Not Found' });
    expect(service.keyFor('SALE')).toBe(KEY);
    expect(service.keyFor('PURCHASE')).not.toBe(KEY);

    // The lost request was committed meanwhile: the backend refuses the changed one and the first is shown.
    execute();
    execution().flush(domain('idempotency.conflict'), rule);
    lookup().flush(JSON.stringify(trade));
    expect(outcomes[1]).toEqual({ kind: 'completed', trade });
    expect(service.keyFor('SALE')).not.toBe(KEY);
  });

  it('keeps an unanswered trade open and resolves it later', () => {
    execute();
    execution().error(new ProgressEvent('error'));
    for (let attempt = 0; attempt < 3; attempt++) {
      // Any other 404, such as one from a proxy, proves nothing.
      lookup().flush('', { status: 404, statusText: 'Not Found' });
      jest.advanceTimersByTime(3000);
    }
    expect(outcomes).toEqual([{ kind: 'unknown' }]);
    expect(service.pending?.idempotencyKey).toBe(KEY);

    service.resolve(service.pending!).subscribe((outcome) => outcomes.push(outcome));
    lookup().flush(JSON.stringify(trade));
    expect(outcomes[1]).toEqual({ kind: 'completed', trade });
    expect(service.pending).toBeNull();
  });

  it('does not take a lost permission on a repetition for a refused trade', () => {
    execute(true);
    execution().flush('{}', rule);
    lookup().flush(JSON.stringify(trade));
    expect(outcomes).toEqual([{ kind: 'completed', trade }]);
  });

  it('never accepts a trade of the other kind', () => {
    service.resolve({ operation: 'PURCHASE', idempotencyKey: KEY }).subscribe((outcome) => outcomes.push(outcome));
    for (let attempt = 0; attempt < 3; attempt++) {
      lookup().flush(JSON.stringify(trade));
      jest.advanceTimersByTime(3000);
    }
    expect(outcomes).toEqual([{ kind: 'unknown' }]);
  });
});

describe('FX trade errors', () => {
  const failure = (error: string) => new HttpErrorResponse({ ...rule, error });
  it.each([
    [
      'rate.not.activated',
      'fx.trade.errors.sessionRestart'
    ],
    [
      'rate.not.published',
      'fx.trade.errors.rateNotPublished'
    ],
    [
      'session.expired',
      'fx.trade.errors.sessionRestart'
    ],
    [
      'rate.stale',
      'fx.trade.errors.rateChanged'
    ],
    [
      'identification.required',
      'fx.trade.errors.identification'
    ],
    [
      'denominations.mismatch',
      'fx.trade.errors.breakdown'
    ],
    [
      'inventory.insufficient',
      'fx.trade.errors.denominationStock'
    ],
    [
      'balance.insufficient',
      'fx.trade.errors.insufficientCash'
    ],
    [
      'drawer.currency.not.opened',
      'fx.trade.errors.drawerUnfunded'
    ],
    [
      'cashier.assignment',
      'fx.drawerRequired'
    ],
    [
      'preview.stale',
      'fx.trade.errors.previewStale'
    ],
    [
      'accounting.position.account',
      'fx.trade.errors.accounting'
    ],
    [
      'policy.required',
      'fx.trade.errors.policy'
    ],
    [
      'amount.limit',
      'fx.trade.errors.amountLimit'
    ],
    [
      'idempotency.conflict',
      'fx.trade.errors.duplicate'
    ]
  ])('explains %s although it arrives as HTTP 403', (code, key) => {
    expect(fxTradeError(failure(domain(code))).key).toBe(key);
  });

  it.each([
    [
      'inventory.unknown',
      'fx.trade.errors.inventoryUnknown'
    ],
    [
      'drawer.closed',
      'fx.trade.errors.drawerClosed'
    ],
    [
      'multi.deposit.session.active',
      'fx.trade.errors.depositSession'
    ]
  ])('explains the shared drawer error %s', (code, key) => {
    expect(fxTradeError(failure(domain(code, 'error.msg.base.teller.cash.exchange.'))).key).toBe(key);
  });

  it('names a missing permission only when the backend gives no rule', () => {
    expect(fxTradeError(failure('{}')).key).toBe('fx.forbidden');
    expect(fxTradeError(new HttpErrorResponse({ status: 0 })).key).toBe('fx.trade.errors.network');
    expect(fxTradeError({ name: 'TimeoutError' }).key).toBe('fx.trade.errors.network');
    expect(fxTradeError(new HttpErrorResponse({ status: 500, error: 'SQL secret' })).key).toBe('fx.unavailable');
  });

  it('links a drawer without funds to cash provisioning', () => {
    expect(fxTradeError(failure(domain('drawer.currency.not.opened'))).link?.route).toBe(
      '/organization/base-teller/cash-allocations'
    );
  });
});
