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

  it('only replays the unchanged uncertain payment at a disabled branch', () => {
    prepareNonClientPayment();
    const blocked = jest.fn(() => true);
    Object.assign(component, { branchStatus: () => ({ blocked }) });
    component.finalizePayment();
    expect(service.createServicePayment).not.toHaveBeenCalled();
    blocked.mockReturnValue(false);
    service.createServicePayment.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    component.finalizePayment();
    blocked.mockReturnValue(true);
    expect(component.canReplayPayment()).toBe(true);
    component.finalizePayment();
    expect(service.createServicePayment.mock.calls[1][0]).toEqual(service.createServicePayment.mock.calls[0][0]);
    expect(component.canReplayPayment()).toBe(false);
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

  // WEB-1697: the teller's typing must reach the live denomination controls after the quote rebuilds them.
  describe('WEB-1697 denomination entry through the rendered cash step', () => {
    const cashService: ServicePaymentServiceConfiguration = {
      ...configuredService,
      id: 12,
      code: '0012',
      name: 'Synthetic Service',
      currencyCode: 'MXN',
      denominations: [
        { identifier: 'MXN-200', value: '200', type: 'NOTE' },
        { identifier: 'MXN-100', value: '100', type: 'NOTE' },
        { identifier: 'MXN-50', value: '50', type: 'NOTE' },
        { identifier: 'MXN-20', value: '20', type: 'NOTE' },
        { identifier: 'MXN-10', value: '10', type: 'COIN' },
        { identifier: 'MXN-0.5', value: '0.5', type: 'COIN' }
      ]
    };
    const cashQuote: ServicePaymentQuote = {
      ...quote,
      payerType: 'CLIENT',
      clientId: 42,
      payerName: 'Grace Hopper',
      serviceId: 12,
      serviceCode: '0012',
      serviceName: 'Synthetic Service',
      serviceReference: '111',
      baseAmount: '100',
      commission: '0',
      commissionVat: '0',
      totalToPay: '100',
      currencyCode: 'MXN'
    };
    const order = [
      '200',
      '100',
      '50',
      '20',
      '10',
      '0.5'
    ];

    function element<T extends HTMLElement>(selector: string): T {
      return fixture.nativeElement.querySelector(selector) as T;
    }

    function cashForm(): HTMLElement {
      return fixture.nativeElement.querySelectorAll('.mat-vertical-content')[1] as HTMLElement;
    }

    function rows(): HTMLElement[] {
      return Array.from(cashForm().querySelectorAll('.denomination-row'));
    }

    function subtotal(denomination: string): string {
      return rows()[order.indexOf(denomination)].querySelectorAll('strong')[1].textContent?.trim() ?? '';
    }

    function totals(): string[] {
      return Array.from(cashForm().querySelectorAll('.totals-grid strong')).map(
        (cell) => cell.textContent?.trim() ?? ''
      );
    }

    function cashNext(): HTMLButtonElement {
      return Array.from(cashForm().querySelectorAll('button')).find((button) =>
        button.textContent?.includes('labels.buttons.Next')
      ) as HTMLButtonElement;
    }

    function insufficientShown(): boolean {
      return cashForm().textContent?.includes('servicePayment.text.insufficientCash') ?? false;
    }

    /** Types like a teller: the event alone must drive change detection, as in the browser. */
    async function type(denomination: string, value: string): Promise<void> {
      const input = rows()[order.indexOf(denomination)].querySelector('input') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      await fixture.whenStable();
    }

    async function quoteForExistingClient(response: ServicePaymentQuote = cashQuote): Promise<void> {
      service.getServicePaymentServices.mockReturnValue(of([cashService]));
      service.quoteServicePayment.mockReturnValue(of(response));
      await create();
      component.detailsForm.controls.clientSearch.setValue('Grace');
      component.searchClients();
      component.selectClient(component.clientResults[0]);
      component.detailsForm.patchValue({ serviceId: 12, serviceReference: '111', baseAmount: '100' });
      component.serviceChanged();
      // The cash rows render for the selected service before the quote replaces their controls.
      fixture.detectChanges();
      expect(rows()).toHaveLength(6);
      fixture.autoDetectChanges();
      element<HTMLButtonElement>('.step-actions button').click();
      await fixture.whenStable();
      expect(component.quote).toEqual(response);
    }

    it('recalculates subtotals, totals, change and Next as the teller types quantities', async () => {
      await quoteForExistingClient();
      expect(totals()).toEqual([
        '100 MXN',
        '0 MXN',
        '-100 MXN'
      ]);
      expect(insufficientShown()).toBe(true);
      expect(cashNext().disabled).toBe(true);

      await type('100', '1');
      expect(subtotal('100')).toBe('100 MXN');
      expect(totals()).toEqual([
        '100 MXN',
        '100 MXN',
        '0 MXN'
      ]);
      expect(insufficientShown()).toBe(false);
      expect(cashNext().disabled).toBe(false);

      await type('100', '0');
      await type('50', '2');
      expect(subtotal('100')).toBe('0 MXN');
      expect(subtotal('50')).toBe('100 MXN');
      expect(totals()[1]).toBe('100 MXN');
      expect(cashNext().disabled).toBe(false);

      await type('50', '1');
      expect(totals()).toEqual([
        '100 MXN',
        '50 MXN',
        '-50 MXN'
      ]);
      expect(insufficientShown()).toBe(true);
      expect(cashNext().disabled).toBe(true);

      await type('50', '2');
      expect(insufficientShown()).toBe(false);
      expect(cashNext().disabled).toBe(false);
    });

    it.each([
      { quantities: {}, received: '0', change: '-100', ok: false },
      { quantities: { '100': '1' }, received: '100', change: '0', ok: true },
      { quantities: { '50': '2' }, received: '100', change: '0', ok: true },
      { quantities: { '20': '5' }, received: '100', change: '0', ok: true },
      { quantities: { '50': '1', '20': '2', '10': '1' }, received: '100', change: '0', ok: true },
      { quantities: { '50': '1' }, received: '50', change: '-50', ok: false },
      { quantities: { '200': '1' }, received: '200', change: '100', ok: true },
      { quantities: { '100': '1', '0.5': '1' }, received: '100.5', change: '0.5', ok: true }
    ])('quantities $quantities receive $received MXN, change $change, Next enabled $ok', async (scenario) => {
      await quoteForExistingClient();
      for (const denomination of Object.keys(scenario.quantities)) {
        await type(denomination, scenario.quantities[denomination as keyof typeof scenario.quantities]);
      }
      expect(totals()).toEqual([
        '100 MXN',
        `${scenario.received} MXN`,
        `${scenario.change} MXN`
      ]);
      expect(insufficientShown()).toBe(!scenario.ok);
      expect(cashNext().disabled).toBe(!scenario.ok);
    });

    it.each([
      { kind: 'negative', value: '-1' },
      { kind: 'fractional', value: '1.5' },
      { kind: 'blank', value: '' },
      { kind: 'unsafe integer', value: '9007199254740993' }
    ])('keeps Next disabled for a $kind quantity even when cash would otherwise cover the quote', async ({ value }) => {
      await quoteForExistingClient();
      await type('200', '1');
      expect(cashNext().disabled).toBe(false);

      await type('100', value);

      expect(component.cashForm.invalid).toBe(true);
      expect(cashNext().disabled).toBe(true);
      component.finalizePayment();
      expect(service.createServicePayment).not.toHaveBeenCalled();
    });

    it('confirms and submits exactly the denominations typed for a commission and VAT inclusive quote', async () => {
      await quoteForExistingClient({ ...cashQuote, commission: '2.5', commissionVat: '0.4', totalToPay: '102.9' });

      await type('100', '1');
      expect(cashNext().disabled).toBe(true);
      await type('0.5', '6');
      expect(totals()).toEqual([
        '102.9 MXN',
        '103 MXN',
        '0.1 MXN'
      ]);
      expect(cashNext().disabled).toBe(false);

      cashNext().click();
      await fixture.whenStable();
      const confirmation = fixture.nativeElement.querySelectorAll('.mat-vertical-content')[2] as HTMLElement;
      expect(confirmation.textContent).toContain('100 × 1 = 100 MXN');
      expect(confirmation.textContent).toContain('0.5 × 6 = 3 MXN');
      expect(confirmation.textContent).toContain('103 MXN');
      expect(confirmation.textContent).toContain('0.1 MXN');

      (
        Array.from(confirmation.querySelectorAll('button')).find((button) =>
          button.textContent?.includes('labels.buttons.Finalize')
        ) as HTMLButtonElement
      ).click();
      await fixture.whenStable();

      expect(service.createServicePayment).toHaveBeenCalledTimes(1);
      expect(service.createServicePayment.mock.calls[0][0]).toEqual({
        payerType: 'CLIENT',
        clientId: 42,
        payerName: undefined,
        serviceId: 12,
        serviceReference: '111',
        baseAmount: '100',
        currencyCode: 'MXN',
        idempotencyKey: expect.any(String),
        businessDate: '2026-09-25',
        paymentTypeId: 1,
        denominations: [
          { denominationId: 'MXN-100', value: '100', quantity: 1 },
          { denominationId: 'MXN-0.5', value: '0.5', quantity: 6 }
        ]
      });
    });

    it('keeps typing bound to the live controls after a recalculated quote replaces them', async () => {
      await quoteForExistingClient();
      await type('100', '1');
      expect(cashNext().disabled).toBe(false);

      component.detailsForm.controls.baseAmount.setValue('150');
      expect(component.quote).toBeUndefined();
      service.quoteServicePayment.mockReturnValue(of({ ...cashQuote, baseAmount: '150', totalToPay: '150' }));
      element<HTMLButtonElement>('.step-actions button').click();
      await fixture.whenStable();

      expect(totals()).toEqual([
        '150 MXN',
        '0 MXN',
        '-150 MXN'
      ]);
      await type('100', '1');
      await type('50', '1');
      expect(totals()[1]).toBe('150 MXN');
      expect(cashNext().disabled).toBe(false);
    });
  });
});
