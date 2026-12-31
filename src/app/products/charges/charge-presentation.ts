/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { Charge } from './models/charge.model';

/** Value of the filters that shows every charge. */
export const ALL = 'ALL';

/** ID of what a charge applies to, or every charge. */
export type ChargeAppliesToFilter = 'ALL' | number;

export type ChargeStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

export type ChargeTypeFilter = 'ALL' | 'FEE' | 'PENALTY';

export const CHARGE_STATUS_FILTERS: ChargeStatusFilter[] = [
  'ALL',
  'ACTIVE',
  'INACTIVE'
];

export const CHARGE_STATUS_LABELS: Record<ChargeStatusFilter, string> = {
  ALL: 'labels.text.All',
  ACTIVE: 'labels.inputs.Active',
  INACTIVE: 'labels.inputs.Inactive'
};

export const CHARGE_TYPE_FILTERS: ChargeTypeFilter[] = [
  'ALL',
  'FEE',
  'PENALTY'
];

export const CHARGE_TYPE_LABELS: Record<ChargeTypeFilter, string> = {
  ALL: 'labels.text.All',
  FEE: 'labels.inputs.Fees',
  PENALTY: 'labels.inputs.Penalties'
};

/** Icons by the ID of what the charge applies to. */
const APPLIES_TO_ICONS: Record<number, IconProp> = {
  1: 'hand-holding-usd',
  2: 'piggy-bank',
  3: 'user',
  4: 'chart-pie',
  5: 'briefcase'
};

/** ID of the flat calculation type. Every other calculation type is a percentage. */
const FLAT_CALCULATION_TYPE_ID = 1;

const WEEKLY_FEE_TIME_TYPE_ID = 11;

/**
 * Icon for what a charge applies to.
 * @param appliesToId ID of what the charge applies to.
 */
export function appliesToIcon(appliesToId: number): IconProp {
  return APPLIES_TO_ICONS[appliesToId] ?? 'folder';
}

/**
 * Whether the amount of a charge is a percentage instead of money.
 * @param charge The charge.
 */
export function isPercentageCharge(charge: Charge): boolean {
  return !!charge.chargeCalculationType && charge.chargeCalculationType.id !== FLAT_CALCULATION_TYPE_ID;
}

/**
 * Digits to show for the amount of a charge. A percentage such as 0.125 keeps all its decimals,
 * because rounding it would show a different rate.
 * @param charge The charge.
 */
export function amountDigits(charge: Charge): string {
  if (isPercentageCharge(charge)) {
    return '1.0-6';
  }
  const decimals = charge.currency?.decimalPlaces ?? 2;
  return `1.${decimals}-${Math.max(decimals, 6)}`;
}

/**
 * Unit of the interval at which a charge repeats. An overdue fee has its own frequency,
 * a weekly fee repeats in weeks and other fees repeat in months.
 * @param charge The charge.
 */
export function repeatUnitLabel(charge: Charge): string {
  if (charge.feeFrequency?.value) {
    return `labels.catalogs.${charge.feeFrequency.value}`;
  }
  return charge.chargeTimeType?.id === WEEKLY_FEE_TIME_TYPE_ID ? 'labels.catalogs.Weeks' : 'labels.catalogs.Months';
}

/**
 * Day of the year on which a charge is due, such as "July 22".
 * @param monthDay The month and day, as "--07-22" or [7, 22].
 * @param locale Language to write the month in.
 */
export function monthDayText(monthDay: string | number[] | null | undefined, locale: string): string {
  const [
    month,
    day
  ] = Array.isArray(monthDay) ? monthDay : (monthDay?.match(/\d+/g) ?? []).map(Number);
  if (!month || !day) {
    return '';
  }
  // A leap year, so February 29 stays valid.
  return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(new Date(2000, month - 1, day));
}

/**
 * Whether a charge has the given status.
 * @param charge The charge.
 * @param status The status filter.
 */
export function matchesStatus(charge: Charge, status: ChargeStatusFilter): boolean {
  return status === ALL || charge.active === (status === 'ACTIVE');
}

/**
 * Whether a charge is of the given type.
 * @param charge The charge.
 * @param type The type filter.
 */
export function matchesType(charge: Charge, type: ChargeTypeFilter): boolean {
  return type === ALL || charge.penalty === (type === 'PENALTY');
}

/**
 * Whether a charge applies to the given kind of account.
 * @param charge The charge.
 * @param appliesTo The filter.
 */
export function matchesAppliesTo(charge: Charge, appliesTo: ChargeAppliesToFilter): boolean {
  return appliesTo === ALL || charge.chargeAppliesTo?.id === appliesTo;
}

/**
 * Whether every word of the search is in the text.
 * @param text The text to look in.
 * @param search The search, as typed.
 */
export function matchesSearch(text: string, search: string): boolean {
  const lowerCaseText = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lowerCaseText.includes(word));
}
