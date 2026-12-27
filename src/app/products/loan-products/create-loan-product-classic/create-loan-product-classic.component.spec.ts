/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { Accounting } from 'app/core/utils/accounting';
import { LoanProducts } from '../loan-products';
import { LoanProductService } from '../services/loan-product.service';
import { AdvancedPaymentStrategy } from '../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';
import { CreateLoanProductClassicComponent } from './create-loan-product-classic.component';

describe('CreateLoanProductClassicComponent - charge amortization', () => {
  function setup(template: object): CreateLoanProductClassicComponent {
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
            data: of({ loanProductsTemplate: { accountingMappingOptions: {}, ...template } })
          }
        }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateLoanProductClassicComponent());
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

  it('sends the flag of a progressive product', () => {
    const component = setup({ enableChargeAmortization: false });
    expect(component.loanProduct['enableChargeAmortization']).toBe(false);

    component.setViewChildForm(deferredIncomeForm({ enableChargeAmortization: true }));

    expect(component.loanProduct['enableChargeAmortization']).toBe(true);
  });

  it('forgets the flag when the product stops being progressive', () => {
    const component = setup({ enableChargeAmortization: false });
    component.setViewChildForm(deferredIncomeForm({ enableChargeAmortization: true }));

    component.advancePaymentStrategy('mifos-standard-strategy');

    expect(component.deferredIncomeRecognition).toEqual({});
    expect(component.loanProduct).not.toHaveProperty('enableChargeAmortization');
  });

  it('sends nothing new to a server without the flag', () => {
    const component = setup({});
    component.setViewChildForm(deferredIncomeForm({}));

    expect(component.deferredIncomeRecognition).not.toHaveProperty('chargeAmortization');
    expect(component.loanProduct).not.toHaveProperty('enableChargeAmortization');
  });
});
