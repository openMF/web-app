/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { LoansService } from '../loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { EditLoansAccountComponent } from './edit-loans-account.component';

// The stepper pulls in the schedule tab, whose PDF export imports these ES-module-only packages.
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

/** GET /working-capital-loans/{id} serializes client and product as flat ids. */
const WC_LOAN_DETAILS = { id: 1, accountNo: '000000001', clientId: 3, loanProductId: 11 };

/** GET /working-capital-loans/template for a product that allows no override. */
const WC_TEMPLATE_NO_OVERRIDES = {
  loanData: {
    currency: { code: 'EUR' },
    product: {
      id: 11,
      allowAttributeOverrides: {
        delinquencyBucketClassification: false,
        breach: false,
        discountDefault: false,
        periodPaymentFrequency: false,
        periodPaymentFrequencyType: false
      }
    }
  }
};

describe('EditLoansAccountComponent — Working Capital override gating', () => {
  let component: EditLoansAccountComponent;
  let updateLoansAccount: jest.Mock;
  let getWorkingCapitalLoansAccountTemplate: jest.Mock;

  beforeEach(async () => {
    updateLoansAccount = jest.fn().mockReturnValue(of({}));
    getWorkingCapitalLoansAccountTemplate = jest.fn().mockReturnValue(of(WC_TEMPLATE_NO_OVERRIDES));
    await TestBed.configureTestingModule({
      imports: [EditLoansAccountComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ loansAccountAndTemplate: WC_LOAN_DETAILS, loanProductsBasicDetails: [] }),
            snapshot: { params: { loanId: '1' }, queryParamMap: new Map() }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: LoanProductService,
          useValue: {
            initialize: jest.fn(),
            isLoanProduct: false,
            isWorkingCapital: true,
            loanAccountPath: 'working-capital-loans',
            productType: { value: 'working-capital' }
          }
        },
        { provide: LoansService, useValue: { updateLoansAccount, getWorkingCapitalLoansAccountTemplate } },
        { provide: ClientsService, useValue: {} },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (value: string) => value } }
      ]
    })
      .overrideComponent(EditLoansAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(EditLoansAccountComponent).componentInstance;
  });

  it('reads the override switches from the template it already loads, without an extra call', () => {
    expect(getWorkingCapitalLoansAccountTemplate).toHaveBeenCalledTimes(1);
    expect(getWorkingCapitalLoansAccountTemplate).toHaveBeenCalledWith(3, 11);
    expect(component.productDetails.allowAttributeOverrides.breach).toBe(false);
  });

  it('does not resend the loaded gated values when only the external id changes', () => {
    component.loansAccountDetailsStep = {
      loansAccountDetails: {
        productId: 11,
        externalId: 'changed-external-id',
        submittedOnDate: '01 January 2026',
        expectedDisbursementDate: '01 January 2026'
      }
    } as any;
    // getRawValue() still carries the values loaded from the account into the locked controls.
    component.loansAccountTermsStep = {
      loansAccountTerms: {
        principalAmount: 1000,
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
      }
    } as any;

    component.submitWorkingCapitalProduct();

    const payload = updateLoansAccount.mock.calls[0][2];
    expect(payload.externalId).toBe('changed-external-id');
    [
      'delinquencyBucketId',
      'delinquencyGraceDays',
      'delinquencyStartType',
      'breachId',
      'nearBreachId',
      'breachGraceDays',
      'breachStartType',
      'discount',
      'repaymentEvery',
      'repaymentFrequencyType'
    ].forEach((key) => expect(payload).not.toHaveProperty(key));
  });
});

describe('EditLoansAccountComponent — loan product', () => {
  let component: EditLoansAccountComponent;
  let updateLoansAccount: jest.Mock;
  let getCollateralTemplate: jest.Mock;

  beforeEach(async () => {
    updateLoansAccount = jest.fn().mockReturnValue(of({}));
    getCollateralTemplate = jest.fn().mockReturnValue(of([{ collateralId: 9, name: 'Gold' }]));
    await TestBed.configureTestingModule({
      imports: [EditLoansAccountComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ loansAccountAndTemplate: { id: 1, clientId: 3, currency: { code: 'EUR' } } }),
            snapshot: { params: { loanId: '1' }, queryParamMap: new Map() }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: LoanProductService,
          useValue: {
            initialize: jest.fn(),
            isLoanProduct: true,
            isWorkingCapital: false,
            loanAccountPath: 'loans',
            productType: { value: 'loan' }
          }
        },
        { provide: LoansService, useValue: { updateLoansAccount } },
        { provide: ClientsService, useValue: { getCollateralTemplate } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (value: string) => value } }
      ]
    })
      .overrideComponent(EditLoansAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    component = TestBed.createComponent(EditLoansAccountComponent).componentInstance;
  });

  it('loads the collateral options from the client, as the create screen does', () => {
    component.setTemplate({ currency: { code: 'EUR' }, product: {} });

    expect(getCollateralTemplate).toHaveBeenCalledWith(3);
    expect(component.collateralOptions).toEqual([{ collateralId: 9, name: 'Gold' }]);
  });

  it('is not ready to submit while the template of a newly selected product is loading', () => {
    const form = { valid: true, pristine: false };
    component.loansAccountDetailsStep = { loansAccountDetailsForm: form, productSelected: { id: 5 } } as any;
    component.loansAccountTermsStep = { loansAccountTermsForm: form, pristine: true } as any;
    component.setTemplate({ currency: { code: 'EUR' }, product: { id: 5 } });
    expect(component.loansAccountFormValidAndNotPristine).toBe(true);

    component.loansAccountDetailsStep.productSelected = { id: 6 } as any;
    expect(component.loansAccountFormValidAndNotPristine).toBe(false);

    component.setTemplate({ currency: { code: 'EUR' }, product: { id: 6 } });
    expect(component.loansAccountFormValidAndNotPristine).toBe(true);
  });

  it('submits saved and new collateral as id, clientCollateralId and quantity', () => {
    component.loansAccountProductTemplate = { calendarOptions: [] };
    Object.defineProperty(component, 'loansAccount', {
      get: () => ({
        principalAmount: 1000,
        disbursementData: [],
        collateral: [
          { id: 7, type: { collateralId: 4, name: 'Gold' }, value: 3 },
          { type: { collateralId: 9, name: 'Land' }, value: 1 }
        ]
      })
    });

    component.submitLoanProduct();

    expect(updateLoansAccount.mock.calls[0][2].collateral).toEqual([
      { id: 7, clientCollateralId: 4, quantity: 3 },
      { clientCollateralId: 9, quantity: 1 }
    ]);
  });

  describe('charges and tranches', () => {
    const savedTranches = [
      { id: 1, loanChargeId: '21', expectedDisbursementDate: '01 February 2026', principal: 6000 },
      { id: 2, loanChargeId: '22', expectedDisbursementDate: '01 April 2026', principal: 4000 }
    ];

    function submitted(loansAccount: Record<string, unknown>): any {
      component.loansAccountProductTemplate = { calendarOptions: [] };
      Object.defineProperty(component, 'loansAccount', {
        get: () => ({ principalAmount: 10000, disbursementData: [], collateral: [], ...loansAccount })
      });
      component.submitLoanProduct();
      return updateLoansAccount.mock.calls[0][2];
    }

    it('submits every charge of the same type, with the loan charge id of the saved ones', () => {
      const payload = submitted({
        charges: [
          { id: 4, chargeId: 4, amount: 50, dueDate: '10 March 2026' },
          { id: 22, chargeId: 4, amount: 50, dueDate: '10 April 2026' },
          { chargeId: 4, amount: 60, dueDate: '10 May 2026' }
        ]
      });

      expect(payload.charges).toEqual([
        { id: 4, chargeId: 4, amount: 50, dueDate: '10 March 2026' },
        { id: 22, chargeId: 4, amount: 50, dueDate: '10 April 2026' },
        { chargeId: 4, amount: 60, dueDate: '10 May 2026' }
      ]);
    });

    it('submits the id and the loan charge of the saved tranches', () => {
      const newTranche = { expectedDisbursementDate: '01 May 2026', principal: 1000 };

      const payload = submitted({
        multiDisburseLoan: true,
        disbursementData: [
          ...savedTranches,
          newTranche
        ]
      });

      expect(payload.disbursementData).toEqual([
        ...savedTranches,
        newTranche
      ]);
    });

    it('leaves the tranches out when the selected product has none', () => {
      const payload = submitted({ multiDisburseLoan: false, disbursementData: savedTranches });

      expect(payload).not.toHaveProperty('disbursementData');
    });
  });
});
