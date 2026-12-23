/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { CashExchangeComponent } from './cash-exchange.component';
import { CashExchangeService } from './cash-exchange.service';
import { CashExchangeConfirmData, CashExchangeConfirmDialogComponent } from './cash-exchange-confirm-dialog.component';
import { ExchangeContext, ExchangeInventory, ExchangePreview, ExchangeRecord } from './cash-exchange.models';
import { environment } from 'environments/environment';
import en from '../../../../assets/translations/en-US.json';

const context: ExchangeContext = {
  tellers: [{ id: 7, tellerId: 2, name: 'Cashier', code: 'cashier', officeId: 1 }],
  currencies: [{ code: 'EUR', name: 'Euro', decimalPlaces: 2 }]
};
const inventory: ExchangeInventory = {
  cashierId: 7,
  currencyCode: 'EUR',
  decimalPlaces: 2,
  denominations: [
    { denominationId: 'a', type: 'COIN', value: '0.30', availableQuantity: 5 },
    { denominationId: 'b', type: 'COIN', value: '0.10', availableQuantity: 20 }
  ]
};
const preview: ExchangePreview = {
  cashierId: 7,
  currencyCode: 'EUR',
  receivedAmount: '0.30',
  deliveredAmount: '0.30',
  balanced: true,
  netMonetaryEffect: 0,
  receivedDenominations: [{ denominationId: 'a', type: 'COIN', value: '.30', quantity: 1, amount: '.30' }],
  deliveredDenominations: [{ denominationId: 'b', type: 'COIN', value: '.10', quantity: 3, amount: '.30' }]
};
const record: ExchangeRecord = {
  id: 42,
  receiptNumber: 'CE-42',
  status: 'COMPLETED',
  businessDate: '2026-10-09',
  officeId: 1,
  tellerId: 2,
  cashierId: 7,
  tellerName: 'Cashier',
  currencyCode: 'EUR',
  receivedAmount: '.30',
  deliveredAmount: '.30',
  processedBy: 1,
  processedByUsername: 'operator',
  processedAt: '2026-10-09T10:00:00Z',
  receivedDenominations: preview.receivedDenominations,
  deliveredDenominations: preview.deliveredDenominations
};
const domainError = (status: number, code: string) => ({
  status,
  error: {
    developerMessage: 'SQL secret',
    errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.exchange.' + code }]
  }
});

describe('CashExchangeComponent', () => {
  let fixture: ComponentFixture<CashExchangeComponent>;
  let component: CashExchangeComponent;
  let service: {
    context: jest.MockedFunction<CashExchangeService['context']>;
    denominations: jest.MockedFunction<CashExchangeService['denominations']>;
    preview: jest.MockedFunction<CashExchangeService['preview']>;
    create: jest.MockedFunction<CashExchangeService['create']>;
    receipt: jest.MockedFunction<CashExchangeService['receipt']>;
  };
  let closed: Subject<unknown>;
  let dialog: { open: jest.Mock };
  const rbac = environment.productionModeEnableRBAC;
  beforeEach(async () => {
    environment.productionModeEnableRBAC = true;
    closed = new Subject<unknown>();
    service = {
      context: jest.fn(() => of(context)),
      denominations: jest.fn(() => of(inventory)),
      preview: jest.fn(() => of(preview)),
      create: jest.fn(() => of(record)),
      receipt: jest.fn(() => of(record))
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => closed })) };
    await TestBed.configureTestingModule({
      imports: [
        CashExchangeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CashExchangeService, useValue: service },
        { provide: MatDialog, useValue: dialog },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(CashExchangeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => {
    environment.productionModeEnableRBAC = rbac;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  function select() {
    component.form.controls.cashierId.setValue(7);
    component.form.controls.currencyCode.setValue('EUR');
  }
  function balance() {
    select();
    component.form.controls.received.at(0).setValue(1);
    component.form.controls.delivered.at(1).setValue(3);
  }
  function quantities(side: 'received' | 'delivered') {
    return component.form.controls[side].controls.map((control) => control.value);
  }
  function permissions(...granted: string[]) {
    jest
      .spyOn(TestBed.inject(AuthenticationService), 'getCredentials')
      .mockReturnValue({ permissions: granted } as never);
  }
  /** Renders state changed directly in a test; async arrivals must render without it (see the OnPush test). */
  function render(): HTMLElement {
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  function text(selector: string): string[] {
    return Array.from(render().querySelectorAll(selector), (element) => element.textContent!.trim());
  }

  it('does not allow a read-only user to preview or create', () => {
    permissions('READ_BASE_TELLER_CASH_EXCHANGE');
    balance();
    component.finish();
    expect(component.canFinish).toBe(false);
    expect(service.preview).not.toHaveBeenCalled();
    expect(component.hasPermission('REPRINT')).toBe(false);
  });
  it('loads context without hardcoded selection or inventory', () => {
    expect(service.context).toHaveBeenCalledTimes(1);
    expect(component.context).toEqual(context);
    expect(service.denominations).not.toHaveBeenCalled();
    expect(text('.state.hint')).toEqual(['cashExchange.selectPrompt']);
  });
  it('loads the selected drawer and currency and resets quantities on a context change', () => {
    balance();
    expect(service.denominations).toHaveBeenCalledWith(7, 'EUR');
    component.form.controls.cashierId.setValue(7);
    expect(component.total('received')).toBe('0.00');
  });
  it('ignores stale inventory responses when selections change', () => {
    const first = new Subject<ExchangeInventory>();
    service.denominations.mockReturnValueOnce(first);
    select();
    component.form.controls.cashierId.setValue(8);
    first.next(inventory);
    expect(component.inventory).toBeUndefined();
  });
  it('requires positive exactly equal totals and valid whole quantities', () => {
    select();
    expect(component.canFinish).toBe(false);
    component.form.controls.received.at(0).setValue(1);
    component.form.controls.delivered.at(1).setValue(2);
    expect(component.total('received')).toBe('0.30');
    expect(component.total('delivered')).toBe('0.20');
    expect(component.canFinish).toBe(false);
    component.form.controls.delivered.at(1).setValue(3);
    expect(component.canFinish).toBe(true);
    component.form.controls.received.at(0).setValue(0.5);
    expect(component.canFinish).toBe(false);
    component.form.controls.received.at(0).setValue(-1);
    expect(component.form.controls.received.at(0).hasError('quantity')).toBe(true);
    expect(component.canFinish).toBe(false);
  });
  it('previews once, opens confirmation with backend totals and waits for confirmation', () => {
    balance();
    component.finish();
    component.finish();
    expect(service.preview).toHaveBeenCalledTimes(1);
    expect(dialog.open).toHaveBeenCalledWith(
      CashExchangeConfirmDialogComponent,
      expect.objectContaining({
        data: { tellerName: 'Cashier', preview, receivedAmount: '€0.30', deliveredAmount: '€0.30', canPrint: true }
      })
    );
    expect(service.create).not.toHaveBeenCalled();
    closed.next(false);
    expect(service.create).not.toHaveBeenCalled();
    expect(component.busy).toBe(false);
    expect(component.form.enabled).toBe(true);
    expect(quantities('received')).toEqual([
      1,
      0
    ]);
    expect(quantities('delivered')).toEqual([
      0,
      3
    ]);
  });
  it('submits the cashier drawer ID and only nonzero denomination quantities', () => {
    balance();
    component.finish();
    expect(service.preview).toHaveBeenCalledWith({
      cashierId: 7,
      currencyCode: 'EUR',
      receivedDenominations: [{ denominationId: 'a', quantity: 1 }],
      deliveredDenominations: [{ denominationId: 'b', quantity: 3 }],
      idempotencyKey: expect.any(String)
    });
  });
  it('does not show confirmation for an invalid backend preview', () => {
    service.preview.mockReturnValue(of({ ...preview, balanced: false }));
    balance();
    component.finish();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(service.create).not.toHaveBeenCalled();
    expect(component.error).toBe('cashExchange.unavailable');
  });
  it('creates once with the previewed request and reloads authoritative inventory', () => {
    const pending = new Subject<ExchangeRecord>();
    service.create.mockReturnValue(pending);
    balance();
    component.finish();
    closed.next('skip');
    closed.complete();
    component.retry();
    component.finish();
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.create.mock.calls[0][0]).toEqual(service.preview.mock.calls[0][0]);
    pending.next(record);
    pending.complete();
    expect(component.result).toEqual(record);
    expect(service.denominations).toHaveBeenCalledTimes(2);
    expect(component.total('received')).toBe('0.00');
    expect(component.pendingRequest).toBeUndefined();
    expect(service.receipt).not.toHaveBeenCalled();
    expect(text('[data-state="success"] strong')).toEqual(['cashExchange.success']);
  });
  it('retains the exact key and locks editing after an uncertain create outcome', () => {
    service.create.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    balance();
    component.finish();
    closed.next('skip');
    closed.complete();
    expect(component.form.disabled).toBe(true);
    expect(component.error).toBe('cashExchange.outcomeUnknown');
    const request = component.pendingRequest;
    component.retry();
    expect(service.create.mock.calls[1][0]).toBe(request);
    expect(component.result).toEqual(record);
  });
  it('lets the teller correct a definitively rejected exchange', () => {
    service.create.mockReturnValueOnce(throwError(() => domainError(403, 'inventory.insufficient')));
    balance();
    component.finish();
    closed.next('skip');
    expect(component.error).toBe('cashExchange.insufficient');
    expect(component.pendingRequest).toBeUndefined();
    expect(component.form.enabled).toBe(true);
  });
  it('blocks quantities above available stock before preview', () => {
    balance();
    component.form.controls.received.at(0).setValue(7);
    component.form.controls.delivered.at(1).setValue(21);
    expect(component.balanced).toBe(true);
    expect(component.canFinish).toBe(false);
    expect(component.balanceState).toBe('invalid');
    component.finish();
    expect(service.preview).not.toHaveBeenCalled();
  });
  it.each([
    [
      403,
      '',
      'forbidden'
    ],
    [
      400,
      'inventory.insufficient',
      'insufficient'
    ],
    [
      400,
      'cashier.forbidden',
      'invalidTeller'
    ],
    [
      400,
      'currency.unsupported',
      'invalidCurrency'
    ],
    [
      409,
      '',
      'conflict'
    ],
    [
      400,
      'idempotency.conflict',
      'duplicate'
    ],
    [
      400,
      'amount.mismatch',
      'notBalanced'
    ],
    [
      403,
      'inventory.unknown',
      'inventoryUnknown'
    ],
    [
      403,
      'drawer.closed',
      'drawerClosed'
    ],
    [
      403,
      'denomination.configuration.invalid',
      'configurationInvalid'
    ],
    [
      403,
      'denomination.unsupported',
      'denominationChanged'
    ],
    [
      403,
      'inventory.overflow',
      'overflow'
    ],
    [
      403,
      'quantity.invalid',
      'invalidQuantity'
    ],
    [
      403,
      'future.rule',
      'unavailable'
    ],
    [
      500,
      '',
      'unavailable'
    ]
  ])('maps %s / %s to safe localized feedback', (status, code, key) => {
    service.preview.mockReturnValue(
      throwError(() => ({
        status,
        error: {
          developerMessage: 'SQL secret',
          errors: [
            {
              userMessageGlobalisationCode: code
                ? 'error.msg.base.teller.cash.exchange.' + code
                : 'error.msg.not.authorised'
            }
          ]
        }
      }))
    );
    balance();
    component.finish();
    expect(component.error).toBe('cashExchange.' + key);
    expect(component.busy).toBe(false);
    expect(render().textContent).not.toContain('SQL secret');
  });
  it('reports an unreachable server distinctly from a server failure', () => {
    service.preview.mockReturnValue(throwError(() => ({ status: 0 })));
    balance();
    component.finish();
    expect(component.error).toBe('cashExchange.network');
  });
  it('retrieves receipt from backend before printing', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    component.result = record;
    component.printReceipt();
    expect(service.receipt).toHaveBeenCalledWith(42);
    expect(component.receipt).toEqual(record);
    jest.runAllTimers();
    expect(print).toHaveBeenCalledTimes(1);
  });
  it('prints the authoritative receipt once the teller confirms with "Yes, print"', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    balance();
    component.finish();
    closed.next('print');
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.receipt).toHaveBeenCalledWith(42);
    jest.runAllTimers();
    expect(print).toHaveBeenCalledTimes(1);
  });
  it('keeps a completed exchange when its receipt cannot be retrieved and never executes it again', () => {
    service.receipt.mockReturnValue(throwError(() => ({ status: 500 })));
    balance();
    component.finish();
    closed.next('print');
    expect(component.result).toEqual(record);
    expect(component.error).toBe('cashExchange.receiptFailed');
    component.printReceipt();
    expect(service.receipt).toHaveBeenCalledTimes(2);
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.preview).toHaveBeenCalledTimes(1);
  });
  it("drops the previous selection's operation error on a new drawer or currency, but keeps receipt feedback", () => {
    service.preview.mockReturnValueOnce(throwError(() => domainError(403, 'drawer.closed')));
    balance();
    component.finish();
    expect(component.error).toBe('cashExchange.drawerClosed');
    component.form.controls.currencyCode.setValue('USD');
    expect(component.error).toBe('');

    service.receipt.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    balance();
    component.finish();
    closed.next('print');
    expect(component.error).toBe('cashExchange.receiptFailed');
    component.form.controls.currencyCode.setValue('USD');
    expect(component.error).toBe('cashExchange.receiptFailed');
  });
  it('lets a pending receipt finish before another exchange, so each print choice gets its own receipt', () => {
    jest.useFakeTimers();
    jest.spyOn(window, 'print').mockImplementation(() => {});
    const firstReceipt = new Subject<ExchangeRecord>();
    service.receipt.mockReturnValueOnce(firstReceipt);
    balance();
    component.finish();
    closed.next('print');
    expect(service.receipt).toHaveBeenCalledWith(42);

    balance();
    expect(component.canFinish).toBe(false);
    component.finish();
    expect(service.preview).toHaveBeenCalledTimes(1);

    firstReceipt.next(record);
    firstReceipt.complete();
    expect(component.receipt).toEqual(record);
    const second: ExchangeRecord = { ...record, id: 43, receiptNumber: 'CE-43' };
    service.create.mockReturnValueOnce(of(second));
    service.receipt.mockReturnValueOnce(of(second));
    expect(component.canFinish).toBe(true);
    component.finish();
    closed.next('print');
    expect(service.receipt).toHaveBeenLastCalledWith(43);
    expect(component.result).toEqual(second);
    expect(component.receipt).toEqual(second);
  });
  it('does not fetch the previous receipt while another exchange is being confirmed', () => {
    balance();
    component.result = record;
    component.finish();
    expect(component.busy).toBe(true);
    component.printReceipt();
    expect(service.receipt).not.toHaveBeenCalled();
    expect(render().querySelector<HTMLButtonElement>('.print-action')!.disabled).toBe(true);
  });
  it('gives up on a stalled receipt request, so Finish is not blocked and the exchange is not repeated', () => {
    jest.useFakeTimers();
    service.receipt.mockReturnValueOnce(NEVER);
    balance();
    component.finish();
    closed.next('print');
    expect(component.printing).toBe(true);
    jest.advanceTimersByTime(30000);
    expect(component.printing).toBe(false);
    expect(component.error).toBe('cashExchange.receiptFailed');
    balance();
    expect(component.canFinish).toBe(true);
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it('neither shows nor prints a receipt that belongs to another exchange', () => {
    jest.useFakeTimers();
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    service.receipt.mockReturnValueOnce(of({ ...record, id: 99, receiptNumber: 'CE-99' }));
    balance();
    component.finish();
    closed.next('print');
    jest.runAllTimers();
    expect(component.receipt).toBeUndefined();
    expect(print).not.toHaveBeenCalled();
    expect(component.result).toEqual(record);
    expect(component.error).toBe('cashExchange.receiptFailed');
    component.printReceipt();
    expect(service.receipt).toHaveBeenCalledTimes(2);
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it('keeps receipt feedback when the teller clears the quantities', () => {
    service.receipt.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    balance();
    component.finish();
    closed.next('print');
    component.clear();
    expect(component.error).toBe('cashExchange.receiptFailed');
  });
  it('clears a resolved inventory error after a successful refresh, but not after a failed one', () => {
    service.preview.mockReturnValueOnce(throwError(() => domainError(403, 'denomination.unsupported')));
    balance();
    component.finish();
    expect(component.error).toBe('cashExchange.denominationChanged');
    service.denominations.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    component.refreshInventory();
    expect(component.error).toBe('cashExchange.denominationChanged');
    expect(text('[data-state="stale"] p')[0]).toBe('cashExchange.inventoryFailed');
    component.refreshInventory();
    expect(component.inventoryStale).toBe(false);
    expect(component.error).toBe('');
  });
  it('does not offer the ticket question to a teller who cannot print receipts', () => {
    permissions('READ_BASE_TELLER_CASH_EXCHANGE', 'CREATE_BASE_TELLER_CASH_EXCHANGE');
    balance();
    component.finish();
    expect((dialog.open.mock.calls[0][1] as { data: CashExchangeConfirmData }).data.canPrint).toBe(false);
  });
  it('decodes real backend text errors and preserves domain feedback on HTTP 403', () => {
    service.preview.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: JSON.stringify({
          errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.exchange.inventory.insufficient' }]
        })
      }))
    );
    balance();
    component.finish();
    expect(component.error).toBe('cashExchange.insufficient');
  });
  it('shows context loading and handles network failure', () => {
    const pending = new Subject<ExchangeContext>();
    service.context.mockReturnValue(pending);
    component.loadContext();
    expect(component.loading).toBe(true);
    pending.error({ status: 0 });
    expect(component.loading).toBe(false);
    expect(component.contextError).toBe('cashExchange.network');
    expect(text('[role="alert"] p')).toEqual(['cashExchange.network']);
  });
  it('explains a context failure and offers a retry', () => {
    service.context.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    component.loadContext();
    expect(component.contextError).toBe('cashExchange.contextFailed');
    (render().querySelector('[role="alert"] button') as HTMLButtonElement).click();
    expect(service.context).toHaveBeenCalledTimes(3);
    expect(component.contextError).toBe('');
  });
  it('keeps the exchange and its receipt reference if the inventory reload fails', () => {
    balance();
    service.denominations.mockReturnValue(throwError(() => ({ status: 500 })));
    component.finish();
    closed.next('skip');
    expect(component.result?.receiptNumber).toBe('CE-42');
    expect(component.inventoryStale).toBe(true);
    expect(component.inventoryError).toBe('cashExchange.inventoryFailed');
    expect(component.total('received')).toBe('0.00');
    expect(component.total('delivered')).toBe('0.00');
    expect(component.canFinish).toBe(false);
  });
  it('marks only missing selector controls touched on explicit refresh without affecting automatic loads', () => {
    component.form.controls.cashierId.setValue(7);
    expect(component.form.controls.cashierId.touched).toBe(false);
    expect(component.form.controls.currencyCode.touched).toBe(false);
    expect(service.denominations).not.toHaveBeenCalled();

    component.refreshInventory();

    expect(component.form.controls.cashierId.touched).toBe(false);
    expect(component.form.controls.currencyCode.touched).toBe(true);
    expect(component.form.controls.currencyCode.hasError('required')).toBe(true);
    expect(component.canFinish).toBe(false);
    expect(service.denominations).not.toHaveBeenCalled();

    component.form.controls.cashierId.reset();
    component.form.controls.cashierId.markAsUntouched();
    component.form.controls.currencyCode.markAsUntouched();

    component.refreshInventory();

    expect(component.form.controls.cashierId.touched).toBe(true);
    expect(component.form.controls.currencyCode.touched).toBe(true);
    expect(component.canFinish).toBe(false);
    expect(service.denominations).not.toHaveBeenCalled();
  });

  describe('WEB-1500 workflow states', () => {
    it('renders the reference panels with one total each and no duplicated footer totals', () => {
      select();
      expect(text('.panel-title')).toEqual([
        'cashExchange.receivedInbound',
        'cashExchange.deliveredOutbound'
      ]);
      expect(text('.panel.inbound tbody th')).toEqual([
        '€0.30',
        '€0.10'
      ]);
      expect(text('.panel.outbound thead th')).toEqual([
        'cashExchange.denomination',
        'cashExchange.available',
        'cashExchange.quantity',
        'cashExchange.amount'
      ]);
      expect(text('.panel.outbound tbody td.numeric')).toEqual([
        '5',
        '€0.00',
        '20',
        '€0.00'
      ]);
      expect(text('.panel-total span')).toEqual([
        'cashExchange.inboundCash',
        'cashExchange.outboundCash'
      ]);
      expect(render().querySelectorAll('.summary')).toHaveLength(0);
      expect(render().textContent).not.toContain('cashExchange.receivedTotal');
      expect(render().textContent).not.toContain('cashExchange.empty');
    });
    it('shows exact formatted line amounts and totals as quantities change', () => {
      balance();
      expect(text('.panel.inbound tbody td.numeric')).toEqual([
        '€0.30',
        '€0.00'
      ]);
      expect(text('.panel-total strong')).toEqual([
        '€0.30',
        '€0.30'
      ]);
    });
    it.each([
      [
        0,
        0,
        'empty',
        'cashExchange.enterDenominations'
      ],
      [
        1,
        2,
        'unbalanced',
        'cashExchange.notBalancedDetail'
      ],
      [
        1,
        3,
        'balanced',
        'cashExchange.balancedDetail'
      ],
      [
        1,
        21,
        'invalid',
        'cashExchange.reviewQuantities'
      ]
    ])('shows %s received / %s delivered as %s', (received, delivered, state, key) => {
      select();
      component.form.controls.received.at(0).setValue(received);
      component.form.controls.delivered.at(1).setValue(delivered);
      expect(component.balanceState).toBe(state);
      expect(text('.balance span')).toEqual([key]);
      expect(render().querySelector('.balance')!.classList).toContain(state);
    });
    it('states the exact difference of an unbalanced exchange', () => {
      select();
      component.form.controls.received.at(0).setValue(1);
      component.form.controls.delivered.at(1).setValue(2);
      expect(component.difference).toBe('€0.10');
    });
    it('clears entered quantities without leaving the selected drawer', () => {
      balance();
      component.clear();
      expect(quantities('received')).toEqual([
        0,
        0
      ]);
      expect(quantities('delivered')).toEqual([
        0,
        0
      ]);
      expect(component.inventory).toBe(inventory);
      expect(service.denominations).toHaveBeenCalledTimes(1);
    });
    it('explains when no cash drawer is eligible instead of claiming nothing is available', () => {
      service.context.mockReturnValueOnce(of({ ...context, tellers: [] }));
      component.loadContext();
      expect(text('[data-state="no-tellers"] p')).toEqual(['cashExchange.noTellers']);
    });
    it('explains when no currency is enabled', () => {
      service.context.mockReturnValueOnce(of({ ...context, currencies: [] }));
      component.loadContext();
      expect(text('[data-state="no-currencies"] p')).toEqual(['cashExchange.noCurrencies']);
    });
    it('explains an empty catalog for the selected currency and links catalog administrators to it', () => {
      service.denominations.mockReturnValue(of({ ...inventory, denominations: [] }));
      select();
      const element = render();
      expect(text('[data-state="no-denominations"] strong')).toEqual(['cashExchange.noDenominations']);
      expect(element.querySelector('[data-state="no-denominations"] a')!.getAttribute('href')).toBe(
        '/organization/base-teller/denomination-catalog'
      );
      expect(element.querySelectorAll('.panel')).toHaveLength(0);
      expect(element.querySelectorAll('.balance')).toHaveLength(0);
      expect(component.canFinish).toBe(false);
    });
    it('asks a teller without catalog permissions to contact an administrator', () => {
      permissions('READ_BASE_TELLER_CASH_EXCHANGE', 'CREATE_BASE_TELLER_CASH_EXCHANGE');
      service.denominations.mockReturnValue(of({ ...inventory, denominations: [] }));
      select();
      expect(text('[data-state="no-denominations"] p')).toEqual([
        'cashExchange.noDenominations',
        'cashExchange.noDenominationsHint'
      ]);
      expect(render().querySelector('[data-state="no-denominations"] a')).toBeNull();
    });
    it.each([
      [
        domainError(403, 'inventory.unknown'),
        'inventoryUnknown',
        false
      ],
      [
        domainError(403, 'drawer.closed'),
        'drawerClosed',
        false
      ],
      [
        domainError(403, 'denomination.configuration.invalid'),
        'configurationInvalid',
        false
      ],
      [
        domainError(403, 'cashier.forbidden'),
        'invalidTeller',
        false
      ],
      [
        { status: 0 },
        'network',
        true
      ],
      [
        { status: 503 },
        'inventoryFailed',
        true
      ]
    ])('blocks the exchange when inventory loading fails (%#)', (failure, key, retryable) => {
      service.denominations.mockReturnValue(throwError(() => failure));
      select();
      expect(component.inventory).toBeUndefined();
      expect(component.inventoryError).toBe('cashExchange.' + key);
      expect(component.canFinish).toBe(false);
      const element = render();
      expect(text('[data-state="inventory-error"] p')).toEqual(['cashExchange.' + key]);
      expect(element.querySelectorAll('.panel')).toHaveLength(0);
      expect(element.querySelectorAll('[data-state="inventory-error"] button')).toHaveLength(retryable ? 1 : 0);
    });
    it('rejects an inventory response for another drawer or with unsafe quantities', () => {
      service.denominations.mockReturnValueOnce(of({ ...inventory, cashierId: 8 }));
      select();
      expect(component.inventory).toBeUndefined();
      expect(component.inventoryError).toBe('cashExchange.inventoryFailed');
      service.denominations.mockReturnValueOnce(
        of({ ...inventory, denominations: [{ ...inventory.denominations[0], availableQuantity: 2 ** 53 }] })
      );
      component.refreshInventory();
      expect(component.inventory).toBeUndefined();
    });
    it('renders inventory that arrives after the selection without another user event', () => {
      const pending = new Subject<ExchangeInventory>();
      service.denominations.mockReturnValueOnce(pending);
      select();
      fixture.detectChanges();
      pending.next(inventory);
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('.panel')).toHaveLength(2);
    });
  });

  describe('WEB-1500 inventory refresh', () => {
    it('keeps the rows and entered quantities on screen while refreshing, with Finish disabled', () => {
      balance();
      const pending = new Subject<ExchangeInventory>();
      service.denominations.mockReturnValueOnce(pending);
      component.refreshInventory();
      expect(component.inventory).toBe(inventory);
      expect(component.inventoryLoading).toBe(true);
      expect(component.canFinish).toBe(false);
      expect(render().querySelectorAll('.panel')).toHaveLength(2);
      pending.next({ ...inventory });
      pending.complete();
      expect(quantities('received')).toEqual([
        1,
        0
      ]);
      expect(quantities('delivered')).toEqual([
        0,
        3
      ]);
      expect(component.canFinish).toBe(true);
    });
    it('keeps the balanced status while the quantities are locked for confirmation', () => {
      balance();
      component.finish();
      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(component.form.controls.received.disabled).toBe(true);
      expect(component.balanceState).toBe('balanced');
      expect(text('.balance span')).toEqual(['cashExchange.balancedDetail']);
    });
    it('binds the kept input rows to the refreshed controls, so typing after a refresh updates the exchange', () => {
      balance();
      render();
      component.refreshInventory();
      const input = render().querySelectorAll<HTMLInputElement>('.panel.outbound input')[1];
      expect(input.value).toBe('3');
      input.value = '4';
      input.dispatchEvent(new Event('input'));
      expect(component.form.controls.delivered.at(1).value).toBe(4);
      expect(text('.panel.outbound .panel-total strong')).toEqual(['€0.40']);
      expect(component.balanceState).toBe('unbalanced');
    });
    it('revalidates a kept delivered quantity against reduced availability without reducing it', () => {
      balance();
      service.denominations.mockReturnValueOnce(
        of({ ...inventory, denominations: [
            inventory.denominations[0],
            { ...inventory.denominations[1], availableQuantity: 2 }
          ] })
      );
      component.refreshInventory();
      const delivered = component.form.controls.delivered.at(1);
      expect(delivered.value).toBe(3);
      expect(delivered.hasError('max')).toBe(true);
      expect(delivered.touched).toBe(true);
      expect(component.balanced).toBe(true);
      expect(component.canFinish).toBe(false);
      expect(text('.panel.outbound mat-error')).toEqual(['cashExchange.insufficient']);
    });
    it('clears quantities only for removed or redefined denominations and says so', () => {
      balance();
      service.denominations.mockReturnValueOnce(
        of({
          ...inventory,
          denominations: [
            { ...inventory.denominations[0], value: '0.50' },
            inventory.denominations[1]
          ]
        })
      );
      component.refreshInventory();
      expect(quantities('received')).toEqual([
        0,
        0
      ]);
      expect(quantities('delivered')).toEqual([
        0,
        3
      ]);
      expect(component.quantitiesCleared).toBe(true);
      expect(text('.state.warning p')).toEqual(['cashExchange.quantitiesCleared']);
    });
    it('says the draft was cleared when a refresh finds no active denominations left', () => {
      service.denominations.mockReturnValueOnce(of({ ...inventory, denominations: [] }));
      select();
      expect(text('[data-state="quantities-cleared"]')).toEqual([]);
      balance();
      service.denominations.mockReturnValueOnce(of({ ...inventory, denominations: [] }));
      component.refreshInventory();
      expect(text('[data-state="no-denominations"] strong')).toEqual(['cashExchange.noDenominations']);
      expect(text('[data-state="quantities-cleared"] p')).toEqual(['cashExchange.quantitiesCleared']);
    });
    it('keeps a failed refresh as a stale draft that cannot be finished until a refresh succeeds', () => {
      balance();
      service.denominations.mockReturnValueOnce(throwError(() => ({ status: 503 })));
      component.refreshInventory();
      expect(component.inventoryStale).toBe(true);
      expect(component.inventory).toBe(inventory);
      expect(quantities('delivered')).toEqual([
        0,
        3
      ]);
      expect(component.canFinish).toBe(false);
      component.finish();
      expect(service.preview).not.toHaveBeenCalled();
      expect(text('[data-state="stale"] p')).toEqual([
        'cashExchange.inventoryFailed',
        'cashExchange.staleInventory'
      ]);
      component.refreshInventory();
      expect(component.inventoryStale).toBe(false);
      expect(component.canFinish).toBe(true);
    });
    it('drops the draft when the drawer or currency changes', () => {
      balance();
      component.form.controls.currencyCode.setValue('EUR');
      expect(quantities('received')).toEqual([
        0,
        0
      ]);
    });
  });

  describe('WEB-1722 drawer state', () => {
    const empty: ExchangeInventory = {
      ...inventory,
      denominations: inventory.denominations.map((line) => ({ ...line, availableQuantity: 0 }))
    };
    const reduced: ExchangeInventory = {
      ...inventory,
      denominations: [
        inventory.denominations[0],
        { ...inventory.denominations[1], availableQuantity: 2 }
      ]
    };
    it('names an open multi-deposit session instead of a generic loading failure', () => {
      service.denominations.mockReturnValue(throwError(() => domainError(403, 'multi.deposit.session.active')));
      select();
      expect(text('[data-state="inventory-error"] p')).toEqual(['cashExchange.sessionActive']);
      expect(component.inventoryRetryable).toBe(false);
    });
    it('shows the catalog with confirmed zero stock and says how to supply the drawer', () => {
      service.denominations.mockReturnValue(of(empty));
      select();
      const element = render();
      expect(text('.panel.outbound tbody th')).toHaveLength(2);
      expect(text('.panel.outbound tbody td:nth-child(2)')).toEqual([
        '0',
        '0'
      ]);
      expect(text('[data-state="no-stock"] p')).toEqual([
        'cashExchange.noStock',
        'cashExchange.noStockHint'
      ]);
      expect(element.querySelector('[data-state="no-stock"] a')!.getAttribute('href')).toBe(
        '/organization/base-teller/cash-allocations'
      );
      component.form.controls.received.at(0).setValue(1);
      component.form.controls.delivered.at(1).setValue(3);
      expect(component.canFinish).toBe(false);
    });
    it.each([
      [
        ['READ_BASE_TELLER_CASH_EXCHANGE'],
        false
      ],
      [
        ['READ_BASE_TELLER_CASH_ALLOCATION'],
        false
      ],
      [
        ['CREATE_BASE_TELLER_CASH_ALLOCATION'],
        false
      ],
      [
        [
          'READ_BASE_TELLER_CASH_ALLOCATION',
          'CREATE_BASE_TELLER_CASH_ALLOCATION'
        ],
        true
      ],
      [
        ['ALL_FUNCTIONS_READ'],
        false
      ],
      [
        [
          'ALL_FUNCTIONS_READ',
          'CREATE_BASE_TELLER_CASH_ALLOCATION'
        ],
        true
      ]
    ])('links to cash provisioning with %j: %s', (granted, linked) => {
      permissions(...granted);
      service.denominations.mockReturnValue(of(empty));
      select();
      expect(!!render().querySelector('[data-state="no-stock"] a')).toBe(linked);
    });
    it('does not report zero stock for a partly supplied, unknown or unconfigured drawer', () => {
      select();
      expect(component.noStock).toBe(false);
      service.denominations.mockReturnValueOnce(throwError(() => domainError(403, 'inventory.unknown')));
      select();
      expect(component.noStock).toBe(false);
      service.denominations.mockReturnValueOnce(of({ ...inventory, denominations: [] }));
      select();
      expect(component.noStock).toBe(false);
      expect(render().querySelector('[data-state="no-stock"]')).toBeNull();
    });
    it.each([
      [
        'drawer',
        { ...context, tellers: [] }
      ],
      [
        'currency',
        { ...context, currencies: [] }
      ]
    ])('asks for the eligible drawers and currencies again when no %s was available', (_name, none) => {
      service.context.mockReturnValueOnce(of(none));
      component.loadContext();
      const pending = new Subject<ExchangeContext>();
      service.context.mockReturnValueOnce(pending);
      const refresh = () => render().querySelector<HTMLButtonElement>('.buttons button')!;
      refresh().click();
      expect(refresh().disabled).toBe(true);
      pending.next(context);
      pending.complete();
      expect(component.context).toBe(context);
      expect(text('[data-state^="no-"]')).toEqual([]);
      expect(service.denominations).not.toHaveBeenCalled();
    });
    it('revalidates the draft against the current drawer when the preview finds less cash', () => {
      balance();
      service.preview.mockReturnValueOnce(throwError(() => domainError(403, 'inventory.insufficient')));
      const pending = new Subject<ExchangeInventory>();
      service.denominations.mockReturnValueOnce(pending);
      component.finish();
      expect(component.canFinish).toBe(false);
      pending.next(reduced);
      pending.complete();
      expect(quantities('received')).toEqual([
        1,
        0
      ]);
      expect(quantities('delivered')).toEqual([
        0,
        3
      ]);
      expect(text('.panel.outbound tbody td:nth-child(2)')).toEqual([
        '5',
        '2'
      ]);
      expect(text('.panel.outbound mat-error')).toEqual(['cashExchange.insufficient']);
      expect(text('[data-state="operation-error"] p')).toEqual(['cashExchange.insufficient']);
      expect(component.canFinish).toBe(false);
      component.form.controls.received.at(0).setValue(0);
      component.form.controls.received.at(1).setValue(2);
      component.form.controls.delivered.at(1).setValue(2);
      expect(component.canFinish).toBe(true);
    });
    it('blocks the draft and states the reason once when the drawer closes before the exchange is stored', () => {
      balance();
      component.finish();
      service.create.mockReturnValueOnce(throwError(() => domainError(403, 'drawer.closed')));
      service.denominations.mockReturnValueOnce(throwError(() => domainError(403, 'drawer.closed')));
      closed.next('print');
      expect(service.create).toHaveBeenCalledTimes(1);
      expect(component.pendingRequest).toBeUndefined();
      expect(component.canFinish).toBe(false);
      expect(text('.state p')).toEqual([
        'cashExchange.drawerClosed',
        'cashExchange.staleInventory'
      ]);
    });
    it('does not reload the inventory for a rejection that says nothing about the drawer', () => {
      balance();
      const loads = service.denominations.mock.calls.length;
      service.preview.mockReturnValueOnce(throwError(() => domainError(403, 'amount.mismatch')));
      component.finish();
      expect(component.error).toBe('cashExchange.notBalanced');
      expect(service.denominations).toHaveBeenCalledTimes(loads);
    });
  });
});

describe('CashExchangeConfirmDialogComponent', () => {
  const data: CashExchangeConfirmData = {
    tellerName: 'Cashier',
    preview,
    receivedAmount: '$2,000.00',
    deliveredAmount: '$2,000.00',
    canPrint: true
  };
  async function open(overrides: Partial<CashExchangeConfirmData> = {}) {
    const close = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        CashExchangeConfirmDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { ...data, ...overrides } },
        { provide: MatDialogRef, useValue: { close } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(CashExchangeConfirmDialogComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(element.querySelectorAll('button'));
    return { element, buttons, close };
  }

  it('shows the General Transaction amounts and asks whether to print the ticket', async () => {
    const { element, buttons, close } = await open();
    expect(element.textContent).toContain('cashExchange.confirmIntro');
    expect(Array.from(element.querySelectorAll('dd'), (dd) => dd.textContent!.trim())).toEqual([
      'Cashier',
      'EUR',
      '$2,000.00',
      '$2,000.00'
    ]);
    expect(element.textContent).toContain('cashExchange.printQuestion');
    expect(buttons.map((button) => button.textContent!.trim())).toEqual([
      'cashExchange.cancel',
      'cashExchange.doNotPrint',
      'cashExchange.yesPrint'
    ]);
    buttons[2].click();
    expect(close).toHaveBeenLastCalledWith('print');
    buttons[1].click();
    expect(close).toHaveBeenLastCalledWith('skip');
    buttons[0].click();
    expect(close).toHaveBeenLastCalledWith(false);
  });
  it('confirms without the ticket question when printing is not permitted', async () => {
    const { element, buttons, close } = await open({ canPrint: false });
    expect(element.textContent).not.toContain('cashExchange.printQuestion');
    expect(buttons.map((button) => button.textContent!.trim())).toEqual([
      'cashExchange.cancel',
      'cashExchange.confirm'
    ]);
    buttons[1].click();
    expect(close).toHaveBeenLastCalledWith('skip');
  });
});

describe('cash exchange translations', () => {
  const catalogs = join(__dirname, '../../../../assets/translations');
  const keys = [
    'receivedInbound',
    'deliveredOutbound',
    'inboundCash',
    'outboundCash',
    'enterDenominations',
    'balancedDetail',
    'notBalancedDetail',
    'reviewQuantities',
    'confirmIntro',
    'printQuestion',
    'doNotPrint',
    'yesPrint',
    'selectPrompt',
    'noTellers',
    'noCurrencies',
    'noDenominations',
    'noDenominationsHint',
    'inventoryUnknown',
    'drawerClosed',
    'configurationInvalid',
    'denominationChanged',
    'overflow',
    'network',
    'contextFailed',
    'inventoryFailed',
    'staleInventory',
    'quantitiesCleared',
    'outcomeUnknown',
    'receiptFailed',
    'sessionActive',
    'noStock',
    'noStockHint'
  ] as const;
  const english = en.cashExchange as Record<string, string>;
  it.each(readdirSync(catalogs).filter((file) => file.endsWith('.json')))(
    'gives every WEB-1500 and WEB-1722 state translated text with its placeholders in %s',
    (file) => {
      const catalog = JSON.parse(readFileSync(join(catalogs, file), 'utf8')).cashExchange as Record<string, string>;
      for (const key of keys) {
        expect(typeof catalog[key]).toBe('string');
        expect(catalog[key].trim()).not.toBe('');
        for (const placeholder of english[key].match(/{{\w+}}/g) ?? []) expect(catalog[key]).toContain(placeholder);
        if (file !== 'en-US.json') expect(catalog[key]).not.toBe(english[key]);
      }
      expect(new Set(keys.map((key) => catalog[key])).size).toBe(keys.length);
    }
  );
});
