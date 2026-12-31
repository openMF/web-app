/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsAccountTermsStepComponent } from './savings-account-terms-step.component';

describe('SavingsAccountTermsStepComponent', () => {
  let component: SavingsAccountTermsStepComponent;
  let fixture: ComponentFixture<SavingsAccountTermsStepComponent>;

  const baseProductTemplate = {
    currency: { code: 'USD', decimalPlaces: 2 },
    minBalanceForInterestCalculation: 100,
    nominalAnnualInterestRate: 4.5,
    interestCompoundingPeriodType: { id: 1 },
    interestPostingPeriodType: { id: 4 },
    interestCalculationType: { id: 1 },
    interestCalculationDaysInYearType: { id: 365 },
    minRequiredOpeningBalance: 50,
    lockinPeriodFrequency: 3,
    lockinPeriodFrequencyType: { id: 2 },
    allowOverdraft: true,
    overdraftLimit: 5000,
    minOverdraftForInterestCalculation: 250,
    nominalAnnualInterestRateOverdraft: 12,
    enforceMinRequiredBalance: true,
    minRequiredBalance: 25,
    withdrawalFeeForTransfers: true,
    lockinPeriodFrequencyTypeOptions: [{ id: 2, value: 'Months' }],
    interestCompoundingPeriodTypeOptions: [{ id: 1, value: 'Daily' }],
    interestPostingPeriodTypeOptions: [{ id: 4, value: 'Monthly' }],
    interestCalculationTypeOptions: [{ id: 1, value: 'Daily Balance' }],
    interestCalculationDaysInYearTypeOptions: [{ id: 365, value: '365 Days' }]
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        SavingsAccountTermsStepComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: CdkStepper,
          useValue: {}
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 0, 15)
          }
        }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(SavingsAccountTermsStepComponent);
    component = fixture.componentInstance;
  });

  it('populates overdraft defaults and lock-in fields from product template in create mode', () => {
    component.savingsAccountProductTemplate = baseProductTemplate;
    component.ngOnChanges();
    fixture.detectChanges();

    expect(component.savingsAccountTermsForm.get('allowOverdraft')?.value).toBe(true);
    expect(component.savingsAccountTermsForm.get('overdraftLimit')?.value).toBe(5000);
    expect(component.savingsAccountTermsForm.get('minOverdraftForInterestCalculation')?.value).toBe(250);
    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRateOverdraft')?.value).toBe(12);
    expect(component.savingsAccountTermsForm.get('lockinPeriodFrequency')?.value).toBe(3);
    expect(component.savingsAccountTermsForm.get('lockinPeriodFrequencyType')?.value).toBe(2);
  });

  it('removes overdraft controls when switching to a product without overdraft', () => {
    component.savingsAccountProductTemplate = baseProductTemplate;
    component.ngOnChanges();

    component.savingsAccountProductTemplate = {
      ...baseProductTemplate,
      allowOverdraft: false,
      overdraftLimit: undefined,
      minOverdraftForInterestCalculation: undefined,
      nominalAnnualInterestRateOverdraft: undefined
    };
    component.ngOnChanges();

    expect(component.savingsAccountTermsForm.get('allowOverdraft')?.value).toBe(false);
    expect(component.savingsAccountTermsForm.contains('overdraftLimit')).toBe(false);
    expect(component.savingsAccountTermsForm.contains('minOverdraftForInterestCalculation')).toBe(false);
    expect(component.savingsAccountTermsForm.contains('nominalAnnualInterestRateOverdraft')).toBe(false);
  });

  it('preserves account overdraft and custom terms on initial product load in edit mode', () => {
    component.savingsAccountTemplate = {
      nominalAnnualInterestRate: 7.25,
      interestCompoundingPeriodType: { id: 1 },
      interestPostingPeriodType: { id: 4 },
      interestCalculationType: { id: 1 },
      interestCalculationDaysInYearType: { id: 365 },
      minRequiredOpeningBalance: 500,
      withdrawalFeeForTransfers: false,
      lockinPeriodFrequency: 6,
      lockinPeriodFrequencyType: { id: 2 },
      allowOverdraft: true,
      overdraftLimit: 9000,
      minOverdraftForInterestCalculation: 400,
      nominalAnnualInterestRateOverdraft: 15,
      enforceMinRequiredBalance: false,
      minRequiredBalance: 0
    };

    fixture.detectChanges();

    expect(component.savingsAccountTermsForm.get('overdraftLimit')?.value).toBe(9000);
    expect(component.savingsAccountTermsForm.get('minOverdraftForInterestCalculation')?.value).toBe(400);
    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRateOverdraft')?.value).toBe(15);

    // Simulate initial async emission of savingsAccountProductTemplate in edit mode
    component.savingsAccountProductTemplate = baseProductTemplate;
    component.ngOnChanges();

    expect(component.savingsAccountTermsForm.get('currencyCode')?.value).toBe('USD');
    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRate')?.value).toBe(7.25);
    expect(component.savingsAccountTermsForm.get('overdraftLimit')?.value).toBe(9000);
    expect(component.savingsAccountTermsForm.get('minOverdraftForInterestCalculation')?.value).toBe(400);
    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRateOverdraft')?.value).toBe(15);
    expect(component.interestCompoundingPeriodTypeData).toEqual(
      baseProductTemplate.interestCompoundingPeriodTypeOptions
    );

    // Subsequent product change applies the new product template defaults
    component.savingsAccountProductTemplate = {
      ...baseProductTemplate,
      nominalAnnualInterestRate: 6,
      overdraftLimit: 2000
    };
    component.ngOnChanges();

    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRate')?.value).toBe(6);
    expect(component.savingsAccountTermsForm.get('overdraftLimit')?.value).toBe(2000);
  });

  it('applies product defaults immediately in edit mode if a different product responds first', () => {
    component.savingsAccountTemplate = {
      savingsProductId: 2,
      nominalAnnualInterestRate: 7.25,
      interestCompoundingPeriodType: { id: 1 },
      interestPostingPeriodType: { id: 4 },
      interestCalculationType: { id: 1 },
      interestCalculationDaysInYearType: { id: 365 },
      allowOverdraft: true,
      overdraftLimit: 9000
    };
    fixture.detectChanges();

    component.savingsAccountProductTemplate = {
      ...baseProductTemplate,
      savingsProductId: 99,
      nominalAnnualInterestRate: 6,
      overdraftLimit: 2000
    };
    component.ngOnChanges();

    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRate')?.value).toBe(6);
    expect(component.savingsAccountTermsForm.get('overdraftLimit')?.value).toBe(2000);

    // If the saved product's response arrives afterward, apply its product defaults rather than
    // keeping the other product's values.
    component.savingsAccountProductTemplate = {
      ...baseProductTemplate,
      savingsProductId: 2,
      nominalAnnualInterestRate: 4.5,
      overdraftLimit: 5000
    };
    component.ngOnChanges();

    expect(component.savingsAccountTermsForm.get('nominalAnnualInterestRate')?.value).toBe(4.5);
    expect(component.savingsAccountTermsForm.get('overdraftLimit')?.value).toBe(5000);
  });

  it('resets lock-in, balance, and overdraft amount fields to empty string when switching to a product without them', () => {
    component.savingsAccountTemplate = {
      savingsProductId: 2,
      nominalAnnualInterestRate: 7.25,
      interestCompoundingPeriodType: { id: 1 },
      interestPostingPeriodType: { id: 4 },
      interestCalculationType: { id: 1 },
      interestCalculationDaysInYearType: { id: 365 },
      minRequiredOpeningBalance: 500,
      lockinPeriodFrequency: 6,
      lockinPeriodFrequencyType: { id: 2 },
      allowOverdraft: true,
      overdraftLimit: 9000,
      minOverdraftForInterestCalculation: 400,
      nominalAnnualInterestRateOverdraft: 15,
      enforceMinRequiredBalance: true,
      minRequiredBalance: 100
    };
    fixture.detectChanges();

    // Initial product template response for saved product (id 2)
    component.savingsAccountProductTemplate = { ...baseProductTemplate, savingsProductId: 2 };
    component.ngOnChanges();

    // Switch to a product (id 99) that omits lock-in, balance limits, and overdraft amounts
    component.savingsAccountProductTemplate = {
      ...baseProductTemplate,
      savingsProductId: 99,
      minRequiredOpeningBalance: undefined,
      lockinPeriodFrequency: undefined,
      lockinPeriodFrequencyType: undefined,
      allowOverdraft: true,
      overdraftLimit: undefined,
      minOverdraftForInterestCalculation: undefined,
      nominalAnnualInterestRateOverdraft: undefined,
      enforceMinRequiredBalance: undefined,
      minRequiredBalance: undefined
    };
    component.ngOnChanges();

    const payload = component.savingsAccountTerms;
    expect(payload.lockinPeriodFrequency).toBe('');
    expect(payload.lockinPeriodFrequencyType).toBe('');
    expect(payload.minRequiredOpeningBalance).toBe('');
    expect(payload.minRequiredBalance).toBe('');
    expect(payload.overdraftLimit).toBe('');
    expect(payload.minOverdraftForInterestCalculation).toBe('');
    expect(payload.nominalAnnualInterestRateOverdraft).toBe('');
    expect(payload.enforceMinRequiredBalance).toBe(false);
  });

  it('handles optional nested fields safely and strips read-only fields from savingsAccountTerms payload', () => {
    component.savingsAccountProductTemplate = {
      ...baseProductTemplate,
      currency: undefined,
      lockinPeriodFrequencyType: undefined
    };
    component.ngOnChanges();

    const payload = component.savingsAccountTerms;
    expect(payload.currencyCode).toBeUndefined();
    expect(payload.decimal).toBeUndefined();
    expect(payload.minBalanceForInterestCalculation).toBeUndefined();
    expect(payload.overdraftLimit).toBe(5000);
  });

  describe('liens', () => {
    const lienProductTemplate = {
      ...baseProductTemplate,
      savingsProductId: 2,
      allowOverdraft: false,
      lienAllowed: true,
      maxAllowedLienLimit: 500
    };

    it('starts with the lien settings of the product and sends the ones staff changed', () => {
      component.savingsAccountProductTemplate = lienProductTemplate;
      component.ngOnChanges();
      expect(component.savingsAccountTerms).toEqual(
        expect.objectContaining({ lienAllowed: true, maxAllowedLienLimit: 500 })
      );

      component.savingsAccountTermsForm.get('maxAllowedLienLimit')?.setValue(200);
      expect(component.savingsAccountTerms.maxAllowedLienLimit).toBe(200);

      component.savingsAccountTermsForm.get('lienAllowed')?.setValue(false);
      expect(component.savingsAccountTerms).toEqual(
        expect.objectContaining({ lienAllowed: false, maxAllowedLienLimit: null })
      );
    });

    it('takes over the lien settings of another product', () => {
      component.savingsAccountProductTemplate = lienProductTemplate;
      component.ngOnChanges();
      component.savingsAccountProductTemplate = { ...baseProductTemplate, lienAllowed: false, maxAllowedLienLimit: 0 };
      component.ngOnChanges();

      expect(component.savingsAccountTermsForm.get('lienAllowed')?.value).toBe(false);
      expect(component.savingsAccountTerms).not.toHaveProperty('maxAllowedLienLimit');
    });

    it('keeps the saved lien limit of the account in edit mode', () => {
      component.savingsAccountTemplate = { savingsProductId: 2, lienAllowed: true, maxAllowedLienLimit: 200 };
      fixture.detectChanges();
      component.savingsAccountProductTemplate = lienProductTemplate;
      component.ngOnChanges();

      expect(component.savingsAccountTermsForm.get('maxAllowedLienLimit')?.value).toBe(200);
    });

    it('rejects an overdraft limit above the lien limit', () => {
      component.savingsAccountProductTemplate = { ...lienProductTemplate, allowOverdraft: true, overdraftLimit: 400 };
      component.ngOnChanges();
      const overdraftLimit = component.savingsAccountTermsForm.get('overdraftLimit');
      expect(overdraftLimit?.valid).toBe(true);

      component.savingsAccountTermsForm.get('maxAllowedLienLimit')?.setValue(300);
      expect(overdraftLimit?.hasError('aboveLienLimit')).toBe(true);
    });
  });
});
