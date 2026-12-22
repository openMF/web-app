/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormBuilder, FormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SavingProductAccountingStepComponent } from './saving-product-accounting-step.component';

describe('SavingProductAccountingStepComponent', () => {
  let component: SavingProductAccountingStepComponent;
  let fixture: ComponentFixture<SavingProductAccountingStepComponent>;
  let dialogOpenMock: jest.Mock;

  const baseTemplate = {
    accountingRule: { id: 1 },
    chargeOptions: [{ id: 10, name: 'Fee 1' }],
    penaltyOptions: [{ id: 20, name: 'Penalty 1' }],
    paymentTypeOptions: [{ id: 30, name: 'Cash' }],
    accountingMappingOptions: {
      assetAccountOptions: [{ id: 101, name: 'Cash Asset' }],
      incomeAccountOptions: [{ id: 201, name: 'Fee Income' }],
      expenseAccountOptions: [{ id: 301, name: 'Interest Expense' }],
      liabilityAccountOptions: [{ id: 401, name: 'Savings Control' }]
    }
  };

  beforeEach(async () => {
    dialogOpenMock = jest.fn();

    await TestBed.configureTestingModule({
      imports: [
        SavingProductAccountingStepComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: CdkStepper, useValue: {} },
        { provide: MatDialog, useValue: { open: dialogOpenMock } }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(SavingProductAccountingStepComponent);
    component = fixture.componentInstance;
    component.isDormancyTrackingActive = new FormControl(false);
    component.allowOverdraft = new FormControl(false);
    component.savingProductsTemplate = baseTemplate;
  });

  it('removes interestReceivableAccountId when switching from Accrual (3) to Cash (2)', () => {
    component.allowOverdraft.setValue(true);
    fixture.detectChanges();

    component.savingProductAccountingForm.get('accountingRule')?.setValue(3);
    expect(component.savingProductAccountingForm.contains('interestReceivableAccountId')).toBe(true);
    expect(component.savingProductAccountingForm.contains('feesReceivableAccountId')).toBe(true);

    component.savingProductAccountingForm.get('accountingRule')?.setValue(2);
    expect(component.savingProductAccountingForm.contains('interestReceivableAccountId')).toBe(false);
    expect(component.savingProductAccountingForm.contains('feesReceivableAccountId')).toBe(false);
    expect(component.savingProductAccountingForm.contains('penaltiesReceivableAccountId')).toBe(false);
    expect(component.savingProductAccountingForm.contains('interestPayableAccountId')).toBe(false);
  });

  it('clears advanced mapping arrays and prevents overdraft/dormancy listeners from leaking into None (1)', () => {
    fixture.detectChanges();

    component.savingProductAccountingForm.get('accountingRule')?.setValue(3);
    component.savingProductAccountingForm.get('advancedAccountingRules')?.setValue(true);
    expect(component.savingProductAccountingForm.contains('paymentChannelToFundSourceMappings')).toBe(true);

    component.savingProductAccountingForm.get('accountingRule')?.setValue(1);
    expect(component.savingProductAccountingForm.contains('paymentChannelToFundSourceMappings')).toBe(false);
    expect(component.savingProductAccountingForm.contains('feeToIncomeAccountMappings')).toBe(false);
    expect(component.savingProductAccountingForm.contains('penaltyToIncomeAccountMappings')).toBe(false);

    component.allowOverdraft.setValue(true);
    component.isDormancyTrackingActive.setValue(true);
    expect(component.savingProductAccountingForm.contains('interestReceivableAccountId')).toBe(false);
    expect(component.savingProductAccountingForm.contains('escheatLiabilityId')).toBe(false);
  });

  it('adds and removes interestReceivableAccountId and escheatLiabilityId when toggling input controls under active rules', () => {
    fixture.detectChanges();

    component.savingProductAccountingForm.get('accountingRule')?.setValue(3);
    expect(component.savingProductAccountingForm.contains('interestReceivableAccountId')).toBe(false);
    expect(component.savingProductAccountingForm.contains('escheatLiabilityId')).toBe(false);

    component.allowOverdraft.setValue(true);
    component.isDormancyTrackingActive.setValue(true);
    expect(component.savingProductAccountingForm.contains('interestReceivableAccountId')).toBe(true);
    expect(component.savingProductAccountingForm.contains('escheatLiabilityId')).toBe(true);

    component.allowOverdraft.setValue(false);
    component.isDormancyTrackingActive.setValue(false);
    expect(component.savingProductAccountingForm.contains('interestReceivableAccountId')).toBe(false);
    expect(component.savingProductAccountingForm.contains('escheatLiabilityId')).toBe(false);
  });

  it('does not enable advancedAccountingRules for empty arrays and creates FormGroups when mappings exist', () => {
    component.savingProductsTemplate = {
      ...baseTemplate,
      accountingRule: { id: 2 },
      accountingMappings: {
        savingsReferenceAccount: { id: 101 }
      },
      paymentChannelToFundSourceMappings: [],
      feeToIncomeAccountMappings: [],
      penaltyToIncomeAccountMappings: []
    };
    fixture.detectChanges();

    expect(component.savingProductAccountingForm.get('advancedAccountingRules')?.value).toBe(false);
    expect(component.savingProductAccountingForm.contains('paymentChannelToFundSourceMappings')).toBe(false);

    const fixtureWithMappings = TestBed.createComponent(SavingProductAccountingStepComponent);
    const compWithMappings = fixtureWithMappings.componentInstance;
    compWithMappings.isDormancyTrackingActive = new FormControl(false);
    compWithMappings.allowOverdraft = new FormControl(false);
    compWithMappings.savingProductsTemplate = {
      ...baseTemplate,
      accountingRule: { id: 2 },
      accountingMappings: {},
      paymentChannelToFundSourceMappings: [{ paymentType: { id: 30 }, fundSourceAccount: { id: 101 } }]
    };
    fixtureWithMappings.detectChanges();

    expect(compWithMappings.savingProductAccountingForm.get('advancedAccountingRules')?.value).toBe(true);
    expect(compWithMappings.paymentChannelToFundSourceMappings.at(0).value).toEqual({
      paymentTypeId: 30,
      fundSourceAccountId: 101
    });
  });

  it('ignores undefined dialog results in add, edit, and delete without throwing', () => {
    fixture.detectChanges();
    const fb = new FormBuilder();
    const formArray = fb.array([fb.group({ paymentTypeId: 30, fundSourceAccountId: 101 })]) as FormArray;

    dialogOpenMock.mockReturnValue({ afterClosed: () => of(undefined) });

    expect(() => component.add('PaymentFundSource', formArray)).not.toThrow();
    expect(() => component.edit('PaymentFundSource', formArray, 0)).not.toThrow();
    expect(() => component.delete(formArray, 0)).not.toThrow();
    expect(formArray.length).toBe(1);
  });
});
