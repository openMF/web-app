/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpEventType, HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { filter, firstValueFrom, Subject, tap, timeout } from 'rxjs';
import { BaseTellerMultiDepositService } from './base-teller-multi-deposit.service';
import { MultiDepositSession, OpenTender, SessionMutation, cashCatalog, sessionAmount } from './multi-deposit.models';
import { BaseTellerDepositReceipt, DepositCheckRequest } from './deposit-checks.models';

const api = '/v2/base-teller/multi-deposit-sessions';
const customer = {
  clientId: 8,
  displayName: 'Alex Test',
  accountNo: '0008',
  officeId: 1,
  officeName: 'Test',
  legalForm: 'PERSON'
};
const cashier = {
  cashierId: 2,
  staffId: 3,
  cashierName: 'Teller',
  tellerId: 4,
  tellerName: 'Counter',
  officeId: 1,
  officeName: 'Test'
};
const openTender: OpenTender = {
  clientId: 8,
  currencyCode: 'MXN',
  paymentTypeId: 1,
  amount: '5000.00',
  denominations: [{ denominationId: 'N1000', quantity: 5 }]
};
const deposit = {
  kind: 'deposits',
  body: {
    savingsAccountId: 77,
    fundingType: 'CASH',
    amount: '3250.00',
    transactionDate: '2026-12-14'
  }
} as const;

function snapshot(changes: Partial<MultiDepositSession> = {}): MultiDepositSession {
  return {
    id: 6,
    reference: 'MDS-6',
    status: 'OPEN',
    version: 1,
    businessDate: '2026-12-14',
    customer,
    cashier,
    operatorId: 9,
    operatorUsername: 'teller',
    currencyCode: 'MXN',
    decimalPlaces: 2,
    paymentTypeId: 1,
    balance: {
      cashReceived: '5000.00',
      allocated: '0.00',
      reserved: '0.00',
      changeDelivered: '0.00',
      available: '5000.00',
      remaining: '5000.00'
    },
    pendingShortfall: null,
    tenders: [],
    deposits: [],
    change: null,
    availableActions: [
      'MAKE_ANOTHER_DEPOSIT',
      'ADD_CASH',
      'FINISH_AND_DELIVER_CHANGE'
    ],
    blockers: [],
    ...changes
  };
}

describe('Base Teller cash session contract', () => {
  let service: BaseTellerMultiDepositService;
  let http: HttpTestingController;
  let userId: number;
  let permissions: string[];
  let requestsSent: Subject<HttpRequest<unknown>>;

  beforeEach(() => {
    const stored = new Map<string, string>();
    jest.mocked(sessionStorage.getItem).mockImplementation((key) => stored.get(key) ?? null);
    jest.mocked(sessionStorage.setItem).mockImplementation((key, value) => {
      stored.set(key, value);
    });
    jest.mocked(sessionStorage.removeItem).mockImplementation((key) => {
      stored.delete(key);
    });
    userId = 9;
    permissions = ['ALL_FUNCTIONS'];
    requestsSent = new Subject<HttpRequest<unknown>>();
    TestBed.configureTestingModule({
      providers: [
        BaseTellerMultiDepositService,
        provideHttpClient(
          withInterceptors([
            (request, next) =>
              next(request).pipe(
                tap((event) => {
                  if (event.type === HttpEventType.Sent) requestsSent.next(request);
                })
              )
          ])
        ),
        provideHttpClientTesting(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId, permissions }) } },
        { provide: SettingsService, useValue: { tenantIdentifier: 'fixture', baseServerUrl: 'http://fixture' } }
      ]
    });
    service = TestBed.inject(BaseTellerMultiDepositService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    jest.mocked(sessionStorage.getItem).mockReset();
    jest.mocked(sessionStorage.setItem).mockReset();
    jest.mocked(sessionStorage.removeItem).mockReset();
  });

  // Await the HTTP event rather than the ES2022 async continuation that schedules it.
  function waitForGet(url: string) {
    return firstValueFrom(
      requestsSent.pipe(
        filter((request) => request.method === 'GET' && request.urlWithParams === url),
        timeout(2000)
      )
    ).then(() => http.expectOne({ method: 'GET', url }));
  }

  async function recover(session?: MultiDepositSession, workflow = service) {
    const refresh = workflow.refresh(session?.id);
    const active = http.expectOne({ method: 'GET', url: api + '/active' });
    if (session) http.expectNone(api + '/' + session.id);
    const details = session ? waitForGet(api + '/' + session.id) : null;
    active.flush('[]');
    if (session && details) (await details).flush(JSON.stringify(session));
    await refresh;
  }

  async function flushRecovery(active: ReturnType<typeof waitForGet>, session: MultiDepositSession) {
    const request = await active;
    http.expectNone(api + '/' + session.id);
    const details = waitForGet(api + '/' + session.id);
    request.flush('[]');
    (await details).flush(JSON.stringify(session));
  }

  it('uses the verified customer number, corporate name, and position lookups', () => {
    service.search('0008').subscribe();
    http.expectOne('/v2/base-teller/deposits/customers?accountNo=0008').flush('[]');
    service.search('* ACME').subscribe();
    const corporate = http.expectOne((r) => r.url.endsWith('/deposits/customers'));
    expect(corporate.request.params.get('q')).toBe('* ACME');
    corporate.flush('[]');
    service.position(8).subscribe();
    http.expectOne('/v2/base-teller/deposits/customers/8/position').flush('{}');
  });

  it('requires the backend availability read and disables writes on an older deployment', async () => {
    const refresh = service.refresh();
    http.expectOne(api + '/active').flush('', { status: 404, statusText: 'Not Found' });
    await refresh;
    expect(service.availability()).toBe('unavailable');
    expect(await service.mutate({ kind: 'open', body: openTender })).toBeNull();
    http.expectNone(api);
  });

  it('records physical tender once and uses the server balance for surplus and shortfalls', async () => {
    await recover();
    const open = service.mutate({ kind: 'open', body: openTender });
    const request = http.expectOne(api);
    expect(request.request.body).toContain('"amount":5000.00');
    expect(request.request.body).toContain('"idempotencyKey":');
    expect(await service.mutate({ kind: 'open', body: openTender })).toBeNull();
    http.expectNone(api);
    expect(service.session()).toBeNull();
    request.flush(JSON.stringify(snapshot()));
    await open;

    const posting = service.mutate(deposit);
    const post = http.expectOne(api + '/6/deposits');
    expect(JSON.parse(post.request.body)).toEqual({
      ...deposit.body,
      amount: 3250,
      expectedVersion: 1,
      idempotencyKey: expect.any(String)
    });
    const after = snapshot({
      version: 3,
      balance: {
        cashReceived: '5000.00',
        allocated: '3250.00',
        reserved: '0.00',
        changeDelivered: '0.00',
        available: '1750.00',
        remaining: '1750.00'
      }
    });
    post.flush(JSON.stringify({ outcome: 'POSTED', session: after }));
    await posting;
    expect(service.session()?.balance.remaining).toBe('1750.00');

    expect(
      await service.mutate({ ...deposit, body: { ...deposit.body, savingsAccountId: 78, amount: '2000.00' } })
    ).toBeNull();
    http.expectNone(api + '/6/deposits');
    const add = service.mutate({
      kind: 'cash-tenders',
      body: { amount: '250.00', denominations: [{ denominationId: 'N50', quantity: 5 }] }
    });
    const addRequest = http.expectOne(api + '/6/cash-tenders');
    expect(JSON.parse(addRequest.request.body).expectedVersion).toBe(3);
    expect(service.session()?.balance.cashReceived).toBe('5000.00');
    addRequest.flush(
      JSON.stringify(
        snapshot({
          ...after,
          version: 4,
          balance: { ...after.balance, cashReceived: '5250.00', available: '2000.00', remaining: '2000.00' }
        })
      )
    );
    await add;
    expect(service.session()?.balance.available).toBe('2000.00');
  });

  it('locks an uncertain operation through refresh and uses the original request on explicit replay', async () => {
    await recover(snapshot());
    const posting = service.mutate(deposit);
    const post = http.expectOne(api + '/6/deposits');
    const originalBody = post.request.body;
    const active = waitForGet(api + '/active');
    post.error(new ProgressEvent('error'));
    await flushRecovery(active, snapshot());
    await posting;
    expect(service.state()).toBe('uncertain');
    expect(await service.mutate(deposit)).toBeNull();
    http.expectNone(api + '/6/deposits');
    const recovered = TestBed.runInInjectionContext(() => new BaseTellerMultiDepositService());
    expect(recovered.pending()?.key).toBe(JSON.parse(originalBody).idempotencyKey);
    await recover(snapshot(), recovered);

    const replay = recovered.resumeRequest();
    const same = http.expectOne(api + '/6/deposits');
    expect(same.request.body).toBe(originalBody);
    same.flush(JSON.stringify({ outcome: 'POSTED', session: snapshot({ version: 3 }) }));
    await replay;
    expect(recovered.state()).toBe('posted');
    expect(recovered.pending()).toBeNull();
  });

  it('fences an uncertain POST when the backend returns a newer authoritative version', async () => {
    await recover(snapshot());
    const posting = service.mutate(deposit);
    const active = waitForGet(api + '/active');
    http.expectOne(api + '/6/deposits').error(new ProgressEvent('error'));
    await flushRecovery(active, snapshot({ version: 3 }));
    await posting;
    expect(service.pending()).toBeNull();
    expect(service.state()).not.toBe('posted');
    expect(service.canResumeRequest).toBe(false);
    http.expectNone(api + '/6/deposits');
  });

  it('keeps native reserved cash locked and calls reconciliation without sending a new deposit', async () => {
    await recover(snapshot());
    const posting = service.mutate(deposit);
    const locked = snapshot({ version: 3, status: 'RECONCILIATION_REQUIRED', availableActions: ['RECONCILE'] });
    http.expectOne(api + '/6/deposits').flush(
      JSON.stringify({
        outcome: 'UNCERTAIN',
        deposit: { operationId: 'MDS-6-01' },
        session: locked
      })
    );
    await posting;
    expect(service.operationReference()).toBe('MDS-6-01');
    expect(service.canApply('deposits')).toBe(false);
    const reconciliation = service.reconcile();
    const request = http.expectOne(api + '/6/reconciliation');
    expect(request.request.method).toBe('POST');
    expect(JSON.parse(request.request.body).expectedVersion).toBe(3);
    http.expectNone(api + '/6');
    const details = waitForGet(api + '/6');
    request.flush('{}');
    (await details).flush(JSON.stringify(snapshot({ version: 4 })));
    await reconciliation;
    expect(service.canApply('deposits')).toBe(true);
    http.expectNone(api + '/6/deposits');
  });

  it.each([
    'failed',
    'uncertain'
  ] as const)('settles a reconciliation request as %s and clears its status after a fresh read', async (outcome) => {
    const locked = snapshot({ status: 'RECONCILIATION_REQUIRED', availableActions: ['RECONCILE'] });
    await recover(locked);
    const reconciliation = service.reconcile();
    const request = http.expectOne({ method: 'POST', url: api + '/6/reconciliation' });
    http.expectNone(api + '/6');
    if (outcome === 'failed') {
      request.flush(JSON.stringify({ errors: [{ defaultUserMessage: 'Reconciliation forbidden' }] }), {
        status: 403,
        statusText: 'Forbidden'
      });
    } else {
      request.error(new ProgressEvent('error'));
    }
    await reconciliation;
    expect(service.state()).toBe(outcome);
    expect(service.busy()).toBe(false);
    expect(service.stale()).toBe(true);

    await recover(locked);
    expect(service.state()).toBeNull();
    expect(service.stale()).toBe(false);
    expect(service.canReconcile()).toBe(true);
  });

  it('blocks stale snapshots, different cashiers, and native maker-checker rejections', async () => {
    await recover(snapshot({ version: 5, operatorId: 12 }));
    expect(service.canApply('deposits')).toBe(false);
    expect(service.canApply('change-delivery')).toBe(false);
    await recover(snapshot({ version: 4 }));
    expect(service.stale()).toBe(true);
    await recover(snapshot({ version: 6 }));
    const posting = service.mutate(deposit);
    http.expectOne(api + '/6/deposits').flush(
      JSON.stringify({
        errors: [
          {
            userMessageGlobalisationCode: 'error.msg.base.teller.deposit.session.maker.checker.unsupported',
            defaultUserMessage: 'Maker-checker active'
          }
        ]
      }),
      { status: 403, statusText: 'Forbidden' }
    );
    await posting;
    expect(service.errorCode()).toBe('maker.checker.unsupported');
    await recover(snapshot({ version: 6 }));
    expect(service.canApply('deposits')).toBe(false);
    expect(service.canApply('change-delivery')).toBe(true);
  });

  it.each([
    'change-delivery',
    'complete'
  ] as const)('requires server confirmation and reconciliation for %s', async (kind) => {
    const balance = {
      cashReceived: '5000.00',
      allocated: kind === 'complete' ? '5000.00' : '3250.00',
      reserved: '0.00',
      changeDelivered: '0.00',
      available: '0.00',
      remaining: kind === 'complete' ? '0.00' : '1750.00'
    };
    await recover(
      snapshot({ balance, availableActions: [kind === 'complete' ? 'COMPLETE' : 'FINISH_AND_DELIVER_CHANGE'] })
    );
    const closing = service.mutate(
      kind === 'complete'
        ? { kind, body: { confirmed: true } }
        : {
            kind,
            body: { confirmed: true, amount: '1750.00', denominations: [{ denominationId: 'N50', quantity: 35 }] }
          }
    );
    const request = http.expectOne(api + '/6/' + kind);
    expect(JSON.parse(request.request.body).confirmed).toBe(true);
    expect(service.session()?.status).toBe('OPEN');
    http.expectNone(api + '/6/reconciliation');
    const evidence = waitForGet(api + '/6/reconciliation');
    request.flush(
      JSON.stringify(
        snapshot({ version: 2, status: 'COMPLETED', balance: { ...balance, remaining: '0.00' }, availableActions: [] })
      )
    );
    expect(service.reconciliation()).toBeNull();
    (await evidence).flush(
      JSON.stringify({
        sessionId: 6,
        status: 'COMPLETED',
        reconciliationStatus: 'RECONCILED',
        summary: { physicalInflows: 5000, physicalOutflows: 0, nativeCashierInflows: 5000, nativeDifference: 0 },
        blockers: []
      })
    );
    await closing;
    expect(service.reconciliation()?.reconciliationStatus).toBe('RECONCILED');
  });

  describe('WEB-1566 check deposits', () => {
    const teller = [
      'READ_BASE_TELLER_DEPOSIT_SESSION',
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT',
      'CREATE_BASE_TELLER_DEPOSIT',
      'CREATE_SAVINGSACCOUNT',
      'DEPOSIT_SAVINGSACCOUNT',
      'READ_BASE_TELLER_DEPOSIT'
    ];
    const sbc = (checkNumber: string, amount: string): DepositCheckRequest => ({
      checkType: 'Personal',
      bank: 'BBVA',
      checkNumber,
      amount,
      clearingStatus: 'SUBJECT_TO_COLLECTION'
    });
    const checks = [
      sbc('0001', '1000.00'),
      sbc('0002', '500.50')
    ];
    const sessionChecks = {
      kind: 'deposits',
      body: {
        savingsAccountId: 77,
        fundingType: 'CHECK',
        amount: '1500.50',
        transactionDate: '2026-12-14',
        paymentTypeId: 4,
        checks
      }
    } as const;
    const standalone: Extract<SessionMutation, { kind: 'check-deposit' }> = {
      kind: 'check-deposit',
      body: {
        clientId: 8,
        savingsAccountId: 77,
        locale: 'en',
        dateFormat: 'yyyy-MM-dd',
        funding: { type: 'CHECK', amount: '1500.50', currencyCode: 'MXN', paymentTypeId: 4, denominations: [], checks }
      }
    };
    const noCash = () =>
      snapshot({
        balance: {
          cashReceived: '0.00',
          allocated: '0.00',
          reserved: '0.00',
          changeDelivered: '0.00',
          available: '0.00',
          remaining: '0.00'
        },
        availableActions: ['ADD_CASH']
      });
    function receipt(receiptNumber: string, changes: Partial<BaseTellerDepositReceipt> = {}): BaseTellerDepositReceipt {
      return {
        receiptNumber,
        status: 'PENDING_COLLECTION',
        failureMessage: null,
        clientId: 8,
        customerName: 'Alex Test',
        savingsAccountId: 77,
        savingsAccountNo: '000077',
        savingsProductId: 1,
        savingsProductName: 'Savings',
        savingsTransactionId: null,
        fundingType: 'CHECK',
        amount: '1500.50',
        currencyCode: 'MXN',
        resultingBalance: null,
        tellerId: 4,
        cashierId: 2,
        operatorId: 9,
        operatorName: 'teller',
        officeId: 1,
        officeName: 'Test',
        createdOnUtc: '2026-12-14T10:00:00Z',
        completedOnUtc: null,
        denominations: [],
        checks: checks.map((check) => ({
          ...check,
          accountNumber: null as string | null,
          routingCode: null as string | null,
          clearingAuthorizedBy: null as number | null,
          clearingAuthorizedByUsername: null as string | null,
          clearingAuthorizedOnUtc: null as string | null
        })),
        ...changes
      };
    }
    const notFound = JSON.stringify({
      errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.deposit.receipt.not.found' }]
    });

    it('posts session checks without session cash and blocks invalid lists before any request', async () => {
      permissions = teller;
      await recover(noCash());
      expect(service.canApply('deposits')).toBe(false);
      expect(service.canApply('deposits', 'CHECK')).toBe(true);
      expect(service.canAuthorizeClearing).toBe(false);

      const cleared = checks.map((check) => ({ ...check, clearingStatus: 'CLEARED' as const }));
      for (const invalid of [
        cleared,
        [
          checks[0],
          { ...checks[1], clearingStatus: 'CLEARED' as const }
        ],
        [
          checks[0],
          { ...checks[1], amount: '500.49' }
        ],
        [
          checks[0],
          { ...checks[0], amount: '500.50' }
        ],
        []
      ]) {
        expect(await service.mutate({ ...sessionChecks, body: { ...sessionChecks.body, checks: invalid } })).toBeNull();
      }
      expect(
        await service.mutate({ ...sessionChecks, body: { ...sessionChecks.body, transactionDate: '2026-12-15' } })
      ).toBeNull();
      http.expectNone(api + '/6/deposits');

      const posting = service.mutate(sessionChecks);
      const post = http.expectOne(api + '/6/deposits');
      const body = JSON.parse(post.request.body);
      expect(body).toEqual({
        ...sessionChecks.body,
        amount: 1500.5,
        checks: [
          { ...checks[0], amount: 1000 },
          { ...checks[1], amount: 500.5 }
        ],
        expectedVersion: 1,
        idempotencyKey: expect.stringMatching(/^[0-9a-f]{32}$/)
      });
      expect(post.request.body).toContain('"amount":1500.50');
      expect(body.denominations).toBeUndefined();
      expect(await service.mutate(sessionChecks)).toBeNull();
      post.flush(
        JSON.stringify({
          outcome: 'PENDING_COLLECTION',
          deposit: { operationId: 'MDS-6-D1', status: 'PENDING_COLLECTION', receiptNumber: 'BTD-MDS-6-D1' },
          receipt: receipt('BTD-MDS-6-D1'),
          session: noCash()
        })
      );
      await posting;
      expect(service.state()).toBe('pending');
      expect(service.lastReceipt()?.status).toBe('PENDING_COLLECTION');
      expect(service.session()?.balance.cashReceived).toBe('0.00');
      expect(service.pending()).toBeNull();
    });

    it('never reports a check posting without a native savings transaction as posted', async () => {
      await recover(noCash());
      const cleared = checks.map((check) => ({ ...check, clearingStatus: 'CLEARED' as const }));
      const posting = service.mutate({ ...sessionChecks, body: { ...sessionChecks.body, checks: cleared } });
      http.expectOne(api + '/6/deposits').flush(
        JSON.stringify({
          outcome: 'POSTED',
          deposit: { operationId: 'MDS-6-D1', status: 'POSTED' },
          receipt: receipt('BTD-MDS-6-D1', { status: 'DEPOSIT_POSTED', savingsTransactionId: null }),
          session: noCash()
        })
      );
      await posting;
      expect(service.state()).toBe('unconfirmed');
    });

    it('keeps a rejected clearing authorization failed and never retries it', async () => {
      await recover(noCash());
      const cleared = checks.map((check) => ({ ...check, clearingStatus: 'CLEARED' as const }));
      const posting = service.mutate({ ...sessionChecks, body: { ...sessionChecks.body, checks: cleared } });
      http.expectOne(api + '/6/deposits').flush(
        JSON.stringify({
          errors: [{ userMessageGlobalisationCode: 'error.msg.not.authorized', defaultUserMessage: 'Not authorized' }]
        }),
        { status: 403, statusText: 'Forbidden' }
      );
      expect(await posting).toBeNull();
      expect(service.state()).toBe('failed');
      expect(service.error()).toBe('Not authorized');
      expect(service.pending()).toBeNull();
      http.expectNone(api + '/6/deposits');
    });

    it('withholds every check posting while a teller AML decision holds it', async () => {
      await recover(noCash());
      const posting = service.mutate(sessionChecks);
      http
        .expectOne(api + '/6/deposits')
        .flush(
          JSON.stringify({ errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.aml.review_required' }] }),
          { status: 403, statusText: 'Forbidden' }
        );
      await posting;
      expect(service.amlPostingHeld).toBe(true);
      expect(service.canApply('deposits', 'CHECK')).toBe(false);
      expect(await service.mutate(sessionChecks)).toBeNull();
      http.expectNone(api + '/6/deposits');
    });

    it('leaves a rejected check-only deposit failed and ready for correction without a refresh', async () => {
      await recover();
      const posting = service.mutate(standalone);
      http
        .expectOne('/v2/base-teller/deposits')
        .flush(JSON.stringify({ errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.aml.blocked' }] }), {
          status: 403,
          statusText: 'Forbidden'
        });
      expect(await posting).toBeNull();
      expect(service.state()).toBe('failed');
      expect(service.pending()).toBeNull();
      expect(service.stale()).toBe(false);
      expect(service.amlPostingHeld).toBe(true);
      expect(service.canApply('check-deposit')).toBe(false);
      http.expectNone('/v2/base-teller/deposits');
    });

    it('records check-only deposits outside a session and recovers an interrupted one by its receipt', async () => {
      await recover();
      expect(service.canApply('check-deposit')).toBe(true);
      const first = service.mutate(standalone);
      const request = http.expectOne('/v2/base-teller/deposits');
      const body = JSON.parse(request.request.body);
      expect(body).toEqual({
        ...standalone.body,
        funding: {
          ...standalone.body.funding,
          amount: 1500.5,
          checks: [
            { ...checks[0], amount: 1000 },
            { ...checks[1], amount: 500.5 }
          ]
        },
        idempotencyKey: expect.stringMatching(/^[0-9a-f]{32}$/)
      });
      request.flush(JSON.stringify(receipt('BTD-' + body.idempotencyKey)));
      expect(await first).toEqual(expect.objectContaining({ status: 'PENDING_COLLECTION' }));
      expect(service.state()).toBe('pending');
      expect(service.operationReference()).toBe('BTD-' + body.idempotencyKey);

      const second = service.mutate(standalone);
      const interrupted = http.expectOne('/v2/base-teller/deposits');
      const original = interrupted.request.body;
      const key = JSON.parse(original).idempotencyKey;
      const active = waitForGet(api + '/active');
      interrupted.error(new ProgressEvent('error'));
      const read = waitForGet('/v2/base-teller/deposits/BTD-' + key);
      (await active).flush('[]');
      (await read).flush(notFound, { status: 403, statusText: 'Forbidden' });
      expect(await second).toBeNull();
      expect(service.state()).toBe('uncertain');
      expect(service.receiptMissing()).toBe(true);
      expect(service.canApply('check-deposit')).toBe(false);
      expect(service.canResumeRequest).toBe(true);

      const replay = service.resumeRequest();
      const same = http.expectOne('/v2/base-teller/deposits');
      expect(same.request.body).toBe(original);
      same.flush(JSON.stringify(receipt('BTD-' + key, { status: 'COMPLETED', savingsTransactionId: 91 })));
      await replay;
      expect(service.state()).toBe('posted');
      expect(service.pending()).toBeNull();
    });

    it('blocks a replay when the receipt read itself fails', async () => {
      await recover();
      const posting = service.mutate(standalone);
      const request = http.expectOne('/v2/base-teller/deposits');
      const key = JSON.parse(request.request.body).idempotencyKey;
      const active = waitForGet(api + '/active');
      request.error(new ProgressEvent('error'));
      const read = waitForGet('/v2/base-teller/deposits/BTD-' + key);
      (await active).flush('[]');
      (await read).flush('', { status: 500, statusText: 'Server Error' });
      await posting;
      expect(service.state()).toBe('uncertain');
      expect(service.receiptMissing()).toBe(false);
      expect(service.canResumeRequest).toBe(false);
      expect(await service.resumeRequest()).toBeNull();
      http.expectNone('/v2/base-teller/deposits');
    });
  });
});

describe('Cash count precision and catalog eligibility', () => {
  const coin = { id: 3, identifier: 'C50', currencyCode: 'MXN', value: '0.50', denominationType: 'COIN', active: true };
  const note = { ...coin, id: 4, identifier: 'N1000', value: '1000', denominationType: 'BANKNOTE' };

  it('preserves cents, whole currencies, and six decimal places without floating point', () => {
    expect(sessionAmount('0.50', 2)).toBe(50n);
    expect(sessionAmount('9007199254.740993', 6)).toBe(9007199254740993n);
    expect(sessionAmount('10', 0)).toBe(10n);
    expect(sessionAmount('12.345', 2)).toBeNull();
    expect(sessionAmount('-1', 2)).toBeNull();
  });

  it('offers only verified distinct notes and coins in the selected currency', () => {
    const catalog = cashCatalog(
      [
        coin,
        note,
        { ...coin, currencyCode: 'USD' },
        { ...note, active: false }
      ],
      'MXN',
      2
    );
    expect(catalog.map(({ id, units, kind }) => ({ id, units, kind }))).toEqual([
      { id: 'N1000', units: 100000n, kind: 'banknote' },
      { id: 'C50', units: 50n, kind: 'coin' }
    ]);
    expect(() =>
      cashCatalog(
        [
          coin,
          { ...note, identifier: 'c50' }
        ],
        'MXN',
        2
      )
    ).toThrow();
    expect(() => cashCatalog([{ ...coin, value: '0.001' }], 'MXN', 2)).toThrow();
    expect(() => cashCatalog([{ ...coin, denominationType: 'UNKNOWN' }], 'MXN', 2)).toThrow();
  });
});
