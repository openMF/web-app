/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { UntypedFormGroup, ValidatorFn, ValidationErrors } from '@angular/forms';

/** Validates that one of the fields for debit or credit is filled for a given accounting rule type. */
export const oneOfTheFieldsIsRequiredValidator: ValidatorFn = (
  accountingRuleForm: UntypedFormGroup
): ValidationErrors | null => {
  const hasSelection = (value: unknown): boolean => (Array.isArray(value) ? value.length > 0 : Boolean(value));

  const accountToDebit = accountingRuleForm.controls.accountToDebit?.value;
  const debitTags = accountingRuleForm.controls.debitTags?.value;
  const accountToCredit = accountingRuleForm.controls.accountToCredit?.value;
  const creditTags = accountingRuleForm.controls.creditTags?.value;
  return (hasSelection(accountToDebit) || hasSelection(debitTags)) &&
    (hasSelection(accountToCredit) || hasSelection(creditTags))
    ? null
    : { error: true };
};
