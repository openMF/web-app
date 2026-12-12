/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { LoansService } from '../loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { loanProduct } from '../credit-origination/credit-quotation.fixtures';
import { CreateLoansAccountComponent } from './create-loans-account.component';

// The stepper pulls in the schedule tab, whose PDF export imports these ES-module-only packages.
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

/**
 * Terms as LoansAccountTermsStepComponent.loansAccountTerms returns them: getRawValue() keeps
 * the values of the controls locked by the product, so every gated key is present here.
 * Cleared fields are already null (see loansAccountTerms getter).
 */
const RAW_TERMS = {
  principalAmount: 1000,
  totalPaymentVolume: 5000,
  periodPaymentRate: 18,
  discount: 10,
  repaymentEvery: 30,
  repaymentFrequencyType: 'DAYS',
  delinquencyBucketId: 2,
  delinquencyGraceDays: 0,
  delinquencyStartType: 'LOAN_CREATION',
  breachId: 3,
  nearBreachId: 4,
  breachGraceDays: 5,
  breachStartType: 'DISBURSEMENT'
};

const DELINQUENCY_KEYS = [
  'delinquencyBucketId',
  'delinquencyGraceDays',
  'delinquencyStartType'
];
const BREACH_KEYS = [
  'breachId',
  'nearBreachId',
  'breachGraceDays',
  'breachStartType'
];

describe('CreateLoansAccountComponent — Working Capital override gating', () => {
  let component: CreateLoansAccountComponent;
  let createLoansAccount: jest.Mock;

  beforeEach(async () => {
    createLoansAccount = jest.fn().mockReturnValue(of({ resourceId: 1 }));
    await TestBed.configureTestingModule({
      imports: [CreateLoansAccountComponent],
      providers: [
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { data: of({}), snapshot: { params: {}, queryParamMap: new Map() } } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: false,
            isWorkingCapital: true,
            loanAccountPath: 'working-capital-loans',
            productType: { value: 'working-capital' }
          }
        },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: { formatDate: (value: string) => value } }
      ]
    })
      .overrideComponent(CreateLoansAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    jest.spyOn(TestBed.inject(LoansService), 'createLoansAccount').mockImplementation(createLoansAccount);
    component = TestBed.createComponent(CreateLoansAccountComponent).componentInstance;
    component.loansAccountDetailsStep = {
      loansAccountDetails: {
        productId: 11,
        submittedOnDate: '01 January 2026',
        expectedDisbursementDate: '01 January 2026'
      }
    } as any;
    component.loansAccountTermsStep = {
      loansAccountTerms: { ...RAW_TERMS },
      disbursementData: { disbursementData: [] }
    } as any;
    component.loansAccountProductTemplate = { client: { id: 3 } };
  });

  function submittedPayload(allowAttributeOverrides: Record<string, boolean>): Record<string, unknown> {
    component.productDetails = { allowAttributeOverrides };
    component.submitWorkingCapitalProduct();
    return createLoansAccount.mock.calls[0][1];
  }

  it('omits every gated key when the product allows no override', () => {
    const payload = submittedPayload({
      delinquencyBucketClassification: false,
      breach: false,
      discountDefault: false,
      periodPaymentFrequency: false,
      periodPaymentFrequencyType: false
    });

    [
      ...DELINQUENCY_KEYS,
      ...BREACH_KEYS,
      'discount',
      'repaymentEvery',
      'repaymentFrequencyType'
    ].forEach((key) => expect(payload).not.toHaveProperty(key));
  });

  it('gates breach and delinquency settings independently', () => {
    const payload = submittedPayload({ delinquencyBucketClassification: false, breach: true });

    DELINQUENCY_KEYS.forEach((key) => expect(payload).not.toHaveProperty(key));
    expect(payload).toMatchObject({
      breachId: 3,
      nearBreachId: 4,
      breachGraceDays: 5,
      breachStartType: 'DISBURSEMENT'
    });
  });

  it('sends grace days and start types when both switches allow overriding', () => {
    const payload = submittedPayload({ delinquencyBucketClassification: true, breach: true });

    expect(payload).toMatchObject({
      delinquencyGraceDays: 0,
      delinquencyStartType: 'LOAN_CREATION',
      breachGraceDays: 5,
      breachStartType: 'DISBURSEMENT'
    });
  });

  it('keeps every native submission entry point unavailable for policy-backed quotations', () => {
    component.credit.mode.set('credit');
    component.submit();
    component.submitLoanProduct();
    component.submitWorkingCapitalProduct();
    expect(createLoansAccount).not.toHaveBeenCalled();
  });

  it('submits a group-only application to the native loans endpoint with its group ID', () => {
    Object.assign(TestBed.inject(LoanProductService), {
      isLoanProduct: true,
      isWorkingCapital: false,
      loanAccountPath: 'loans',
      productType: { value: 'loan' }
    });
    component.loansAccountTemplate = { group: { id: 5 } };
    component.selectOriginationProduct(loanProduct);
    component.submit();

    expect(createLoansAccount).toHaveBeenCalledWith(
      'loans',
      expect.objectContaining({ groupId: 5, loanType: 'group' }),
      expect.any(String)
    );
    expect(createLoansAccount.mock.calls[0][1]).not.toHaveProperty('clientId');
  });

  it('forwards nulls from cleared terms (getter already normalised empties to null)', () => {
    component.loansAccountTermsStep = {
      loansAccountTerms: {
        ...RAW_TERMS,
        delinquencyBucketId: null,
        delinquencyGraceDays: null,
        delinquencyStartType: null,
        breachId: null,
        nearBreachId: null,
        breachGraceDays: null,
        breachStartType: null
      }
    } as any;

    const payload = submittedPayload({ delinquencyBucketClassification: true, breach: true });

    expect(payload.delinquencyBucketId).toBeNull();
    expect(payload.delinquencyGraceDays).toBeNull();
    expect(payload.breachId).toBeNull();
    expect(payload.breachGraceDays).toBeNull();
    expect(payload.nearBreachId).toBeNull();
  });
});

describe('CreateLoansAccountComponent — unsaved changes', () => {
  let component: CreateLoansAccountComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreateLoansAccountComponent],
      providers: [
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { data: of({}), snapshot: { params: {}, queryParamMap: new Map() } } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: LoansService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: {} }
      ]
    })
      .overrideComponent(CreateLoansAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(CreateLoansAccountComponent).componentInstance;
    component.loansAccountDetailsStep = { loansAccountDetailsForm: { dirty: false } } as any;
    component.loansAccountTermsStep = { loansAccountTermsForm: { dirty: false }, pristine: true } as any;
    component.loansAccountChargesStep = { pristine: true } as any;
    component.loanDatatables = [{ datatableForm: { dirty: false } }] as any;
  });

  it('has nothing to lose when the user has not touched the application', () => {
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('has nothing to lose before the steps are rendered', () => {
    component.loansAccountDetailsStep = undefined;
    component.loansAccountTermsStep = undefined;
    component.loansAccountChargesStep = undefined;
    component.loanDatatables = undefined;
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it.each([
    [
      'the details step',
      (c: CreateLoansAccountComponent) => ((c.loansAccountDetailsForm as any).dirty = true)
    ],
    [
      'the terms step',
      (c: CreateLoansAccountComponent) => ((c.loansAccountTermsForm as any).dirty = true)
    ],
    [
      'collateral or tranches on the terms step',
      (c: CreateLoansAccountComponent) => (c.loansAccountTermsStep.pristine = false)
    ],
    [
      'the charges step',
      (c: CreateLoansAccountComponent) => (c.loansAccountChargesStep.pristine = false)
    ],
    [
      'a datatable step',
      (c: CreateLoansAccountComponent) => ((c.loanDatatables as any)[0].datatableForm.dirty = true)
    ]
  ])('reports unsaved changes made on %s', (_step, edit) => {
    edit(component);
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('lets the page go once the application has been submitted', () => {
    (component.loansAccountDetailsForm as any).dirty = true;
    component.isSubmitting = true;
    expect(component.hasUnsavedChanges()).toBe(false);
  });
});
