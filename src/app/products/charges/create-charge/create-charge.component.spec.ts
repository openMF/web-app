/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateChargeComponent } from './create-charge.component';

describe('CreateChargeComponent - charge time types', () => {
  const chargesTemplate = {
    chargePaymetModeOptions: [{ id: 0 }],
    incomeOrLiabilityAccountOptions: {
      incomeAccountOptions: [] as unknown[],
      liabilityAccountOptions: [] as unknown[]
    },
    currencyOptions: [] as unknown[],
    loanChargeTimeTypeOptions: [
      { id: 1 },
      { id: 2 },
      { id: 9 },
      { id: 17 }
    ],
    loanChargeCalculationTypeOptions: [
      { id: 1 },
      { id: 2 },
      { id: 3 },
      { id: 4 },
      { id: 5 }
    ]
  };

  /**
   * Builds the component for a loan charge, without rendering the template.
   * @param chargeTimeType Charge time type to select.
   * @returns The initialised component.
   */
  function createComponent(chargeTimeType: number): CreateChargeComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { createCharge: jest.fn(() => of({})) } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateChargeComponent());
    component.ngOnInit();
    component.chargeForm.patchValue({ chargeAppliesTo: 1 });
    component.chargeForm.patchValue({ chargeTimeType });
    return component;
  }

  it.each([
    false,
    true
  ])('restores and submits penalty=%s after leaving Overdue Fee', (initialPenalty) => {
    const component = createComponent(2);
    const form = component.chargeForm;
    if (initialPenalty) {
      form.patchValue({ penalty: true });
    }

    form.patchValue({ chargeTimeType: 9 });
    expect(form.get('penalty').value).toBe(true);
    form.patchValue({ chargeTimeType: 2 });
    expect(form.get('penalty').value).toBe(initialPenalty);

    component.submit();
    expect(TestBed.inject(ProductsService).createCharge).toHaveBeenCalledWith(
      expect.objectContaining({ chargeTimeType: 2, penalty: initialPenalty })
    );
  });

  it('remembers the latest selection across repeated Overdue Fee transitions', () => {
    const form = createComponent(2).chargeForm;
    for (const penalty of [
      true,
      false
    ]) {
      form.patchValue({ penalty });
      form.patchValue({ chargeTimeType: 9 });
      form.patchValue({ chargeTimeType: 9 });
      form.patchValue({ chargeTimeType: 1 });
      expect(form.get('penalty').value).toBe(penalty);
    }
  });

  it('respects the down payment restriction when leaving Overdue Fee', () => {
    const form = createComponent(2).chargeForm;
    form.patchValue({ penalty: true });
    form.patchValue({ chargeTimeType: 9 });
    form.patchValue({ chargeTimeType: 17 });
    expect(form.get('penalty').disabled).toBe(true);
    expect(form.get('penalty').value).toBe(false);
  });

  it('clears the penalty when switching from an overdue loan fee to shares', () => {
    const form = createComponent(2).chargeForm;
    form.patchValue({ penalty: true });
    form.patchValue({ chargeTimeType: 9 });
    form.patchValue({ chargeAppliesTo: 4 });
    expect(form.get('penalty').value).toBe(false);
  });

  it('offers only Flat and % Amount', () => {
    const component = createComponent(17);

    expect(component.filteredChargeCalculationType().map((type: { id: number }) => type.id)).toEqual([
      1,
      2
    ]);
  });

  it('cannot be a penalty', () => {
    const component = createComponent(17);

    expect(component.chargeForm.get('penalty').value).toBe(false);
    expect(component.chargeForm.get('penalty').disabled).toBe(true);
  });

  it('clears an unsupported calculation type when switched to a down payment fee', () => {
    const component = createComponent(2);
    component.chargeForm.patchValue({ chargeCalculationType: 3 });

    component.chargeForm.patchValue({ chargeTimeType: 17 });

    expect(component.chargeForm.get('chargeCalculationType').value).toBeNull();
  });

  it('keeps a supported calculation type when switched to a down payment fee', () => {
    const component = createComponent(2);
    component.chargeForm.patchValue({ chargeCalculationType: 2 });

    component.chargeForm.patchValue({ chargeTimeType: 17 });

    expect(component.chargeForm.get('chargeCalculationType').value).toBe(2);
  });

  it('explains that the percentage is based on the down payment amount', () => {
    const component = createComponent(17);
    component.chargeForm.patchValue({ chargeCalculationType: 2 });

    expect(component.showDownPaymentPercentageHint).toBe(true);
  });

  it('shows no percentage hint for a Flat down payment fee or another charge time type', () => {
    const flatFee = createComponent(17);
    flatFee.chargeForm.patchValue({ chargeCalculationType: 1 });
    const otherFee = createComponent(2);
    otherFee.chargeForm.patchValue({ chargeCalculationType: 2 });

    expect(flatFee.showDownPaymentPercentageHint).toBe(false);
    expect(otherFee.showDownPaymentPercentageHint).toBe(false);
  });

  it('re-enables the penalty flag when another charge time type is chosen', () => {
    const component = createComponent(17);

    component.chargeForm.patchValue({ chargeTimeType: 2 });

    expect(component.chargeForm.get('penalty').enabled).toBe(true);
  });
});

describe('CreateChargeComponent - amortization', () => {
  const amortizationOptions = {
    amortizationPeriodTypeOptions: [
      { id: 'NONE' },
      { id: 'FULL_LOAN_TERM' },
      { id: 'NUMBER_OF_DAYS' }
    ]
  };

  function setup(serverOptions: object) {
    const createCharge = jest.fn((_payload: Record<string, unknown>) => of({}));
    const chargesTemplate = {
      incomeOrLiabilityAccountOptions: {},
      currencyOptions: [{ code: 'USD', decimalPlaces: 2 }],
      ...serverOptions
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { createCharge } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateChargeComponent());
    component.ngOnInit();
    component.chargeForm.patchValue({ chargeAppliesTo: 1 });
    component.chargeForm.patchValue({
      name: 'Fee',
      currencyCode: 'USD',
      chargeTimeType: 1,
      chargeCalculationType: 1,
      amount: 30,
      chargePaymentMode: 0
    });
    return { component, createCharge };
  }

  it('creates an amortized charge with the fields Fineract expects', () => {
    const { component, createCharge } = setup(amortizationOptions);
    component.amortizationForm.patchValue({ periodType: 'NUMBER_OF_DAYS' });
    component.amortizationForm.patchValue({ days: '45', incomeType: 'INTEREST' });

    component.submit();

    const payload = createCharge.mock.calls[0][0];
    expect(payload).toMatchObject({
      name: 'Fee',
      amortizationPeriodType: 'NUMBER_OF_DAYS',
      amortizationDays: 45,
      amortizationCalculationType: 'FLAT',
      amortizationIncomeType: 'INTEREST'
    });
    expect(payload).not.toHaveProperty('amortization');
  });

  it('hides the settings and clears them when the charge type changes', () => {
    const { component } = setup(amortizationOptions);
    component.amortizationForm.patchValue({ periodType: 'FULL_LOAN_TERM' });

    component.chargeForm.patchValue({ chargeAppliesTo: 2 });

    expect(component.amortizationForm).toBeNull();
    component.chargeForm.patchValue({ chargeAppliesTo: 1 });
    component.chargeForm.patchValue({ chargeTimeType: 2 });
    expect(component.amortizationForm.value.periodType).toBe('NONE');
  });

  it('shows and sends nothing new to a server without charge amortization', () => {
    const { component, createCharge } = setup({});

    component.submit();

    expect(component.amortizationForm).toBeNull();
    expect(Object.keys(createCharge.mock.calls[0][0]).filter((key) => key.startsWith('amortization'))).toEqual([]);
  });
});

describe('CreateChargeComponent - withdrawal fee rules', () => {
  function setup() {
    const createCharge = jest.fn((_payload: Record<string, unknown>) => of({}));
    const chargesTemplate = {
      incomeOrLiabilityAccountOptions: {},
      currencyOptions: [{ code: 'USD', decimalPlaces: 2 }]
    };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ chargesTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { createCharge } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateChargeComponent());
    component.ngOnInit();
    component.chargeForm.patchValue({ chargeAppliesTo: 2 });
    component.chargeForm.patchValue({ chargeTimeType: 5 });
    return { component, payload: () => (component.submit(), createCharge.mock.calls[0][0]) };
  }

  it('sends the rules of a savings withdrawal fee', () => {
    const { component, payload } = setup();
    component.withdrawalFeeRulesForm.patchValue({ freeWithdrawals: true });
    component.withdrawalFeeRulesForm.patchValue({ freeWithdrawalCount: 2, restartEvery: 1, restartPeriod: 2 });

    const sent = payload();
    expect(sent).toMatchObject({
      enableFreeWithdrawalCharge: true,
      freeWithdrawalFrequency: 2,
      restartCountFrequency: 1,
      countFrequencyType: 2,
      enablePaymentType: false
    });
    expect(sent).not.toHaveProperty('withdrawalFeeRules');
  });

  it('hides the rules and sends none for another savings charge', () => {
    const { component, payload } = setup();
    component.chargeForm.patchValue({ chargeTimeType: 2 });

    expect(component.withdrawalFeeRulesForm).toBeNull();
    const sent = payload();
    expect(sent).not.toHaveProperty('enableFreeWithdrawalCharge');
    expect(sent).not.toHaveProperty('withdrawalFeeRules');
  });
});
