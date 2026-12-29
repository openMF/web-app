/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** `periodFrequencyType.months` — the only repayment frequency whose due day can be missing from a month. */
const MONTHLY_FREQUENCY_TYPE = 2;

/** Where a due date on the 29th, 30th or 31st goes when the month does not have that day. */
export type MonthEndDueDateStrategy = 'LAST_DAY_OF_MONTH' | 'FIRST_DAY_OF_NEXT_MONTH';

/** The rule a product or loan follows when it has none of its own. */
export const DEFAULT_MONTH_END_DUE_DATE_STRATEGY: MonthEndDueDateStrategy = 'LAST_DAY_OF_MONTH';

/** Names of the rules, as they are written under `labels.catalogs`. */
const STRATEGY_LABELS: Record<MonthEndDueDateStrategy, string> = {
  LAST_DAY_OF_MONTH: 'Last day of month',
  FIRST_DAY_OF_NEXT_MONTH: 'First day of next month'
};

/** The terms of a product or loan, either as form values (ids) or as the server returns them (option objects). */
export interface MonthEndDueDateTerms {
  repaymentFrequencyType?: unknown;
  repaymentFrequencyNthDayType?: unknown;
  syncRepaymentsWithMeeting?: boolean;
  meeting?: unknown;
  monthEndDueDateStrategy?: unknown;
}

function idOf(option: unknown): unknown {
  return typeof option === 'object' && option !== null ? (option as { id?: unknown }).id : option;
}

/**
 * Whether the rule decides any due date. Only monthly repayments can miss a day, and repayments that
 * follow a meeting or a weekday of the month ("on the first Monday") take their dates from that calendar.
 */
export function usesMonthEndDueDateStrategy(terms: MonthEndDueDateTerms | null | undefined): boolean {
  const frequency = idOf(terms?.repaymentFrequencyType);
  return (
    frequency !== null &&
    frequency !== '' &&
    Number(frequency) === MONTHLY_FREQUENCY_TYPE &&
    !idOf(terms?.repaymentFrequencyNthDayType) &&
    !terms?.syncRepaymentsWithMeeting &&
    !terms?.meeting
  );
}

/** The id of the rule; a product or loan without one follows the default. */
export function monthEndDueDateStrategyId(strategy: unknown): MonthEndDueDateStrategy {
  return (idOf(strategy) as MonthEndDueDateStrategy) || DEFAULT_MONTH_END_DUE_DATE_STRATEGY;
}

/**
 * The value a form starts with: the rule of the product or loan, or `null` when the server does not
 * offer the setting, so that the form neither shows nor sends it.
 */
export function initialMonthEndDueDateStrategy(
  strategy: unknown,
  options: unknown[] | null | undefined
): MonthEndDueDateStrategy | null {
  return options?.length ? monthEndDueDateStrategyId(strategy) : null;
}

/** The `labels.catalogs` name of the rule to show, or `null` when it is not set or decides nothing. */
export function monthEndDueDateLabel(terms: MonthEndDueDateTerms | null | undefined): string | null {
  const strategy = idOf(terms?.monthEndDueDateStrategy) as MonthEndDueDateStrategy;
  return strategy && usesMonthEndDueDateStrategy(terms) ? (STRATEGY_LABELS[strategy] ?? null) : null;
}

/** Leaves the rule out of a request when it is not set or decides nothing. */
export function applyMonthEndDueDateStrategyToPayload(payload: MonthEndDueDateTerms): void {
  if (!payload.monthEndDueDateStrategy || !usesMonthEndDueDateStrategy(payload)) {
    delete payload.monthEndDueDateStrategy;
  }
}
