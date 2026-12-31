/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** The owner fields of a deposit account or its template. A deposit belongs to a client or to a group. */
export interface DepositOwner {
  clientId?: number;
  groupId?: number;
}

/**
 * Whether the deposit belongs to a group and not to a client.
 * @param deposit Deposit account or template
 */
export function isGroupDeposit(deposit: DepositOwner | null | undefined): boolean {
  return !deposit?.clientId && !!deposit?.groupId;
}

/**
 * Returns the owner to send when a deposit account is saved.
 * @param deposit Deposit account or template
 */
export function depositOwnerPayload(deposit: DepositOwner): DepositOwner {
  return isGroupDeposit(deposit) ? { groupId: deposit.groupId } : { clientId: deposit.clientId };
}

/**
 * Returns the address of the page of the client or group that owns the deposit.
 * @param deposit Deposit account or template
 */
export function depositOwnerUrl(deposit: DepositOwner): string {
  return isGroupDeposit(deposit) ? `/groups/${deposit.groupId}` : `/clients/${deposit.clientId}`;
}

/** Id of the choice that moves the money of a deposit to a savings account. */
const TRANSFER_TO_SAVINGS = 200;

/**
 * Returns what can be done with the money of a deposit when it ends. A group deposit has no savings account to
 * transfer to, so that choice is left out for a group.
 * @param options All choices
 * @param isGroup Whether the deposit belongs to a group
 */
export function depositClosureOptions<T extends { id: number }>(options: T[], isGroup: boolean): T[] {
  return isGroup ? options?.filter((option) => option.id !== TRANSFER_TO_SAVINGS) : options;
}
