/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { UntypedFormControl } from '@angular/forms';
import {
  POST_DATED_CHECK_NUMBER_PATTERN,
  notBlankValidator,
  paidInstallmentNumbers,
  positiveAmountValidator,
  PostDatedCheck,
  isPostDatedCheckOpen,
  postDatedCheckInstallments,
  postDatedCheckStatusKey,
  sortPostDatedChecks
} from './post-dated-check.model';

function check(id: number, installmentId: number, status?: number | null): PostDatedCheck {
  return {
    id,
    installmentId,
    name: 'Bank',
    accountNo: 1234,
    checkNo: 9000 + id,
    amount: 100,
    installmentDate: [
      2027,
      1,
      22
    ],
    status
  };
}

describe('post-dated check model', () => {
  it.each([
    [
      undefined,
      'labels.inputs.Pending'
    ],
    [
      null,
      'labels.inputs.Pending'
    ],
    [
      0,
      'labels.inputs.Pending'
    ],
    [
      1,
      'labels.inputs.Bounced'
    ],
    [
      2,
      'labels.inputs.Paid'
    ]
  ])('reads status %s as %s', (status, key) => {
    expect(postDatedCheckStatusKey(status)).toBe(key);
  });

  it('only lets pending checks be changed', () => {
    expect(isPostDatedCheckOpen(check(1, 1))).toBe(true);
    expect(isPostDatedCheckOpen(check(1, 1, 0))).toBe(true);
    expect(isPostDatedCheckOpen(check(1, 1, 1))).toBe(false);
    expect(isPostDatedCheckOpen(check(1, 1, 2))).toBe(false);
  });

  it('offers the numbered, unpaid installments of the schedule', () => {
    const periods = [
      { dueDate: [
          2026,
          12,
          22
        ], principalDisbursed: 2400 },
      { period: 1, dueDate: [
          2027,
          1,
          22
        ], totalDueForPeriod: 428.46, totalOutstandingForPeriod: 0, complete: true },
      { period: 2, dueDate: [
          2027,
          2,
          22
        ], totalDueForPeriod: 428.46, totalOutstandingForPeriod: 400 },
      { period: 3, dueDate: [
          2027,
          3,
          22
        ], totalDueForPeriod: 428.47 }
    ];

    expect(postDatedCheckInstallments(periods)).toEqual([
      { installmentId: 2, dueDate: [
          2027,
          2,
          22
        ], amount: 400 },
      { installmentId: 3, dueDate: [
          2027,
          3,
          22
        ], amount: 428.47 }
    ]);
  });

  it('lists the paid-off installments of the schedule', () => {
    const periods = [
      { principalDisbursed: 2400 },
      { period: 1, complete: true },
      { period: 2, complete: false },
      { period: 3 }
    ];

    expect([...paidInstallmentNumbers(periods)]).toEqual([1]);
    expect(paidInstallmentNumbers(undefined).size).toBe(0);
  });

  it.each([
    [
      '',
      false
    ],
    [
      '   ',
      false
    ],
    [
      null,
      false
    ],
    [
      ' Bank ',
      true
    ]
  ])('accepts %p as a non-blank text: %s', (value, valid) => {
    expect(notBlankValidator(new UntypedFormControl(value)) === null).toBe(valid);
  });

  it.each([
    [
      '',
      null
    ],
    [
      '0.005',
      null
    ],
    [
      540,
      null
    ],
    [
      '0',
      { notPositive: true }
    ],
    [
      -1,
      { notPositive: true }
    ],
    [
      'abc',
      { notPositive: true }
    ]
  ])('checks that the amount %p is above zero', (value, errors) => {
    expect(positiveAmountValidator(new UntypedFormControl(value))).toEqual(errors);
  });

  it('copes with a loan without a schedule', () => {
    expect(postDatedCheckInstallments(undefined)).toEqual([]);
    expect(postDatedCheckInstallments(null)).toEqual([]);
  });

  it('sorts checks by installment without changing the input', () => {
    const checks = [
      check(3, 2),
      check(1, 1),
      check(2, 1)
    ];

    expect(sortPostDatedChecks(checks).map((c) => c.id)).toEqual([
      1,
      2,
      3
    ]);
    expect(checks[0].id).toBe(3);
    expect(sortPostDatedChecks(null)).toEqual([]);
  });

  it.each([
    [
      '1',
      true
    ],
    [
      '123456789012345',
      true
    ],
    [
      '1234567890123456',
      false
    ],
    [
      '0',
      false
    ],
    [
      '012',
      false
    ],
    [
      '12a',
      false
    ],
    [
      '-5',
      false
    ],
    [
      '1.5',
      false
    ]
  ])('accepts %s as an account or check number: %s', (value, valid) => {
    expect(POST_DATED_CHECK_NUMBER_PATTERN.test(value)).toBe(valid);
  });
});
