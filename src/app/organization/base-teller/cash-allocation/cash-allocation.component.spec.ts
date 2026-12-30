/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { By } from '@angular/platform-browser';
import { MatSelect } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, finalize, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import {
  BaseTellerService,
  CashAllocationContext,
  CashAllocationCurrency,
  CashAllocationPreview,
  CashAllocationReceipt,
  CashAllocationSignatureRequest
} from '../base-teller.service';
import { CashAllocationComponent, SIGNATURE_INBOX_POLL_MS, SIGNATURE_POLL_MS } from './cash-allocation.component';

describe('CashAllocationComponent', () => {
  let component: CashAllocationComponent;
  let fixture: ComponentFixture<CashAllocationComponent>;
  let service: jest.Mocked<BaseTellerService>;
  let dialog: { open: jest.Mock };

  const context: CashAllocationContext = {
    businessDate: '2026-09-26',
    officeId: 1,
    officeName: 'Head Office',
    currencyCode: 'CRC',
    vaultBalance: '1000.00',
    currencies: [
      {
        code: 'CRC',
        name: 'Colón',
        displaySymbol: '₡',
        decimalPlaces: 2,
        denominations: [
          { identifier: 'crc-note-100', type: 'BANKNOTE', value: '100.00', quantity: 0, subtotal: '0' },
          { identifier: 'crc-coin-025', type: 'COIN', value: '0.25', quantity: 0, subtotal: '0' }
        ]
      },
      {
        code: 'JPY',
        name: 'Yen',
        displaySymbol: '¥',
        decimalPlaces: 0,
        denominations: [
          { identifier: 'jpy-note-1000', type: 'BANKNOTE', value: '1000', quantity: 0, subtotal: '0' }
        ]
      }
    ],
    cashiers: [
      {
        cashierId: 10,
        tellerId: 100,
        tellerName: 'Head Window',
        staffId: 1000,
        cashierName: 'Head Cashier',
        headCashierSource: true,
        currentBalance: '500.00'
      },
      {
        cashierId: 11,
        tellerId: 101,
        tellerName: 'Teller Window',
        staffId: 1001,
        cashierName: 'Operational Teller',
        headCashierSource: false,
        currentBalance: '0.00'
      }
    ]
  };

  const preview: CashAllocationPreview = {
    operationType: 'SAFE_VAULT_OPENING',
    businessDate: '2026-09-26',
    officeId: 1,
    currencyCode: 'CRC',
    source: 'Configured opening balance contra',
    destination: 'Safe/Vault - Head Office',
    cashInflow: '200.75',
    cashOutflow: '200.75',
    checksInflow: '0',
    checksOutflow: '0',
    vouchersInflow: '0',
    vouchersOutflow: '0',
    authoritativeTotal: '200.75',
    denominations: context.currencies[0].denominations
  };

  const receipt: CashAllocationReceipt = {
    id: 77,
    reference: 'CA-2026-09-26-1-ABC',
    operationType: 'SAFE_VAULT_OPENING',
    status: 'COMPLETED',
    businessDate: '2026-09-26',
    officeId: 1,
    officeName: 'Head Office',
    initiatedBy: 1,
    initiatedByUsername: 'mifos',
    source: 'Configured opening balance contra',
    destination: 'Safe/Vault - Head Office',
    currencyCode: 'CRC',
    totalAmount: '200.75',
    destinationBalanceBefore: '0',
    destinationBalanceAfter: '200.75',
    accountingTransactionId: '101',
    createdOn: '2026-09-26T10:00:00Z',
    completedOn: '2026-09-26T10:00:01Z',
    denominations: context.currencies[0].denominations
  };

  const signatureRequest: CashAllocationSignatureRequest = {
    id: 31,
    status: 'PENDING',
    operationType: 'SAFE_VAULT_OPENING',
    officeId: 1,
    officeName: 'Head Office',
    businessDate: '2026-09-26',
    currencyCode: 'CRC',
    amount: '200.75',
    denominations: [],
    initiatorId: 1453,
    initiatorName: 'Iris Inicia',
    signerId: 8,
    signerName: 'Ana Custodia',
    signerRole: 'CUSTODIAN',
    createdOnUtc: '2026-09-26T10:00:00Z',
    expiresOnUtc: '2026-09-26T10:15:00Z'
  };

  beforeEach(async () => {
    // jsdom has no layout; a rejection scrolls the form actions into view (WEB-1586).
    HTMLElement.prototype.scrollIntoView = jest.fn();
    const storage = new Map<string, string>();
    jest.spyOn(sessionStorage, 'getItem').mockImplementation((key) => storage.get(key) ?? null);
    jest.spyOn(sessionStorage, 'setItem').mockImplementation((key, value) => {
      storage.set(key, value);
    });
    jest.spyOn(sessionStorage, 'removeItem').mockImplementation((key) => {
      storage.delete(key);
    });
    service = {
      getCashAllocationContext: jest.fn((_officeId, currencyCode) =>
        of({
          ...context,
          currencyCode: currencyCode ?? null,
          currencies: currencyCode
            ? context.currencies.filter((currency) => currency.code === currencyCode)
            : context.currencies
        })
      ),
      previewCashAllocation: jest.fn(() => of(preview)),
      createCashAllocation: jest.fn(() => of(receipt)),
      getCashAllocation: jest.fn(() => of(receipt)),
      reprintCashAllocationReceipt: jest.fn(() => of(receipt)),
      requestCashAllocationSignature: jest.fn(() => of(signatureRequest)),
      getCashAllocationSignatureRequests: jest.fn(() => of([])),
      getCashAllocationSignatureRequest: jest.fn(() => of(signatureRequest)),
      approveCashAllocationSignatureRequest: jest.fn(() => of({ ...signatureRequest, status: 'APPROVED' })),
      rejectCashAllocationSignatureRequest: jest.fn(() => of({ ...signatureRequest, status: 'REJECTED' })),
      cancelCashAllocationSignatureRequest: jest.fn(() => of({ ...signatureRequest, status: 'CANCELLED' }))
    } as unknown as jest.Mocked<BaseTellerService>;
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(false) })) };

    await TestBed.configureTestingModule({
      imports: [
        CashAllocationComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: BaseTellerService, useValue: service },
        {
          provide: SettingsService,
          useValue: {
            baseServerUrl: 'synthetic-backend',
            tenantIdentifier: 'test',
            language: { code: 'en-US' },
            dateFormat: 'dd MMMM yyyy'
          }
        },
        DatePipe,
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: jest.fn(() => ({
              officeId: 1,
              userId: 1453,
              permissions: [
                'READ_BASE_TELLER_CASH_ALLOCATION',
                'CREATE_BASE_TELLER_CASH_ALLOCATION',
                'REPRINT_BASE_TELLER_CASH_ALLOCATION'
              ]
            }))
          }
        },
        { provide: MatDialog, useValue: dialog },
        provideRouter([]),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function enterCash(): void {
    component.denominations.at(0).controls.quantity.setValue(2);
    component.denominations.at(1).controls.quantity.setValue(3);
  }

  it('loads office context then reloads the first configured currency without hardcoded values', () => {
    expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(1, 1, undefined);
    expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(2, 1, 'CRC');
    expect(component.context).toEqual(context);
    expect(component.denominations.length).toBe(2);
    expect(component.allocationForm.controls.currencyCode.value).toBe('CRC');
  });

  it('opens once on an offered currency named by the denomination catalog return link', async () => {
    const reopen = async (url: string): Promise<void> => {
      fixture.destroy();
      await TestBed.inject(Router).navigateByUrl(url);
      service.getCashAllocationContext.mockClear();
      fixture = TestBed.createComponent(CashAllocationComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    await reopen('/?currencyCode=jpy');
    expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(1, 1, undefined);
    expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(2, 1, 'JPY');
    expect(component.allocationForm.controls.currencyCode.value).toBe('JPY');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('jpy-note-1000');

    await reopen('/?currencyCode=EUR');
    expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(2, 1, 'CRC');
    expect(component.allocationForm.controls.currencyCode.value).toBe('CRC');
    expect(component.errorMessage).toBe('');
  });

  it('uses the selected response catalog rather than the initial currency-list snapshot', () => {
    fixture.destroy();
    const mxn = { ...context.currencies[0], code: 'MXN', name: 'Mexican Peso' };
    const initial: CashAllocationContext = {
      ...context,
      currencyCode: '',
      currencies: [{ ...mxn, denominations: [] }]
    };
    const selected = { ...context, currencyCode: 'MXN', currencies: [mxn] };
    service.getCashAllocationContext.mockReset().mockReturnValueOnce(of(initial)).mockReturnValueOnce(of(selected));
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.denominations.length).toBe(2);
    expect(component.context?.currencies[0]).toEqual(mxn);
    enterCash();
    expect(component.canPreview).toBe(true);
  });

  it('blocks preview for the affected drawer and loads fresh eligibility after its previous closing', () => {
    const original = component.context!;
    component.context = {
      ...original,
      cashiers: [
        original.cashiers[0],
        { ...original.cashiers[1], previousUnclosedBusinessDate: '2026-09-25' }
      ]
    };
    component.allocationForm.patchValue({ operationType: 'HEAD_CASHIER_ALLOCATION', destinationCashierId: 11 });
    enterCash();
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashAllocation.errors.previousClosingRequired');
    expect(component.canPreview).toBe(false);
    component.preview();
    expect(service.previewCashAllocation).not.toHaveBeenCalled();

    component.allocationForm.controls.destinationCashierId.setValue(10);
    expect(component.canPreview).toBe(true);

    component.retryContext();
    component.allocationForm.controls.destinationCashierId.setValue(11);
    enterCash();
    expect(component.canPreview).toBe(true);
  });

  it('reproduces the missing MXN catalog state and sends no financial request', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({
        ...context,
        currencyCode: 'MXN',
        vaultBalance: '0',
        currencies: [{ ...context.currencies[0], code: 'MXN', denominations: [] }]
      })
    );
    component.allocationForm.controls.currencyCode.setValue('MXN');
    component.currencyChanged();
    fixture.detectChanges();

    expect(component.denominations.length).toBe(0);
    expect(component.canPreview).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('cashAllocation.empty.denominations');
    component.preview();
    expect(service.previewCashAllocation).not.toHaveBeenCalled();
    expect(service.createCashAllocation).not.toHaveBeenCalled();
  });

  it('cancels the previous context request and keeps the latest currency, catalog and balance together', () => {
    const older = new Subject<CashAllocationContext>();
    const cancelled = jest.fn();

    service.getCashAllocationContext.mockReturnValueOnce(older.pipe(finalize(cancelled))).mockReturnValueOnce(
      of({
        ...context,
        currencyCode: 'JPY',
        vaultBalance: '75',
        currencies: [context.currencies[1]]
      })
    );
    component.currencyChanged();
    expect(component.isLoading).toBe(true);
    component.allocationForm.controls.currencyCode.setValue('JPY');
    component.currencyChanged();
    older.next({ ...context, vaultBalance: '999' });
    older.complete();

    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(component.context?.currencyCode).toBe('JPY');
    expect(component.context?.vaultBalance).toBe('75');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('jpy-note-1000');
    expect(component.isLoading).toBe(false);
  });

  it('keeps fallback request keys within the native command limit after backend suffixes', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
    Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: undefined });
    try {
      enterCash();
      component.preview();
      const key = service.previewCashAllocation.mock.calls[0][0].idempotencyKey;
      expect(key.length).toBeLessThanOrEqual(38);
      expect(key.length).toBeGreaterThan(0);
    } finally {
      if (descriptor) Object.defineProperty(globalThis.crypto, 'randomUUID', descriptor);
      else delete (globalThis.crypto as Partial<Crypto>).randomUUID;
    }
  });

  it('uses decimal-safe denomination subtotals and totals', () => {
    enterCash();
    expect(component.lineTotal(component.denominations.at(0))).toBe('200.00');
    expect(component.lineTotal(component.denominations.at(1))).toBe('0.75');
    expect(component.total).toBe('200.75');
  });

  it.each([
    'NOTE',
    'BILL',
    'BANKNOTE'
  ])('renders the backend %s denomination type with the existing banknote translation', (type) => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({
        ...context,
        currencies: [
          {
            ...context.currencies[0],
            denominations: [{ ...context.currencies[0].denominations[0], type }]
          }
        ]
      })
    );
    component.currencyChanged();

    expect(component.denominations.at(0).controls.type.value).toBe('BANKNOTE');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('crc-note-100');
    expect(component.denominations.at(0).controls.value.value).toBe('100.00');
  });

  it('reloads real configuration for another backend currency', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencyCode: 'JPY', currencies: [context.currencies[1]] })
    );
    component.allocationForm.controls.currencyCode.setValue('JPY');
    component.currencyChanged();
    expect(service.getCashAllocationContext).toHaveBeenLastCalledWith(1, 'JPY');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('jpy-note-1000');
  });

  it.each([
    [
      'SAFE_VAULT_OPENING',
      null,
      null
    ],
    [
      'HEAD_CASHIER_ALLOCATION',
      null,
      10
    ],
    [
      'OPERATIONAL_TELLER_ALLOCATION',
      10,
      11
    ]
  ] as const)(
    'previews the exact %s backend operation shape',
    (operationType, sourceCashierId, destinationCashierId) => {
      component.allocationForm.patchValue({ operationType, sourceCashierId, destinationCashierId });
      enterCash();
      component.preview();
      const request = service.previewCashAllocation.mock.calls.at(-1)?.[0];
      expect(request?.operationType).toBe(operationType);
      expect(request?.sourceCashierId).toBe(sourceCashierId ?? undefined);
      expect(request?.destinationCashierId).toBe(destinationCashierId ?? undefined);
      expect(request?.denominations).toEqual([
        { denominationId: 'crc-note-100', quantity: 2 },
        { denominationId: 'crc-coin-025', quantity: 3 }
      ]);
    }
  );

  it('offers only funded head cashiers as operational sources and excludes the source from Transfer To', () => {
    component.allocationForm.patchValue({
      operationType: 'OPERATIONAL_TELLER_ALLOCATION',
      sourceCashierId: 10
    });
    expect(component.sourceCashiers.map((cashier) => cashier.cashierId)).toEqual([10]);
    expect(component.destinationCashiers.map((cashier) => cashier.cashierId)).toEqual([11]);
  });

  it('requires explicit preview confirmation, posts once, and retrieves the authoritative receipt', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    expect(service.previewCashAllocation).toHaveBeenCalledTimes(1);
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.getCashAllocation).toHaveBeenCalledWith(77);
    expect(component.receipt).toEqual(receipt);
  });

  it('prevents duplicate posting while the same request is in flight', () => {
    const pending = new Subject<CashAllocationReceipt>();
    service.createCashAllocation.mockReturnValue(pending);
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    component.preview();
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    pending.next(receipt);
    pending.complete();
  });

  it('does not allow a failed preview to bypass confirmation through retry', () => {
    service.previewCashAllocation.mockReturnValueOnce(throwError(() => ({ error: {} })));
    enterCash();

    component.preview();

    expect(component.errorMessage).toBe('cashAllocation.errors.preview');
    expect(component.canRetryPost).toBe(false);
    component.retryPosting();
    expect(service.createCashAllocation).not.toHaveBeenCalled();
  });

  it('surfaces backend validation and retries an uncertain transaction with the same idempotency key', () => {
    service.createCashAllocation.mockReturnValueOnce(
      throwError(() => ({ status: 0, error: { developerMessage: 'SQL connection lost' } }))
    );
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    const firstKey = service.createCashAllocation.mock.calls[0][0].idempotencyKey;
    expect(component.errorMessage).toBe('cashAllocation.errors.create');
    expect(component.allocationForm.disabled).toBe(true);
    component.operationChanged();
    component.currencyChanged();
    component.newOperation();
    component.retryPosting();
    expect(service.createCashAllocation.mock.calls[1][0].idempotencyKey).toBe(firstKey);
  });

  it('retries only receipt retrieval when creation succeeds but the receipt request fails', () => {
    service.getCashAllocation.mockReturnValueOnce(throwError(() => ({ error: {} }))).mockReturnValueOnce(of(receipt));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();

    component.preview();

    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.getCashAllocation).toHaveBeenCalledTimes(1);
    expect(component.errorMessage).toBe('cashAllocation.errors.receipt');

    component.retryPosting();

    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.getCashAllocation).toHaveBeenNthCalledWith(2, 77);
    expect(component.receipt).toEqual(receipt);
  });

  it('loads an empty currency response without requesting an invented default', () => {
    fixture.destroy();
    service.getCashAllocationContext.mockReset().mockReturnValue(of({ ...context, currencies: [] }));
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(service.getCashAllocationContext).toHaveBeenCalledTimes(1);
    expect(component.canPreview).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('cashAllocation.empty.currencies');
  });

  it('recovers from a failed context request and clears stale quantities', () => {
    enterCash();
    service.getCashAllocationContext.mockReturnValueOnce(
      throwError(() => ({ error: { developerMessage: 'SQL secret' } }))
    );
    component.currencyChanged();
    expect(component.context).toBeUndefined();
    expect(component.denominations.length).toBe(0);
    expect(component.errorMessage).toBe('cashAllocation.errors.context');
    expect(component.isLoading).toBe(false);
    expect(component.canPreview).toBe(false);
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('[data-testid="cash-allocation-context-retry"]');
    expect(retry.textContent).toContain('labels.buttons.Retry');
    retry.click();
    expect(service.getCashAllocationContext).toHaveBeenLastCalledWith(1, 'CRC');
    expect(component.denominations.length).toBe(2);
    expect(component.errorMessage).toBe('');
    expect(component.denominations.at(0).controls.quantity.value).toBe(0);
  });

  it('refreshes an empty single-currency catalog using its visible Retry without allowing stale preview', () => {
    fixture.destroy();
    const empty: CashAllocationContext = { ...context, currencies: [{ ...context.currencies[0], denominations: [] }] };
    const refresh = new Subject<CashAllocationContext>();
    service.getCashAllocationContext
      .mockReset()
      .mockReturnValueOnce(of(empty))
      .mockReturnValueOnce(of(empty))
      .mockReturnValueOnce(refresh)
      .mockReturnValue(of({ ...context, currencies: [context.currencies[0]] }));
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.currencyOptions.length).toBe(1);
    const selector = fixture.nativeElement.querySelector('mat-select[formcontrolname="currencyCode"]');
    fixture.nativeElement.querySelector('[data-testid="cash-allocation-denominations-retry"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-select[formcontrolname="currencyCode"]')).toBe(selector);
    expect(component.isLoading).toBe(true);
    expect(component.context).toBeUndefined();
    expect(component.canPreview).toBe(false);
    expect(service.previewCashAllocation).not.toHaveBeenCalled();
    refresh.next({ ...context, currencies: [context.currencies[0]] });
    refresh.complete();
    expect(component.denominations.length).toBe(2);
    expect(component.denominations.at(0).controls.quantity.value).toBe(0);
    enterCash();
    expect(component.canPreview).toBe(true);
  });

  it('links only denomination catalog administrators from an empty catalog to its configuration (WEB-1511)', () => {
    const empty: CashAllocationContext = { ...context, currencies: [{ ...context.currencies[0], denominations: [] }] };
    const auth = TestBed.inject(AuthenticationService);
    const teller = auth.getCredentials()!;
    const render = (permissions: string[]): HTMLElement => {
      fixture.destroy();
      jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...teller, permissions });
      service.getCashAllocationContext.mockReset().mockReturnValue(of(empty));
      fixture = TestBed.createComponent(CashAllocationComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      return fixture.nativeElement;
    };

    const tellerView = render(teller.permissions);
    expect(tellerView.querySelector('[data-testid="cash-allocation-configure-denominations"]')).toBeNull();
    expect(tellerView.textContent).toContain('cashAllocation.guidance.denominations');

    const readOnlyView = render([
      ...teller.permissions,
      'READ_BASE_TELLER_DENOMINATION_CATALOG'
    ]);
    expect(readOnlyView.querySelector('[data-testid="cash-allocation-configure-denominations"]')).toBeNull();

    const adminView = render([
      ...teller.permissions,
      'READ_BASE_TELLER_DENOMINATION_CATALOG',
      'CREATE_BASE_TELLER_DENOMINATION_CATALOG'
    ]);
    const link = adminView.querySelector('[data-testid="cash-allocation-configure-denominations"]');
    expect(link?.getAttribute('href')).toBe(
      '/organization/base-teller/denomination-catalog?currencyCode=CRC&from=cash-allocation'
    );
    expect(adminView.textContent).toContain('cashAllocation.guidance.configureDenominations');
    expect(adminView.querySelector('[data-testid="cash-allocation-denominations-retry"]')).not.toBeNull();
  });

  it('keeps the same currency selector during refresh and after failure so another currency can be selected', () => {
    const pending = new Subject<CashAllocationContext>();
    service.getCashAllocationContext.mockReturnValueOnce(pending);
    const selector = fixture.nativeElement.querySelector('mat-select[formcontrolname="currencyCode"]');
    enterCash();
    component.currencyChanged();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-select[formcontrolname="currencyCode"]')).toBe(selector);
    expect(component.context).toBeUndefined();
    expect(component.denominations.length).toBe(0);
    expect(fixture.nativeElement.querySelector('.context-summary')).toBeNull();
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(true);
    pending.error({ status: 500 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-select[formcontrolname="currencyCode"]')).toBe(selector);
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencyCode: 'JPY', currencies: [context.currencies[1]] })
    );
    component.allocationForm.controls.currencyCode.setValue('JPY');
    component.currencyChanged();
    expect(component.context?.currencyCode).toBe('JPY');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('jpy-note-1000');
  });

  it('retrieves the created receipt even if saving its allocation ID fails', () => {
    const save = jest.spyOn(sessionStorage, 'setItem');
    const write = save.getMockImplementation()!;
    save.mockImplementationOnce(write).mockImplementationOnce(() => {
      throw new Error('Storage unavailable after create');
    });
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.getCashAllocation).toHaveBeenCalledWith(77);
    expect(component.receipt).toEqual(receipt);
    expect(component.canRetryPost).toBe(false);
  });

  it('cancels context retrieval when the component is destroyed', () => {
    const cancelled = jest.fn();
    service.getCashAllocationContext.mockReturnValueOnce(
      new Subject<CashAllocationContext>().pipe(finalize(cancelled))
    );
    component.currencyChanged();
    fixture.destroy();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('rejects a context for another office or currency', () => {
    service.getCashAllocationContext.mockReturnValueOnce(of({ ...context, officeId: 22 }));
    component.currencyChanged();
    expect(component.canPreview).toBe(false);
    expect(component.context).toBeUndefined();
    service.getCashAllocationContext.mockReturnValueOnce(of({ ...context, currencyCode: 'JPY' }));
    component.currencyChanged();
    expect(component.canPreview).toBe(false);
    expect(component.context).toBeUndefined();
  });

  it.each([
    -1,
    1.5,
    13
  ])('blocks unsupported currency precision %s without throwing', (decimalPlaces) => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({
        ...context,
        currencies: [{ ...context.currencies[0], decimalPlaces }]
      })
    );
    component.currencyChanged();
    expect(component.errorMessage).toBe('cashAllocation.errors.configuration');
    expect(component.denominations.length).toBe(0);
    expect(component.canPreview).toBe(false);
    expect(() => component.total).not.toThrow();
  });

  it.each([
    { identifier: '', type: 'COIN', value: '1' },
    { identifier: 'bad', type: 'VOUCHER', value: '1' },
    { identifier: 'bad', type: 'COIN', value: '-1' },
    { identifier: 'bad', type: 'COIN', value: '0' },
    { identifier: 'bad', type: 'COIN', value: '0.001' },
    { identifier: 'bad', type: 'COIN', value: 'oops' }
  ])('blocks malformed denomination $identifier / $type / $value', (denomination) => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({
        ...context,
        currencies: [{ ...context.currencies[0], denominations: [{ ...denomination, quantity: 0, subtotal: '0' }] }]
      })
    );
    component.currencyChanged();
    expect(component.errorMessage).toBe('cashAllocation.errors.configuration');
    expect(component.denominations.length).toBe(0);
    component.preview();
    expect(service.previewCashAllocation).not.toHaveBeenCalled();
  });

  it('rejects a duplicate denomination identifier without rendering duplicate rows', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({
        ...context,
        currencies: [{ ...context.currencies[0], denominations: [
              context.currencies[0].denominations[0],
              context.currencies[0].denominations[0]
            ] }]
      })
    );
    component.currencyChanged();
    expect(component.denominations.length).toBe(0);
    expect(component.canPreview).toBe(false);
  });

  it('accepts exact catalog values with trailing zeroes at the configured precision', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({
        ...context,
        currencies: [
          {
            ...context.currencies[0],
            denominations: [{ ...context.currencies[0].denominations[1], value: '0.250000' }]
          }
        ]
      })
    );
    component.currencyChanged();
    component.denominations.at(0).controls.quantity.setValue(3);
    expect(component.total).toBe('0.75');
    expect(component.canPreview).toBe(true);
  });

  it.each([
    null,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1
  ])('rejects quantity %s without a BigInt rendering exception', (quantity) => {
    component.denominations.at(0).controls.quantity.setValue(quantity);
    expect(component.canPreview).toBe(false);
    expect(component.lineTotal(component.denominations.at(0))).toBe('0.00');
    expect(component.total).toBe('0.00');
    component.preview();
    expect(service.previewCashAllocation).not.toHaveBeenCalled();
  });

  it('rejects zero totals and invalid cashier selections', () => {
    expect(component.canPreview).toBe(false);
    enterCash();
    component.allocationForm.patchValue({ operationType: 'HEAD_CASHIER_ALLOCATION' });
    expect(component.canPreview).toBe(false);
    component.allocationForm.patchValue({ destinationCashierId: 999 });
    expect(component.canPreview).toBe(false);
    component.allocationForm.patchValue({
      operationType: 'OPERATIONAL_TELLER_ALLOCATION',
      sourceCashierId: 11,
      destinationCashierId: 10
    });
    expect(component.canPreview).toBe(false);
    component.allocationForm.patchValue({ sourceCashierId: 10, destinationCashierId: 10 });
    expect(component.canPreview).toBe(false);
  });

  it('uses the authoritative source balance for provisioning but permits initial vault opening at zero', () => {
    service.getCashAllocationContext.mockReturnValueOnce(of({ ...context, vaultBalance: '0' }));
    component.currencyChanged();
    enterCash();
    expect(component.canPreview).toBe(true);
    component.allocationForm.patchValue({ operationType: 'HEAD_CASHIER_ALLOCATION', destinationCashierId: 10 });
    expect(component.insufficientSourceBalance).toBe(true);
    expect(component.canPreview).toBe(false);
    component.allocationForm.patchValue({
      operationType: 'OPERATIONAL_TELLER_ALLOCATION',
      sourceCashierId: 10,
      destinationCashierId: 11
    });
    component.denominations.at(0).controls.quantity.setValue(6);
    expect(component.insufficientSourceBalance).toBe(true);
    component.preview();
    expect(service.previewCashAllocation).not.toHaveBeenCalled();
  });

  it('keeps the reviewed inputs locked through confirmation and makes no write on cancellation', () => {
    const confirmation = new Subject<boolean>();
    dialog.open.mockReturnValue({ afterClosed: () => confirmation });
    enterCash();
    component.preview();
    expect(component.isConfirming).toBe(true);
    expect(component.allocationForm.disabled).toBe(true);
    component.preview();
    expect(service.previewCashAllocation).toHaveBeenCalledTimes(1);
    confirmation.next(false);
    confirmation.complete();
    expect(service.createCashAllocation).not.toHaveBeenCalled();
    expect(component.allocationForm.enabled).toBe(true);
    expect(component.canRetryPost).toBe(false);
  });

  it.each([
    [
      'drawer.already.opened',
      'alreadyOpened'
    ],
    [
      'drawer.closed',
      'drawerClosed'
    ],
    [
      'source.insufficient',
      'insufficientSource'
    ],
    [
      'source.not.head.cashier',
      'sourceCashier'
    ],
    [
      'cashier.invalid',
      'cashier'
    ],
    [
      'business.date.invalid',
      'businessDate'
    ],
    [
      'denomination.configuration.invalid',
      'configuration'
    ]
  ])('localizes backend guard %s without exposing internal messages', (code, key) => {
    service.previewCashAllocation.mockReturnValueOnce(
      throwError(() => ({
        status: 403,
        error: {
          errors: [
            {
              userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.' + code,
              defaultUserMessage: 'SQL internal details'
            }
          ]
        }
      }))
    );
    enterCash();
    component.preview();
    expect(component.errorMessage).toBe('cashAllocation.errors.' + key);
    expect(service.createCashAllocation).not.toHaveBeenCalled();
    expect(component.receipt).toBeUndefined();
    expect(component.allocationForm.enabled).toBe(true);
  });

  it.each([
    [
      0,
      401
    ],
    [
      0,
      403
    ],
    [
      0,
      422
    ],
    [
      408,
      401
    ],
    [
      429,
      401
    ],
    [
      500,
      401
    ]
  ])('retains the original identity after uncertain status %s followed by retry rejection %s', (first, retryStatus) => {
    service.createCashAllocation
      .mockReturnValueOnce(throwError(() => ({ status: first, error: {} })))
      .mockReturnValueOnce(throwError(() => ({ status: retryStatus, error: {} })))
      .mockReturnValueOnce(of(receipt));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    const original = service.createCashAllocation.mock.calls[0][0];
    component.retryPosting();
    expect(component.canRetryPost).toBe(true);
    expect(component.allocationForm.disabled).toBe(true);
    expect(component.receipt).toBeUndefined();
    component.retryPosting();
    expect(service.createCashAllocation.mock.calls.map(([request]) => request)).toEqual([
      original,
      original,
      original
    ]);
    expect(service.getCashAllocation).toHaveBeenCalledWith(77);
    expect(component.receipt).toEqual(receipt);
  });

  it('requires fresh context if the user changes before preview starts, even within the same office', () => {
    const auth = TestBed.inject(AuthenticationService);
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, userId: 99 });
    enterCash();
    component.preview();
    expect(service.previewCashAllocation).not.toHaveBeenCalled();
    expect(component.context).toBeUndefined();
    expect(component.denominations.length).toBe(0);
    expect(component.canPreview).toBe(false);
    expect(service.createCashAllocation).not.toHaveBeenCalled();
  });

  it('rejects an old-scope preview response without opening confirmation', () => {
    const pending = new Subject<CashAllocationPreview>();
    service.previewCashAllocation.mockReturnValueOnce(pending);
    enterCash();
    component.preview();
    const auth = TestBed.inject(AuthenticationService);
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, userId: 99 });
    pending.next(preview);
    pending.complete();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(component.context).toBeUndefined();
    expect(component.canPreview).toBe(false);
    expect(component.allocationForm.enabled).toBe(true);
    expect(service.createCashAllocation).not.toHaveBeenCalled();
  });

  it.each([
    'user',
    'tenant',
    'server'
  ])('rejects confirmation after the %s changes and requires a fresh review', (changed) => {
    const confirmation = new Subject<boolean>();
    dialog.open.mockReturnValueOnce({ afterClosed: () => confirmation });
    enterCash();
    component.preview();
    const oldKey = service.previewCashAllocation.mock.calls[0][0].idempotencyKey;
    const settings = TestBed.inject(SettingsService) as unknown as { tenantIdentifier: string; baseServerUrl: string };
    const auth = TestBed.inject(AuthenticationService);
    if (changed === 'user')
      jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, userId: 99 });
    else if (changed === 'tenant') settings.tenantIdentifier = 'other-tenant';
    else settings.baseServerUrl = 'other-server';
    confirmation.next(true);
    confirmation.complete();
    expect(service.createCashAllocation).not.toHaveBeenCalled();
    expect(component.context).toBeUndefined();
    expect(component.denominations.length).toBe(0);
    expect(component.canRetryPost).toBe(false);
    expect(component.allocationForm.enabled).toBe(true);
    component.preview();
    expect(service.previewCashAllocation).toHaveBeenCalledTimes(1);
    component.retryContext();
    expect(component.denominations.at(0).controls.quantity.value).toBe(0);
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    expect(service.previewCashAllocation).toHaveBeenCalledTimes(2);
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.createCashAllocation.mock.calls[0][0].idempotencyKey).not.toBe(oldKey);
    expect(component.receipt).toEqual(receipt);
  });

  it('keeps the request-start storage scope if credentials change while create is in flight', () => {
    const create = new Subject<CashAllocationReceipt>();
    service.createCashAllocation.mockReturnValueOnce(create);
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    const auth = TestBed.inject(AuthenticationService);
    const original = auth.getCredentials()!;
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...original, userId: 99, officeId: 2 });
    create.next(receipt);
    create.complete();
    expect(JSON.parse(sessionStorage.getItem('cash-allocation:synthetic-backend:test:1453:1')!).allocationId).toBe(77);
    expect(sessionStorage.getItem('cash-allocation:synthetic-backend:test:99:2')).toBeNull();
    expect(service.getCashAllocation).not.toHaveBeenCalled();
    component.retryPosting();
    expect(service.getCashAllocation).not.toHaveBeenCalled();
    jest.spyOn(auth, 'getCredentials').mockReturnValue(original);
    component.retryPosting();
    expect(service.getCashAllocation).toHaveBeenCalledWith(77);
    expect(component.receipt).toEqual(receipt);
  });

  it('uses the captured scope when clearing receipt recovery after credentials change', () => {
    const read = new Subject<CashAllocationReceipt>();
    service.getCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 500 }))).mockReturnValueOnce(read);
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    component.retryPosting();
    const auth = TestBed.inject(AuthenticationService);
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, userId: 99, officeId: 2 });
    sessionStorage.setItem('cash-allocation:synthetic-backend:test:99:2', 'another-user-record');
    read.next(receipt);
    read.complete();
    expect(sessionStorage.getItem('cash-allocation:synthetic-backend:test:99:2')).toBe('another-user-record');
    expect(sessionStorage.getItem('cash-allocation:synthetic-backend:test:1453:1')).toBeNull();
  });

  it('cancels create callbacks on destruction and retains recovery for an uncertain outcome', () => {
    const create = new Subject<CashAllocationReceipt>();
    const cancelled = jest.fn();
    service.createCashAllocation.mockReturnValueOnce(create.pipe(finalize(cancelled)));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    const old = component;
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    const stored = sessionStorage.getItem(key);
    fixture.destroy();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(key)).toBe(stored);
    sessionStorage.setItem(key, 'newer-instance-record');
    create.next(receipt);
    create.error({ status: 403 });
    expect(service.getCashAllocation).not.toHaveBeenCalled();
    expect(old.receipt).toBeUndefined();
    expect(sessionStorage.getItem(key)).toBe('newer-instance-record');
  });

  it('cancels receipt-retry callbacks on destruction without removing a newer recovery record', () => {
    const read = new Subject<CashAllocationReceipt>();
    const cancelled = jest.fn();
    service.getCashAllocation
      .mockReturnValueOnce(throwError(() => ({ status: 500 })))
      .mockReturnValueOnce(read.pipe(finalize(cancelled)));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    component.retryPosting();
    const old = component;
    fixture.destroy();
    expect(cancelled).toHaveBeenCalledTimes(1);
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    sessionStorage.setItem(key, 'newer-instance-record');
    read.next(receipt);
    read.complete();
    expect(old.receipt).toBeUndefined();
    expect(sessionStorage.getItem(key)).toBe('newer-instance-record');
  });

  it('does not remove another request record even when its amount and signature match', () => {
    const read = new Subject<CashAllocationReceipt>();
    service.getCashAllocation.mockReturnValueOnce(read);
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    const newer = JSON.parse(sessionStorage.getItem(key)!);
    newer.request.idempotencyKey = 'different-transaction';
    const stored = JSON.stringify(newer);
    sessionStorage.setItem(key, stored);
    read.next(receipt);
    read.complete();
    expect(sessionStorage.getItem(key)).toBe(stored);
  });

  it('lets a restored previous-day request be explicitly discarded after a rejected retry without writing again', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 }))).mockReturnValueOnce(
      throwError(() => ({
        status: 403,
        error: {
          errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.business.date.invalid' }]
        }
      }))
    );
    enterCash();
    component.preview();
    const originalKey = service.createCashAllocation.mock.calls[0][0].idempotencyKey;
    fixture.destroy();
    service.getCashAllocationContext.mockReturnValue(of({ ...context, businessDate: '2026-09-27' }));
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.recoveryWarning).toBe('cashAllocation.recovery.stale');
    component.retryPosting();
    expect(service.createCashAllocation.mock.calls[1][0].idempotencyKey).toBe(originalKey);
    expect(component.allocationForm.disabled).toBe(true);
    expect(component.canDiscardRecovery).toBe(true);
    dialog.open.mockReturnValueOnce({ afterClosed: () => of({ confirm: true }) });
    component.discardRecovery();
    expect(dialog.open.mock.calls.at(-1)?.[1]).toMatchObject({
      data: { dialogContext: 'cashAllocation.recovery.confirmDiscard' }
    });
    expect(service.createCashAllocation).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem('cash-allocation:synthetic-backend:test:1453:1')).toBeNull();
    expect(component.canRetryPost).toBe(false);
    expect(component.recoveryWarning).toBe('');
    expect(component.context?.businessDate).toBe('2026-09-27');
    expect(component.allocationForm.enabled).toBe(true);
    expect(component.canPreview).toBe(false);
    enterCash();
    expect(component.canPreview).toBe(true);
  });

  it('clears the stale-date warning when retry recovers the completed original transaction', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    enterCash();
    component.preview();
    fixture.destroy();
    service.getCashAllocationContext.mockReturnValue(of({ ...context, businessDate: '2026-09-27' }));
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.recoveryWarning).toBe('cashAllocation.recovery.stale');
    component.retryPosting();
    expect(component.receipt).toEqual(receipt);
    expect(component.recoveryWarning).toBe('');
    expect(component.canDiscardRecovery).toBe(false);
  });

  it('does not remove original recovery if the user changes during discard confirmation', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    enterCash();
    component.preview();
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    const original = sessionStorage.getItem(key);
    const confirmation = new Subject<{ confirm: boolean }>();
    dialog.open.mockReturnValueOnce({ afterClosed: () => confirmation });
    component.discardRecovery();
    const auth = TestBed.inject(AuthenticationService);
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, userId: 99 });
    confirmation.next({ confirm: true });
    confirmation.complete();
    expect(sessionStorage.getItem(key)).toBe(original);
    expect(component.recoveryWarning).toBe('cashAllocation.recovery.changed');
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
  });

  it('keeps the original recovery identity if discard confirmation is cancelled', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    enterCash();
    component.preview();
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    const original = sessionStorage.getItem(key);
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(undefined) });
    component.discardRecovery();
    expect(sessionStorage.getItem(key)).toBe(original);
    expect(component.canRetryPost).toBe(true);
    expect(component.allocationForm.disabled).toBe(true);
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
  });

  it('does not discard a request in flight or one with a known allocation ID', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    const pending = new Subject<CashAllocationReceipt>();
    service.createCashAllocation.mockReturnValueOnce(pending);
    service.getCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    enterCash();
    component.preview();
    component.discardRecovery();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    pending.next(receipt);
    pending.complete();
    expect(component.canDiscardRecovery).toBe(false);
    component.discardRecovery();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(component.canRetryPost).toBe(true);
  });

  it('preserves an updated recovery record when discard confirmation is open', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    enterCash();
    component.preview();
    const confirmation = new Subject<{ confirm: boolean }>();
    dialog.open.mockReturnValueOnce({ afterClosed: () => confirmation });
    component.discardRecovery();
    expect(component.canRetryPost).toBe(false);
    component.retryPosting();
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    const updated = JSON.parse(sessionStorage.getItem(key)!);
    updated.allocationId = 77;
    const saved = JSON.stringify(updated);
    sessionStorage.setItem(key, saved);
    confirmation.next({ confirm: true });
    confirmation.complete();
    expect(sessionStorage.getItem(key)).toBe(saved);
    expect(component.recoveryWarning).toBe('cashAllocation.recovery.changed');
    expect(component.allocationForm.disabled).toBe(true);
  });

  it('keeps recovery locked if removing the stored record fails', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    enterCash();
    component.preview();
    const remove = jest.spyOn(sessionStorage, 'removeItem').mockImplementationOnce(() => {
      throw new Error('Unavailable');
    });
    dialog.open.mockReturnValueOnce({ afterClosed: () => of({ confirm: true }) });
    component.discardRecovery();
    expect(component.recoveryWarning).toBe('cashAllocation.recovery.storage');
    expect(component.allocationForm.disabled).toBe(true);
    expect(component.canRetryPost).toBe(true);
    remove.mockRestore();
  });

  it('preserves an unreadable-record warning after context loads and allows confirmed removal', () => {
    fixture.destroy();
    const key = 'cash-allocation:synthetic-backend:test:1453:1';
    sessionStorage.setItem(key, 'not valid JSON');
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.context).toBeDefined();
    expect(component.recoveryWarning).toBe('cashAllocation.recovery.invalid');
    expect(
      fixture.nativeElement.querySelector('[data-testid="cash-allocation-recovery-warning"]').textContent
    ).toContain('cashAllocation.recovery.invalid');
    enterCash();
    expect(component.canPreview).toBe(false);
    dialog.open.mockReturnValueOnce({ afterClosed: () => of({ confirm: true }) });
    component.discardRecovery();
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(service.createCashAllocation).not.toHaveBeenCalled();
    expect(component.recoveryWarning).toBe('');
    enterCash();
    expect(component.canPreview).toBe(true);
  });

  it('describes recovery scope mismatch without claiming a read-permission failure', () => {
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    enterCash();
    component.preview();
    const auth = TestBed.inject(AuthenticationService);
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, userId: 99 });
    component.retryPosting();
    expect(component.errorMessage).toBe('cashAllocation.recovery.scope');
    expect(component.canDiscardRecovery).toBe(false);
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
  });

  it('restores an unresolved transaction after reloading and retries the same identity', () => {
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    const request = service.createCashAllocation.mock.calls[0][0];
    fixture.destroy();
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.canRetryPost).toBe(true);
    expect(component.allocationForm.disabled).toBe(true);
    component.retryPosting();
    expect(service.createCashAllocation.mock.calls[1][0]).toEqual(request);
    expect(component.receipt).toEqual(receipt);
    expect(sessionStorage.getItem('cash-allocation:synthetic-backend:test:1453:1')).toBeNull();
  });

  it('restores receipt-only recovery across reload without creating again', () => {
    service.getCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    fixture.destroy();
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.retryPosting();
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.getCashAllocation).toHaveBeenLastCalledWith(77);
    expect(component.receipt).toEqual(receipt);
  });

  it('does not restore another tenant or user transaction', () => {
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    fixture.destroy();
    const settings = TestBed.inject(SettingsService) as unknown as { tenantIdentifier: string };
    settings.tenantIdentifier = 'other-tenant';
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.canRetryPost).toBe(false);
    expect(component.allocationForm.enabled).toBe(true);
  });

  it('does not submit when recovery storage is unavailable', () => {
    const save = jest.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    try {
      enterCash();
      component.preview();
      expect(service.createCashAllocation).not.toHaveBeenCalled();
    } finally {
      save.mockRestore();
    }
  });

  it('retains unknown backend parameter validation messages', () => {
    service.previewCashAllocation.mockReturnValueOnce(
      throwError(() => ({
        status: 400,
        error: {
          errors: [
            {
              userMessageGlobalisationCode: 'validation.msg.note.invalid',
              defaultUserMessage: 'Enter a valid allocation note.'
            }
          ]
        }
      }))
    );
    enterCash();
    component.preview();
    expect(component.errorMessage).toBe('Enter a valid allocation note.');
  });

  it('allows correcting a definitive create rejection without displaying success', () => {
    service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 403, error: {} })));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    expect(component.receipt).toBeUndefined();
    expect(service.getCashAllocation).not.toHaveBeenCalled();
    expect(component.canRetryPost).toBe(false);
    expect(component.allocationForm.enabled).toBe(true);
  });

  it.each([
    { ...receipt, status: 'PENDING' },
    { ...receipt, id: 999 }
  ])('does not display an incomplete or mismatched receipt as success', (response) => {
    service.getCashAllocation.mockReturnValueOnce(of(response));
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    enterCash();
    component.preview();
    expect(component.receipt).toBeUndefined();
    expect(component.errorMessage).toBe('cashAllocation.errors.receipt');
    component.retryPosting();
    expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
    expect(service.getCashAllocation).toHaveBeenLastCalledWith(77);
    expect(component.receipt).toEqual(receipt);
  });

  it('does not reuse the initial catalog if the selected response omits that currency', () => {
    fixture.destroy();
    service.getCashAllocationContext
      .mockReset()
      .mockReturnValueOnce(of(context))
      .mockReturnValueOnce(of({ ...context, currencies: [context.currencies[1]] }));
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.canPreview).toBe(false);
    expect(component.denominations.length).toBe(0);
    expect(component.errorMessage).toBe('cashAllocation.errors.currencyUnavailable');
  });

  it('localizes a missing accounting mapping without exposing its internal identifier', () => {
    enterCash();
    service.previewCashAllocation.mockReturnValueOnce(
      throwError(() => ({
        status: 404,
        error: {
          userMessageGlobalisationCode: 'error.msg.financialActivityAccount.not.found',
          defaultUserMessage: 'Internal activity ID 300'
        }
      }))
    );
    component.preview();
    expect(component.errorMessage).toBe('cashAllocation.errors.accounting');
    expect(service.createCashAllocation).not.toHaveBeenCalled();
  });

  it('retrieves backend data for print and uses the separately permissioned reprint endpoint', () => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    jest.useFakeTimers();
    component.receipt = receipt;
    component.printReceipt();
    expect(service.getCashAllocation).toHaveBeenCalledWith(77);
    component.reprintReceipt();
    expect(service.reprintCashAllocationReceipt).toHaveBeenCalledWith(77);
    jest.runOnlyPendingTimers();
    expect(print).toHaveBeenCalledTimes(2);
    print.mockRestore();
    jest.useRealTimers();
  });
  /** Each offered currency as "CODE — Name": the switch shows the code and keeps the name in its tooltip. */
  function currencyOptions(): string[] {
    fixture.detectChanges();
    const toggles = fixture.debugElement.queryAll(By.css('mat-button-toggle'));
    if (toggles.length > 0)
      return toggles.map(
        (toggle) =>
          `${(toggle.nativeElement as HTMLElement).textContent?.trim()} \u2014 ${(toggle.nativeElement as HTMLElement).getAttribute('title')}`
      );
    const select = fixture.debugElement.query(By.css('mat-select[formControlName="currencyCode"]'))
      .componentInstance as MatSelect;
    return select.options.map((option) => option.viewValue);
  }

  function selectCurrency(code: string): void {
    component.allocationForm.controls.currencyCode.setValue(code);
    component.currencyChanged();
  }

  function restart(): void {
    fixture.destroy();
    service.getCashAllocationContext.mockClear();
    fixture = TestBed.createComponent(CashAllocationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('merges fresh selected-currency names and denominations without truncating or duplicating the catalog', () => {
    const updated = { ...context.currencies[1], name: 'Configured Yen', denominations: [
        { identifier: 'jpy-coin-500', type: 'COIN', value: 500, quantity: 0, subtotal: 0 }
      ] };
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencyCode: 'JPY', currencies: [updated] })
    );
    selectCurrency('JPY');
    expect(component.context?.currencies.map((currency) => currency.code)).toEqual([
      'CRC',
      'JPY'
    ]);
    expect(component.selectedCurrency?.name).toBe('Configured Yen');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('jpy-coin-500');
    expect(component.allocationForm.controls.currencyCode.value).toBe('JPY');
    selectCurrency('CRC');
    expect(service.getCashAllocationContext).toHaveBeenLastCalledWith(1, 'CRC');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('crc-note-100');
    expect(component.context?.currencies).toHaveLength(2);
  });

  it('uses fresh selected-currency data on initial automatic selection', () => {
    const selected = { ...context.currencies[0], denominations: [context.currencies[0].denominations[1]] };
    service.getCashAllocationContext
      .mockReturnValueOnce(of({ ...context, currencyCode: null }))
      .mockReturnValueOnce(of({ ...context, currencies: [selected] }));
    restart();
    expect(component.denominations.length).toBe(1);
    expect(component.denominations.at(0).controls.denominationId.value).toBe('crc-coin-025');
    expect(component.context?.currencies).toHaveLength(2);
  });

  it.each([
    '',
    '   ',
    null
  ])('renders a localized label for a %s backend name while preserving the code', (name) => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencyCode: 'JPY', currencies: [{ ...context.currencies[1], name }] })
    );
    selectCurrency('JPY');
    fixture.detectChanges();
    expect(currencyOptions()).toContain('JPY \u2014 Japanese Yen');
    expect(component.selectedCurrency?.code).toBe('JPY');
    expect(fixture.nativeElement.textContent).not.toMatch(/undefined|null/);
  });

  it('renders configured currency names and codes unchanged', () => {
    fixture.detectChanges();
    expect(currencyOptions()).toEqual([
      'CRC \u2014 Col\u00f3n',
      'JPY \u2014 Yen'
    ]);
  });

  it('switches currency with a toggle and falls back to a dropdown above four currencies (WEB-1739)', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('mat-button-toggle')).toHaveLength(2);
    const many = [
      'AAA',
      'BBB',
      'CCC',
      'DDD',
      'EEE'
    ].map((code) => ({ ...context.currencies[1], code, name: code }));
    service.getCashAllocationContext
      .mockReturnValueOnce(of({ ...context, currencyCode: null, currencies: many }))
      .mockReturnValueOnce(of({ ...context, currencyCode: 'AAA', currencies: [many[0]] }));
    restart();
    expect(fixture.nativeElement.querySelector('mat-button-toggle-group')).toBeNull();
    expect(currencyOptions()).toHaveLength(5);
  });

  it('uses the code as final fallback when no localized name is available', () => {
    const currency: CashAllocationCurrency = { ...context.currencies[1], code: 'ZZZ', name: null };
    service.getCashAllocationContext
      .mockReturnValueOnce(of({ ...context, currencyCode: null, currencies: [currency] }))
      .mockReturnValueOnce(of({ ...context, currencyCode: 'ZZZ', currencies: [currency] }));
    restart();
    expect(currencyOptions()).toEqual(['ZZZ \u2014 ZZZ']);
    expect(component.selectedCurrency?.code).toBe('ZZZ');
  });

  it('keeps enabled currencies visible independently of missing denominations', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencyCode: 'JPY', currencies: [{ ...context.currencies[1], denominations: [] }] })
    );
    selectCurrency('JPY');
    fixture.detectChanges();
    expect(component.context?.currencies).toHaveLength(2);
    expect(component.denominations.length).toBe(0);
    expect(component.canPreview).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('cashAllocation.empty.denominations');
    expect(currencyOptions()).toContain('JPY \u2014 Yen');
  });

  it('loads an empty authoritative catalog without fabricating options or making a selected request', () => {
    service.getCashAllocationContext.mockReturnValueOnce(of({ ...context, currencyCode: null, currencies: [] }));
    restart();
    expect(service.getCashAllocationContext).toHaveBeenCalledTimes(1);
    expect(component.allocationForm.controls.currencyCode.value).toBe('');
    expect(component.isLoading).toBe(false);
    expect(component.canPreview).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('cashAllocation.empty.currencies');
  });

  it('removes duplicate currency codes from the authoritative catalog', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencies: [
          ...context.currencies,
          context.currencies[0]
        ] })
    );
    restart();
    expect(component.context?.currencies.map((currency) => currency.code)).toEqual([
      'CRC',
      'JPY'
    ]);
  });

  it('clears a currency missing from a refreshed catalog without silently selecting a different one', () => {
    service.getCashAllocationContext.mockReturnValueOnce(
      of({ ...context, currencyCode: null, currencies: [context.currencies[1]] })
    );
    component.retryContext();
    expect(component.currencyOptions.map((currency) => currency.code)).toEqual(['JPY']);
    expect(component.allocationForm.controls.currencyCode.value).toBe('');
    expect(component.denominations.length).toBe(0);
    expect(component.errorMessage).toBe('cashAllocation.errors.currencyUnavailable');
    selectCurrency('JPY');
    expect(component.selectedCurrency?.code).toBe('JPY');
    expect(component.errorMessage).toBe('');
  });

  it('blocks stale denominations when the selected-currency response omits the selection', () => {
    service.getCashAllocationContext.mockReturnValueOnce(of({ ...context, currencyCode: 'JPY', currencies: [] }));
    selectCurrency('JPY');
    expect(component.allocationForm.controls.currencyCode.value).toBe('');
    expect(component.denominations.length).toBe(0);
    expect(component.canPreview).toBe(false);
    expect(component.errorMessage).toBe('cashAllocation.errors.currencyUnavailable');
    expect(component.isLoading).toBe(false);
  });

  it.each([
    [
      401,
      'authentication'
    ],
    [
      403,
      'noReadPermission'
    ],
    [
      404,
      'apiUnavailable'
    ],
    [
      500,
      'context'
    ],
    [
      503,
      'context'
    ],
    [
      0,
      'context'
    ]
  ])('handles API status %s without reporting missing configuration and allows recovery', (status, key) => {
    service.getCashAllocationContext.mockReturnValueOnce(throwError(() => ({ status, error: {} })));
    selectCurrency('JPY');
    expect(component.errorMessage).toBe('cashAllocation.errors.' + key);
    expect(component.isLoading).toBe(false);
    expect(component.canPreview).toBe(false);
    expect(component.denominations.length).toBe(0);
    component.retryContext();
    expect(component.selectedCurrency?.code).toBe('JPY');
    expect(component.errorMessage).toBe('');
  });

  it.each([
    'office.required',
    'office.forbidden'
  ])('identifies backend %s errors as office errors', (code) => {
    service.getCashAllocationContext.mockReturnValueOnce(
      throwError(() => ({
        status: 400,
        error: { errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.' + code }] }
      }))
    );
    selectCurrency('JPY');
    expect(component.errorMessage).toBe('cashAllocation.errors.office');
    expect(component.context).toBeUndefined();
  });

  it('cancels slow requests during rapid currency switching and accepts only the latest response', () => {
    const slow = new Subject<CashAllocationContext>();
    const latest = new Subject<CashAllocationContext>();
    service.getCashAllocationContext.mockReturnValueOnce(slow).mockReturnValueOnce(latest);
    selectCurrency('JPY');
    expect(component.isLoading).toBe(true);
    expect(component.denominations.length).toBe(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-button-toggle-group[formControlName="currencyCode"]')).toBeTruthy();
    selectCurrency('CRC');
    expect(slow.observed).toBe(false);
    expect(component.isLoading).toBe(true);
    slow.next({ ...context, currencyCode: 'JPY', currencies: [context.currencies[1]] });
    slow.complete();
    expect(component.isLoading).toBe(true);
    latest.next({ ...context, currencyCode: 'CRC', currencies: [context.currencies[0]] });
    latest.complete();
    expect(component.selectedCurrency?.code).toBe('CRC');
    expect(component.denominations.at(0).controls.denominationId.value).toBe('crc-note-100');
    expect(component.isLoading).toBe(false);
    expect(component.context?.currencies).toHaveLength(2);
  });

  it('cancels the initial selected request if the user selects another currency', () => {
    const slow = new Subject<CashAllocationContext>();
    service.getCashAllocationContext
      .mockReturnValueOnce(of({ ...context, currencyCode: null }))
      .mockReturnValueOnce(slow);
    restart();
    expect(component.isLoading).toBe(true);
    expect(component.currencyOptions).toHaveLength(2);
    selectCurrency('JPY');
    expect(slow.observed).toBe(false);
    expect(component.selectedCurrency?.code).toBe('JPY');
    expect(component.isLoading).toBe(false);
  });

  it('cancels pending requests when destroyed', () => {
    const slow = new Subject<CashAllocationContext>();
    service.getCashAllocationContext.mockReturnValueOnce(slow);
    selectCurrency('JPY');
    fixture.destroy();
    expect(slow.observed).toBe(false);
    expect(component.isLoading).toBe(false);
  });

  it.each([
    undefined,
    0,
    -1,
    NaN,
    1.5
  ])('rejects invalid authenticated office %s without requesting a guessed office', (officeId) => {
    const authentication = TestBed.inject(AuthenticationService);
    jest
      .spyOn(authentication, 'getCredentials')
      .mockReturnValue({ ...authentication.getCredentials(), officeId } as ReturnType<
        AuthenticationService['getCredentials']
      >);
    service.getCashAllocationContext.mockClear();
    component.retryContext();
    expect(service.getCashAllocationContext).not.toHaveBeenCalled();
    expect(component.context).toBeUndefined();
    expect(component.errorMessage).toBe('cashAllocation.errors.office');
    expect(component.canPreview).toBe(false);
    expect(component.isLoading).toBe(false);
  });

  it('rejects a response for a different office', () => {
    service.getCashAllocationContext.mockReturnValueOnce(of({ ...context, officeId: 2 }));
    selectCurrency('JPY');
    expect(component.context).toBeUndefined();
    expect(component.errorMessage).toBe('cashAllocation.errors.office');
    expect(component.denominations.length).toBe(0);
  });

  it('discards the previous tenant catalog before loading another tenant', () => {
    const slow = new Subject<CashAllocationContext>();
    (TestBed.inject(SettingsService) as unknown as { tenantIdentifier: string }).tenantIdentifier = 'another-tenant';
    service.getCashAllocationContext.mockReturnValueOnce(slow);
    selectCurrency('JPY');
    expect(service.getCashAllocationContext).toHaveBeenLastCalledWith(1, undefined);
    expect(component.context).toBeUndefined();
    expect(component.allocationForm.controls.currencyCode.value).toBe('');
    slow.next({ ...context, currencies: [] });
    slow.complete();
    expect(component.context?.currencies).toEqual([]);
  });

  it('rejects a slow response if the tenant changed while it was pending', () => {
    const slow = new Subject<CashAllocationContext>();
    service.getCashAllocationContext.mockReturnValueOnce(slow);
    selectCurrency('JPY');
    (TestBed.inject(SettingsService) as unknown as { tenantIdentifier: string }).tenantIdentifier = 'another-tenant';
    slow.next({ ...context, currencyCode: 'JPY', currencies: [context.currencies[1]] });
    slow.complete();
    expect(component.context).toBeUndefined();
    expect(component.errorMessage).toBe('cashAllocation.errors.office');
    expect(component.isLoading).toBe(false);
  });

  describe('WEB-1586 vault opening', () => {
    /** The catalog as the backend returns it: active MXN lines, identifiers distinct from values, newest first. */
    const mxn: CashAllocationCurrency = {
      code: 'MXN',
      name: 'Mexican Peso',
      displaySymbol: '$',
      decimalPlaces: 2,
      denominations: [
        { identifier: 'MXN-1000', type: 'BANKNOTE', value: 1000 },
        { identifier: 'MXN-500', type: 'BANKNOTE', value: 500 },
        { identifier: 'MXN-200', type: 'BANKNOTE', value: 200 },
        { identifier: 'MXN-100', type: 'BANKNOTE', value: 100 },
        { identifier: 'MXN-50', type: 'BANKNOTE', value: 50 },
        { identifier: 'MXN-20', type: 'BANKNOTE', value: 20 },
        { identifier: 'MXN-10', type: 'COIN', value: 10 },
        { identifier: 'MXN-5', type: 'BANKNOTE', value: 5 },
        { identifier: 'MXN-2', type: 'BANKNOTE', value: 2 },
        { identifier: 'MXN-1', type: 'BANKNOTE', value: 1 },
        { identifier: 'MXN-0.50', type: 'BANKNOTE', value: 0.5 }
      ].map((denomination) => ({ ...denomination, quantity: 0, subtotal: 0 }))
    };
    const mxnContext: CashAllocationContext = {
      ...context,
      businessDate: '2026-12-07',
      officeName: 'Insurgentes',
      currencyCode: 'MXN',
      vaultBalance: 0,
      currencies: [mxn]
    };
    /** The breakdown from the WEB-1586 recording: MXN 31,394.00 in 1,006 pieces. */
    const reported = [
      { denominationId: 'MXN-1000', quantity: 10 },
      { denominationId: 'MXN-500', quantity: 20 },
      { denominationId: 'MXN-200', quantity: 30 },
      { denominationId: 'MXN-100', quantity: 4 },
      { denominationId: 'MXN-50', quantity: 23 },
      { denominationId: 'MXN-20', quantity: 34 },
      { denominationId: 'MXN-10', quantity: 76 },
      { denominationId: 'MXN-5', quantity: 400 },
      { denominationId: 'MXN-2', quantity: 20 },
      { denominationId: 'MXN-1', quantity: 339 },
      { denominationId: 'MXN-0.50', quantity: 50 }
    ];
    /** The preview rejection captured in the recording, as Fineract returns it. */
    const missingContra = {
      status: 404,
      error: {
        developerMessage: 'The requested resource is not available.',
        httpStatusCode: '404',
        defaultUserMessage: 'The requested resource is not available.',
        userMessageGlobalisationCode: 'error.msg.resource.not.found',
        errors: [
          {
            developerMessage: 'Financial Activity account with for the financial Activity with Id 300 does not exist',
            defaultUserMessage: 'Financial Activity account with for the financial Activity with Id 300 does not exist',
            userMessageGlobalisationCode: 'error.msg.financialActivityAccount.not.found',
            parameterName: 'id',
            args: [{ value: 300 }]
          }
        ]
      }
    };

    function openMxn(permissions?: string[]): HTMLElement {
      fixture.destroy();
      if (permissions) {
        const auth = TestBed.inject(AuthenticationService);
        jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, permissions });
      }
      service.getCashAllocationContext
        .mockReset()
        .mockImplementation((_officeId, currencyCode) => of({ ...mxnContext, currencyCode: currencyCode ?? null }));
      fixture = TestBed.createComponent(CashAllocationComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      reported.forEach(({ denominationId, quantity }) =>
        component.denominations.controls
          .find((control) => control.controls.denominationId.value === denominationId)!
          .controls.quantity.setValue(quantity)
      );
      return fixture.nativeElement;
    }

    it('previews the reported MXN 31,394.00 opening with catalog identifiers, the context date and no cashier', () => {
      openMxn();

      expect(component.total).toBe('31394.00');
      component.preview();

      const request = service.previewCashAllocation.mock.calls[0][0];
      expect(request).toEqual({
        idempotencyKey: expect.any(String),
        operationType: 'SAFE_VAULT_OPENING',
        officeId: 1,
        businessDate: '2026-12-07',
        currencyCode: 'MXN',
        amount: '31394.00',
        denominations: reported
      });
      expect(request).not.toHaveProperty('sourceCashierId');
      expect(request).not.toHaveProperty('destinationCashierId');
      expect(request.denominations.reduce((pieces, line) => pieces + line.quantity, 0)).toBe(1006);
      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('names the missing opening balance contra mapping beside Preview, posts nothing and allows a new preview', () => {
      const element = openMxn();
      service.previewCashAllocation.mockReturnValueOnce(throwError(() => missingContra));

      component.preview();
      fixture.detectChanges();

      expect(component.errorMessage).toBe('cashAllocation.errors.accountingMapping');
      expect(component.accountingMapping).toBe('labels.accounting.financialActivity.openingBalancesTransferContra');
      expect(dialog.open).not.toHaveBeenCalled();
      expect(service.createCashAllocation).not.toHaveBeenCalled();
      const actionError = element.querySelector('[data-testid="cash-allocation-action-error"]');
      expect(actionError?.textContent).toContain('cashAllocation.errors.accountingMapping');
      expect(actionError?.nextElementSibling?.classList).toContain('actions');
      expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
      expect(element.querySelector('[data-testid="cash-allocation-request-accounting"]')).not.toBeNull();
      expect(element.querySelector('[data-testid="cash-allocation-configure-accounting"]')).toBeNull();
      expect(element.textContent).not.toContain('Financial Activity account with');
      expect(component.denominations.at(7).controls.quantity.value).toBe(400);
      const scroll = HTMLElement.prototype.scrollIntoView as jest.Mock;
      TestBed.tick();
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scroll.mock.contexts[0]).toBe(actionError?.nextElementSibling);

      component.preview();
      fixture.detectChanges();
      expect(service.previewCashAllocation).toHaveBeenCalledTimes(2);
      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(element.querySelector('[data-testid="cash-allocation-action-error"]')).toBeNull();
    });

    it.each([
      { granted: 'ALL_FUNCTIONS', linked: true },
      { granted: 'READ_FINANCIALACTIVITYACCOUNT CREATE_FINANCIALACTIVITYACCOUNT', linked: true },
      { granted: 'ALL_FUNCTIONS_READ CREATE_FINANCIALACTIVITYACCOUNT', linked: true },
      { granted: 'ALL_FUNCTIONS_READ', linked: false },
      { granted: 'READ_FINANCIALACTIVITYACCOUNT', linked: false }
    ])('with $granted offers the Financial Activity Mappings link: $linked', ({ granted, linked }) => {
      const element = openMxn([
        'READ_BASE_TELLER_CASH_ALLOCATION',
        'CREATE_BASE_TELLER_CASH_ALLOCATION',
        ...granted.split(' ')
      ]);
      service.previewCashAllocation.mockReturnValueOnce(throwError(() => missingContra));

      component.preview();
      fixture.detectChanges();

      const link = element.querySelector('[data-testid="cash-allocation-configure-accounting"]');
      expect(link?.getAttribute('href') ?? null).toBe(linked ? '/accounting/financial-activity-mappings' : null);
      expect(element.textContent).toContain(
        linked ? 'cashAllocation.guidance.configureAccounting' : 'cashAllocation.guidance.requestAccounting'
      );
    });

    it.each([
      { activity: 101, label: 'labels.accounting.financialActivity.cashAtMainVault' },
      { activity: 102, label: 'labels.accounting.financialActivity.cashAtTeller' },
      { activity: '300', label: 'labels.accounting.financialActivity.openingBalancesTransferContra' }
    ])('names financial activity $activity from the backend arguments', ({ activity, label }) => {
      openMxn();
      service.previewCashAllocation.mockReturnValueOnce(
        throwError(() => ({
          status: 404,
          error: {
            errors: [
              {
                userMessageGlobalisationCode: 'error.msg.financialActivityAccount.not.found',
                args: [{ value: activity }]
              }
            ]
          }
        }))
      );
      component.preview();
      expect(component.accountingMapping).toBe(label);
    });

    it.each([
      [[{ value: 999 }]],
      [[{ value: 'constructor' }]],
      [undefined]
    ])('falls back to the general accounting guidance for unknown arguments %j', (args) => {
      openMxn();
      service.previewCashAllocation.mockReturnValueOnce(
        throwError(() => ({
          status: 404,
          error: { errors: [{ userMessageGlobalisationCode: 'error.msg.financialActivityAccount.not.found', args }] }
        }))
      );
      component.preview();
      expect(component.errorMessage).toBe('cashAllocation.errors.accounting');
      expect(component.accountingMapping).toBe('');
    });

    it('names a mapping removed between preview and confirmation beside Preview without posting again', () => {
      const element = openMxn();
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      service.createCashAllocation.mockReturnValueOnce(throwError(() => missingContra));

      component.preview();
      fixture.detectChanges();

      expect(component.errorMessage).toBe('cashAllocation.errors.accountingMapping');
      expect(component.receipt).toBeUndefined();
      expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
      expect(component.canRetryPost).toBe(false);
      expect(element.querySelector('[data-testid="cash-allocation-action-error"]')?.textContent).toContain(
        'cashAllocation.errors.accountingMapping'
      );
      expect(component.denominations.at(0).controls.quantity.enabled).toBe(true);
    });

    it('keeps an unresolved post above the form with its same-transaction retry', () => {
      const element = openMxn();
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));

      component.preview();
      fixture.detectChanges();

      expect(component.canRetryPost).toBe(true);
      expect(element.querySelector('[data-testid="cash-allocation-action-error"]')).toBeNull();
      expect(element.querySelector('[data-testid="cash-allocation-error"]')).not.toBeNull();
      expect(element.textContent).toContain('cashAllocation.actions.retrySameTransaction');
    });

    it('reports a posted allocation with a failed receipt as recorded and only rereads the receipt', () => {
      service.getCashAllocation
        .mockReturnValueOnce(throwError(() => ({ status: 503, error: { defaultUserMessage: 'Service unavailable' } })))
        .mockReturnValueOnce(of(receipt));
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      enterCash();

      component.preview();
      fixture.detectChanges();

      const element: HTMLElement = fixture.nativeElement;
      expect(component.errorMessage).toBe('cashAllocation.errors.receipt');
      expect(element.querySelector('[data-testid="cash-allocation-recorded"]')?.textContent).toContain(
        'cashAllocation.guidance.recorded'
      );
      expect(element.textContent).not.toContain('cashAllocation.guidance.pending');
      expect(element.textContent).not.toContain('cashAllocation.actions.retrySameTransaction');
      expect(element.textContent).not.toContain('Service unavailable');

      component.retryPosting();

      expect(service.createCashAllocation).toHaveBeenCalledTimes(1);
      expect(service.getCashAllocation).toHaveBeenNthCalledWith(2, 77);
      expect(component.receipt).toEqual(receipt);
    });

    it('refreshes only the selected currency for a new operation after a completed opening', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      enterCash();
      component.preview();
      expect(component.receipt).toEqual(receipt);
      service.getCashAllocationContext
        .mockClear()
        .mockReturnValueOnce(
          of({ ...context, currencyCode: 'CRC', vaultBalance: '1200.75', currencies: [context.currencies[0]] })
        );

      component.newOperation();

      expect(service.getCashAllocationContext).toHaveBeenCalledTimes(1);
      expect(service.getCashAllocationContext).toHaveBeenCalledWith(1, 'CRC');
      expect(component.receipt).toBeUndefined();
      expect(component.context?.vaultBalance).toBe('1200.75');
      expect(component.currencyOptions.map((currency) => currency.code).join()).toBe('CRC,JPY');
      expect(component.denominations.controls.every((control) => control.controls.quantity.value === 0)).toBe(true);
      expect(component.canPreview).toBe(false);
    });

    it('rediscovers currencies for a new operation when the office changed after the opening', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      enterCash();
      component.preview();
      const auth = TestBed.inject(AuthenticationService);
      jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials()!, officeId: 2 });
      service.getCashAllocationContext
        .mockClear()
        .mockImplementation((_officeId, currencyCode) =>
          of({ ...context, officeId: 2, currencyCode: currencyCode ?? null, currencies: [context.currencies[1]] })
        );

      component.newOperation();

      expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(1, 2, undefined);
      expect(service.getCashAllocationContext).toHaveBeenNthCalledWith(2, 2, 'JPY');
      expect(component.currencyOptions.map((currency) => currency.code)).toEqual(['JPY']);
      expect(component.context?.officeId).toBe(2);
    });
  });

  describe('operation cards and context row (WEB-1739)', () => {
    /** Serves the context with the WEB-1747 day-state fields a current Savings Plugin returns. */
    function withDayState(extra: Partial<CashAllocationContext>): void {
      service.getCashAllocationContext.mockImplementation((_officeId, currencyCode) =>
        of({
          ...context,
          ...extra,
          currencyCode: currencyCode ?? null,
          currencies: currencyCode
            ? context.currencies.filter((currency) => currency.code === currencyCode)
            : context.currencies
        })
      );
      restart();
    }

    function card(id: string): HTMLButtonElement {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector(`[data-testid="cash-allocation-card-${id}"]`);
    }

    it('shows why supplies wait for the vault while it is closed', () => {
      withDayState({ vaultOpenedToday: false, vaultBalance: '0.00' });
      expect(component.operationType).toBe('SAFE_VAULT_OPENING');
      expect(card('SAFE_VAULT_OPENING').disabled).toBe(false);
      expect(card('SAFE_VAULT_OPENING').getAttribute('aria-checked')).toBe('true');
      for (const id of [
        'HEAD_CASHIER_ALLOCATION',
        'OPERATIONAL_TELLER_ALLOCATION'
      ]) {
        expect(card(id).disabled).toBe(true);
        expect(card(id).textContent).toContain('cashAllocation.cards.requiresOpenVault');
      }
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-vault-status"]').textContent).toContain(
        'cashAllocation.vault.closed'
      );
    });

    it('moves to the head cashier supply once the vault was opened today', () => {
      withDayState({ vaultOpenedToday: true });
      expect(component.operationType).toBe('HEAD_CASHIER_ALLOCATION');
      expect(card('SAFE_VAULT_OPENING').disabled).toBe(true);
      expect(card('SAFE_VAULT_OPENING').textContent).toContain('cashAllocation.cards.doneToday');
      expect(card('HEAD_CASHIER_ALLOCATION').getAttribute('aria-checked')).toBe('true');
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-available"]').textContent).toContain(
        '1000.00 CRC'
      );
    });

    it('marks the head cashier supply as done today with its amount', () => {
      withDayState({
        vaultOpenedToday: true,
        cashiers: [
          { ...context.cashiers[0], dayStatus: 'SUPPLIED', suppliedAmount: '2000.00' },
          context.cashiers[1]
        ]
      });
      expect(component.cardState(component.operationCards[1])).toEqual({
        disabled: false,
        doneKey: 'cashAllocation.cards.suppliedToday',
        params: { amount: '2000.00', currency: 'CRC' }
      });
    });

    it('requires a funded head cashier for the operational teller supply', () => {
      withDayState({ vaultOpenedToday: true, cashiers: [context.cashiers[1]] });
      expect(card('OPERATIONAL_TELLER_ALLOCATION').disabled).toBe(true);
      expect(card('OPERATIONAL_TELLER_ALLOCATION').textContent).toContain('cashAllocation.cards.requiresHeadCashier');
    });

    it('requires a supplied head cashier, not any head cashier, for the operational teller supply', () => {
      withDayState({
        vaultOpenedToday: true,
        cashiers: [
          { ...context.cashiers[0], dayStatus: 'NOT_SUPPLIED' },
          context.cashiers[1]
        ]
      });
      expect(card('OPERATIONAL_TELLER_ALLOCATION').disabled).toBe(true);
      withDayState({
        vaultOpenedToday: true,
        cashiers: [
          { ...context.cashiers[0], dayStatus: 'SUPPLIED' },
          context.cashiers[1]
        ]
      });
      expect(card('OPERATIONAL_TELLER_ALLOCATION').disabled).toBe(false);
    });

    it('keeps the vault restock card disabled while the vault context is not loaded', () => {
      withDayState({ vaultOpenedToday: true });
      component.canRestockVault = true;
      expect(component.cardState(component.operationCards[3]).disabled).toBe(false);
      component.context = undefined;
      expect(component.cardState(component.operationCards[3]).disabled).toBe(true);
    });

    it('switches operation from a card and clears the previous cashiers', () => {
      withDayState({ vaultOpenedToday: true });
      component.allocationForm.patchValue({ destinationCashierId: 10 });
      card('OPERATIONAL_TELLER_ALLOCATION').click();
      expect(component.operationType).toBe('OPERATIONAL_TELLER_ALLOCATION');
      expect(component.allocationForm.controls.destinationCashierId.value).toBeNull();
      component.allocationForm.patchValue({ sourceCashierId: 10 });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-available"]').textContent).toContain(
        '500.00 CRC'
      );
    });

    it('ignores a disabled card and keeps the operation while a request is reviewed', () => {
      withDayState({ vaultOpenedToday: false });
      component.selectOperation(component.operationCards[1]);
      expect(component.operationType).toBe('SAFE_VAULT_OPENING');
      component.allocationForm.disable();
      withDayState({ vaultOpenedToday: true });
      component.allocationForm.disable();
      component.selectOperation(component.operationCards[2]);
      expect(component.operationType).not.toBe('OPERATIONAL_TELLER_ALLOCATION');
    });

    it('links the vault restock card to the vault cash deposit page for users who can read the vault', () => {
      const credentials = TestBed.inject(AuthenticationService).getCredentials as jest.Mock;
      credentials.mockReturnValue({
        officeId: 1,
        userId: 1453,
        permissions: [
          'READ_BASE_TELLER_CASH_ALLOCATION',
          'CREATE_BASE_TELLER_CASH_ALLOCATION',
          'ALL_FUNCTIONS_READ'
        ]
      });
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      withDayState({ vaultOpenedToday: true });
      card('VAULT_RESTOCK').click();
      expect(navigate).toHaveBeenCalledWith(['/organization/base-teller/vault-cash-deposit']);
    });

    it('says the vault restock page can only preview a deposit', () => {
      (TestBed.inject(AuthenticationService).getCredentials as jest.Mock).mockReturnValue({
        officeId: 1,
        userId: 1453,
        permissions: [
          'READ_BASE_TELLER_CASH_ALLOCATION',
          'CREATE_BASE_TELLER_CASH_ALLOCATION',
          'ALL_FUNCTIONS_READ'
        ]
      });
      withDayState({ vaultOpenedToday: true });
      expect(
        (
          fixture.nativeElement.querySelector('[data-testid="cash-allocation-restock-preview-only"]') as HTMLElement
        ).textContent?.trim()
      ).toBe('visibilitycashAllocation.cards.previewOnly');
    });

    it('shows the accounting-mapping default in the closed funding source selector', async () => {
      withDayState({ vaultOpenedToday: false, fundingSources: [{ id: 4, name: 'Fondeo inicial del banco' }] });
      expect(component.allocationForm.controls.fundingSourceId.value).toBeNull();
      await Promise.resolve();
      fixture.detectChanges();
      expect(
        (
          fixture.nativeElement.querySelector('[data-testid="cash-allocation-funding-source"]') as HTMLElement
        ).textContent?.trim()
      ).toContain('cashAllocation.labels.openingBalances');
    });

    it('disables the vault restock card without the vault permission', () => {
      withDayState({ vaultOpenedToday: true });
      expect(card('VAULT_RESTOCK').disabled).toBe(true);
      expect(card('VAULT_RESTOCK').textContent).toContain('cashAllocation.cards.noVaultPermission');
    });

    it('keeps every allocation card available on a deployment that does not report the vault state', () => {
      fixture.detectChanges();
      expect(component.vaultOpened).toBeUndefined();
      expect(card('SAFE_VAULT_OPENING').disabled).toBe(false);
      expect(card('HEAD_CASHIER_ALLOCATION').disabled).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-vault-status"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-funding-source"]')).toBeNull();
    });

    it('sends the chosen funding source only with a vault opening', () => {
      withDayState({
        vaultOpenedToday: false,
        fundingSources: [
          { id: 4, name: 'Fondeo inicial del banco' },
          { id: 5, name: 'Traspaso de sucursal' }
        ]
      });
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-funding-source"]')).toBeTruthy();
      component.allocationForm.controls.fundingSourceId.setValue(4);
      enterCash();
      component.preview();
      expect(service.previewCashAllocation.mock.calls.at(-1)?.[0].fundingSourceId).toBe(4);

      component.allocationForm.controls.fundingSourceId.setValue(null);
      component.preview();
      expect(service.previewCashAllocation.mock.calls.at(-1)?.[0]).not.toHaveProperty('fundingSourceId');
    });

    it('drops a funding source that is no longer offered after a reload', () => {
      withDayState({ vaultOpenedToday: false, fundingSources: [{ id: 4, name: 'Fondeo inicial del banco' }] });
      component.allocationForm.controls.fundingSourceId.setValue(4);
      service.getCashAllocationContext.mockReturnValue(
        of({ ...context, vaultOpenedToday: false, fundingSources: [], currencies: [context.currencies[0]] })
      );
      component.retryContext();
      expect(component.allocationForm.controls.fundingSourceId.value).toBeNull();
    });

    it('shows the count step while the operation is prepared and the confirmation step with the receipt', () => {
      fixture.detectChanges();
      const current = () =>
        Array.from(
          fixture.nativeElement.querySelectorAll('[data-testid="cash-allocation-progress-step"]') as NodeListOf<Element>
        ).findIndex((step) => step.getAttribute('aria-current') === 'step') + 1;
      expect(current()).toBe(2);
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      enterCash();
      component.preview();
      fixture.detectChanges();
      expect(component.receipt).toEqual(receipt);
      expect(current()).toBe(3);
    });
  });

  describe('denomination tiles (WEB-1739)', () => {
    function tile(id: string): HTMLElement {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector(`[data-testid="cash-allocation-tile-${id}"]`);
    }

    /** Re-renders after a change made in code rather than through the DOM; the component is OnPush. */
    function render(): void {
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
    }

    /** The totals row as "label amount" pairs. */
    function totals(): string {
      render();
      const items = fixture.nativeElement.querySelectorAll(
        '[data-testid="cash-allocation-totals"] > div'
      ) as NodeListOf<HTMLElement>;
      return Array.from(items)
        .map(
          (item) =>
            `${item.querySelector('span')?.textContent?.trim()} ${item.querySelector('strong')?.textContent?.trim()}`
        )
        .join(' | ');
    }

    function withFund(standardFund: CashAllocationContext['standardFund']): void {
      service.getCashAllocationContext.mockImplementation((_officeId, currencyCode) =>
        of({
          ...context,
          standardFund,
          currencyCode: currencyCode ?? null,
          currencies: currencyCode
            ? context.currencies.filter((currency) => currency.code === currencyCode)
            : context.currencies
        })
      );
      restart();
    }

    it('groups bills and coins and shows each face value with the currency symbol', () => {
      fixture.detectChanges();
      const headings = Array.from(fixture.nativeElement.querySelectorAll('.group-label') as NodeListOf<Element>).map(
        (heading) => heading.textContent?.trim()
      );
      expect(headings).toEqual([
        'cashAllocation.count.billsHeading',
        'cashAllocation.count.coinsHeading'
      ]);
      expect(tile('crc-note-100').querySelector('.face')?.textContent?.trim()).toBe('₡100');
      expect(tile('crc-coin-025').querySelector('.face')?.textContent?.trim()).toBe('₡0.25');
      expect(tile('crc-coin-025').classList).toContain('coin');
    });

    it('steps quantities with the + and − buttons without going below zero', () => {
      const note = tile('crc-note-100');
      const decrease = note.querySelector('[data-testid="cash-allocation-decrease"]') as HTMLButtonElement;
      const increase = note.querySelector('[data-testid="cash-allocation-increase"]') as HTMLButtonElement;
      expect(decrease.disabled).toBe(true);
      increase.click();
      increase.click();
      expect(component.denominations.at(0).controls.quantity.value).toBe(2);
      expect(tile('crc-note-100').classList).toContain('filled');
      expect(tile('crc-note-100').querySelector('.tile-subtotal')?.textContent?.trim()).toBe('₡200.00');
      (tile('crc-note-100').querySelector('[data-testid="cash-allocation-decrease"]') as HTMLButtonElement).click();
      expect(component.denominations.at(0).controls.quantity.value).toBe(1);
      component.denominations.at(1).controls.quantity.setValue(1.5);
      component.step(component.denominations.at(1), 1);
      expect(component.denominations.at(1).controls.quantity.value).toBe(1);
      component.step(component.denominations.at(1), -1);
      component.step(component.denominations.at(1), -1);
      expect(component.denominations.at(1).controls.quantity.value).toBe(0);
    });

    it('labels the stepper buttons and the quantity input with the face value', () => {
      const note = tile('crc-note-100');
      expect(note.querySelector('[data-testid="cash-allocation-increase"]')?.getAttribute('aria-label')).toBe(
        'cashAllocation.count.increase'
      );
      expect(note.querySelector('input')?.getAttribute('aria-label')).toBe('cashAllocation.count.quantityOf');
    });

    it('totals bills, coins, pieces and the opening amount exactly', () => {
      enterCash();
      expect(totals()).toContain('cashAllocation.count.bills ₡200.00');
      expect(totals()).toContain('cashAllocation.count.coins ₡0.75');
      expect(totals()).toContain('cashAllocation.count.pieces 5');
      expect(totals()).toContain('cashAllocation.count.openingAmount ₡200.75');
      component.allocationForm.controls.operationType.setValue('HEAD_CASHIER_ALLOCATION');
      expect(totals()).toContain('cashAllocation.count.transferAmount ₡200.75');
    });

    it('formats large amounts from the exact decimal with digit grouping', () => {
      expect(component.formatAmount('12345678901234.5')).toBe('₡12,345,678,901,234.50');
      expect(component.formatAmount('1000.00', true)).toBe('₡1,000');
      expect(component.formatAmount('0.25', true)).toBe('₡0.25');
      expect(component.formatAmount(null)).toBe('');
    });

    it('writes the decimals in the same digits as the whole part', () => {
      (TestBed.inject(SettingsService) as unknown as { language: { code: string } }).language = { code: 'ne-NE' };
      const digits = new Intl.NumberFormat('ne-NE').format(1234);
      const fraction = new Intl.NumberFormat('ne-NE', { minimumIntegerDigits: 2, useGrouping: false }).format(50);
      expect(component.formatAmount('1234.5').endsWith(fraction)).toBe(true);
      expect(component.formatAmount('1234.5')).toContain(digits);
    });

    it('clears the count, and offers Clear only when something is counted', () => {
      const clear = () =>
        fixture.nativeElement.querySelector('[data-testid="cash-allocation-clear"]') as HTMLButtonElement;
      fixture.detectChanges();
      expect(clear().disabled).toBe(true);
      enterCash();
      render();
      expect(clear().disabled).toBe(false);
      clear().click();
      expect(component.denominations.controls.map((control) => control.controls.quantity.value)).toEqual([
        0,
        0
      ]);
    });

    it('fills a vault opening with the standard fund, matching identifiers regardless of case', () => {
      withFund({ amount: '300.00', denominations: [{ denominationId: 'CRC-NOTE-100', quantity: 3 }] });
      enterCash();
      const button = () =>
        fixture.nativeElement.querySelector('[data-testid="cash-allocation-standard-fund"]') as HTMLButtonElement;
      fixture.detectChanges();
      expect(button().textContent).toContain('cashAllocation.actions.standardFund');
      button().click();
      expect(component.denominations.controls.map((control) => control.controls.quantity.value)).toEqual([
        3,
        0
      ]);
      expect(component.total).toBe('300.00');
    });

    it('does not offer the standard fund outside a vault opening or with a denomination missing here', () => {
      withFund({ amount: '300.00', denominations: [{ denominationId: 'crc-note-100', quantity: 3 }] });
      component.allocationForm.controls.operationType.setValue('HEAD_CASHIER_ALLOCATION');
      render();
      expect(fixture.nativeElement.querySelector('[data-testid="cash-allocation-standard-fund"]')).toBeNull();

      withFund({ amount: '300.00', denominations: [{ denominationId: 'crc-note-500', quantity: 1 }] });
      expect(component.standardFund).toBeUndefined();
      component.applyStandardFund();
      expect(component.hasCount).toBe(false);
    });
  });

  describe('summary panel and footer (WEB-1739)', () => {
    function withContext(extra: Partial<CashAllocationContext>): void {
      service.getCashAllocationContext.mockImplementation((_officeId, currencyCode) =>
        of({
          ...context,
          ...extra,
          currencyCode: currencyCode ?? null,
          currencies: currencyCode
            ? context.currencies.filter((currency) => currency.code === currencyCode)
            : context.currencies
        })
      );
      restart();
    }

    function render(): void {
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
    }

    function text(testId: string): string {
      render();
      return (
        (fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null)?.textContent ?? ''
      )
        .replace(/\s+/g, ' ')
        .trim();
    }

    function checks(): Array<{ state: string; text: string }> {
      render();
      return Array.from(
        fixture.nativeElement.querySelectorAll('[data-testid="cash-allocation-checks"] li') as NodeListOf<HTMLElement>
      ).map((item) => ({ state: item.className, text: item.querySelector('span')!.textContent!.trim() }));
    }

    it('shows the vault before and after the opening', () => {
      enterCash();
      expect(text('cash-allocation-summary')).toContain('₡1,000.00');
      expect(text('cash-allocation-summary-after')).toBe('₡1,200.75');
    });

    it('measures the vault after the opening against its limit', () => {
      withContext({ vaultOpenedToday: false, vaultLimit: '2000' });
      enterCash();
      expect(component.usagePercent).toBe(60);
      expect(text('cash-allocation-usage')).toContain('cashAllocation.summary.vaultLimit');
      expect(text('cash-allocation-usage')).toContain('60%');
      expect(checks()).toContainEqual({ state: 'ok', text: 'cashAllocation.checks.withinLimit' });
    });

    it('flags an opening that would exceed the vault limit', () => {
      withContext({ vaultOpenedToday: false, vaultLimit: '1100' });
      enterCash();
      expect(component.overVaultLimit).toBe(true);
      render();
      const usage = fixture.nativeElement.querySelector('[data-testid="cash-allocation-usage"]') as HTMLElement;
      expect(usage.classList).toContain('over');
      expect(usage.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('100');
      expect(checks()).toContainEqual({ state: 'error', text: 'cashAllocation.checks.overLimit' });
    });

    it('flags an opening just past the vault limit, which the rounded percentage would hide', () => {
      withContext({ vaultOpenedToday: false, vaultLimit: '1200.74' });
      enterCash();
      expect(component.usagePercent).toBe(100);
      expect(component.overVaultLimit).toBe(true);
      expect(checks()).toContainEqual({ state: 'error', text: 'cashAllocation.checks.overLimit' });

      withContext({ vaultOpenedToday: false, vaultLimit: '1200.75' });
      enterCash();
      expect(component.overVaultLimit).toBe(false);
    });

    it('lists the opening rules and the missing second custodian when dual control is on', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: true });
      expect(checks()).toEqual([
        { state: 'ok', text: 'cashAllocation.checks.noOpeningToday' },
        { state: 'ok', text: 'cashAllocation.checks.denominations' },
        { state: 'pending', text: 'cashAllocation.checks.custodianMissing' }
      ]);
      render();
      const second = fixture.nativeElement.querySelector('[data-testid="cash-allocation-second-signer"]');
      expect(second.classList).toContain('required');
      expect(second.textContent).toContain('cashAllocation.summary.requiredOpening');
    });

    it('marks the second custodian optional while dual control is off', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: false });
      expect(text('cash-allocation-second-signer')).toContain('cashAllocation.summary.optional');
      expect(checks().map((check) => check.text)).not.toContain('cashAllocation.checks.custodianMissing');
    });

    it('follows the source of a supply and checks the amount against it', () => {
      withContext({ vaultOpenedToday: true });
      enterCash();
      expect(component.operationType).toBe('HEAD_CASHIER_ALLOCATION');
      expect(component.summaryBalance).toEqual({ before: '1000.00', after: '799.25' });
      expect(component.usagePercent).toBe(20);
      expect(checks()[0]).toEqual({ state: 'ok', text: 'cashAllocation.checks.withinSource' });
      component.denominations.at(0).controls.quantity.setValue(20);
      expect(checks()[0]).toEqual({ state: 'error', text: 'cashAllocation.checks.overSource' });
    });

    it('names the preparing user from their staff record and shows their initials', () => {
      const credentials = TestBed.inject(AuthenticationService).getCredentials as jest.Mock;
      credentials.mockReturnValue({
        officeId: 1,
        userId: 1453,
        username: 'mramirez',
        staffDisplayName: 'Marisol Ramírez',
        permissions: ['READ_BASE_TELLER_CASH_ALLOCATION']
      });
      expect(component.currentUserName).toBe('Marisol Ramírez');
      expect(component.initials(component.currentUserName)).toBe('MR');
      credentials.mockReturnValue({ officeId: 1, userId: 1453, username: 'mramirez', permissions: [] });
      expect(component.currentUserName).toBe('mramirez');
    });

    it('states the opening rule and points to the operations that add cash later', () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', {
        cashAllocation: {
          rules: { SAFE_VAULT_OPENING: 'Later use <strong>{{head}}</strong> or <strong>{{restock}}</strong>.' },
          cards: {
            HEAD_CASHIER_ALLOCATION: { title: 'Head supply' },
            VAULT_RESTOCK: { title: 'Vault restock' }
          }
        }
      });
      translate.use('en');
      render();
      const rule = fixture.nativeElement.querySelector('[data-testid="cash-allocation-rule"] p') as HTMLElement;
      expect(rule.innerHTML).toBe('Later use <strong>Head supply</strong> or <strong>Vault restock</strong>.');
    });

    it('shows the amount about to be committed next to Review and confirm', () => {
      enterCash();
      expect(text('cash-allocation-footer-summary')).toBe('cashAllocation.footer.opening ₡200.75 · CRC');
      render();
      const submit = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(submit.textContent).toContain('cashAllocation.actions.review');
      expect(submit.disabled).toBe(false);
    });

    it('cancels back to the Base Teller workspace, but not while a request may be posted', () => {
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      (fixture.nativeElement.querySelector('[data-testid="cash-allocation-cancel"]') as HTMLButtonElement).click();
      expect(navigate).toHaveBeenCalledWith(['/organization/base-teller']);
      navigate.mockClear();
      component.isPosting = true;
      component.cancel();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('head cashier supply (WEB-1740)', () => {
    const [
      head,
      operational
    ] = context.cashiers;

    /** The vault is open and holds 3 notes and no coins, unless `extra` says otherwise. */
    function supply(extra: Partial<CashAllocationContext> = {}): void {
      service.getCashAllocationContext.mockImplementation((_officeId, currencyCode) =>
        of({
          ...context,
          vaultOpenedToday: true,
          vaultHoldings: [
            { denominationId: 'CRC-NOTE-100', quantity: 3 },
            { denominationId: 'crc-coin-025', quantity: 0 }
          ],
          ...extra,
          currencyCode: currencyCode ?? null,
          currencies: currencyCode
            ? context.currencies.filter((currency) => currency.code === currencyCode)
            : context.currencies
        })
      );
      restart();
      expect(component.operationType).toBe('HEAD_CASHIER_ALLOCATION');
    }

    function render(): void {
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
    }

    function find(testId: string, parent: ParentNode = fixture.nativeElement): HTMLElement | null {
      render();
      return parent.querySelector(`[data-testid="${testId}"]`);
    }

    function text(testId: string, parent?: ParentNode): string {
      return (find(testId, parent)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    }

    /** The text of each element inside, in page order; adjacent elements have no space between them in textContent. */
    function parts(testId: string, selector: string): string[] {
      return Array.from(find(testId)!.querySelectorAll(selector)).map((item) => item.textContent!.trim());
    }

    function setQuantity(index: number, quantity: number | null): void {
      component.denominations.at(index).controls.quantity.setValue(quantity);
    }

    function checks(): Array<{ state: string; text: string }> {
      return Array.from(find('cash-allocation-checks')!.querySelectorAll('li')).map((item) => ({
        state: item.className,
        text: item.querySelector('span')!.textContent!.trim()
      }));
    }

    const note = () => find('cash-allocation-tile-crc-note-100')!;
    const increase = () => find('cash-allocation-increase', note()) as HTMLButtonElement;
    const held = () => find('cash-allocation-held', note())!;

    describe('Transfer to', () => {
      /** Opens the drop-down and returns each option's text and whether it is disabled. */
      function options(): Array<{ text: string; disabled: boolean }> {
        render();
        const select = fixture.debugElement
          .queryAll(By.directive(MatSelect))
          .find((item) => item.nativeElement.getAttribute('data-testid') === 'cash-allocation-transfer-to')!;
        (select.componentInstance as MatSelect).open();
        render();
        return (select.componentInstance as MatSelect).options.map((option) => ({
          text: (option._getHostElement().textContent ?? '').replace(/\s+/g, ' ').trim(),
          disabled: option.disabled
        }));
      }

      it('shows who runs each register, its status and its balance, and offers only those that can receive', () => {
        supply({
          cashiers: [
            { ...head, dayStatus: 'SUPPLIED' },
            { ...operational, dayStatus: 'NOT_SUPPLIED' },
            { ...operational, cashierId: 12, cashierName: 'Late Teller', dayStatus: 'CLOSED', currentBalance: '20' },
            {
              ...operational,
              cashierId: 13,
              cashierName: 'Yesterday Teller',
              dayStatus: 'NOT_SUPPLIED',
              previousUnclosedBusinessDate: '2026-09-25'
            }
          ],
          unassignedTellers: [{ tellerId: 104, tellerName: 'Empty Window' }]
        });
        expect(options()).toEqual([
          { text: 'Head Cashier — Head Window cashAllocation.registers.open · ₡500.00', disabled: false },
          {
            text: 'Operational Teller — Teller Window cashAllocation.registers.opensWithSupply · ₡0.00',
            disabled: false
          },
          { text: 'Late Teller — Teller Window cashAllocation.registers.closed · ₡20.00', disabled: true },
          {
            text: 'Yesterday Teller — Teller Window cashAllocation.registers.previousDayOpen · ₡0.00',
            disabled: false
          },
          { text: 'Empty WindowcashAllocation.registers.unassigned', disabled: true }
        ]);
      });

      it('shows only the balance when the deployment does not report the day status', () => {
        supply();
        expect(options()).toEqual([
          { text: 'Head Cashier — Head Window ₡500.00', disabled: false },
          { text: 'Operational Teller — Teller Window ₡0.00', disabled: false }
        ]);
      });

      it('does not review a supply to a closed register', () => {
        supply({
          cashiers: [
            { ...head, dayStatus: 'CLOSED' },
            operational
          ]
        });
        setQuantity(0, 1);
        component.allocationForm.controls.destinationCashierId.setValue(10);
        expect(component.canPreview).toBe(false);
        expect(checks()).toContainEqual({ state: 'error', text: 'cashAllocation.checks.registerClosed' });
        component.allocationForm.controls.destinationCashierId.setValue(11);
        expect(component.canPreview).toBe(true);
      });
    });

    describe('tiles', () => {
      it('shows what the vault holds and stops + there', () => {
        supply();
        expect(held().textContent).toContain('cashAllocation.count.inVault');
        expect(note().classList).toContain('unused');
        expect(component.heldPieces(component.denominations.at(0))).toBe(3);
        increase().click();
        increase().click();
        expect(note().classList).not.toContain('unused');
        expect(held().classList).not.toContain('used-up');
        increase().click();
        expect(component.denominations.at(0).controls.quantity.value).toBe(3);
        expect(held().classList).toContain('used-up');
        expect(increase().disabled).toBe(true);
        component.step(component.denominations.at(0), 1);
        expect(component.denominations.at(0).controls.quantity.value).toBe(3);
      });

      it('keeps a typed quantity above what the vault holds, says so and blocks the review', () => {
        supply({ signatureRequired: true });
        component.allocationForm.controls.destinationCashierId.setValue(10);
        setQuantity(0, 3);
        expect(component.canRequestSignature).toBe(true);
        setQuantity(0, 4);
        expect(component.denominations.at(0).controls.quantity.value).toBe(4);
        expect(component.insufficientSourceBalance).toBe(false);
        expect(held().textContent).toContain('cashAllocation.count.onlyInVault');
        expect(held().classList).toContain('exceeded');
        expect(note().querySelector('input')!.getAttribute('aria-invalid')).toBe('true');
        expect(component.canRequestSignature).toBe(false);
        expect(component.canPreview).toBe(false);
        expect(checks()).toContainEqual({ state: 'error', text: 'cashAllocation.checks.notEnoughPieces' });
      });

      it('locks a denomination the vault does not hold until a leftover quantity is cleared', () => {
        supply({ vaultHoldings: [{ denominationId: 'crc-coin-025', quantity: 40 }] });
        const input = () => note().querySelector('input') as HTMLInputElement;
        expect(note().classList).toContain('none-held');
        expect(input().readOnly).toBe(true);
        expect(increase().disabled).toBe(true);
        setQuantity(0, 2);
        expect(note().classList).not.toContain('none-held');
        expect(input().readOnly).toBe(false);
        expect(held().classList).toContain('exceeded');
        setQuantity(0, null);
        expect(note().classList).not.toContain('none-held');
        expect(input().readOnly).toBe(false);
      });

      it('replaces the coin tiles with one line when the vault holds no coins', () => {
        supply();
        expect(find('cash-allocation-no-coins')).not.toBeNull();
        expect(find('cash-allocation-tile-crc-coin-025')).toBeNull();
        // Coins counted for another operation stay visible, so the total never hides them.
        setQuantity(1, 2);
        expect(find('cash-allocation-no-coins')).toBeNull();
        expect(find('cash-allocation-tile-crc-coin-025')).not.toBeNull();
        expect(component.exceedsHeldPieces).toBe(true);
      });

      it.each([
        [
          'null',
          null
        ],
        [
          'absent',
          undefined
        ],
        [
          'invalid',
          [{ denominationId: 'crc-note-100', quantity: -1 }]
        ]
      ])('checks only the total when the vault composition is %s', (_name, vaultHoldings) => {
        supply({ vaultHoldings });
        component.allocationForm.controls.destinationCashierId.setValue(10);
        expect(find('cash-allocation-pieces-unknown')).not.toBeNull();
        expect(find('cash-allocation-held')).toBeNull();
        expect(find('cash-allocation-tile-crc-coin-025')).not.toBeNull();
        setQuantity(0, 9);
        expect(checks()).toContainEqual({ state: 'pending', text: 'cashAllocation.checks.piecesUnknown' });
        expect(component.canPreview).toBe(true);
        setQuantity(0, 11);
        expect(component.canPreview).toBe(false);
      });

      it('does not measure the other operations against the vault', () => {
        supply();
        component.allocationForm.controls.operationType.setValue('OPERATIONAL_TELLER_ALLOCATION');
        setQuantity(0, 4);
        expect(find('cash-allocation-held')).toBeNull();
        expect(find('cash-allocation-no-coins')).toBeNull();
        expect(find('cash-allocation-pieces-unknown')).toBeNull();
        expect(component.exceedsHeldPieces).toBe(false);
        expect(text('cash-allocation-totals')).toContain('cashAllocation.count.bills');
      });
    });

    it('totals what stays in the vault and what the register receives', () => {
      supply();
      setQuantity(0, 2);
      expect(parts('cash-allocation-totals', 'span, strong')).toEqual([
        'cashAllocation.count.pieces',
        '2',
        'cashAllocation.count.staysInVault',
        '₡800.00',
        'cashAllocation.count.registerReceives',
        '₡200.00',
        'cashAllocation.count.transferAmount',
        '₡200.00'
      ]);
    });

    it('shows the vault and, once chosen, the register before and after', () => {
      supply();
      setQuantity(0, 2);
      expect(text('cash-allocation-summary-after')).toBe('₡800.00');
      expect(find('cash-allocation-register-after')).toBeNull();
      component.allocationForm.controls.destinationCashierId.setValue(10);
      expect(text('cash-allocation-register-after')).toBe('₡700.00');
      expect(parts('cash-allocation-movements', '.movement-name')).toEqual([
        'cashAllocation.labels.vault',
        'Head Window'
      ]);
      expect(component.usagePercent).toBe(20);
    });

    it('lists the balance, the pieces, the register and the signature', () => {
      supply({
        signatureRequired: true,
        cashiers: [
          head,
          { ...operational, previousUnclosedBusinessDate: '2026-09-25' }
        ]
      });
      setQuantity(0, 1);
      expect(checks()).toEqual([
        { state: 'ok', text: 'cashAllocation.checks.withinSource' },
        { state: 'ok', text: 'cashAllocation.checks.enoughPieces' },
        { state: 'pending', text: 'cashAllocation.checks.registerMissing' },
        { state: 'pending', text: 'cashAllocation.checks.receiverMissing' }
      ]);
      component.allocationForm.controls.destinationCashierId.setValue(10);
      expect(checks()[2]).toEqual({ state: 'ok', text: 'cashAllocation.checks.registerReady' });
      component.allocationForm.controls.destinationCashierId.setValue(11);
      expect(checks()[2]).toEqual({ state: 'error', text: 'cashAllocation.checks.registerPreviousDay' });
    });
  });

  describe('second signature (WEB-1739)', () => {
    const custodians = [{ userId: 8, displayName: 'Ana Custodia' }];

    function withContext(extra: Partial<CashAllocationContext>): void {
      service.getCashAllocationContext.mockImplementation((_officeId, currencyCode) =>
        of({
          ...context,
          ...extra,
          currencyCode: currencyCode ?? null,
          currencies: currencyCode
            ? context.currencies.filter((currency) => currency.code === currencyCode)
            : context.currencies
        })
      );
      restart();
    }

    function render(): void {
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
    }

    function element(testId: string): HTMLElement | null {
      render();
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    function text(testId: string): string {
      return (element(testId)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    }

    function checkTexts(): string[] {
      render();
      return Array.from(
        fixture.nativeElement.querySelectorAll(
          '[data-testid="cash-allocation-checks"] li span'
        ) as NodeListOf<HTMLElement>
      ).map((item) => item.textContent!.trim());
    }

    function askCustodian(): void {
      withContext({ vaultOpenedToday: false, signatureRequired: true, custodians });
      enterCash();
      component.custodianControl.setValue(8);
      (element('cash-allocation-signature-request') as HTMLButtonElement).click();
    }

    it('asks the chosen custodian to sign the counted opening and holds the review', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: true, custodians });
      expect(component.canRequestSignature).toBe(false);
      enterCash();
      expect(component.canRequestSignature).toBe(false);
      expect(element('cash-allocation-custodian')).not.toBeNull();
      component.custodianControl.setValue(8);
      expect(component.canRequestSignature).toBe(true);
      expect(text('cash-allocation-second-signer')).toContain('Ana Custodia');

      (element('cash-allocation-signature-request') as HTMLButtonElement).click();

      expect(service.requestCashAllocationSignature).toHaveBeenCalledWith(
        expect.objectContaining({
          operationType: 'SAFE_VAULT_OPENING',
          amount: '200.75',
          idempotencyKey: expect.any(String)
        }),
        8
      );
      expect(component.signaturePending).toBe(true);
      expect(text('cash-allocation-signature-status')).toBe('cashAllocation.signature.waiting');
      expect(element('cash-allocation-signature-request')).toBeNull();
      expect(element('cash-allocation-signature-withdraw')).not.toBeNull();
      expect(component.canPreview).toBe(false);
      expect(text('cash-allocation-signature-hint')).toBe('cashAllocation.signature.reviewLocked');
      expect(checkTexts()).toContain('cashAllocation.checks.signaturePending');
    });

    it('follows the request and reviews the allocation with the approved signature', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        const asked = service.requestCashAllocationSignature.mock.calls[0][0];
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        expect(service.getCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
        expect(component.signatureApproved).toBe(true);
        expect(component.canPreview).toBe(true);
        expect(element('cash-allocation-signature-hint')).toBeNull();
        expect(checkTexts()).toContain('cashAllocation.checks.custodianSigned');

        component.preview();
        expect(service.previewCashAllocation).toHaveBeenCalledWith(
          expect.objectContaining({ idempotencyKey: asked.idempotencyKey, signatureRequestId: 31 })
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps following an approval and locks the review again when the server lets it expire', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValue(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS * 3);
        expect(service.getCashAllocationSignatureRequest).toHaveBeenCalledTimes(3);
        expect(component.canPreview).toBe(true);

        service.getCashAllocationSignatureRequest.mockReturnValue(of({ ...signatureRequest, status: 'EXPIRED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        expect(component.signatureApproved).toBe(false);
        expect(component.canPreview).toBe(false);
        expect(text('cash-allocation-signature-status')).toBe('cashAllocation.signature.expired');
        expect(text('cash-allocation-signature-request')).toContain('cashAllocation.signature.askAgain');

        jest.advanceTimersByTime(SIGNATURE_POLL_MS * 3);
        expect(service.getCashAllocationSignatureRequest).toHaveBeenCalledTimes(4);
      } finally {
        jest.useRealTimers();
      }
    });

    it('rereads the approval when the preview refuses its signature', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        service.previewCashAllocation.mockReturnValueOnce(
          throwError(() => ({
            status: 403,
            error: {
              errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.signature.invalid' }]
            }
          }))
        );
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'CANCELLED' }));
        component.preview();
        expect(component.signatureApproved).toBe(false);
        expect(text('cash-allocation-signature-status')).toBe('cashAllocation.signature.cancelled');
      } finally {
        jest.useRealTimers();
      }
    });

    it('withdraws a request that comes back after the operation changed', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: true, custodians });
      enterCash();
      component.custodianControl.setValue(8);
      const asking = new Subject<CashAllocationSignatureRequest>();
      service.requestCashAllocationSignature.mockReturnValueOnce(asking);
      component.requestSignature();
      component.allocationForm.controls.operationType.setValue('HEAD_CASHIER_ALLOCATION');
      component.operationChanged();

      asking.next(signatureRequest);
      asking.complete();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      expect(component.signatureRequest).toBeUndefined();
      expect(service.getCashAllocationSignatureRequest).not.toHaveBeenCalled();
    });

    it('keeps a withdrawal the server did not confirm and sends it again', () => {
      askCustodian();
      service.cancelCashAllocationSignatureRequest.mockReturnValueOnce(throwError(() => ({ status: 503 })));
      (element('cash-allocation-signature-withdraw') as HTMLButtonElement).click();
      expect(component.unwithdrawnRequestIds).toEqual([31]);
      expect(text('cash-allocation-withdraw-failed')).toContain('cashAllocation.signature.withdrawFailed');

      (element('cash-allocation-withdraw-retry') as HTMLButtonElement).click();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledTimes(2);
      expect(component.unwithdrawnRequestIds).toEqual([]);
      expect(element('cash-allocation-withdraw-failed')).toBeNull();
    });

    it('sends one withdrawal of a request at a time', () => {
      askCustodian();
      service.cancelCashAllocationSignatureRequest.mockReturnValueOnce(throwError(() => ({ status: 503 })));
      (element('cash-allocation-signature-withdraw') as HTMLButtonElement).click();
      const pending = new Subject<CashAllocationSignatureRequest>();
      service.cancelCashAllocationSignatureRequest.mockReturnValueOnce(pending);
      component.retryWithdrawals();
      component.retryWithdrawals();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledTimes(2);

      pending.error({ status: 503 });
      component.retryWithdrawals();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledTimes(3);
      expect(component.unwithdrawnRequestIds).toEqual([]);
    });

    it('keeps a failed withdrawal and its retry on screen when the context cannot load', () => {
      askCustodian();
      service.cancelCashAllocationSignatureRequest.mockReturnValueOnce(throwError(() => ({ status: 503 })));
      (element('cash-allocation-signature-withdraw') as HTMLButtonElement).click();
      service.getCashAllocationContext.mockReturnValue(throwError(() => ({ status: 503 })));
      component.currencyChanged();
      fixture.detectChanges();
      expect(component.context).toBeUndefined();
      expect(element('cash-allocation-withdraw-failed')).not.toBeNull();
      (element('cash-allocation-withdraw-retry') as HTMLButtonElement).click();
      expect(component.unwithdrawnRequestIds).toEqual([]);
    });

    it('is done with a withdrawal the server already closed', () => {
      askCustodian();
      service.cancelCashAllocationSignatureRequest.mockReturnValueOnce(
        throwError(() => ({
          status: 403,
          error: {
            errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.signature.request.closed' }]
          }
        }))
      );
      (element('cash-allocation-signature-withdraw') as HTMLButtonElement).click();
      expect(component.unwithdrawnRequestIds).toEqual([]);
    });

    it('sends a withdrawal again on the next visit when the page was left before the server confirmed it', () => {
      askCustodian();
      service.cancelCashAllocationSignatureRequest.mockReturnValueOnce(new Subject<CashAllocationSignatureRequest>());
      (element('cash-allocation-signature-withdraw') as HTMLButtonElement).click();
      service.cancelCashAllocationSignatureRequest.mockClear();

      restart();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      service.cancelCashAllocationSignatureRequest.mockClear();
      restart();
      expect(service.cancelCashAllocationSignatureRequest).not.toHaveBeenCalled();
    });

    it('moves between the operations with the arrow keys, as a radio group, and leaves restock out', () => {
      withContext({ vaultOpenedToday: true });
      const press = (key: string, from = `cash-allocation-card-${component.operationType}`) =>
        element(from)?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      const enabled = component.operationCards.filter(
        (card) => card.id !== 'VAULT_RESTOCK' && !component.cardState(card).disabled
      );
      expect(enabled.length).toBeGreaterThan(1);
      const start = component.operationType;
      press('ArrowRight');
      expect(component.operationType).not.toBe(start);
      expect(document.activeElement).toBe(element(`cash-allocation-card-${component.operationType}`));
      expect(element(`cash-allocation-card-${component.operationType}`)?.getAttribute('tabindex')).toBe('0');
      press('ArrowLeft');
      expect(component.operationType).toBe(start);
      expect(element('cash-allocation-card-VAULT_RESTOCK')?.getAttribute('role')).toBe('link');
      expect(element('cash-allocation-card-VAULT_RESTOCK')?.hasAttribute('aria-checked')).toBe(false);
    });

    it('leaves the selected operation alone when arrow keys are pressed on the restock link', () => {
      withContext({ vaultOpenedToday: true });
      expect(element('cash-allocation-card-VAULT_RESTOCK')?.closest('[role="radiogroup"]')).toBeNull();
      expect(element('cash-allocation-card-SAFE_VAULT_OPENING')?.closest('[role="radiogroup"]')).not.toBeNull();
      const start = component.operationType;
      element('cash-allocation-card-VAULT_RESTOCK')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
      expect(component.operationType).toBe(start);
    });

    it('offers no signature setup when dual control is off', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: false, custodians });
      enterCash();
      component.custodianControl.setValue(8);
      expect(element('cash-allocation-custodian')).toBeNull();
      expect(element('cash-allocation-signature-request')).toBeNull();
      expect(component.canRequestSignature).toBe(false);
      expect(component.canPreview).toBe(true);
    });

    it('does not drop a slow status read at the next tick', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        const slow = new Subject<CashAllocationSignatureRequest>();
        service.getCashAllocationSignatureRequest.mockReturnValue(slow);
        jest.advanceTimersByTime(SIGNATURE_POLL_MS * 3);
        expect(service.getCashAllocationSignatureRequest).toHaveBeenCalledTimes(1);
        slow.next({ ...signatureRequest, status: 'APPROVED' });
        expect(component.signatureApproved).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not let a late read undo an expiry', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        service.previewCashAllocation.mockReturnValueOnce(
          throwError(() => ({
            status: 403,
            error: {
              errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.signature.invalid' }]
            }
          }))
        );
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'EXPIRED' }));
        component.preview();
        expect(component.signatureRequest?.status).toBe('EXPIRED');

        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        expect(component.signatureRequest?.status).toBe('EXPIRED');
        expect(component.canPreview).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not post an approval that expired while the confirmation was open', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        const closed = new Subject<boolean>();
        dialog.open.mockReturnValue({ afterClosed: () => closed });
        component.preview();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'EXPIRED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        closed.next(true);
        expect(service.createCashAllocation).not.toHaveBeenCalled();
        expect(component.errorMessage).toBe('cashAllocation.errors.signatureInvalid');
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps the approval beside the request in the recovery record and restores it', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        dialog.open.mockReturnValue({ afterClosed: () => of(true) });
        service.createCashAllocation.mockReturnValueOnce(new Subject<CashAllocationReceipt>());
        component.preview();
      } finally {
        jest.useRealTimers();
      }
      const saves = jest.mocked(sessionStorage.setItem).mock.calls;
      const record = JSON.parse(saves[saves.length - 1][1]);
      expect(record.request.signatureRequestId).toBeUndefined();
      expect(record.secondSignature).toEqual({ signatureRequestId: 31 });

      restart();
      expect(component.recoveryRequest?.signatureRequestId).toBe(31);
      expect(component.recoveryRequest?.idempotencyKey).toBe(record.request.idempotencyKey);
    });

    it('reports a declined request and offers to ask again', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'REJECTED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        expect(text('cash-allocation-signature-status')).toBe('cashAllocation.signature.rejected');
        expect(text('cash-allocation-signature-request')).toContain('cashAllocation.signature.askAgain');
        expect(component.canPreview).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });

    it('retires the request on the first change to the count, even when the change is undone', () => {
      askCustodian();
      const signed = component.denominations.at(0).controls.quantity.value;
      component.denominations.at(0).controls.quantity.setValue(5);
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      expect(component.signatureRequest).toBeUndefined();
      expect(text('cash-allocation-signature-error')).toBe('cashAllocation.signature.changed');

      component.denominations.at(0).controls.quantity.setValue(signed);
      expect(component.signatureCurrent).toBe(false);
      expect(component.canRequestSignature).toBe(true);
      (element('cash-allocation-signature-request') as HTMLButtonElement).click();
      expect(service.requestCashAllocationSignature).toHaveBeenCalledTimes(2);
    });

    it('withdraws an ask still in flight once the count changes', () => {
      const asking = new Subject<CashAllocationSignatureRequest>();
      service.requestCashAllocationSignature.mockReturnValueOnce(asking);
      askCustodian();
      component.denominations.at(0).controls.quantity.setValue(5);
      asking.next(signatureRequest);
      asking.complete();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      expect(component.signatureRequest).toBeUndefined();
    });

    it('locks the custodian while the request is being sent and frees it when it settles', () => {
      const asking = new Subject<CashAllocationSignatureRequest>();
      service.requestCashAllocationSignature.mockReturnValueOnce(asking);
      askCustodian();
      expect(component.custodianControl.disabled).toBe(true);
      asking.error({ status: 503 });
      expect(component.custodianControl.enabled).toBe(true);
      expect(component.custodianControl.value).toBe(8);
    });

    it('withdraws the approval a restored post still holds when the recovery is discarded', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
        dialog.open.mockReturnValue({ afterClosed: () => of(true) });
        service.createCashAllocation.mockReturnValueOnce(new Subject<CashAllocationReceipt>());
        component.preview();
      } finally {
        jest.useRealTimers();
      }
      restart();
      service.cancelCashAllocationSignatureRequest.mockClear();
      expect(component.recoveryRequest?.signatureRequestId).toBe(31);
      expect(component.canDiscardRecovery).toBe(true);
      dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
      component.discardRecovery();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
    });

    it('withdraws a request the server creates after the page was left', () => {
      const asking = new Subject<CashAllocationSignatureRequest>();
      service.requestCashAllocationSignature.mockReturnValueOnce(asking);
      askCustodian();
      fixture.destroy();
      asking.next(signatureRequest);
      asking.complete();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
    });

    it('asks for no signature while the opening exceeds the vault limit', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: true, custodians, vaultLimit: '0.50' });
      enterCash();
      component.custodianControl.setValue(8);
      expect(component.overVaultLimit).toBe(true);
      expect(component.canRequestSignature).toBe(false);
      expect(component.canPreview).toBe(false);
    });

    it('announces the signature status in a live region', () => {
      askCustodian();
      expect(element('cash-allocation-signature-status')?.getAttribute('role')).toBe('status');
    });

    it('withdraws a pending request', () => {
      askCustodian();
      (element('cash-allocation-signature-withdraw') as HTMLButtonElement).click();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      expect(component.signatureRequest).toBeUndefined();
      expect(element('cash-allocation-signature-request')).not.toBeNull();
    });

    it('asks the receiving cashier of a supply without naming a signer', () => {
      withContext({ signatureRequired: true, custodians });
      component.allocationForm.controls.operationType.setValue('HEAD_CASHIER_ALLOCATION');
      component.operationChanged();
      component.allocationForm.controls.destinationCashierId.setValue(10);
      enterCash();
      expect(element('cash-allocation-custodian')).toBeNull();
      expect(text('cash-allocation-second-signer')).toContain('Head Cashier');
      expect(checkTexts()).toContain('cashAllocation.checks.receiverMissing');

      (element('cash-allocation-signature-request') as HTMLButtonElement).click();

      expect(service.requestCashAllocationSignature).toHaveBeenCalledWith(
        expect.objectContaining({ operationType: 'HEAD_CASHIER_ALLOCATION', destinationCashierId: 10 }),
        null
      );
    });

    it('explains why a signature request was refused', () => {
      service.requestCashAllocationSignature.mockReturnValueOnce(
        throwError(() => ({
          status: 403,
          error: {
            errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.signature.signer.invalid' }]
          }
        }))
      );
      askCustodian();
      expect(text('cash-allocation-signature-error')).toBe('cashAllocation.errors.signatureSigner');
      expect(component.signatureRequest).toBeUndefined();
    });

    it('says when no other custodian can sign in the office', () => {
      withContext({ vaultOpenedToday: false, signatureRequired: true, custodians: [] });
      enterCash();
      expect(text('cash-allocation-no-custodians')).toBe('cashAllocation.signature.noCustodians');
      expect(component.canRequestSignature).toBe(false);
    });

    it('keeps the approved request on a recovered post and retries the same identity', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
      } finally {
        jest.useRealTimers();
      }
      service.createCashAllocation.mockReturnValueOnce(throwError(() => ({ status: 0 })));
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      component.preview();
      const posted = service.createCashAllocation.mock.calls[0][0];
      expect(posted.signatureRequestId).toBe(31);

      restart();
      // The approval belongs to the recovery record now: neither leaving nor returning withdraws it.
      expect(service.cancelCashAllocationSignatureRequest).not.toHaveBeenCalled();
      expect(component.recoveryWarning).toBe('');
      expect(component.canRetryPost).toBe(true);
      component.retryPosting();
      expect(service.createCashAllocation.mock.calls[1][0]).toEqual(posted);
      expect(component.receipt).toEqual(receipt);
    });

    it('drops the signature with the key of a rejected post, so the second person can be asked again', () => {
      jest.useFakeTimers();
      try {
        askCustodian();
        service.getCashAllocationSignatureRequest.mockReturnValueOnce(of({ ...signatureRequest, status: 'APPROVED' }));
        jest.advanceTimersByTime(SIGNATURE_POLL_MS);
      } finally {
        jest.useRealTimers();
      }
      const firstKey = service.requestCashAllocationSignature.mock.calls[0][0].idempotencyKey;
      service.createCashAllocation.mockReturnValueOnce(
        throwError(() => ({
          status: 403,
          error: { errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.vault.limit' }] }
        }))
      );
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      component.preview();
      expect(service.createCashAllocation.mock.calls[0][0]).toEqual(
        expect.objectContaining({ idempotencyKey: firstKey, signatureRequestId: 31 })
      );

      // The server would refuse that signature with any new key: it is withdrawn, and asking is offered again.
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      expect(component.signatureRequest).toBeUndefined();
      expect(component.signatureApproved).toBe(false);
      fixture.detectChanges();
      expect(component.canRequestSignature).toBe(true);
      (element('cash-allocation-signature-request') as HTMLButtonElement).click();
      expect(service.requestCashAllocationSignature).toHaveBeenCalledTimes(2);
      expect(service.requestCashAllocationSignature.mock.calls[1][0].idempotencyKey).not.toBe(firstKey);
    });

    it('withdraws the open request when the page is left', () => {
      askCustodian();
      expect(service.cancelCashAllocationSignatureRequest).not.toHaveBeenCalled();
      restart();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledTimes(1);
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
    });

    it('withdraws on the next visit a request a reload left open', () => {
      askCustodian();
      // A reload ends the page without destroying it: the next visit finds the request in the session.
      const next = TestBed.createComponent(CashAllocationComponent);
      next.detectChanges();
      expect(service.cancelCashAllocationSignatureRequest).toHaveBeenCalledWith(31);
      service.cancelCashAllocationSignatureRequest.mockClear();
      const later = TestBed.createComponent(CashAllocationComponent);
      later.detectChanges();
      expect(service.cancelCashAllocationSignatureRequest).not.toHaveBeenCalled();
    });

    it('lists who signed on the receipt', () => {
      component.receipt = {
        ...receipt,
        signatures: [
          { role: 'CUSTODIAN', userId: 1453, displayName: 'Iris Inicia', signedOnUtc: '2026-09-26T10:00:00Z' },
          { role: 'CUSTODIAN', userId: 8, displayName: 'Ana Custodia', signedOnUtc: '2026-09-26T10:00:00Z' }
        ]
      };
      render();
      const signers = Array.from(
        fixture.nativeElement.querySelectorAll(
          '[data-testid="cash-allocation-receipt-signatures"] li'
        ) as NodeListOf<HTMLElement>
      ).map((item) => item.querySelector('strong')!.textContent!.trim());
      expect(signers).toEqual([
        'Iris Inicia',
        'Ana Custodia'
      ]);
      expect(text('cash-allocation-receipt-signatures')).toContain('cashAllocation.receipt.roles.CUSTODIAN');
    });

    it('leaves the signer list off a receipt nobody co-signed', () => {
      component.receipt = { ...receipt, signatures: [] };
      expect(element('cash-allocation-receipt-signatures')).toBeNull();
    });

    describe('signatures waiting for me', () => {
      const waiting = {
        ...signatureRequest,
        id: 44,
        operationType: 'HEAD_CASHIER_ALLOCATION' as const,
        destinationCashierId: 10,
        signerRole: 'RECEIVER' as const,
        denominations: [
          { denominationId: 'crc-note-100', quantity: 2 },
          { denominationId: 'crc-coin-025', quantity: 3 }
        ]
      };

      it('lists the requests and signs one', () => {
        service.getCashAllocationSignatureRequests.mockReturnValue(of([waiting]));
        restart();
        expect(service.getCashAllocationSignatureRequests).toHaveBeenCalled();
        const inbox = text('cash-allocation-inbox');
        expect(inbox).toContain('cashAllocation.inbox.title');
        expect(inbox).toContain('cashAllocation.inbox.asks');
        expect(inbox).toContain('₡200.75');
        expect(component.inboxPieces(waiting)).toBe(5);
        expect(component.inboxCashier(waiting)).toBe('Head Cashier');
        expect(element('cash-allocation-inbox-source')).toBeNull();

        (element('cash-allocation-inbox-approve') as HTMLButtonElement).click();
        expect(service.approveCashAllocationSignatureRequest).toHaveBeenCalledWith(44);
        expect(element('cash-allocation-inbox')).toBeNull();
      });

      it('shows where the cash of an opening comes from', () => {
        service.getCashAllocationSignatureRequests.mockReturnValue(
          of([{ ...signatureRequest, fundingSourceId: 1, fundingSourceName: 'Bank seed funding' }])
        );
        restart();
        expect(text('cash-allocation-inbox-source')).toBe('cashAllocation.labels.fundingSource: Bank seed funding');
      });

      it('does not bring back a request signed here when an older list arrives', () => {
        jest.useFakeTimers();
        try {
          service.getCashAllocationSignatureRequests.mockReturnValue(of([waiting]));
          restart();
          (element('cash-allocation-inbox-approve') as HTMLButtonElement).click();
          const reads = service.getCashAllocationSignatureRequests.mock.calls.length;
          jest.advanceTimersByTime(SIGNATURE_INBOX_POLL_MS);
          expect(service.getCashAllocationSignatureRequests).toHaveBeenCalledTimes(reads + 1);
          expect(component.signatureInbox).toEqual([]);
        } finally {
          jest.useRealTimers();
        }
      });

      it('declines a request', () => {
        service.getCashAllocationSignatureRequests.mockReturnValue(of([waiting]));
        restart();
        (element('cash-allocation-inbox-reject') as HTMLButtonElement).click();
        expect(service.rejectCashAllocationSignatureRequest).toHaveBeenCalledWith(44);
        expect(component.signatureInbox).toEqual([]);
      });

      it('keeps a request that could not be decided and says why', () => {
        service.getCashAllocationSignatureRequests.mockReturnValue(of([waiting]));
        service.approveCashAllocationSignatureRequest.mockReturnValueOnce(
          throwError(() => ({
            status: 403,
            error: {
              errors: [
                { userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.signature.request.closed' }
              ]
            }
          }))
        );
        restart();
        (element('cash-allocation-inbox-approve') as HTMLButtonElement).click();
        expect(text('cash-allocation-inbox-error')).toBe('cashAllocation.errors.signatureClosed');
        expect(component.signatureInbox).toEqual([waiting]);
      });

      it('drops a decision error once its request leaves the inbox', () => {
        jest.useFakeTimers();
        try {
          service.getCashAllocationSignatureRequests.mockReturnValue(of([waiting]));
          service.approveCashAllocationSignatureRequest.mockReturnValueOnce(throwError(() => ({ status: 503 })));
          restart();
          (element('cash-allocation-inbox-approve') as HTMLButtonElement).click();
          expect(component.inboxError).not.toBe('');

          jest.advanceTimersByTime(SIGNATURE_INBOX_POLL_MS);
          expect(component.inboxError).not.toBe('');

          service.getCashAllocationSignatureRequests.mockReturnValue(of([]));
          jest.advanceTimersByTime(SIGNATURE_INBOX_POLL_MS);
          service.getCashAllocationSignatureRequests.mockReturnValue(of([{ ...waiting, id: 45 }]));
          jest.advanceTimersByTime(SIGNATURE_INBOX_POLL_MS);
          fixture.detectChanges();
          expect(component.inboxError).toBe('');
          expect(element('cash-allocation-inbox-error')).toBeNull();
        } finally {
          jest.useRealTimers();
        }
      });

      it('shows nothing when no request is waiting or the list cannot be read', () => {
        service.getCashAllocationSignatureRequests.mockReturnValue(throwError(() => ({ status: 403 })));
        restart();
        expect(element('cash-allocation-inbox')).toBeNull();
        expect(component.errorMessage).toBe('');
      });
    });
  });
});
