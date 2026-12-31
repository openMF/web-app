/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormArray, FormControl, FormGroup } from '@angular/forms';

import {
  AuthorizationRules,
  DAILY_AMOUNTS,
  DAILY_COUNTS,
  DailyLimit,
  LIMIT_AMOUNTS,
  LIMIT_COUNTS,
  LimitExceededRule,
  LimitedClassification,
  PolicyEdit,
  ServiceLimits,
  TreasuryConfiguration
} from './treasury-policy.models';

type TextControls<K extends string> = { [field in K]: FormControl<string> };
export type LimitsForm = FormGroup<TextControls<keyof ServiceLimits>>;
export type DailyLimitForm = FormGroup<TextControls<keyof DailyLimit>>;

/** The editable part of a configuration. Every value is the text that was typed. */
export type PolicyForm = FormGroup<{
  limits: FormArray<LimitsForm>;
  dailyLimits: FormArray<DailyLimitForm>;
  authorization: FormGroup<{
    policyReference: FormControl<string>;
    limitExceeded: FormControl<LimitExceededRule>;
  }>;
}>;

export function policyForm({ services, dailyLimits, authorization }: TreasuryConfiguration): PolicyForm {
  return new FormGroup({
    limits: new FormArray(services.map(({ limits }) => limitsForm(limits))),
    dailyLimits: new FormArray(dailyLimits.map((limit) => dailyLimitForm(limit))),
    authorization: new FormGroup({
      policyReference: text(authorization?.policyReference),
      limitExceeded: new FormControl(authorization?.limitExceeded ?? 'PROHIBITED', { nonNullable: true })
    })
  });
}

function limitsForm(limits: ServiceLimits): LimitsForm {
  return new FormGroup(
    controls(
      [
        ...LIMIT_AMOUNTS,
        ...LIMIT_COUNTS
      ],
      limits
    )
  );
}

/** What a limit applies to is part of its identity, so it can only be chosen for a new one. */
export function dailyLimitForm(limit?: DailyLimit): DailyLimitForm {
  const form: DailyLimitForm = new FormGroup({
    currencyCode: text(limit?.currencyCode),
    classification: text(limit?.classification),
    ...controls(
      [
        ...DAILY_AMOUNTS,
        ...DAILY_COUNTS
      ],
      limit
    )
  });
  if (limit) {
    form.controls.currencyCode.disable();
    form.controls.classification.disable();
  }
  return form;
}

export function readPolicy(form: PolicyForm): PolicyEdit {
  const { limits, dailyLimits, authorization } = form.getRawValue();
  return {
    limits: limits.map((values) => read<ServiceLimits>(values, LIMIT_AMOUNTS, LIMIT_COUNTS)),
    dailyLimits: dailyLimits.map((values) => ({
      ...read<DailyLimit>(values, DAILY_AMOUNTS, DAILY_COUNTS),
      currencyCode: values.currencyCode,
      classification: (values.classification || null) as LimitedClassification | null
    })),
    authorization: {
      policyReference: authorization.policyReference.trim(),
      limitExceeded: authorization.limitExceeded
    } satisfies AuthorizationRules
  };
}

function controls<K extends string>(
  fields: readonly K[],
  values: Partial<Record<K, string | number | null>> = {}
): TextControls<K> {
  return Object.fromEntries(
    fields.map((field) => [
      field,
      text(values[field])
    ])
  ) as TextControls<K>;
}

function read<T>(values: Record<string, string>, amounts: readonly string[], counts: readonly string[]): T {
  return Object.fromEntries([
    ...amounts.map((field) => [
      field,
      values[field].trim() || null
    ]),
    ...counts.map((field) => [
      field,
      count(values[field].trim())
    ])
  ]) as T;
}

/** Anything but digits becomes NaN, which the policy rules refuse. */
function count(value: string): number | null {
  return value === '' ? null : /^\d+$/.test(value) ? Number(value) : NaN;
}

function text(value?: string | number | null): FormControl<string> {
  return new FormControl(value == null ? '' : String(value), { nonNullable: true });
}
