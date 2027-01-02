/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, registerLocaleData } from '@angular/common';
import localeFR from '@angular/common/locales/fr';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, Navigation, Router } from '@angular/router';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { LoansService } from '../loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { loanProduct } from '../credit-origination/credit-quotation.fixtures';
import { LoansAccountChargesStepComponent } from '../loans-account-stepper/loans-account-charges-step/loans-account-charges-step.component';
import { CreateLoansAccountComponent } from './create-loans-account.component';

registerLocaleData(localeFR);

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
  let routeData: BehaviorSubject<any>;
  let currentNavigation: jest.Mock;

  beforeEach(async () => {
    routeData = new BehaviorSubject<any>({});
    currentNavigation = jest.fn((): Navigation | null => null);
    createLoansAccount = jest.fn().mockReturnValue(of({ resourceId: 1 }));
    await TestBed.configureTestingModule({
      imports: [CreateLoansAccountComponent],
      providers: [
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { data: routeData, snapshot: { params: {}, queryParamMap: new Map() } } },
        { provide: Router, useValue: { navigate: jest.fn(), currentNavigation } },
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

  it('sends one idempotent native request while the submission is in flight', () => {
    component.productDetails = { allowAttributeOverrides: {} };
    const pending = new Subject<object>();
    createLoansAccount.mockReturnValueOnce(pending);
    component.submit();
    component.submit();
    expect(createLoansAccount).toHaveBeenCalledTimes(1);
    expect(createLoansAccount.mock.calls[0][2]).toEqual(expect.any(String));
    pending.complete();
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

  it('submits a JLG application natively as a jlg loan to the member in the group', () => {
    Object.assign(TestBed.inject(LoanProductService), {
      isLoanProduct: true,
      isWorkingCapital: false,
      loanAccountPath: 'loans',
      productType: { value: 'loan' }
    });
    component.loansAccountTemplate = { clientId: 3, group: { id: 5 } };
    component.selectOriginationProduct(loanProduct);
    expect(component.credit.mode()).toBe('native');
    component.submit();

    expect(createLoansAccount).toHaveBeenCalledWith(
      'loans',
      expect.objectContaining({ clientId: 3, groupId: 5, loanType: 'jlg' }),
      expect.any(String)
    );
  });

  it('reports a submission as pending only until its answer arrives', () => {
    component.productDetails = { allowAttributeOverrides: {} };
    const pending = new Subject<object>();
    createLoansAccount.mockReturnValueOnce(pending);
    expect(component.isSubmissionPending()).toBe(false);

    component.submit();
    expect(component.isSubmissionPending()).toBe(true);

    pending.next({ resourceId: 9 });
    expect(component.isSubmissionPending()).toBe(false);
    pending.complete();
  });

  it('lets the next member submit once the loan of the previous member was created', () => {
    component.productDetails = { allowAttributeOverrides: {} };
    component.loansAccountTemplate = { clientId: 3, group: { id: 5 } };
    const answer = new Subject<object>();
    createLoansAccount.mockReturnValueOnce(answer);
    component.submit();
    answer.next({ resourceId: 9 });
    expect(component.isSubmitting).toBe(true);

    routeData.next({ ...routeData.value, loansAccountTemplate: { clientId: 4, group: { id: 5 } } });

    expect(component.isSubmitting).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);
    answer.complete();
  });

  it('does not submit while a navigation may hand the form to another member', () => {
    component.productDetails = { allowAttributeOverrides: {} };
    currentNavigation.mockReturnValue({} as Navigation);

    component.submit();

    expect(createLoansAccount).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });

  it('starts the application over when the same client is picked in another group', () => {
    component.loansAccountTemplate = { clientId: 3, group: { id: 5 } };
    const firstGroup = component.customerKey;
    component.loansAccountTemplate = { clientId: 3, group: { id: 6 } };

    expect(component.customerKey).not.toBe(firstGroup);
    component.loansAccountTemplate = { clientId: 3 };
    expect(component.customerKey).toBe('client-3');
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
  let createResponse: Subject<any>;
  let navigate: jest.Mock;

  beforeEach(async () => {
    createResponse = new Subject<any>();
    // The redirect to the new loan does not happen, so the page stays open.
    navigate = jest.fn().mockResolvedValue(false);
    await TestBed.configureTestingModule({
      imports: [CreateLoansAccountComponent],
      providers: [
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { data: of({}), snapshot: { params: {}, queryParamMap: new Map() } } },
        { provide: Router, useValue: { navigate, currentNavigation: (): Navigation | null => null } },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: true,
            isWorkingCapital: false,
            loanAccountPath: 'loans',
            productType: { value: 'loan' }
          }
        },
        {
          provide: LoansService,
          useValue: {
            buildLoanRequestPayload: (loansAccount: any) => ({ ...loansAccount }),
            createLoansAccount: jest.fn(() => createResponse)
          }
        },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: {} }
      ]
    })
      .overrideComponent(CreateLoansAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(CreateLoansAccountComponent).componentInstance;
    component.loansAccountDetailsStep = {
      loansAccountDetailsForm: { dirty: false },
      loansAccountDetails: { productId: 11, loanPurposeId: null }
    } as any;
    component.loansAccountTermsStep = {
      loansAccountTermsForm: { dirty: false },
      pristine: true,
      loansAccountTerms: { principal: 1000 }
    } as any;
    component.loansAccountChargesStep = {
      pristine: true,
      loansAccountCharges: { charges: [] },
      hasChargeDraft: () => false
    } as any;
    component.loanDatatables = [{ datatableForm: { dirty: false }, payload: { registeredTableName: 'dt' } }] as any;
    component.loansAccountProductTemplate = { calendarOptions: [], datatables: [] };
  });

  /** Fills in the application and submits it, leaving the create request pending. */
  function submitFilledInApplication(): void {
    (component.loansAccountDetailsForm as any).dirty = true;
    (component.loansAccountTermsForm as any).dirty = true;
    component.submit();
  }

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
    'credit',
    'checking',
    'blocked'
  ] as const)('reports unsaved quotation edits in %s mode', (mode) => {
    component.credit.mode.set(mode);
    expect(component.hasUnsavedChanges()).toBe(false);

    component.credit.financingForm.markAsDirty();
    expect(component.hasUnsavedChanges()).toBe(true);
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

  it('lets the page go while the submitted application is being saved', () => {
    submitFilledInApplication();

    expect(component.isSubmitting).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('reports an edit made while the application is being saved', () => {
    submitFilledInApplication();

    component.loansAccountTermsStep.loansAccountTerms.principal = 2000;

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports an edit made after the loan was created when the redirect fails', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 7 });

    expect(navigate).toHaveBeenCalled();
    expect(component.hasUnsavedChanges()).toBe(false);

    component.loansAccountDetailsStep.loansAccountDetails.loanPurposeId = 4;

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports an edit to a datatable made after the application was submitted', () => {
    submitFilledInApplication();

    (component.loanDatatables as any)[0].payload = { registeredTableName: 'dt', data: { note: 'late' } };

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports an unconfirmed charge edit made after the loan was created when the redirect fails', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 7 });

    component.loansAccountChargesStep.hasChargeDraft = () => true;

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports a field left invalid after the loan was created when the redirect fails', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 7 });

    // Unparseable text in a date field leaves the value empty, so only the form's validity shows the edit.
    (component.loansAccountTermsForm as any).controls = { expectedDisbursementDate: { invalid: true } };

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('keeps the created values clean when nothing changed after creating the loan', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 7 });

    expect(component.isSubmitting).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('reports the filled-in application again when the create request fails', () => {
    submitFilledInApplication();
    createResponse.error(new Error('400'));

    expect(component.isSubmitting).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(true);
  });
});

describe('CreateLoansAccountComponent — due date of a charge', () => {
  // setup-jest.ts replaces localStorage with jest.fn() mocks, so the stored UI language is stubbed on getItem.
  const getItem = localStorage.getItem as jest.Mock;

  afterEach(() => getItem.mockReset());

  it.each([
    { language: 'en', dateFormat: 'dd/MM/yyyy', month: 11, day: 15, sent: '15/11/2027' },
    { language: 'en', dateFormat: 'dd/MM/yyyy', month: 11, day: 5, sent: '05/11/2027' },
    { language: 'fr', dateFormat: 'dd MMMM yyyy', month: 2, day: 15, sent: '15 février 2027' }
  ])('sends the picked date as $sent ($language, $dateFormat)', ({ language, dateFormat, month, day, sent }) => {
    getItem.mockImplementation((key: string) => (key === 'mifosXLanguage' ? JSON.stringify({ code: language }) : null));
    const answer = { data: { value: { date: new Date(2027, month - 1, day) } } };
    TestBed.configureTestingModule({
      imports: [CreateLoansAccountComponent],
      providers: [
        provideHttpClient(),
        DatePipe,
        { provide: ActivatedRoute, useValue: { data: of({}), snapshot: { params: {}, queryParamMap: new Map() } } },
        { provide: Router, useValue: { navigate: jest.fn(), currentNavigation: (): Navigation | null => null } },
        { provide: LoanProductService, useValue: { isLoanProduct: true, loanAccountPath: 'loans' } },
        { provide: SettingsService, useValue: { language: { code: language }, dateFormat, maxFutureDate: new Date() } },
        { provide: ClientsService, useValue: {} },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(answer) }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    }).overrideComponent(CreateLoansAccountComponent, { set: { template: '', imports: [] } });
    const create = jest.spyOn(TestBed.inject(LoansService), 'createLoansAccount').mockReturnValue(new Subject());
    const component = TestBed.createComponent(CreateLoansAccountComponent).componentInstance;
    const chargesStep = TestBed.runInInjectionContext(() => new LoansAccountChargesStepComponent());
    const fee = { chargeId: 6, amount: 5, chargeTimeType: { value: 'Specified due date' } };
    chargesStep.chargesDataSource = [fee];
    chargesStep.editChargeDate(fee);
    component.loansAccountDetailsStep = { loansAccountDetails: { productId: 11 } } as any;
    component.loansAccountTermsStep = {
      loansAccountTerms: {},
      loanCollateral: { collateral: [] },
      disbursementData: { disbursementData: [] }
    } as any;
    component.loansAccountChargesStep = chargesStep;
    component.loansAccountTemplate = { clientId: 3 };
    component.loansAccountProductTemplate = {};

    component.submit();

    expect(create).toHaveBeenCalledWith(
      'loans',
      expect.objectContaining({ charges: [{ chargeId: 6, amount: 5, dueDate: sent }], dateFormat, locale: language }),
      expect.any(String)
    );
  });
});
