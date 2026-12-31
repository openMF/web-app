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
import { StringEnumOptionData } from 'app/shared/models/option-data.model';
import { DOWN_PAYMENT_CHARGE_TIME_TYPE_ID } from './charge.model';

export const AMORTIZATION_PERIOD_NONE = 'NONE';
export const AMORTIZATION_PERIOD_FULL_LOAN_TERM = 'FULL_LOAN_TERM';
export const AMORTIZATION_PERIOD_NUMBER_OF_DAYS = 'NUMBER_OF_DAYS';
export const AMORTIZATION_CALCULATION_FLAT = 'FLAT';
export const AMORTIZATION_CALCULATION_EFFECTIVE_RATE = 'EFFECTIVE_RATE';
export const AMORTIZATION_INCOME_FEE = 'FEE';

/** Name of the form group that holds the amortization settings inside the charge form. */
export const CHARGE_AMORTIZATION_GROUP = 'amortization';

const LOAN_CHARGE_APPLIES_TO_ID = 1;

/** Charge times Fineract can amortize. */
const AMORTIZABLE_CHARGE_TIME_TYPE_IDS: readonly number[] = [
  1, // Disbursement
  2, // Specified due date
  12, // Tranche Disbursement
  DOWN_PAYMENT_CHARGE_TIME_TYPE_ID
];

/** Amortization settings as returned on a charge definition and on a loan charge. */
export interface ChargeAmortization {
  amortizationPeriodType?: StringEnumOptionData;
  amortizationDays?: number;
  amortizationCalculationType?: StringEnumOptionData;
  amortizationIncomeType?: StringEnumOptionData;
}

/** Amortization options of the charge template. Servers without the feature do not return them. */
export interface ChargeAmortizationOptions {
  amortizationPeriodTypeOptions?: StringEnumOptionData[];
  amortizationCalculationTypeOptions?: StringEnumOptionData[];
  amortizationIncomeTypeOptions?: StringEnumOptionData[];
}

export interface ChargeAmortizationPayload {
  amortizationPeriodType?: string;
  amortizationDays?: number;
  amortizationCalculationType?: string;
  amortizationIncomeType?: string;
}

export type ChargeAmortizationFormGroup = FormGroup<{
  periodType: FormControl<string>;
  days: FormControl<number | string | null>;
  calculationType: FormControl<string>;
  incomeType: FormControl<string>;
}>;

/** True when the server supports charge amortization. */
export function supportsChargeAmortization(template: ChargeAmortizationOptions | null | undefined): boolean {
  return !!template?.amortizationPeriodTypeOptions?.length;
}

/** True when the charge or loan charge spreads its income over time. */
export function isAmortizedCharge(charge: ChargeAmortization | null | undefined): boolean {
  const periodType = charge?.amortizationPeriodType?.id;
  return !!periodType && periodType !== AMORTIZATION_PERIOD_NONE;
}

/** Only loan fees, not penalties, of certain charge times can be amortized. */
export function canAmortizeCharge(chargeAppliesTo: unknown, chargeTimeType: unknown, penalty: unknown): boolean {
  return (
    chargeAppliesTo === LOAN_CHARGE_APPLIES_TO_ID &&
    !penalty &&
    AMORTIZABLE_CHARGE_TIME_TYPE_IDS.includes(chargeTimeType as number)
  );
}

/**
 * Adds the amortization settings to a charge form and keeps them in step with the rest of it: the
 * group is disabled and back to None while the charge cannot be amortized.
 * Does nothing when the server does not support charge amortization.
 * @param chargeForm Create or edit charge form
 * @param template Charge template with the amortization options
 * @param destroyRef Ends the form subscriptions with the component
 * @param charge Saved charge, when editing
 */
export function addChargeAmortization(
  chargeForm: UntypedFormGroup,
  template: ChargeAmortizationOptions,
  destroyRef: DestroyRef,
  charge?: ChargeAmortization
): void {
  if (!supportsChargeAmortization(template)) {
    return;
  }
  const group: ChargeAmortizationFormGroup = new FormGroup({
    periodType: new FormControl(charge?.amortizationPeriodType?.id ?? AMORTIZATION_PERIOD_NONE, {
      nonNullable: true,
      validators: Validators.required
    }),
    days: new FormControl<number | string | null>(charge?.amortizationDays ?? null, [
      Validators.required,
      Validators.pattern('^\\s*[1-9]\\d*\\s*$')
    ]),
    calculationType: new FormControl(charge?.amortizationCalculationType?.id ?? AMORTIZATION_CALCULATION_FLAT, {
      nonNullable: true,
      validators: Validators.required
    }),
    incomeType: new FormControl(charge?.amortizationIncomeType?.id ?? AMORTIZATION_INCOME_FEE, {
      nonNullable: true,
      validators: Validators.required
    })
  });
  chargeForm.addControl(CHARGE_AMORTIZATION_GROUP, group);
  applyPeriodRules(group);
  applyChargeRules(chargeForm, group);

  group.controls.periodType.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => applyPeriodRules(group));
  chargeForm.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => applyChargeRules(chargeForm, group));
}

/**
 * Takes the amortization settings out of a charge form as the fields Fineract expects. Settings that
 * do not belong to the selected period are left out, which also makes Fineract clear them on update.
 */
export function chargeAmortizationPayload(chargeForm: UntypedFormGroup): ChargeAmortizationPayload {
  const group = chargeForm.get(CHARGE_AMORTIZATION_GROUP) as ChargeAmortizationFormGroup | null;
  if (!group || chargeForm.get('chargeAppliesTo').value !== LOAN_CHARGE_APPLIES_TO_ID) {
    return {};
  }
  const { periodType, days, calculationType, incomeType } = group.getRawValue();
  if (periodType === AMORTIZATION_PERIOD_NONE) {
    return { amortizationPeriodType: periodType };
  }
  return {
    amortizationPeriodType: periodType,
    ...(periodType === AMORTIZATION_PERIOD_NUMBER_OF_DAYS && { amortizationDays: Number(days) }),
    amortizationCalculationType: calculationType,
    amortizationIncomeType: incomeType
  };
}

function applyChargeRules(chargeForm: UntypedFormGroup, group: ChargeAmortizationFormGroup): void {
  const { chargeAppliesTo, chargeTimeType, penalty } = chargeForm.getRawValue();
  const canAmortize = canAmortizeCharge(chargeAppliesTo, chargeTimeType, penalty);
  if (canAmortize === group.enabled) {
    return;
  }
  if (canAmortize) {
    group.controls.periodType.enable({ emitEvent: false });
    applyPeriodRules(group);
  } else {
    group.reset(
      {
        periodType: AMORTIZATION_PERIOD_NONE,
        days: null,
        calculationType: AMORTIZATION_CALCULATION_FLAT,
        incomeType: AMORTIZATION_INCOME_FEE
      },
      { emitEvent: false }
    );
    group.disable({ emitEvent: false });
  }
}

function applyPeriodRules(group: ChargeAmortizationFormGroup): void {
  const { periodType, days, calculationType, incomeType } = group.controls;
  const amortized = periodType.value !== AMORTIZATION_PERIOD_NONE;
  const silent = { emitEvent: false };

  if (periodType.value === AMORTIZATION_PERIOD_NUMBER_OF_DAYS) {
    days.enable(silent);
  } else {
    days.reset(null, silent);
    days.disable(silent);
  }
  if (amortized) {
    calculationType.enable(silent);
    incomeType.enable(silent);
  } else {
    calculationType.reset(AMORTIZATION_CALCULATION_FLAT, silent);
    incomeType.reset(AMORTIZATION_INCOME_FEE, silent);
    calculationType.disable(silent);
    incomeType.disable(silent);
  }
  // Effective rate needs the full loan term.
  if (
    calculationType.value === AMORTIZATION_CALCULATION_EFFECTIVE_RATE &&
    periodType.value !== AMORTIZATION_PERIOD_FULL_LOAN_TERM
  ) {
    calculationType.setValue(AMORTIZATION_CALCULATION_FLAT, silent);
  }
}
