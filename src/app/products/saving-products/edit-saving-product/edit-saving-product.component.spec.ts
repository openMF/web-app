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

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Accounting } from 'app/core/utils/accounting';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { CoreEditSavingProductComponent } from './edit-saving-product.component';

describe('CoreEditSavingProductComponent', () => {
  const updateSavingProduct = jest.fn(() => of({ resourceId: 5 }));

  beforeEach(() => {
    updateSavingProduct.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ savingProductAndTemplate: { id: 5 } }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateSavingProduct } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: Accounting, useValue: { getAccountingRulesForSavings: (): string[] => [] } }
      ]
    });
    TestBed.overrideComponent(CoreEditSavingProductComponent, { set: { imports: [], template: '' } });
  });

  describe('advanced accounting rules', () => {
    function submitWithAccounting(accounting: any) {
      const component = TestBed.createComponent(CoreEditSavingProductComponent).componentInstance;
      Object.assign(component, {
        savingProductDetailsStep: {},
        savingProductCurrencyStep: {},
        savingProductTermsStep: {},
        savingProductSettingsStep: {},
        savingProductChargesStep: { savingProductCharges: { charges: [] } },
        savingProductAccountingStep: { savingProductAccounting: accounting }
      });
      component.submit();
    }

    it('sends empty lists when the box is unticked, so Fineract removes the old rules', () => {
      submitWithAccounting({ accountingRule: 2, advancedAccountingRules: false });

      expect(updateSavingProduct).toHaveBeenCalledWith(
        5,
        expect.objectContaining({
          paymentChannelToFundSourceMappings: [],
          feeToIncomeAccountMappings: [],
          penaltyToIncomeAccountMappings: []
        })
      );
      expect(updateSavingProduct).toHaveBeenCalledWith(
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

      expect(updateSavingProduct).toHaveBeenCalledWith(5, expect.objectContaining(rules));
    });
  });
});
