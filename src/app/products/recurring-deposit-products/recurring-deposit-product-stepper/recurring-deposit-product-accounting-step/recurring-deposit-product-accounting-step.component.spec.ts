/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UntypedFormArray, UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Accounting } from 'app/core/utils/accounting';
import { RecurringDepositProductAccountingStepComponent } from './recurring-deposit-product-accounting-step.component';

describe('RecurringDepositProductAccountingStepComponent', () => {
  let component: RecurringDepositProductAccountingStepComponent;
  let fixture: ComponentFixture<RecurringDepositProductAccountingStepComponent>;
  let dialogOpenMock: jest.Mock;

  const baseTemplate = {
    chargeOptions: [{ id: 1, name: 'Processing Fee' }],
    penaltyOptions: [{ id: 2, name: 'Late Penalty' }],
    paymentTypeOptions: [{ id: 10, name: 'Cash' }],
    accountingMappingOptions: {
      assetAccountOptions: [{ id: 100, name: 'Cash Asset' }],
      incomeAccountOptions: [{ id: 200, name: 'Fee Income' }],
      expenseAccountOptions: [{ id: 300, name: 'Interest Expense' }],
      liabilityAccountOptions: [{ id: 400, name: 'Deposits Liability' }]
    }
  };

  beforeEach(async () => {
    dialogOpenMock = jest.fn();

    await TestBed.configureTestingModule({
      imports: [RecurringDepositProductAccountingStepComponent],
      providers: [
        { provide: MatDialog, useValue: { open: dialogOpenMock } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        Accounting
      ]
    })
      .overrideComponent(RecurringDepositProductAccountingStepComponent, {
        set: { template: '', imports: [], schemas: [NO_ERRORS_SCHEMA] }
      })
      .compileComponents();

    fixture = TestBed.createComponent(RecurringDepositProductAccountingStepComponent);
    component = fixture.componentInstance;
    component.recurringDepositProductsTemplate = { ...baseTemplate };
    component.accountingRuleData = [
      'NONE',
      'CASH BASED',
      'ACCRUAL PERIODIC'
    ];
    component.ngOnInit();
  });

  it('removes accrual-only controls when switching from Accrual (3) to Cash (2)', () => {
    const form = component.recurringDepositProductAccountingForm;

    form.get('accountingRule').setValue(3);
    expect(form.contains('feesReceivableAccountId')).toBe(true);
    expect(form.contains('penaltiesReceivableAccountId')).toBe(true);
    expect(form.contains('interestPayableAccountId')).toBe(true);

    form.patchValue({
      savingsReferenceAccountId: 100,
      savingsControlAccountId: 400,
      transfersInSuspenseAccountId: 400,
      interestOnSavingsAccountId: 300,
      incomeFromFeeAccountId: 200,
      incomeFromPenaltyAccountId: 200,
      feesReceivableAccountId: 100,
      penaltiesReceivableAccountId: 100,
      interestPayableAccountId: 400
    });
    expect(form.valid).toBe(true);

    // Switching to Cash must remove accrual-only controls cleanly
    form.get('accountingRule').setValue(2);
    expect(form.contains('feesReceivableAccountId')).toBe(false);
    expect(form.contains('penaltiesReceivableAccountId')).toBe(false);
    expect(form.contains('interestPayableAccountId')).toBe(false);
    expect(form.valid).toBe(true);

    // Switching back to Accrual starts fresh without stale values
    form.get('accountingRule').setValue(3);
    expect(form.get('feesReceivableAccountId').value).toBe('');
    expect(form.get('penaltiesReceivableAccountId').value).toBe('');
    expect(form.get('interestPayableAccountId').value).toBe('');
  });

  it('keeps Cash form valid after visiting Accrual without filling accrual-only fields', () => {
    const form = component.recurringDepositProductAccountingForm;

    form.get('accountingRule').setValue(3);
    form.get('accountingRule').setValue(2);
    form.patchValue({
      savingsReferenceAccountId: 100,
      savingsControlAccountId: 400,
      transfersInSuspenseAccountId: 400,
      interestOnSavingsAccountId: 300,
      incomeFromFeeAccountId: 200,
      incomeFromPenaltyAccountId: 200
    });

    expect(form.valid).toBe(true);
  });

  it('removes advanced accounting mapping arrays when switching to None (1)', () => {
    const form = component.recurringDepositProductAccountingForm;

    form.get('accountingRule').setValue(2);
    form.get('advancedAccountingRules').setValue(true);
    expect(form.contains('paymentChannelToFundSourceMappings')).toBe(true);
    expect(form.contains('feeToIncomeAccountMappings')).toBe(true);
    expect(form.contains('penaltyToIncomeAccountMappings')).toBe(true);

    form.get('accountingRule').setValue(1);
    expect(form.contains('advancedAccountingRules')).toBe(false);
    expect(form.contains('paymentChannelToFundSourceMappings')).toBe(false);
    expect(form.contains('feeToIncomeAccountMappings')).toBe(false);
    expect(form.contains('penaltyToIncomeAccountMappings')).toBe(false);
  });

  it('does not enable advancedAccountingRules when edit template has empty mapping arrays', () => {
    const editFixture = TestBed.createComponent(RecurringDepositProductAccountingStepComponent);
    const editComponent = editFixture.componentInstance;
    editComponent.recurringDepositProductsTemplate = {
      ...baseTemplate,
      id: 7,
      accountingRule: { id: 2 },
      accountingMappings: {
        savingsReferenceAccount: { id: 100 },
        savingsControlAccount: { id: 400 },
        transfersInSuspenseAccount: { id: 400 },
        incomeFromFeeAccount: { id: 200 },
        incomeFromPenaltyAccount: { id: 200 },
        interestOnSavingsAccount: { id: 300 }
      },
      paymentChannelToFundSourceMappings: [],
      feeToIncomeAccountMappings: [],
      penaltyToIncomeAccountMappings: []
    };
    editComponent.ngOnInit();

    expect(editComponent.recurringDepositProductAccountingForm.get('advancedAccountingRules').value).toBe(false);
    expect(editComponent.recurringDepositProductAccountingForm.contains('paymentChannelToFundSourceMappings')).toBe(
      false
    );
  });

  it('handles undefined dialog dismissal safely and triggers markForCheck on confirmed mutations', () => {
    const formArray = new UntypedFormArray([
      new UntypedFormGroup({
        paymentTypeId: new UntypedFormControl(10),
        fundSourceAccountId: new UntypedFormControl(100)
      })
    ]);
    const markForCheckSpy = jest.spyOn((component as any).cdr as ChangeDetectorRef, 'markForCheck');

    // Escape / backdrop dismissal returns undefined
    dialogOpenMock.mockReturnValue({ afterClosed: () => of(undefined) });
    expect(() => component.add('PaymentFundSource', formArray)).not.toThrow();
    expect(() => component.edit('PaymentFundSource', formArray, 0)).not.toThrow();
    expect(() => component.delete(formArray, 0)).not.toThrow();
    expect(formArray.length).toBe(1);
    expect(markForCheckSpy).not.toHaveBeenCalled();

    // Confirmed delete removes item and marks for check
    dialogOpenMock.mockReturnValue({ afterClosed: () => of({ delete: true }) });
    component.delete(formArray, 0);
    expect(formArray.length).toBe(0);
    expect(markForCheckSpy).toHaveBeenCalledTimes(1);
  });

  it('does not crash when building dialog formfields with empty option arrays', () => {
    component.paymentTypeData = [];
    component.assetAccountData = [];
    component.chargeData = [];
    component.penaltyData = [];
    component.incomeAccountData = [];

    expect(component.getPaymentFundSourceFormfields()[0].value).toBe('');
    expect(component.getPaymentFundSourceFormfields()[1].value).toBe('');
    expect(component.getFeesIncomeFormfields()[0].value).toBe('');
    expect(component.getPenaltyIncomeFormfields()[0].value).toBe('');
  });
});
