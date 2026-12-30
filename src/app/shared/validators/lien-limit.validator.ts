/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  AbstractControl,
  UntypedFormControl,
  UntypedFormGroup,
  ValidationErrors,
  ValidatorFn,
  Validators
} from '@angular/forms';

/** Custom Validators */
import { positiveAmountValidator } from './positive-amount.validator';

/**
 * Checks the overdraft limit of a savings product or account against its lien settings. With liens on,
 * the overdraft needs a limit (`lienNeedsOverdraftLimit`), and it can not be higher than the lien limit
 * (`aboveLienLimit`). Reads `lienAllowed` and `maxAllowedLienLimit` from the control's form.
 */
export const overdraftWithinLienLimitValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const form = control.parent;
  if (!form?.get('lienAllowed')?.value) {
    return null;
  }
  const overdraftLimit = Number(control.value);
  if (!overdraftLimit) {
    return { lienNeedsOverdraftLimit: true };
  }
  const lienLimit = Number(form.get('maxAllowedLienLimit')?.value);
  return lienLimit && overdraftLimit > lienLimit ? { aboveLienLimit: true } : null;
};

/**
 * Keeps the lien limit of a savings product or account form in step with its `lienAllowed` control: adds it
 * when liens are allowed, removes it otherwise, and checks the overdraft limit again after each change.
 * @param form Form with a `lienAllowed` control
 */
export function syncLienControls(form: UntypedFormGroup): void {
  if (!form.get('lienAllowed')?.value) {
    form.removeControl('maxAllowedLienLimit');
  } else if (!form.contains('maxAllowedLienLimit')) {
    const lienLimit = new UntypedFormControl('', [
      Validators.required,
      positiveAmountValidator()
    ]);
    form.addControl('maxAllowedLienLimit', lienLimit);
    lienLimit.valueChanges.subscribe(() => recheckOverdraftLimit(form));
  }
  recheckOverdraftLimit(form);
}

/**
 * Checks the overdraft limit against the lien settings again. The error is shown at once: the user is changing
 * another field, so the overdraft limit may never have been touched.
 */
function recheckOverdraftLimit(form: UntypedFormGroup): void {
  const overdraftLimit = form.get('overdraftLimit');
  overdraftLimit?.updateValueAndValidity({ emitEvent: false });
  if (overdraftLimit?.invalid) {
    overdraftLimit.markAsTouched();
  }
}

/**
 * Lien limit to send for a savings product or account. The server keeps the saved limit when liens are turned
 * off without sending one, so null clears it.
 * @param formValue Value of the form
 * @param savedLimits Limits the product or account may already have
 */
export function lienLimitToClear(
  formValue: { lienAllowed?: boolean },
  ...savedLimits: (number | null | undefined)[]
): { maxAllowedLienLimit?: null } {
  return !formValue.lienAllowed && savedLimits.some((limit) => Number(limit) > 0) ? { maxAllowedLienLimit: null } : {};
}
