/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChargeAppliesToCode } from 'app/products/charges/models/charge.model';
import { Currency } from 'app/shared/models/general.model';

/** The fields of a savings account that decide how much money can leave it. */
export interface WithdrawableAccount {
  summary?: { accountBalance?: number; availableBalance?: number };
  allowOverdraft?: boolean;
  overdraftLimit?: number;
  enforceMinRequiredBalance?: boolean;
  minRequiredBalance?: number;
  savingsAmountOnHold?: number;
  currency?: Partial<Currency>;
  charges?: { isActive?: boolean; chargeTimeType?: { code?: string } }[];
}

/** Rounds to the currency, so that 100.1 + 200.2 gives 300.30. */
export function roundToCurrency(amount: number, currency?: Partial<Currency> | null): number {
  return Number(amount.toFixed(currency?.decimalPlaces ?? 2));
}

/** Format for the number and currency pipes with as many decimals as the currency has. */
export function currencyDigits(currency?: Partial<Currency> | null): string {
  const decimalPlaces = currency?.decimalPlaces ?? 2;
  return `1.${decimalPlaces}-${decimalPlaces}`;
}

/**
 * What a normal withdrawal or a transfer can take: Fineract keeps back an enforced minimum balance
 * and lets it use the unused overdraft.
 * @returns Undefined when Fineract sends no available balance.
 */
export function withdrawableBalance(account: WithdrawableAccount): number | undefined {
  const { summary, allowOverdraft, overdraftLimit, enforceMinRequiredBalance, minRequiredBalance } = account;
  if (typeof summary?.availableBalance !== 'number') {
    return undefined;
  }
  // While an amount is on hold, Fineract ignores the overdraft unless the minimum balance is enforced.
  const overdraftUsable = allowOverdraft && (enforceMinRequiredBalance || !hasAmountOnHold(account));
  // The available balance from Fineract does not take off the minimum balance, so it comes off here.
  const minimumBalance = enforceMinRequiredBalance ? (minRequiredBalance ?? 0) : 0;
  return roundToCurrency(
    summary.availableBalance - minimumBalance + (overdraftUsable ? (overdraftLimit ?? 0) : 0),
    account.currency
  );
}

/**
 * What a forced withdrawal can take. Fineract lets the balance go down to minus the limit and ignores
 * the minimum balance. The limit is not added to an overdraft: the one that allows more counts.
 * While an amount is on hold, a forced withdrawal gets no more than a normal one.
 * @param account Savings account
 * @param limit How far below zero a forced withdrawal may take an account
 * @returns Undefined when Fineract sends no balance.
 */
export function forceWithdrawableBalance(account: WithdrawableAccount, limit: number): number | undefined {
  const normal = withdrawableBalance(account);
  const balance = account.summary?.accountBalance;
  if (normal === undefined || typeof balance !== 'number') {
    return undefined;
  }
  const most = hasAmountOnHold(account) ? normal : Math.max(normal, roundToCurrency(balance + limit, account.currency));
  return Math.max(most, 0);
}

export function hasAmountOnHold(account: WithdrawableAccount): boolean {
  return (account.savingsAmountOnHold ?? 0) > 0;
}

/** Whether Fineract takes a fee on top of a withdrawal from this account. */
export function hasWithdrawalFee(account: WithdrawableAccount): boolean {
  return (account.charges ?? []).some(
    (charge) => charge.isActive && charge.chargeTimeType?.code === ChargeAppliesToCode.ChargeTimeTypeWithdrawalFee
  );
}
