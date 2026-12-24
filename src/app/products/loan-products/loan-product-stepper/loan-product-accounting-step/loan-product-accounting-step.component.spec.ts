/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CdkStepper } from '@angular/cdk/stepper';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FontAwesomeTestingModule } from '@fortawesome/angular-fontawesome/testing';

import { GlAccountSelectorComponent } from 'app/shared/accounting/gl-account-selector/gl-account-selector.component';
import { DeferredIncomeRecognition } from '../loan-product-payment-strategy-step/payment-allocation-model';
import { LoanProductService } from '../../services/loan-product.service';
import { LoanProductAccountingStepComponent } from './loan-product-accounting-step.component';

describe('LoanProductAccountingStepComponent deferred income mapping', () => {
  type GlAccountFixture = { id: number; name: string; glCode: string };

  const assetAccount: GlAccountFixture = { id: 21, name: 'Deferred Income Asset', glCode: '112610' };
  const liabilityAccount: GlAccountFixture = { id: 22, name: 'Deferred Capitalized Income', glCode: '2002' };
  const overpaymentAccount: GlAccountFixture = { id: 12, name: 'Overpayment', glCode: '2001' };
  const emptyGlAccounts: GlAccountFixture[] = [];
  const assetAndLiabilityAccounts = [
    assetAccount,
    liabilityAccount,
    overpaymentAccount
  ];
  const liabilityAccounts = [
    liabilityAccount,
    overpaymentAccount
  ];

  const wcMapping: GlAccountFixture = { id: 1, name: 'Account', glCode: '1000' };

  function loanTemplate() {
    return {
      accountingRule: { id: 1 },
      accountingMappingOptions: {
        assetAccountOptions: [assetAccount],
        liabilityAccountOptions: liabilityAccounts,
        incomeAccountOptions: emptyGlAccounts,
        expenseAccountOptions: emptyGlAccounts
      }
    };
  }

  function workingCapitalTemplate() {
    return {
      accountingRule: 'ACC_DEF_REV_AM',
      accountingMappingOptions: {
        assetAccountOptions: [assetAccount],
        liabilityAccountOptions: liabilityAccounts,
        incomeAccountOptions: emptyGlAccounts,
        expenseAccountOptions: emptyGlAccounts
      },
      accountingMappings: {
        fundSourceAccount: wcMapping,
        loanPortfolioAccount: wcMapping,
        transfersInSuspenseAccount: wcMapping,
        incomeFromDiscountFeeAccount: wcMapping,
        incomeFromFeeAccount: wcMapping,
        incomeFromPenaltyAccount: wcMapping,
        incomeFromRecoveryAccount: wcMapping,
        writeOffAccount: wcMapping,
        overpaymentLiabilityAccount: overpaymentAccount,
        deferredIncomeLiabilityAccount: liabilityAccount,
        receivableFeeAccount: wcMapping,
        receivablePenaltyAccount: wcMapping
      }
    };
  }

  async function createFixture(
    productType: 'loan' | 'working-capital'
  ): Promise<ComponentFixture<LoanProductAccountingStepComponent>> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        LoanProductAccountingStepComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot(),
        FontAwesomeTestingModule
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: CdkStepper, useValue: {} },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: productType === 'loan',
            isWorkingCapital: productType === 'working-capital'
          }
        }
      ]
    }).compileComponents();

    return TestBed.createComponent(LoanProductAccountingStepComponent);
  }

  function glAccountSelectors(fixture: ComponentFixture<LoanProductAccountingStepComponent>) {
    return fixture.debugElement
      .queryAll(By.directive(GlAccountSelectorComponent))
      .map((selector) => selector.componentInstance as GlAccountSelectorComponent);
  }

  function deferredIncomeSelectors(fixture: ComponentFixture<LoanProductAccountingStepComponent>) {
    return glAccountSelectors(fixture).filter((selector) => selector.inputLabel === 'Deferred income');
  }

  async function renderStandardLoanAccounting(deferredIncomeRecognition: DeferredIncomeRecognition) {
    const fixture = await createFixture('loan');
    const component = fixture.componentInstance;
    component.loanProductsTemplate = loanTemplate();
    component.accountingRuleData = [
      'None',
      'Cash',
      'Accrual (periodic)',
      'Accrual (upfront)'
    ];
    component.deferredIncomeRecognition = deferredIncomeRecognition;
    fixture.detectChanges();

    component.loanProductAccountingForm.patchValue({ accountingRule: 3 });
    component.setDeferredIncomeRecognitionControls();
    fixture.detectChanges();
    return fixture;
  }

  it('lets a standard loan product map Deferred income to an Asset or a Liability account', async () => {
    const fixture = await renderStandardLoanAccounting({
      capitalizedIncome: { enableIncomeCapitalization: true }
    });

    const selectors = deferredIncomeSelectors(fixture);
    expect(selectors).toHaveLength(1);
    expect(selectors[0].glAccountList).toEqual(assetAndLiabilityAccounts);

    const labels = glAccountSelectors(fixture).map((selector) => selector.inputLabel);
    expect(labels.indexOf('Deferred income')).toBe(labels.indexOf('Fund source') + 1);
    expect(labels.indexOf('Deferred income')).toBeLessThan(labels.indexOf('Over payment liability'));
  });

  it('shows the same Asset and Liability list when only Buy-down fees are enabled', async () => {
    const fixture = await renderStandardLoanAccounting({
      buyDownFee: { enableBuyDownFee: true }
    });

    const selectors = deferredIncomeSelectors(fixture);
    expect(selectors).toHaveLength(1);
    expect(selectors[0].glAccountList).toEqual(assetAndLiabilityAccounts);
  });

  it('keeps an existing Liability Deferred income selection on a standard loan product', async () => {
    const fixture = await renderStandardLoanAccounting({
      capitalizedIncome: { enableIncomeCapitalization: true }
    });
    const component = fixture.componentInstance;

    component.loanProductAccountingForm.patchValue({ deferredIncomeLiabilityAccountId: liabilityAccount.id });
    fixture.detectChanges();

    expect(component.loanProductAccountingForm.get('deferredIncomeLiabilityAccountId')?.value).toBe(
      liabilityAccount.id
    );
    expect(deferredIncomeSelectors(fixture)[0].glAccountList).toEqual(expect.arrayContaining([liabilityAccount]));
  });

  it('accepts an Asset Deferred income selection on a standard loan product', async () => {
    const fixture = await renderStandardLoanAccounting({
      capitalizedIncome: { enableIncomeCapitalization: true }
    });
    const component = fixture.componentInstance;

    component.loanProductAccountingForm.patchValue({ deferredIncomeLiabilityAccountId: assetAccount.id });
    fixture.detectChanges();

    expect(component.loanProductAccounting.deferredIncomeLiabilityAccountId).toBe(assetAccount.id);
  });

  it('hides Deferred income when neither Capitalized income nor Buy-down fees are enabled', async () => {
    const fixture = await renderStandardLoanAccounting({
      capitalizedIncome: { enableIncomeCapitalization: false },
      buyDownFee: { enableBuyDownFee: false }
    });

    expect(deferredIncomeSelectors(fixture)).toHaveLength(0);
  });

  it('keeps Working Capital Deferred income on Liability accounts only', async () => {
    const fixture = await createFixture('working-capital');
    const component = fixture.componentInstance;
    component.loanProductsTemplate = workingCapitalTemplate();
    component.accountingRuleData = [
      'NONE',
      'ACC_DEF_REV_AM'
    ];
    fixture.detectChanges();

    const selectors = deferredIncomeSelectors(fixture);
    expect(selectors).toHaveLength(1);
    expect(selectors[0].glAccountList).toEqual(liabilityAccounts);
    expect(selectors[0].glAccountList).not.toEqual(expect.arrayContaining([assetAccount]));
  });
});
