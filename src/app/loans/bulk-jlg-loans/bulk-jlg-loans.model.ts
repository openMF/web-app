/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Active member of the group, as the bulk JLG loan template lists them. */
export interface JlgMember {
  id: number;
  displayName: string;
  accountNo?: string;
}

/** What one member's loan does not share with the other loans of the application. */
export interface JlgMemberLoan {
  member: JlgMember;
  loanPurposeId: number | null;
  principal: number | null;
  numberOfRepayments: number | null;
  /** Null when the rate is not entered per loan, as for a floating rate. */
  interestRatePerPeriod: number | null;
  externalId: string | null;
  linkAccountId: number | null;
}

/** Terms Fineract proposes for a member. They differ per member when the product uses the borrower cycle. */
export interface JlgMemberVariation {
  principal?: number;
  numberOfRepayments?: number;
  interestRatePerPeriod?: number;
}

/** One answer of `POST /batches`. */
export interface JlgBatchResponse {
  requestId: number | string;
  statusCode: number | string;
  body: string;
}

/** The value of a form control as a number, or null when it is empty. */
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Value a member's loan starts with. What the user entered for all loans in the Terms step wins. As long as that is
 * still the default of the product, the member gets the value of their own borrower cycle.
 * @param shared Value of the Terms step
 * @param productDefault Value the product template came with
 * @param cycleValue Value Fineract proposes for the member
 */
export function memberDefault(shared: unknown, productDefault: unknown, cycleValue: unknown): number | null {
  const entered = toNumber(shared);
  return entered === toNumber(productDefault) ? (toNumber(cycleValue) ?? entered) : entered;
}
