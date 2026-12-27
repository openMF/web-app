/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import {
  addChargeAmortization,
  canAmortizeCharge,
  ChargeAmortization,
  ChargeAmortizationFormGroup,
  chargeAmortizationPayload,
  isAmortizedCharge
} from './charge-amortization';

const option = (id: string) => ({ id, code: id, value: id });

const template = {
  amortizationPeriodTypeOptions: [
    option('NONE'),
    option('FULL_LOAN_TERM'),
    option('NUMBER_OF_DAYS')
  ],
  amortizationCalculationTypeOptions: [
    option('FLAT'),
    option('EFFECTIVE_RATE')
  ],
  amortizationIncomeTypeOptions: [
    option('FEE'),
    option('INTEREST')
  ]
};

const cleared = { periodType: 'NONE', days: null as number | null, calculationType: 'FLAT', incomeType: 'FEE' };

describe('charge amortization form', () => {
  function chargeForm(values = {}): UntypedFormGroup {
    const initial = { chargeAppliesTo: 1, chargeTimeType: 1, penalty: false, ...values };
    return new UntypedFormGroup({
      chargeAppliesTo: new UntypedFormControl(initial.chargeAppliesTo),
      chargeTimeType: new UntypedFormControl(initial.chargeTimeType),
      penalty: new UntypedFormControl(initial.penalty)
    });
  }

  function setup(values = {}, charge?: ChargeAmortization) {
    const form = chargeForm(values);
    addChargeAmortization(form, template, TestBed.inject(DestroyRef), charge);
    return { form, group: form.get('amortization') as ChargeAmortizationFormGroup };
  }

  it.each([
    1,
    2,
    12,
    17
  ])('allows amortization of a loan fee with charge time %i', (chargeTimeType) => {
    expect(canAmortizeCharge(1, chargeTimeType, false)).toBe(true);
  });

  it('allows no other charge time, no penalty and no charge that is not a loan charge', () => {
    expect(canAmortizeCharge(1, 8, false)).toBe(false);
    expect(canAmortizeCharge(1, 9, true)).toBe(false);
    expect(canAmortizeCharge(1, 1, true)).toBe(false);
    expect(canAmortizeCharge(2, 2, false)).toBe(false);
    expect(canAmortizeCharge(5, 2, false)).toBe(false);
  });

  it('adds nothing and sends nothing when the server returns no options', () => {
    const form = chargeForm();

    addChargeAmortization(form, {}, TestBed.inject(DestroyRef));

    expect(form.contains('amortization')).toBe(false);
    expect(chargeAmortizationPayload(form)).toEqual({});
  });

  it('starts without amortization', () => {
    const { form, group } = setup();

    expect(group.enabled).toBe(true);
    expect(form.valid).toBe(true);
    expect(chargeAmortizationPayload(form)).toEqual({ amortizationPeriodType: 'NONE' });
  });

  it('sends the calculation and income type, but no days, for the full loan term', () => {
    const { form, group } = setup();

    group.patchValue({ periodType: 'FULL_LOAN_TERM' });
    group.patchValue({ calculationType: 'EFFECTIVE_RATE', incomeType: 'INTEREST' });

    expect(chargeAmortizationPayload(form)).toEqual({
      amortizationPeriodType: 'FULL_LOAN_TERM',
      amortizationCalculationType: 'EFFECTIVE_RATE',
      amortizationIncomeType: 'INTEREST'
    });
  });

  it('requires a positive whole number of days and sends it as a number', () => {
    const { form, group } = setup();
    group.patchValue({ periodType: 'NUMBER_OF_DAYS' });
    expect(form.valid).toBe(false);

    [
      '0',
      '-3',
      '1.5',
      'x'
    ].forEach((days) => {
      group.patchValue({ days });
      expect(form.valid).toBe(false);
    });

    group.patchValue({ days: '45' });
    expect(form.valid).toBe(true);
    expect(chargeAmortizationPayload(form).amortizationDays).toBe(45);
  });

  it('drops the effective rate and the days that the new period does not support', () => {
    const { group } = setup();
    group.patchValue({ periodType: 'FULL_LOAN_TERM' });
    group.patchValue({ calculationType: 'EFFECTIVE_RATE' });

    group.patchValue({ periodType: 'NUMBER_OF_DAYS' });
    expect(group.getRawValue().calculationType).toBe('FLAT');

    group.patchValue({ days: 30 });
    group.patchValue({ periodType: 'FULL_LOAN_TERM' });
    expect(group.getRawValue().days).toBeNull();
  });

  it('clears the calculation and income type when the period goes back to None', () => {
    const { form, group } = setup();
    group.patchValue({ periodType: 'FULL_LOAN_TERM' });
    group.patchValue({ calculationType: 'EFFECTIVE_RATE', incomeType: 'INTEREST' });

    group.patchValue({ periodType: 'NONE' });

    expect(group.getRawValue()).toEqual(cleared);
    expect(chargeAmortizationPayload(form)).toEqual({ amortizationPeriodType: 'NONE' });
  });

  it.each([
    [
      'the charge type',
      { chargeAppliesTo: 2 }
    ],
    [
      'the charge time',
      { chargeTimeType: 8 }
    ],
    [
      'the penalty flag',
      { penalty: true }
    ]
  ])('clears the settings when %s rules them out', (_, change) => {
    const { form, group } = setup();
    group.patchValue({ periodType: 'NUMBER_OF_DAYS' });
    group.patchValue({ days: 30, incomeType: 'INTEREST' });

    form.patchValue(change);

    expect(group.disabled).toBe(true);
    expect(group.getRawValue()).toEqual(cleared);
    expect(form.valid).toBe(true);

    form.patchValue({ chargeAppliesTo: 1, chargeTimeType: 1, penalty: false });
    expect(group.enabled).toBe(true);
    expect(group.getRawValue()).toEqual(cleared);
  });

  it('keeps the settings when the new charge time can be amortized too', () => {
    const { form, group } = setup();
    group.patchValue({ periodType: 'FULL_LOAN_TERM' });

    form.patchValue({ chargeTimeType: 2 });

    expect(group.getRawValue().periodType).toBe('FULL_LOAN_TERM');
  });

  it('tells the server to stop amortizing a saved loan charge that no longer qualifies', () => {
    const { form } = setup({}, { amortizationPeriodType: option('FULL_LOAN_TERM') });

    form.patchValue({ chargeTimeType: 8 });

    expect(chargeAmortizationPayload(form)).toEqual({ amortizationPeriodType: 'NONE' });
  });

  it('sends nothing for a charge that is not a loan charge', () => {
    const { form } = setup({ chargeAppliesTo: 2, chargeTimeType: 2 });

    expect(chargeAmortizationPayload(form)).toEqual({});
  });

  it('recognizes an amortized charge', () => {
    expect(isAmortizedCharge({ amortizationPeriodType: option('NUMBER_OF_DAYS') })).toBe(true);
    expect(isAmortizedCharge({ amortizationPeriodType: option('NONE') })).toBe(false);
    expect(isAmortizedCharge({})).toBe(false);
  });
});
