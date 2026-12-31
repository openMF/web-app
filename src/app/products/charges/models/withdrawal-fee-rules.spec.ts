/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import {
  addWithdrawalFeeRules,
  WithdrawalFeeRules,
  WithdrawalFeeRulesFormGroup,
  withdrawalFeeRulesPayload
} from './withdrawal-fee-rules';

describe('withdrawal fee rules', () => {
  const saved: WithdrawalFeeRules = {
    freeWithdrawal: true,
    freeWithdrawalChargeFrequency: 2,
    restartFrequency: 1,
    restartFrequencyEnum: 0,
    isPaymentType: true,
    paymentTypeOptions: { id: 7, name: 'ATM' }
  };

  function setup(charge?: WithdrawalFeeRules, chargeAppliesTo = 2, chargeTimeType = 5) {
    const form = new UntypedFormGroup({
      chargeAppliesTo: new UntypedFormControl(chargeAppliesTo),
      chargeTimeType: new UntypedFormControl(chargeTimeType)
    });
    addWithdrawalFeeRules(form, TestBed.inject(DestroyRef), charge);
    return { form, rules: form.get('withdrawalFeeRules') as WithdrawalFeeRulesFormGroup };
  }

  it('starts with both rules off and valid', () => {
    const { form } = setup();

    expect(form.valid).toBe(true);
    expect(withdrawalFeeRulesPayload(form)).toEqual({ enableFreeWithdrawalCharge: false, enablePaymentType: false });
  });

  it.each([
    [
      1,
      2
    ],
    [
      2,
      7
    ],
    [
      3,
      5
    ]
  ])('is off for charge applies to %i with time type %i', (chargeAppliesTo, chargeTimeType) => {
    const { form, rules } = setup(undefined, chargeAppliesTo, chargeTimeType);

    expect(rules.disabled).toBe(true);
    expect(withdrawalFeeRulesPayload(form)).toEqual({});
  });

  it('requires the number, the interval and the period of free withdrawals', () => {
    const { form, rules } = setup();
    rules.controls.freeWithdrawals.setValue(true);
    expect(form.valid).toBe(false);

    rules.patchValue({ freeWithdrawalCount: '3', restartEvery: '2' });
    expect(form.valid).toBe(false);

    rules.controls.restartPeriod.setValue(0);
    expect(form.valid).toBe(true);
    expect(withdrawalFeeRulesPayload(form)).toEqual({
      enableFreeWithdrawalCharge: true,
      freeWithdrawalFrequency: 3,
      restartCountFrequency: 2,
      countFrequencyType: 0,
      enablePaymentType: false
    });
  });

  it.each([
    '0',
    '-1',
    '1.5',
    'abc'
  ])('rejects %s free withdrawals', (count) => {
    const { rules } = setup();
    rules.patchValue({ freeWithdrawals: true, freeWithdrawalCount: count });

    expect(rules.controls.freeWithdrawalCount.hasError('pattern')).toBe(true);
  });

  it.each([
    'freeWithdrawalCount',
    'restartEvery'
  ] as const)('accepts at most 9999 for %s', (name) => {
    const { rules } = setup();
    rules.controls.freeWithdrawals.setValue(true);
    const control = rules.controls[name];

    control.setValue('9999');
    expect(control.valid).toBe(true);
    [
      '10000',
      '9007199254740993',
      '9'.repeat(309)
    ].forEach((value) => {
      control.setValue(value);
      expect(control.hasError('max')).toBe(true);
    });
  });

  it('requires a payment type when the fee is limited to one', () => {
    const { form, rules } = setup();
    rules.controls.onlyPaymentType.setValue(true);
    expect(form.valid).toBe(false);

    rules.controls.paymentTypeId.setValue(7);
    expect(form.valid).toBe(true);
    expect(withdrawalFeeRulesPayload(form)).toEqual({
      enableFreeWithdrawalCharge: false,
      enablePaymentType: true,
      paymentTypeId: 7
    });
  });

  it('loads the saved rules, also with a period of days', () => {
    const { form } = setup(saved);

    expect(form.valid).toBe(true);
    expect(withdrawalFeeRulesPayload(form, saved)).toEqual({
      enableFreeWithdrawalCharge: true,
      freeWithdrawalFrequency: 2,
      restartCountFrequency: 1,
      countFrequencyType: 0,
      enablePaymentType: true,
      paymentTypeId: 7
    });
  });

  it('does not accept saved free withdrawals without a number', () => {
    const { form } = setup({ freeWithdrawal: true, freeWithdrawalChargeFrequency: 0, restartFrequency: 0 });

    expect(form.valid).toBe(false);
  });

  it('asks for the payment type of a saved rule that has none', () => {
    const charge: WithdrawalFeeRules = { isPaymentType: true };
    const { form, rules } = setup(charge);

    expect(rules.controls.onlyPaymentType.value).toBe(true);
    expect(rules.controls.paymentTypeId.hasError('required')).toBe(true);
    expect(form.valid).toBe(false);

    rules.controls.paymentTypeId.setValue(7);
    expect(form.valid).toBe(true);
    expect(withdrawalFeeRulesPayload(form, charge)).toMatchObject({ enablePaymentType: true, paymentTypeId: 7 });
  });

  it('switches a saved rule off and empties its fields', () => {
    const { form, rules } = setup(saved);
    rules.patchValue({ freeWithdrawals: false, onlyPaymentType: false });

    expect(rules.controls.freeWithdrawalCount.value).toBeNull();
    expect(rules.controls.paymentTypeId.value).toBeNull();
    expect(withdrawalFeeRulesPayload(form, saved)).toEqual({
      enableFreeWithdrawalCharge: false,
      enablePaymentType: false
    });
  });

  it('switches the saved rules off when the charge is no longer a withdrawal fee', () => {
    const { form, rules } = setup(saved);
    form.patchValue({ chargeTimeType: 2 });

    expect(rules.disabled).toBe(true);
    expect(form.valid).toBe(true);
    expect(withdrawalFeeRulesPayload(form, saved)).toEqual({
      enableFreeWithdrawalCharge: false,
      enablePaymentType: false
    });
  });

  it('starts empty again when the charge becomes a withdrawal fee once more', () => {
    const { form, rules } = setup(saved);
    form.patchValue({ chargeTimeType: 2 });
    form.patchValue({ chargeTimeType: 5 });

    expect(rules.enabled).toBe(true);
    expect(rules.controls.freeWithdrawals.value).toBe(false);
    expect(rules.controls.freeWithdrawalCount.disabled).toBe(true);
    expect(form.valid).toBe(true);
  });
});
