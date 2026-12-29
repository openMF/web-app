/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, UntypedFormGroup, Validators } from '@angular/forms';

/** Name of the form group that holds the withdrawal fee rules inside the charge form. */
export const WITHDRAWAL_FEE_RULES_GROUP = 'withdrawalFeeRules';

const SAVINGS_CHARGE_APPLIES_TO_ID = 2;
const WITHDRAWAL_FEE_CHARGE_TIME_TYPE_ID = 5;
const POSITIVE_INTEGER = '^\\s*[1-9]\\d*\\s*$';

/** Largest number of free withdrawals and largest restart interval the form accepts. */
export const MAX_RULE_NUMBER = 9999;

/** Periods after which the free withdrawals are counted again, by the id the API uses. */
export const RESTART_PERIODS: readonly { id: number; value: string }[] = [
  { id: 0, value: 'Days' },
  { id: 1, value: 'Weeks' },
  { id: 2, value: 'Months' },
  { id: 3, value: 'Years' }
];

export interface ChargePaymentType {
  id: number;
  name: string;
}

/** Rules as returned on a charge definition and on a savings account charge, which name the switch differently. */
export interface WithdrawalFeeRules {
  freeWithdrawal?: boolean;
  isFreeWithdrawal?: boolean;
  freeWithdrawalChargeFrequency?: number;
  restartFrequency?: number;
  restartFrequencyEnum?: number;
  isPaymentType?: boolean;
  paymentTypeOptions?: ChargePaymentType;
}

export interface WithdrawalFeeRulesPayload {
  enableFreeWithdrawalCharge?: boolean;
  freeWithdrawalFrequency?: number;
  restartCountFrequency?: number;
  countFrequencyType?: number;
  enablePaymentType?: boolean;
  paymentTypeId?: number;
}

export type WithdrawalFeeRulesFormGroup = FormGroup<{
  freeWithdrawals: FormControl<boolean>;
  freeWithdrawalCount: FormControl<number | string | null>;
  restartEvery: FormControl<number | string | null>;
  restartPeriod: FormControl<number | null>;
  onlyPaymentType: FormControl<boolean>;
  paymentTypeId: FormControl<number | null>;
}>;

/** True when a number of withdrawals is free before the fee is charged. */
export function hasFreeWithdrawals(charge: WithdrawalFeeRules | null | undefined): boolean {
  return !!(charge?.freeWithdrawal || charge?.isFreeWithdrawal);
}

/** Payment type the fee is limited to, if any. */
export function chargedPaymentType(charge: WithdrawalFeeRules | null | undefined): ChargePaymentType | null {
  return (charge?.isPaymentType && charge.paymentTypeOptions) || null;
}

/** The rules belong to the withdrawal fee of savings accounts only. */
export function isSavingsWithdrawalFee(chargeAppliesTo: unknown, chargeTimeType: unknown): boolean {
  return chargeAppliesTo === SAVINGS_CHARGE_APPLIES_TO_ID && isSavingsWithdrawalFeeTime(chargeTimeType);
}

/** Same check for the charge of a savings account. */
export function isSavingsWithdrawalFeeTime(chargeTimeType: unknown): boolean {
  return chargeTimeType === WITHDRAWAL_FEE_CHARGE_TIME_TYPE_ID;
}

/**
 * Adds the withdrawal fee rules to a charge form and keeps them in step with the rest of it: the
 * group is cleared and disabled while the charge is not a savings withdrawal fee.
 * @param chargeForm Create or edit charge form
 * @param destroyRef Ends the form subscriptions with the component
 * @param charge Saved charge, when editing
 */
export function addWithdrawalFeeRules(
  chargeForm: UntypedFormGroup,
  destroyRef: DestroyRef,
  charge?: WithdrawalFeeRules
): void {
  const free = hasFreeWithdrawals(charge);
  const paymentType = chargedPaymentType(charge);
  const positiveInteger = [
    Validators.required,
    Validators.pattern(POSITIVE_INTEGER),
    Validators.max(MAX_RULE_NUMBER)
  ];
  const group: WithdrawalFeeRulesFormGroup = new FormGroup({
    freeWithdrawals: new FormControl(free, { nonNullable: true }),
    freeWithdrawalCount: new FormControl<number | string | null>(
      free ? charge.freeWithdrawalChargeFrequency : null,
      positiveInteger
    ),
    restartEvery: new FormControl<number | string | null>(free ? charge.restartFrequency : null, positiveInteger),
    restartPeriod: new FormControl<number | null>(free ? charge.restartFrequencyEnum : null, Validators.required),
    onlyPaymentType: new FormControl(!!charge?.isPaymentType, { nonNullable: true }),
    paymentTypeId: new FormControl<number | null>(paymentType?.id ?? null, Validators.required)
  });
  chargeForm.addControl(WITHDRAWAL_FEE_RULES_GROUP, group);
  applySwitches(group);
  applyChargeType(chargeForm, group);

  group.controls.freeWithdrawals.valueChanges
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe(() => applySwitches(group));
  group.controls.onlyPaymentType.valueChanges
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe(() => applySwitches(group));
  chargeForm.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => applyChargeType(chargeForm, group));
}

/**
 * Takes the withdrawal fee rules out of a charge form as the fields the API expects.
 * @param chargeForm Create or edit charge form
 * @param charge Saved charge, when editing. Its rules are switched off when it is no longer a withdrawal fee.
 */
export function withdrawalFeeRulesPayload(
  chargeForm: UntypedFormGroup,
  charge?: WithdrawalFeeRules
): WithdrawalFeeRulesPayload {
  const group = chargeForm.get(WITHDRAWAL_FEE_RULES_GROUP) as WithdrawalFeeRulesFormGroup | null;
  if (!group) {
    return {};
  }
  if (group.disabled) {
    return {
      ...(hasFreeWithdrawals(charge) && { enableFreeWithdrawalCharge: false }),
      ...(charge?.isPaymentType && { enablePaymentType: false })
    };
  }
  const rules = group.getRawValue();
  return {
    enableFreeWithdrawalCharge: rules.freeWithdrawals,
    ...(rules.freeWithdrawals && {
      freeWithdrawalFrequency: Number(rules.freeWithdrawalCount),
      restartCountFrequency: Number(rules.restartEvery),
      countFrequencyType: rules.restartPeriod
    }),
    enablePaymentType: rules.onlyPaymentType,
    ...(rules.onlyPaymentType && { paymentTypeId: rules.paymentTypeId })
  };
}

function applyChargeType(chargeForm: UntypedFormGroup, group: WithdrawalFeeRulesFormGroup): void {
  const { chargeAppliesTo, chargeTimeType } = chargeForm.getRawValue();
  const applies = isSavingsWithdrawalFee(chargeAppliesTo, chargeTimeType);
  if (applies === group.enabled) {
    return;
  }
  const silent = { emitEvent: false };
  if (applies) {
    group.controls.freeWithdrawals.enable(silent);
    group.controls.onlyPaymentType.enable(silent);
    applySwitches(group);
  } else {
    group.reset(undefined, silent);
    group.controls.freeWithdrawals.setValue(false, silent);
    group.controls.onlyPaymentType.setValue(false, silent);
    group.disable(silent);
  }
}

/** The fields of a rule are required while its switch is on, and empty while it is off. */
function applySwitches(group: WithdrawalFeeRulesFormGroup): void {
  const { freeWithdrawals, freeWithdrawalCount, restartEvery, restartPeriod, onlyPaymentType, paymentTypeId } =
    group.controls;
  toggle(freeWithdrawals.value, [
    freeWithdrawalCount,
    restartEvery,
    restartPeriod
  ]);
  toggle(onlyPaymentType.value, [paymentTypeId]);
}

function toggle(on: boolean, controls: FormControl[]): void {
  const silent = { emitEvent: false };
  controls.forEach((control) => {
    if (on) {
      control.enable(silent);
    } else {
      control.reset(null, silent);
      control.disable(silent);
    }
  });
}
