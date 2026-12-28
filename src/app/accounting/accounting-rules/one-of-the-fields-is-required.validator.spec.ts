/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, UntypedFormGroup, ValidationErrors } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import { oneOfTheFieldsIsRequiredValidator } from './one-of-the-fields-is-required.validator';

type FieldValue = number | string | number[] | string[] | null | undefined;

interface AccountingRuleControls {
  accountToDebit?: FieldValue;
  debitTags?: FieldValue;
  accountToCredit?: FieldValue;
  creditTags?: FieldValue;
}

describe('oneOfTheFieldsIsRequiredValidator', () => {
  function createForm(values: AccountingRuleControls): UntypedFormGroup {
    const controls: Record<string, FormControl<FieldValue>> = {};
    (Object.keys(values) as Array<keyof AccountingRuleControls>).forEach((key) => {
      const control = new FormControl<FieldValue>(null);
      control.setValue(values[key]);
      controls[key] = control;
    });
    return new UntypedFormGroup(controls);
  }

  function validate(values: AccountingRuleControls): ValidationErrors | null {
    return oneOfTheFieldsIsRequiredValidator(createForm(values));
  }

  it.each<{ label: string; values: AccountingRuleControls }>([
    {
      label: 'accountToDebit and accountToCredit',
      values: { accountToDebit: 1, debitTags: '', accountToCredit: 2, creditTags: '' }
    },
    {
      label: 'non-empty debitTags and non-empty creditTags',
      values: { accountToDebit: '', debitTags: [10], accountToCredit: '', creditTags: [20] }
    },
    {
      label: 'accountToDebit and non-empty creditTags',
      values: { accountToDebit: 1, debitTags: [], accountToCredit: '', creditTags: ['tag-1'] }
    },
    {
      label: 'non-empty debitTags and accountToCredit',
      values: { accountToDebit: '', debitTags: ['tag-1'], accountToCredit: 2, creditTags: [] }
    },
    {
      label: 'all debit and credit fields populated',
      values: { accountToDebit: 1, debitTags: [10], accountToCredit: 2, creditTags: [20] }
    }
  ])('should return null when both debit and credit sides have a selection ($label)', ({ values }) => {
    expect(validate(values)).toBeNull();
  });

  it.each<{ label: string; values: AccountingRuleControls }>([
    {
      label: 'all fields empty strings',
      values: { accountToDebit: '', debitTags: '', accountToCredit: '', creditTags: '' }
    },
    {
      label: 'all fields null',
      values: { accountToDebit: null, debitTags: null, accountToCredit: null, creditTags: null }
    },
    {
      label: 'all fields undefined',
      values: { accountToDebit: undefined, debitTags: undefined, accountToCredit: undefined, creditTags: undefined }
    },
    {
      label: 'both debitTags and creditTags empty arrays',
      values: { accountToDebit: '', debitTags: [], accountToCredit: '', creditTags: [] }
    },
    {
      label: 'accountToDebit filled, credit side empty',
      values: { accountToDebit: 1, debitTags: '', accountToCredit: '', creditTags: '' }
    },
    {
      label: 'accountToDebit filled, creditTags empty array',
      values: { accountToDebit: 1, debitTags: '', accountToCredit: null, creditTags: [] }
    },
    {
      label: 'debitTags filled, credit side empty',
      values: { accountToDebit: '', debitTags: [10], accountToCredit: '', creditTags: '' }
    },
    {
      label: 'debitTags filled, creditTags empty array',
      values: { accountToDebit: null, debitTags: [10], accountToCredit: undefined, creditTags: [] }
    },
    {
      label: 'accountToCredit filled, debit side empty',
      values: { accountToDebit: '', debitTags: '', accountToCredit: 2, creditTags: '' }
    },
    {
      label: 'accountToCredit filled, debitTags empty array',
      values: { accountToDebit: null, debitTags: [], accountToCredit: 2, creditTags: '' }
    },
    {
      label: 'creditTags filled, debit side empty',
      values: { accountToDebit: '', debitTags: '', accountToCredit: '', creditTags: [20] }
    },
    {
      label: 'creditTags filled, debitTags empty array',
      values: { accountToDebit: undefined, debitTags: [], accountToCredit: null, creditTags: [20] }
    }
  ])('should return { error: true } when either debit or credit side is missing ($label)', ({ values }) => {
    expect(validate(values)).toEqual({ error: true });
  });

  it.each<{ label: string; values: AccountingRuleControls; expected: ValidationErrors | null }>([
    {
      label: 'empty UntypedFormGroup with no controls',
      values: {},
      expected: { error: true }
    },
    {
      label: 'only accountToDebit control present',
      values: { accountToDebit: 1 },
      expected: { error: true }
    },
    {
      label: 'only accountToCredit control present',
      values: { accountToCredit: 2 },
      expected: { error: true }
    },
    {
      label: 'only accountToDebit and accountToCredit controls present',
      values: { accountToDebit: 1, accountToCredit: 2 },
      expected: null
    },
    {
      label: 'only debitTags and creditTags controls present',
      values: { debitTags: [10], creditTags: [20] },
      expected: null
    }
  ])('should handle missing controls safely via optional chaining ($label)', ({ values, expected }) => {
    expect(validate(values)).toEqual(expected);
  });
});
