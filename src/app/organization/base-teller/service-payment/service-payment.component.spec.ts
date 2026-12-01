/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import {
  BaseTellerService,
  ServicePaymentQuote,
  ServicePaymentReceipt,
  ServicePaymentServiceConfiguration,
  ServicePaymentServiceRegistration
} from '../base-teller.service';
import { ServicePaymentComponent } from './service-payment.component';
import { ServiceRegistrationDialogResult } from './service-registration-dialog/service-registration-dialog.component';

describe('ServicePaymentComponent', () => {
  let component: ServicePaymentComponent;
  let fixture: ComponentFixture<ServicePaymentComponent>;
  let service: jest.Mocked<BaseTellerService>;
  let dialogResult: ServiceRegistrationDialogResult | undefined;
  let dialog: { open: jest.Mock };
  let permissions: string[];
  let queryParams: Record<string, string>;
  const originalRbac = environment.productionModeEnableRBAC;

  const configuredService: ServicePaymentServiceConfiguration = {
    id: 5,
    code: 'POWER',
    name: 'Power Utility',
    active: true,
    currencyCode: 'USD',
    commissionType: 'PERCENTAGE',
    commissionValue: '2',
    commissionVatRate: '13',
    denominations: [
      { identifier: 'USD-100', value: '100.00', type: 'NOTE' },
      { identifier: 'USD-10', value: '10.00', type: 'NOTE' }
    ]
  };
  const quote: ServicePaymentQuote = {
    payerType: 'NON_CLIENT',
    payerName: 'Ada Lovelace',
    serviceId: 5,
    serviceCode: 'POWER',
    serviceName: 'Power Utility',
    serviceReference: 'INV-42',
    baseAmount: '100.00',
    commission: '2.00',
    commissionVat: '0.26',
    totalToPay: '102.26',
    currencyCode: 'USD',
    businessDate: '2026-09-25'
  };
  const receipt = {
    ...quote,
    transactionId: 77,
    receiptNumber: 'SP-77',
    status: 'COMPLETED',
    officeId: 1,
    officeName: 'Head Office',
    tellerId: 2,
    tellerName: 'Main Teller',
    cashierId: 3,
    cashierName: 'Cashier One',
    operatorId: 4,
    operatorName: 'operator',
    totalPaid: '102.26',
    amountReceived: '110.00',
    change: '7.74',
    cashierTransactionId: 88,
    accountingTransactionId: '99',
    createdOnUtc: '2026-09-25T10:00:00Z',
    completedOnUtc: '2026-09-25T10:00:01Z',
    denominations: [{ denominationId: 'USD-10', value: '10.00', quantity: 11 }]
  } as ServicePaymentReceipt;

  const registeredWater: ServicePaymentServiceRegistration = {
    id: 9,
    code: 'WATER',
    name: 'Synthetic Water',
    active: true,
    currencyCode: 'USD',
    commissionType: 'FIXED',
    commissionValue: '1.50',
    commissionVatRate: '0',
    cashGlAccountId: 10,
    settlementGlAccountId: 20,
    commissionGlAccountId: 30
  };
  const waterService: ServicePaymentServiceConfiguration = {
    id: 9,
    code: 'WATER',
    name: 'Synthetic Water',
    active: true,
    currencyCode: 'USD',
    commissionType: 'FIXED',
    commissionValue: '1.50',
    commissionVatRate: '0',
    denominations: configuredService.denominations
  };

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(ServicePaymentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent as string;
  }

  function buttonLabels(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).map(
      (button) => button.textContent?.trim() ?? ''
    );
  }

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  beforeEach(async () => {
    dialogResult = undefined;
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(dialogResult) })) };
    permissions = ['ALL_FUNCTIONS'];
    queryParams = {};
    service = {
      getServicePaymentServices: jest.fn(() => of([configuredService])),
      getReturnedCheckPaymentTypes: jest.fn(() =>
        of([
          { id: 1, name: 'Cash', isCashPayment: true },
          { id: 2, name: 'Check', isCashPayment: false }
        ])
      ),
      searchServicePaymentClients: jest.fn(() => of([{ entityId: 42, entityName: 'Grace Hopper' }])),
      getServicePaymentClient: jest.fn(() =>
        of({
          clientId: 42,
          accountNo: 'CL-42',
          displayName: 'Grace Hopper',
          officeId: 1,
          officeName: 'Head Office',
          status: '300'
        })
      ),
      quoteServicePayment: jest.fn(() => of(quote)),
      createServicePayment: jest.fn(() => of(receipt)),
      getServicePaymentReceipt: jest.fn(() => of(receipt))
    } as unknown as jest.Mocked<BaseTellerService>;

    await TestBed.configureTestingModule({
      imports: [
        ServicePaymentComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: BaseTellerService, useValue: service },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions })) }
        },
        { provide: MatDialog, useValue: dialog },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(queryParams);
              }
            }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn(() => Promise.resolve(true)) } },
        provideAnimationsAsync()
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    await create();
  });

  function prepareNonClientPayment(): void {
    component.changePayerType('NON_CLIENT');
    component.detailsForm.patchValue({
      payerName: 'Ada Lovelace',
      serviceId: 5,
      serviceReference: 'INV-42',
      baseAmount: '100.00'
    });
    component.serviceChanged();
    component.requestQuote();
    component.denominations.at(0).controls.quantity.setValue(0);
    component.denominations.at(1).controls.quantity.setValue(11);
  }

  it('creates the component and loads only configured services and cash payment types', () => {
    expect(component).toBeTruthy();
    expect(component.services).toEqual([configuredService]);
    expect(component.cashPaymentTypes.map((paymentType) => paymentType.id)).toEqual([1]);
    expect(component.cashForm.controls.paymentTypeId.value).toBe(1);
  });

  it('supports client search and resolves the authoritative client payer', () => {
    component.detailsForm.controls.clientSearch.setValue('Grace');
    component.searchClients();
    expect(service.searchServicePaymentClients).toHaveBeenCalledWith('Grace');
    component.selectClient(component.clientResults[0]);
    expect(service.getServicePaymentClient).toHaveBeenCalledWith(42);
    expect(component.selectedClient?.accountNo).toBe('CL-42');
  });

  it('keeps the resolved client when the selected payer toggle is clicked again', () => {
    component.selectedClient = {
      clientId: 42,
      accountNo: 'CL-42',
      displayName: 'Grace Hopper',
      officeId: 1,
      officeName: 'Head Office',
      status: '300'
    };
    fixture.detectChanges();

    const selectedToggle = fixture.nativeElement.querySelector('mat-button-toggle button') as HTMLButtonElement;
    selectedToggle.click();
    fixture.detectChanges();

    expect(component.selectedClient?.clientId).toBe(42);
  });

  it('requests and renders the backend-authoritative quote for a non-client', () => {
    prepareNonClientPayment();
    expect(service.quoteServicePayment).toHaveBeenCalledWith({
      payerType: 'NON_CLIENT',
      clientId: undefined,
      payerName: 'Ada Lovelace',
      serviceId: 5,
      serviceReference: 'INV-42',
      baseAmount: '100.00',
      currencyCode: 'USD'
    });
    expect(component.quote?.commission).toBe('2.00');
    expect(component.quote?.commissionVat).toBe('0.26');
    expect(component.quote?.totalToPay).toBe('102.26');
  });

  it('ignores a quote response after the request context changes', () => {
    const pendingQuote = new Subject<ServicePaymentQuote>();
    service.quoteServicePayment.mockReturnValue(pendingQuote);
    component.changePayerType('NON_CLIENT');
    component.detailsForm.patchValue({
      payerName: 'Ada Lovelace',
      serviceId: 5,
      serviceReference: 'INV-42',
      baseAmount: '100.00'
    });
    component.requestQuote();

    component.detailsForm.controls.baseAmount.setValue('200.00');
    pendingQuote.next(quote);
    pendingQuote.complete();

    expect(component.quote).toBeUndefined();
  });

  it('uses backend denominations and decimal-safe cash/change previews', () => {
    prepareNonClientPayment();
    expect(component.denominations.length).toBe(2);
    expect(component.totalCashReceived).toBe('110');
    expect(component.changeAmount).toBe('7.74');
    expect(component.cashIsSufficient).toBe(true);
    component.denominations.at(1).controls.quantity.setValue(1.5);
    expect(component.denominations.at(1).controls.quantity.hasError('pattern')).toBe(true);
  });

  it('blocks quote requests for invalid payer or amount details', () => {
    component.changePayerType('NON_CLIENT');
    component.detailsForm.patchValue({ serviceId: 5, serviceReference: 'INV-42', baseAmount: '-1' });
    component.requestQuote();
    expect(service.quoteServicePayment).not.toHaveBeenCalled();
  });

  it('submits the exact quote context and configured denomination identifiers once', () => {
    prepareNonClientPayment();
    component.finalizePayment();
    expect(service.createServicePayment).toHaveBeenCalledTimes(1);
    const request = service.createServicePayment.mock.calls[0][0];
    expect(request.businessDate).toBe('2026-09-25');
    expect(request.paymentTypeId).toBe(1);
    expect(request.denominations).toEqual([{ denominationId: 'USD-10', value: '10.00', quantity: 11 }]);
    expect(request.idempotencyKey).toBeTruthy();
    expect(component.receipt).toEqual(receipt);
  });

  it('prevents duplicate submit while the same idempotent request is pending', () => {
    const pending = new Subject<ServicePaymentReceipt>();
    service.createServicePayment.mockReturnValue(pending);
    prepareNonClientPayment();
    component.finalizePayment();
    component.finalizePayment();
    expect(service.createServicePayment).toHaveBeenCalledTimes(1);
    pending.next(receipt);
    pending.complete();
  });

  it('surfaces a safe backend payment error and permits retry with the same key', () => {
    service.createServicePayment.mockReturnValueOnce(
      throwError(() => ({ error: { defaultUserMessage: 'Accounting configuration is incomplete.' } }))
    );
    prepareNonClientPayment();
    component.finalizePayment();
    const firstKey = service.createServicePayment.mock.calls[0][0].idempotencyKey;
    expect(component.errorMessage).toBe('Accounting configuration is incomplete.');
    component.finalizePayment();
    expect(service.createServicePayment.mock.calls[1][0].idempotencyKey).toBe(firstKey);
  });

  it('uses a new idempotency key after quote context invalidation and recalculation', () => {
    service.createServicePayment.mockReturnValueOnce(
      throwError(() => ({ error: { defaultUserMessage: 'Payment failed.' } }))
    );
    prepareNonClientPayment();
    component.finalizePayment();
    const firstKey = service.createServicePayment.mock.calls[0][0].idempotencyKey;

    service.quoteServicePayment.mockReturnValueOnce(
      of({
        ...quote,
        baseAmount: '101.00',
        totalToPay: '103.26'
      })
    );
    component.detailsForm.controls.baseAmount.setValue('101.00');
    component.requestQuote();
    component.denominations.at(1).controls.quantity.setValue(11);
    component.finalizePayment();

    expect(service.createServicePayment.mock.calls[1][0].idempotencyKey).not.toBe(firstKey);
  });

  it('retrieves the immutable receipt before reprinting', () => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    jest.useFakeTimers();
    component.receipt = receipt;
    component.reprintReceipt();
    expect(service.getServicePaymentReceipt).toHaveBeenCalledWith(77);
    jest.runOnlyPendingTimers();
    expect(print).toHaveBeenCalled();
    print.mockRestore();
    jest.useRealTimers();
  });

  it('shows an empty configuration state without frontend defaults', () => {
    component.services = [];
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('servicePayment.text.noServices');
  });

  describe('WEB-1495 catalog states and service registration', () => {
    it('shows actionable registration guidance to catalog administrators when the catalog is empty', async () => {
      environment.productionModeEnableRBAC = true;
      permissions = [
        'READ_BASE_TELLER_SERVICE_PAYMENT',
        'CREATE_BASE_TELLER_SERVICE_CATALOG'
      ];
      service.getServicePaymentServices.mockReturnValue(of([]));
      await create();

      expect(component.isCatalogEmpty).toBe(true);
      expect(text()).toContain('servicePayment.text.noServices');
      expect(text()).toContain('servicePayment.text.noServicesAdmin');
      expect(buttonLabels()).toEqual([
        'servicePayment.buttons.registerService',
        'labels.buttons.Refresh'
      ]);
    });

    it('tells tellers without catalog permission to contact an administrator and hides registration', async () => {
      environment.productionModeEnableRBAC = true;
      permissions = [
        'READ_BASE_TELLER_SERVICE_PAYMENT',
        'CREATE_BASE_TELLER_SERVICE_PAYMENT'
      ];
      service.getServicePaymentServices.mockReturnValue(of([]));
      await create();

      expect(component.canRegister).toBe(false);
      expect(text()).toContain('servicePayment.text.noServicesTeller');
      expect(buttonLabels()).toEqual(['labels.buttons.Refresh']);
      component.openRegistration();
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('refreshes the empty catalog on demand without registering anything', async () => {
      service.getServicePaymentServices.mockReturnValue(of([]));
      await create();
      service.getServicePaymentServices.mockReturnValue(of([configuredService]));

      (fixture.nativeElement.querySelectorAll('.catalog-empty button')[1] as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(component.services).toEqual([configuredService]);
      expect(text()).not.toContain('servicePayment.text.noServices');
    });

    it.each([
      [
        500,
        'servicePayment.text.configurationError'
      ],
      [
        0,
        'servicePayment.text.configurationError'
      ],
      [
        403,
        'servicePayment.text.configurationForbidden'
      ],
      [
        404,
        'servicePayment.text.configurationUnavailable'
      ]
    ])('reports a %s catalog response as an error, never as an empty catalog', async (status, key) => {
      service.getServicePaymentServices.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      await create();

      expect(component.configurationError).toBe(key);
      expect(component.isCatalogEmpty).toBe(false);
      expect(text()).toContain(key);
      expect(text()).not.toContain('servicePayment.text.noServices');
      expect(buttonLabels()).toContain('labels.buttons.Retry');
      expect(service.getServicePaymentServices).toHaveBeenCalledWith({ localErrors: true });
    });

    it('reports a missing cash payment type as a configuration prerequisite', async () => {
      service.getReturnedCheckPaymentTypes.mockReturnValue(of([{ id: 2, name: 'Check', isCashPayment: false }]));
      await create();

      expect(component.isMissingCashPaymentTypes).toBe(true);
      expect(text()).toContain('servicePayment.text.noCashPaymentTypes');
    });

    it('offers additional registration to administrators when services already exist', () => {
      expect(buttonLabels()).toContain('servicePayment.buttons.registerService');
    });

    it('adds a registered service only from the refreshed authoritative catalog', async () => {
      service.getServicePaymentServices.mockReturnValue(of([]));
      await create();
      const refreshedCatalog = new Subject<ServicePaymentServiceConfiguration[]>();
      service.getServicePaymentServices.mockReturnValue(refreshedCatalog);
      dialogResult = { registration: registeredWater };

      component.openRegistration();
      expect(component.services).toEqual([]);

      refreshedCatalog.next([waterService]);
      refreshedCatalog.complete();
      fixture.detectChanges();

      expect(component.services).toEqual([waterService]);
      expect(component.catalogNotice).toEqual({
        key: 'servicePayment.registration.notices.available',
        params: { name: 'Synthetic Water', code: 'WATER' },
        tone: 'success'
      });
      expect(component.isCatalogEmpty).toBe(false);
      expect(text()).toContain('servicePayment.registration.notices.available');
    });

    it('explains an inactive registration and an active one that is not listed yet', () => {
      dialogResult = { registration: { ...registeredWater, active: false } };
      component.openRegistration();
      expect(component.catalogNotice?.key).toBe('servicePayment.registration.notices.inactive');

      dialogResult = { registration: registeredWater };
      component.openRegistration();
      expect(component.catalogNotice?.key).toBe('servicePayment.registration.notices.notListed');
      expect(component.services).toEqual([configuredService]);
    });

    it('refreshes the catalog after an uncertain registration without inventing a service', () => {
      dialogResult = { uncertain: true };
      service.getServicePaymentServices.mockClear();

      component.openRegistration();

      expect(service.getServicePaymentServices).toHaveBeenCalledTimes(1);
      expect(component.catalogNotice).toBeUndefined();
      expect(component.services).toEqual([configuredService]);
    });

    it('keeps payer, amount and quote when the selected service is unchanged after a refresh', () => {
      prepareNonClientPayment();
      service.getServicePaymentServices.mockReturnValue(
        of([
          configuredService,
          waterService
        ])
      );

      component.refreshCatalog(registeredWater);

      expect(component.quote).toEqual(quote);
      expect(component.detailsForm.controls.serviceId.value).toBe(5);
      expect(component.detailsForm.controls.payerName.value).toBe('Ada Lovelace');
    });

    it('invalidates a stale quote when the selected service terms change or disappear', () => {
      prepareNonClientPayment();
      service.getServicePaymentServices.mockReturnValue(of([{ ...configuredService, commissionValue: '3' }]));

      component.refreshCatalog();

      expect(component.quote).toBeUndefined();
      expect(component.detailsForm.controls.serviceId.value).toBeNull();
      expect(component.detailsForm.controls.payerName.value).toBe('Ada Lovelace');
      expect(component.detailsForm.controls.baseAmount.value).toBe('100.00');
      expect(component.denominations.length).toBe(0);
      expect(component.catalogNotice?.key).toBe('servicePayment.text.selectedServiceChanged');
      component.finalizePayment();
      expect(service.createServicePayment).not.toHaveBeenCalled();
    });

    it('keeps the current catalog when a refresh fails after registration', () => {
      service.getServicePaymentServices.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      dialogResult = { registration: registeredWater };

      component.openRegistration();

      expect(component.services).toEqual([configuredService]);
      expect(component.catalogNotice?.key).toBe('servicePayment.registration.notices.registeredRefreshFailed');
    });

    it('keeps receipt retrieval and reprint available when no service is configured', async () => {
      queryParams = { transactionId: '77' };
      service.getServicePaymentServices.mockReturnValue(of([]));
      await create();

      expect(service.getServicePaymentReceipt).toHaveBeenCalledWith('77');
      expect(component.receipt).toEqual(receipt);
      expect(text()).not.toContain('servicePayment.text.noServicesAdmin');
      expect(text()).toContain('servicePayment.buttons.reprintReceipt');
    });

    it('reports a payment-type permission failure separately from the catalog', async () => {
      service.getReturnedCheckPaymentTypes.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
      await create();

      expect(component.configurationError).toBe('servicePayment.text.paymentTypesForbidden');
      expect(text()).not.toContain('servicePayment.text.configurationForbidden');
    });

    it('discards a quote requested before a catalog change cleared the selection', () => {
      const pendingQuote = new Subject<ServicePaymentQuote>();
      service.quoteServicePayment.mockReturnValue(pendingQuote);
      component.changePayerType('NON_CLIENT');
      component.detailsForm.patchValue({
        payerName: 'Ada Lovelace',
        serviceId: 5,
        serviceReference: 'INV-42',
        baseAmount: '100.00'
      });
      component.requestQuote();

      service.getServicePaymentServices.mockReturnValue(of([{ ...configuredService, commissionValue: '3' }]));
      component.refreshCatalog();
      component.detailsForm.controls.serviceId.setValue(5);
      pendingQuote.next(quote);
      pendingQuote.complete();

      expect(component.quote).toBeUndefined();
    });

    it('keeps the in-flight payment key when the catalog changes during submission', () => {
      const pendingPayment = new Subject<ServicePaymentReceipt>();
      service.createServicePayment.mockReturnValue(pendingPayment);
      prepareNonClientPayment();
      component.finalizePayment();
      const submittedKey = service.createServicePayment.mock.calls[0][0].idempotencyKey;

      service.getServicePaymentServices.mockReturnValue(of([{ ...configuredService, commissionValue: '3' }]));
      component.refreshCatalog();

      expect(component['idempotencyKey']).toBe(submittedKey);
      pendingPayment.error(new HttpErrorResponse({ status: 0 }));
      expect(component['idempotencyKey']).toBe(submittedKey);
    });
  });
});
