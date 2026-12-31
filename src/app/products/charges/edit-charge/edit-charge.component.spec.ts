/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditChargeComponent } from './edit-charge.component';

describe('EditChargeComponent - down payment fee', () => {
  /**
   * Builds the component for an existing loan charge, without rendering the template.
   * @param chargeTimeType Charge time type the charge is saved with.
   * @returns The initialised component.
   */
  function createComponent(chargeTimeType: number, chargeCalculationType = 1): EditChargeComponent {
    const chargesTemplate = {
      id: 3,
      name: 'Fee',
      chargeAppliesTo: { id: 1, value: 'Loan' },
      currency: { code: 'USD' },
      amount: 10,
      active: true,
      penalty: false,
      chargeTimeType: { id: chargeTimeType },
      chargeCalculationType: { id: chargeCalculationType },
      chargePaymentMode: { id: 0 },
      loanChargeTimeTypeOptions: [
        { id: 2 },
        { id: 17 }
      ],
      loanChargeCalculationTypeOptions: [
        { id: 1 },
        { id: 2 },
        { id: 3 }
      ]
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateCharge: jest.fn(() => of({})) } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditChargeComponent());
    component.ngOnInit();
    return component;
  }

  it('offers only Flat and % Amount for a down payment fee', () => {
    const component = createComponent(17);

    expect(component.availableChargeCalculationTypes.map((type: { id: number }) => type.id)).toEqual([
      1,
      2
    ]);
  });

  it('keeps every calculation type for other charge time types', () => {
    const component = createComponent(2);

    expect(component.availableChargeCalculationTypes).toHaveLength(3);
  });

  it('locks the penalty flag of a saved down payment fee', () => {
    const component = createComponent(17);

    expect(component.chargeForm.get('penalty').disabled).toBe(true);
  });

  it('locks the penalty flag when the charge is switched to a down payment fee', () => {
    const component = createComponent(2);

    component.chargeForm.patchValue({ chargeTimeType: 17 });

    expect(component.chargeForm.get('penalty').value).toBe(false);
    expect(component.chargeForm.get('penalty').disabled).toBe(true);
  });

  it('clears an unsupported calculation type when switched to a down payment fee', () => {
    const component = createComponent(2, 3);

    component.chargeForm.patchValue({ chargeTimeType: 17 });

    expect(component.chargeForm.get('chargeCalculationType').value).toBeNull();
  });

  it('explains that the percentage of a % Amount down payment fee is based on the down payment amount', () => {
    expect(createComponent(17, 2).showDownPaymentPercentageHint).toBe(true);
    expect(createComponent(17, 1).showDownPaymentPercentageHint).toBe(false);
    expect(createComponent(2, 2).showDownPaymentPercentageHint).toBe(false);
  });

  it('keeps a supported calculation type when switched to a down payment fee', () => {
    const component = createComponent(2, 2);

    component.chargeForm.patchValue({ chargeTimeType: 17 });

    expect(component.chargeForm.get('chargeCalculationType').value).toBe(2);
  });

  describe('amount validation', () => {
    it('rejects zero as an invalid amount', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: '0' });

      expect(component.chargeForm.controls.amount.hasError('pattern')).toBe(true);
      expect(component.chargeForm.controls.amount.valid).toBe(false);
    });

    it('rejects a negative amount', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: '-5' });

      expect(component.chargeForm.controls.amount.hasError('pattern')).toBe(true);
      expect(component.chargeForm.controls.amount.valid).toBe(false);
    });

    it('rejects a non-numeric amount', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: 'abc' });

      expect(component.chargeForm.controls.amount.hasError('pattern')).toBe(true);
      expect(component.chargeForm.controls.amount.valid).toBe(false);
    });

    it('accepts a valid positive decimal amount', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: '10.50' });

      expect(component.chargeForm.controls.amount.valid).toBe(true);
      expect(component.chargeForm.controls.amount.hasError('pattern')).toBe(false);
    });

    it('accepts a small positive decimal amount', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: '0.01' });

      expect(component.chargeForm.controls.amount.valid).toBe(true);
      expect(component.chargeForm.controls.amount.hasError('pattern')).toBe(false);
    });

    it('still requires a non-empty amount', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: '' });

      expect(component.chargeForm.controls.amount.hasError('required')).toBe(true);
      expect(component.chargeForm.controls.amount.valid).toBe(false);
    });

    it('shows the pattern error message when the amount is invalid', () => {
      const component = createComponent(2);

      component.chargeForm.patchValue({ amount: '0' });
      component.chargeForm.controls.amount.markAsTouched();

      expect(component.chargeForm.controls.amount.hasError('pattern')).toBe(true);
    });
  });
});

describe('EditChargeComponent - amortization', () => {
  const saved = {
    amortizationPeriodTypeOptions: [
      { id: 'NONE' },
      { id: 'FULL_LOAN_TERM' },
      { id: 'NUMBER_OF_DAYS' }
    ],
    amortizationPeriodType: { id: 'NUMBER_OF_DAYS' },
    amortizationDays: 45,
    amortizationCalculationType: { id: 'FLAT' },
    amortizationIncomeType: { id: 'INTEREST' }
  };

  function setup(amortization: object) {
    const updateCharge = jest.fn((_id: string, _payload: Record<string, unknown>) => of({}));
    const chargesTemplate = {
      id: 3,
      name: 'Fee',
      chargeAppliesTo: { id: 1, value: 'Loan' },
      currency: { code: 'USD' },
      amount: 10,
      active: true,
      penalty: false,
      chargeTimeType: { id: 1 },
      chargeCalculationType: { id: 1 },
      chargePaymentMode: { id: 0 },
      loanChargeCalculationTypeOptions: [{ id: 1 }],
      ...amortization
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateCharge } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditChargeComponent());
    component.ngOnInit();
    return { component, payload: () => (component.submit(), updateCharge.mock.calls[0][1]) };
  }

  it('keeps the saved settings when something else is edited', () => {
    const { component, payload } = setup(saved);
    component.chargeForm.patchValue({ name: 'Renamed fee' });

    const sent = payload();
    expect(sent).toMatchObject({
      name: 'Renamed fee',
      amortizationPeriodType: 'NUMBER_OF_DAYS',
      amortizationDays: 45,
      amortizationCalculationType: 'FLAT',
      amortizationIncomeType: 'INTEREST'
    });
    expect(sent).not.toHaveProperty('amortization');
  });

  it('stops the amortization when the charge becomes a penalty', () => {
    const { component, payload } = setup(saved);
    component.chargeForm.patchValue({ penalty: true });

    expect(component.amortizationForm).toBeNull();
    const sent = payload();
    expect(sent['amortizationPeriodType']).toBe('NONE');
    expect(sent).not.toHaveProperty('amortizationDays');
    expect(sent).not.toHaveProperty('amortizationIncomeType');
  });

  it('shows and sends nothing new to a server without charge amortization', () => {
    const { component, payload } = setup({});

    expect(component.amortizationForm).toBeNull();
    expect(Object.keys(payload()).filter((key) => key.startsWith('amortization'))).toEqual([]);
  });
});

describe('EditChargeComponent - withdrawal fee rules', () => {
  function setup() {
    const updateCharge = jest.fn((_id: string, _payload: Record<string, unknown>) => of({}));
    const chargesTemplate = {
      id: 3,
      name: 'Fee',
      chargeAppliesTo: { id: 2, value: 'Savings' },
      currency: { code: 'USD' },
      amount: 5,
      chargeTimeType: { id: 5 },
      chargeCalculationType: { id: 1 },
      freeWithdrawal: true,
      freeWithdrawalChargeFrequency: 2,
      restartFrequency: 1,
      restartFrequencyEnum: 2,
      isPaymentType: true,
      paymentTypeOptions: { id: 7, name: 'ATM' }
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateCharge } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditChargeComponent());
    component.ngOnInit();
    return { component, payload: () => (component.submit(), updateCharge.mock.calls[0][1]) };
  }

  it('keeps the saved rules when something else is edited', () => {
    const { component, payload } = setup();
    component.chargeForm.patchValue({ name: 'Renamed fee' });

    expect(component.savedPaymentType).toEqual({ id: 7, name: 'ATM' });
    const sent = payload();
    expect(sent).toMatchObject({
      name: 'Renamed fee',
      enableFreeWithdrawalCharge: true,
      freeWithdrawalFrequency: 2,
      restartCountFrequency: 1,
      countFrequencyType: 2,
      enablePaymentType: true,
      paymentTypeId: 7
    });
    expect(sent).not.toHaveProperty('withdrawalFeeRules');
  });

  it('switches the saved rules off when the charge becomes another fee', () => {
    const { component, payload } = setup();
    component.chargeForm.patchValue({ chargeTimeType: 2 });

    expect(component.withdrawalFeeRulesForm).toBeNull();
    expect(payload()).toMatchObject({ enableFreeWithdrawalCharge: false, enablePaymentType: false });
  });
});

describe('EditChargeComponent - client charge and taxGroupId', () => {
  /**
   * Builds the component for an existing client charge, without rendering the template.
   * @param taxGroup Optional tax group attached to the charge.
   * @returns The initialised component, template data, and updateCharge spy.
   */
  function createClientComponent(taxGroup?: { id: number }) {
    const updateCharge = jest.fn().mockReturnValue(of({}));
    const chargesTemplate: any = {
      id: 12,
      name: 'Client Fee',
      chargeAppliesTo: { id: 3, value: 'Client' },
      currency: { code: 'USD' },
      amount: 15,
      active: true,
      penalty: false,
      chargeTimeType: { id: 2 },
      chargeCalculationType: { id: 1 },
      incomeOrLiabilityAccount: { id: 42 },
      clientChargeTimeTypeOptions: [{ id: 2, value: 'Specified due date' }],
      clientChargeCalculationTypeOptions: [{ id: 1, value: 'Flat' }],
      loanChargeCalculationTypeOptions: [
        { id: 1, value: 'Flat' },
        { id: 2, value: '% Amount' }
      ],
      ...(taxGroup ? { taxGroup } : {})
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateCharge } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditChargeComponent());
    component.ngOnInit();
    return { component, chargesTemplate, updateCharge };
  }

  it('populates chargeTimeTypeOptions and chargeCalculationTypeOptions from client options', () => {
    const { component, chargesTemplate } = createClientComponent();

    expect(component.chargeTimeTypeOptions).toEqual(chargesTemplate.clientChargeTimeTypeOptions);
    expect(component.chargeCalculationTypeOptions).toEqual(chargesTemplate.clientChargeCalculationTypeOptions);
  });

  it('initializes taxGroupId as an empty string and omits it on submit when empty, null, or undefined', () => {
    const { component, updateCharge } = createClientComponent();

    expect(component.chargeForm.get('taxGroupId').value).toBe('');
    component.submit();
    expect(updateCharge).toHaveBeenLastCalledWith('12', expect.any(Object));
    expect(updateCharge.mock.calls.at(-1)[1]).not.toHaveProperty('taxGroupId');

    component.chargeForm.get('taxGroupId').setValue(null);
    expect(() => component.submit()).not.toThrow();
    expect(updateCharge).toHaveBeenLastCalledWith('12', expect.any(Object));
    expect(updateCharge.mock.calls.at(-1)[1]).not.toHaveProperty('taxGroupId');

    component.chargeForm.get('taxGroupId').setValue(undefined);
    expect(() => component.submit()).not.toThrow();
    expect(updateCharge).toHaveBeenLastCalledWith('12', expect.any(Object));
    expect(updateCharge.mock.calls.at(-1)[1]).not.toHaveProperty('taxGroupId');
  });

  it('includes selected taxGroupId on submit', () => {
    const { component, updateCharge } = createClientComponent();

    component.chargeForm.get('taxGroupId').setValue(7);
    component.submit();
    expect(updateCharge).toHaveBeenCalledWith('12', expect.objectContaining({ taxGroupId: 7 }));
  });
});

describe('EditChargeComponent - savings fee due day and interval', () => {
  function setup(chargeTimeType: number, extra: Record<string, unknown> = {}) {
    const updateCharge = jest.fn((_id: string, _payload: Record<string, unknown>) => of({}));
    const chargesTemplate = {
      id: 4,
      name: 'Savings Fee',
      chargeAppliesTo: { id: 2, value: 'Savings' },
      currency: { code: 'USD' },
      amount: 10,
      active: true,
      penalty: false,
      chargeTimeType: { id: chargeTimeType },
      chargeCalculationType: { id: 1 },
      savingsChargeTimeTypeOptions: [
        { id: 6 },
        { id: 7 },
        { id: 11 }
      ],
      savingsChargeCalculationTypeOptions: [{ id: 1 }],
      ...extra
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        DatePipe,
        Dates,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateCharge } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditChargeComponent());
    component.ngOnInit();
    return { component, payload: () => (component.submit(), updateCharge.mock.calls[0][1]) };
  }

  it('populates and submits feeOnMonthDay with monthDayFormat for an annual savings fee', () => {
    const { component, payload } = setup(6, { feeOnMonthDay: [
        3,
        15
      ] });

    const controlValue = component.chargeForm.get('feeOnMonthDay').value as Date;
    expect(controlValue).toBeInstanceOf(Date);
    expect(controlValue.getMonth()).toBe(2);
    expect(controlValue.getDate()).toBe(15);

    expect(payload()).toMatchObject({
      feeOnMonthDay: '15 Mar',
      monthDayFormat: 'dd MMM'
    });
  });

  it('populates and edits both due day and interval for a monthly savings fee', () => {
    const { component, payload } = setup(7, { feeOnMonthDay: '--07-22', feeInterval: 2 });

    expect(component.repeatEveryLabel).toBe('labels.catalogs.Months');
    component.chargeForm.patchValue({
      feeOnMonthDay: '',
      feeInterval: 3
    });
    expect(component.chargeForm.get('feeOnMonthDay').hasError('required')).toBe(true);

    component.chargeForm.patchValue({
      feeOnMonthDay: new Date(2000, 8, 5)
    });

    expect(payload()).toMatchObject({
      feeOnMonthDay: '05 Sep',
      feeInterval: 3,
      monthDayFormat: 'dd MMM'
    });
  });

  it('populates feeInterval for a weekly savings fee without feeOnMonthDay', () => {
    const { component, payload } = setup(11, { feeInterval: 2 });

    expect(component.repeatEveryLabel).toBe('labels.catalogs.Weeks');
    expect(component.chargeForm.contains('feeOnMonthDay')).toBe(false);
    const sent = payload();
    expect(sent.feeInterval).toBe(2);
    expect(sent).not.toHaveProperty('monthDayFormat');
  });

  it('updates controls when switching from annual fee to weekly fee', () => {
    const { component } = setup(6, {
      feeOnMonthDay: [
        3,
        15
      ]
    });

    component.chargeForm.patchValue({ chargeTimeType: 11 });

    expect(component.chargeForm.contains('feeOnMonthDay')).toBe(false);
    expect(component.chargeForm.contains('feeInterval')).toBe(true);
    expect(component.repeatEveryLabel).toBe('labels.catalogs.Weeks');
  });
});
