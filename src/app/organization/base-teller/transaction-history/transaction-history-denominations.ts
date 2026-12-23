/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  TransactionHistoryApplicableDenomination,
  TransactionHistoryDenominationLine,
  TransactionHistoryDenominations,
  TransactionHistoryDenominationStatus,
  TransactionHistoryDetail
} from './transaction-history.models';

/** Breakdowns stay separate: cash of the operation, the two sides of an exchange or reversal, and change given. */
export const DENOMINATION_KINDS = [
  'operation',
  'received',
  'delivered',
  'change'
] as const;
export type DenominationKind = (typeof DENOMINATION_KINDS)[number];

/** `RECORDED`: lines exist, but the backend did not say whether they are complete. */
export type DenominationState = TransactionHistoryDenominationStatus | 'RECORDED';

type Line = TransactionHistoryDenominationLine;
type Applicable = TransactionHistoryApplicableDenomination;

export function denominationState(
  response: TransactionHistoryDenominations,
  detail: Pick<TransactionHistoryDetail, 'historyId'>
): DenominationState {
  if (response.denominationStatus) {
    return response.denominationStatus;
  }
  if (DENOMINATION_KINDS.some((kind) => recordedLines(response, kind).length)) {
    return 'RECORDED';
  }
  return detail.historyId.startsWith('ACCOUNT_TRANSFER:') ? 'NOT_APPLICABLE' : 'NOT_RECORDED';
}

/**
 * Rows of one breakdown, by currency and then from the highest value down.
 *
 * Recorded lines are never changed. The denominations that were available but not used are added with a quantity of zero
 * only when the backend confirmed that the recorded lines add up to the stored cash amount; otherwise nothing is known
 * about the missing ones. Change is not covered by that check, so it is shown exactly as recorded.
 */
export function denominationRows(response: TransactionHistoryDenominations, kind: DenominationKind): Line[] {
  const recorded = recordedLines(response, kind);
  const applicable = response.applicableDenominations ?? [];
  const currencies = new Set(recorded.map((line) => line.currencyCode));
  const unused =
    response.denominationStatus === 'COMPLETE' && kind !== 'change'
      ? applicable.filter(
          (candidate) => currencies.has(candidate.currencyCode) && !recorded.some((line) => sameUnit(line, candidate))
        )
      : [];
  return [
    ...recorded.map((line) => ({
      ...line,
      denominationType: isUnitType(line.denominationType)
        ? line.denominationType
        : (applicable.find((candidate) => sameUnit(line, candidate))?.denominationType ?? null)
    })),
    ...unused.map((candidate) => ({ ...candidate, quantity: 0, amount: 0 }))
  ].sort(
    (left, right) =>
      left.currencyCode.localeCompare(right.currencyCode) || right.denominationValue - left.denominationValue
  );
}

export function denominationTypeKey(type: string | null | undefined): string | null {
  return isUnitType(type) ? `transactionHistory.denominationTypes.${type}` : null;
}

/** A reversal stores both of its sides in one list, with the direction where other sources store the type. */
function recordedLines(response: TransactionHistoryDenominations, kind: DenominationKind): Line[] {
  const operation = response.operationDenominations ?? [];
  const directed = (direction: string) => operation.filter((line) => line.denominationType === direction);
  switch (kind) {
    case 'operation':
      return operation.filter((line) => line.denominationType !== 'IN' && line.denominationType !== 'OUT');
    case 'received':
      return [
        ...(response.receivedDenominations ?? []),
        ...directed('IN')
      ];
    case 'delivered':
      return [
        ...(response.deliveredDenominations ?? []),
        ...directed('OUT')
      ];
    case 'change':
      return response.changeDenominations ?? [];
  }
}

/** The catalog allows one denomination per value and currency; older workflows stored their own identifiers. */
function sameUnit(line: Line, candidate: Applicable): boolean {
  return (
    line.currencyCode === candidate.currencyCode &&
    (line.denominationId?.toUpperCase() === candidate.denominationId.toUpperCase() ||
      line.denominationValue === candidate.denominationValue)
  );
}

function isUnitType(type: string | null | undefined): boolean {
  return type === 'BANKNOTE' || type === 'COIN';
}
