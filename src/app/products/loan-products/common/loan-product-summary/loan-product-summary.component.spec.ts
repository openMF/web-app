/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Accounting } from 'app/core/utils/accounting';
import { LoanProductService } from '../../services/loan-product.service';
import { LoanProductSummaryComponent } from './loan-product-summary.component';

/**
 * Item 1 — Simplify the View page.
 *
 * These tests lock in the view/preview gating that drives the simplified View without rendering the
 * large shared summary template: the read-only View (`action === 'view'`) hides internal/defaulted
 * toggle rows and empty sections, while the Classic create/edit Preview (`action === 'preview'`) stays
 * complete so no configured value is ever hidden before submit.
 */
describe('LoanProductSummaryComponent (view simplification)', () => {
  function createComponent(
    action: string,
    loanProduct: Record<string, unknown>,
    productType: 'loan' | 'working-capital' = 'loan'
  ): LoanProductSummaryComponent {
    // Reset first so a test can build more than one component (e.g. a view and a preview instance).
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: productType === 'loan', isWorkingCapital: productType === 'working-capital' }
        },
        { provide: Accounting, useValue: { getAccountingRulesForLoans: (): string[] => [] } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new LoanProductSummaryComponent());
    component.action = action;
    component.loanProduct = loanProduct as never;
    return component;
  }

  describe('isViewAction', () => {
    it('is true only for the read-only View action', () => {
      expect(createComponent('view', {}).isViewAction).toBe(true);
      expect(createComponent('preview', {}).isViewAction).toBe(false);
    });
  });

  describe('hideToggleInView', () => {
    it('hides a falsy internal toggle in the View but never in Preview', () => {
      expect(createComponent('view', {}).hideToggleInView(false)).toBe(true);
      expect(createComponent('view', {}).hideToggleInView(undefined)).toBe(true);
      expect(createComponent('preview', {}).hideToggleInView(false)).toBe(false);
    });

    it('never hides a meaningful (truthy) value, so user-set config is preserved', () => {
      expect(createComponent('view', {}).hideToggleInView(true)).toBe(false);
      expect(createComponent('preview', {}).hideToggleInView(true)).toBe(false);
    });
  });

  describe('optional section visibility', () => {
    const sections: Array<{ getter: keyof LoanProductSummaryComponent; flag: string }> = [
      { getter: 'showDownPaymentsSection', flag: 'enableDownPayment' },
      { getter: 'showInterestRecalculationSection', flag: 'isInterestRecalculationEnabled' },
      { getter: 'showGuaranteeSection', flag: 'holdGuaranteeFunds' },
      { getter: 'showTrancheSection', flag: 'multiDisburseLoan' }
    ];

    sections.forEach(({ getter, flag }) => {
      it(`${String(getter)} is hidden in the View when ${flag} is off, shown when on`, () => {
        expect(createComponent('view', { [flag]: false })[getter]).toBe(false);
        expect(createComponent('view', { [flag]: true })[getter]).toBe(true);
      });

      it(`${String(getter)} always shows in Preview (Classic create/edit stays complete)`, () => {
        expect(createComponent('preview', { [flag]: false })[getter]).toBe(true);
      });
    });
  });

  describe('showReceivableAccounts', () => {
    it('shows receivables for an accrual loan product, from the saved option (View) or the form value (Preview)', () => {
      expect(createComponent('view', { accountingRule: { id: 3 } }).showReceivableAccounts).toBe(true);
      expect(createComponent('view', { accountingRule: { id: 4 } }).showReceivableAccounts).toBe(true);
      expect(createComponent('preview', { accountingRule: 3 }).showReceivableAccounts).toBe(true);
    });

    it('hides receivables for a cash-based loan product', () => {
      expect(createComponent('view', { accountingRule: { id: 2 } }).showReceivableAccounts).toBe(false);
    });

    it('shows receivables for a working capital product on deferred revenue amortization', () => {
      const saved = { accountingRule: { id: 'ACC_DEF_REV_AM', code: 'wcAccountingRuleType.accrual.def.rev.am' } };
      expect(createComponent('view', saved, 'working-capital').showReceivableAccounts).toBe(true);
      expect(
        createComponent('preview', { accountingRule: 'ACC_DEF_REV_AM' }, 'working-capital').showReceivableAccounts
      ).toBe(true);
    });

    it('hides receivables for a working capital product without accounting', () => {
      expect(
        createComponent('view', { accountingRule: { id: 'NONE' } }, 'working-capital').showReceivableAccounts
      ).toBe(false);
    });
  });

  describe('goodwill credit income accounts in Preview', () => {
    it('looks up the goodwill credit income accounts the Accounting step collected', () => {
      const goodwillFees = { id: 41, name: 'Goodwill fees income', glCode: '4101' };
      const goodwillPenalty = { id: 42, name: 'Goodwill penalty income', glCode: '4102' };
      const incomeAccountOptions = [
        goodwillFees,
        goodwillPenalty
      ];
      const component = createComponent(
        'preview',
        {
          currency: { code: 'USD' },
          amortizationType: { value: 'EIR' },
          accountingRule: 'ACC_DEF_REV_AM',
          incomeFromGoodwillCreditFeesAccountId: 41,
          incomeFromGoodwillCreditPenaltyAccountId: 42
        },
        'working-capital'
      );
      component.loanProductsTemplate = {
        currencyOptions: [],
        accountingMappingOptions: { incomeAccountOptions }
      } as never;

      component.setCurrentValues();

      expect(component.accountingMappings.incomeFromGoodwillCreditFeesAccount).toEqual(goodwillFees);
      expect(component.accountingMappings.incomeFromGoodwillCreditPenaltyAccount).toEqual(goodwillPenalty);
      expect(component.accountingMappings.incomeFromGoodwillCreditInterestAccount).toBeNull();
    });
  });

  describe('deferred income mapping in Preview', () => {
    const assetAccount = { id: 21, name: 'Deferred Income Asset', glCode: '112610' };
    const liabilityAccount = { id: 22, name: 'Deferred Capitalized Income', glCode: '2002' };

    function previewMappings(productType: 'loan' | 'working-capital', deferredIncomeLiabilityAccountId: number) {
      const component = createComponent(
        'preview',
        {
          currency: { code: 'USD' },
          amortizationType: { value: 'EIR' },
          accountingRule: productType === 'loan' ? 3 : 'ACC_DEF_REV_AM',
          interestType: { id: 1, value: 'Declining Balance' },
          interestCalculationPeriodType: { id: 1, value: 'Daily' },
          repaymentFrequencyType: { id: 2, value: 'Months' },
          daysInMonthType: { id: 1, value: 'Actual' },
          daysInYearType: { id: 1, value: 'Actual' },
          interestRateFrequencyType: { id: 3, value: 'Per year' },
          repaymentStartDateType: { id: 1, value: 'Disbursement' },
          loanScheduleType: { code: 'CUMULATIVE', value: 'Cumulative' },
          transactionProcessingStrategyCode: 'mifos-standard-strategy',
          deferredIncomeLiabilityAccountId
        },
        productType
      );
      component.loanProductsTemplate = {
        currencyOptions: [],
        accountingRule: { value: 'ACC_DEF_REV_AM' },
        amortizationTypeOptions: [],
        interestTypeOptions: [],
        interestCalculationPeriodTypeOptions: [],
        repaymentFrequencyTypeOptions: [],
        daysInMonthTypeOptions: [],
        daysInYearTypeOptions: [],
        interestRateFrequencyTypeOptions: [],
        repaymentStartDateTypeOptions: [],
        transactionProcessingStrategyOptions: [{ code: 'mifos-standard-strategy', name: 'Standard' }],
        loanScheduleTypeOptions: [],
        advancedPaymentAllocationTransactionTypes: [],
        creditAllocationTransactionTypes: [],
        advancedPaymentAllocationTypes: [],
        creditAllocationAllocationTypes: [],
        accountingMappingOptions: {
          assetAccountOptions: [assetAccount],
          liabilityAccountOptions: [liabilityAccount]
        }
      } as never;
      component.setCurrentValues();
      return component.accountingMappings.deferredIncomeLiabilityAccount;
    }

    it('resolves an Asset deferred income account for a standard loan product', () => {
      expect(previewMappings('loan', assetAccount.id)).toEqual(assetAccount);
    });

    it('still resolves a Liability deferred income account for a standard loan product', () => {
      expect(previewMappings('loan', liabilityAccount.id)).toEqual(liabilityAccount);
    });

    it('keeps Working Capital deferred income lookup on Liability accounts only', () => {
      expect(previewMappings('working-capital', liabilityAccount.id)).toEqual(liabilityAccount);
      expect(previewMappings('working-capital', assetAccount.id)).toBeNull();
    });

    it('shows the saved Asset deferred income mapping on View without looking accounts up again', () => {
      const component = createComponent('view', {
        currency: { code: 'USD' },
        accountingMappings: { deferredIncomeLiabilityAccount: assetAccount }
      });
      component.loanProductsTemplate = { currencyOptions: [] } as never;

      component.setCurrentValues();

      expect(component.accountingMappings.deferredIncomeLiabilityAccount).toEqual(assetAccount);
    });
  });
});
