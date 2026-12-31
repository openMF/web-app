/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { Accounting } from 'app/core/utils/accounting';
import { SettingsService } from 'app/settings/settings.service';
import { LoanProducts } from '../loan-products';
import { LoanProductService } from '../services/loan-product.service';
import { AdvancedPaymentStrategy } from '../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';
import { LoanProductSettingsStepComponent } from '../loan-product-stepper/loan-product-settings-step/loan-product-settings-step.component';
import { EditLoanProductComponent } from './edit-loan-product.component';

describe('EditLoanProductComponent - charge amortization', () => {
  function setup(template: object): EditLoanProductComponent {
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: {} },
        { provide: PendingApprovalService, useValue: {} },
        { provide: ProductsService, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: Accounting, useValue: { getAccountingRulesForLoans: () => [] as string[] } },
        {
          provide: AdvancedPaymentStrategy,
          useValue: {
            buildAdvancedPaymentAllocationList: () => [] as unknown[],
            buildAdvancedCreditAllocationList: () => [] as unknown[]
          }
        },
        {
          provide: LoanProducts,
          useValue: { setItemsByDefault: () => [] as unknown[], updateLoanProductDefaults: (value: unknown) => value }
        },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, initialize: jest.fn() }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
            data: of({ loanProductAndTemplate: { accountingMappingOptions: {}, ...template } })
          }
        }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditLoanProductComponent());
    component.loanProductDetailsStep = { loanProductDetails: {} } as any;
    component.loanProductCurrencyStep = { loanProductCurrency: {} } as any;
    component.loanProductTermsStep = { loanProductTerms: {} } as any;
    component.loanProductSettingsStep = { loanProductSettings: {} } as any;
    component.loanProductChargesStep = { loanProductCharges: {} } as any;
    component.loanProductAccountingStep = { loanProductAccounting: {} } as any;
    component.ngOnInit();
    component.advancePaymentStrategy(LoanProducts.ADVANCED_PAYMENT_ALLOCATION_STRATEGY);
    return component;
  }

  function deferredIncomeForm(flags: object): UntypedFormGroup {
    const values = { enableIncomeCapitalization: false, enableBuyDownFee: false, ...flags };
    return new UntypedFormGroup(
      Object.fromEntries(
        Object.entries(values).map(
          ([
            key,
            value
          ]) => [
            key,
            new UntypedFormControl(value)
          ]
        )
      )
    );
  }

  const progressive = { transactionProcessingStrategyCode: LoanProducts.ADVANCED_PAYMENT_ALLOCATION_STRATEGY };

  it('keeps the saved flag when something else is edited', () => {
    const component = setup({ ...progressive, enableChargeAmortization: true });

    expect(component.deferredIncomeRecognition.chargeAmortization).toEqual({ enableChargeAmortization: true });
    expect(component.loanProduct['enableChargeAmortization']).toBe(true);
  });

  it('sends the flag when it is switched off', () => {
    const component = setup({ ...progressive, enableChargeAmortization: true });

    component.setViewChildForm(deferredIncomeForm({ enableChargeAmortization: false }));

    expect(component.loanProduct['enableChargeAmortization']).toBe(false);
  });

  it('turns the flag off when the product stops being progressive', () => {
    const component = setup({ ...progressive, enableChargeAmortization: true });

    component.advancePaymentStrategy('mifos-standard-strategy');

    expect(component.loanProduct['enableChargeAmortization']).toBe(false);
  });

  it('asks for the deferred income account only while the product is progressive', () => {
    const component = setup({ ...progressive, enableChargeAmortization: true });
    expect(component.accountingDeferredIncomeRecognition.chargeAmortization.enableChargeAmortization).toBe(true);

    component.advancePaymentStrategy('mifos-standard-strategy');
    expect(component.accountingDeferredIncomeRecognition).toBeNull();

    component.advancePaymentStrategy(LoanProducts.ADVANCED_PAYMENT_ALLOCATION_STRATEGY);
    expect(component.accountingDeferredIncomeRecognition.chargeAmortization.enableChargeAmortization).toBe(true);
  });

  it('sends nothing new for a product that is not progressive or to a server without the flag', () => {
    const cumulative = setup({ enableChargeAmortization: false });
    cumulative.advancePaymentStrategy('mifos-standard-strategy');
    expect(cumulative.loanProduct).not.toHaveProperty('enableChargeAmortization');

    TestBed.resetTestingModule();
    const olderServer = setup(progressive);
    olderServer.setViewChildForm(deferredIncomeForm({}));
    expect(olderServer.loanProduct).not.toHaveProperty('enableChargeAmortization');
  });
});

describe('EditLoanProductComponent - loan rates', () => {
  /** Submits the product with the chosen rates and returns the request. */
  function submit(chosen: { id: number }[] | undefined, mode?: string): any {
    const updateLoanProduct = jest.fn().mockReturnValue(of({ resourceId: 1 }));
    const createLoanProduct = jest.fn().mockReturnValue(of({ resourceId: 2 }));
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: {} },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: ProductsService, useValue: { updateLoanProduct, createLoanProduct } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: Accounting, useValue: {} },
        { provide: AdvancedPaymentStrategy, useValue: {} },
        {
          provide: LoanProducts,
          useValue: { setItemsByDefault: () => [] as unknown[], buildPayload: (product: unknown) => product }
        },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, initialize: jest.fn(), productType: { value: 'loan' } }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
            data: of({
              mode,
              loanProductAndTemplate: { id: 1, accountingMappingOptions: {}, rates: [
                  { id: 1 },
                  { id: 2 }
                ] }
            })
          }
        }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditLoanProductComponent());
    Object.defineProperty(component, 'loanProduct', { value: chosen ? { rates: chosen } : {} });
    component.submit();
    return mode === 'clone' ? createLoanProduct.mock.calls[0][1] : updateLoanProduct.mock.calls[0][2];
  }

  it('leaves the rates out when they did not change, in any order', () => {
    expect(
      submit([
        { id: 2 },
        { id: 1 }
      ])
    ).not.toHaveProperty('rates');
  });

  it.each([
    [[{ id: 1 }]],
    [[]]
  ])('sends changed rates: %j', (chosen: { id: number }[]) => {
    expect(submit(chosen).rates).toEqual(chosen);
  });

  it('sends the same rates for a clone, which has none yet', () => {
    expect(
      submit(
        [
          { id: 1 },
          { id: 2 }
        ],
        'clone'
      ).rates
    ).toEqual([
      { id: 1 },
      { id: 2 }
    ]);
  });
});

describe('EditLoanProductComponent - repayment reminder days', () => {
  function save(days: object, mode?: string): any {
    const updateLoanProduct = jest.fn().mockReturnValue(of({ resourceId: 1 }));
    const createLoanProduct = jest.fn().mockReturnValue(of({ resourceId: 2 }));
    TestBed.configureTestingModule({
      imports: [EditLoanProductComponent],
      providers: [
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: ProductsService, useValue: { updateLoanProduct, createLoanProduct } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: Accounting, useValue: { getAccountingRulesForLoans: () => [] as string[] } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: AdvancedPaymentStrategy,
          useValue: {
            buildAdvancedPaymentAllocationList: () => [] as unknown[],
            buildAdvancedCreditAllocationList: () => [] as unknown[]
          }
        },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: true,
            isWorkingCapital: false,
            initialize: jest.fn(),
            productType: { value: 'loan' }
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
            data: of({
              mode,
              configurations: {
                globalConfiguration: [
                  { name: LoanProducts.DAYS_BEFORE_REPAYMENT_IS_DUE, value: 1 },
                  { name: LoanProducts.DAYS_AFTER_REPAYMENT_IS_OVERDUE, value: 1 }
                ]
              },
              loanProductAndTemplate: {
                id: 1,
                accountingMappingOptions: {},
                amortizationType: { id: 1 },
                interestType: { id: 0 },
                interestCalculationPeriodType: { id: 1 },
                transactionProcessingStrategyCode: 'mifos-standard-strategy',
                transactionProcessingStrategyOptions: [{ code: 'mifos-standard-strategy' }],
                daysInYearType: { id: 1 },
                daysInMonthType: { id: 1 },
                interestRecalculationNthDayTypeOptions: [],
                loanScheduleType: { code: LoanProducts.LOAN_SCHEDULE_TYPE_CUMULATIVE },
                chargeOffBehaviour: { id: 'REGULAR' },
                ...days
              }
            })
          }
        }
      ]
    })
      .overrideComponent(EditLoanProductComponent, {
        set: { imports: [LoanProductSettingsStepComponent], schemas: [NO_ERRORS_SCHEMA] }
      })
      .overrideComponent(LoanProductSettingsStepComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(EditLoanProductComponent);
    const component = fixture.componentInstance;
    const form = new UntypedFormGroup({});
    component.loanProductDetailsStep = { loanProductDetailsForm: form, loanProductDetails: {} } as any;
    component.loanProductCurrencyStep = { loanProductCurrencyForm: form, loanProductCurrency: {} } as any;
    component.loanProductTermsStep = { loanProductTermsForm: form, loanProductTerms: {} } as any;
    component.loanProductAccountingStep = { loanProductAccountingForm: form, loanProductAccounting: {} } as any;
    fixture.detectChanges();
    component.loanProductChargesStep = { loanProductCharges: {} } as any;
    component.submit();
    return mode === 'clone' ? createLoanProduct.mock.calls[0][1] : updateLoanProduct.mock.calls[0][2];
  }

  it('keeps the own days of an edited product', () => {
    expect(save({ dueDaysForRepaymentEvent: 5, overDueDaysForRepaymentEvent: 7 })).toMatchObject({
      dueDaysForRepaymentEvent: 5,
      overDueDaysForRepaymentEvent: 7
    });
  });

  it('keeps the own days of a cloned product', () => {
    expect(save({ dueDaysForRepaymentEvent: 5, overDueDaysForRepaymentEvent: 7 }, 'clone')).toMatchObject({
      dueDaysForRepaymentEvent: 5,
      overDueDaysForRepaymentEvent: 7
    });
  });

  it.each([
    'edit',
    'clone'
  ])('keeps a product without own days on the global settings: %s', (mode) => {
    expect(save({}, mode)).toMatchObject({
      dueDaysForRepaymentEvent: null,
      overDueDaysForRepaymentEvent: null
    });
  });
});
