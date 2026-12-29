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

import { Accounting } from 'app/core/utils/accounting';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditRecurringDepositProductComponent } from './edit-recurring-deposit-product.component';

describe('EditRecurringDepositProductComponent', () => {
  const updateRecurringDepositProduct = jest.fn(() => of({}));

  beforeEach(() => {
    updateRecurringDepositProduct.mockClear();
    const product = { id: 5, activeChart: { id: 7, chartSlabs: [
          { id: 1 },
          { id: 2 }
        ] } };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ recurringDepositProductAndTemplate: product }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateRecurringDepositProduct } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Accounting, useValue: { getAccountingRulesForSavings: (): string[] => [] } }
      ]
    });
    TestBed.overrideComponent(EditRecurringDepositProductComponent, { set: { imports: [], template: '' } });
  });

  it('tells Fineract to delete a slab that was removed from the form', () => {
    const component = TestBed.createComponent(EditRecurringDepositProductComponent).componentInstance;
    const charts = [{ id: 7, chartSlabs: [{ id: 1 }] }];
    Object.assign(component, {
      recurringDepositProductDetailsStep: {},
      recurringDepositProductCurrencyStep: {},
      recurringDepositProductTermsStep: {},
      recurringDepositProductSettingsStep: {},
      recurringDepositProductInterestRateChartStep: { recurringDepositProductInterestRateChart: { charts } },
      recurringDepositProductChargesStep: { recurringDepositProductCharges: { charges: [] } },
      recurringDepositProductAccountingStep: {}
    });

    component.submit();

    expect(updateRecurringDepositProduct).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ charts: [{ id: 7, chartSlabs: [
              { id: 2, delete: true },
              { id: 1 }
            ] }] })
    );
    // The preview step reads this value, so the deleted slab must not be in it
    expect(component.recurringDepositProduct.charts).toEqual(charts);
  });

  describe('advanced accounting rules', () => {
    function submitWithAccounting(accounting: any) {
      const component = TestBed.createComponent(EditRecurringDepositProductComponent).componentInstance;
      Object.assign(component, {
        recurringDepositProductDetailsStep: {},
        recurringDepositProductCurrencyStep: {},
        recurringDepositProductTermsStep: {},
        recurringDepositProductSettingsStep: {},
        recurringDepositProductInterestRateChartStep: { recurringDepositProductInterestRateChart: { charts: [] } },
        recurringDepositProductChargesStep: { recurringDepositProductCharges: { charges: [] } },
        recurringDepositProductAccountingStep: { recurringDepositProductAccounting: accounting }
      });
      component.submit();
    }

    it('sends empty lists when the box is unticked, so Fineract removes the old rules', () => {
      submitWithAccounting({ accountingRule: 2, advancedAccountingRules: false });

      expect(updateRecurringDepositProduct).toHaveBeenCalledWith(
        5,
        expect.objectContaining({
          paymentChannelToFundSourceMappings: [],
          feeToIncomeAccountMappings: [],
          penaltyToIncomeAccountMappings: []
        })
      );
      expect(updateRecurringDepositProduct).toHaveBeenCalledWith(
        5,
        expect.not.objectContaining({ advancedAccountingRules: false })
      );
    });

    it('sends the rules of the form when the box is ticked', () => {
      const rules = {
        paymentChannelToFundSourceMappings: [{ paymentTypeId: 1, fundSourceAccountId: 26 }],
        feeToIncomeAccountMappings: [{ chargeId: 80, incomeAccountId: 30 }],
        penaltyToIncomeAccountMappings: [] as any[]
      };

      submitWithAccounting({ accountingRule: 2, advancedAccountingRules: true, ...rules });

      expect(updateRecurringDepositProduct).toHaveBeenCalledWith(5, expect.objectContaining(rules));
    });
  });
});
