/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Status codes Fineract stores for a post-dated check. */
export const POST_DATED_CHECK_STATUS = {
  PENDING: 0,
  BOUNCED: 1,
  PAID: 2
} as const;

/** Longest digit string sent as a JSON number without losing precision. */
export const POST_DATED_CHECK_MAX_DIGITS = 15;

/** Fineract stores the bank name in a 100 character column. */
export const POST_DATED_CHECK_NAME_MAX_LENGTH = 100;

/** Pattern for the account and check numbers, which Fineract stores as positive whole numbers. */
export const POST_DATED_CHECK_NUMBER_PATTERN = new RegExp(`^[1-9]\\d{0,${POST_DATED_CHECK_MAX_DIGITS - 1}}$`);

/** A post-dated check as `GET /loans/{loanId}/postdatedchecks` returns it. */
export interface PostDatedCheck {
  id: number;
  /** Installment number in the repayment schedule, not a database id. */
  installmentId: number;
  /** Bank name. */
  name: string;
  accountNo: number;
  checkNo: number;
  amount: number;
  /** Due date of the installment, as `[year, month, day]`. */
  installmentDate: number[];
  /** Left out by Fineract for checks it has not given a status yet, which are pending. */
  status?: number | null;
}

/** One check sent with a disbursement, or as the replacement of a bounced check. */
export interface PostDatedCheckRequest {
  installmentId: number;
  name: string;
  accountNo: number;
  checkNo: number;
  amount: number;
}

/** Fields of a check that `PUT ...?editType=update` changes. */
export interface PostDatedCheckUpdate {
  name: string;
  accountNo: number;
  amount: number;
}

/** An installment a check can be written for. */
export interface PostDatedCheckInstallment {
  installmentId: number;
  dueDate: number[];
  /** Total due for the installment, offered as the check amount. */
  amount: number;
}

/**
 * Translation key of a check's status. Fineract leaves the status out until a repayment
 * or a bounce sets it, so a missing status reads as pending.
 * @param status Status code of the check
 */
export function postDatedCheckStatusKey(status: number | null | undefined): string {
  switch (status) {
    case POST_DATED_CHECK_STATUS.PAID:
      return 'labels.inputs.Paid';
    case POST_DATED_CHECK_STATUS.BOUNCED:
      return 'labels.inputs.Bounced';
    default:
      return 'labels.inputs.Pending';
  }
}

/**
 * Whether the check can still be edited, bounced or deleted: a paid check has done its job.
 * @param check Check to test
 */
export function isPostDatedCheckOpen(check: PostDatedCheck): boolean {
  return check.status !== POST_DATED_CHECK_STATUS.PAID && check.status !== POST_DATED_CHECK_STATUS.BOUNCED;
}

/**
 * The installments of a repayment schedule that a check can be written for: the numbered
 * periods, without the disbursement rows and without installments already paid off.
 * @param periods `repaymentSchedule.periods` of the loan
 */
export function postDatedCheckInstallments(periods: any[] | null | undefined): PostDatedCheckInstallment[] {
  return (periods || [])
    .filter((period) => typeof period?.period === 'number' && period.period > 0 && !period.complete)
    .map((period) => ({
      installmentId: period.period,
      dueDate: period.dueDate,
      amount: period.totalOutstandingForPeriod ?? period.totalDueForPeriod ?? 0
    }));
}

/**
 * Installment numbers the repayment schedule shows as paid off. Fineract leaves the status of
 * checks recorded at disbursement empty and never marks them as paid, so a check on one of these
 * installments has done its job even when its status still reads as pending.
 * @param periods `repaymentSchedule.periods` of the loan
 */
export function paidInstallmentNumbers(periods: any[] | null | undefined): Set<number> {
  return new Set(
    (periods || [])
      .filter((period) => typeof period?.period === 'number' && period.period > 0 && period.complete)
      .map((period) => period.period)
  );
}

/**
 * Rejects text that is empty once trimmed, with the same `required` error, since only the trimmed
 * value is sent.
 * @param control Text control
 */
export function notBlankValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  return value === null || value === undefined || String(value).trim() === '' ? { required: true } : null;
}

/**
 * Rejects an amount that is not above zero with `notPositive`, the rule Fineract applies to check
 * amounts. Amounts below one cent pass, for currencies with more decimal places. An empty value is
 * left to `required`.
 * @param control Amount control
 */
export function positiveAmountValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (value === null || value === undefined || String(value).trim() === '') {
    return null;
  }
  const amount = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(amount) && amount > 0 ? null : { notPositive: true };
}

/**
 * Sorts checks by installment, so the list follows the repayment schedule.
 * @param checks Checks as Fineract returns them
 */
export function sortPostDatedChecks(checks: PostDatedCheck[] | null | undefined): PostDatedCheck[] {
  return [...(checks || [])].sort((a, b) => a.installmentId - b.installmentId || a.id - b.id);
}
