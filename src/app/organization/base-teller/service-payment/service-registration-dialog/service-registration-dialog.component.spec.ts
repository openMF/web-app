/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faClose } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { GLAccount } from 'app/shared/models/general.model';
import { BaseTellerService, ServicePaymentServiceRegistration } from '../../base-teller.service';
import { ServiceRegistrationDialogComponent } from './service-registration-dialog.component';

function account(id: number, typeId: number, extra: Partial<GLAccount> = {}): GLAccount {
  return {
    id,
    name: `Synthetic ${id}`,
    glCode: `GL-${id}`,
    description: '',
    disabled: false,
    manualEntriesAllowed: true,
    type: { id: typeId } as GLAccount['type'],
    usage: { id: 1 } as GLAccount['usage'],
    ...extra
  };
}

describe('ServiceRegistrationDialogComponent', () => {
  let fixture: ComponentFixture<ServiceRegistrationDialogComponent>;
  let component: ServiceRegistrationDialogComponent;
  let service: jest.Mocked<BaseTellerService>;
  let dialogRef: { close: jest.Mock; disableClose: boolean };

  const accounts = [
    account(10, 1),
    account(20, 2),
    account(30, 4),
    account(40, 2),
    account(50, 5),
    account(60, 1, { disabled: true }),
    account(70, 2, { usage: { id: 2 } as GLAccount['usage'] }),
    account(80, 4, { manualEntriesAllowed: false })
  ];
  const registered: ServicePaymentServiceRegistration = {
    id: 9,
    code: 'WATER',
    name: 'Synthetic Water',
    active: true,
    currencyCode: 'USD',
    commissionType: 'PERCENTAGE',
    commissionValue: '2.5',
    commissionVatRate: '16',
    cashGlAccountId: 10,
    settlementGlAccountId: 20,
    commissionGlAccountId: 30,
    vatGlAccountId: 40
  };

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(ServiceRegistrationDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function fillPercentage(vat = '16'): void {
    component.form.patchValue({ code: ' water ', name: '  Synthetic   Water ', currencyCode: 'USD' });
    component.form.controls.commissionType.setValue('PERCENTAGE');
    component.form.patchValue({ commissionValue: '2.5', commissionVatRate: vat });
    component.form.patchValue({ cashGlAccountId: 10, settlementGlAccountId: 20, commissionGlAccountId: 30 });
    if (component.form.controls.vatGlAccountId.enabled) {
      component.form.controls.vatGlAccountId.setValue(40);
    }
  }

  function validationError(errors: Array<{ parameterName: string; code: string; message?: string }>) {
    return new HttpErrorResponse({
      status: 400,
      error: {
        errors: errors.map((item) => ({
          parameterName: item.parameterName,
          userMessageGlobalisationCode: `validation.msg.baseTeller.serviceCatalog.${item.code}`,
          defaultUserMessage: item.message ?? 'Backend message'
        }))
      }
    });
  }

  beforeEach(async () => {
    dialogRef = { close: jest.fn(), disableClose: false };
    service = {
      getServicePaymentCurrencies: jest.fn(() =>
        of({
          selectedCurrencyOptions: [
            { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
            { code: 'JPY', name: 'Yen', decimalPlaces: 0 }
          ]
        })
      ),
      getServicePaymentGlAccounts: jest.fn(() => of(accounts)),
      registerServicePaymentService: jest.fn(() => of(registered))
    } as unknown as jest.Mocked<BaseTellerService>;

    await TestBed.configureTestingModule({
      imports: [
        ServiceRegistrationDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: BaseTellerService, useValue: service },
        { provide: MatDialogRef, useValue: dialogRef },
        provideAnimationsAsync()
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faClose);
    await create();
  });

  it('renders the three configuration sections from authoritative currencies and GL accounts', () => {
    const headings = Array.from(fixture.nativeElement.querySelectorAll('h3') as NodeListOf<HTMLElement>).map((h) =>
      h.textContent?.trim()
    );
    expect(headings).toEqual([
      'servicePayment.registration.heading.general',
      'servicePayment.registration.heading.commission',
      'servicePayment.registration.heading.accounting'
    ]);
    expect(component.currencies.map((currency) => currency.code)).toEqual([
      'USD',
      'JPY'
    ]);
  });

  it('offers only postable accounts of the type each posting role requires', () => {
    expect(component.accounts.cash.map((item) => item.id)).toEqual([10]);
    expect(component.accounts.settlement.map((item) => item.id)).toEqual([
      10,
      20,
      40
    ]);
    expect(component.accounts.commission.map((item) => item.id)).toEqual([30]);
    expect(component.accounts.vat.map((item) => item.id)).toEqual([
      20,
      40
    ]);
  });

  it('requires general information and both cash and settlement accounts', () => {
    component.register();
    expect(service.registerServicePaymentService).not.toHaveBeenCalled();
    expect(component.form.controls.code.hasError('required')).toBe(true);
    expect(component.form.controls.name.hasError('required')).toBe(true);
    expect(component.form.controls.currencyCode.hasError('required')).toBe(true);
    expect(component.form.controls.cashGlAccountId.hasError('required')).toBe(true);
    expect(component.form.controls.settlementGlAccountId.hasError('required')).toBe(true);
    expect(component.formMessage).toBe('servicePayment.registration.errors.validation');

    component.form.controls.code.setValue('WATER BILL');
    expect(component.form.controls.code.hasError('pattern')).toBe(true);
  });

  it('disables and omits commission fields when no commission is charged', () => {
    const controls = component.form.controls;
    expect(controls.commissionValue.disabled).toBe(true);
    expect(controls.commissionVatRate.disabled).toBe(true);
    expect(controls.commissionGlAccountId.disabled).toBe(true);
    expect(controls.vatGlAccountId.disabled).toBe(true);

    component.form.patchValue({
      code: 'basic',
      name: 'Basic',
      currencyCode: 'USD',
      cashGlAccountId: 10,
      settlementGlAccountId: 20
    });
    component.register();

    expect(service.registerServicePaymentService).toHaveBeenCalledWith({
      code: 'basic',
      name: 'Basic',
      active: true,
      currencyCode: 'USD',
      commissionType: 'NONE',
      commissionValue: null,
      commissionVatRate: null,
      cashGlAccountId: 10,
      settlementGlAccountId: 20,
      commissionGlAccountId: null,
      vatGlAccountId: null
    });
  });

  it('validates fixed commissions against the selected currency precision', () => {
    const value = component.form.controls.commissionValue;
    component.form.controls.currencyCode.setValue('USD');
    component.form.controls.commissionType.setValue('FIXED');
    expect(value.enabled).toBe(true);
    expect(component.form.controls.commissionGlAccountId.hasError('required')).toBe(true);

    value.setValue('1.25');
    expect(value.valid).toBe(true);
    value.setValue('1.255');
    expect(value.getError('decimal')).toEqual({ places: 2 });
    value.setValue('0.00');
    expect(value.hasError('positive')).toBe(true);

    component.form.controls.currencyCode.setValue('JPY');
    value.setValue('1.5');
    expect(value.getError('decimal')).toEqual({ places: 0 });
    value.setValue('150');
    expect(value.valid).toBe(true);
  });

  it('limits percentages to 100 and requires a VAT account only when VAT is charged', () => {
    const controls = component.form.controls;
    controls.currencyCode.setValue('USD');
    controls.commissionType.setValue('PERCENTAGE');
    controls.commissionValue.setValue('100.01');
    expect(controls.commissionValue.hasError('percentRange')).toBe(true);
    controls.commissionValue.setValue('100');
    expect(controls.commissionValue.valid).toBe(true);
    controls.commissionValue.setValue('2.1234567');
    expect(controls.commissionValue.getError('decimal')).toEqual({ places: 6 });

    controls.commissionVatRate.setValue('16');
    expect(controls.vatGlAccountId.enabled).toBe(true);
    expect(controls.vatGlAccountId.hasError('required')).toBe(true);
    controls.commissionVatRate.setValue('0');
    expect(controls.vatGlAccountId.disabled).toBe(true);
    controls.commissionVatRate.setValue('101');
    expect(controls.commissionVatRate.hasError('percentRange')).toBe(true);
  });

  it('submits exact decimal strings once and closes only with the backend-confirmed service', () => {
    fillPercentage();
    component.register();

    expect(service.registerServicePaymentService).toHaveBeenCalledWith({
      code: 'water',
      name: 'Synthetic Water',
      active: true,
      currencyCode: 'USD',
      commissionType: 'PERCENTAGE',
      commissionValue: '2.5',
      commissionVatRate: '16',
      cashGlAccountId: 10,
      settlementGlAccountId: 20,
      commissionGlAccountId: 30,
      vatGlAccountId: 40
    });
    expect(dialogRef.close).toHaveBeenCalledWith({ registration: registered });
  });

  it('prevents duplicate submissions and dialog dismissal while registration is pending', () => {
    const pending = new Subject<ServicePaymentServiceRegistration>();
    service.registerServicePaymentService.mockReturnValue(pending);
    fillPercentage();

    component.register();
    component.register();
    component.cancel();

    expect(service.registerServicePaymentService).toHaveBeenCalledTimes(1);
    expect(dialogRef.disableClose).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();
    pending.next(registered);
    pending.complete();
    expect(dialogRef.close).toHaveBeenCalledWith({ registration: registered });
  });

  it('shows a duplicate code on the code field and keeps the dialog open', () => {
    service.registerServicePaymentService.mockReturnValue(
      throwError(() => validationError([{ parameterName: 'code', code: 'code.duplicate' }]))
    );
    fillPercentage();
    component.register();
    fixture.detectChanges();

    expect(component.form.controls.code.hasError('server')).toBe(true);
    expect(component.serverError('code')).toBe('servicePayment.registration.errors.duplicateCode');
    expect(fixture.nativeElement.textContent).toContain('servicePayment.registration.errors.duplicateCode');
    expect(dialogRef.close).not.toHaveBeenCalled();

    component.form.controls.code.setValue('WATER-2');
    service.registerServicePaymentService.mockReturnValue(of(registered));
    component.register();
    expect(component.form.controls.code.hasError('server')).toBe(false);
    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('maps configuration errors to their fields and general prerequisites to the form', () => {
    service.registerServicePaymentService.mockReturnValue(
      throwError(() =>
        validationError([
          { parameterName: 'currencyCode', code: 'currencyCode.denominations.missing' },
          { parameterName: 'active', code: 'active.cash.payment.type.missing' },
          { parameterName: 'vatGlAccountId', code: 'vatGlAccountId.type.invalid' },
          { parameterName: 'commissionVatRate', code: 'commissionVatRate.range', message: 'Range from backend' }
        ])
      )
    );
    fillPercentage();
    component.register();

    expect(component.serverError('currencyCode')).toBe('servicePayment.registration.errors.missingDenominations');
    expect(component.serverError('vatGlAccountId')).toBe('servicePayment.registration.errors.glAccount');
    expect(component.serverError('commissionVatRate')).toBe('Range from backend');
    expect(component.formMessage).toBe('servicePayment.registration.errors.missingCashPaymentType');
  });

  it.each([
    [
      403,
      'servicePayment.registration.errors.forbidden'
    ],
    [
      404,
      'servicePayment.registration.errors.unsupported'
    ],
    [
      405,
      'servicePayment.registration.errors.unsupported'
    ],
    [
      501,
      'servicePayment.registration.errors.unsupported'
    ]
  ])('explains a %s registration response without closing', (status, key) => {
    service.registerServicePaymentService.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    fillPercentage();
    component.register();

    expect(component.formMessage).toBe(key);
    expect(component.isUncertain).toBe(false);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it.each([
    0,
    500,
    504
  ])('never retries an uncertain (%s) registration and asks for a catalog refresh', (status) => {
    service.registerServicePaymentService.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    fillPercentage();
    component.register();
    fixture.detectChanges();

    expect(component.isUncertain).toBe(true);
    expect(component.formMessage).toBe('servicePayment.registration.errors.uncertain');
    component.register();
    expect(service.registerServicePaymentService).toHaveBeenCalledTimes(1);
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('mat-dialog-actions button')).map((button) =>
      (button as HTMLElement).textContent?.trim()
    );
    expect(buttons).toEqual([
      'labels.buttons.Cancel',
      'servicePayment.registration.buttons.refreshCatalog'
    ]);
    component.refreshCatalog();
    expect(dialogRef.close).toHaveBeenCalledWith({ uncertain: true });
  });

  it('asks the caller to refresh the catalog when an uncertain registration is cancelled', () => {
    service.registerServicePaymentService.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    fillPercentage();
    component.register();
    component.cancel();

    expect(dialogRef.close).toHaveBeenCalledWith({ uncertain: true });
  });

  it('closes an ordinary cancellation without a result', () => {
    component.cancel();
    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });

  it('allows a retry after a backend error on an unchanged field', () => {
    service.registerServicePaymentService.mockReturnValueOnce(
      throwError(() => validationError([{ parameterName: 'currencyCode', code: 'currencyCode.denominations.missing' }]))
    );
    fillPercentage();
    component.register();
    expect(component.form.controls.currencyCode.hasError('server')).toBe(true);

    component.register();

    expect(service.registerServicePaymentService).toHaveBeenCalledTimes(2);
    expect(component.form.controls.currencyCode.hasError('server')).toBe(false);
    expect(dialogRef.close).toHaveBeenCalledWith({ registration: registered });
  });

  it('keeps local validation errors when clearing a server error', () => {
    service.registerServicePaymentService.mockReturnValueOnce(
      throwError(() => validationError([{ parameterName: 'code', code: 'code.duplicate' }]))
    );
    fillPercentage();
    component.register();
    component.form.controls.name.setValue('');

    component.register();

    expect(component.form.controls.code.hasError('server')).toBe(false);
    expect(component.form.controls.name.hasError('required')).toBe(true);
    expect(service.registerServicePaymentService).toHaveBeenCalledTimes(1);
  });

  it('uses the backend message for cash account errors', () => {
    service.registerServicePaymentService.mockReturnValue(
      throwError(() =>
        validationError([
          { parameterName: 'cashGlAccountId', code: 'cashGlAccountId.disabled', message: 'GL account is disabled.' },
          { parameterName: 'settlementGlAccountId', code: 'settlementGlAccountId.disabled' }
        ])
      )
    );
    fillPercentage();
    component.register();

    expect(component.serverError('cashGlAccountId')).toBe('GL account is disabled.');
    expect(component.serverError('settlementGlAccountId')).toBe('servicePayment.registration.errors.glAccount');
  });

  it('treats a success response without a service identity as unconfirmed', () => {
    service.registerServicePaymentService.mockReturnValue(
      of({ ...registered, id: undefined } as unknown as ServicePaymentServiceRegistration)
    );
    fillPercentage();
    component.register();

    expect(component.isUncertain).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('cannot register when currencies or GL accounts fail to load', async () => {
    service.getServicePaymentGlAccounts.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await create();

    expect(component.optionsError).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('servicePayment.registration.errors.optionsLoad');
    const submit = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });
});
