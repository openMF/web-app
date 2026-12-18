/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AbstractControl, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { codePointLength } from './economic-activity-write';
import { EconomicActivity, EconomicActivityUpdate } from './economic-activity.models';

export const EMPLOYER_NAME_MAX = 120;
export const WORK_PHONE_DIGITS = 10;
export const DEPENDENTS_MIN = 0;
export const DEPENDENTS_MAX = 20;

export type EconomicActivityForm = FormGroup<{
  occupationId: FormControl<number | null>;
  industryClassCode: FormControl<string | null>;
  employerName: FormControl<string>;
  seniorityId: FormControl<number | null>;
  workPhone: FormControl<string>;
  economicDependents: FormControl<number | null>;
}>;

export type EconomicActivityValue = ReturnType<EconomicActivityForm['getRawValue']>;

/** At most `max` Unicode code points, as the backend counts. */
export function maxCodePoints(max: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    return typeof value === 'string' && codePointLength(value) > max
      ? { maxCodePoints: { max, actual: codePointLength(value) } }
      : null;
  };
}

/** Empty, or exactly ten ASCII digits so leading zeros survive. */
export const workPhoneValidator: ValidatorFn = (control) => {
  const value = control.value ?? '';
  return value === '' || new RegExp(`^[0-9]{${WORK_PHONE_DIGITS}}$`).test(value) ? null : { workPhone: true };
};

/** Empty, or a whole number from 0 to 20. */
export const dependentsValidator: ValidatorFn = (control) => {
  const value = control.value;
  if (value === null || value === undefined || value === '') return null;
  return Number.isInteger(value) && value >= DEPENDENTS_MIN && value <= DEPENDENTS_MAX ? null : { dependents: true };
};

/**
 * The creation step may be left empty, but once anything is entered both selections are needed,
 * because the activity cannot be saved without them.
 */
export const completeSelectionValidator: ValidatorFn = (group) => {
  const value = (group as EconomicActivityForm).getRawValue();
  const touched =
    value.occupationId !== null ||
    !!value.industryClassCode ||
    !!value.employerName.trim() ||
    value.seniorityId !== null ||
    !!value.workPhone ||
    value.economicDependents !== null;
  if (!touched) return null;
  return value.occupationId !== null && !!value.industryClassCode ? null : { selectionIncomplete: true };
};

export function createEconomicActivityForm(): EconomicActivityForm {
  return new FormGroup({
    occupationId: new FormControl<number | null>(null),
    industryClassCode: new FormControl<string | null>(null),
    employerName: new FormControl('', { nonNullable: true, validators: [maxCodePoints(EMPLOYER_NAME_MAX)] }),
    seniorityId: new FormControl<number | null>(null),
    workPhone: new FormControl('', { nonNullable: true, validators: [workPhoneValidator] }),
    economicDependents: new FormControl<number | null>(null, [dependentsValidator])
  });
}

/** Makes the two selections required, as the template's capabilities say. */
export function requireSelections(form: EconomicActivityForm, occupation: boolean, industryClass: boolean): void {
  const toggle = (control: AbstractControl, required: boolean) => {
    if (required) control.addValidators(Validators.required);
    else control.removeValidators(Validators.required);
    control.updateValueAndValidity({ emitEvent: false });
  };
  toggle(form.controls.occupationId, occupation);
  toggle(form.controls.industryClassCode, industryClass);
}

/** The form values for a saved activity. */
export function formValueOf(activity: EconomicActivity | null | undefined): EconomicActivityValue {
  return {
    occupationId: activity?.occupation?.id ?? null,
    industryClassCode: activity?.industryClass?.code ?? null,
    employerName: activity?.employerName ?? '',
    seniorityId: activity?.seniorityId ?? null,
    workPhone: activity?.workPhone ?? '',
    economicDependents: activity?.economicDependents ?? null
  };
}

/** What the form would store: trimmed text, and null for empty optional fields. */
export function normalized(value: EconomicActivityValue): EconomicActivityValue {
  return {
    occupationId: value.occupationId ?? null,
    industryClassCode: value.industryClassCode || null,
    employerName: (value.employerName ?? '').trim(),
    seniorityId: value.seniorityId ?? null,
    workPhone: value.workPhone ?? '',
    economicDependents: value.economicDependents ?? null
  };
}

export function sameValue(a: EconomicActivityValue, b: EconomicActivityValue): boolean {
  const left = normalized(a);
  const right = normalized(b);
  return (Object.keys(left) as (keyof EconomicActivityValue)[]).every((key) => left[key] === right[key]);
}

/** The PUT body for the form at `expectedVersion`; both selections must be set. */
export function toUpdate(value: EconomicActivityValue, expectedVersion: number): EconomicActivityUpdate {
  const clean = normalized(value);
  return {
    expectedVersion,
    occupationId: clean.occupationId as number,
    industryClassCode: clean.industryClassCode as string,
    employerName: clean.employerName || null,
    seniorityId: clean.seniorityId,
    workPhone: clean.workPhone || null,
    economicDependents: clean.economicDependents
  };
}

/**
 * Digits only, from whatever was typed or pasted. Extra digits are kept, not cut off, so a pasted
 * "+52 722 394 6567" is reported as invalid instead of silently becoming another number.
 */
export function phoneDigits(text: string | null | undefined): string {
  return (text ?? '').replace(/\D/g, '');
}

/** Shows ten digits as "722 394 6567"; other lengths are grouped as far as they go. */
export function formatPhone(digits: string | null | undefined): string {
  const value = phoneDigits(digits);
  return [
    value.slice(0, 3),
    value.slice(3, 6),
    value.slice(6)
  ]
    .filter(Boolean)
    .join(' ');
}
