/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChangeDetectorRef, NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';
import { UntypedFormArray, UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { DeferredIncomeRecognition } from '../loan-product-payment-strategy-step/payment-allocation-model';
import { LoanProductService } from '../../services/loan-product.service';
import { LoanProductAccountingStepComponent } from './loan-product-accounting-step.component';

describe('LoanProductAccountingStepComponent', () => {
  let component: LoanProductAccountingStepComponent;
  let fixture: ComponentFixture<LoanProductAccountingStepComponent>;
  let dialogOpenSpy: jest.Mock;

  beforeEach(async () => {
    dialogOpenSpy = jest.fn().mockReturnValue({ afterClosed: () => of(undefined) });

    await TestBed.configureTestingModule({
      imports: [
        LoanProductAccountingStepComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        UntypedFormBuilder,
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: (): string | null => null } } }
        },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: true,
            isWorkingCapital: false,
            loanProductTypeLabel: 'Loan Product',
            productType: { value: 'loan' }
          }
        },
        {
          provide: MatDialog,
          useValue: { open: dialogOpenSpy }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(LoanProductAccountingStepComponent, {
        set: { template: '' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(LoanProductAccountingStepComponent);
    component = fixture.componentInstance;
    component.loanProductsTemplate = {
      accountingRule: { id: 1 },
      chargeOptions: [],
      penaltyOptions: [],
      paymentTypeOptions: [],
      chargeOffReasonOptions: [],
      writeOffReasonOptions: [],
      capitalizedIncomeClassificationOptions: [],
      buydownFeeClassificationOptions: [],
      accountingMappingOptions: {
        assetAccountOptions: [],
        incomeAccountOptions: [],
        expenseAccountOptions: [],
        liabilityAccountOptions: []
      }
    };
    component.accountingRuleData = [
      { id: 1, value: 'NONE' },
      { id: 2, value: 'CASH BASED' },
      { id: 3, value: 'ACCRUAL PERIODIC' },
      { id: 4, value: 'ACCRUAL UPFRONT' }
    ];
    component.deferredIncomeRecognition = {
      capitalizedIncome: { enableIncomeCapitalization: true },
      buyDownFee: { enableBuyDownFee: true, merchantBuyDownFee: true }
    } as any;
    component.ngOnInit();
  });

  it('removes advanced accounting and deferred income controls when switching from Accrual to None', () => {
    component.loanProductAccountingForm.patchValue({ accountingRule: 3 });
    component.loanProductAccountingForm.patchValue({ advancedAccountingRules: true });
    component.paymentChannelToFundSourceMappings.push(new UntypedFormBuilder().control({ paymentTypeId: 1 }));

    expect(component.loanProductAccountingForm.contains('deferredIncomeLiabilityAccountId')).toBe(true);
    expect(component.loanProductAccountingForm.contains('incomeFromCapitalizationAccountId')).toBe(true);
    expect(component.loanProductAccountingForm.contains('buyDownExpenseAccountId')).toBe(true);
    expect(component.loanProductAccountingForm.contains('incomeFromBuyDownAccountId')).toBe(true);
    expect(component.loanProductAccountingForm.contains('paymentChannelToFundSourceMappings')).toBe(true);

    component.loanProductAccountingForm.patchValue({ accountingRule: 1 });

    expect(component.loanProductAccountingForm.contains('advancedAccountingRules')).toBe(false);
    expect(component.loanProductAccountingForm.contains('paymentChannelToFundSourceMappings')).toBe(false);
    expect(component.loanProductAccountingForm.contains('feeToIncomeAccountMappings')).toBe(false);
    expect(component.loanProductAccountingForm.contains('penaltyToIncomeAccountMappings')).toBe(false);
    expect(component.loanProductAccountingForm.contains('chargeOffReasonToExpenseAccountMappings')).toBe(false);
    expect(component.loanProductAccountingForm.contains('buydownfeeClassificationToIncomeAccountMappings')).toBe(false);
    expect(component.loanProductAccountingForm.contains('capitalizedIncomeClassificationToIncomeAccountMappings')).toBe(
      false
    );
    expect(component.loanProductAccountingForm.contains('writeOffReasonsToExpenseMappings')).toBe(false);
    expect(component.loanProductAccountingForm.contains('deferredIncomeLiabilityAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.contains('incomeFromCapitalizationAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.contains('buyDownExpenseAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.contains('incomeFromBuyDownAccountId')).toBe(false);
  });

  it('removes deferred income controls when switching from Accrual to Cash while preserving advanced mappings', () => {
    component.loanProductAccountingForm.patchValue({ accountingRule: 3 });
    component.loanProductAccountingForm.patchValue({ advancedAccountingRules: true });
    component.paymentChannelToFundSourceMappings.push(new UntypedFormBuilder().control({ paymentTypeId: 1 }));

    component.loanProductAccountingForm.patchValue({ accountingRule: 2 });

    expect(component.loanProductAccountingForm.contains('deferredIncomeLiabilityAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.contains('incomeFromCapitalizationAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.contains('buyDownExpenseAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.contains('incomeFromBuyDownAccountId')).toBe(false);
    expect(component.loanProductAccountingForm.get('advancedAccountingRules')?.value).toBe(true);
    expect(component.paymentChannelToFundSourceMappings.length).toBe(1);
  });

  it('does not throw when add, edit, or delete dialogs are dismissed without a choice', () => {
    component.loanProductAccountingForm.patchValue({ accountingRule: 2 });
    component.loanProductAccountingForm.patchValue({ advancedAccountingRules: true });

    const formArray: UntypedFormArray = component.paymentChannelToFundSourceMappings;
    formArray.push(new UntypedFormBuilder().control({ paymentTypeId: 1, fundSourceAccountId: 2 }));

    expect(() => component.add('PaymentFundSource', formArray)).not.toThrow();
    expect(() => component.edit('PaymentFundSource', formArray, 0)).not.toThrow();
    expect(() => component.delete('PaymentFundSource', formArray, 0)).not.toThrow();
    expect(formArray.length).toBe(1);
  });

  it('handles empty option arrays safely when building dialog formfields', () => {
    expect(() => component.getPaymentFundSourceFormfields()).not.toThrow();
    expect(() => component.getFeesIncomeFormfields()).not.toThrow();
    expect(() => component.getPenaltyIncomeFormfields()).not.toThrow();
    expect(() => component.getChargeOffReasonExpenseFormfields()).not.toThrow();
  });

  it('preserves working-capital deferredIncomeLiabilityAccountId when isLoanProduct is false', () => {
    const loanProductService = TestBed.inject(LoanProductService) as { isLoanProduct: boolean };
    loanProductService.isLoanProduct = false;
    component.loanProductAccountingForm.addControl(
      'deferredIncomeLiabilityAccountId',
      new UntypedFormBuilder().control(42)
    );

    component.setDeferredIncomeRecognitionControls();

    expect(component.loanProductAccountingForm.contains('deferredIncomeLiabilityAccountId')).toBe(true);
    expect(component.loanProductAccountingForm.get('deferredIncomeLiabilityAccountId')?.value).toBe(42);
  });
});

describe('LoanProductAccountingStepComponent - deferred income account', () => {
  const NONE = 1;
  const CASH = 2;
  const ACCRUAL_PERIODIC = 3;

  function setup(recognition: DeferredIncomeRecognition, template = {}) {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: MatDialog, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoanProductAccountingStepComponent());
    component.loanProductsTemplate = { accountingMappingOptions: {}, accountingRule: { id: NONE }, ...template };
    setRecognition(component, recognition);
    component.ngOnInit();
    const rule = component.loanProductAccountingForm.get('accountingRule');
    return { component, rule, form: component.loanProductAccountingForm };
  }

  function setRecognition(component: LoanProductAccountingStepComponent, recognition: DeferredIncomeRecognition) {
    component.deferredIncomeRecognition = recognition;
    component.ngOnChanges({ deferredIncomeRecognition: new SimpleChange(null, recognition, false) });
  }

  const enabled: DeferredIncomeRecognition = { chargeAmortization: { enableChargeAmortization: true } };
  const disabled: DeferredIncomeRecognition = { chargeAmortization: { enableChargeAmortization: false } };

  it('requires the account when charge amortization is switched on', () => {
    const { component, rule, form } = setup(disabled);
    rule.setValue(ACCRUAL_PERIODIC);
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(false);

    setRecognition(component, enabled);
    expect(form.get('deferredIncomeLiabilityAccountId').hasError('required')).toBe(true);

    setRecognition(component, disabled);
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(false);
  });

  it('requires the account when accrual accounting is chosen after the switch, and drops it again', () => {
    const { rule, form } = setup(enabled);
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(false);

    rule.setValue(ACCRUAL_PERIODIC);
    expect(form.get('deferredIncomeLiabilityAccountId').hasError('required')).toBe(true);

    rule.setValue(NONE);
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(false);
    expect(form.valid).toBe(true);
  });

  it('rejects cash based accounting only while charge amortization is on', () => {
    const { component, rule } = setup(enabled);
    rule.setValue(CASH);
    expect(rule.hasError('chargeAmortizationNotSupported')).toBe(true);

    setRecognition(component, disabled);
    expect(rule.valid).toBe(true);
  });

  it('stops asking for the account and allows cash when the product is no longer progressive', () => {
    const { component, rule, form } = setup(enabled);
    rule.setValue(ACCRUAL_PERIODIC);
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(true);

    setRecognition(component, null);
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(false);

    rule.setValue(CASH);
    expect(rule.valid).toBe(true);
  });

  it.each([
    [
      'capitalized income',
      { capitalizedIncome: { enableIncomeCapitalization: true } },
      'incomeFromCapitalizationAccountId'
    ],
    [
      'buy down fees',
      { buyDownFee: { enableBuyDownFee: true } },
      'incomeFromBuyDownAccountId'
    ]
  ])('still requires the accounts of %s', (_, recognition, incomeAccount) => {
    const { component, rule, form } = setup(recognition);
    rule.setValue(ACCRUAL_PERIODIC);

    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(true);
    expect(form.contains(incomeAccount)).toBe(true);

    setRecognition(component, { ...enabled });
    expect(form.contains('deferredIncomeLiabilityAccountId')).toBe(true);
    expect(form.contains(incomeAccount)).toBe(false);
  });

  it('keeps the saved account of a product with charge amortization', () => {
    const account = { id: 5 };
    const accountingMappings = new Proxy(
      { deferredIncomeLiabilityAccount: { id: 42 } },
      { get: (target, key) => (target as Record<PropertyKey, unknown>)[key] ?? account }
    );

    const { form } = setup(enabled, { accountingRule: { id: ACCRUAL_PERIODIC }, accountingMappings });

    expect(form.get('deferredIncomeLiabilityAccountId').value).toBe(42);
  });
});
