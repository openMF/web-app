/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectorRef } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { CashTransferService } from './cash-transfer.service';
import { CashTransfersBetweenTellersComponent } from './cash-transfers-between-tellers.component';
import {
  CashTransferContext,
  CashTransferRecord,
  CashTransferRequest,
  PendingCashTransfer,
  isBalanced,
  isCompletedTransfer
} from './cash-transfer.models';
import { cashTransferGuard } from './cash-transfer.guard';
import { cashTransferError, hasCashTransferError, isRefusal } from './cash-transfer-error';
import { CashTransferSummaryComponent } from './transfer-summary.component';
import en from '../../../../assets/translations/en-US.json';
const source = {
  cashierId: 1,
  staffId: 11,
  cashierName: 'Source',
  tellerId: 4,
  tellerName: 'Teller',
  officeId: 3,
  officeName: 'Office',
  closed: false
};
const destination = { ...source, cashierId: 2, staffId: 12, cashierName: 'Destination' };
const context: CashTransferContext = {
  businessDate: '2026-10-16',
  source,
  destinations: [destination],
  permissions: [
    'READ_BASE_TELLER_CASH_TRANSFER',
    'CREATE_BASE_TELLER_CASH_TRANSFER',
    'REPRINT_BASE_TELLER_CASH_TRANSFER'
  ],
  currencies: [
    {
      currencyCode: 'AAA',
      decimalPlaces: 2,
      denominations: [
        {
          denominationId: 'note',
          denominationType: 'BANKNOTE',
          denominationValue: '0.10',
          currencyCode: 'AAA',
          availableQuantity: 4
        },
        {
          denominationId: 'coin',
          denominationType: 'COIN',
          denominationValue: '0.05',
          currencyCode: 'AAA',
          availableQuantity: 5
        }
      ]
    },
    {
      currencyCode: 'BBB',
      decimalPlaces: 0,
      denominations: [
        {
          denominationId: 'other',
          denominationType: 'BANKNOTE',
          denominationValue: '50',
          currencyCode: 'BBB',
          availableQuantity: 3
        }
      ]
    }
  ]
};
const request: CashTransferRequest = {
  destinationCashierId: 2,
  currencies: [{ currencyCode: 'AAA', denominations: [{ denominationId: 'note', quantity: 1 }] }]
};
const preview: CashTransferRecord = {
  source,
  destination,
  businessDate: context.businessDate,
  operation: 'CASH_TRANSFER_BETWEEN_TELLERS',
  status: 'PREVIEW',
  createdBy: 8,
  createdByUsername: 'teller',
  balanced: true,
  inflowsByCurrency: [{ currencyCode: 'AAA', amount: '0.10' }],
  outflowsByCurrency: [{ currencyCode: 'AAA', amount: '0.10' }],
  currencies: [
    {
      currencyCode: 'AAA',
      decimalPlaces: 2,
      total: '0.10',
      denominations: [
        { denominationId: 'note', denominationType: 'BANKNOTE', denominationValue: '0.10', quantity: 1, amount: '0.10' }
      ]
    }
  ]
};
const completed: CashTransferRecord = {
  ...preview,
  id: 9,
  reference: 'CT-test',
  status: 'COMPLETED',
  completedAt: '2026-10-16T10:00:00Z'
};
beforeEach(() => {
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'test-stable-key' });
});
const auth = { getCredentials: () => ({ userId: 8, permissions: ['ALL_FUNCTIONS'] }) };
/** The body Fineract sends for a broken business rule: the status is 403, the reason is only in the entry. */
const domainRule = (code: string) => ({
  status: 403,
  error: JSON.stringify({
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: code }]
  })
});
const cashierBalance = domainRule('cashier.insufficient.amount.exception');
const notAuthorized = { status: 403, error: { userMessageGlobalisationCode: 'error.msg.not.authorized' } };
describe('cash transfer HTTP and recovery contract', () => {
  let service: CashTransferService;
  let http: HttpTestingController;
  beforeEach(() => {
    [
      sessionStorage,
      localStorage
    ].forEach((store) => {
      const storage = new Map<string, string>();
      (store.getItem as jest.Mock).mockImplementation((key: string) => storage.get(key) ?? null);
      (store.setItem as jest.Mock).mockImplementation((key: string, value: string) => storage.set(key, value));
      (store.removeItem as jest.Mock).mockImplementation((key: string) => storage.delete(key));
    });
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthenticationService, useValue: auth }
      ] });
    service = TestBed.inject(CashTransferService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('loads exact context and preserves decimal tokens', () => {
    service.context().subscribe((value) => expect(value.currencies[0].denominations[0].denominationValue).toBe('0.10'));
    http.expectOne('/v2/base-teller/cash-transfers/context').flush(JSON.stringify(context).replace('"0.10"', '0.10'));
  });
  it('sends quantities only to preview and create', () => {
    service.preview(request).subscribe();
    const pre = http.expectOne('/v2/base-teller/cash-transfers/preview');
    expect(pre.request.body).toEqual(request);
    pre.flush(JSON.stringify(preview));
    const final = { ...request, idempotencyKey: 'stable-key' };
    service.create(final).subscribe();
    const post = http.expectOne('/v2/base-teller/cash-transfers');
    expect(post.request.body).toEqual(final);
    post.flush(JSON.stringify(completed));
  });
  it('retrieves historical details and receipt', () => {
    service.retrieve(9).subscribe();
    http.expectOne('/v2/base-teller/cash-transfers/9').flush(JSON.stringify(completed));
    service.receipt(9).subscribe();
    http.expectOne('/v2/base-teller/cash-transfers/9/receipt').flush(JSON.stringify(completed));
  });
  it('persists a stable request across service reconstruction, scoped by user and server', () => {
    const pending = { request: { ...request, idempotencyKey: 'stable-key' }, preview };
    service.remember(pending);
    expect(TestBed.runInInjectionContext(() => new CashTransferService()).pending).toEqual(pending);
    localStorage.setItem('mifosXServerURL', 'another-server');
    expect(service.pending).toBeUndefined();
    localStorage.removeItem('mifosXServerURL');
    expect(service.pending).toEqual(pending);
    service.clearPending();
    expect(service.pending).toBeUndefined();
  });
  it('returns undefined when saved pending transfer JSON is malformed', () => {
    service.remember({ request: { ...request, idempotencyKey: 'bad-json-key' }, preview });
    const [key] = (sessionStorage.setItem as jest.Mock).mock.calls.at(-1);
    sessionStorage.setItem(key, '{not-valid-json');
    expect(service.pending).toBeUndefined();
  });
});
describe('cash transfer workflow', () => {
  let component: CashTransfersBetweenTellersComponent;
  let service: {
    context: jest.Mock;
    preview: jest.Mock;
    create: jest.Mock;
    remember: jest.Mock;
    clearPending: jest.Mock;
    retrieve: jest.Mock;
    receipt: jest.Mock;
    pending?: PendingCashTransfer;
  };
  beforeEach(() => {
    service = {
      context: jest.fn(() => of(JSON.parse(JSON.stringify(context)) as CashTransferContext)),
      preview: jest.fn(() => of(preview)),
      create: jest.fn(() => of(completed)),
      remember: jest.fn(),
      clearPending: jest.fn(),
      retrieve: jest.fn(() => of(completed)),
      receipt: jest.fn(() => of(completed))
    };
    TestBed.configureTestingModule({ providers: [
        FormBuilder,
        provideRouter([]),
        { provide: CashTransferService, useValue: service },
        { provide: AuthenticationService, useValue: auth },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(new Map()), snapshot: { queryParamMap: new Map() } } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } }
      ] });
    component = TestBed.runInInjectionContext(() => new CashTransfersBetweenTellersComponent());
    component.ngOnInit();
  });
  function select() {
    component.form.controls.destinationCashierId.setValue(2);
    component.rows[0].quantities.at(0).setValue(1);
  }
  it('loads source identity, eligible destinations, denominations, and currencies', () => {
    expect(component.context?.source).toEqual(source);
    expect(component.destinations).toEqual([destination]);
    expect(component.rows.map((r) => r.currencyCode)).toEqual([
      'AAA',
      'BBB'
    ]);
    expect(component.rows[0].denominations[1].denominationType).toBe('COIN');
  });
  it('blocks no destination, self transfer and forged destinations', () => {
    component.rows[0].quantities.at(0).setValue(1);
    for (const value of [
      null,
      1,
      999
    ]) {
      component.form.controls.destinationCashierId.setValue(value);
      expect(component.canContinue).toBe(false);
    }
  });
  it('excludes closed, same-staff, self and other-office destinations', () => {
    component.context!.destinations.push(
      source,
      { ...destination, closed: true },
      { ...destination, staffId: source.staffId },
      { ...destination, officeId: 999 }
    );
    expect(component.destinations).toEqual([destination]);
  });
  it.each([
    -1,
    0.5,
    5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1
  ])('blocks invalid or unavailable quantity %s', (q) => {
    select();
    component.rows[0].quantities.at(0).setValue(q);
    component.continue();
    expect(component.canContinue).toBe(false);
    expect(service.preview).not.toHaveBeenCalled();
  });
  it('rejects malformed and empty quantities', () => {
    select();
    component.rows[0].quantities.at(0).setValue('x' as never);
    expect(component.form.invalid).toBe(true);
    component.rows[0].quantities.at(0).setValue(null as never);
    expect(component.form.invalid).toBe(true);
  });
  it('blocks an empty cash selection', () => {
    component.form.controls.destinationCashierId.setValue(2);
    expect(component.canContinue).toBe(false);
  });
  it('calculates exact bills, coins, line and currency totals', () => {
    select();
    component.rows[0].quantities.at(0).setValue(3);
    component.rows[0].quantities.at(1).setValue(2);
    component.rows[1].quantities.at(0).setValue(1);
    expect(component.amount(component.rows[0], 0)).toBe('0.30');
    expect(component.total(component.rows[0], 'BILL')).toBe('0.30');
    expect(component.total(component.rows[0], 'COIN')).toBe('0.10');
    expect(component.total(component.rows[0])).toBe('0.40');
    expect(component.total(component.rows[1])).toBe('50');
  });
  it('previews exact selection without monetary totals or source IDs', () => {
    select();
    component.continue();
    expect(service.preview).toHaveBeenCalledWith(request);
    expect(component.preview).toBe(preview);
    expect(component.step).toBe(2);
    expect(component.rows[0].denominations[0].availableQuantity).toBe(4);
  });
  it('blocks double preview while pending', () => {
    select();
    service.preview.mockReturnValue(new Subject());
    component.continue();
    component.continue();
    expect(service.preview).toHaveBeenCalledTimes(1);
  });
  it('invalidates preview when destination or denomination quantity changes', () => {
    select();
    component.continue();
    component.form.controls.destinationCashierId.setValue(999);
    expect(component.preview).toBeUndefined();
    expect(component.canConfirm).toBe(false);
    component.form.controls.destinationCashierId.setValue(2);
    component.continue();
    component.rows[0].quantities.at(0).setValue(2);
    expect(component.preview).toBeUndefined();
  });
  it('requires a balanced server preview', () => {
    select();
    service.preview.mockReturnValue(of({ ...preview, balanced: false }));
    component.continue();
    component.confirm();
    expect(component.error).toBe('cashTellerTransfer.unbalanced');
    expect(service.create).not.toHaveBeenCalled();
  });
  it('does not confirm before preview', () => {
    select();
    component.confirm();
    expect(service.create).not.toHaveBeenCalled();
  });
  it('prevents double confirmation and refreshes inventory after authoritative completion', () => {
    select();
    component.continue();
    const response = new Subject<CashTransferRecord>();
    service.create.mockReturnValue(response);
    component.confirm();
    component.confirm();
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.remember).toHaveBeenCalled();
    response.next(completed);
    response.complete();
    expect(component.result).toBe(completed);
    expect(component.step).toBe(3);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(service.clearPending).toHaveBeenCalled();
  });
  it('preserves request/key after timeout and retries unchanged without another preview', () => {
    select();
    component.continue();
    service.create.mockReturnValue(throwError(() => ({ status: 0 })));
    component.confirm();
    const original = service.create.mock.calls[0][0];
    component.cancel();
    component.back();
    expect(component.pending?.request).toEqual(original);
    expect(component.error).toBe('cashTellerTransfer.uncertain');
    service.create.mockReturnValue(of(completed));
    component.confirm();
    expect(service.create.mock.calls[1][0]).toBe(original);
    expect(service.preview).toHaveBeenCalledTimes(1);
  });
  it('resumes recovery before loading potentially closed assignments', () => {
    service.pending = { request: { ...request, idempotencyKey: 'saved-key' }, preview };
    component.ngOnInit();
    expect(component.step).toBe(2);
    expect(component.canConfirm).toBe(true);
  });
  it('retains recovery on server failure', () => {
    select();
    component.continue();
    service.create.mockReturnValue(throwError(() => ({ status: 503 })));
    component.confirm();
    expect(component.pending).toBeDefined();
    expect(service.clearPending).not.toHaveBeenCalled();
  });

  it.each([
    403,
    409
  ])('resolves a namespaced idempotency conflict (%s) and requires a new preview', (status) => {
    select();
    component.continue();
    service.create.mockReturnValue(
      throwError(() => ({
        status,
        error: JSON.stringify({
          errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.idempotency.conflict' }]
        })
      }))
    );
    component.confirm();
    expect(component.error).toBe('cashTellerTransfer.duplicate');
    expect(component.pending).toBeUndefined();
    expect(component.preview).toBeUndefined();
    expect(service.clearPending).toHaveBeenCalledTimes(1);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(component.form.enabled).toBe(true);
    expect(component.canConfirm).toBe(false);
    component.confirm();
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it.each([
    0,
    408,
    429,
    500,
    503
  ])('keeps the original request/key for an uncertain HTTP outcome %s', (status) => {
    select();
    component.continue();
    service.create.mockReturnValue(
      throwError(() => ({ status, error: { userMessageGlobalisationCode: 'error.msg.other.idempotency.conflict' } }))
    );
    component.confirm();
    const saved = component.pending;
    component.recoveryReviewed.setValue(true);
    component.discardPending();
    expect(component.pending).toBe(saved);
    expect(service.clearPending).not.toHaveBeenCalled();
    component.confirm();
    expect(service.create.mock.calls[1][0]).toBe(service.create.mock.calls[0][0]);
  });
  it.each([
    undefined,
    'error.msg.other.idempotency.conflict',
    'error.msg.base.teller.cash.transfer.inventory.insufficient',
    'error.msg.base.teller.cash.transfer.idempotency.conflict.extra'
  ])('requires persisted review and acknowledged discard for an unresolved 409 (%s)', (code) => {
    select();
    component.continue();
    component.recoveryReviewed.setValue(true);
    service.create.mockReturnValue(throwError(() => ({ status: 409, error: { userMessageGlobalisationCode: code } })));
    component.confirm();
    const submittedRequest = service.create.mock.calls[0][0];
    expect(component.pending?.request).toBe(submittedRequest);
    expect(component.pending?.request.idempotencyKey).toBe('test-stable-key');
    expect(component.pending?.requiresReview).toBe(true);
    expect(service.remember).toHaveBeenLastCalledWith(component.pending);
    expect(component.recoveryReviewed.value).toBe(false);
    expect(component.canConfirm).toBe(false);
    component.confirm();
    component.cancel();
    component.back();
    component.reload();
    component.discardPending();
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.context).toHaveBeenCalledTimes(1);
    expect(service.clearPending).not.toHaveBeenCalled();
    expect(component.pending?.request).toBe(submittedRequest);
    component.recoveryReviewed.setValue(true);
    component.discardPending();
    expect(service.clearPending).toHaveBeenCalledTimes(1);
    expect(component.pending).toBeUndefined();
    expect(component.preview).toBeUndefined();
    expect(component.step).toBe(0);
    expect(component.form.enabled).toBe(true);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it.each([
    'FAILED',
    'PROCESSING',
    'PREVIEW'
  ])('offers persisted review and confirmed discard for unexpected create status %s', (status) => {
    select();
    component.continue();
    service.create.mockReturnValue(of({ ...completed, status }));
    component.confirm();
    expect(component.result).toBeUndefined();
    expect(component.pending?.requiresReview).toBe(true);
    expect(service.remember).toHaveBeenLastCalledWith(expect.objectContaining({ requiresReview: true }));
    const key = component.pending?.request.idempotencyKey;
    component.confirm();
    expect(service.create).toHaveBeenCalledTimes(1);
    component.discardPending();
    expect(component.pending?.request.idempotencyKey).toBe(key);
    expect(service.clearPending).not.toHaveBeenCalled();
    component.recoveryReviewed.setValue(true);
    component.discardPending();
    expect(component.pending).toBeUndefined();
    expect(component.preview).toBeUndefined();
    expect(service.clearPending).toHaveBeenCalledTimes(1);
    expect(component.step).toBe(0);
    expect(component.canConfirm).toBe(false);
    expect(service.context).toHaveBeenCalledTimes(2);
  });
  it('does not accept a malformed COMPLETED create response', () => {
    select();
    component.continue();
    service.create.mockReturnValue(of({ ...completed, inflowsByCurrency: [] }));
    component.confirm();
    expect(component.result).toBeUndefined();
    expect(component.pending?.requiresReview).toBe(true);
    expect(service.clearPending).not.toHaveBeenCalled();
  });
  it('restores review-required recovery with acknowledgement reset', () => {
    service.pending = { request: { ...request, idempotencyKey: 'saved-review-key' }, preview, requiresReview: true };
    component.ngOnInit();
    expect(component.pending?.requiresReview).toBe(true);
    expect(component.recoveryReviewed.value).toBe(false);
    expect(component.canConfirm).toBe(false);
    component.confirm();
    expect(service.create).not.toHaveBeenCalled();
  });
  it('does not lose recovery state when confirmed discard cannot clear storage', () => {
    select();
    component.continue();
    service.create.mockReturnValue(of({ ...completed, status: 'FAILED' }));
    component.confirm();
    service.clearPending.mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    component.recoveryReviewed.setValue(true);
    component.discardPending();
    expect(component.pending?.requiresReview).toBe(true);
    expect(component.error).toBe('cashTellerTransfer.storage');
  });
  it('clears preview and refreshes after definitive validation rejection', () => {
    select();
    component.continue();
    service.create.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: {
          errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.inventory.insufficient' }]
        }
      }))
    );
    component.confirm();
    expect(component.preview).toBeUndefined();
    expect(component.pending).toBeUndefined();
    expect(component.error).toBe('cashTellerTransfer.insufficient');
    expect(service.context).toHaveBeenCalledTimes(2);
  });
  it('does not submit if recovery storage fails', () => {
    select();
    component.continue();
    service.remember.mockImplementation(() => {
      throw new Error();
    });
    component.confirm();
    expect(service.create).not.toHaveBeenCalled();
    expect(component.error).toBe('cashTellerTransfer.storage');
  });
  it('shows safe context and preview errors', () => {
    service.context.mockReturnValue(throwError(() => ({ status: 500, error: '<SQL stack>' })));
    component.reload();
    expect(component.inventoryError).toBe('cashTellerTransfer.unavailable');
    expect(component.context).toBeUndefined();
  });
  it('fetches persisted receipt for every print and reprint', fakeAsync(() => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    component.result = completed;
    component.printReceipt();
    tick();
    component.printReceipt();
    tick();
    expect(service.receipt).toHaveBeenCalledTimes(2);
    expect(component.receipt).toBe(completed);
    expect(print).toHaveBeenCalledTimes(2);
    print.mockRestore();
  }));

  const invalidRecords: [
    string,
    (record: CashTransferRecord) => void
  ][] = [
    [
      'missing inflow leg',
      (record) => {
        record.inflowsByCurrency = [];
      }
    ],
    [
      'malformed denomination value',
      (record) => {
        record.currencies[0].denominations[0].denominationValue = 'invalid';
      }
    ],
    [
      'mismatched identifier',
      (record) => {
        record.id = 10;
      }
    ],
    [
      'invalid completion timestamp',
      (record) => {
        record.completedAt = 'not-a-date';
      }
    ],
    [
      'non-completed status',
      (record) => {
        record.status = 'PROCESSING';
      }
    ]
  ];
  it.each(invalidRecords)('rejects retrieved history with %s before rendering', (_label, change) => {
    const invalid = JSON.parse(JSON.stringify(completed)) as CashTransferRecord;
    change(invalid);
    service.retrieve.mockReturnValue(of(invalid));
    const route = TestBed.inject(ActivatedRoute) as unknown as { queryParamMap: Observable<Map<string, string>> };
    route.queryParamMap = of(
      new Map([[
          'transferId',
          '9'
        ]])
    );
    component.ngOnInit();
    expect(component.result).toBeUndefined();
    expect(component.step).not.toBe(3);
    expect(component.error).toBe('cashTellerTransfer.unavailable');
  });
  it.each(invalidRecords)(
    'rejects receipt with %s without printing stale data',
    fakeAsync((_label: string, change: (record: CashTransferRecord) => void) => {
      const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
      const invalid = JSON.parse(JSON.stringify(completed)) as CashTransferRecord;
      change(invalid);
      component.result = completed;
      component.receipt = completed;
      service.receipt.mockReturnValue(of(invalid));
      component.printReceipt();
      tick();
      expect(component.receipt).toBeUndefined();
      expect(component.error).toBe('cashTellerTransfer.unavailable');
      expect(print).not.toHaveBeenCalled();
      print.mockRestore();
    })
  );
  it('reloads historical details when the transfer query parameter changes on the same route', () => {
    const parameters = new BehaviorSubject(new Map<string, string>());
    const route = TestBed.inject(ActivatedRoute) as unknown as { queryParamMap: typeof parameters };
    route.queryParamMap = parameters;
    component.ngOnInit();
    component.receipt = completed;
    parameters.next(
      new Map([[
          'transferId',
          '9'
        ]])
    );
    expect(service.retrieve).toHaveBeenCalledWith(9);
    expect(component.result).toBe(completed);
    expect(component.receipt).toBeUndefined();
    expect(component.context).toBeUndefined();
  });
  it('explains that the current business date needs an open funded source assignment', () => {
    select();
    component.continue();
    service.context.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: JSON.stringify({
          errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.source.assignment' }]
        })
      }))
    );
    component.reload();
    expect(component.context).toBeUndefined();
    expect(component.rows).toEqual([]);
    expect(component.preview).toBeUndefined();
    expect(component.inventoryError).toBe('cashTellerTransfer.sourceAssignmentRequired');
    expect(component.canOpenSourceDrawer).toBe(true);
    expect(component.canContinue).toBe(false);
    expect(service.create).not.toHaveBeenCalled();
  });
  it('treats a missing staff link as its own setup state that opening a drawer cannot resolve', () => {
    service.context.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: { userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.source.forbidden' }
      }))
    );
    component.reload();
    expect(component.inventoryError).toBe('cashTellerTransfer.staffAssignmentRequired');
    expect(component.sourceSetup).toBe('staff');
    expect(component.setupPanel.title).toBe('cashTellerTransfer.staffSetupTitle');
    expect(component.canOpenSourceDrawer).toBe(false);
    expect(component.canViewSourceDrawer).toBe(false);
    expect(component.setupLinks.map((link) => link.route)).toEqual([
      '/appusers',
      '/organization/tellers'
    ]);
    expect(component.canContinue).toBe(false);
  });
  it('refreshes into the normal workflow once configuration is corrected, without a financial write', () => {
    select();
    component.continue();
    const assignment = {
      status: 403,
      error: { errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.source.assignment' }] }
    };
    service.create.mockReturnValue(throwError(() => assignment));
    service.context.mockReturnValue(throwError(() => assignment));
    component.confirm();
    expect(component.pending).toBeUndefined();
    expect(component.error).toBe('cashTellerTransfer.sourceAssignmentRequired');
    expect(component.sourceSetup).toBe('drawer');
    service.context.mockReturnValue(of(JSON.parse(JSON.stringify(context)) as CashTransferContext));
    component.refresh();
    expect(component.error).toBe('');
    expect(component.inventoryError).toBe('');
    expect(component.sourceSetup).toBeUndefined();
    expect(component.context?.source).toEqual(source);
    expect(component.destinations.map((d) => d.cashierId)).toEqual([2]);
    expect(component.form.controls.destinationCashierId.value).toBeNull();
    expect(component.rows.flatMap((row) => row.quantities.value)).toEqual([
      0,
      0,
      0
    ]);
    expect(component.preview).toBeUndefined();
    expect(component.canContinue).toBe(false);
    select();
    expect(component.canContinue).toBe(true);
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it('keeps a pending transfer instead of refreshing over it', () => {
    service.pending = { request: { ...request, idempotencyKey: 'saved-key' }, preview };
    component.ngOnInit();
    service.context.mockClear();
    component.error = 'cashTellerTransfer.uncertain';
    component.refresh();
    expect(service.context).not.toHaveBeenCalled();
    expect(component.pending?.request.idempotencyKey).toBe('saved-key');
    expect(component.error).toBe('cashTellerTransfer.uncertain');
  });
  it('keeps the selection and checks it against a fresh inventory when the server refuses the transfer', () => {
    select();
    component.continue();
    service.create.mockReturnValue(throwError(() => cashierBalance));
    component.confirm();
    expect(component.error).toBe('cashTellerTransfer.cashierBalance');
    expect(component.notTransferred).toBe(true);
    expect(component.pending).toBeUndefined();
    expect(service.clearPending).toHaveBeenCalledTimes(1);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(component.step).toBe(1);
    expect(component.destination?.cashierId).toBe(2);
    expect(component.rows[0].quantities.value).toEqual([
      1,
      0
    ]);
    expect(component.shortages).toEqual([]);
    // Nothing is sent again without a new preview, and the next transfer gets its own key.
    expect(component.canConfirm).toBe(false);
    Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'second-key' });
    service.create.mockReturnValue(of(completed));
    component.continue();
    expect(component.error).toBe('');
    expect(component.notTransferred).toBe(false);
    component.confirm();
    expect(service.create.mock.calls.map(([sent]) => sent.idempotencyKey)).toEqual([
      'test-stable-key',
      'second-key'
    ]);
    expect(component.step).toBe(3);
  });
  it('keeps the selection when the preview is refused and leaves the step when it is not answered', () => {
    select();
    service.preview.mockReturnValue(
      throwError(() => domainRule('error.msg.base.teller.cash.transfer.inventory.insufficient'))
    );
    component.continue();
    expect(component.error).toBe('cashTellerTransfer.insufficient');
    expect(component.notTransferred).toBe(true);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(component.rows[0].quantities.at(0).value).toBe(1);
    service.preview.mockReturnValue(throwError(() => ({ status: 0 })));
    component.continue();
    expect(component.error).toBe('cashTellerTransfer.unavailable');
    expect(component.notTransferred).toBe(false);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(component.step).toBe(1);
    expect(component.rows[0].quantities.at(0).value).toBe(1);
  });
  it('names every selected denomination and destination that the refreshed inventory no longer supports', () => {
    select();
    component.rows[0].quantities.at(0).setValue(3);
    component.rows[0].quantities.at(1).setValue(2);
    component.rows[1].quantities.at(0).setValue(1);
    component.continue();
    const changed = JSON.parse(JSON.stringify(context)) as CashTransferContext;
    changed.destinations = [];
    changed.currencies[0].denominations[0].availableQuantity = 1;
    changed.currencies[1].denominations = [];
    service.context.mockReturnValue(of(changed));
    service.create.mockReturnValue(
      throwError(() => domainRule('error.msg.base.teller.cash.transfer.inventory.insufficient'))
    );
    component.confirm();
    expect(
      component.shortages.map((line) => [
        line.denominationId,
        line.quantity,
        line.availableQuantity
      ])
    ).toEqual([
      [
        'note',
        3,
        1
      ],
      [
        'other',
        1,
        0
      ]
    ]);
    expect(component.rows[0].quantities.value).toEqual([
      3,
      2
    ]);
    expect(component.rows[0].quantities.at(0).hasError('max')).toBe(true);
    expect(component.rows[0].quantities.at(0).touched).toBe(true);
    expect(component.form.controls.destinationCashierId.value).toBeNull();
    expect(component.form.controls.destinationCashierId.touched).toBe(true);
    expect(component.canContinue).toBe(false);
    component.rows[0].quantities.at(0).setValue(1);
    expect(component.shortages).toEqual([]);
  });
  it.each([
    [
      'drawer',
      { source: { ...source, cashierId: 7 } }
    ],
    [
      'business day',
      { businessDate: '2026-10-17' }
    ]
  ])('does not carry a refused selection over to another %s', (_label, change) => {
    select();
    component.continue();
    service.context.mockReturnValue(of({ ...JSON.parse(JSON.stringify(context)), ...change } as CashTransferContext));
    service.create.mockReturnValue(throwError(() => cashierBalance));
    component.confirm();
    expect(component.form.controls.destinationCashierId.value).toBeNull();
    expect(component.rows[0].quantities.value).toEqual([
      0,
      0
    ]);
  });
  it('restores the selection after the inventory failed to reload once', () => {
    select();
    component.continue();
    service.create.mockReturnValue(throwError(() => cashierBalance));
    service.context.mockReturnValue(throwError(() => ({ status: 503 })));
    component.confirm();
    expect(component.context).toBeUndefined();
    service.context.mockReturnValue(of(JSON.parse(JSON.stringify(context)) as CashTransferContext));
    component.refresh();
    expect(component.destination?.cashierId).toBe(2);
    expect(component.rows[0].quantities.at(0).value).toBe(1);
  });
  it.each([
    [
      'a missing permission',
      notAuthorized
    ],
    [
      'the cashier balance',
      cashierBalance
    ],
    [
      'a closed drawer',
      domainRule('error.msg.base.teller.cash.transfer.source.assignment')
    ],
    [
      'a reused key',
      domainRule('error.msg.base.teller.cash.transfer.idempotency.conflict')
    ]
  ])('keeps a request whose first attempt was not answered when a retry is refused for %s', (_label, refusal) => {
    select();
    component.continue();
    service.create.mockReturnValue(throwError(() => ({ status: 504 })));
    component.confirm();
    const sent = component.pending!.request;
    service.create.mockReturnValue(throwError(() => refusal));
    component.confirm();
    expect(service.clearPending).not.toHaveBeenCalled();
    expect(service.context).toHaveBeenCalledTimes(1);
    expect(component.notTransferred).toBe(false);
    expect(component.error).toBe(cashTransferError(refusal));
    expect(component.pending).toEqual({ request: sent, preview, requiresReview: true, uncertain: true });
    expect(service.remember).toHaveBeenLastCalledWith(component.pending);
    component.discardPending();
    component.cancel();
    expect(component.pending?.request).toBe(sent);
    // The first attempt had been recorded: the same request retrieves that transfer.
    service.create.mockReturnValue(of(completed));
    component.confirm();
    expect(service.create.mock.calls.map(([request]) => request)).toEqual([
      sent,
      sent,
      sent
    ]);
    expect(component.result).toBe(completed);
    expect(component.pending).toBeUndefined();
  });
  it('treats an unreadable answer as unknown instead of refused', () => {
    select();
    component.continue();
    service.create.mockReturnValue(throwError(() => new SyntaxError('Unexpected end of JSON input')));
    component.confirm();
    expect(component.error).toBe('cashTellerTransfer.uncertain');
    expect(component.pending?.uncertain).toBe(true);
    expect(service.clearPending).not.toHaveBeenCalled();
  });
  it('offers review instead of a dead end when the user may no longer transfer after an unanswered attempt', () => {
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ userId: 8, permissions: ['READ_BASE_TELLER_CASH_TRANSFER'] });
    try {
      service.pending = { request: { ...request, idempotencyKey: 'saved-key' }, preview };
      component.context = undefined;
      component.ngOnInit();
      expect(component.pending?.requiresReview).toBe(true);
      expect(component.canConfirm).toBe(false);
    } finally {
      jest.restoreAllMocks();
    }
  });
  it.each([
    [
      ['CREATE_BASE_TELLER_CASH_TRANSFER'],
      false
    ],
    [
      ['READ_BASE_TELLER_CASH_TRANSFER'],
      true
    ]
  ])('follows the grants the server reports, not those stored at login (%o)', (stored, granted) => {
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ userId: 8, permissions: stored as string[] });
    try {
      const reported = JSON.parse(JSON.stringify(context)) as CashTransferContext;
      if (!granted) reported.permissions = ['READ_BASE_TELLER_CASH_TRANSFER'];
      service.context.mockReturnValue(of(reported));
      component.reload();
      select();
      expect(component.hasPermission('CREATE')).toBe(granted);
      expect(component.canContinue).toBe(granted);
    } finally {
      jest.restoreAllMocks();
    }
  });
  it('rejects unsafe inventory precision', () => {
    const invalid = JSON.parse(JSON.stringify(context)) as CashTransferContext;
    invalid.currencies[0].denominations[0].availableQuantity = Number.MAX_SAFE_INTEGER + 1;
    service.context.mockReturnValue(of(invalid));
    component.reload();
    expect(component.rows).toEqual([]);
    expect(component.canContinue).toBe(false);
  });
});
describe('cash transfer balance verification and safe error mapping', () => {
  it('distinguishes a missing staff link from a closed, unfunded, or ambiguous assignment', () => {
    expect(
      cashTransferError({
        status: 403,
        error: { userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.source.forbidden' }
      })
    ).toBe('cashTellerTransfer.staffAssignmentRequired');
    expect(
      cashTransferError({
        status: 403,
        error: { errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.source.assignment' }] }
      })
    ).toBe('cashTellerTransfer.sourceAssignmentRequired');
  });

  it.each([
    [
      'error.msg.resource.not.found',
      404
    ],
    [
      'error.msg.other.source.assignment',
      404
    ],
    [
      'error.msg.request.invalid',
      400
    ],
    [
      'error.msg.loan.amount.invalid',
      400
    ],
    [
      'error.msg.other.destination.invalid',
      400
    ],
    [
      'wrapped.error.msg.base.teller.cash.transfer.source.assignment',
      404
    ]
  ])('does not mistake generic code %s for a transfer error', (code, status) => {
    for (const error of [
      { userMessageGlobalisationCode: code },
      { errors: [{ userMessageGlobalisationCode: code }] }
    ]) {
      expect(cashTransferError({ status: status as number, error })).toBe('cashTellerTransfer.unavailable');
      expect(cashTransferError({ status: status as number, error: JSON.stringify(error) })).toBe(
        'cashTellerTransfer.unavailable'
      );
    }
  });
  it('requires the exact namespaced conflict code when resolving a 409', () => {
    expect(
      hasCashTransferError(
        { error: { userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.idempotency.conflict' } },
        'idempotency.conflict'
      )
    ).toBe(true);
    expect(
      hasCashTransferError(
        { error: { userMessageGlobalisationCode: 'error.msg.other.idempotency.conflict' } },
        'idempotency.conflict'
      )
    ).toBe(false);
    expect(
      hasCashTransferError(
        { error: { userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.idempotency.conflict.extra' } },
        'idempotency.conflict'
      )
    ).toBe(false);
  });
  it.each([
    'invalid',
    '-0.10',
    '0',
    '0.001'
  ])('rejects unsafe denomination value %s even when legs and line totals balance', (value) => {
    const invalid = JSON.parse(JSON.stringify(completed)) as CashTransferRecord;
    invalid.currencies[0].denominations[0].denominationValue = value;
    expect(isBalanced(invalid)).toBe(false);
    expect(isCompletedTransfer(invalid, 9)).toBe(false);
  });
  it('checks denomination multiplication and safe whole quantities', () => {
    const invalid = JSON.parse(JSON.stringify(completed)) as CashTransferRecord;
    invalid.currencies[0].denominations[0].denominationValue = '0.07';
    expect(isBalanced(invalid)).toBe(false);
    invalid.currencies[0].denominations[0].denominationValue = '0.10';
    invalid.currencies[0].denominations[0].quantity = 1.5;
    expect(isBalanced(invalid)).toBe(false);
    expect(isBalanced(null)).toBe(false);
    expect(isBalanced(undefined)).toBe(false);
    expect(isBalanced({ ...preview, source: undefined as never })).toBe(false);
  });
  it('accepts matching exact inflows and outflows', () => expect(isBalanced(preview)).toBe(true));
  it('rejects mismatched legs and missing currency legs', () => {
    expect(isBalanced({ ...preview, inflowsByCurrency: [] })).toBe(false);
    expect(isBalanced({ ...preview, outflowsByCurrency: [{ currencyCode: 'AAA', amount: '0.11' }] })).toBe(false);
  });
  it.each([
    'source.assignment',
    'destination.invalid',
    'inventory.insufficient',
    'idempotency.conflict',
    'quantity.invalid',
    'currency.unsupported'
  ])('maps structured text errors %s safely', (code) => {
    const key = cashTransferError({
      status: 403,
      error: JSON.stringify({
        errors: [
          {
            userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.' + code,
            defaultUserMessage: 'SQL SECRET'
          }
        ]
      })
    });
    expect(key.startsWith('cashTellerTransfer.')).toBe(true);
    expect(key).not.toContain('SECRET');
  });
});
describe('cash transfer refusals', () => {
  it.each([
    [
      'error.msg.not.authorized',
      'forbidden'
    ],
    [
      'cashier.insufficient.amount.exception',
      'cashierBalance'
    ],
    [
      'error.msg.base.teller.cash.exchange.inventory.unknown',
      'unknownInventory'
    ],
    [
      'error.msg.base.teller.cash.exchange.multi.deposit.session.active',
      'depositSession'
    ],
    [
      'error.msg.base.teller.cash.exchange.drawer.closed',
      'stale'
    ],
    [
      'error.msg.base.teller.cash.transfer.movement.incomplete',
      'refused'
    ],
    [
      'error.msg.something.new',
      'refused'
    ]
  ])('reports %s as %s and calls only a missing grant a permission problem', (code, key) => {
    expect(cashTransferError(domainRule(code))).toBe('cashTellerTransfer.' + key);
    expect(cashTransferError({ status: 403, error: { userMessageGlobalisationCode: code } })).toBe(
      'cashTellerTransfer.' + key
    );
  });
  it('reports a disabled branch and an unknown transfer with their existing messages', () => {
    expect(cashTransferError(domainRule('error.msg.office.disabled'))).toBe('branch.disabled');
    expect(cashTransferError(domainRule('error.msg.base.teller.cash.transfer.not.found'))).toBe(
      'transactionHistory.errors.receiptNotFound'
    );
    expect(cashTransferError({ status: 403 })).toBe('cashTellerTransfer.refused');
  });
  it('separates refusals from outcomes that are unknown', () => {
    expect(
      [
        400,
        401,
        403,
        404,
        422
      ].every(isRefusal)
    ).toBe(true);
    expect(
      [
        0,
        200,
        408,
        429,
        500,
        502,
        503,
        504,
        undefined as never
      ].some(isRefusal)
    ).toBe(false);
  });
});
describe('cash transfer route authorization', () => {
  it.each([
    ['READ_BASE_TELLER_CASH_TRANSFER'],
    ['ALL_FUNCTIONS'],
    ['ALL_FUNCTIONS_READ']
  ])('allows backend read grants %s', (permission) => {
    TestBed.configureTestingModule({ providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [permission] }) } },
        provideRouter([])
      ] });
    expect(TestBed.runInInjectionContext(() => cashTransferGuard({} as never, {} as never))).toBe(true);
  });
  it('denies direct navigation even when legacy RBAC is disabled', () => {
    const original = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = false;
    try {
      TestBed.configureTestingModule({ providers: [
          { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['READ_TELLER'] }) } },
          provideRouter([])
        ] });
      expect(TestBed.runInInjectionContext(() => cashTransferGuard({} as never, {} as never))).not.toBe(true);
    } finally {
      environment.productionModeEnableRBAC = original;
    }
  });
});
describe('cash transfer rendered workflow', () => {
  it.each([
    'saved recovery',
    'unresolved 409'
  ])('renders acknowledgement before discarding %s', async (scenario) => {
    const service = {
      context: () => of(context),
      pending: {
        request: { ...request, idempotencyKey: 'review-key' },
        preview,
        requiresReview: scenario === 'saved recovery'
      },
      create: jest.fn(() => throwError(() => ({ status: 409 }))),
      remember: jest.fn(),
      clearPending: jest.fn()
    };
    await TestBed.configureTestingModule({ imports: [
        CashTransfersBetweenTellersComponent,
        TranslateModule.forRoot()
      ], providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CashTransferService, useValue: service },
        { provide: AuthenticationService, useValue: auth }
      ] }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', en);
    translate.use('en-US');
    const fixture = TestBed.createComponent(CashTransfersBetweenTellersComponent);
    fixture.detectChanges();
    if (scenario === 'unresolved 409') {
      fixture.componentInstance.confirm();
      fixture.detectChanges();
      expect(service.create).toHaveBeenCalledTimes(1);
      expect(service.remember).toHaveBeenLastCalledWith(expect.objectContaining({ requiresReview: true }));
    }
    const page: HTMLElement = fixture.nativeElement;
    const discard = Array.from(page.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Discard and start over'
    )!;
    expect(discard.disabled).toBe(true);
    expect(page.textContent).toContain('does not undo a transfer');
    expect(page.textContent).not.toContain('cashTellerTransfer.');
    expect(Array.from(page.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Retry')).toBe(
      false
    );
    fixture.componentInstance.recoveryReviewed.setValue(true);
    fixture.detectChanges();
    expect(discard.disabled).toBe(false);
    discard.click();
    fixture.detectChanges();
    expect(service.clearPending).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.pending).toBeUndefined();
  });

  const sourceError = (code: 'source.forbidden' | 'source.assignment') =>
    throwError(() => ({
      status: 403,
      error: { errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.' + code }] }
    }));
  /** Renders the screen; each Refresh consumes the next context response and the last one is repeated. */
  async function renderSetup(permissions: string[], ...responses: Observable<CashTransferContext>[]) {
    const service = {
      context: jest.fn(() => (responses.length > 1 ? responses.shift()! : responses[0])),
      pending: undefined as undefined
    };
    await TestBed.configureTestingModule({ imports: [
        CashTransfersBetweenTellersComponent,
        TranslateModule.forRoot()
      ], providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CashTransferService, useValue: service },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ] }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', en);
    translate.use('en-US');
    const fixture = TestBed.createComponent(CashTransfersBetweenTellersComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const links = () =>
      Array.from(page.querySelectorAll('.setup-actions a')).map(
        (link) => `${link.querySelector('.mdc-button__label')?.textContent?.trim()} → ${link.getAttribute('href')}`
      );
    const refresh = () => {
      Array.from(page.querySelectorAll('button'))
        .find((button) => button.textContent?.includes('Refresh Inventory'))!
        .click();
      fixture.detectChanges();
    };
    return { service, fixture, page, links, refresh };
  }
  const opening = '/organization/base-teller/cash-allocations';
  const users = 'Users → /appusers';
  const tellers = 'Teller / Cashier Management → /organization/tellers';
  const open = 'Open Cash Drawer → ' + opening;
  const view = 'View Cash Drawer Opening → ' + opening;
  const teller = [
    'READ_BASE_TELLER_CASH_TRANSFER',
    'CREATE_BASE_TELLER_CASH_TRANSFER',
    'READ_BASE_TELLER_CASH_ALLOCATION',
    'CREATE_BASE_TELLER_CASH_ALLOCATION'
  ];
  // The context endpoint requires READ_BASE_TELLER_CASH_TRANSFER exactly, so a read-only role reaches setup with it.
  const readOnly = [
    'ALL_FUNCTIONS_READ',
    'READ_BASE_TELLER_CASH_TRANSFER'
  ];

  it('tells ALL_FUNCTIONS_READ alone that the transfer is not permitted, without setup links', async () => {
    const { page, links } = await renderSetup(
      ['ALL_FUNCTIONS_READ'],
      throwError(() => ({
        status: 403,
        error: {
          userMessageGlobalisationCode: 'error.msg.not.authorized',
          errors: [{ userMessageGlobalisationCode: 'error.msg.not.authorized' }]
        }
      }))
    );
    const panel = page.querySelector('[data-testid="transfer-setup-unavailable"]')!;
    expect(panel.querySelector('h3')?.textContent?.trim()).toBe('Unable to Complete Transfer');
    expect(panel.textContent).toContain('You do not have permission to perform this action.');
    expect(links()).toEqual([]);
  });

  it.each([
    { granted: ['ALL_FUNCTIONS'], expected: [
        users,
        tellers
      ] },
    { granted: [
        'READ_USER',
        'UPDATE_USER'
      ], expected: [users] },
    { granted: readOnly, expected: [] },
    { granted: teller, expected: [] }
  ])(
    'explains a missing staff association to $granted with only permitted administration links',
    async ({ granted, expected }) => {
      const { page, links, refresh, service } = await renderSetup(granted, sourceError('source.forbidden'));
      const panel = page.querySelector('[data-testid="transfer-setup-staff"]')!;
      expect(panel.querySelector('h3')?.textContent?.trim()).toBe('Staff association required');
      expect(panel.textContent).toContain('Your user account is not linked to a staff member');
      expect(panel.textContent).toContain('A cash drawer can be opened for you only after that.');
      expect(page.textContent).not.toContain('Open your cash drawer to get started');
      expect(page.querySelector(`a[href="${opening}"]`)).toBeNull();
      expect(links()).toEqual(expected);
      expect(page.textContent).not.toContain('cashTellerTransfer.');
      refresh();
      expect(service.context).toHaveBeenCalledTimes(2);
    }
  );

  it.each([
    { granted: ['ALL_FUNCTIONS'], expected: [
        open,
        tellers
      ] },
    { granted: [
        'READ_BASE_TELLER_CASH_ALLOCATION',
        'CREATE_BASE_TELLER_CASH_ALLOCATION'
      ], expected: [open] },
    { granted: ['READ_BASE_TELLER_CASH_ALLOCATION'], expected: [view] },
    { granted: readOnly, expected: [view] },
    { granted: ['CREATE_BASE_TELLER_CASH_ALLOCATION'], expected: [] },
    { granted: ['READ_BASE_TELLER_CASH_TRANSFER'], expected: [] }
  ])('explains drawer setup to $granted and offers an opening only with CREATE', async ({ granted, expected }) => {
    const { page, links, refresh, service } = await renderSetup(granted, sourceError('source.assignment'));
    const panel = page.querySelector('[data-testid="transfer-setup-drawer"]')!;
    expect(panel.querySelector('h3')?.textContent?.trim()).toBe('Open your cash drawer to get started');
    expect(panel.textContent).toContain('open, funded drawer for the current business date');
    expect(page.textContent).not.toContain('Source drawer is no longer available.');
    expect(page.textContent).not.toContain('Staff association required');
    expect(page.textContent).not.toContain('cashTellerTransfer.');
    expect(links()).toEqual(expected);
    expect(Array.from(page.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Next')).toBe(
      false
    );
    refresh();
    expect(service.context).toHaveBeenCalledTimes(2);
  });

  it('walks from a missing staff link through drawer setup to a ready transfer on refresh', async () => {
    const { page, fixture, refresh, service } = await renderSetup(
      ['ALL_FUNCTIONS'],
      sourceError('source.forbidden'),
      sourceError('source.assignment'),
      of(JSON.parse(JSON.stringify(context)) as CashTransferContext)
    );
    expect(page.querySelector('[data-testid="transfer-setup-staff"]')).not.toBeNull();
    refresh();
    expect(page.querySelector('[data-testid="transfer-setup-staff"]')).toBeNull();
    expect(page.querySelector('[data-testid="transfer-setup-drawer"]')).not.toBeNull();
    expect(page.querySelector(`a[href="${opening}"]`)?.textContent).toContain('Open Cash Drawer');
    refresh();
    expect(page.querySelector('.setup-panel')).toBeNull();
    expect(page.textContent).toContain('Source · Teller · #1');
    const next = Array.from(page.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Next')!;
    expect(next.disabled).toBe(true);
    fixture.componentInstance.form.controls.destinationCashierId.setValue(2);
    fixture.detectChanges();
    expect(next.disabled).toBe(false);
    expect(service.context).toHaveBeenCalledTimes(3);
  });

  it('does not repeat a rejection that the setup panel already explains', async () => {
    const { page, fixture } = await renderSetup(['ALL_FUNCTIONS'], sourceError('source.assignment'));
    fixture.componentInstance.error = 'cashTellerTransfer.sourceAssignmentRequired';
    fixture.detectChanges();
    expect(page.textContent?.split('open, funded drawer for the current business date')).toHaveLength(2);
    expect(page.querySelector('p.error')).toBeNull();
    fixture.componentInstance.error = 'cashTellerTransfer.stale';
    fixture.detectChanges();
    expect(page.querySelector('p.error')?.textContent).toContain(en.cashTellerTransfer.stale);
  });

  it('renders translated identities, banknotes, coins, quantities, and a balanced confirmation', async () => {
    const service = { context: () => of(context), preview: () => of(preview), pending: undefined as undefined };
    await TestBed.configureTestingModule({ imports: [
        CashTransfersBetweenTellersComponent,
        TranslateModule.forRoot()
      ], providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CashTransferService, useValue: service },
        { provide: AuthenticationService, useValue: auth }
      ] }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', en);
    translate.use('en-US');
    const fixture = TestBed.createComponent(CashTransfersBetweenTellersComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Cash Transfers Between Tellers');
    expect(fixture.nativeElement.textContent).toContain('Source');
    const component = fixture.componentInstance;
    component.form.controls.destinationCashierId.setValue(2);
    component.next();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Bills');
    expect(fixture.nativeElement.textContent).toContain('Coins');
    expect(fixture.nativeElement.querySelectorAll('input[type=number]').length).toBe(3);
    component.rows[0].quantities.at(0).setValue(1);
    component.continue();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('General Transaction');
    expect(fixture.nativeElement.textContent).toContain('Outflows');
    expect(fixture.nativeElement.textContent).toContain('Inflows');
    expect(fixture.nativeElement.textContent).not.toContain('cashTellerTransfer.');
  });
});
describe('cash transfer amounts and outcomes on screen', () => {
  const words = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const denomination = (id: string, type: string, value: string, availableQuantity: number, currencyCode = 'MXN') => ({
    denominationId: id,
    denominationType: type,
    denominationValue: value,
    currencyCode,
    availableQuantity
  });
  /** Six decimals, as the database column and therefore the API return them. */
  const reported: CashTransferContext = {
    ...context,
    currencies: [
      {
        currencyCode: 'MXN',
        decimalPlaces: 2,
        denominations: [
          denomination('mxn-1000', 'BANKNOTE', '1000.000000', 9000),
          denomination('mxn-05', 'COIN', '0.500000', 8)
        ]
      },
      {
        currencyCode: 'JPY',
        decimalPlaces: 0,
        denominations: [denomination('jpy', 'BANKNOTE', '10000.000000', 2, 'JPY')]
      }
    ]
  };
  const amounts = [{ currencyCode: 'MXN', amount: '1000.000000' }];
  const mxnPreview: CashTransferRecord = {
    ...preview,
    inflowsByCurrency: amounts,
    outflowsByCurrency: amounts,
    currencies: [
      {
        currencyCode: 'MXN',
        decimalPlaces: 2,
        total: '1000.000000',
        denominations: [
          {
            denominationId: 'mxn-1000',
            denominationType: 'BANKNOTE',
            denominationValue: '1000.000000',
            quantity: 1,
            amount: '1000.000000'
          }
        ]
      }
    ]
  };
  let service: Record<'context' | 'preview' | 'create', jest.Mock> & Record<string, unknown>;
  beforeEach(() => {
    service = {
      context: jest.fn(() => of(JSON.parse(JSON.stringify(reported)) as CashTransferContext)),
      preview: jest.fn(() => of(mxnPreview)),
      create: jest.fn(),
      remember: jest.fn(),
      clearPending: jest.fn()
    };
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()], providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CashTransferService, useValue: service },
        { provide: AuthenticationService, useValue: auth }
      ] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', en);
    translate.use('en-US');
  });
  function render() {
    const fixture = TestBed.createComponent(CashTransfersBetweenTellersComponent);
    fixture.detectChanges();
    const screen = fixture.nativeElement as HTMLElement;
    const enter = (id: string, quantity: string) => {
      const input = screen.querySelector(`[data-denomination="${id}"]`) as HTMLInputElement;
      input.value = quantity;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const click = (label: string) => {
      Array.from(screen.querySelectorAll('button'))
        .find((button) => words(button) === label)!
        .click();
      fixture.detectChanges();
    };
    fixture.componentInstance.form.controls.destinationCashierId.setValue(2);
    fixture.detectChanges();
    click('Next');
    return { fixture, screen, enter, click };
  }

  it('uses the decimals of each currency for denominations, quantity labels, amounts and totals', () => {
    const { screen, enter, fixture } = render();
    enter('mxn-1000', '8999');
    enter('mxn-05', '3');
    const rows = Array.from(screen.querySelectorAll('tr.mat-mdc-row')).map((row) => [
      words(row.querySelector('td')),
      words(row.querySelector('mat-label')),
      words(row.querySelector('td:last-child'))
    ]);
    expect(rows).toEqual([
      [
        'Denomination: 1,000.00',
        'Quantity to Transfer · MXN 1,000.00',
        'Amount: 8,999,000.00'
      ],
      [
        'Denomination: 0.50',
        'Quantity to Transfer · MXN 0.50',
        'Amount: 1.50'
      ],
      [
        'Denomination: 10,000',
        'Quantity to Transfer · JPY 10,000',
        'Amount: 0'
      ]
    ]);
    expect(words(screen.querySelector('.totals'))).toBe(
      'Total Bills: 8,999,000.00 Total Coins: 1.50 Total Cash: MXN 8,999,001.50'
    );
    expect(screen.textContent).not.toContain('.000000');
    TestBed.inject(TranslateService).use('de-DE');
    fixture.detectChanges();
    expect(words(screen.querySelector('tr.mat-mdc-row td:last-child'))).toContain('8.999.000,00');
  });

  it('formats the confirmation and receipt summary without changing the record', () => {
    const fixture = TestBed.createComponent(CashTransferSummaryComponent);
    fixture.componentRef.setInput('record', mxnPreview);
    fixture.detectChanges();
    expect(words((fixture.nativeElement as HTMLElement).querySelector('section'))).toBe(
      'Currency: MXN Outflows · Source: 1,000.00 Inflows · Destination: 1,000.00 Total Bills: 1,000.00 · ' +
        'Total Coins: 0.00 Total Cash: 1,000.00 Difference: 0.00 ' +
        'Bills · Denomination: 1,000.00 · Quantity to Transfer: 1 · Amount: 1,000.00'
    );
    expect(mxnPreview.currencies[0].total).toBe('1000.000000');
  });

  it('does not call the outcome unknown while the first request is running, and explains a refusal', () => {
    const { screen, enter, click } = render();
    const answer = new Subject<CashTransferRecord>();
    service.create.mockReturnValue(answer);
    enter('mxn-1000', '1');
    click('Continue to Confirmation');
    click('Confirm Transfer');
    expect(words(screen.querySelector('[role="status"]'))).toBe('Loading…');
    expect(screen.textContent).not.toContain('could not be confirmed');
    expect(Array.from(screen.querySelectorAll('button')).map(words)).not.toContain('Retry');
    answer.error(cashierBalance);
    TestBed.tick();
    const alert = words(screen.querySelector('[role="alert"]'));
    expect(alert).toContain('Your cash balance in the system is lower than this amount');
    expect(alert).toContain('No cash was moved.');
    expect(alert).not.toContain('permission');
    expect((screen.querySelector('[data-denomination="mxn-1000"]') as HTMLInputElement).value).toBe('1');
  });

  it('names the missing permission when the server really requires one', () => {
    const { screen, enter, click } = render();
    service.preview.mockReturnValue(throwError(() => notAuthorized));
    enter('mxn-1000', '1');
    click('Continue to Confirmation');
    const alert = words(screen.querySelector('[role="alert"]'));
    expect(alert).toContain('You do not have permission to perform this action.');
    expect(alert).toContain('No cash was moved.');
    expect(alert).toContain('requires the permission CREATE_BASE_TELLER_CASH_TRANSFER');
  });

  it('does not ask for the transfer permission when only the receipt is refused', () => {
    const { fixture, screen } = render();
    fixture.componentInstance.result = completed;
    service['receipt'] = jest.fn(() => throwError(() => notAuthorized));
    fixture.componentInstance.printReceipt();
    fixture.detectChanges();
    const alert = words(screen.querySelector('[role="alert"]'));
    expect(alert).toBe('You do not have permission to perform this action.');
  });

  it('lists what the drawer no longer holds', () => {
    const { screen, enter, click } = render();
    const changed = JSON.parse(JSON.stringify(reported)) as CashTransferContext;
    changed.currencies[0].denominations[0].availableQuantity = 1;
    service.context.mockReturnValue(of(changed));
    service.preview.mockReturnValue(
      throwError(() => domainRule('error.msg.base.teller.cash.transfer.inventory.insufficient'))
    );
    enter('mxn-1000', '3');
    click('Continue to Confirmation');
    expect(Array.from(screen.querySelectorAll('[role="alert"] li')).map(words)).toEqual([
      'MXN 1,000.00 · Quantity to Transfer: 3 · Available: 1'
    ]);
    expect(words(screen.querySelector('mat-error'))).toBe(en.cashTellerTransfer.insufficient);
  });

  it('still lists it when the inventory only loads after a manual refresh', () => {
    const { fixture, screen, enter, click } = render();
    const changed = JSON.parse(JSON.stringify(reported)) as CashTransferContext;
    changed.currencies[0].denominations.shift();
    service.context.mockReturnValue(throwError(() => ({ status: 503 })));
    service.preview.mockReturnValue(
      throwError(() => domainRule('error.msg.base.teller.cash.transfer.inventory.insufficient'))
    );
    enter('mxn-1000', '3');
    click('Continue to Confirmation');
    expect(screen.querySelector('[role="alert"] li')).toBeNull();
    service.context.mockReturnValue(of(changed));
    (screen.querySelector('.setup-actions button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(screen.querySelector('[data-denomination="mxn-1000"]')).toBeNull();
    expect(words(screen.querySelector('[role="alert"]'))).toBe(
      'The drawer no longer holds the quantity you entered: MXN 1,000.00 · Quantity to Transfer: 3 · Available: 0'
    );
    enter('mxn-05', '1');
    expect(screen.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps a completed transfer completed when only the inventory refresh fails', () => {
    const { screen, enter, click } = render();
    service.create.mockReturnValue(
      of({ ...mxnPreview, id: 9, reference: 'CT-1', status: 'COMPLETED', completedAt: completed.completedAt })
    );
    service.context.mockReturnValue(throwError(() => ({ status: 503 })));
    enter('mxn-1000', '1');
    click('Continue to Confirmation');
    click('Confirm Transfer');
    expect(screen.textContent).toContain('Transfer Completed Successfully');
    expect(screen.textContent).toContain('Only the updated inventory could not be loaded.');
    expect(screen.textContent).not.toContain('Unable to Complete Transfer');
    expect(screen.querySelector('[role="alert"]')).toBeNull();
  });
});
describe('cash transfer setup translations', () => {
  const catalogs = join(__dirname, '../../../../assets/translations');
  it.each(readdirSync(catalogs).filter((file) => file.endsWith('.json')))(
    'gives the staff and drawer setup states distinct, translated guidance in %s',
    (file) => {
      const catalog = JSON.parse(readFileSync(join(catalogs, file), 'utf8')).cashTellerTransfer;
      for (const key of [
        'staffSetupTitle',
        'staffAssignmentRequired',
        'staffAssignmentGuidance',
        'drawerSetupTitle',
        'sourceAssignmentRequired',
        'openDrawer',
        'viewDrawerOpening'
      ]) {
        expect(typeof catalog[key]).toBe('string');
        expect(catalog[key].trim()).not.toBe('');
      }
      expect(catalog.staffSetupTitle).not.toBe(catalog.drawerSetupTitle);
      expect(catalog.viewDrawerOpening).not.toBe(catalog.openDrawer);
      if (file !== 'en-US.json') {
        expect(catalog.staffAssignmentGuidance).not.toBe(en.cashTellerTransfer.staffAssignmentGuidance);
      }
    }
  );
  it.each(readdirSync(catalogs).filter((file) => file.endsWith('.json')))(
    'translates every refusal and recovery message in %s',
    (file) => {
      const catalog = JSON.parse(readFileSync(join(catalogs, file), 'utf8')).cashTellerTransfer;
      for (const key of [
        'notTransferred',
        'cashierBalance',
        'unknownInventory',
        'depositSession',
        'refused',
        'createPermission',
        'shortages',
        'inventoryNotRefreshed'
      ] as const) {
        expect(catalog[key]?.trim()).toBeTruthy();
        if (file !== 'en-US.json') expect(catalog[key]).not.toBe(en.cashTellerTransfer[key]);
      }
      expect(catalog.createPermission).toContain('{{permission}}');
    }
  );
});
