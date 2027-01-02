/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { SimpleChange } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { of } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { LoansAccountTermsStepComponent } from './loans-account-terms-step.component';

/**
 * Response of GET /working-capital-loans/{id}?associations=all for an account
 * submitted with a payment rate of 18% and a proposed discount fee of 50.
 */
const WC_LOAN_DETAILS: any = {
  id: 1,
  accountNo: '000000001',
  clientId: 3,
  loanProductId: 11,
  status: { id: 100, code: 'loanStatusType.submitted.and.pending.approval', pendingApproval: true },
  proposedPrincipal: 100,
  approvedPrincipal: 0,
  principal: 100,
  currency: { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€' },
  paymentRate: 18,
  repaymentEvery: 30,
  repaymentFrequencyType: { id: 'DAYS', code: 'DAYS', value: 'DAYS' },
  proposedDiscountFee: 50,
  delinquencyBucket: { id: 2, name: 'WC_DELINQUENCY_BUCKET', ranges: [] },
  breachGraceDays: 0,
  breachStartType: { id: '2', code: 'DISBURSEMENT', value: 'Disbursement' },
  totalPaymentVolume: 360
};

/**
 * Response of GET /working-capital-loans/template?clientId&productId, as reshaped by
 * EditLoansAccountComponent.setTemplate(): the `loanData` payload plus the option lists.
 */
const WC_PRODUCT_TEMPLATE: any = {
  currency: { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€' },
  product: {
    id: 11,
    name: 'WCLP_ACC_DEF_REV_AM',
    principal: 1000,
    allowAttributeOverrides: {
      periodPaymentFrequency: true,
      periodPaymentFrequencyType: true,
      discountDefault: true,
      delinquencyBucketClassification: true,
      breach: true
    }
  },
  options: {
    periodFrequencyTypeOptions: [],
    delinquencyStartTypeOptions: [],
    delinquencyBucketOptions: [],
    breachOptions: [],
    nearBreachOptions: []
  }
};

describe('LoansAccountTermsStepComponent — Working Capital edit mode', () => {
  let fixture: ComponentFixture<LoansAccountTermsStepComponent>;
  let component: LoansAccountTermsStepComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: false, isWorkingCapital: true } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { loanId: '1' }, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    component = fixture.componentInstance;
  });

  /** Angular delivers the resolved account to both inputs before the first ngOnChanges. */
  function firstChange(): void {
    component.loansAccountProductTemplate = WC_LOAN_DETAILS;
    component.loansAccountTemplate = WC_LOAN_DETAILS;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, WC_LOAN_DETAILS, true)
    });
  }

  /** EditLoansAccountComponent.setTemplate() replaces the input once the async template arrives. */
  function templateArrivesChange(): void {
    const previous = component.loansAccountProductTemplate;
    component.loansAccountProductTemplate = WC_PRODUCT_TEMPLATE;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(previous, WC_PRODUCT_TEMPLATE, false)
    });
  }

  function terms() {
    return component.loansAccountTermsForm.getRawValue();
  }

  it('fills the form from the account details on the first ngOnChanges', () => {
    firstChange();

    expect(terms().discount).toBe(50);
    expect(terms().periodPaymentRate).toBe(18);
    expect(terms().principalAmount).toBe(100);
    expect(terms().totalPaymentVolume).toBe(360);
  });

  it('keeps the values after ngOnInit runs', () => {
    firstChange();
    component.ngOnInit();

    expect(terms().discount).toBe(50);
    expect(terms().periodPaymentRate).toBe(18);
    expect(terms().totalPaymentVolume).toBe(360);
  });

  it('keeps the values after the async product template arrives', () => {
    firstChange();
    component.ngOnInit();
    templateArrivesChange();

    expect(terms().discount).toBe(50);
    expect(terms().periodPaymentRate).toBe(18);
    expect(terms().totalPaymentVolume).toBe(360);
  });

  it('keeps the values when the template arrives before ngOnInit', () => {
    firstChange();
    templateArrivesChange();
    component.ngOnInit();

    expect(terms().discount).toBe(50);
    expect(terms().periodPaymentRate).toBe(18);
    expect(terms().totalPaymentVolume).toBe(360);
  });
});

describe('LoansAccountTermsStepComponent — Working Capital breach start type', () => {
  let component: LoansAccountTermsStepComponent;

  const BREACH_START_TYPE_OPTIONS = [
    { id: '1', code: 'LOAN_CREATION', value: 'Loan Creation' },
    { id: '2', code: 'DISBURSEMENT', value: 'Disbursement' }
  ];

  /** Product that defaults breaches to start on disbursement; the template does not copy it into loanData. */
  const TEMPLATE_WITH_BREACH_START: any = {
    ...WC_PRODUCT_TEMPLATE,
    product: {
      ...WC_PRODUCT_TEMPLATE.product,
      breachStartType: { id: '2', code: 'DISBURSEMENT', value: 'Disbursement' }
    },
    options: { ...WC_PRODUCT_TEMPLATE.options, breachStartTypeOptions: BREACH_START_TYPE_OPTIONS }
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: false, isWorkingCapital: true } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
  });

  it('prefills the select with the product default code and exposes the template options', () => {
    component.loansAccountProductTemplate = TEMPLATE_WITH_BREACH_START;
    component.loansAccountTemplate = {};
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, TEMPLATE_WITH_BREACH_START, true)
    });

    expect(component.breachStartTypeOptions).toEqual(BREACH_START_TYPE_OPTIONS);
    expect(component.loansAccountTerms.breachStartType).toBe('DISBURSEMENT');
  });

  it('leaves the select empty when the product has no breach start type', () => {
    component.loansAccountProductTemplate = WC_PRODUCT_TEMPLATE;
    component.loansAccountTemplate = {};
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, WC_PRODUCT_TEMPLATE, true)
    });

    expect(component.loansAccountTerms.breachStartType).toBeNull();
    expect(component.loansAccountTermsForm.valid).toBe(false);
    expect(component.loansAccountTermsForm.get('breachStartType')!.valid).toBe(true);
  });

  it('binds both start types by code, never by numeric id', () => {
    component.loanId = 1;
    const details = {
      ...WC_LOAN_DETAILS,
      delinquencyStartType: { id: '1', code: 'LOAN_CREATION', value: 'Loan Creation' }
    };
    component.loansAccountProductTemplate = details;
    component.loansAccountTemplate = details;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(undefined, details, true) });
    component.ngOnInit();

    expect(component.loansAccountTerms.delinquencyStartType).toBe('LOAN_CREATION');
    expect(component.loansAccountTerms.breachStartType).toBe('DISBURSEMENT');
  });

  it('locks the breach start type with the other breach settings when the product disallows overrides', () => {
    const locked: any = {
      ...TEMPLATE_WITH_BREACH_START,
      product: {
        ...TEMPLATE_WITH_BREACH_START.product,
        allowAttributeOverrides: { ...TEMPLATE_WITH_BREACH_START.product.allowAttributeOverrides, breach: false }
      }
    };
    component.loansAccountProductTemplate = locked;
    component.loansAccountTemplate = {};
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(undefined, locked, true) });

    expect(component.loansAccountTermsForm.get('breachStartType')!.disabled).toBe(true);
    expect(component.loansAccountTerms.breachStartType).toBe('DISBURSEMENT');
  });

  it('maps the account code into the control when editing', () => {
    component.loanId = 1;
    component.loansAccountProductTemplate = WC_LOAN_DETAILS;
    component.loansAccountTemplate = WC_LOAN_DETAILS;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, WC_LOAN_DETAILS, true)
    });
    component.ngOnInit();

    expect(component.loansAccountTerms.breachStartType).toBe('DISBURSEMENT');
  });
});

describe('LoansAccountTermsStepComponent — Working Capital ANNUAL_EIR strategy', () => {
  let fixture: ComponentFixture<LoansAccountTermsStepComponent>;
  let component: LoansAccountTermsStepComponent;

  /** Product priced from an annual EIR of 43.756245 % allowed between 10 % and 60 %. */
  const ANNUAL_EIR_TEMPLATE: any = {
    ...WC_PRODUCT_TEMPLATE,
    product: {
      ...WC_PRODUCT_TEMPLATE.product,
      paymentAmountCalculationStrategy: { id: 'ANNUAL_EIR', code: 'ANNUAL_EIR', value: 'Annual EIR' },
      minAnnualEir: 10,
      annualEir: 43.756245,
      maxAnnualEir: 60,
      discount: 50
    }
  };

  /** Account opened on that product with its own annual EIR override. */
  const ANNUAL_EIR_LOAN_DETAILS: any = {
    ...WC_LOAN_DETAILS,
    paymentRate: null,
    totalPaymentVolume: null,
    annualEir: 40,
    paymentAmountCalculationStrategy: { id: 'ANNUAL_EIR', code: 'ANNUAL_EIR', value: 'Annual EIR' }
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: false, isWorkingCapital: true } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    component = fixture.componentInstance;
  });

  function newLoanFromProduct(): void {
    component.loansAccountProductTemplate = ANNUAL_EIR_TEMPLATE;
    component.loansAccountTemplate = {};
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, ANNUAL_EIR_TEMPLATE, true)
    });
  }

  it('prefills the annual EIR from the product and drops the TPV inputs from the payload', () => {
    newLoanFromProduct();

    expect(component.paymentAmountCalculationStrategy).toBe('ANNUAL_EIR');
    expect(component.loansAccountTermsForm.get('annualEir')!.value).toBe(43.756245);
    expect(component.annualEirBounds).toEqual({ min: 10, max: 60 });

    const terms = component.loansAccountTerms;
    expect(terms.annualEir).toBe(43.756245);
    expect(terms).not.toHaveProperty('totalPaymentVolume');
    expect(terms).not.toHaveProperty('periodPaymentRate');
    expect(terms).not.toHaveProperty('paymentAmount');
  });

  it('validates the annual EIR against the product window and requires a positive discount', () => {
    newLoanFromProduct();
    const form = component.loansAccountTermsForm;

    form.get('annualEir')!.setValue(70);
    expect(form.get('annualEir')!.hasError('outOfBounds')).toBe(true);
    form.get('annualEir')!.setValue('');
    expect(form.get('annualEir')!.hasError('required')).toBe(true);
    form.get('annualEir')!.setValue(0);
    expect(form.get('annualEir')!.hasError('greaterThanZero')).toBe(true);

    form.get('discount')!.setValue(0);
    expect(form.get('discount')!.hasError('greaterThanZero')).toBe(true);
    form.get('discount')!.setValue('');
    expect(form.get('discount')!.hasError('required')).toBe(true);
  });

  it('reads the account override when editing', () => {
    component.loansAccountProductTemplate = ANNUAL_EIR_LOAN_DETAILS;
    component.loansAccountTemplate = ANNUAL_EIR_LOAN_DETAILS;
    component.loanId = 1;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, ANNUAL_EIR_LOAN_DETAILS, true)
    });
    component.loansAccountProductTemplate = ANNUAL_EIR_TEMPLATE;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(ANNUAL_EIR_LOAN_DETAILS, ANNUAL_EIR_TEMPLATE, false)
    });

    expect(component.loansAccountTermsForm.get('annualEir')!.value).toBe(40);
    expect(component.loansAccountTerms).not.toHaveProperty('totalPaymentVolume');
  });
});

describe('LoansAccountTermsStepComponent — Working Capital grace days and start type overrides', () => {
  let component: LoansAccountTermsStepComponent;

  const DELINQUENCY_SETTINGS = [
    'delinquencyBucketId',
    'delinquencyGraceDays',
    'delinquencyStartType'
  ];
  const BREACH_SETTINGS = [
    'breachId',
    'nearBreachId',
    'breachGraceDays',
    'breachStartType'
  ];

  /** Template for a product whose override switches are set to the given values. */
  function templateFor(id: number, overrides: { delinquencyBucketClassification: boolean; breach: boolean }): any {
    return {
      ...WC_PRODUCT_TEMPLATE,
      product: {
        ...WC_PRODUCT_TEMPLATE.product,
        id,
        delinquencyGraceDays: 0,
        delinquencyStartType: { id: '1', code: 'LOAN_CREATION', value: 'Loan Creation' },
        breachGraceDays: 5,
        breachStartType: { id: '2', code: 'DISBURSEMENT', value: 'Disbursement' },
        allowAttributeOverrides: { ...WC_PRODUCT_TEMPLATE.product.allowAttributeOverrides, ...overrides }
      }
    };
  }

  function selectProduct(template: any): void {
    const previous = component.loansAccountProductTemplate;
    component.loansAccountProductTemplate = template;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(previous, template, !previous) });
  }

  function disabled(names: string[]): boolean[] {
    return names.map((name) => component.loansAccountTermsForm.get(name)!.disabled);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: false, isWorkingCapital: true } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
    component.loansAccountTemplate = {};
  });

  it('locks delinquency grace days and start type with the bucket, independently of breach', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: false, breach: true }));

    expect(disabled(DELINQUENCY_SETTINGS)).toEqual([
      true,
      true,
      true
    ]);
    expect(disabled(BREACH_SETTINGS)).toEqual([
      false,
      false,
      false,
      false
    ]);
    // Locked fields still show the product default.
    expect(component.loansAccountTerms.delinquencyGraceDays).toBe(0);
    expect(component.loansAccountTerms.delinquencyStartType).toBe('LOAN_CREATION');
  });

  it('locks breach grace days and start type with the breach, independently of delinquency', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: false }));

    expect(disabled(DELINQUENCY_SETTINGS)).toEqual([
      false,
      false,
      false
    ]);
    expect(disabled(BREACH_SETTINGS)).toEqual([
      true,
      true,
      true,
      true
    ]);
  });

  it('re-evaluates the lock and resets to the new product defaults when the product changes', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: true }));
    component.loansAccountTermsForm.patchValue({ delinquencyGraceDays: 9, breachGraceDays: 9 });

    selectProduct(templateFor(12, { delinquencyBucketClassification: false, breach: false }));

    expect(
      disabled([
        ...DELINQUENCY_SETTINGS,
        ...BREACH_SETTINGS
      ]).every(Boolean)
    ).toBe(true);
    expect(component.loansAccountTerms.delinquencyGraceDays).toBe(0);
    expect(component.loansAccountTerms.breachGraceDays).toBe(5);
  });

  it('rejects negative or fractional grace days when they can be overridden', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: true }));
    const delinquencyGraceDays = component.loansAccountTermsForm.get('delinquencyGraceDays')!;
    const breachGraceDays = component.loansAccountTermsForm.get('breachGraceDays')!;

    delinquencyGraceDays.setValue(-1);
    breachGraceDays.setValue(1.5);
    expect(delinquencyGraceDays.hasError('positiveInteger')).toBe(true);
    expect(breachGraceDays.hasError('positiveInteger')).toBe(true);

    delinquencyGraceDays.setValue(0);
    breachGraceDays.setValue(3);
    expect(delinquencyGraceDays.valid).toBe(true);
    expect(breachGraceDays.valid).toBe(true);
  });

  it('exposes cleared grace days as null while parents stay set', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: true }));
    component.loansAccountTermsForm.patchValue({
      delinquencyBucketId: 2,
      breachId: 3,
      delinquencyGraceDays: '',
      breachGraceDays: ''
    });

    const terms = component.loansAccountTerms;
    expect(terms.delinquencyBucketId).toBe(2);
    expect(terms.breachId).toBe(3);
    expect(terms.delinquencyGraceDays).toBeNull();
    expect(terms.breachGraceDays).toBeNull();
  });

  it('clears delinquency bucket and its dependent grace days and start type on clearProperty', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: true }));
    component.loansAccountTermsForm.patchValue({
      delinquencyBucketId: 2,
      delinquencyGraceDays: 5,
      delinquencyStartType: 'DISBURSEMENT'
    });
    const event = { stopPropagation: jest.fn() } as unknown as Event;
    component.clearProperty(event, 'delinquencyBucketId');

    expect(component.loansAccountTermsForm.get('delinquencyBucketId')!.value).toBe('');
    expect(component.loansAccountTermsForm.get('delinquencyGraceDays')!.value).toBe('');
    expect(component.loansAccountTermsForm.get('delinquencyStartType')!.value).toBe('');
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it('clears breach and near-breach and grace days on clearProperty', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: true }));
    component.loansAccountTermsForm.patchValue({
      breachId: 3,
      nearBreachId: 4,
      breachGraceDays: 5
    });
    const event = { stopPropagation: jest.fn() } as unknown as Event;
    component.clearProperty(event, 'breachId');

    expect(component.loansAccountTermsForm.get('breachId')!.value).toBe('');
    expect(component.loansAccountTermsForm.get('nearBreachId')!.value).toBe('');
    expect(component.loansAccountTermsForm.get('breachGraceDays')!.value).toBe('');
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it('clears only near-breach when nearBreachId is cleared', () => {
    selectProduct(templateFor(11, { delinquencyBucketClassification: true, breach: true }));
    component.loansAccountTermsForm.patchValue({
      breachId: 3,
      nearBreachId: 4,
      breachGraceDays: 5
    });
    const event = { stopPropagation: jest.fn() } as unknown as Event;
    component.clearProperty(event, 'nearBreachId');

    expect(component.loansAccountTermsForm.get('breachId')!.value).toBe(3);
    expect(component.loansAccountTermsForm.get('nearBreachId')!.value).toBe('');
    expect(component.loansAccountTermsForm.get('breachGraceDays')!.value).toBe(5);
    expect(event.stopPropagation).toHaveBeenCalled();
  });
});

describe('LoansAccountTermsStepComponent — nominal interest rate', () => {
  let fixture: ComponentFixture<LoansAccountTermsStepComponent>;
  let component: LoansAccountTermsStepComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    component = fixture.componentInstance;
    component.loansAccountTermsData = { product: {}, interestRatePerPeriod: 5 };
    component.setAdvancedPaymentStrategyControls();
  });

  function interestRate() {
    return component.loansAccountTermsForm.get('interestRatePerPeriod')!;
  }

  it('accepts decimal rates', () => {
    interestRate().setValue(1202.53);
    expect(interestRate().valid).toBe(true);

    interestRate().setValue(0.53);
    expect(interestRate().valid).toBe(true);
  });

  it('accepts a rate with six decimal places', () => {
    interestRate().setValue(1.123456);

    expect(interestRate().valid).toBe(true);
  });

  it('rejects a rate with seven decimal places', () => {
    interestRate().setValue(1.1234567);

    expect(interestRate().hasError('pattern')).toBe(true);
  });

  it('rejects a negative rate', () => {
    interestRate().setValue(-1);

    expect(interestRate().hasError('min')).toBe(true);
  });

  it('requires a rate', () => {
    interestRate().setValue(null);

    expect(interestRate().hasError('required')).toBe(true);
  });

  it('does not rewrite rates below 0.01 while typing', () => {
    component.setNumericFieldListeners();
    interestRate().setValue(0.005);

    expect(interestRate().value).toBe(0.005);
    expect(interestRate().valid).toBe(true);
  });
});

/** Response of GET /loans/template?templateType=individual for a plain 800,000 INR loan product. */
const LOAN_PRODUCT_TEMPLATE: any = {
  currency: { code: 'INR', name: 'Indian Rupee', decimalPlaces: 2, displaySymbol: '₹' },
  principal: 800000,
  termFrequency: 12,
  termPeriodFrequencyType: { id: 2 },
  numberOfRepayments: 12,
  repaymentEvery: 1,
  repaymentFrequencyType: { id: 2 },
  amortizationType: { id: 1 },
  isEqualAmortization: false,
  interestType: { id: 0 },
  isLoanProductLinkedToFloatingRate: false,
  interestCalculationPeriodType: { id: 1 },
  allowPartialPeriodInterestCalculation: false,
  interestRateFrequencyType: { id: 3 },
  interestRatePerPeriod: 12,
  loanScheduleType: { code: 'loanScheduleType.cumulative' },
  interestRateFrequencyTypeOptions: [],
  transactionProcessingStrategyOptions: [],
  product: { id: 1, principal: 800000, allowAttributeOverrides: {} }
};

describe('LoansAccountTermsStepComponent — principal decimals', () => {
  let component: LoansAccountTermsStepComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
    component.loansAccountProductTemplate = LOAN_PRODUCT_TEMPLATE;
    component.loansAccountTemplate = {};
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(undefined, LOAN_PRODUCT_TEMPLATE, true)
    });
  });

  function principal() {
    return component.loansAccountTermsForm.get('principalAmount')!;
  }

  /**
   * `loansAccountFormValid` is an input that tracks this very form's validity, so it flips
   * while the user types — a half-entered amount like `800000.` is momentarily invalid. The
   * re-seed that used to run on every ngOnChanges put the product default back and swallowed
   * the decimal point the user had just typed.
   */
  it('keeps a half-typed amount when an unrelated input flips', () => {
    principal().setValue('800000.');

    component.loansAccountFormValid = false;
    component.ngOnChanges({ loansAccountFormValid: new SimpleChange(true, false, false) });

    expect(principal().value).toBe('800000.');
  });

  it('keeps the finished decimal amount when validity flips back', () => {
    principal().setValue('800000.90');

    component.loansAccountFormValid = true;
    component.ngOnChanges({ loansAccountFormValid: new SimpleChange(false, true, false) });

    expect(principal().value).toBe('800000.90');
  });

  it('still seeds the form from the product template', () => {
    expect(principal().value).toBe(800000);
  });

  it('still re-seeds the form when a new product template arrives', () => {
    principal().setValue('1');
    const nextTemplate = { ...LOAN_PRODUCT_TEMPLATE, principal: 50000 };

    component.loansAccountProductTemplate = nextTemplate;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(LOAN_PRODUCT_TEMPLATE, nextTemplate, false)
    });

    expect(principal().value).toBe(50000);
  });
});

describe('LoansAccountTermsStepComponent — editing a loan application', () => {
  let component: LoansAccountTermsStepComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { loanId: '10' }, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
  });

  it('shows the saved first repayment date in the date picker', () => {
    // GET /loans/{id}/template returns the date as a [year, month, day] array.
    const loanTemplate = {
      ...LOAN_PRODUCT_TEMPLATE,
      accountNo: '000000010',
      loanProductId: 1,
      expectedFirstRepaymentOnDate: [
        2026,
        11,
        15
      ]
    };
    component.loansAccountProductTemplate = LOAN_PRODUCT_TEMPLATE;
    component.loansAccountTemplate = loanTemplate;

    component.ngOnInit();

    expect(component.loansAccountTermsForm.get('repaymentsStartingFromDate')!.value).toEqual(new Date(2026, 10, 15));
  });
});

/**
 * Response of GET /loans/template?templateType=individual&productId&clientId for a semi-monthly
 * product (FINERACT-1322): term and repayment frequency 6, and the product's two due days.
 */
const SEMI_MONTHLY = 6;
const MONTHS = 2;
const FREQUENCY_OPTIONS = [
  { id: 0, value: 'Days' },
  { id: 1, value: 'Weeks' },
  { id: SEMI_MONTHLY, value: 'Semi Monthly' },
  { id: MONTHS, value: 'Months' }
];

function loanTemplate(overrides: Record<string, unknown> = {}): any {
  return {
    loanProductId: 1,
    principal: 1000,
    termFrequency: 12,
    termPeriodFrequencyType: { id: SEMI_MONTHLY },
    numberOfRepayments: 12,
    repaymentEvery: 1,
    repaymentFrequencyType: { id: SEMI_MONTHLY },
    firstRepaymentDayOfMonth: 10,
    secondRepaymentDayOfMonth: 25,
    amortizationType: { id: 1 },
    isEqualAmortization: false,
    interestType: { id: 0 },
    isLoanProductLinkedToFloatingRate: false,
    interestCalculationPeriodType: { id: 1 },
    allowPartialPeriodInterestCalculation: false,
    interestRatePerPeriod: 12,
    interestRateFrequencyType: { id: 3 },
    transactionProcessingStrategyCode: 'mifos-standard-strategy',
    loanScheduleType: { code: 'CUMULATIVE' },
    multiDisburseLoan: false,
    currency: { code: 'USD', displaySymbol: '$' },
    product: { fixedLength: null, allowAttributeOverrides: { repaymentEvery: true } },
    termFrequencyTypeOptions: FREQUENCY_OPTIONS,
    repaymentFrequencyTypeOptions: FREQUENCY_OPTIONS,
    ...overrides
  };
}

describe('LoansAccountTermsStepComponent — semi-monthly loan (create mode)', () => {
  let component: LoansAccountTermsStepComponent;

  function createComponent(template: any): LoansAccountTermsStepComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1) } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, queryParamMap: new Map() } } }
      ]
    }).overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    const instance = fixture.componentInstance;
    instance.loansAccountProductTemplate = template;
    instance.ngOnInit();
    return instance;
  }

  function control(name: string) {
    return component.loansAccountTermsForm.get(name)!;
  }

  it('prefills both product days, locks "repaid every" to 1 and keeps the term frequency semi-monthly', () => {
    component = createComponent(loanTemplate());

    expect(component.isSemiMonthly()).toBe(true);
    expect(control('firstRepaymentDayOfMonth').value).toBe(10);
    expect(control('secondRepaymentDayOfMonth').value).toBe(25);
    expect(control('repaymentEvery').value).toBe(1);
    expect(control('repaymentEvery').disabled).toBe(true);
    expect(control('loanTermFrequencyType').value).toBe(SEMI_MONTHLY);
    expect(component.loansAccountTerms.firstRepaymentDayOfMonth).toBe(10);
    expect(component.loansAccountTerms.secondRepaymentDayOfMonth).toBe(25);
  });

  it('lets the user override the pair and requires both days', () => {
    component = createComponent(loanTemplate());

    control('firstRepaymentDayOfMonth').setValue(1);
    control('secondRepaymentDayOfMonth').setValue(31);
    expect(component.loansAccountTerms.firstRepaymentDayOfMonth).toBe(1);
    expect(component.loansAccountTerms.secondRepaymentDayOfMonth).toBe(31);

    control('secondRepaymentDayOfMonth').setValue(null);
    expect(control('secondRepaymentDayOfMonth').hasError('required')).toBe(true);
    expect(component.loansAccountTerms).not.toHaveProperty('firstRepaymentDayOfMonth');
    expect(component.loansAccountTerms).not.toHaveProperty('secondRepaymentDayOfMonth');
  });

  it('offers only second days after the first and clears a second day the new first day overtakes', () => {
    component = createComponent(loanTemplate());

    control('firstRepaymentDayOfMonth').setValue(26);

    expect(component.secondRepaymentDayOptions()).toEqual([
      27,
      28,
      29,
      30,
      31
    ]);
    expect(control('secondRepaymentDayOfMonth').value).toBeNull();
  });

  it('flags a first repayment date that is not one of the configured due days', () => {
    component = createComponent(loanTemplate());
    control('firstRepaymentDayOfMonth').setValue(5);
    control('secondRepaymentDayOfMonth').setValue(20);

    control('repaymentsStartingFromDate').setValue(new Date(2026, 2, 12));
    expect(control('repaymentsStartingFromDate').hasError('semiMonthlyDueDay')).toBe(true);

    control('repaymentsStartingFromDate').setValue(new Date(2026, 2, 20));
    expect(control('repaymentsStartingFromDate').valid).toBe(true);

    // Changing the second day re-validates the date against the new pair (5th / 25th).
    control('secondRepaymentDayOfMonth').setValue(25);
    expect(control('repaymentsStartingFromDate').hasError('semiMonthlyDueDay')).toBe(true);
  });

  it('accepts the second day capped at the end of a short month', () => {
    component = createComponent(loanTemplate({ firstRepaymentDayOfMonth: 15, secondRepaymentDayOfMonth: 31 }));

    control('repaymentsStartingFromDate').setValue(new Date(2026, 1, 28));
    expect(control('repaymentsStartingFromDate').valid).toBe(true);
  });

  it('keeps the loan term in semi-monthly periods: 12 installments every 1 period is a term of 12', () => {
    component = createComponent(loanTemplate());

    control('numberOfRepayments').setValue(6);
    expect(control('loanTermFrequency').value).toBe(6);
    expect(control('loanTermFrequencyType').value).toBe(SEMI_MONTHLY);
  });

  it('clears and omits both days and re-enables "repaid every" when switching to months', () => {
    component = createComponent(loanTemplate());

    control('repaymentFrequencyType').setValue(MONTHS);

    expect(component.isSemiMonthly()).toBe(false);
    expect(control('firstRepaymentDayOfMonth').value).toBeNull();
    expect(control('secondRepaymentDayOfMonth').value).toBeNull();
    expect(control('firstRepaymentDayOfMonth').valid).toBe(true);
    expect(control('secondRepaymentDayOfMonth').valid).toBe(true);
    expect(control('repaymentEvery').enabled).toBe(true);
    expect(component.loansAccountTerms).not.toHaveProperty('firstRepaymentDayOfMonth');
    expect(component.loansAccountTerms).not.toHaveProperty('secondRepaymentDayOfMonth');
    control('repaymentsStartingFromDate').setValue(new Date(2026, 2, 12));
    expect(control('repaymentsStartingFromDate').valid).toBe(true);
  });

  it('requires both days and syncs the term frequency when a monthly loan is switched to semi-monthly', () => {
    component = createComponent(
      loanTemplate({
        termPeriodFrequencyType: { id: MONTHS },
        repaymentFrequencyType: { id: MONTHS },
        repaymentEvery: 3,
        // Days a product kept from an earlier semi-monthly configuration are not prefilled.
        firstRepaymentDayOfMonth: 10,
        secondRepaymentDayOfMonth: 25
      })
    );
    expect(component.loansAccountTerms).not.toHaveProperty('firstRepaymentDayOfMonth');

    control('repaymentFrequencyType').setValue(SEMI_MONTHLY);

    expect(control('firstRepaymentDayOfMonth').hasError('required')).toBe(true);
    expect(control('secondRepaymentDayOfMonth').hasError('required')).toBe(true);
    expect(control('loanTermFrequencyType').value).toBe(SEMI_MONTHLY);
    expect(control('repaymentEvery').value).toBe(1);
    expect(control('repaymentEvery').disabled).toBe(true);
    expect(control('repaymentFrequencyType').value).toBe(SEMI_MONTHLY);
  });

  it('keeps "repaid every" locked by the product after leaving semi-monthly when overrides are not allowed', () => {
    const template = loanTemplate({
      product: { fixedLength: null, allowAttributeOverrides: { repaymentEvery: false } },
      transactionProcessingStrategyOptions: []
    });
    component = createComponent(template);
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(undefined, template, true) });
    expect(control('repaymentEvery').disabled).toBe(true);

    control('loanTermFrequencyType').setValue(MONTHS);

    expect(component.isSemiMonthly()).toBe(false);
    expect(control('repaymentEvery').disabled).toBe(true);
  });
});

describe('LoansAccountTermsStepComponent — sync repayments with meeting', () => {
  const GROUP = { group: { id: 7 } };
  const JLG = { clientId: 1, group: { id: 7 } };

  function createComponent(
    loansAccountTemplate: unknown,
    overrides: Record<string, unknown> = {},
    allowMeetingSync = true
  ): LoansAccountTermsStepComponent {
    TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1) } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, queryParamMap: new Map() } } }
      ]
    }).overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } });
    const instance = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
    instance.allowMeetingSync = allowMeetingSync;
    instance.loansAccountTemplate = loansAccountTemplate;
    instance.loansAccountProductTemplate = loanTemplate({
      termPeriodFrequencyType: { id: MONTHS },
      repaymentFrequencyType: { id: MONTHS },
      calendarOptions: [{ id: 42 }],
      ...overrides
    });
    instance.ngOnInit();
    return instance;
  }

  it.each([
    [
      'group',
      GROUP
    ],
    [
      'JLG',
      JLG
    ]
  ])('offers the option for a %s loan whose group has a meeting, off until the user checks it', (_type, template) => {
    const component = createComponent(template);

    expect(component.canSyncRepaymentsWithMeeting).toBe(true);
    expect(component.loansAccountTerms.syncRepaymentsWithMeeting).toBe(false);

    component.loansAccountTermsForm.get('syncRepaymentsWithMeeting')!.setValue(true);
    expect(component.loansAccountTerms.syncRepaymentsWithMeeting).toBe(true);
  });

  it.each([
    [
      'an individual loan',
      { clientId: 1 },
      {},
      true
    ],
    [
      'a group without calendar options',
      GROUP,
      { calendarOptions: undefined },
      true
    ],
    [
      'a group without a meeting',
      JLG,
      { calendarOptions: [] },
      true
    ],
    [
      'a page that does not link meetings (GLIM, edit)',
      GROUP,
      {},
      false
    ]
  ])('neither offers nor sends the option for %s', (_case, template, overrides, allowMeetingSync) => {
    const component = createComponent(template, overrides, allowMeetingSync);
    component.loansAccountTermsForm.get('syncRepaymentsWithMeeting')!.setValue(true);

    expect(component.canSyncRepaymentsWithMeeting).toBe(false);
    expect(component.loansAccountTerms).not.toHaveProperty('syncRepaymentsWithMeeting');
  });

  it('withdraws the option when the loan becomes semi-monthly', () => {
    const component = createComponent(JLG);
    component.loansAccountTermsForm.get('syncRepaymentsWithMeeting')!.setValue(true);

    component.loansAccountTermsForm.get('repaymentFrequencyType')!.setValue(SEMI_MONTHLY);

    expect(component.canSyncRepaymentsWithMeeting).toBe(false);
    expect(component.loansAccountTerms).not.toHaveProperty('syncRepaymentsWithMeeting');
  });
});

describe('LoansAccountTermsStepComponent — semi-monthly loan (modify mode)', () => {
  let component: LoansAccountTermsStepComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { loanId: '10' }, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
    // GET /loans/{id}/template returns the loan's own days, which may differ from the product's.
    component.loansAccountProductTemplate = loanTemplate();
    component.loansAccountTemplate = loanTemplate({
      accountNo: '000000010',
      firstRepaymentDayOfMonth: 1,
      secondRepaymentDayOfMonth: 15
    });
    component.ngOnInit();
  });

  it("prefills the loan's own days", () => {
    expect(component.loansAccountTermsForm.get('firstRepaymentDayOfMonth')!.value).toBe(1);
    expect(component.loansAccountTermsForm.get('secondRepaymentDayOfMonth')!.value).toBe(15);
  });

  it('sends neither day when the user did not change them, so the loan keeps its days', () => {
    expect(component.loansAccountTerms).not.toHaveProperty('firstRepaymentDayOfMonth');
    expect(component.loansAccountTerms).not.toHaveProperty('secondRepaymentDayOfMonth');
  });

  it('sends both days when the user changes either of them', () => {
    component.loansAccountTermsForm.get('secondRepaymentDayOfMonth')!.setValue(31);

    expect(component.loansAccountTerms.firstRepaymentDayOfMonth).toBe(1);
    expect(component.loansAccountTerms.secondRepaymentDayOfMonth).toBe(31);
  });
});

describe('LoansAccountTermsStepComponent — collateral and tranche edits', () => {
  let component: LoansAccountTermsStepComponent;
  let dialogResponse: unknown;

  beforeEach(async () => {
    dialogResponse = undefined;
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResponse) }) } },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, queryParamMap: new Map() } } }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
  });

  it('marks the step as changed when a collateral is added', () => {
    const collateral = { collateralId: 4, pctToBase: 100, basePrice: 10 };
    component.collateralOptions = [collateral];
    dialogResponse = { data: { value: { collateral, quantity: 2 } } };

    component.addCollateral();

    expect(component.collateralDataSource).toHaveLength(1);
    expect(component.pristine).toBe(false);
  });

  const goldOption = { collateralId: 4, name: 'Gold', basePrice: 10, pctToBase: 50, quantity: 0 };
  const savedGold = { id: 7, clientCollateralId: 4, quantity: 3, total: 30, totalCollateral: 15 };

  it('shows saved collateral with its name, quantity and totals', () => {
    component.collateralOptions = [goldOption];
    component.setCollateralRows([savedGold]);

    expect(component.collateralDataSource).toEqual([
      { id: 7, type: { collateralId: 4, name: 'Gold', basePrice: 10, pctToBase: 50 }, value: 3 }
    ]);
    expect(component.totalCollateralValue).toBe(15);
  });

  it('fills in saved collateral once the client collateral options arrive', () => {
    component.loanId = 1;
    component.loansAccountTermsData = { collateral: [savedGold] };
    component.setCollateralRows([savedGold]);
    component.collateralOptions = [goldOption];

    component.ngOnChanges({ collateralOptions: new SimpleChange(undefined, [goldOption], false) });

    expect(component.collateralDataSource[0]).toMatchObject({ type: { name: 'Gold' }, value: 3 });
    expect(component.totalCollateralValue).toBe(15);
  });

  it('removes a saved collateral row and its value without throwing', () => {
    component.collateralOptions = [goldOption];
    component.setCollateralRows([savedGold]);
    dialogResponse = { delete: true };

    component.deleteCollateral(0);

    expect(component.collateralDataSource).toHaveLength(0);
    expect(component.totalCollateralValue).toBe(0);
    expect(component.collateralOptions).toHaveLength(1);
    expect(component.pristine).toBe(false);
  });

  it('keeps a deleted saved row deleted and keeps an added row when the template is re-applied', () => {
    component.loanId = 1;
    component.collateralOptions = [goldOption];
    component.setCollateralRows([savedGold]);
    dialogResponse = { delete: true };
    component.deleteCollateral(0);
    const land = { collateralId: 9, name: 'Land', basePrice: 100, pctToBase: 80, quantity: 0 };
    dialogResponse = { data: { value: { collateral: land, quantity: 1 } } };
    component.addCollateral();

    component.setCollateralRows([savedGold]);

    expect(component.collateralDataSource).toEqual([{ type: land, value: 1 }]);
    expect(component.totalCollateralValue).toBe(80);
  });

  it('opens the add dialog and deletes a row before the client collateral options have loaded', () => {
    component.collateralOptions = undefined;
    component.setCollateralRows([savedGold]);
    dialogResponse = { delete: true };

    expect(() => component.deleteCollateral(0)).not.toThrow();
    expect(() => component.addCollateral()).not.toThrow();
    expect(component.collateralDataSource).toHaveLength(0);
  });

  it('leaves the step unchanged when adding a collateral is cancelled', () => {
    component.collateralOptions = [];
    component.addCollateral();
    expect(component.pristine).toBe(true);
  });

  it('marks the step as changed when a tranche is removed', () => {
    component.loansAccountTermsForm = new UntypedFormGroup({ principalAmount: new UntypedFormControl(100) });
    component.disbursementDataSource = [{ principal: 100, expectedDisbursementDate: new Date(2026, 0, 1) }];
    component.totalMultiDisbursed = 100;
    dialogResponse = { delete: true };

    component.removeDisbursementDataEntry(0);

    expect(component.disbursementDataSource).toHaveLength(0);
    expect(component.pristine).toBe(false);
  });
});

describe('LoansAccountTermsStepComponent — collateral and tranche tables', () => {
  let fixture: ComponentFixture<LoansAccountTermsStepComponent>;
  let component: LoansAccountTermsStepComponent;
  let dialogResponse: unknown;

  const gold = { collateralId: 4, name: 'Gold', basePrice: 10, pctToBase: 50 };
  const tranche = { principal: 40, expectedDisbursementDate: new Date(2026, 0, 1) };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResponse) }) } },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, queryParamMap: new Map() } } }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, {
        set: {
          template: 'collaterals: {{ collateralDataSource.length }}, tranches: {{ disbursementDataSource.length }}',
          imports: []
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    component = fixture.componentInstance;
    component.loansAccountTermsForm.patchValue({ principalAmount: 100 });
  });

  /** Runs change detection and returns the text on the page. */
  function pageText(): string {
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  it('shows a collateral as soon as it is added', () => {
    component.collateralOptions = [gold];
    expect(pageText()).toContain('collaterals: 0');

    dialogResponse = { data: { value: { collateral: gold, quantity: 2 } } };
    component.addCollateral();

    expect(pageText()).toContain('collaterals: 1');
  });

  it('removes a collateral as soon as it is deleted', () => {
    component.collateralDataSource = [{ type: gold, value: 2 }];
    expect(pageText()).toContain('collaterals: 1');

    dialogResponse = { delete: true };
    component.deleteCollateral(0);

    expect(pageText()).toContain('collaterals: 0');
  });

  it('shows a tranche as soon as it is added', () => {
    expect(pageText()).toContain('tranches: 0');

    dialogResponse = { data: { value: tranche } };
    component.addDisbursementDataEntry();

    expect(pageText()).toContain('tranches: 1');
  });

  it('removes a tranche as soon as it is deleted', () => {
    component.disbursementDataSource = [tranche];
    expect(pageText()).toContain('tranches: 1');

    dialogResponse = { delete: true };
    component.removeDisbursementDataEntry(0);

    expect(pageText()).toContain('tranches: 0');
  });
});

describe('LoansAccountTermsStepComponent — collateral for a JLG application', () => {
  let component: LoansAccountTermsStepComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParamMap: new Map() } }
        }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
    component.collateralDataSource = [{ type: { collateralId: 4 }, value: 2 }];
  });

  it('does not offer collateral, or send it, for a client in a group', () => {
    component.loansAccountTemplate = { clientId: 1, group: { id: 2 } };

    expect(component.collateralAllowed).toBe(false);
    expect(component.loanCollateral.collateral).toEqual([]);
  });

  it('does not offer collateral, or send it, for terms shared by the members of a group', () => {
    component.loansAccountTemplate = { group: { id: 2 } };
    expect(component.collateralAllowed).toBe(true);

    component.loanPerMember = true;

    expect(component.collateralAllowed).toBe(false);
    expect(component.loanCollateral.collateral).toEqual([]);
  });

  it('keeps collateral for an individual loan', () => {
    component.loansAccountTemplate = { clientId: 1 };

    expect(component.collateralAllowed).toBe(true);
    expect(component.loanCollateral.collateral).toEqual([{ type: { collateralId: 4 }, value: 2 }]);
  });
});

describe('LoansAccountTermsStepComponent — product limits', () => {
  let component: LoansAccountTermsStepComponent;

  /** Product template of a loan product that allows 1,000 to 5,000, 6 to 12 repayments and 1% to 3%. */
  function limitedTemplate(product: Record<string, unknown> = {}): any {
    return {
      ...LOAN_PRODUCT_TEMPLATE,
      principal: 2000,
      numberOfRepayments: 6,
      interestRatePerPeriod: 2,
      product: {
        ...LOAN_PRODUCT_TEMPLATE.product,
        minPrincipal: 1000,
        maxPrincipal: 5000,
        minNumberOfRepayments: 6,
        maxNumberOfRepayments: 12,
        minInterestRatePerPeriod: 1,
        maxInterestRatePerPeriod: 3,
        ...product
      }
    };
  }

  function receive(template: any, previous?: any): void {
    component.loansAccountProductTemplate = template;
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(previous, template, previous === undefined)
    });
  }

  function control(name: string) {
    return component.loansAccountTermsForm.get(name)!;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, queryParamMap: new Map() } } }
      ]
    })
      .overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
    component.loansAccountTemplate = {};
  });

  it('accepts the product defaults', () => {
    receive(limitedTemplate());

    expect(control('principalAmount').valid).toBe(true);
    expect(control('numberOfRepayments').valid).toBe(true);
    expect(control('interestRatePerPeriod').valid).toBe(true);
  });

  it('flags each term that is outside the product range, with the range it must be in', () => {
    receive(limitedTemplate());

    control('principalAmount').setValue('10000');
    control('numberOfRepayments').setValue(24);
    control('interestRatePerPeriod').setValue('10');

    expect(control('principalAmount').getError('outOfRange')).toEqual({ min: 1000, max: 5000 });
    expect(control('numberOfRepayments').getError('outOfRange')).toEqual({ min: 6, max: 12 });
    expect(control('interestRatePerPeriod').getError('outOfRange')).toEqual({ min: 1, max: 3 });
    expect(component.loansAccountTermsForm.valid).toBe(false);
  });

  it('accepts values exactly on the limits', () => {
    receive(limitedTemplate());

    control('principalAmount').setValue('5000');
    control('numberOfRepayments').setValue(6);
    control('interestRatePerPeriod').setValue('3');

    expect(control('principalAmount').hasError('outOfRange')).toBe(false);
    expect(control('numberOfRepayments').hasError('outOfRange')).toBe(false);
    expect(control('interestRatePerPeriod').hasError('outOfRange')).toBe(false);
  });

  it('checks nothing for a product without limits', () => {
    receive(LOAN_PRODUCT_TEMPLATE);

    control('principalAmount').setValue('99999999');
    control('numberOfRepayments').setValue(500);
    control('interestRatePerPeriod').setValue('99');

    expect(control('principalAmount').hasError('outOfRange')).toBe(false);
    expect(control('numberOfRepayments').hasError('outOfRange')).toBe(false);
    expect(control('interestRatePerPeriod').hasError('outOfRange')).toBe(false);
  });

  it('leaves the ranges to the server for a product that varies them by borrower cycle', () => {
    receive(limitedTemplate({ useBorrowerCycle: true }));

    control('principalAmount').setValue('10000');
    control('numberOfRepayments').setValue(24);

    expect(control('principalAmount').hasError('outOfRange')).toBe(false);
    expect(control('numberOfRepayments').hasError('outOfRange')).toBe(false);
  });

  it('uses the limits of the newly picked product', () => {
    const first = limitedTemplate();
    receive(first);
    control('principalAmount').setValue('8000');
    expect(control('principalAmount').hasError('outOfRange')).toBe(true);

    const second = limitedTemplate({ maxPrincipal: 10000 });
    receive({ ...second, principal: 8000 }, first);

    expect(control('principalAmount').value).toBe(8000);
    expect(control('principalAmount').hasError('outOfRange')).toBe(false);
  });

  it('shows a saved value that is outside the range as soon as the step opens', () => {
    receive({ ...limitedTemplate(), numberOfRepayments: 24 });

    expect(control('numberOfRepayments').hasError('outOfRange')).toBe(true);
    expect(control('numberOfRepayments').touched).toBe(true);
    expect(control('principalAmount').touched).toBe(false);
  });

  it('still shows a saved interest rate outside the range once the step has opened', () => {
    // Modify Application: the saved rate of 10 is outside the 1% to 3% range of the product,
    // whose own default is 2. ngOnInit rebuilds the interest rate control after ngOnChanges
    // checked the ranges.
    component.loanId = '10';
    component.loansAccountTemplate = { ...limitedTemplate(), accountNo: '000000010', interestRatePerPeriod: 10 };
    receive(limitedTemplate());
    component.ngOnInit();

    expect(control('interestRatePerPeriod').value).toBe(10);
    expect(control('interestRatePerPeriod').getError('outOfRange')).toEqual({ min: 1, max: 3 });
    expect(control('interestRatePerPeriod').touched).toBe(true);
    expect(control('principalAmount').touched).toBe(false);
  });

  it('checks the interest rate range only while the product has an interest rate field', () => {
    receive(limitedTemplate({ fixedLength: 6 }));

    expect(control('interestRatePerPeriod').disabled).toBe(true);
    expect(control('interestRatePerPeriod').hasError('outOfRange')).toBe(false);
  });

  it('returns true from isEqualPrincipalPayments even when amortizationType is disabled and initializes percentage control', () => {
    const first = {
      ...limitedTemplate(),
      amortizationType: { id: 0, value: 'Equal principal payments' },
      fixedPrincipalPercentagePerInstallment: 25,
      product: {
        ...limitedTemplate().product,
        amortizationType: { id: 0, value: 'Equal principal payments' },
        allowAttributeOverrides: {
          ...limitedTemplate().product.allowAttributeOverrides,
          amortizationType: false
        }
      }
    };
    receive(first);
    component.ngOnInit();

    expect(control('amortizationType').disabled).toBe(true);
    expect(component.isEqualPrincipalPayments()).toBe(true);
    expect(control('fixedPrincipalPercentagePerInstallment')?.value).toBe(25);

    receive(
      {
        ...limitedTemplate(),
        amortizationType: { id: 1, value: 'Equal installments' }
      },
      first
    );
    expect(component.isEqualPrincipalPayments()).toBe(false);
    expect(control('fixedPrincipalPercentagePerInstallment')).toBeNull();
  });

  it('clears fixedPrincipalPercentagePerInstallment when switching to an equal-principal product without a saved percentage', () => {
    const first = {
      ...limitedTemplate(),
      amortizationType: { id: 0, value: 'Equal principal payments' },
      fixedPrincipalPercentagePerInstallment: 25
    };
    receive(first);
    component.ngOnInit();
    expect(control('fixedPrincipalPercentagePerInstallment')?.value).toBe(25);

    receive(
      {
        ...limitedTemplate(),
        amortizationType: { id: 0, value: 'Equal principal payments' }
      },
      first
    );
    expect(control('fixedPrincipalPercentagePerInstallment')?.value).toBe('');
  });
});

describe('LoansAccountTermsStepComponent — loan rates', () => {
  const BASE = { id: 1, name: 'Base rate', percentage: 1.5, active: true };
  const RISK = { id: 2, name: 'Risk premium', percentage: 0.75, active: true };
  const RETIRED = { id: 3, name: 'Retired rate', percentage: 1, active: false };
  let component: LoansAccountTermsStepComponent;

  /** Template of a product that offers two rates and has a default interest rate of 2%. */
  function ratesTemplate(overrides: Record<string, unknown> = {}, product: Record<string, unknown> = {}): any {
    const template = loanTemplate({
      interestRatePerPeriod: 2,
      isRatesEnabled: true,
      transactionProcessingStrategyOptions: [],
      ...overrides
    });
    return {
      ...template,
      product: { ...template.product, id: 5, interestRatePerPeriod: 2, rates: [
          BASE,
          RISK
        ], ...product }
    };
  }

  function create(loanId?: string): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: loanId ? { loanId } : {}, queryParamMap: new Map() } }
        }
      ]
    }).overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } });
    component = TestBed.createComponent(LoansAccountTermsStepComponent).componentInstance;
  }

  function newLoan(template: any): void {
    create();
    component.loansAccountTemplate = {};
    component.loansAccountProductTemplate = template;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(undefined, template, true) });
    component.ngOnInit();
  }

  /** The edit page passes the loan as both the account and the product template. */
  function savedLoan(overrides: Record<string, unknown>): void {
    create('15');
    const loan = ratesTemplate({ accountNo: '000000015', loanProductId: 5, ...overrides });
    component.loansAccountTemplate = loan;
    component.loansAccountProductTemplate = loan;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(undefined, loan, true) });
    component.ngOnInit();
  }

  function choose(ids: number[]): void {
    component.loansAccountTermsForm.patchValue({ rates: ids });
    component.applyRates();
  }

  const interestRate = () => component.loansAccountTermsForm.get('interestRatePerPeriod')!;

  it('starts a new loan with the default interest rate and no rates', () => {
    newLoan(ratesTemplate());

    expect(component.ratesAvailable).toBe(true);
    expect(interestRate().value).toBe(2);
    expect('rates' in component.loansAccountTerms).toBe(false);
  });

  it('sets the interest rate to the sum of the chosen rates and sends their ids', () => {
    newLoan(ratesTemplate());
    choose([
      1,
      2
    ]);

    expect(component.loansAccountTerms.interestRatePerPeriod).toBe(2.25);
    expect(component.loansAccountTerms.rates).toEqual([
      { id: 1 },
      { id: 2 }
    ]);
    expect(component.ratesOutOfDate).toBe(false);
  });

  it('goes back to the default interest rate when all rates are removed', () => {
    newLoan(ratesTemplate());
    choose([1]);
    choose([]);

    expect(interestRate().value).toBe(2);
    expect('rates' in component.loansAccountTerms).toBe(false);
  });

  it('checks the sum against the limits of the product', () => {
    newLoan(ratesTemplate({}, { minInterestRatePerPeriod: 1, maxInterestRatePerPeriod: 2 }));
    choose([
      1,
      2
    ]);

    expect(interestRate().hasError('outOfRange')).toBe(true);
    expect(interestRate().touched).toBe(true);
  });

  it.each([
    [
      'the feature is off',
      { isRatesEnabled: false },
      {}
    ],
    [
      'the product has a floating rate',
      { isLoanProductLinkedToFloatingRate: true },
      {}
    ],
    [
      'the product has a fixed length and no interest',
      {},
      { fixedLength: 30 }
    ],
    [
      'the product offers no rates',
      {},
      { rates: [] }
    ]
  ])('does not offer rates when %s', (_case: string, overrides: any, product: any) => {
    newLoan(ratesTemplate(overrides, product));

    expect(component.ratesAvailable).toBe(false);
    expect('rates' in component.loansAccountTerms).toBe(false);
  });

  it('keeps the interest rate of a saved loan after a rate changed, until the user takes the new sum', () => {
    savedLoan({ interestRatePerPeriod: 2, rates: [
        BASE,
        RISK
      ] });

    expect(interestRate().value).toBe(2);
    expect(component.ratesOutOfDate).toBe(true);

    component.applyRates();
    expect(interestRate().value).toBe(2.25);
    expect(component.ratesOutOfDate).toBe(false);
  });

  it('keeps a saved rate that is no longer active', () => {
    savedLoan({ interestRatePerPeriod: 2.5, rates: [
        BASE,
        RETIRED
      ] });

    expect(component.rateOptions).toEqual([
      BASE,
      RISK,
      RETIRED
    ]);
    expect(component.loansAccountTerms.rates).toEqual([
      { id: 1 },
      { id: 3 }
    ]);
  });

  /** The edit page loads the template of the product after it opens. */
  function productTemplateArrives(productId = 5): void {
    const template = ratesTemplate({}, { id: productId });
    const previous = component.loansAccountProductTemplate;
    component.loansAccountProductTemplate = template;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(previous, template, false) });
  }

  it('keeps the removal of the rates when the template of the same product arrives later', () => {
    savedLoan({ interestRatePerPeriod: 2.25, rates: [
        BASE,
        RISK
      ] });
    choose([]);
    interestRate().setValue(1.8);
    productTemplateArrives();

    expect(component.loansAccountTerms.rates).toEqual([]);
    expect(interestRate().value).toBe(1.8);
  });

  it('keeps the new sum when the template of the same product arrives later', () => {
    savedLoan({ interestRatePerPeriod: 2, rates: [
        BASE,
        RISK
      ] });
    component.applyRates();
    productTemplateArrives();

    expect(component.loansAccountTerms.rates).toEqual([
      { id: 1 },
      { id: 2 }
    ]);
    expect(interestRate().value).toBe(2.25);
  });

  it('selects the saved rates again when the template arrives and nothing was changed', () => {
    savedLoan({ interestRatePerPeriod: 2.25, rates: [
        BASE,
        RISK
      ] });
    productTemplateArrives();

    expect(component.loansAccountTerms.rates).toEqual([
      { id: 1 },
      { id: 2 }
    ]);
  });

  it('recalculates the interest rate when a chosen rate is no longer offered', () => {
    savedLoan({ interestRatePerPeriod: 1.5, rates: [BASE] });
    choose([
      1,
      2
    ]);
    const template = ratesTemplate({}, { rates: [BASE] });
    const previous = component.loansAccountProductTemplate;
    component.loansAccountProductTemplate = template;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(previous, template, false) });

    expect(component.loansAccountTerms.rates).toEqual([{ id: 1 }]);
    expect(interestRate().value).toBe(1.5);
  });

  it('goes back to the default interest rate when none of the chosen rates is offered any more', () => {
    savedLoan({ interestRatePerPeriod: 9 });
    choose([2]);
    const template = ratesTemplate({ interestRatePerPeriod: 2 }, { rates: [] });
    const previous = component.loansAccountProductTemplate;
    component.loansAccountProductTemplate = template;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(previous, template, false) });

    expect(interestRate().value).toBe(2);
    expect('rates' in component.loansAccountTerms).toBe(false);
  });

  describe('when a saved loan moves to another product', () => {
    function moveTo(overrides: Record<string, unknown>, product: Record<string, unknown> = {}): void {
      const template = ratesTemplate(overrides, { id: 6, ...product });
      const previous = component.loansAccountProductTemplate;
      component.loansAccountProductTemplate = template;
      component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(previous, template, false) });
    }

    it('offers rates and the interest rate of the product when the loan had a floating rate', () => {
      savedLoan({ isLoanProductLinkedToFloatingRate: true });
      expect(component.ratesAvailable).toBe(false);
      expect(component.loansAccountTermsForm.contains('interestRatePerPeriod')).toBe(false);

      moveTo({ interestRatePerPeriod: 14, interestRateFrequencyType: { id: 3 } });

      expect(component.isFloatingRate).toBe(false);
      expect(component.ratesAvailable).toBe(true);
      expect(interestRate().value).toBe(14);
      expect(component.loansAccountTermsForm.value.interestRateFrequencyType).toBe(3);
    });

    it('hides the rates when the product has a floating rate', () => {
      savedLoan({ interestRatePerPeriod: 2.25, rates: [
          BASE,
          RISK
        ] });
      moveTo({ isLoanProductLinkedToFloatingRate: true });

      expect(component.ratesAvailable).toBe(false);
      expect(component.loansAccountTermsForm.contains('interestRatePerPeriod')).toBe(false);
      expect(component.loansAccountTerms.rates).toEqual([]);
    });

    it('takes the interest rate and frequency of another product with a normal rate', () => {
      savedLoan({ interestRatePerPeriod: 2.25, interestRateFrequencyType: { id: 2 }, rates: [BASE] });
      moveTo({ interestRatePerPeriod: 14, interestRateFrequencyType: { id: 3 } }, { minInterestRatePerPeriod: 10 });

      expect(interestRate().value).toBe(14);
      expect(interestRate().valid).toBe(true);
      expect(component.loansAccountTermsForm.value.interestRateFrequencyType).toBe(3);
      expect(component.loansAccountTerms.rates).toEqual([]);
    });

    it('takes the interest rate differential of another product with a floating rate', () => {
      savedLoan({ isLoanProductLinkedToFloatingRate: true, interestRateDifferential: 1 });
      moveTo({ isLoanProductLinkedToFloatingRate: true, interestRateDifferential: 4 });

      expect(component.loansAccountTerms.interestRateDifferential).toBe(4);
      expect(component.loansAccountTermsForm.contains('interestRatePerPeriod')).toBe(false);
    });

    it('follows the product on whether the loan has tranches', () => {
      savedLoan({ multiDisburseLoan: true });
      expect(component.loansAccountTerms.multiDisburseLoan).toBe(true);
      expect(component.allowAddDisbursementDetails()).toBe(true);

      moveTo({ multiDisburseLoan: false });

      expect(component.loansAccountTerms.multiDisburseLoan).toBe(false);
      expect(component.allowAddDisbursementDetails()).toBe(false);
    });

    it('offers tranches only when the product allows expected ones', () => {
      savedLoan({ multiDisburseLoan: false });
      expect(component.allowAddDisbursementDetails()).toBe(false);

      moveTo({ multiDisburseLoan: true });
      expect(component.allowAddDisbursementDetails()).toBe(true);

      moveTo({ multiDisburseLoan: true, disallowExpectedDisbursements: true });
      expect(component.allowAddDisbursementDetails()).toBe(false);
    });

    it('takes the saved interest rate and rates again when the user goes back', () => {
      savedLoan({ interestRatePerPeriod: 2.25, rates: [
          BASE,
          RISK
        ] });
      moveTo({ interestRatePerPeriod: 14 });
      productTemplateArrives(5);

      expect(interestRate().value).toBe(2.25);
      expect(component.loansAccountTerms.rates).toEqual([
        { id: 1 },
        { id: 2 }
      ]);
    });
  });

  it('drops the changed rates when another product is selected', () => {
    savedLoan({ interestRatePerPeriod: 2.25, rates: [
        BASE,
        RISK
      ] });
    choose([1]);
    productTemplateArrives(6);

    expect(component.loansAccountTerms.rates).toEqual([]);
  });

  it('sends an empty list and the product default when the saved rates are removed', () => {
    savedLoan({ interestRatePerPeriod: 2.25, rates: [
        BASE,
        RISK
      ] });
    choose([]);

    expect(component.loansAccountTerms.rates).toEqual([]);
    expect(interestRate().value).toBe(2);
  });
});

const MONTH_END_OPTIONS = [
  { id: 'LAST_DAY_OF_MONTH', value: 'Last day of month' },
  { id: 'FIRST_DAY_OF_NEXT_MONTH', value: 'First day of next month' }
];

describe('LoansAccountTermsStepComponent — due date in shorter months', () => {
  const FIRST = MONTH_END_OPTIONS[1];
  const LAST = MONTH_END_OPTIONS[0];

  function monthly(strategy: unknown, productId = 1, overrides: Record<string, unknown> = {}): any {
    const template = loanTemplate({
      termPeriodFrequencyType: { id: MONTHS },
      repaymentFrequencyType: { id: MONTHS },
      monthEndDueDateStrategy: strategy,
      monthEndDueDateStrategyOptions: MONTH_END_OPTIONS,
      loanProductId: productId,
      transactionProcessingStrategyOptions: [],
      ...overrides
    });
    return { ...template, product: { ...template.product, id: productId, monthEndDueDateStrategy: strategy } };
  }

  function createComponent(productTemplate: any, accountTemplate: any = {}, loanId?: string) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1) } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId }, queryParamMap: new Map() } } }
      ]
    }).overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    fixture.componentRef.setInput('loansAccountTemplate', accountTemplate);
    fixture.componentRef.setInput('loansAccountProductTemplate', productTemplate);
    fixture.detectChanges();
    return fixture;
  }

  it('starts with the choice of the product and sends the one of the user', () => {
    const component = createComponent(monthly(FIRST)).componentInstance;
    expect(component.canChooseMonthEndDueDate).toBe(true);
    expect(component.loansAccountTerms.monthEndDueDateStrategy).toBe('FIRST_DAY_OF_NEXT_MONTH');

    component.loansAccountTermsForm.get('monthEndDueDateStrategy')!.setValue('LAST_DAY_OF_MONTH');
    expect(component.loansAccountTerms.monthEndDueDateStrategy).toBe('LAST_DAY_OF_MONTH');
  });

  it('starts with the last day of the month when the product has no choice', () => {
    const component = createComponent(monthly(undefined)).componentInstance;
    expect(component.loansAccountTerms.monthEndDueDateStrategy).toBe('LAST_DAY_OF_MONTH');
  });

  it('neither offers nor sends it when the server does not have the setting', () => {
    const component = createComponent(
      monthly(undefined, 1, { monthEndDueDateStrategyOptions: undefined })
    ).componentInstance;
    expect(component.canChooseMonthEndDueDate).toBe(false);
    expect(component.loansAccountTerms).not.toHaveProperty('monthEndDueDateStrategy');
  });

  it.each([
    [
      'another frequency',
      { repaymentFrequencyType: 1 }
    ],
    [
      'a weekday of the month',
      { repaymentFrequencyNthDayType: 1, repaymentFrequencyDayOfWeekType: 1 }
    ]
  ])('withdraws it for %s', (_case, terms) => {
    const component = createComponent(monthly(FIRST)).componentInstance;
    component.loansAccountTermsForm.patchValue(terms);
    expect(component.canChooseMonthEndDueDate).toBe(false);
    expect(component.loansAccountTerms).not.toHaveProperty('monthEndDueDateStrategy');
  });

  it('withdraws it while the repayments follow the meeting of the group', () => {
    const fixture = createComponent(monthly(FIRST, 1, { calendarOptions: [{ id: 42 }] }), { group: { id: 5 } });
    const component = fixture.componentInstance;
    component.allowMeetingSync = true;
    expect(component.canChooseMonthEndDueDate).toBe(true);

    component.loansAccountTermsForm.get('syncRepaymentsWithMeeting')!.setValue(true);
    expect(component.canChooseMonthEndDueDate).toBe(false);
    expect(component.loansAccountTerms).not.toHaveProperty('monthEndDueDateStrategy');
  });

  it('keeps the choice of a saved loan, and takes the one of another product', () => {
    const saved = { ...monthly(LAST), accountNo: '000000010' };
    const fixture = createComponent(saved, saved, '10');
    const component = fixture.componentInstance;
    const productArrives = (template: any) => {
      fixture.componentRef.setInput('loansAccountProductTemplate', template);
      fixture.detectChanges();
      return component.loansAccountTerms.monthEndDueDateStrategy;
    };

    expect(component.loansAccountTerms.monthEndDueDateStrategy).toBe('LAST_DAY_OF_MONTH');
    expect(productArrives(monthly(FIRST))).toBe('LAST_DAY_OF_MONTH');
    expect(productArrives(monthly(FIRST, 2))).toBe('FIRST_DAY_OF_NEXT_MONTH');
    expect(productArrives(monthly(FIRST))).toBe('LAST_DAY_OF_MONTH');
  });
});

describe('LoansAccountTermsStepComponent — optional terms of a saved loan', () => {
  function editLoan(saved: Record<string, unknown>): LoansAccountTermsStepComponent {
    TestBed.configureTestingModule({
      imports: [LoansAccountTermsStepComponent],
      providers: [
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        DatePipe,
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1) } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '10' }, queryParamMap: new Map() } } }
      ]
    }).overrideComponent(LoansAccountTermsStepComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(LoansAccountTermsStepComponent);
    const loan = loanTemplate({
      accountNo: '000000010',
      termPeriodFrequencyType: { id: MONTHS },
      repaymentFrequencyType: { id: MONTHS },
      transactionProcessingStrategyOptions: [],
      ...saved
    });
    fixture.componentRef.setInput('loansAccountTemplate', loan);
    fixture.componentRef.setInput('loansAccountProductTemplate', loan);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  const firstMonday = { frequency: { id: 3 }, repeatsOnNthDayOfMonth: { id: 1 }, repeatsOnDay: { id: 1 } };

  it('clears the week and the weekday of the repayments together', () => {
    const component = editLoan({ meeting: firstMonday });
    expect(component.loansAccountTerms).toMatchObject({
      repaymentFrequencyNthDayType: 1,
      repaymentFrequencyDayOfWeekType: 1
    });

    component.clearProperty(new Event('click'), 'repaymentFrequencyNthDayType');

    expect(component.loansAccountTerms).toMatchObject({
      repaymentFrequencyNthDayType: '',
      repaymentFrequencyDayOfWeekType: ''
    });
    expect(component.loansAccountTermsForm.dirty).toBe(true);
  });

  it('leaves them empty when the loan follows a day of the month and tops up no other loan', () => {
    const component = editLoan({
      meeting: { frequency: { id: 3 }, repeatsOnNthDayOfMonth: { id: -2 }, repeatsOnDay: { id: 0 } },
      isTopup: false,
      closureLoanId: 0
    });

    expect(component.loansAccountTerms).toMatchObject({
      repaymentFrequencyNthDayType: '',
      repaymentFrequencyDayOfWeekType: '',
      interestChargedFromDate: '',
      isTopup: false,
      loanIdToClose: ''
    });
  });
});
